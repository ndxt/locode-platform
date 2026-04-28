import {
  cloneContextValueSchema,
  inferContextValueSchemaFromValue,
  mergeContextValueSchema,
  type ContextValueSchema,
} from '@shenbi/schema';

export function mergePageContextValueSchemaWithDefaultValue(
  explicitSchema: ContextValueSchema,
  defaultValue: unknown,
  id: string,
): ContextValueSchema {
  if (explicitSchema.typeRef) {
    return cloneContextValueSchema(explicitSchema);
  }

  if (explicitSchema.kind !== 'object' || explicitSchema.source?.type !== 'metadata-table') {
    return mergeContextValueSchema(
      explicitSchema,
      inferContextValueSchemaFromValue(defaultValue, { type: 'default-value', id }),
    );
  }

  // metadata-table objects: protect existing declared fields but allow new
  // non-metadata fields from the default value to be added.
  const next = cloneContextValueSchema(explicitSchema);
  const inferredSchema = inferContextValueSchemaFromValue(defaultValue, {
    type: 'default-value',
    id,
  });
  if (inferredSchema.kind !== 'object') {
    return next;
  }

  const declaredKeys = new Set(Object.keys(next.properties ?? {}));
  for (const [key, inferredChild] of Object.entries(inferredSchema.properties ?? {})) {
    if (declaredKeys.has(key)) {
      // Already declared (metadata or manual) — keep original type unchanged.
      continue;
    }
    // New key not present in declared schema — add it as a default-value field.
    if (!next.properties) {
      next.properties = {};
    }
    next.properties[key] = cloneContextValueSchema(inferredChild);
  }

  return next;
}
