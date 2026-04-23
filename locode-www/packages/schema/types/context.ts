export type ContextValueSchemaKind =
  | 'string'
  | 'number'
  | 'boolean'
  | 'object'
  | 'array'
  | 'any'
  | 'void';

export type ContextSchemaEnumValue = string | number | boolean;

export interface ContextSchemaSource {
  type:
    | 'manual'
    | 'default-value'
    | 'metadata-table'
    | 'gateway-node'
    | 'method'
    | 'legacy'
    | 'request'
    | 'system'
    | 'dict'
    | 'computed'
    | 'api-return'
    | 'component';
  id?: string | undefined;
  label?: string | undefined;
  description?: string | undefined;
}

export type ContextTypeRefKind =
  | 'metadata-table'
  | 'gateway-input'
  | 'gateway-output'
  | 'component-state'
  | 'page-state'
  | 'page-param'
  | 'method-param'
  | 'method-return'
  | 'custom';

export type ContextTypeRefParamValue =
  | string
  | number
  | boolean
  | null
  | ContextTypeRef
  | ContextTypeRefParamValue[]
  | { [key: string]: ContextTypeRefParamValue };

export interface ContextTypeRef {
  kind: ContextTypeRefKind;
  id: string;
  label?: string | undefined;
  version?: string | undefined;
  fields?: string[] | undefined;
  params?: Record<string, ContextTypeRefParamValue> | undefined;
}

export interface ContextValueSchema {
  kind: ContextValueSchemaKind;
  description?: string | undefined;
  source?: ContextSchemaSource | undefined;
  typeRef?: ContextTypeRef | undefined;
  properties?: Record<string, ContextValueSchema> | undefined;
  items?: ContextValueSchema | undefined;
  required?: boolean | undefined;
  allowUnknownChildren?: boolean | undefined;
  customType?: string | undefined;
  oneOf?: ContextValueSchema[] | undefined;
  enum?: ContextSchemaEnumValue[] | undefined;
  nullable?: boolean | undefined;
}

export interface ContextSchemaPathValidationResult {
  valid: boolean;
  schema?: ContextValueSchema | undefined;
  missingSegment?: string | undefined;
}

export interface SchemaTypeMismatch {
  path: string;
  expected: ContextValueSchema;
  actual: ContextValueSchema;
  reason: string;
}

const MAX_SCHEMA_RECURSION_DEPTH = 12;

export interface ContextSchemaTypeResolver {
  resolveTypeRef(
    typeRef: ContextTypeRef,
  ): ContextValueSchema | undefined | Promise<ContextValueSchema | undefined>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function formatSchemaPath(basePath: string | undefined, segment: string): string {
  if (!basePath) {
    return segment;
  }
  if (!segment) {
    return basePath;
  }
  return `${basePath}.${segment}`;
}

function cloneContextTypeRefParam(value: ContextTypeRefParamValue): ContextTypeRefParamValue {
  if (Array.isArray(value)) {
    return value.map((item) => cloneContextTypeRefParam(item));
  }
  if (value && typeof value === 'object') {
    if (
      typeof (value as { kind?: unknown }).kind === 'string' &&
      typeof (value as { id?: unknown }).id === 'string'
    ) {
      return cloneContextTypeRef(value as ContextTypeRef);
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, cloneContextTypeRefParam(nested)]),
    );
  }
  return value;
}

export function cloneContextTypeRef(typeRef: ContextTypeRef): ContextTypeRef {
  return {
    kind: typeRef.kind,
    id: typeRef.id,
    ...(typeRef.label ? { label: typeRef.label } : {}),
    ...(typeRef.version ? { version: typeRef.version } : {}),
    ...(typeRef.fields ? { fields: [...typeRef.fields] } : {}),
    ...(typeRef.params
      ? {
          params: Object.fromEntries(
            Object.entries(typeRef.params).map(([key, value]) => [
              key,
              cloneContextTypeRefParam(value),
            ]),
          ),
        }
      : {}),
  };
}

export function isContextTypeRef(value: unknown): value is ContextTypeRef {
  return Boolean(
    value &&
    typeof value === 'object' &&
    typeof (value as { kind?: unknown }).kind === 'string' &&
    typeof (value as { id?: unknown }).id === 'string',
  );
}

export function getContextTypeRefKey(typeRef: ContextTypeRef): string {
  const fields = typeRef.fields?.length ? `#${typeRef.fields.join(',')}` : '';
  const params = typeRef.params ? `?${JSON.stringify(typeRef.params)}` : '';
  return `${typeRef.kind}:${typeRef.id}${fields}${params}`;
}

function projectSchemaFields(
  schema: ContextValueSchema,
  fields: readonly string[] | undefined,
): ContextValueSchema {
  if (!fields || fields.length === 0 || schema.kind !== 'object') {
    return cloneContextValueSchema(schema);
  }
  const fieldSet = new Set(fields);
  return {
    ...cloneContextValueSchema(schema),
    kind: 'object',
    properties: Object.fromEntries(
      Object.entries(schema.properties ?? {})
        .map(([key, value]) => [getProjectedFieldKey(key, value, fieldSet), value] as const)
        .filter((entry): entry is readonly [string, ContextValueSchema] => Boolean(entry[0]))
        .map(([key, value]) => [key, cloneContextValueSchema(value)]),
    ),
  };
}

function applyLocalSchemaAnnotations(
  resolvedSchema: ContextValueSchema,
  referenceSchema: ContextValueSchema,
): ContextValueSchema {
  const next: ContextValueSchema = {
    ...resolvedSchema,
    ...(referenceSchema.description ? { description: referenceSchema.description } : {}),
    ...(referenceSchema.source ? { source: { ...referenceSchema.source } } : {}),
    ...(referenceSchema.typeRef ? { typeRef: cloneContextTypeRef(referenceSchema.typeRef) } : {}),
    ...(referenceSchema.required !== undefined ? { required: referenceSchema.required } : {}),
    ...(referenceSchema.nullable !== undefined ? { nullable: referenceSchema.nullable } : {}),
  };

  if (next.kind === 'object' && referenceSchema.kind === 'object') {
    const referenceProperties = referenceSchema.properties ?? {};
    const resolvedProperties = next.properties ?? {};
    const requestedRefFields = new Set(referenceSchema.typeRef?.fields ?? []);
    const localExtensionEntries = Object.entries(referenceProperties).filter(([key, child]) => {
      if (key in resolvedProperties || requestedRefFields.has(key)) {
        return false;
      }
      if (requestedRefFields.size > 0) {
        return true;
      }
      return child.source?.type === 'manual';
    });

    if (localExtensionEntries.length > 0) {
      next.properties = {
        ...resolvedProperties,
        ...Object.fromEntries(
          localExtensionEntries.map(([key, value]) => [key, cloneContextValueSchema(value)]),
        ),
      };
    }
  }

  return next;
}

function toLowerCamelIdentifier(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return trimmed;
  }
  if (/^[a-z$][a-zA-Z0-9$]*$/.test(trimmed)) {
    return trimmed;
  }
  const parts = trimmed
    .split(/[^a-zA-Z0-9]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return trimmed;
  }
  const [first = '', ...rest] = parts;
  return [
    first.toLowerCase(),
    ...rest.map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1).toLowerCase()}`),
  ].join('');
}

function getPropertyNameFromSourceDescription(description: string | undefined): string | undefined {
  if (!description) {
    return undefined;
  }
  const match = description.match(/(?:^|;\s*)property=([^;]+)/);
  return match?.[1]?.trim() || undefined;
}

function getProjectedFieldKey(
  key: string,
  schema: ContextValueSchema,
  fieldSet: ReadonlySet<string>,
): string | undefined {
  if (fieldSet.has(key)) {
    return key;
  }
  const propertyName = getPropertyNameFromSourceDescription(schema.source?.description);
  if (propertyName && fieldSet.has(propertyName)) {
    return propertyName;
  }
  const lowerCamel = toLowerCamelIdentifier(propertyName ?? key);
  return fieldSet.has(lowerCamel) ? lowerCamel : undefined;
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
    ...(schema.typeRef ? { typeRef: cloneContextTypeRef(schema.typeRef) } : {}),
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
    ...(schema.oneOf ? { oneOf: schema.oneOf.map((item) => cloneContextValueSchema(item)) } : {}),
    ...(schema.enum ? { enum: [...schema.enum] } : {}),
  };
}

export function inferContextValueSchemaFromValue(
  value: unknown,
  source: ContextSchemaSource = { type: 'default-value' },
): ContextValueSchema {
  if (Array.isArray(value)) {
    return createArrayContextSchema(
      value.length > 0
        ? inferContextValueSchemaFromValue(value[0], source)
        : createAnyContextSchema(),
      { source },
    );
  }
  if (value === null) {
    return { ...createAnyContextSchema(), nullable: true };
  }
  if (value === undefined) {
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
    normalized === 'string' ||
    normalized === 'number' ||
    normalized === 'boolean' ||
    normalized === 'object' ||
    normalized === 'array' ||
    normalized === 'any' ||
    normalized === 'void'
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
  if (
    next.kind === 'array' &&
    !next.items &&
    inferredSchema.kind === 'array' &&
    inferredSchema.items
  ) {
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
    if (current.oneOf && current.oneOf.length > 0) {
      for (const option of current.oneOf) {
        const optionResult = resolveContextSchemaPath(
          { root: option },
          ['root', ...segments.slice(index)].join('.'),
        );
        if (optionResult.valid) {
          return optionResult;
        }
      }
      return { valid: false, schema: current, missingSegment: segment };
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

export async function resolveContextSchemaWithRefs(
  schema: ContextValueSchema | undefined,
  resolver?: ContextSchemaTypeResolver | undefined,
  depth = 0,
): Promise<ContextValueSchema | undefined> {
  if (!schema) {
    return undefined;
  }
  if (!resolver || depth > MAX_SCHEMA_RECURSION_DEPTH) {
    return cloneContextValueSchema(schema);
  }

  let current = cloneContextValueSchema(schema);
  if (schema.typeRef) {
    const resolved = await resolver.resolveTypeRef(schema.typeRef);
    if (resolved) {
      current = applyLocalSchemaAnnotations(
        projectSchemaFields(resolved, schema.typeRef.fields),
        schema,
      );
    }
  }

  if (current.oneOf && current.oneOf.length > 0) {
    const resolvedOneOf = await Promise.all(
      current.oneOf.map((item) => resolveContextSchemaWithRefs(item, resolver, depth + 1)),
    );
    current.oneOf = resolvedOneOf.filter((item): item is ContextValueSchema => Boolean(item));
  }
  if (current.kind === 'object' && current.properties) {
    const entries = await Promise.all(
      Object.entries(current.properties).map(
        async ([key, value]) =>
          [key, await resolveContextSchemaWithRefs(value, resolver, depth + 1)] as const,
      ),
    );
    current.properties = Object.fromEntries(
      entries.filter((entry): entry is readonly [string, ContextValueSchema] => Boolean(entry[1])),
    );
  }
  if (current.kind === 'array' && current.items) {
    current.items = await resolveContextSchemaWithRefs(current.items, resolver, depth + 1);
  }
  return current;
}

export async function resolveContextSchemaRootsWithRefs(
  roots: Record<string, ContextValueSchema>,
  resolver?: ContextSchemaTypeResolver | undefined,
): Promise<Record<string, ContextValueSchema>> {
  if (!resolver) {
    return Object.fromEntries(
      Object.entries(roots).map(([key, value]) => [key, cloneContextValueSchema(value)]),
    );
  }
  const entries = await Promise.all(
    Object.entries(roots).map(
      async ([key, value]) => [key, await resolveContextSchemaWithRefs(value, resolver)] as const,
    ),
  );
  return Object.fromEntries(
    entries.filter((entry): entry is readonly [string, ContextValueSchema] => Boolean(entry[1])),
  );
}

export async function resolveContextSchemaPathWithRefs(
  roots: Record<string, ContextValueSchema>,
  reference: string,
  resolver?: ContextSchemaTypeResolver | undefined,
): Promise<ContextSchemaPathValidationResult> {
  const resolvedRoots = await resolveContextSchemaRootsWithRefs(roots, resolver);
  return resolveContextSchemaPath(resolvedRoots, reference);
}

export function isContextSchemaPathValid(
  roots: Record<string, ContextValueSchema>,
  reference: string,
): boolean {
  return resolveContextSchemaPath(roots, reference).valid;
}

export async function isContextSchemaPathValidWithRefs(
  roots: Record<string, ContextValueSchema>,
  reference: string,
  resolver?: ContextSchemaTypeResolver | undefined,
): Promise<boolean> {
  return (await resolveContextSchemaPathWithRefs(roots, reference, resolver)).valid;
}

function isDictCustomType(customType: string | undefined): boolean {
  return Boolean(customType && customType.startsWith('dict:'));
}

function addMismatch(
  output: SchemaTypeMismatch[],
  path: string,
  actual: ContextValueSchema,
  expected: ContextValueSchema,
  reason: string,
): void {
  output.push({
    path,
    actual,
    expected,
    reason,
  });
}

function enumValuesAssignable(source: ContextValueSchema, target: ContextValueSchema): boolean {
  if (!target.enum || target.enum.length === 0) {
    return true;
  }
  if (!source.enum || source.enum.length === 0) {
    return false;
  }
  const allowed = new Set(target.enum);
  return source.enum.every((value) => allowed.has(value));
}

function collectAssignableMismatches(
  source: ContextValueSchema,
  target: ContextValueSchema,
  basePath: string,
  output: SchemaTypeMismatch[],
  depth: number,
): void {
  if (depth > MAX_SCHEMA_RECURSION_DEPTH) {
    return;
  }
  if (source.oneOf && source.oneOf.length > 0) {
    for (const option of source.oneOf) {
      const optionMismatches = collectContextSchemaTypeMismatches(
        option,
        target,
        basePath,
        depth + 1,
      );
      if (optionMismatches.length > 0) {
        output.push(...optionMismatches);
      }
    }
    return;
  }
  if (target.oneOf && target.oneOf.length > 0) {
    const matchesOneTarget = target.oneOf.some(
      (option) =>
        collectContextSchemaTypeMismatches(source, option, basePath, depth + 1).length === 0,
    );
    if (!matchesOneTarget) {
      addMismatch(
        output,
        basePath,
        source,
        target,
        'Source schema does not match any union branch',
      );
    }
    return;
  }
  if (source.kind === 'any' || target.kind === 'any') {
    return;
  }
  if (source.nullable && !target.nullable) {
    addMismatch(
      output,
      basePath,
      source,
      target,
      'Nullable value is not assignable to non-nullable target',
    );
    return;
  }
  if (source.customType || target.customType) {
    if (source.customType === target.customType) {
      return;
    }
    if (
      source.customType &&
      !target.customType &&
      isDictCustomType(source.customType) &&
      target.kind === 'string'
    ) {
      return;
    }
    if (target.customType) {
      addMismatch(
        output,
        basePath,
        source,
        target,
        `Custom type ${source.customType ?? source.kind} is not assignable to ${target.customType}`,
      );
      return;
    }
  }
  if (source.kind !== target.kind) {
    if (source.kind === 'number' && target.kind === 'string') {
      return;
    }
    addMismatch(
      output,
      basePath,
      source,
      target,
      `Expected ${target.kind} but received ${source.kind}`,
    );
    return;
  }
  if (!enumValuesAssignable(source, target)) {
    addMismatch(output, basePath, source, target, 'Enum values are outside the target value set');
    return;
  }
  if (source.kind === 'array' && target.kind === 'array') {
    if (source.items && target.items) {
      output.push(
        ...collectContextSchemaTypeMismatches(
          source.items,
          target.items,
          formatSchemaPath(basePath, '[]'),
          depth + 1,
        ),
      );
    }
    return;
  }
  if (source.kind === 'object' && target.kind === 'object') {
    const sourceProperties = source.properties ?? {};
    const targetProperties = target.properties ?? {};
    for (const [key, targetChild] of Object.entries(targetProperties)) {
      const sourceChild = sourceProperties[key];
      const childPath = formatSchemaPath(basePath, key);
      if (!sourceChild) {
        if (targetChild.required) {
          addMismatch(output, childPath, source, targetChild, 'Required property is missing');
        }
        continue;
      }
      output.push(
        ...collectContextSchemaTypeMismatches(sourceChild, targetChild, childPath, depth + 1),
      );
    }
  }
}

export function collectContextSchemaTypeMismatches(
  source: ContextValueSchema | undefined,
  target: ContextValueSchema | undefined,
  basePath = '',
  depth = 0,
): SchemaTypeMismatch[] {
  if (!source || !target) {
    return [];
  }
  const output: SchemaTypeMismatch[] = [];
  collectAssignableMismatches(source, target, basePath, output, depth);
  return output;
}

export function isContextSchemaAssignable(
  source: ContextValueSchema | undefined,
  target: ContextValueSchema | undefined,
): boolean {
  return collectContextSchemaTypeMismatches(source, target).length === 0;
}

export async function collectContextSchemaTypeMismatchesWithRefs(
  source: ContextValueSchema | undefined,
  target: ContextValueSchema | undefined,
  resolver?: ContextSchemaTypeResolver | undefined,
  basePath = '',
): Promise<SchemaTypeMismatch[]> {
  const [resolvedSource, resolvedTarget] = await Promise.all([
    resolveContextSchemaWithRefs(source, resolver),
    resolveContextSchemaWithRefs(target, resolver),
  ]);
  return collectContextSchemaTypeMismatches(resolvedSource, resolvedTarget, basePath);
}

export async function isContextSchemaAssignableWithRefs(
  source: ContextValueSchema | undefined,
  target: ContextValueSchema | undefined,
  resolver?: ContextSchemaTypeResolver | undefined,
): Promise<boolean> {
  return (await collectContextSchemaTypeMismatchesWithRefs(source, target, resolver)).length === 0;
}

export function isContextSchemaTypeCompatible(
  source: ContextValueSchema | undefined,
  target: ContextValueSchema | undefined,
): boolean {
  return isContextSchemaAssignable(source, target);
}

export async function isContextSchemaTypeCompatibleWithRefs(
  source: ContextValueSchema | undefined,
  target: ContextValueSchema | undefined,
  resolver?: ContextSchemaTypeResolver | undefined,
): Promise<boolean> {
  return isContextSchemaAssignableWithRefs(source, target, resolver);
}

function formatTsPropertyKey(key: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key);
}

function formatTsEnumValue(value: ContextSchemaEnumValue): string {
  return JSON.stringify(value);
}

export function contextValueSchemaToTypeScript(schema: ContextValueSchema | undefined): string {
  if (!schema) {
    return 'any';
  }
  let typeSource: string;
  if (schema.oneOf && schema.oneOf.length > 0) {
    typeSource = schema.oneOf.map((item) => contextValueSchemaToTypeScript(item)).join(' | ');
  } else if (schema.enum && schema.enum.length > 0) {
    typeSource = schema.enum.map(formatTsEnumValue).join(' | ');
  } else if (isDictCustomType(schema.customType)) {
    typeSource = 'string';
  } else {
    switch (schema.kind) {
      case 'string':
      case 'number':
      case 'boolean':
      case 'any':
      case 'void':
        typeSource = schema.kind;
        break;
      case 'array':
        typeSource = `Array<${contextValueSchemaToTypeScript(schema.items)}>`;
        break;
      case 'object': {
        const properties = Object.entries(schema.properties ?? {});
        const objectLiteral =
          properties.length > 0
            ? `{ ${properties
                .map(([key, child]) => {
                  const optional = child.required === false ? '?' : '';
                  return `${formatTsPropertyKey(key)}${optional}: ${contextValueSchemaToTypeScript(child)};`;
                })
                .join(' ')} }`
            : '{}';
        typeSource = schema.allowUnknownChildren
          ? `${objectLiteral} & Record<string, any>`
          : objectLiteral;
        break;
      }
      default:
        typeSource = 'any';
    }
  }
  return schema.nullable ? `${typeSource} | null` : typeSource;
}

export function contextSchemaToTypeScript(name: string, schema: ContextValueSchema): string {
  return `declare const ${name}: ${contextValueSchemaToTypeScript(schema)};`;
}

export function generateContextDeclarationFromRoots(
  roots: Record<string, ContextValueSchema>,
): string {
  return Object.entries(roots)
    .map(([name, schema]) => contextSchemaToTypeScript(name, schema))
    .join('\n');
}

export function collectContextTypeRefs(
  schema: ContextValueSchema | undefined,
  output: ContextTypeRef[] = [],
): ContextTypeRef[] {
  if (!schema) {
    return output;
  }
  if (schema.typeRef) {
    output.push(cloneContextTypeRef(schema.typeRef));
  }
  if (schema.kind === 'object') {
    for (const child of Object.values(schema.properties ?? {})) {
      collectContextTypeRefs(child, output);
    }
  }
  if (schema.kind === 'array') {
    collectContextTypeRefs(schema.items, output);
  }
  for (const option of schema.oneOf ?? []) {
    collectContextTypeRefs(option, output);
  }
  return output;
}
