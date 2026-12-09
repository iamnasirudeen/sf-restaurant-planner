/**
 * Which neighborhoods get the DEEP tier (menus, dietary evidence and hours from each
 * restaurant's own website). Chosen from the OSM ingest report; reasons in docs/DECISIONS.md D14.
 * Everything else is BASIC, and a BASIC area always triggers the live web step.
 */
export const DEEP_NEIGHBORHOODS = ['Mission', 'Tenderloin', 'Hayes Valley'] as const;

export function isDeepNeighborhood(name: string | null | undefined): boolean {
  return !!name && (DEEP_NEIGHBORHOODS as readonly string[]).includes(name);
}
