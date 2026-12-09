// unpdf is ESM-only and ships .d.mts types that "moduleResolution": "node" can't resolve.
// We only use these two functions, loaded with a dynamic import.
declare module 'unpdf' {
  export function getDocumentProxy(data: Uint8Array): Promise<unknown>;
  export function extractText(
    pdf: unknown,
    options?: { mergePages?: boolean },
  ): Promise<{ totalPages: number; text: string | string[] }>;
}
