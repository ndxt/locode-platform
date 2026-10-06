import type { ContextValueSchema, PageSchema, StateFieldDef } from '@shenbi/schema';
import {
  inferContextSchemaFromType,
  inferContextValueSchemaFromValue,
  mergeContextValueSchema,
} from '@shenbi/schema';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type VariableCategory =
  | 'state'
  | 'params'
  | 'computed'
  | 'methods'
  | 'ds'
  | 'gateway'
  | 'page';
export type VariableOptionStatus = 'available' | 'missing';

export interface VariableOption {
  /** Display label, e.g. "loading" */
  label: string;
  /** Full path for insertion, e.g. "state.loading" */
  path: string;
  /** Raw value used by consumers when path is not the final stored value. */
  rawValue?: string;
  /** Category for color-coding */
  category: VariableCategory;
  /** Type hint shown next to the label */
  typeHint?: string;
  /** Future-facing normalized value type for filtering, e.g. array/object/string. */
  valueType?: string;
  /** Extensible metadata payload for future typed filters or diagnostics. */
  meta?: Record<string, unknown>;
  /** Whether this option currently exists in the schema-backed option list. */
  status?: VariableOptionStatus;
  /** Optional normalized reason for a missing option. */
  missingReason?: 'not_found';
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
      results.push(...expandObjectKeys(value, path, category, maxDepth, currentDepth + 1));
    }
  }
  return results;
}

function expandSchemaKeys(
  schema: ContextValueSchema | undefined,
  prefix: string,
  category: VariableCategory,
  maxDepth: number,
  currentDepth: number,
): VariableOption[] {
  if (!schema || currentDepth >= maxDepth || schema.kind === 'any') {
    return [];
  }
  const results: VariableOption[] = [];
  if (schema.kind === 'object') {
    for (const [key, child] of Object.entries(schema.properties ?? {})) {
      const path = `${prefix}.${key}`;
      results.push({
        label: key,
        path,
        category,
        typeHint: child.typeRef?.label ?? child.typeRef?.id ?? child.kind,
        valueType: child.kind,
        meta: {
          ...(child.typeRef ? { typeRef: child.typeRef } : {}),
          ...(child.source ? { source: child.source } : {}),
        },
        status: 'available',
      });
      results.push(...expandSchemaKeys(child, path, category, maxDepth, currentDepth + 1));
    }
    return results;
  }
  if (schema.kind === 'array' && schema.items) {
    results.push(
      ...expandSchemaKeys(schema.items, `${prefix}.0`, category, maxDepth, currentDepth + 1),
    );
    if (schema.items.kind === 'object') {
      for (const [key, child] of Object.entries(schema.items.properties ?? {})) {
        const path = `${prefix}.${key}`;
        results.push({
          label: key,
          path,
          category,
          typeHint: child.kind,
          valueType: child.kind,
          meta: {
            ...(child.typeRef ? { typeRef: child.typeRef } : {}),
            ...(child.source ? { source: child.source } : {}),
          },
          status: 'available',
        });
        results.push(...expandSchemaKeys(child, path, category, maxDepth, currentDepth + 1));
      }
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
    const contextSchema = mergeContextValueSchema(
      stateDef.schema,
      inferContextSchemaFromType(stateDef.type, stateDef.default),
    );
    results.push({
      label: key,
      path: `state.${key}`,
      rawValue: key,
      category: 'state',
      typeHint: contextSchema.typeRef?.label ?? contextSchema.typeRef?.id ?? contextSchema.kind,
      valueType: contextSchema.kind,
      meta: {
        scope: 'state',
        ...(contextSchema.typeRef ? { typeRef: contextSchema.typeRef } : {}),
        ...(contextSchema.source ? { source: contextSchema.source } : {}),
      },
      status: 'available',
    });
    const schemaChildren = expandSchemaKeys(contextSchema, `state.${key}`, 'state', maxDepth, 1);
    if (schemaChildren.length > 0) {
      results.push(...schemaChildren);
    } else if (
      stateDef.default &&
      typeof stateDef.default === 'object' &&
      !Array.isArray(stateDef.default)
    ) {
      results.push(...expandObjectKeys(stateDef.default, `state.${key}`, 'state', maxDepth, 1));
    }
  }

  // Params
  const paramKeys = new Set([
    ...Object.keys(schema.params ?? {}),
    ...Object.keys(schema.paramsSchema ?? {}),
  ]);
  for (const key of paramKeys) {
    const value = schema.params?.[key];
    const contextSchema = mergeContextValueSchema(
      schema.paramsSchema?.[key],
      inferContextValueSchemaFromValue(value),
    );
    results.push({
      label: key,
      path: `params.${key}`,
      rawValue: key,
      category: 'params',
      typeHint: contextSchema.typeRef?.label ?? contextSchema.typeRef?.id ?? contextSchema.kind,
      valueType: contextSchema.kind,
      meta: {
        scope: 'params',
        ...(contextSchema.typeRef ? { typeRef: contextSchema.typeRef } : {}),
        ...(contextSchema.source ? { source: contextSchema.source } : {}),
      },
      status: 'available',
    });
    const schemaChildren = expandSchemaKeys(contextSchema, `params.${key}`, 'params', maxDepth, 1);
    if (schemaChildren.length > 0) {
      results.push(...schemaChildren);
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      results.push(...expandObjectKeys(value, `params.${key}`, 'params', maxDepth, 1));
    }
  }

  // Computed
  for (const key of Object.keys(schema.computed ?? {})) {
    results.push({
      label: key,
      path: `computed.${key}`,
      rawValue: key,
      category: 'computed',
      typeHint: 'computed',
      valueType: 'computed',
      status: 'available',
    });
  }

  // Methods
  for (const [name, def] of Object.entries(schema.methods ?? {})) {
    const paramCount = def.body?.length ?? 0;
    results.push({
      label: name,
      path: `methods.${name}`,
      rawValue: name,
      category: 'methods',
      typeHint: `${paramCount} actions`,
      valueType: 'method',
      meta: { paramCount },
      status: 'available',
    });
  }

  // DataSources
  for (const key of Object.keys(schema.dataSources ?? {})) {
    results.push({
      label: key,
      path: `ds.${key}`,
      category: 'ds',
      typeHint: 'datasource',
      status: 'available',
    });
    results.push({
      label: `${key}.data`,
      path: `ds.${key}.data`,
      category: 'ds',
      typeHint: 'any',
      status: 'available',
    });
    results.push({
      label: `${key}.loading`,
      path: `ds.${key}.loading`,
      category: 'ds',
      typeHint: 'boolean',
      status: 'available',
    });
    results.push({
      label: `${key}.error`,
      path: `ds.${key}.error`,
      category: 'ds',
      typeHint: 'any',
      status: 'available',
    });
  }

  return results;
}

/**
 * Filter variables by a query string with fuzzy matching.
 */
export function filterVariables(variables: VariableOption[], query: string): VariableOption[] {
  if (!query) return variables;
  const lower = query.toLowerCase();
  return variables.filter(
    (v) => v.path.toLowerCase().includes(lower) || v.label.toLowerCase().includes(lower),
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
    gateway: [],
    page: [],
  };
  for (const v of variables) {
    groups[v.category].push(v);
  }
  return groups;
}

/** Category display metadata */
export const CATEGORY_META: Record<
  VariableCategory,
  { labelKey: string; color: string; icon: string }
> = {
  state: { labelKey: 'category.state', color: '#22c55e', icon: '◉' },
  params: { labelKey: 'category.params', color: '#3b82f6', icon: '◌' },
  computed: { labelKey: 'category.computed', color: '#8b5cf6', icon: '≈' },
  methods: { labelKey: 'category.methods', color: '#06b6d4', icon: 'ƒ' },
  ds: { labelKey: 'category.ds', color: '#6366f1', icon: '▣' },
  gateway: { labelKey: 'category.gateway', color: '#f59e0b', icon: '⚡' },
  page: { labelKey: 'category.page', color: '#ec4899', icon: '📄' },
};
