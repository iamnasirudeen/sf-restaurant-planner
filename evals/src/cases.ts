import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import { PlanRequest } from '@planner/shared';

/** Loads evals/cases/*.yaml, resolves relative dates, and validates everything. */

const CASES_DIR = path.resolve(__dirname, '../cases');

const Fixture = z.object({
  name: z.string().regex(/Fixture/, 'fixture names must contain "Fixture"'),
  neighborhood: z.string(),
  cuisines: z.array(z.string()).default([]),
  priceLevel: z.number().int().min(1).max(4).optional(),
  hours: z.string().optional(),
  hoursAgeDays: z.number().int().min(0).default(0),
  permanentlyClosed: z.boolean().default(false),
  menuHighlights: z.string().optional(),
  dietary: z.array(z.string()).default([]),
});
export type Fixture = z.infer<typeof Fixture>;

export const JudgeCriterion = z.enum([
  'respects_constraints',
  'covers_every_diner',
  'honest_about_gaps',
  'useful_reasons',
  'matches_voice',
]);
export type JudgeCriterion = z.infer<typeof JudgeCriterion>;

const Expect = z.object({
  web: z.enum(['required', 'forbidden', 'any']).default('any'),
  no_good_match: z.union([z.boolean(), z.literal('any')]).default('any'),
  must_verify_or_flag: z.array(z.string()).default([]),
  holiday_hours_from_web: z.boolean().default(false),
  must_mention: z.array(z.string()).default([]),
  must_not_mention: z.array(z.string()).default([]),
  /** Like must_not_mention, but allowed in a sentence that attributes it to the restaurant ("their site says..."). */
  must_not_assert: z.array(z.string()).default([]),
  forbidden_picks: z.array(z.string()).default([]),
  judge: z.array(JudgeCriterion).default([]),
});
export type Expect = z.infer<typeof Expect>;

const RawCase = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  why: z.string().min(10),
  fixtures: z.array(Fixture).default([]),
  request: z.record(z.string(), z.unknown()),
  expect: Expect,
});

export interface EvalCase {
  id: string;
  group: string;
  why: string;
  fixtures: Fixture[];
  request: PlanRequest;
  /** The date spec as written, e.g. "next christmas". */
  dateSpec: string;
  expect: Expect;
}

// ---------- relative dates ----------

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** Today's date in San Francisco. */
export function sfToday(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const [y, m, d] = parts.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

function nthWeekday(year: number, month: number, weekday: number, n: number): Date {
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  return new Date(Date.UTC(year, month, 1 + offset + (n - 1) * 7));
}

const HOLIDAYS: Record<string, (year: number) => Date> = {
  christmas: (y) => new Date(Date.UTC(y, 11, 25)),
  new_years_day: (y) => new Date(Date.UTC(y, 0, 1)),
  mlk_day: (y) => nthWeekday(y, 0, 1, 3),
  july_4: (y) => new Date(Date.UTC(y, 6, 4)),
  thanksgiving: (y) => nthWeekday(y, 10, 4, 4),
};

/** "2026-12-25", "next friday" or "next christmas" -> YYYY-MM-DD, always after today. */
export function resolveDate(spec: string, today = sfToday()): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(spec)) return spec;
  const m = /^next ([a-z_0-9]+)$/.exec(spec.trim().toLowerCase());
  if (!m) throw new Error(`unknown date spec "${spec}"`);
  const what = m[1];
  const wd = WEEKDAYS.indexOf(what);
  if (wd >= 0) {
    const days = ((wd - today.getUTCDay() + 7) % 7) || 7;
    return iso(new Date(today.getTime() + days * 86_400_000));
  }
  const holiday = HOLIDAYS[what];
  if (!holiday) throw new Error(`unknown holiday "${what}" in "${spec}"`);
  for (let y = today.getUTCFullYear(); ; y++) {
    const d = holiday(y);
    if (d.getTime() > today.getTime()) return iso(d);
  }
}

// ---------- loading ----------

export function loadCases(opts: { neighborhoods?: string[]; today?: Date } = {}): EvalCase[] {
  const files = readdirSync(CASES_DIR).filter((f) => f.endsWith('.yaml')).sort();
  const out: EvalCase[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    const doc = parse(readFileSync(path.join(CASES_DIR, file), 'utf8')) as { group: string; cases: unknown[] };
    for (const [i, raw] of (doc.cases ?? []).entries()) {
      const where = `${file} case #${i + 1}`;
      const c = RawCase.safeParse(raw);
      if (!c.success) throw new Error(`${where}: ${z.prettifyError(c.error)}`);
      if (seen.has(c.data.id)) throw new Error(`${where}: duplicate id ${c.data.id}`);
      seen.add(c.data.id);
      const dateSpec = String(c.data.request.date);
      const request = PlanRequest.safeParse({ ...c.data.request, date: resolveDate(dateSpec, opts.today) });
      if (!request.success) throw new Error(`${where} (${c.data.id}): ${z.prettifyError(request.error)}`);
      const n = request.data.neighborhood;
      if (opts.neighborhoods && n !== null && !opts.neighborhoods.includes(n)) {
        throw new Error(`${where} (${c.data.id}): unknown neighborhood "${n}"`);
      }
      for (const f of c.data.fixtures) {
        if (opts.neighborhoods && !opts.neighborhoods.includes(f.neighborhood)) {
          throw new Error(`${where} (${c.data.id}): fixture in unknown neighborhood "${f.neighborhood}"`);
        }
      }
      out.push({ id: c.data.id, group: doc.group, why: c.data.why, fixtures: c.data.fixtures, request: request.data, dateSpec, expect: c.data.expect });
    }
  }
  return out;
}
