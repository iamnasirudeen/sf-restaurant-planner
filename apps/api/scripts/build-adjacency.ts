/**
 * Precomputes which San Francisco neighborhoods border each other, for "try next door"
 * relaxations. Two neighborhoods are adjacent when their boundaries share a vertex
 * (snapped to a ~40 m grid). Writes src/kb/neighborhood-adjacency.json.
 *
 * Run: npx tsx scripts/build-adjacency.ts (from apps/api)
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadNeighborhoods } from '../src/kb/neighborhoods';

const CELL = 0.0004; // degrees, ~40 m at SF's latitude

const cellsOf = new Map<string, Set<string>>();
for (const n of loadNeighborhoods()) {
  const cells = new Set<string>();
  for (const poly of n.polygons)
    for (const ring of poly) for (const [lng, lat] of ring) cells.add(`${Math.round(lng / CELL)},${Math.round(lat / CELL)}`);
  cellsOf.set(n.name, cells);
}

const adjacency: Record<string, string[]> = {};
const names = [...cellsOf.keys()].sort();
for (const a of names) adjacency[a] = [];
for (let i = 0; i < names.length; i++)
  for (let j = i + 1; j < names.length; j++) {
    const [a, b] = [names[i], names[j]];
    const small = cellsOf.get(a)!.size < cellsOf.get(b)!.size ? cellsOf.get(a)! : cellsOf.get(b)!;
    const big = small === cellsOf.get(a) ? cellsOf.get(b)! : cellsOf.get(a)!;
    for (const c of small)
      if (big.has(c)) {
        adjacency[a].push(b);
        adjacency[b].push(a);
        break;
      }
  }

const out = path.resolve(__dirname, '../src/kb/neighborhood-adjacency.json');
writeFileSync(out, JSON.stringify(adjacency, null, 2) + '\n');
for (const n of ['Mission', 'Tenderloin', 'Hayes Valley', 'Sunset/Parkside', 'Bayview Hunters Point', 'North Beach', 'Treasure Island'])
  console.log(`${n}: ${adjacency[n].join(', ') || '(none)'}`);
