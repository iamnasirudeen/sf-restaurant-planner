/**
 * The quote rule, shared by KB extraction and web research: a claim is kept only if its quote
 * appears in text we actually retrieved (ignoring case, whitespace and curly quotes).
 */
export const normalizeForQuote = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

export interface SourceText {
  url: string;
  text: string;
}

/** The source containing the quote: the cited URL first, then any other. */
export function locateQuote(quote: string | null | undefined, citedUrl: string | null | undefined, sources: SourceText[]): SourceText | null {
  if (!quote || quote.trim().length < 3) return null;
  const q = normalizeForQuote(quote);
  const ordered = [...sources].sort((a, b) => Number(b.url === citedUrl) - Number(a.url === citedUrl));
  return ordered.find((s) => normalizeForQuote(s.text).includes(q)) ?? null;
}
