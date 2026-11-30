/** Data-only, finite forms derived from an authorized API's input schema.
 * No model-provided component names, expressions, events or data sources are accepted.
 * This contract does not grant execution permission or represent user confirmation.
 */
export type AgentFormValue = string | number | boolean | null | AgentFormObject | AgentFormValue[];
export interface AgentFormObject {
  [key: string]: AgentFormValue;
}
/** Labels and stable IDs from a verified query, keyed by dotted object-field paths (no array indices). */
export type AgentParameterOptions = Record<
  string,
  Array<{ value: string | number; label: string }>
>;
export interface AgentFormField {
  name: string;
  label: string;
  description?: string;
  required: boolean;
  kind: 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array';
  nullable: boolean;
  choices?: Array<string | number | boolean | null>;
  format?: 'date' | 'date-time' | 'locode-file-id';
  condition?: AgentFormCondition;
  minLength?: number;
  maxLength?: number;
  nonBlank?: boolean;
  digitCount?: number;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  multipleOf?: number;
  fields?: AgentFormField[];
  item?: AgentFormField;
  uniqueItems?: boolean;
  minItems?: number;
  maxItems?: number;
}
export interface AgentFormSpec {
  version: 1;
  fields: AgentFormField[];
  condition?: AgentFormCondition;
  limits: { maxArrayItems: number; maxStringLength: number };
}
export interface AgentFormCondition {
  matches: Record<string, Array<string | number | boolean | null>>;
  thenRequired: string[];
  elseRequired: string[];
}

/** Only deterministic, declared equality conditions can change required fields. */
export function resolveAgentFormFields(
  fields: AgentFormField[],
  condition: AgentFormCondition | undefined,
  values: unknown,
): AgentFormField[] {
  if (!condition) return fields;
  const data = values && typeof values === 'object' ? (values as Record<string, unknown>) : {};
  const matches = Object.entries(condition.matches).every(
    ([key, choices]) => Object.hasOwn(data, key) && choices.some((choice) => choice === data[key]),
  );
  const required = matches ? condition.thenRequired : condition.elseRequired;
  return fields.map((field) =>
    required.includes(field.name) ? { ...field, required: true } : field,
  );
}
export type AgentFormCompilation =
  | { supported: true; form: AgentFormSpec }
  | { supported: false; reason: string; path: string };
export interface AgentFormIssue {
  path: Array<string | number>;
  code: string;
}

const unsafeKeys = new Set(['__proto__', 'prototype', 'constructor']);
const maxStringLength = 4000;
const annotations = [
  'title',
  'description',
  '$schema',
  '$id',
  '$comment',
  'examples',
  'default',
  'deprecated',
];
const common = new Set(['type', 'enum', 'const', ...annotations]);
const keywords: Record<AgentFormField['kind'], Set<string>> = {
  object: new Set(['properties', 'required', 'additionalProperties', 'if', 'then', 'else']),
  array: new Set(['items', 'minItems', 'maxItems', 'uniqueItems']),
  string: new Set(['minLength', 'maxLength', 'format', 'pattern']),
  number: new Set(['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf']),
  integer: new Set(['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf']),
  boolean: new Set(),
};
const object = (v: unknown): v is Record<string, unknown> =>
  v !== null &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(v));
const primitive = (v: unknown): v is string | number | boolean | null =>
  v === null ||
  typeof v === 'string' ||
  typeof v === 'boolean' ||
  (typeof v === 'number' && Number.isFinite(v));

/** Unsupported constraints fail closed instead of silently weakening the API schema. */
export function compileAgentForm(inputSchema: unknown): AgentFormCompilation {
  let nodes = 0;
  let failure = { reason: 'unsupported-schema', path: '$' };
  const fail: (reason: string, path: string) => never = (reason, path) => {
    failure = { reason, path };
    throw failure;
  };
  const read = (
    value: unknown,
    name: string,
    required: boolean,
    depth: number,
    path: string,
  ): AgentFormField => {
    if (++nodes > 80 || depth > 4) fail('form-too-complex', path);
    if (!object(value)) return fail('invalid-schema', path);
    const types = Array.isArray(value.type) ? value.type : [value.type];
    if (types.length > 2 || new Set(types).size !== types.length) fail('unsupported-type', path);
    const kinds = types.filter((t) => t !== 'null');
    if (kinds.length !== 1 || typeof kinds[0] !== 'string' || !Object.hasOwn(keywords, kinds[0]))
      fail('unsupported-type', path);
    const kind = kinds[0] as AgentFormField['kind'];
    for (const key of Object.keys(value))
      if (!common.has(key) && !keywords[kind].has(key)) fail(`unsupported-keyword:${key}`, path);
    for (const key of ['title', 'description'])
      if (value[key] !== undefined && (typeof value[key] !== 'string' || value[key].length > 2000))
        fail('invalid-label', path);
    const field: AgentFormField = {
      name,
      label:
        typeof value.title === 'string' && value.title.trim()
          ? value.title
          : typeof value.description === 'string' && value.description.trim()
            ? value.description
                .split(/[；;，,。\n]/u)[0]!
                .trim()
                .slice(0, 60) || name
            : name,
      ...(typeof value.description === 'string' ? { description: value.description } : {}),
      required,
      kind,
      nullable: types.includes('null'),
    };
    if (value.enum !== undefined || Object.hasOwn(value, 'const')) {
      const choices = Object.hasOwn(value, 'const') ? [value.const] : value.enum;
      if (
        !Array.isArray(choices) ||
        choices.length < 1 ||
        choices.length > 100 ||
        !choices.every(primitive)
      )
        fail('unsupported-enum', path);
      field.choices = [...choices];
      if (
        value.enum !== undefined &&
        Object.hasOwn(value, 'const') &&
        (!Array.isArray(value.enum) || !value.enum.includes(value.const))
      )
        fail('contradictory-enum', path);
      if (kind === 'object' || kind === 'array') fail('structured-enum', path);
      if (
        field.choices.some((c) =>
          c === null
            ? !field.nullable
            : kind === 'integer'
              ? !Number.isSafeInteger(c)
              : typeof c !== kind,
        )
      )
        fail('invalid-enum-type', path);
    }
    const bound = (key: string, integer = false, positive = false) => {
      const v = value[key];
      if (v === undefined) return;
      if (
        typeof v !== 'number' ||
        !Number.isFinite(v) ||
        (integer && (!Number.isSafeInteger(v) || v < 0)) ||
        (positive && v <= 0)
      )
        fail('invalid-bound', `${path}.${key}`);
      (field as unknown as Record<string, unknown>)[key] = v;
    };
    if (kind === 'object') {
      if (!object(value.properties)) fail('unsupported-object', path);
      if (
        value.additionalProperties !== undefined &&
        typeof value.additionalProperties !== 'boolean'
      )
        fail('dynamic-properties', path);
      const req = value.required ?? [];
      if (
        !Array.isArray(req) ||
        !req.every((k) => typeof k === 'string' && Object.hasOwn(value.properties as object, k)) ||
        new Set(req).size !== req.length
      )
        fail('invalid-required', path);
      field.fields = Object.entries(value.properties).map(([key, child]) => {
        if (unsafeKeys.has(key) || key.length === 0 || key.length > 128)
          fail('unsafe-field-name', `${path}.${key}`);
        return read(child, key, req.includes(key), depth + 1, `${path}.${key}`);
      });
      if (value.if !== undefined || value.then !== undefined || value.else !== undefined) {
        const condition = value.if;
        if (
          !object(condition) ||
          Object.keys(condition).some((k) => !['properties', 'required'].includes(k)) ||
          !object(condition.properties) ||
          !Array.isArray(condition.required) ||
          !Object.keys(condition.properties).length ||
          condition.required.length !== Object.keys(condition.properties).length ||
          new Set(condition.required).size !== condition.required.length ||
          !condition.required.every(
            (k) => typeof k === 'string' && Object.hasOwn(condition.properties as object, k),
          )
        )
          fail('unsupported-condition', path);
        const matches: AgentFormCondition['matches'] = {};
        for (const [key, predicate] of Object.entries(
          (condition as Record<string, any>).properties,
        )) {
          const target = field.fields.find((f) => f.name === key);
          if (
            !target ||
            target.kind === 'object' ||
            target.kind === 'array' ||
            !object(predicate) ||
            Object.keys(predicate).length !== 1
          )
            fail('unsupported-condition', path);
          const choices =
            object(predicate) && Object.hasOwn(predicate, 'const')
              ? [predicate.const]
              : (predicate as Record<string, unknown>).enum;
          if (
            !Array.isArray(choices) ||
            !choices.length ||
            choices.length > 20 ||
            !choices.every(primitive)
          )
            fail('unsupported-condition', path);
          matches[key] = choices as AgentFormCondition['matches'][string];
        }
        const branch = (schema: unknown): string[] => {
          if (schema === undefined) return [];
          if (
            !object(schema) ||
            Object.keys(schema).some((k) => k !== 'required') ||
            !Array.isArray(schema.required) ||
            !schema.required.every(
              (k) => typeof k === 'string' && field.fields!.some((f) => f.name === k),
            )
          )
            return fail('unsupported-condition-branch', path);
          return schema.required as string[];
        };
        field.condition = {
          matches,
          thenRequired: branch(value.then),
          elseRequired: branch(value.else),
        };
      }
    } else if (kind === 'array') {
      bound('minItems', true);
      bound('maxItems', true);
      if ((field.minItems ?? 0) > (field.maxItems ?? Infinity)) fail('contradictory-bounds', path);
      if ((field.minItems ?? 0) > 20) fail('array-requires-business-page', path);
      field.maxItems = Math.min(field.maxItems ?? 20, 20);
      field.item = read(value.items, 'item', true, depth + 1, `${path}[]`);
      if (field.item.kind === 'array') fail('nested-array', path);
      if (value.uniqueItems !== undefined) {
        if (typeof value.uniqueItems !== 'boolean') fail('invalid-unique-items', path);
        if (value.uniqueItems && field.item.kind === 'object')
          fail('object-uniqueness-requires-business-page', path);
        field.uniqueItems = value.uniqueItems;
      }
    } else if (kind === 'string') {
      bound('minLength', true);
      bound('maxLength', true);
      if ((field.minLength ?? 0) > (field.maxLength ?? Infinity))
        fail('contradictory-bounds', path);
      if ((field.minLength ?? 0) > maxStringLength) fail('string-requires-business-page', path);
      field.maxLength = Math.min(field.maxLength ?? maxStringLength, maxStringLength);
      if (value.pattern !== undefined) {
        if (value.pattern === '\\S') field.nonBlank = true;
        else if (!(value.format === 'date' && value.pattern === '^\\d{4}-\\d{2}-\\d{2}$')) {
          // Parse only a literal, anchored repetition. Never execute a supplied regex.
          const fixedDigits =
            typeof value.pattern === 'string' &&
            /^\^(?:\[0-9\]|\\d)\{(0|[1-9][0-9]{0,3})\}\$$/.exec(value.pattern);
          if (!fixedDigits) return fail('unsupported-pattern', path);
          const count = Number(fixedDigits[1]);
          if (count > maxStringLength) fail('string-requires-business-page', path);
          if (count < (field.minLength ?? 0) || count > field.maxLength)
            fail('contradictory-bounds', path);
          field.digitCount = count;
        }
      }
      if (value.format !== undefined) {
        if (
          value.format !== 'date' &&
          value.format !== 'date-time' &&
          value.format !== 'locode-file-id'
        )
          fail('unsupported-format', path);
        field.format = value.format;
      }
    } else if (kind === 'integer' || kind === 'number') {
      for (const key of ['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum']) bound(key);
      bound('multipleOf', false, true);
      if (
        field.multipleOf !== undefined &&
        (field.multipleOf < 0.000001 || field.multipleOf > Number.MAX_SAFE_INTEGER)
      )
        fail('unsupported-precision', path);
      if ((field.minimum ?? -Infinity) > (field.maximum ?? Infinity))
        fail('contradictory-bounds', path);
    }
    return field;
  };
  try {
    const root = read(inputSchema, '$', true, 0, '$');
    if (root.kind !== 'object' || root.nullable) fail('object-root-required', '$');
    return {
      supported: true,
      form: {
        version: 1,
        fields: root.fields!,
        ...(root.condition ? { condition: root.condition } : {}),
        limits: { maxArrayItems: 20, maxStringLength },
      },
    };
  } catch {
    return { supported: false, ...failure };
  }
}

/** Validate data, never interpret strings as expressions. Does not coerce or drop fields.
 * Omitted optional fields stay omitted; explicit null needs schema permission.
 * Drafts preserve incomplete scalar edits; structural types and resource caps still apply.
 */
export function validateAgentFormValues(
  form: AgentFormSpec,
  values: unknown,
  mode: 'draft' | 'submit' = 'submit',
): AgentFormIssue[] {
  const issues: AgentFormIssue[] = [];
  let count = 0;
  const issue = (path: Array<string | number>, code: string) => {
    if (issues.length < 100) issues.push({ path, code });
  };
  const visit = (field: AgentFormField, v: unknown, path: Array<string | number>) => {
    if (++count > 2000) {
      issue(path, 'value-too-complex');
      return;
    }
    if (v === undefined) {
      if (mode === 'submit' && field.required) issue(path, 'required');
      return;
    }
    if (field.choices && !field.choices.includes(v as never)) issue(path, 'enum');
    if (v === null) {
      if (!field.nullable) issue(path, 'null-not-allowed');
      return;
    }
    if (field.kind === 'object') {
      if (!object(v)) {
        issue(path, 'object');
        return;
      }
      const names = new Set(field.fields!.map((f) => f.name));
      for (const name of Object.keys(v))
        if (!names.has(name) || unsafeKeys.has(name)) issue([...path, name], 'unknown-field');
      for (const f of resolveAgentFormFields(field.fields!, field.condition, v))
        visit(f, Object.hasOwn(v, f.name) ? v[f.name] : undefined, [...path, f.name]);
    } else if (field.kind === 'array') {
      if (!Array.isArray(v)) {
        issue(path, 'array');
        return;
      }
      if ((mode === 'submit' && v.length < (field.minItems ?? 0)) || v.length > field.maxItems!)
        issue(path, 'array-length');
      if (field.uniqueItems && new Set(v).size !== v.length) issue(path, 'array-duplicates');
      for (let i = 0; i < Math.min(v.length, field.maxItems!); i++)
        visit(field.item!, v[i], [...path, i]);
    } else if (field.kind === 'string') {
      if (typeof v !== 'string') {
        issue(path, 'string');
        return;
      }
      const len = [...v].length;
      if ((mode === 'submit' && len < (field.minLength ?? 0)) || len > field.maxLength!)
        issue(path, 'string-length');
      if (mode === 'submit' && field.nonBlank && !/\S/u.test(v)) issue(path, 'non-blank');
      if (
        mode === 'submit' &&
        field.digitCount !== undefined &&
        (v.length !== field.digitCount || /[^0-9]/u.test(v))
      )
        issue(path, 'fixed-digits');
      if (mode === 'submit' && field.format === 'date' && !validDate(v)) issue(path, 'date');
      if (mode === 'submit' && field.format === 'date-time' && !validTimestamp(v))
        issue(path, 'date-time');
      if (
        mode === 'submit' &&
        field.format === 'locode-file-id' &&
        !/^[A-Za-z0-9_-]{1,128}$/.test(v)
      )
        issue(path, 'file-id');
    } else if (field.kind === 'boolean') {
      if (typeof v !== 'boolean') issue(path, 'boolean');
    } else {
      if (
        typeof v !== 'number' ||
        !Number.isFinite(v) ||
        Math.abs(v) > Number.MAX_SAFE_INTEGER ||
        (field.kind === 'integer' && !Number.isSafeInteger(v))
      ) {
        issue(path, 'number');
        return;
      }
      if (mode === 'draft') return;
      if (
        v < (field.minimum ?? -Infinity) ||
        v > (field.maximum ?? Infinity) ||
        v <= (field.exclusiveMinimum ?? -Infinity) ||
        v >= (field.exclusiveMaximum ?? Infinity)
      )
        issue(path, 'number-range');
      if (field.multipleOf !== undefined) {
        const q = v / field.multipleOf;
        if (!Number.isSafeInteger(Math.round(q)) || Math.abs(q - Math.round(q)) > 1e-8)
          issue(path, 'multiple-of');
      }
    }
  };
  visit(
    {
      name: '$',
      label: '$',
      kind: 'object',
      required: true,
      nullable: false,
      fields: form.fields,
      ...(form.condition ? { condition: form.condition } : {}),
    },
    values,
    [],
  );
  return issues;
}

function validDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const time = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === v;
}
function validTimestamp(v: string): boolean {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.exec(
    v,
  );
  return (
    !!m &&
    validDate(m[1]!) &&
    +m[2]! < 24 &&
    +m[3]! < 60 &&
    +m[4]! < 60 &&
    (m[5] === 'Z' ||
      (+m[5]!.slice(1, 3) <= 14 &&
        +m[5]!.slice(4) < 60 &&
        (+m[5]!.slice(1, 3) < 14 || +m[5]!.slice(4) === 0))) &&
    Number.isFinite(Date.parse(v))
  );
}
