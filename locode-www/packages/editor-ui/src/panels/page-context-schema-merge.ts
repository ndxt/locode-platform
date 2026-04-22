import {
  inferContextValueSchemaFromValue,
  mergeContextValueSchema,
  type ContextValueSchema,
} from '@shenbi/schema';

export function mergePageContextValueSchemaWithDefaultValue(
  explicitSchema: ContextValueSchema,
  defaultValue: unknown,
  id: string,
): ContextValueSchema {
  return mergeContextValueSchema(
    explicitSchema,
    inferContextValueSchemaFromValue(defaultValue, { type: 'default-value', id }),
  );
}
