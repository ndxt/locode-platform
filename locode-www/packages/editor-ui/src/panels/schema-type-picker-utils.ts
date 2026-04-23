import type { ContextValueSchema, ContextValueSchemaKind } from '@shenbi/schema';
import {
  getContextTypeRefDisplayLabel,
  getContextTypeRefKindLabel,
} from '../context-schema-ref-utils';

export const METADATA_OBJECT_TYPE_VALUE = 'metadata-object';

export type ContextSchemaTypeValue = ContextValueSchemaKind | typeof METADATA_OBJECT_TYPE_VALUE;

export interface SchemaTypeCatalogOption {
  value: ContextSchemaTypeValue;
  label: string;
  description: string;
  group: 'basic' | 'complex' | 'reference';
}

export const BASIC_CONTEXT_SCHEMA_TYPE_OPTIONS: Array<{
  value: ContextValueSchemaKind;
  label: string;
}> = [
  { value: 'string', label: '字符串' },
  { value: 'number', label: '数字' },
  { value: 'boolean', label: '布尔' },
  { value: 'any', label: '任意' },
  { value: 'void', label: '空值' },
];

export const CONTEXT_SCHEMA_TYPE_OPTIONS: SchemaTypeCatalogOption[] = [
  {
    value: 'string',
    label: '字符串',
    description: '用于文本、标识符和普通字符内容。',
    group: 'basic',
  },
  {
    value: 'number',
    label: '数字',
    description: '用于整数、小数和需要计算的数值。',
    group: 'basic',
  },
  {
    value: 'boolean',
    label: '布尔',
    description: '用于开关、判断结果和 true / false 状态。',
    group: 'basic',
  },
  {
    value: 'any',
    label: '任意',
    description: '暂不约束具体类型，适合早期占位。',
    group: 'basic',
  },
  {
    value: 'void',
    label: '空值',
    description: '表示无返回值或无有效内容。',
    group: 'basic',
  },
  {
    value: 'object',
    label: '对象',
    description: '用于包含多个字段的结构化数据。',
    group: 'complex',
  },
  {
    value: 'array',
    label: '数组',
    description: '用于同类元素的列表集合。',
    group: 'complex',
  },
  {
    value: METADATA_OBJECT_TYPE_VALUE,
    label: '全局类型',
    description: '引用元数据表、Gateway 入参/返回等固定来源类型。',
    group: 'reference',
  },
];

export function getSchemaTypePickerValue(schema: ContextValueSchema): ContextSchemaTypeValue {
  if (schema.typeRef) {
    return METADATA_OBJECT_TYPE_VALUE;
  }
  if (schema.kind === 'object' && schema.source?.type === 'metadata-table') {
    return METADATA_OBJECT_TYPE_VALUE;
  }
  return schema.kind;
}

export function getSchemaTypeLabel(typeValue: ContextSchemaTypeValue): string {
  return CONTEXT_SCHEMA_TYPE_OPTIONS.find((option) => option.value === typeValue)?.label ?? '任意';
}

export function getSchemaTypeDescription(typeValue: ContextSchemaTypeValue): string {
  return (
    CONTEXT_SCHEMA_TYPE_OPTIONS.find((option) => option.value === typeValue)?.description ??
    '未定义类型说明'
  );
}

export function getSchemaTypeTriggerSummary(
  schema: ContextValueSchema | null | undefined,
  typeValue: ContextSchemaTypeValue,
): {
  title: string;
  subtitle: string;
  kindLabel: string;
} {
  if (schema?.typeRef) {
    return {
      title: getContextTypeRefDisplayLabel(schema),
      subtitle: `全局类型 · ${getContextTypeRefKindLabel(schema.typeRef)}`,
      kindLabel: '全局类型',
    };
  }
  return {
    title: getSchemaTypeLabel(typeValue),
    subtitle: getSchemaTypeDescription(typeValue),
    kindLabel: getSchemaTypeLabel(typeValue),
  };
}
