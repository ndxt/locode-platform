import { i18n } from '@shenbi/i18n/core';
import type { ContextValueSchema, ContextValueSchemaKind } from '@shenbi/schema';
import {
  getContextTypeRefDisplayLabel,
  getContextTypeRefKindLabel,
} from '../context-schema-ref-utils';

export const METADATA_OBJECT_TYPE_VALUE = 'metadata-object';
export const COMPONENT_TABLE_DATA_TYPE_VALUE = 'component-table-data';

export type ContextSchemaTypeValue =
  | ContextValueSchemaKind
  | typeof METADATA_OBJECT_TYPE_VALUE
  | typeof COMPONENT_TABLE_DATA_TYPE_VALUE;

export interface SchemaTypeCatalogOption {
  value: ContextSchemaTypeValue;
  label: string;
  description: string;
  group: 'basic' | 'complex' | 'component' | 'reference';
}

export const BASIC_CONTEXT_SCHEMA_TYPE_OPTIONS: Array<{
  value: ContextValueSchemaKind;
  label: string;
}> = [
  {
    value: 'string',
    get label() {
      return i18n.t('contextUi.types.string', { ns: 'editorUi' });
    },
  },
  {
    value: 'number',
    get label() {
      return i18n.t('contextUi.types.number', { ns: 'editorUi' });
    },
  },
  {
    value: 'boolean',
    get label() {
      return i18n.t('contextUi.types.boolean', { ns: 'editorUi' });
    },
  },
  {
    value: 'any',
    get label() {
      return i18n.t('contextUi.types.any', { ns: 'editorUi' });
    },
  },
  {
    value: 'void',
    get label() {
      return i18n.t('contextUi.types.void', { ns: 'editorUi' });
    },
  },
];

export const CONTEXT_SCHEMA_TYPE_OPTIONS: SchemaTypeCatalogOption[] = [
  {
    value: 'string',
    get label() {
      return i18n.t('contextUi.types.string', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.types.stringDescription', { ns: 'editorUi' });
    },
    group: 'basic',
  },
  {
    value: 'number',
    get label() {
      return i18n.t('contextUi.types.number', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.types.numberDescription', { ns: 'editorUi' });
    },
    group: 'basic',
  },
  {
    value: 'boolean',
    get label() {
      return i18n.t('contextUi.types.boolean', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.types.booleanDescription', { ns: 'editorUi' });
    },
    group: 'basic',
  },
  {
    value: 'any',
    get label() {
      return i18n.t('contextUi.types.any', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.types.anyDescription', { ns: 'editorUi' });
    },
    group: 'basic',
  },
  {
    value: 'void',
    get label() {
      return i18n.t('contextUi.types.void', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.types.voidDescription', { ns: 'editorUi' });
    },
    group: 'basic',
  },
  {
    value: 'object',
    get label() {
      return i18n.t('contextUi.types.object', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.types.objectDescription', { ns: 'editorUi' });
    },
    group: 'complex',
  },
  {
    value: 'array',
    get label() {
      return i18n.t('contextUi.types.array', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.types.arrayDescription', { ns: 'editorUi' });
    },
    group: 'complex',
  },
  {
    value: COMPONENT_TABLE_DATA_TYPE_VALUE,
    get label() {
      return i18n.t('contextUi.types.tableData', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.types.tableDataDescription', { ns: 'editorUi' });
    },
    group: 'component',
  },
  {
    value: METADATA_OBJECT_TYPE_VALUE,
    get label() {
      return i18n.t('contextUi.types.global', { ns: 'editorUi' });
    },
    get description() {
      return i18n.t('contextUi.types.globalDescription', { ns: 'editorUi' });
    },
    group: 'reference',
  },
];

export function getSchemaTypePickerValue(schema: ContextValueSchema): ContextSchemaTypeValue {
  if (schema.typeRef) {
    return METADATA_OBJECT_TYPE_VALUE;
  }
  if (schema.customType === COMPONENT_TABLE_DATA_TYPE_VALUE) {
    return COMPONENT_TABLE_DATA_TYPE_VALUE;
  }
  if (schema.kind === 'object' && schema.source?.type === 'metadata-table') {
    return METADATA_OBJECT_TYPE_VALUE;
  }
  return schema.kind;
}

function createComponentSchemaSource(id: string, label: string) {
  return { type: 'component' as const, id, label };
}

export function createComponentTableDataSchema(sourceId = 'tableData'): ContextValueSchema {
  return {
    kind: 'object',
    customType: COMPONENT_TABLE_DATA_TYPE_VALUE,
    source: createComponentSchemaSource(sourceId, '表格数据'),
    properties: {
      loading: {
        kind: 'boolean',
        source: createComponentSchemaSource(`${sourceId}.loading`, '加载状态'),
      },
      objList: {
        kind: 'array',
        source: createComponentSchemaSource(`${sourceId}.objList`, '对象列表'),
        items: {
          kind: 'object',
          allowUnknownChildren: true,
          source: createComponentSchemaSource(`${sourceId}.objList.item`, '行数据'),
          properties: {},
        },
      },
      pageDesc: {
        kind: 'object',
        source: createComponentSchemaSource(`${sourceId}.pageDesc`, '分页信息'),
        properties: {
          pageNo: {
            kind: 'number',
            source: createComponentSchemaSource(`${sourceId}.pageDesc.pageNo`, '当前页码'),
          },
          pageSize: {
            kind: 'number',
            source: createComponentSchemaSource(`${sourceId}.pageDesc.pageSize`, '每页条数'),
          },
          totalRows: {
            kind: 'number',
            source: createComponentSchemaSource(`${sourceId}.pageDesc.totalRows`, '总条数'),
          },
        },
      },
      selectedKeys: {
        kind: 'array',
        source: createComponentSchemaSource(`${sourceId}.selectedKeys`, '选中键'),
        items: {
          kind: 'string',
          source: createComponentSchemaSource(`${sourceId}.selectedKeys.item`, '选中键'),
        },
      },
    },
  };
}

export function createComponentTableDataDefaultValue(): {
  loading: boolean;
  objList: unknown[];
  pageDesc: {
    pageNo: number;
    pageSize: number;
    totalRows: number;
  };
  selectedKeys: string[];
} {
  return {
    loading: false,
    objList: [],
    pageDesc: {
      pageNo: 1,
      pageSize: 10,
      totalRows: 0,
    },
    selectedKeys: [],
  };
}

export function getSchemaTypeLabel(typeValue: ContextSchemaTypeValue): string {
  return (
    CONTEXT_SCHEMA_TYPE_OPTIONS.find((option) => option.value === typeValue)?.label ??
    i18n.t('contextUi.types.any', { ns: 'editorUi' })
  );
}

export function getSchemaTypeDescription(typeValue: ContextSchemaTypeValue): string {
  return (
    CONTEXT_SCHEMA_TYPE_OPTIONS.find((option) => option.value === typeValue)?.description ??
    i18n.t('contextUi.types.descriptionMissing', { ns: 'editorUi' })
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
      get subtitle() {
        return i18n.t('contextUi.types.globalName', {
          ns: 'editorUi',
          name: getContextTypeRefKindLabel(schema.typeRef),
        });
      },
      get kindLabel() {
        return i18n.t('contextUi.types.global', { ns: 'editorUi' });
      },
    };
  }
  return {
    title: getSchemaTypeLabel(typeValue),
    subtitle: getSchemaTypeDescription(typeValue),
    kindLabel: getSchemaTypeLabel(typeValue),
  };
}
