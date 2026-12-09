import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type Redis from 'ioredis';
import { fetchPage } from '../kb/crawl';

/**
 * The two live-web tools the researcher can call (docs/DECISIONS.md D11):
 *   search(query)  -> Tavily results (title, url, snippet)
 *   fetch(url)     -> page text, via the same polite fetcher as the crawler (robots.txt respected)
 *
 * Results are cached in Redis for 24 hours. For evals, a "cassette" records every result to
 * disk on the first run and replays it afterwards, so regression runs see the same web and
 * spend no search credits (docs/PLAN.md §6).
 */

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface PageResult {
  url: string;
  ok: boolean;
  text: string;
  reason: string | null;
}

/** off: always live. record: live, then saved. replay: saved only. auto: replay if saved, else record. */
export type CassetteMode = 'off' | 'record' | 'replay' | 'auto';

export interface WebToolsOptions {
  tavilyKey?: string;
  redis?: Redis | null;
  cassetteMode?: CassetteMode;
  cassetteDir?: string;
}

const CACHE_TTL_SECONDS = 24 * 3600;
const PAGE_CHARS = 8000;
const SNIPPET_CHARS = 600;

export class WebTools {
  private readonly tavilyKey: string | undefined;
  private readonly redis: Redis | null;
  private readonly mode: CassetteMode;
  private readonly dir: string | null;
  stats = { searches: 0, fetches: 0, cacheHits: 0, replayed: 0 };

  constructor(opts: WebToolsOptions = {}) {
    this.tavilyKey = opts.tavilyKey ?? process.env.TAVILY_API_KEY;
    this.redis = opts.redis ?? null;
    this.mode = opts.cassetteMode ?? ((process.env.WEB_CASSETTE_MODE as CassetteMode) || 'off');
    this.dir = opts.cassetteDir ?? process.env.WEB_CASSETTE_DIR ?? null;
    if (this.mode !== 'off' && this.dir) mkdirSync(this.dir, { recursive: true });
  }

  async search(query: string, maxResults = 5): Promise<SearchResult[]> {
    this.stats.searches++;
    return this.cached(`search:${maxResults}:${query.trim().toLowerCase()}`, async () => {
      if (!this.tavilyKey) throw new Error('TAVILY_API_KEY is not set');
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.tavilyKey}` },
        body: JSON.stringify({ query, max_results: maxResults, search_depth: 'basic', include_answer: false }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
      const body = (await res.json()) as { results?: { title: string; url: string; content: string }[] };
      return (body.results ?? []).map((r) => ({ title: r.title, url: r.url, snippet: (r.content ?? '').slice(0, SNIPPET_CHARS) }));
    });
  }

  async fetch(url: string): Promise<PageResult> {
    this.stats.fetches++;
    return this.cached(`page:${url}`, async () => {
      const out = await fetchPage(url);
      if (!out.ok) return { url, ok: false, text: '', reason: `${out.reason}: ${out.detail}` };
      return { url: out.page.finalUrl, ok: true, text: out.page.text.slice(0, PAGE_CHARS), reason: null };
    });
  }

  private async cached<T>(key: string, live: () => Promise<T>): Promise<T> {
    const hash = createHash('sha1').update(key).digest('hex');
    const file = this.dir ? path.join(this.dir, `${hash}.json`) : null;

    if (file && (this.mode === 'replay' || this.mode === 'auto') && existsSync(file)) {
      this.stats.replayed++;
      return (JSON.parse(readFileSync(file, 'utf8')) as { value: T }).value;
    }
    if (this.mode === 'replay') {
      throw new Error(`not in cassette (replay mode): ${key.slice(0, 120)}`);
    }
    if (this.redis && this.mode === 'off') {
      try {
        const hit = await this.redis.get(`web:${hash}`);
        if (hit) {
          this.stats.cacheHits++;
          return JSON.parse(hit) as T;
        }
      } catch {
        /* cache is optional */
      }
    }
    const value = await live();
    if (this.redis && this.mode === 'off') {
      this.redis.set(`web:${hash}`, JSON.stringify(value), 'EX', CACHE_TTL_SECONDS).catch(() => undefined);
    }
    if (file && (this.mode === 'record' || this.mode === 'auto')) {
      writeFileSync(file, JSON.stringify({ key, recordedAt: new Date().toISOString(), value }, null, 1));
    }
    return value;
  }
}
