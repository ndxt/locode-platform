import type { PageSchema, StateFieldDef } from '@shenbi/schema';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type VariableCategory = 'state' | 'params' | 'computed' | 'methods' | 'ds';

export interface VariableOption {
  /** Display label, e.g. "loading" */
  label: string;
  /** Full path for insertion, e.g. "state.loading" */
  path: string;
  /** Category for color-coding */
  category: VariableCategory;
  /** Type hint shown next to the label */
  typeHint?: string;
}

// ---------------------------------------------------------------------------
// Extraction helpers
// ---------------------------------------------------------------------------

function expandObjectKeys(
  obj: unknown,
  prefix: string,
  category: VariableCategory,
  maxDepth: number,
  currentDepth: number,
): VariableOption[] {
  if (currentDepth >= maxDepth || !obj || typeof obj !== 'object') {
    return [];
  }
  const results: VariableOption[] = [];
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key;
    const typeHint = Array.isArray(value)
      ? 'array'
      : value !== null && typeof value === 'object'
        ? 'object'
        : typeof value;
    results.push({ label: key, path, category, typeHint });
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      results.push(
        ...expandObjectKeys(value, path, category, maxDepth, currentDepth + 1),
      );
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Extract all available variable paths from a PageSchema.
 * Used to populate the autocomplete menu.
 */
export function extractVariables(
  schema: PageSchema | undefined,
  options?: { maxDepth?: number },
): VariableOption[] {
  if (!schema) return [];
  const maxDepth = options?.maxDepth ?? 2;
  const results: VariableOption[] = [];

  // State
  for (const [key, def] of Object.entries(schema.state ?? {})) {
    const stateDef = def as StateFieldDef;
    results.push({
      label: key,
      path: `state.${key}`,
      category: 'state',
      typeHint: stateDef.type ?? 'any',
    });
    // Expand default value if it's an object
    if (
      stateDef.default &&
      typeof stateDef.default === 'object' &&
      !Array.isArray(stateDef.default)
    ) {
      results.push(
        ...expandObjectKeys(stateDef.default, `state.${key}`, 'state', maxDepth, 1),
      );
    }
  }

  // Params
  for (const [key, value] of Object.entries(schema.params ?? {})) {
    results.push({
      label: key,
      path: `params.${key}`,
      category: 'params',
      typeHint: typeof value,
    });
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      results.push(
        ...expandObjectKeys(value, `params.${key}`, 'params', maxDepth, 1),
      );
    }
  }

  // Computed
  for (const key of Object.keys(schema.computed ?? {})) {
    results.push({
      label: key,
      path: `computed.${key}`,
      category: 'computed',
      typeHint: 'computed',
    });
  }

  // Methods
  for (const [name, def] of Object.entries(schema.methods ?? {})) {
    const paramCount = def.body?.length ?? 0;
    results.push({
      label: name,
      path: `methods.${name}`,
      category: 'methods',
      typeHint: `${paramCount} actions`,
    });
  }

  // DataSources
  for (const key of Object.keys(schema.dataSources ?? {})) {
    results.push({ label: key, path: `ds.${key}`, category: 'ds', typeHint: 'datasource' });
    results.push({ label: `${key}.data`, path: `ds.${key}.data`, category: 'ds', typeHint: 'any' });
    results.push({ label: `${key}.loading`, path: `ds.${key}.loading`, category: 'ds', typeHint: 'boolean' });
    results.push({ label: `${key}.error`, path: `ds.${key}.error`, category: 'ds', typeHint: 'any' });
  }

  return results;
}

/**
 * Filter variables by a query string with fuzzy matching.
 */
export function filterVariables(
  variables: VariableOption[],
  query: string,
): VariableOption[] {
  if (!query) return variables;
  const lower = query.toLowerCase();
  return variables.filter(
    (v) =>
      v.path.toLowerCase().includes(lower) ||
      v.label.toLowerCase().includes(lower),
  );
}

/**
 * Group variables by category for display.
 */
export function groupByCategory(
  variables: VariableOption[],
): Record<VariableCategory, VariableOption[]> {
  const groups: Record<VariableCategory, VariableOption[]> = {
    state: [],
    params: [],
    computed: [],
    methods: [],
    ds: [],
  };
  for (const v of variables) {
    groups[v.category].push(v);
  }
  return groups;
}

/** Category display metadata */
export const CATEGORY_META: Record<
  VariableCategory,
  { label: string; color: string; icon: string }
> = {
  state: { label: 'State', color: '#22c55e', icon: '📦' },
  params: { label: 'Params', color: '#6366f1', icon: '📋' },
  computed: { label: 'Computed', color: '#f97316', icon: '⚡' },
  methods: { label: 'Methods', color: '#eab308', icon: '🔗' },
  ds: { label: 'DataSource', color: '#3b82f6', icon: '🌐' },
};
