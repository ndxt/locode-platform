import { randomUUID } from 'node:crypto';
import {
  compileAgentForm,
  validateAgentFormValues,
  type AgentFormField,
  type AgentFormObject,
} from '@shenbi/schema';
import { RuntimePolicyError } from './runtimePolicy.js';

export interface RuntimeSelectionSource {
  optApiId: string;
  definitionDigest: string;
  values: AgentFormObject;
}
export interface RuntimeParameterSelection {
  field: string;
  source: RuntimeSelectionSource;
  itemsPath: string[];
  valueField: string;
  labelFields: string[];
  options: Array<{ value: string | number; label: string }>;
}
const record = (value: unknown): value is Record<string, any> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const safeKey = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(value) &&
  !['constructor', 'prototype'].includes(value);
const safeFieldPath = (value: unknown): value is string =>
  typeof value === 'string' && value.split('.').length <= 6 && value.split('.').every(safeKey);
const selectionValue = (values: AgentFormObject, field: string): unknown => {
  if (!safeFieldPath(field)) return invalid('Invalid object field mapping.');
  let value: unknown = values;
  for (const key of field.split('.')) {
    if (!record(value) || !Object.hasOwn(value, key)) return undefined;
    value = value[key];
  }
  return value;
};
const invalid = (message: string): never => {
  throw new RuntimePolicyError(409, message);
};

/** Tool input contains paths into a real query result, never model-written options or labels. */
export const selectionRequestSchema = {
  type: 'array',
  description:
    'Required when offering query-derived object choices: querying alone does not bind a selector. Pass this array alongside values in the form tool call. Each entry binds one field to a real query result.',
  maxItems: 3,
  items: {
    type: 'object',
    additionalProperties: false,
    properties: {
      field: {
        type: 'string',
        description:
          'Declared scalar ID or scalar-array field, including dotted object paths such as body.productId. Array indices are unsupported.',
      },
      resultId: {
        type: 'string',
        description: 'Exact selectionResultId returned by a successful query in this turn.',
      },
      itemsPath: {
        type: 'array',
        items: { type: 'string' },
        maxItems: 6,
        description:
          'Path inside the query result value, excluding the tool response wrapper. Use [] when result is already an array; do not use ["result"].',
      },
      valueField: { type: 'string' },
      labelFields: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 3 },
    },
    required: ['field', 'resultId', 'itemsPath', 'valueField', 'labelFields'],
  },
};

/** Request-local only. A handle cannot be borrowed from another user, application or turn. */
export class RuntimeSelectionResults {
  private results = new Map<string, { source: RuntimeSelectionSource; data: unknown }>();

  capture(source: RuntimeSelectionSource, data: unknown): string | undefined {
    if (
      this.results.size >= 6 ||
      JSON.stringify(data)?.length > 128_000 ||
      JSON.stringify(source.values).length > 16_000
    )
      return undefined;
    const id = randomUUID().replaceAll('-', '');
    this.results.set(id, structuredClone({ source, data }));
    return id;
  }

  bind(requests: unknown, inputSchema: unknown): RuntimeParameterSelection[] {
    if (requests === undefined) return [];
    if (!Array.isArray(requests) || requests.length > 3)
      return invalid('Invalid object selection request.');
    const fields = new Set<string>();
    return requests.map((request) => {
      if (
        !record(request) ||
        Object.keys(request).some(
          (key) => !['field', 'resultId', 'itemsPath', 'valueField', 'labelFields'].includes(key),
        ) ||
        !safeFieldPath(request.field) ||
        fields.has(request.field) ||
        typeof request.resultId !== 'string'
      )
        return invalid('Invalid object selection request.');
      fields.add(request.field);
      const result = this.results.get(request.resultId);
      if (!result)
        return invalid('Object choices must come from a successful authorized query in this turn.');
      const selection: RuntimeParameterSelection = {
        field: request.field,
        source: structuredClone(result.source),
        itemsPath: request.itemsPath,
        valueField: request.valueField,
        labelFields: request.labelFields,
        options: [],
      };
      selection.options = selectionOptions(selection, result.data, inputSchema);
      return selection;
    });
  }
}

export function selectionOptions(
  selection: RuntimeParameterSelection,
  data: unknown,
  inputSchema: unknown,
): RuntimeParameterSelection['options'] {
  const { field, itemsPath, valueField, labelFields } = selection;
  if (
    !safeFieldPath(field) ||
    !safeKey(valueField) ||
    !Array.isArray(itemsPath) ||
    itemsPath.length > 6 ||
    !itemsPath.every(safeKey) ||
    !Array.isArray(labelFields) ||
    labelFields.length < 1 ||
    labelFields.length > 3 ||
    !labelFields.every(safeKey)
  )
    return invalid('Invalid object field mapping.');
  const compiled = compileAgentForm(inputSchema);
  let fields = compiled.supported ? compiled.form.fields : undefined;
  let target: AgentFormField | undefined;
  for (const key of field.split('.')) {
    target = fields?.find((item) => item.name === key);
    fields = target?.kind === 'object' ? target.fields : undefined;
  }
  const item = target?.kind === 'array' ? target.item : target;
  if (!target || !item || !['string', 'number', 'integer'].includes(item.kind))
    return invalid('Object selection requires a declared scalar or scalar-array parameter.');
  let rows = data;
  for (const key of itemsPath) {
    if (!record(rows) || !Object.hasOwn(rows, key))
      return invalid('Query result path is unavailable.');
    rows = rows[key];
  }
  if (!Array.isArray(rows)) return invalid('Object query did not return a list.');
  if (rows.length > 20)
    return invalid('Too many matching objects; narrow the query before choosing.');
  const found = new Map<string | number, string>();
  for (const row of rows) {
    if (!record(row) || !Object.hasOwn(row, valueField))
      return invalid('Object ID is missing in the query result.');
    const value = row[valueField];
    if (
      !(typeof value === 'string' && value.trim() && value.length <= 256) &&
      !(typeof value === 'number' && Number.isFinite(value))
    )
      return invalid('Object ID must be text or a finite number.');
    if (
      compiled.supported &&
      validateAgentFormValues(
        { version: 1, limits: compiled.form.limits, fields: [{ ...item, name: field }] },
        { [field]: value },
        'submit',
      ).length
    )
      return invalid('Query object ID does not satisfy the target parameter contract.');
    const labels = labelFields.map((key) => {
      if (!Object.hasOwn(row, key) || !['string', 'number', 'boolean'].includes(typeof row[key]))
        return invalid('Object label is missing in the query result.');
      return String(row[key]).slice(0, 120);
    });
    const label = `${labels.join(' / ')} [${value}]`;
    if (found.has(value) && found.get(value) !== label)
      return invalid('Conflicting rows have the same object ID.');
    found.set(value, label);
  }
  if (!found.size) return invalid('No matching object was returned; refine the query.');
  return [...found].map(([value, label]) => ({ value, label }));
}

/** Derived enum constrains the controls; the original target schema remains authoritative. */
export function selectionInputSchema(
  inputSchema: unknown,
  selections: RuntimeParameterSelection[] = [],
): Record<string, unknown> {
  if (!record(inputSchema)) return invalid('Parameter schema is unavailable.');
  const schema = structuredClone(inputSchema);
  for (const selection of selections) {
    if (!safeFieldPath(selection.field)) return invalid('Invalid object field mapping.');
    let field: unknown = schema;
    for (const key of selection.field.split('.')) {
      const properties = record(field) ? field.properties : undefined;
      field = record(properties) && Object.hasOwn(properties, key) ? properties[key] : undefined;
    }
    if (!record(field) || !selection.options.length)
      return invalid('Object selection contract changed.');
    const target = (
      Array.isArray(field.type) ? field.type.includes('array') : field.type === 'array'
    )
      ? field.items
      : field;
    if (!record(target)) return invalid('Object selection contract changed.');
    if (target !== field) field.uniqueItems = true;
    target.enum = selection.options.map((option) => option.value);
  }
  return schema;
}

export function checkSelectionValues(
  selections: RuntimeParameterSelection[] = [],
  values: AgentFormObject,
): void {
  for (const selection of selections) {
    const value = selectionValue(values, selection.field);
    if (value === undefined) continue;
    const selected = Array.isArray(value) ? value : [value];
    if (new Set(selected).size !== selected.length) invalid('Choose each object only once.');
    if (selected.some((value) => !selection.options.some((option) => option.value === value)))
      invalid('Selected object is not among the authorized query results.');
  }
}

/** Re-run only a verified read. Disappeared IDs cannot silently retarget a row by its position. */
export async function revalidateSelections(
  selections: RuntimeParameterSelection[] = [],
  values: AgentFormObject,
  inputSchema: unknown,
  read: (source: RuntimeSelectionSource) => Promise<unknown>,
): Promise<void> {
  checkSelectionValues(selections, values);
  const results = new Map<string, unknown>();
  for (const selection of selections) {
    const value = selectionValue(values, selection.field);
    if (value === undefined) continue;
    const key = JSON.stringify(selection.source);
    if (!results.has(key)) results.set(key, await read(selection.source));
    const current = selectionOptions(selection, results.get(key), inputSchema);
    if (
      (Array.isArray(value) ? value : [value]).some(
        (value) => !current.some((option) => option.value === value),
      )
    )
      invalid('Selected object changed or is no longer visible; query again.');
  }
}
