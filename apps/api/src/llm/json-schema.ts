import { z } from 'zod';

/**
 * Turns a zod schema into a JSON Schema that strict structured-output modes accept:
 * every object closed (additionalProperties: false) with all properties required
 * (optional values are modeled as nullable), and validation keywords that some providers
 * reject (lengths, ranges, patterns) removed. zod still enforces those after parsing.
 */
const DROPPED_KEYWORDS = new Set([
  '$schema',
  'title',
  'default',
  'pattern',
  'format',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
]);

export function toStrictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: 'draft-7', io: 'output', unrepresentable: 'any' });
  return strictify(json) as Record<string, unknown>;
}

function strictify(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strictify);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (DROPPED_KEYWORDS.has(key)) continue;
    if (key === 'properties' && value && typeof value === 'object') {
      // Property names are data, not keywords: keep them all, strictify their schemas.
      out.properties = Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([name, sub]) => [name, strictify(sub)]),
      );
      continue;
    }
    out[key] = strictify(value);
  }
  if (out.type === 'object' && out.properties) {
    out.additionalProperties = false;
    out.required = Object.keys(out.properties as Record<string, unknown>);
  }
  return out;
}
