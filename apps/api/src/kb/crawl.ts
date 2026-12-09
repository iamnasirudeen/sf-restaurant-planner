import { createHash } from 'node:crypto';
import * as cheerio from 'cheerio';
import robotsParser from 'robots-parser';

/**
 * Polite fetching of a restaurant's own website (docs/DECISIONS.md D7):
 * robots.txt respected, an honest User-Agent, a delay between requests to the same site,
 * size and time limits, and only the site's own pages (plus PDFs it links to).
 */

export const USER_AGENT =
  'SFRestaurantPlannerBot/0.1 (research prototype; respects robots.txt; low request rate)';
const TIMEOUT_MS = 15_000;
const MAX_BYTES = 4 * 1024 * 1024;

export interface FetchedPage {
  url: string;
  finalUrl: string;
  status: number;
  contentType: string;
  fetchedAt: string;
  text: string;
  contentHash: string;
  links: { href: string; label: string }[];
}

export type FetchOutcome =
  | { ok: true; page: FetchedPage }
  | { ok: false; url: string; reason: 'robots_disallowed' | 'http_error' | 'network_error' | 'too_large' | 'unsupported_type'; detail: string };

// ---------- robots.txt ----------

const robotsCache = new Map<string, ReturnType<typeof robotsParser> | null>();

export async function robotsAllows(url: string): Promise<boolean> {
  const origin = new URL(url).origin;
  if (!robotsCache.has(origin)) {
    const robotsUrl = `${origin}/robots.txt`;
    try {
      const res = await fetch(robotsUrl, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // No robots.txt (4xx) means no restrictions; a 5xx means we can't tell, so we stay out.
      if (res.status >= 500) robotsCache.set(origin, robotsParser(robotsUrl, 'User-agent: *\nDisallow: /'));
      else robotsCache.set(origin, res.ok ? robotsParser(robotsUrl, await res.text()) : null);
    } catch {
      robotsCache.set(origin, null);
    }
  }
  const robots = robotsCache.get(origin);
  return robots ? robots.isAllowed(url, USER_AGENT) !== false : true;
}

// ---------- fetching ----------

export async function fetchPage(url: string): Promise<FetchOutcome> {
  if (!(await robotsAllows(url))) {
    return { ok: false, url, reason: 'robots_disallowed', detail: 'robots.txt disallows this path' };
  }
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/pdf;q=0.9,*/*;q=0.5' },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    return { ok: false, url, reason: 'network_error', detail: (e as Error).message };
  }
  if (!res.ok) return { ok: false, url, reason: 'http_error', detail: `HTTP ${res.status}` };

  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > MAX_BYTES) return { ok: false, url, reason: 'too_large', detail: `${declared} bytes` };
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) return { ok: false, url, reason: 'too_large', detail: `${buf.length} bytes` };

  let text: string;
  let links: FetchedPage['links'] = [];
  if (contentType.includes('pdf') || url.toLowerCase().endsWith('.pdf')) {
    text = await pdfToText(buf);
  } else if (contentType.includes('html') || contentType === '') {
    const html = buf.toString('utf8');
    text = htmlToText(html);
    links = extractLinks(html, res.url);
  } else {
    return { ok: false, url, reason: 'unsupported_type', detail: contentType };
  }

  return {
    ok: true,
    page: {
      url,
      finalUrl: res.url,
      status: res.status,
      contentType,
      fetchedAt: new Date().toISOString(),
      text,
      contentHash: createHash('sha256').update(text).digest('hex'),
      links,
    },
  };
}

async function pdfToText(buf: Buffer): Promise<string> {
  try {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await extractText(pdf, { mergePages: true });
    return tidy(Array.isArray(text) ? text.join('\n') : text);
  } catch {
    return '';
  }
}

// ---------- HTML -> text ----------

const BLOCK_TAGS = 'p,div,li,h1,h2,h3,h4,h5,h6,tr,section,article,header,footer,br,dt,dd,table';

export function htmlToText(html: string): string {
  const $ = cheerio.load(html);
  // Structured data (schema.org JSON-LD) often carries hours, price range, cuisine, menu links.
  const jsonLd = $('script[type="application/ld+json"]')
    .map((_, el) => $(el).text().trim())
    .get()
    .filter(Boolean);
  const title = $('title').first().text().trim();
  const description = $('meta[name="description"]').attr('content')?.trim() ?? '';

  $('script, style, noscript, svg, iframe, template').remove();
  $(BLOCK_TAGS).each((_, el) => {
    $(el).append('\n');
  });
  const body = $('body').text();

  const parts = [
    title && `TITLE: ${title}`,
    description && `DESCRIPTION: ${description}`,
    tidy(body),
    jsonLd.length ? `STRUCTURED DATA (JSON-LD):\n${jsonLd.join('\n').slice(0, 6000)}` : '',
  ];
  return parts.filter(Boolean).join('\n\n');
}

function tidy(text: string): string {
  const lines = text
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const l of lines) if (out[out.length - 1] !== l) out.push(l);
  return out.join('\n');
}

function extractLinks(html: string, baseUrl: string): FetchedPage['links'] {
  const $ = cheerio.load(html);
  const out: FetchedPage['links'] = [];
  $('a[href]').each((_, el) => {
    const raw = $(el).attr('href') ?? '';
    if (/^(mailto|tel|javascript):/i.test(raw) || raw.startsWith('#')) return;
    try {
      const href = new URL(raw, baseUrl);
      href.hash = '';
      out.push({ href: href.toString(), label: $(el).text().replace(/\s+/g, ' ').trim().slice(0, 80) });
    } catch {
      /* ignore malformed links */
    }
  });
  return out;
}

// ---------- choosing which links to follow ----------

/** Third-party sites we never crawl: social media, reviews, delivery and ordering platforms. */
const EXCLUDED_HOSTS =
  /(^|\.)(instagram|facebook|twitter|x|tiktok|youtube|yelp|google|goo|apple|doordash|ubereats|grubhub|postmates|caviar|seamless|toasttab|chownow|order\.online|squareup|clover|spoton|linktr|opentable|resy|exploretock|sevenrooms|tripadvisor)\./i;

const RESERVATION_HOSTS: [RegExp, string][] = [
  [/(^|\.)resy\.com$/i, 'resy'],
  [/(^|\.)opentable\.com$/i, 'opentable'],
  [/(^|\.)exploretock\.com$/i, 'tock'],
  [/(^|\.)sevenrooms\.com$/i, 'sevenrooms'],
  [/(^|\.)yelp\.com$/i, 'yelp'],
];

/** Booking platforms linked from the site: a cheap reservations signal without crawling those platforms. */
export function reservationPlatforms(links: FetchedPage['links']): { platform: string; href: string }[] {
  const found = new Map<string, string>();
  for (const { href } of links) {
    const host = new URL(href).hostname;
    for (const [re, platform] of RESERVATION_HOSTS) {
      if (re.test(host) && (platform !== 'yelp' || href.includes('/reservations'))) found.set(platform, href);
    }
  }
  return [...found].map(([platform, href]) => ({ platform, href }));
}

const LINK_SCORES: [RegExp, number][] = [
  [/menu|menus|food|dinner|lunch|brunch|eat/i, 3],
  [/hours|visit|location|find-us|contact/i, 2],
  [/reserv|book|private|event|group|parties|catering/i, 2],
  [/about|faq|allerg|gluten|vegan|vegetarian|halal|kosher|dietary/i, 2],
];

function registrableDomain(host: string): string {
  return host.replace(/^www\./, '').split('.').slice(-2).join('.');
}

/** Up to `max` same-site links (or PDFs) most likely to hold menu, hours, booking or dietary info. */
export function pickFollowLinks(home: FetchedPage, max: number): string[] {
  const siteDomain = registrableDomain(new URL(home.finalUrl).hostname);
  const scored = new Map<string, number>();
  for (const { href, label } of home.links) {
    const u = new URL(href);
    if (!/^https?:$/.test(u.protocol) || EXCLUDED_HOSTS.test(u.hostname)) continue;
    const isPdf = u.pathname.toLowerCase().endsWith('.pdf');
    const sameSite = registrableDomain(u.hostname) === siteDomain;
    if (!sameSite && !isPdf) continue;
    if (u.toString().replace(/\/$/, '') === home.finalUrl.replace(/\/$/, '')) continue;
    const haystack = `${u.pathname} ${label}`;
    let score = 0;
    for (const [re, s] of LINK_SCORES) if (re.test(haystack)) score += s;
    if (isPdf) score += 1;
    if (score > 0) scored.set(u.toString(), Math.max(score, scored.get(u.toString()) ?? 0));
  }
  return [...scored]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([href]) => href);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Run `fn` over `items` with at most `limit` running at once. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * File name for a restaurant's crawl summary and extraction output. Keyed by the OSM id,
 * which survives a database reload; the database's own row ids do not.
 */
export const crawlKey = (r: { osmId: string | null; id: string }) => (r.osmId ?? r.id).replace(/[^a-z0-9]+/gi, '-') + '.json';
