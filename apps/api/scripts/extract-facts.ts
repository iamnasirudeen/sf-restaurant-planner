/**
 * Turns crawled pages into Facts for DEEP-tier restaurants (src/kb/extraction.ts), then
 * recomputes each restaurant's searchable columns from all its Facts (src/kb/derive.ts).
 *
 * - Pages unchanged since the last extraction are not sent to the model again (--force to redo).
 * - Restaurants whose site was blocked, dead or nearly empty get a websiteStatus instead, so
 *   the agent knows to check the live web for them.
 * - Writes data/raw/extract/<id>.json (raw model output + checks) and data/raw/extract-report.json.
 *
 * Run: npm run kb:extract -w @planner/api [-- --limit=N] [-- --only=<id>,<id>] [-- --force] [-- --dry]
 */
import '../src/env';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import { crawlKey, pool } from '../src/kb/crawl';
import { deriveRestaurant } from '../src/kb/derive';
import {
  buildExtractionPrompt,
  EXTRACTION_SYSTEM_PROMPT,
  ExtractionStats,
  FactDraft,
  factsFromExtraction,
  PageText,
  SiteExtraction,
} from '../src/kb/extraction';
import { ttlFor } from '../src/kb/freshness';
import { modelsFor } from '../src/llm/models';
import { LlmError, OpenRouterClient, Usage } from '../src/llm/openrouter';

const DATA = path.resolve(__dirname, '../../../data/raw');
const EXTRACT_DIR = path.join(DATA, 'extract');
const CALLS_AT_ONCE = 6;

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  }),
) as Record<string, string>;

interface CrawlSummary {
  restaurantId: string;
  name: string;
  website: string;
  pages: { url: string; file: string; chars: number }[];
  failed: { url: string; reason: string; detail: string }[];
  reservationPlatforms: { platform: string; href: string }[];
}

interface Saved {
  pagesKey: string;
  extractedAt: string;
  modelServed: string;
  usage: Usage;
  extraction: SiteExtraction;
  stats: ExtractionStats;
}

function websiteStatus(s: CrawlSummary): string {
  if (!s.pages.length) {
    const first = s.failed[0];
    if (first?.reason === 'robots_disallowed') return 'robots';
    if (first?.reason === 'http_error' && /HTTP (401|403|429)/.test(first.detail)) return 'blocked';
    return 'unreachable';
  }
  return s.pages.reduce((n, p) => n + p.chars, 0) < 800 ? 'little_text' : 'ok';
}

async function main() {
  mkdirSync(EXTRACT_DIR, { recursive: true });
  const prisma = new PrismaClient();
  const llm = new OpenRouterClient();
  const dry = args.dry === 'true';
  if (!llm.configured && !dry) {
    console.error('OPENROUTER_API_KEY is not set in apps/api/.env. Run with --dry to only build prompts.');
    process.exit(2);
  }
  const models = modelsFor('extractor');

  let restaurants = await prisma.restaurant.findMany({
    where: { tier: 'DEEP', ...(args.only ? { id: { in: args.only.split(',') } } : {}) },
    select: { id: true, osmId: true, name: true, address: true },
    orderBy: { name: 'asc' },
  });
  if (args.limit) restaurants = restaurants.slice(0, Number(args.limit));

  const report = {
    restaurants: restaurants.length,
    byWebsiteStatus: {} as Record<string, number>,
    modelCalls: 0,
    reusedUnchanged: 0,
    llmFailures: [] as { name: string; reason: string; message: string }[],
    factsByField: {} as Record<string, number>,
    accepted: 0,
    rejectedQuote: 0,
    rejectedValue: 0,
    rejectionSamples: [] as { name: string; field: string; why: string }[],
    servedBy: {} as Record<string, number>,
    costUsd: 0,
    tokensIn: 0,
    tokensOut: 0,
  };

  let done = 0;
  await pool(restaurants, CALLS_AT_ONCE, async (r) => {
    const crawlFile = path.join(DATA, 'crawl', crawlKey(r));
    if (!existsSync(crawlFile)) return;
    const summary = JSON.parse(readFileSync(crawlFile, 'utf8')) as CrawlSummary;
    const status = websiteStatus(summary);
    report.byWebsiteStatus[status] = (report.byWebsiteStatus[status] ?? 0) + 1;

    const pages: PageText[] = summary.pages
      .map((p) => {
        const page = JSON.parse(readFileSync(path.join(DATA, 'pages', p.file), 'utf8'));
        return { url: page.url as string, text: page.text as string, fetchedAt: page.fetchedAt as string, hash: page.contentHash as string };
      })
      .filter((p) => p.text.length > 0);

    // Booking links found on the home page: a reservations signal that needs no model.
    const facts: (FactDraft & { method: string })[] = summary.reservationPlatforms.map((p) => ({
      field: 'reservations.platform',
      value: p,
      quote: p.href,
      sourceUrl: pages[0]?.url ?? summary.website,
      retrievedAt: new Date(pages[0]?.fetchedAt ?? Date.now()),
      ttlDays: ttlFor('reservations'),
      method: 'link-detect',
    }));

    const totalChars = pages.reduce((n, p) => n + p.text.length, 0);
    if (pages.length && totalChars >= 200) {
      // Re-extract when the pages, the prompt or the branch address change; otherwise reuse.
      const pagesKey = createHash('sha1')
        .update(pages.map((p) => `${p.url}#${(p as PageText & { hash: string }).hash}`).join('|'))
        .update(EXTRACTION_SYSTEM_PROMPT)
        .update(r.address ?? '')
        .digest('hex');
      const savedFile = path.join(EXTRACT_DIR, crawlKey(r));
      const previous = existsSync(savedFile) ? (JSON.parse(readFileSync(savedFile, 'utf8')) as Saved) : null;
      const prompt = buildExtractionPrompt(r.name, summary.website, pages, r.address);

      if (dry) {
        if (done++ === 0) console.log(`--- prompt for ${r.name} (${prompt.length} chars) ---\n${prompt.slice(0, 1500)}\n...`);
        return;
      }

      let saved: Saved | null = null;
      if (previous && previous.pagesKey === pagesKey && args.force !== 'true') {
        saved = previous;
        report.reusedUnchanged++;
      } else {
        try {
          const res = await llm.structured({
            name: `extract:${r.name}`,
            models,
            system: EXTRACTION_SYSTEM_PROMPT,
            user: prompt,
            schema: SiteExtraction,
            schemaName: 'site_extraction',
            maxTokens: 6000,
            timeoutMs: 90_000,
            reasoningEffort: 'low',
          });
          report.modelCalls++;
          const { stats } = factsFromExtraction(res.data, pages, summary.website);
          saved = { pagesKey, extractedAt: new Date().toISOString(), modelServed: res.modelServed, usage: res.usage, extraction: res.data, stats };
          writeFileSync(savedFile, JSON.stringify(saved, null, 1));
          report.costUsd += res.usage.costUsd ?? 0;
          report.tokensIn += res.usage.tokensIn;
          report.tokensOut += res.usage.tokensOut;
        } catch (e) {
          const err = e instanceof LlmError ? e : new LlmError(String(e), 'provider_error', models);
          report.llmFailures.push({ name: r.name, reason: err.reason, message: err.message.slice(0, 200) });
        }
      }

      if (saved) {
        const { facts: extracted, stats } = factsFromExtraction(saved.extraction, pages, summary.website);
        facts.push(...extracted.map((f) => ({ ...f, method: `llm-extract:${saved!.modelServed}` })));
        report.servedBy[saved.modelServed] = (report.servedBy[saved.modelServed] ?? 0) + 1;
        report.accepted += stats.accepted;
        report.rejectedQuote += stats.rejectedQuote;
        report.rejectedValue += stats.rejectedValue;
        for (const rej of stats.rejections) if (report.rejectionSamples.length < 40) report.rejectionSamples.push({ name: r.name, ...rej });
      }
    }
    if (dry) return;

    for (const f of facts) report.factsByField[f.field.split('.')[0]] = (report.factsByField[f.field.split('.')[0]] ?? 0) + 1;

    await prisma.$transaction(async (tx) => {
      await tx.fact.deleteMany({ where: { restaurantId: r.id, sourceType: 'WEBSITE' } });
      if (facts.length) {
        await tx.fact.createMany({
          data: facts.map((f) => ({
            restaurantId: r.id,
            field: f.field,
            value: f.value as Prisma.InputJsonValue,
            quote: f.quote,
            sourceUrl: f.sourceUrl,
            sourceType: 'WEBSITE' as const,
            method: f.method,
            retrievedAt: f.retrievedAt,
            ttlDays: f.ttlDays,
          })),
        });
      }
      const all = await tx.fact.findMany({ where: { restaurantId: r.id } });
      await tx.restaurant.update({
        where: { id: r.id },
        data: { ...deriveRestaurant(all), websiteStatus: status },
      });
    });

    done++;
    if (done % 10 === 0 || done === restaurants.length) console.log(`  ${done}/${restaurants.length} restaurants`);
  });

  if (dry) return prisma.$disconnect();
  writeFileSync(path.join(DATA, 'extract-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, rejectionSamples: report.rejectionSamples.slice(0, 8) }, null, 2));
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
