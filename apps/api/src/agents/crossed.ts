/**
 * Catches text written for one pick but attached to another: the eval found the composer writing
 * Shizen's description, and its phone number, under Kitava Kitchen. Used by the composer (repair,
 * then plain code text) and by the eval check C20.
 *
 * A pick's text is "crossed" when it carries another pick's phone number, or names another pick
 * without naming itself. Mentioning another pick alongside its own name ("quieter than Shizen")
 * is allowed.
 */

export interface PickText {
  name: string;
  phone: string | null;
  texts: string[];
}

const digits = (s: string) => s.replace(/\D/g, '');

export function crossedPicks(picks: PickText[]): { index: number; describes: string }[] {
  const out: { index: number; describes: string }[] = [];
  picks.forEach((p, i) => {
    const text = p.texts.join('\n');
    const lower = text.toLowerCase();
    const namesSelf = lower.includes(p.name.toLowerCase());
    // Phone numbers are compared as their last 10 digits, within each run of digits and separators.
    const phoneRuns = (text.match(/[+\d][\d\s().-]{8,}\d/g) ?? []).map((r) => digits(r).slice(-10));
    for (const [j, other] of picks.entries()) {
      if (j === i) continue;
      const otherPhone = other.phone ? digits(other.phone).slice(-10) : '';
      const ownPhone = p.phone ? digits(p.phone).slice(-10) : '';
      const hasOtherPhone = otherPhone.length === 10 && otherPhone !== ownPhone && phoneRuns.includes(otherPhone);
      const namesOther = lower.includes(other.name.toLowerCase());
      if (hasOtherPhone || (namesOther && !namesSelf)) out.push({ index: i, describes: other.name });
    }
  });
  return out;
}
