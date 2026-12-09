import OpeningHours from 'opening_hours';

/**
 * All opening hours are stored in OpenStreetMap's opening_hours syntax
 * ("Mo-Fr 11:00-22:00; Sa,Su 10:00-23:00; PH off"), whether they came from OSM or were
 * extracted from a restaurant's website, so one evaluator answers "open at this date and time?".
 */

// Tells the library which public-holiday calendar applies (US, California).
const SF_LOCATION = {
  lat: 37.7749,
  lon: -122.4194,
  address: { country_code: 'us', state: 'California' },
};

export function parseOpeningHours(value: string): OpeningHours | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return new OpeningHours(value, SF_LOCATION as any);
  } catch {
    return null;
  }
}

export function isValidOpeningHours(value: string): boolean {
  return parseOpeningHours(value) !== null;
}

/** True when the hours say something explicit about public holidays ("PH off", "PH 12:00-20:00"). */
export function coversPublicHolidays(value: string): boolean {
  return /\bPH\b/.test(value);
}

export type OpenState = 'open' | 'closed' | 'unknown';

/**
 * Is the place open at this San Francisco wall-clock date and time?
 * The Date is built from components, so the server's own timezone doesn't matter:
 * the library reads the same local components back.
 */
export function openStateAt(value: string, date: string, time: string): OpenState {
  const oh = parseOpeningHours(value);
  if (!oh) return 'unknown';
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const at = new Date(y, m - 1, d, hh, mm);
  if (oh.getUnknown(at)) return 'unknown';
  return oh.getState(at) ? 'open' : 'closed';
}
