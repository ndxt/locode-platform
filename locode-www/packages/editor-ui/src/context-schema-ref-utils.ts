import type { ContextTypeRef, ContextValueSchema } from '@shenbi/schema';

export interface SchemaPreviewRow {
  key: string;
  kind: string;
  required: boolean;
  label?: string | undefined;
  schema: ContextValueSchema;
}

export function getContextTypeRefKindLabel(typeRef: ContextTypeRef | undefined): string {
  switch (typeRef?.kind) {
    case 'metadata-table':
      return '元数据表';
    case 'gateway-input':
      return 'Gateway 入参';
    case 'gateway-output':
      return 'Gateway 返回';
    case 'component-state':
      return '组件状态';
    case 'page-state':
      return '页面状态';
    case 'page-param':
      return '页面参数';
    case 'method-param':
      return '方法入参';
    case 'method-return':
      return '方法返回';
    case 'custom':
      return '自定义类型';
    default:
      return '全局类型';
  }
}

export function getContextTypeRefDisplayLabel(schema: ContextValueSchema): string {
  return (
    schema.typeRef?.label ??
    schema.source?.label ??
    schema.typeRef?.id ??
    schema.source?.id ??
    '未命名类型'
  );
}

function getRefFieldKeysFromResolvedSchema(
  schema: ContextValueSchema | undefined,
): Set<string> | undefined {
  if (schema?.kind !== 'object') {
    return undefined;
  }
  return new Set(Object.keys(schema.properties ?? {}));
}

export function getContextSchemaRefFieldKeys(
  schema: ContextValueSchema,
  resolvedSchema?: ContextValueSchema | undefined,
): Set<string> {
  if (!schema.typeRef) {
    return new Set();
  }
  if (schema.typeRef.fields?.length) {
    return new Set(schema.typeRef.fields);
  }
  const resolvedKeys = getRefFieldKeysFromResolvedSchema(resolvedSchema);
  if (resolvedKeys) {
    return resolvedKeys;
  }
  if (schema.kind !== 'object') {
    return new Set();
  }
  return new Set(
    Object.entries(schema.properties ?? {})
      .filter(([, child]) => child.source?.type !== 'manual')
      .map(([key]) => key),
  );
}

export function splitContextSchemaRefProperties(
  schema: ContextValueSchema,
  resolvedSchema?: ContextValueSchema | undefined,
): {
  refEntries: Array<[string, ContextValueSchema]>;
  extensionEntries: Array<[string, ContextValueSchema]>;
  refFieldKeys: Set<string>;
} {
  if (schema.kind !== 'object') {
    return { refEntries: [], extensionEntries: [], refFieldKeys: new Set() };
  }
  if (!schema.typeRef) {
    return {
      refEntries: [],
      extensionEntries: Object.entries(schema.properties ?? {}),
      refFieldKeys: new Set(),
    };
  }

  const refFieldKeys = getContextSchemaRefFieldKeys(schema, resolvedSchema);
  const previewProperties =
    resolvedSchema?.kind === 'object' ? resolvedSchema.properties : schema.properties;
  const refEntries = Object.entries(previewProperties ?? {}).filter(([key]) =>
    refFieldKeys.has(key),
  );
  const extensionEntries = Object.entries(schema.properties ?? {}).filter(([key, child]) => {
    if (refFieldKeys.has(key)) {
      return false;
    }
    if (schema.typeRef?.fields?.length) {
      return true;
    }
    if (resolvedSchema?.kind === 'object') {
      return child.source?.type === 'manual';
    }
    return child.source?.type === 'manual';
  });

  return { refEntries, extensionEntries, refFieldKeys };
}

export function collectSchemaPreviewRows(
  schema: ContextValueSchema,
  resolvedSchema?: ContextValueSchema | undefined,
): SchemaPreviewRow[] {
  if (schema.typeRef) {
    return splitContextSchemaRefProperties(schema, resolvedSchema).refEntries.map(
      ([key, child]) => ({
        key,
        kind: child.typeRef ? 'ref' : child.kind,
        required: child.required === true,
        label: child.typeRef
          ? getContextTypeRefDisplayLabel(child)
          : child.source?.label ?? child.description,
        schema: child,
      }),
    );
  }
  if (schema.kind === 'object') {
    return Object.entries(schema.properties ?? {}).map(([key, child]) => ({
      key,
      kind: child.typeRef ? 'ref' : child.kind,
      required: child.required === true,
      label: child.typeRef
        ? getContextTypeRefDisplayLabel(child)
        : child.source?.label ?? child.description,
      schema: child,
    }));
  }
  if (schema.kind === 'array') {
    const itemSchema = schema.items ?? { kind: 'any' as const };
    return [
      {
        key: '[]',
        kind: itemSchema.typeRef ? 'ref' : itemSchema.kind,
        required: false,
        label: itemSchema.typeRef
          ? getContextTypeRefDisplayLabel(itemSchema)
          : itemSchema.source?.label ?? itemSchema.description,
        schema: itemSchema,
      },
    ];
  }
  return [];
}

export function getContextTypeRefFieldCount(
  schema: ContextValueSchema,
  resolvedSchema?: ContextValueSchema | undefined,
): number {
  if (!schema.typeRef) {
    return 0;
  }
  return splitContextSchemaRefProperties(schema, resolvedSchema).refEntries.length;
}

export function getContextSchemaRefExtensionCount(schema: ContextValueSchema): number {
  if (!schema.typeRef || schema.kind !== 'object') {
    return 0;
  }
  return splitContextSchemaRefProperties(schema).extensionEntries.length;
}

export function getContextSchemaRefSummary(schema: ContextValueSchema): string {
  const summary = [
    getContextTypeRefDisplayLabel(schema),
    '全局类型',
    getContextTypeRefKindLabel(schema.typeRef),
  ];
  const extensionCount = getContextSchemaRefExtensionCount(schema);
  if (extensionCount > 0) {
    summary.push(`+${extensionCount} 扩展`);
  }
  return summary.join(' · ');
}
