import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * San Francisco's 41 "Analysis Neighborhoods" (DataSF dataset j2bu-swwd).
 * Used at ingestion time to assign each restaurant to a neighborhood by point-in-polygon.
 */

type Position = [number, number]; // [lng, lat]
type Ring = Position[];
type Polygon = Ring[]; // outer ring, then holes

export interface Neighborhood {
  name: string;
  polygons: Polygon[];
  bbox: [number, number, number, number]; // minLng, minLat, maxLng, maxLat
}

const DEFAULT_GEOJSON = path.resolve(
  __dirname,
  '../../../../data/reference/sf-analysis-neighborhoods.geojson',
);

let cache: Neighborhood[] | null = null;

export function loadNeighborhoods(file = DEFAULT_GEOJSON): Neighborhood[] {
  if (cache) return cache;
  const geo = JSON.parse(readFileSync(file, 'utf8')) as {
    features: { properties: { nhood: string }; geometry: { type: string; coordinates: unknown } }[];
  };
  cache = geo.features.map((f) => {
    const polygons =
      f.geometry.type === 'MultiPolygon'
        ? (f.geometry.coordinates as Polygon[])
        : [f.geometry.coordinates as Polygon];
    let [minLng, minLat, maxLng, maxLat] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const poly of polygons)
      for (const [lng, lat] of poly[0]) {
        minLng = Math.min(minLng, lng);
        maxLng = Math.max(maxLng, lng);
        minLat = Math.min(minLat, lat);
        maxLat = Math.max(maxLat, lat);
      }
    return { name: f.properties.nhood, polygons, bbox: [minLng, minLat, maxLng, maxLat] };
  });
  return cache;
}

function inRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inPolygon(lng: number, lat: number, poly: Polygon): boolean {
  if (!inRing(lng, lat, poly[0])) return false;
  for (let h = 1; h < poly.length; h++) if (inRing(lng, lat, poly[h])) return false;
  return true;
}

/** The neighborhood containing the point, or null when it is outside San Francisco. */
export function neighborhoodAt(lng: number, lat: number): string | null {
  for (const n of loadNeighborhoods()) {
    const [minLng, minLat, maxLng, maxLat] = n.bbox;
    if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) continue;
    if (n.polygons.some((p) => inPolygon(lng, lat, p))) return n.name;
  }
  return null;
}
