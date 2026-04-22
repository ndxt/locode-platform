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
  if (explicitSchema.kind === 'object' && explicitSchema.source?.type === 'metadata-table') {
    return cloneContextValueSchema(explicitSchema);
  }

  return mergeContextValueSchema(
    explicitSchema,
    inferContextValueSchemaFromValue(defaultValue, { type: 'default-value', id }),
  );
}
