import type { ContextValueSchema } from './context';

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** PageSchema uses a field map; older published pages may contain an object wrapper. */
export function pageParameterFields(value: unknown): Record<string, ContextValueSchema> {
  if (!record(value)) return {};
  return (value.kind === 'object' && record(value.properties) ? value.properties : value) as Record<
    string,
    ContextValueSchema
  >;
}

/** Convert only concrete native types. Unresolved references never become free-form inputs. */
export function pageParameterJsonSchema(
  value: unknown,
  depth = 0,
): Record<string, unknown> | undefined {
  if (
    !record(value) ||
    depth > 6 ||
    Object.hasOwn(value, 'enumFromState') ||
    value.typeRef ||
    value.oneOf ||
    value.customType ||
    value.allowUnknownChildren
  )
    return undefined;
  const kind = value.kind;
  if (
    typeof kind !== 'string' ||
    !['string', 'number', 'boolean', 'object', 'array'].includes(kind)
  )
    return undefined;
  const result: Record<string, unknown> = {
    type: value.nullable ? [kind, 'null'] : kind,
    ...(typeof value.description === 'string'
      ? { title: value.description, description: value.description }
      : {}),
    ...(value.enum !== undefined ? { enum: value.enum } : {}),
    ...(kind === 'string' && value.required === true ? { pattern: '\\S' } : {}),
  };
  if (kind === 'array') {
    const items = pageParameterJsonSchema(value.items, depth + 1);
    if (!items) return undefined;
    result.items = items;
  }
  if (kind === 'object') {
    if (!record(value.properties)) return undefined;
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    for (const [name, field] of Object.entries(value.properties)) {
      if (['__proto__', 'prototype', 'constructor'].includes(name)) return undefined;
      const converted = pageParameterJsonSchema(field, depth + 1);
      if (!converted) return undefined;
      properties[name] = converted;
      if (record(field) && field.required === true) required.push(name);
    }
    Object.assign(result, { properties, required, additionalProperties: false });
  }
  return result;
}

/** Decode declared query values only; ordinary string parameters retain their exact value. */
export function decodePageParameterValues(
  schema: unknown,
  values: Record<string, unknown>,
): Record<string, unknown> {
  const fields = pageParameterFields(schema);
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => {
      const field = Object.hasOwn(fields, name) ? fields[name] : undefined;
      if (typeof value !== 'string' || !field || (field.kind === 'string' && !field.nullable))
        return [name, value];
      try {
        const parsed: unknown = JSON.parse(value);
        const matches =
          parsed === null
            ? field.nullable
            : field.kind === 'array'
              ? Array.isArray(parsed)
              : field.kind === 'object'
                ? record(parsed)
                : typeof parsed === field.kind;
        return [name, matches ? parsed : value];
      } catch {
        return [name, value];
      }
    }),
  );
}
