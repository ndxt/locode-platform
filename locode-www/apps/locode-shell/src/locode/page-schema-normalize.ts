import type { PageSchema } from '@shenbi/schema';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeValue(item));
  }
  if (!isRecord(value)) {
    return value;
  }

  const normalized: Record<string, unknown> = {};
  for (const [key, childValue] of Object.entries(value)) {
    if (key === '_component') {
      continue;
    }
    normalized[key] = normalizeValue(childValue);
  }

  if (
    typeof value._component === 'string' &&
    value._component.trim() &&
    typeof normalized.component !== 'string'
  ) {
    normalized.component = value._component.trim();
  }

  return normalized;
}

export function normalizeLocodePageSchema(schema: PageSchema): PageSchema {
  return normalizeValue(schema) as PageSchema;
}

export function normalizeLocodePageDefinition<T extends Record<string, unknown>>(definition: T): T {
  return normalizeValue(definition) as T;
}
