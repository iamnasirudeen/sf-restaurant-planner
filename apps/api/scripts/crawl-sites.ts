/**
 * Crawls the websites of DEEP-tier restaurants and saves page text for extraction.
 *
 * Per restaurant: the home page, then up to 3 of its own pages most likely to hold menu,
 * hours, booking or dietary information (PDF menus included). 1 second between requests
 * to the same site; 8 sites at a time. Pages go to data/raw/pages/, one JSON per page,
 * and a Snapshot row records each URL's content hash so a refresh can skip unchanged pages.
 *
 * Run: npm run kb:crawl -w @planner/api [-- --only=<restaurantId>] [-- --limit=N]
 */
import '../src/env';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { DEEP_NEIGHBORHOODS } from '../src/kb/coverage';
import { crawlKey, fetchPage, FetchOutcome, pickFollowLinks, pool, reservationPlatforms, sleep } from '../src/kb/crawl';

const DATA = path.resolve(__dirname, '../../../data/raw');
const PAGES_DIR = path.join(DATA, 'pages');
const CRAWL_DIR = path.join(DATA, 'crawl');
const EXTRA_PAGES = 3;
const SITES_AT_ONCE = 8;
const SAME_SITE_DELAY_MS = 1000;

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=') as [string, string]),
);

export const pageFile = (url: string) => createHash('sha1').update(url).digest('hex') + '.json';

async function main() {
  mkdirSync(PAGES_DIR, { recursive: true });
  mkdirSync(CRAWL_DIR, { recursive: true });
  const prisma = new PrismaClient();

  // Tier comes from code (src/kb/coverage.ts) so the choice is reproducible.
  await prisma.restaurant.updateMany({ where: { neighborhood: { in: [...DEEP_NEIGHBORHOODS] } }, data: { tier: 'DEEP' } });
  await prisma.restaurant.updateMany({ where: { neighborhood: { notIn: [...DEEP_NEIGHBORHOODS] } }, data: { tier: 'BASIC' } });

  let restaurants = await prisma.restaurant.findMany({
    where: { tier: 'DEEP', ...(args.only ? { id: args.only } : {}) },
    select: { id: true, osmId: true, name: true, website: true, neighborhood: true },
    orderBy: { name: 'asc' },
  });
  if (args.limit) restaurants = restaurants.slice(0, Number(args.limit));
  console.log(`Crawling ${restaurants.length} DEEP restaurants, ${SITES_AT_ONCE} sites at a time`);

  const failures: Record<string, number> = {};
  let pagesSaved = 0;
  let done = 0;

  const record = async (outcome: FetchOutcome) => {
    if (!outcome.ok) {
      failures[outcome.reason] = (failures[outcome.reason] ?? 0) + 1;
      if (outcome.reason === 'robots_disallowed') {
        await prisma.snapshot.upsert({
          where: { url: outcome.url },
          create: { url: outcome.url, contentHash: '', fetchedAt: new Date(), httpStatus: 0, robotsAllowed: false },
          update: { fetchedAt: new Date(), robotsAllowed: false },
        });
      }
      return null;
    }
    const { page } = outcome;
    const file = pageFile(page.url);
    writeFileSync(path.join(PAGES_DIR, file), JSON.stringify({ ...page, links: undefined }, null, 1));
    await prisma.snapshot.upsert({
      where: { url: page.url },
      create: { url: page.url, contentHash: page.contentHash, fetchedAt: new Date(page.fetchedAt), httpStatus: page.status, robotsAllowed: true },
      update: { contentHash: page.contentHash, fetchedAt: new Date(page.fetchedAt), httpStatus: page.status, robotsAllowed: true },
    });
    pagesSaved++;
    return file;
  };

  const summaries = await pool(restaurants, SITES_AT_ONCE, async (r) => {
    const summary = {
      restaurantId: r.id,
      osmId: r.osmId,
      name: r.name,
      neighborhood: r.neighborhood,
      website: r.website,
      pages: [] as { url: string; file: string; chars: number }[],
      failed: [] as { url: string; reason: string; detail: string }[],
      reservationPlatforms: [] as { platform: string; href: string }[],
    };
    const home = await fetchPage(r.website);
    const homeFile = await record(home);
    if (!home.ok) {
      summary.failed.push({ url: home.url, reason: home.reason, detail: home.detail });
    } else {
      summary.pages.push({ url: home.page.url, file: homeFile!, chars: home.page.text.length });
      summary.reservationPlatforms = reservationPlatforms(home.page.links);
      for (const url of pickFollowLinks(home.page, EXTRA_PAGES)) {
        await sleep(SAME_SITE_DELAY_MS);
        const sub = await fetchPage(url);
        const file = await record(sub);
        if (sub.ok) summary.pages.push({ url, file: file!, chars: sub.page.text.length });
        else summary.failed.push({ url, reason: sub.reason, detail: sub.detail });
      }
    }
    writeFileSync(path.join(CRAWL_DIR, crawlKey(r)), JSON.stringify(summary, null, 1));
    done++;
    if (done % 10 === 0 || done === restaurants.length) console.log(`  ${done}/${restaurants.length} sites`);
    return summary;
  });

  const reached = summaries.filter((s) => s.pages.length > 0);
  const report = {
    finishedAt: new Date().toISOString(),
    restaurants: restaurants.length,
    sitesReached: reached.length,
    sitesUnreachable: summaries.filter((s) => s.pages.length === 0).map((s) => ({ name: s.name, website: s.website, reason: s.failed[0]?.reason, detail: s.failed[0]?.detail })),
    pagesSaved,
    failuresByReason: failures,
    sitesWithLittleText: reached.filter((s) => s.pages.reduce((n, p) => n + p.chars, 0) < 800).map((s) => s.name),
    sitesWithBookingLink: summaries.filter((s) => s.reservationPlatforms.length > 0).length,
  };
  writeFileSync(path.join(DATA, 'crawl-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, sitesUnreachable: report.sitesUnreachable.length, sitesWithLittleText: report.sitesWithLittleText.length }, null, 2));
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
