/** Checks every eval case parses, its dates resolve and its neighborhoods exist. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadCases } from './cases';

const geo = JSON.parse(
  readFileSync(path.resolve(__dirname, '../../data/reference/sf-analysis-neighborhoods.geojson'), 'utf8'),
) as { features: { properties: { nhood: string } }[] };
const neighborhoods = geo.features.map((f) => f.properties.nhood);

const cases = loadCases({ neighborhoods });
const byGroup = new Map<string, number>();
for (const c of cases) byGroup.set(c.group, (byGroup.get(c.group) ?? 0) + 1);

console.log(`${cases.length} cases OK`);
console.table([...byGroup].map(([group, n]) => ({ group, cases: n })));
console.table(
  cases.map((c) => ({
    id: c.id,
    when: `${c.dateSpec} -> ${c.request.date} ${c.request.time}`,
    where: c.request.neighborhood ?? '(anywhere)',
    web: c.expect.web,
    judge: c.expect.judge.length,
  })),
);
