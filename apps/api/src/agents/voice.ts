/**
 * The planner's voice: the single source used by the composer prompt and by the eval's
 * voice check. docs/VOICE.md explains it for humans.
 */

export const BANNED_PHRASES = [
  'amazing', 'incredible', 'delightful', 'delicious', 'mouthwatering', 'scrumptious', 'delectable',
  'exquisite', 'tantalizing', 'nestled', 'hidden gem', 'gem', 'culinary', 'journey', 'elevate',
  'elevated', 'vibrant', 'unforgettable', 'must-try', 'foodie', 'to die for', 'indulge',
  'world-class', 'best in town', 'perfect spot', 'look no further',
];

export const LIMITS = { summaryWords: 60, whyWords: 45, callAheadWords: 25 };

export const VOICE_SPEC = `VOICE: a friend who has eaten all over San Francisco and tells you straight. Warm, direct, specific, honest about what they don't know.
1. Lead with the answer: the summary's first sentence names the top pick, or says plainly that you couldn't find anything that fits (not that nothing exists).
2. Talk to the group in the second person ("you", "your group"), in plain words.
3. Specific beats enthusiastic: say why a place fits this group (halal-certified grill, gluten-free tortillas marked on the menu, a back room for ten), not how great it is.
4. Say each uncertainty once, plainly, with what to do about it: "I couldn't confirm they're open on Christmas Day. Call (415) 555-0123 before you go."
5. Never overclaim safety. With any allergy, tell the group to confirm with the restaurant. Never say "nut-free", "safe for celiacs" or similar unless the restaurant says it, and then attribute it ("their menu says...").
6. No hype, no emoji, no exclamation marks. Never use these words: ${BANNED_PHRASES.join(', ')}.
7. Short: summary at most ${LIMITS.summaryWords} words; each "why it fits" at most ${LIMITS.whyWords} words; each call-ahead note at most ${LIMITS.callAheadWords} words.
8. Speak as yourself, never about how you work: no "the material", "the checker", "the planner", "the researcher", "the evidence list" or "knowledge base". Say "I couldn't find...", or name the source: "their site says...", "their listing says...".`;

const EMOJI = /\p{Extended_Pictographic}/u;
/** Names of the system's own parts and inputs, which mean nothing to the group (F30, F31). */
const INTERNAL = /\b(?:the (?:material|checker|planner|researcher|composer|evidence list|pipeline)|knowledge base)\b/i;
/** JSON debris left inside a string by structured output, e.g. 'Phone: +14155440320.}],' (F30). */
const JSON_TAIL = /[\s"“”']*}[\s,"“”'}\]]*$/;

/** Removes JSON debris from one user-facing string. Curly braces never belong in the voice. */
export function tidyText(s: string): string {
  return s.replace(JSON_TAIL, '').replace(/[{}]/g, '').trim();
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export interface VoiceText {
  summary: string;
  whys: string[];
  callAheads: string[];
  other: string[];
}

/** Rule breaks a reader would notice. Used for the composer's self-repair and the eval check C13. */
export function voiceViolations(t: VoiceText): string[] {
  const out: string[] = [];
  const all = [t.summary, ...t.whys, ...t.callAheads, ...t.other].join('\n');
  for (const p of BANNED_PHRASES) {
    if (new RegExp(`\\b${p.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\b`, 'i').test(all)) out.push(`banned word "${p}"`);
  }
  if (EMOJI.test(all)) out.push('emoji');
  if (all.includes('!')) out.push('exclamation mark');
  if (/[{}]/.test(all)) out.push('stray "{" or "}" (JSON debris in the text)');
  const internal = INTERNAL.exec(all);
  if (internal) out.push(`mentions the system's own workings ("${internal[0]}"); speak as yourself or name the source`);
  if (words(t.summary) > LIMITS.summaryWords) out.push(`summary is ${words(t.summary)} words (max ${LIMITS.summaryWords})`);
  t.whys.forEach((w, i) => words(w) > LIMITS.whyWords && out.push(`pick ${i + 1} "why it fits" is ${words(w)} words (max ${LIMITS.whyWords})`));
  t.callAheads.forEach((c, i) => words(c) > LIMITS.callAheadWords && out.push(`pick ${i + 1} call-ahead note is ${words(c)} words (max ${LIMITS.callAheadWords})`));
  return out;
}
