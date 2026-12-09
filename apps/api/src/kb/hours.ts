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

/**
 * Holiday hours a restaurant's own site states ("Closed Christmas Day", "Christmas Eve 4-9pm").
 * Stored as Facts with field "hours.special" and checked before the weekly hours on those days.
 */
export const SPECIAL_DAY_KEYS = [
  'christmas_eve',
  'christmas_day',
  'new_years_eve',
  'new_years_day',
  'thanksgiving',
  'july_4',
  'all_public_holidays',
] as const;
export type SpecialDayKey = (typeof SPECIAL_DAY_KEYS)[number];

/** Which stored holiday rules apply on this date (most specific first). */
export function specialDayKeysFor(date: string, isPublicHoliday: boolean): SpecialDayKey[] {
  const [y, m, d] = date.split('-').map(Number);
  const keys: SpecialDayKey[] = [];
  const md = `${m}-${d}`;
  if (md === '12-24') keys.push('christmas_eve');
  if (md === '12-25') keys.push('christmas_day');
  if (md === '12-31') keys.push('new_years_eve');
  if (md === '1-1') keys.push('new_years_day');
  if (md === '7-4') keys.push('july_4');
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (m === 11 && weekday === 4 && d >= 22 && d <= 28) keys.push('thanksgiving');
  if (isPublicHoliday) keys.push('all_public_holidays');
  return keys;
}

/** "off" or "16:00-21:00" / "11:00-14:00,17:00-22:00". */
export const SPECIAL_HOURS_PATTERN = /^(off|\d{2}:\d{2}-\d{2}:\d{2}(,\d{2}:\d{2}-\d{2}:\d{2})*)$/;

/** Open at HH:MM under a special-hours value? Ranges past midnight ("18:00-01:00") count to midnight. */
export function openUnderSpecialHours(hours: string, time: string): boolean {
  if (hours === 'off') return false;
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const at = toMin(time);
  return hours.split(',').some((range) => {
    const [from, to] = range.split('-').map(toMin);
    return to > from ? at >= from && at < to : at >= from;
  });
}

const HOLIDAY_WORDS =
  /holiday|christmas|xmas|new year|thanksgiving|martin luther king|\bmlk\b|independence|july 4|4th of july|presidents|memorial day|labor day|veterans|dec(ember)?\.? ?(24|25|31)\b|jan(uary)?\.? ?1(st)?\b|\b12\/(24|25|31)\b|\b0?1\/0?1\b/i;

/**
 * True when a source's own words address the holiday: a page that only lists regular weekly hours
 * says nothing about whether the place opens on Christmas Day. Used by the checker (a web hours
 * finding only verifies a holiday when its quote mentions it) and by the eval check holiday_hours_source.
 */
export function mentionsHoliday(text: string, holidayName: string): boolean {
  if (HOLIDAY_WORDS.test(text)) return true;
  const words = holidayName.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && w !== 'day');
  return words.length > 0 && words.some((w) => text.toLowerCase().includes(w));
}
