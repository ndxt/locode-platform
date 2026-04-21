export type ContextValueSchemaKind =
  | 'string'
  | 'number'
  | 'boolean'
  | 'object'
  | 'array'
  | 'any'
  | 'void';

export interface ContextSchemaSource {
  type:
    | 'manual'
    | 'default-value'
    | 'metadata-table'
    | 'gateway-node'
    | 'method'
    | 'legacy'
    | 'request'
    | 'system';
  id?: string | undefined;
  label?: string | undefined;
  description?: string | undefined;
}

export interface ContextValueSchema {
  kind: ContextValueSchemaKind;
  description?: string | undefined;
  source?: ContextSchemaSource | undefined;
  properties?: Record<string, ContextValueSchema> | undefined;
  items?: ContextValueSchema | undefined;
  required?: boolean | undefined;
  allowUnknownChildren?: boolean | undefined;
}

export interface ContextSchemaPathValidationResult {
  valid: boolean;
  schema?: ContextValueSchema | undefined;
  missingSegment?: string | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function createAnyContextSchema(description?: string): ContextValueSchema {
  return {
    kind: 'any',
    ...(description ? { description } : {}),
  };
}

export function createObjectContextSchema(
  properties: Record<string, ContextValueSchema> = {},
  options: Partial<ContextValueSchema> = {},
): ContextValueSchema {
  return {
    kind: 'object',
    properties,
    ...options,
  };
}

export function createArrayContextSchema(
  items: ContextValueSchema = createAnyContextSchema(),
  options: Partial<ContextValueSchema> = {},
): ContextValueSchema {
  return {
    kind: 'array',
    items,
    ...options,
  };
}

export function cloneContextValueSchema(schema: ContextValueSchema): ContextValueSchema {
  return {
    ...schema,
    ...(schema.source ? { source: { ...schema.source } } : {}),
    ...(schema.properties
      ? {
          properties: Object.fromEntries(
            Object.entries(schema.properties).map(([key, value]) => [
              key,
              cloneContextValueSchema(value),
            ]),
          ),
        }
      : {}),
    ...(schema.items ? { items: cloneContextValueSchema(schema.items) } : {}),
  };
}

export function inferContextValueSchemaFromValue(
  value: unknown,
  source: ContextSchemaSource = { type: 'default-value' },
): ContextValueSchema {
  if (Array.isArray(value)) {
    return createArrayContextSchema(
      value.length > 0 ? inferContextValueSchemaFromValue(value[0], source) : createAnyContextSchema(),
      { source },
    );
  }
  if (value === null || value === undefined) {
    return createAnyContextSchema();
  }
  if (typeof value === 'string') {
    return { kind: 'string', source };
  }
  if (typeof value === 'number') {
    return { kind: 'number', source };
  }
  if (typeof value === 'boolean') {
    return { kind: 'boolean', source };
  }
  if (isRecord(value)) {
    return createObjectContextSchema(
      Object.fromEntries(
        Object.entries(value).map(([key, nested]) => [
          key,
          inferContextValueSchemaFromValue(nested, source),
        ]),
      ),
      { source },
    );
  }
  return createAnyContextSchema();
}

export function inferContextSchemaRecordFromValues(
  values: Record<string, unknown> | undefined,
  source: ContextSchemaSource = { type: 'default-value' },
): Record<string, ContextValueSchema> {
  return Object.fromEntries(
    Object.entries(values ?? {}).map(([key, value]) => [
      key,
      inferContextValueSchemaFromValue(value, source),
    ]),
  );
}

export function inferContextSchemaFromType(
  type: string | undefined,
  fallbackValue?: unknown,
): ContextValueSchema {
  const normalized = type?.trim().toLowerCase();
  if (
    normalized === 'string'
    || normalized === 'number'
    || normalized === 'boolean'
    || normalized === 'object'
    || normalized === 'array'
    || normalized === 'any'
    || normalized === 'void'
  ) {
    if (normalized === 'object') {
      const inferred = inferContextValueSchemaFromValue(fallbackValue);
      return inferred.kind === 'object'
        ? inferred
        : createObjectContextSchema({}, { allowUnknownChildren: true, source: { type: 'legacy' } });
    }
    if (normalized === 'array') {
      const inferred = inferContextValueSchemaFromValue(fallbackValue);
      return inferred.kind === 'array'
        ? inferred
        : createArrayContextSchema(createAnyContextSchema(), { source: { type: 'legacy' } });
    }
    return { kind: normalized, source: { type: 'legacy' } };
  }
  return inferContextValueSchemaFromValue(fallbackValue);
}

export function mergeContextValueSchema(
  explicitSchema: ContextValueSchema | undefined,
  inferredSchema: ContextValueSchema | undefined,
): ContextValueSchema {
  if (!explicitSchema) {
    return inferredSchema ? cloneContextValueSchema(inferredSchema) : createAnyContextSchema();
  }
  const next = cloneContextValueSchema(explicitSchema);
  if (!inferredSchema) {
    return next;
  }
  if (next.kind === 'object' && inferredSchema.kind === 'object') {
    next.properties = {
      ...(inferredSchema.properties ?? {}),
      ...(next.properties ?? {}),
    };
  }
  if (next.kind === 'array' && !next.items && inferredSchema.kind === 'array' && inferredSchema.items) {
    next.items = cloneContextValueSchema(inferredSchema.items);
  }
  return next;
}

export function getContextSchemaPathSegments(reference: string): string[] {
  return reference
    .split('.')
    .map((segment) => segment.trim())
    .filter(Boolean);
}

export function resolveContextSchemaPath(
  roots: Record<string, ContextValueSchema>,
  reference: string,
): ContextSchemaPathValidationResult {
  const segments = getContextSchemaPathSegments(reference);
  if (segments.length === 0) {
    return { valid: false };
  }

  let current: ContextValueSchema | undefined = roots[segments[0] ?? ''];
  if (!current) {
    return { valid: false, missingSegment: segments[0] };
  }

  for (let index = 1; index < segments.length; index += 1) {
    const segment = segments[index]!;
    if (!current) {
      return { valid: false, missingSegment: segment };
    }
    if (current.kind === 'any') {
      return { valid: true, schema: current };
    }
    if (current.kind === 'object') {
      const next: ContextValueSchema | undefined = current.properties?.[segment];
      if (next) {
        current = next;
        continue;
      }
      return current.allowUnknownChildren
        ? { valid: true, schema: createAnyContextSchema() }
        : { valid: false, schema: current, missingSegment: segment };
    }
    if (current.kind === 'array') {
      const itemSchema: ContextValueSchema = current.items ?? createAnyContextSchema();
      if (/^\d+$/.test(segment)) {
        current = itemSchema;
        continue;
      }
      if (itemSchema.kind === 'object') {
        const next: ContextValueSchema | undefined = itemSchema.properties?.[segment];
        if (next) {
          current = next;
          continue;
        }
        return itemSchema.allowUnknownChildren
          ? { valid: true, schema: createAnyContextSchema() }
          : { valid: false, schema: itemSchema, missingSegment: segment };
      }
      return itemSchema.kind === 'any'
        ? { valid: true, schema: itemSchema }
        : { valid: false, schema: itemSchema, missingSegment: segment };
    }
    return { valid: false, schema: current, missingSegment: segment };
  }

  return { valid: true, schema: current };
}

export function isContextSchemaPathValid(
  roots: Record<string, ContextValueSchema>,
  reference: string,
): boolean {
  return resolveContextSchemaPath(roots, reference).valid;
}

export function isContextSchemaTypeCompatible(
  source: ContextValueSchema | undefined,
  target: ContextValueSchema | undefined,
): boolean {
  if (!source || !target || source.kind === 'any' || target.kind === 'any') {
    return true;
  }
  if (source.kind === target.kind) {
    if (source.kind === 'array' && target.kind === 'array') {
      return isContextSchemaTypeCompatible(source.items, target.items);
    }
    return true;
  }
  if (source.kind === 'void' || target.kind === 'void') {
    return false;
  }
  if (source.kind === 'number' && target.kind === 'string') {
    return true;
  }
  return false;
}
