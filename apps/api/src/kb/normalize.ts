import { parsePhoneNumberFromString } from 'libphonenumber-js';

/** First valid number in the field, as E.164 (+14155550123). OSM sometimes lists several, split by ";". */
export function normalizePhone(raw: string | undefined): string | null {
  if (!raw) return null;
  for (const part of raw.split(/[;,]/)) {
    const parsed = parsePhoneNumberFromString(part.trim(), 'US');
    if (parsed?.isValid()) return parsed.number;
  }
  return null;
}

/** First URL in the field, with a scheme, without fragment or trailing slash. */
export function normalizeWebsite(raw: string | undefined): string | null {
  if (!raw) return null;
  const first = raw.split(';')[0].trim();
  if (!first) return null;
  const withScheme = /^https?:\/\//i.test(first) ? first : `https://${first}`;
  try {
    const url = new URL(withScheme);
    if (!url.hostname.includes('.')) return null;
    url.hash = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

/** OSM cuisine tag "mexican;burger" -> ["mexican", "burger"]. */
export function parseCuisines(raw: string | undefined): string[] {
  if (!raw) return [];
  const out = raw
    .split(';')
    .map((c) => c.trim().toLowerCase().replace(/\s+/g, '_'))
    .filter(Boolean);
  return [...new Set(out)];
}

export function composeAddress(tags: Record<string, string>): string | null {
  const street = tags['addr:street'];
  if (!street) return null;
  const line1 = [tags['addr:housenumber'], street].filter(Boolean).join(' ');
  const city = tags['addr:city'] ?? 'San Francisco';
  const postcode = tags['addr:postcode'];
  return `${line1}, ${city}, CA${postcode ? ` ${postcode}` : ''}`;
}

/** Lowercased name with punctuation removed, for de-duplication. */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
