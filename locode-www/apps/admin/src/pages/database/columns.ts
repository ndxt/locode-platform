import type { MetadataColumn, SelectOption } from './types';

function toCamelCase(value: string): string {
  return value.replace(/[_-]+([a-zA-Z0-9])/g, (_, letter: string) => letter.toUpperCase());
}

export const databaseColumns = [
  { title: '名称', dataIndex: 'serviceName' },
  { title: 'URL', dataIndex: 'serviceUrl' },
  { title: '用户', dataIndex: 'username', align: 'center', width: 100 },
  { title: '类型', dataIndex: 'serviceType' },
  { title: '所属应用', dataIndex: 'applicationId' },
  { title: '创建人', dataIndex: 'creator', align: 'center', width: 90 },
  { title: '创建时间', dataIndex: 'createTime', align: 'center', sorter: true, width: 160 },
  { title: '操作', dataIndex: 'operation', width: 110 },
];

export const tableColumns = [
  { title: '名称', dataIndex: 'tableName' },
  { title: '中文名', dataIndex: 'tableLabelName' },
  { title: '类型', dataIndex: 'tableType', align: 'center', width: 90 },
  { title: '状态', dataIndex: 'publishStatus', align: 'center', width: 90 },
  { title: '修改日期', dataIndex: 'lastUpdateTime', align: 'center', sorter: true, width: 160 },
  { title: '修改人', dataIndex: 'lastUpdator', align: 'center', width: 90 },
  { title: '描述', dataIndex: 'tableComment' },
  { title: '操作', dataIndex: 'operation', width: 110 },
];

export const metadataFieldListColumns = [
  { title: '序', dataIndex: 'index', align: 'center', width: 50 },
  { title: '名称', dataIndex: 'fieldLabelName' },
  { title: '代码', dataIndex: 'columnName' },
  { title: '类型', dataIndex: 'fieldType', width: 120 },
  { title: '长度', dataIndex: 'maxLength', width: 80 },
  { title: '精度', dataIndex: 'scale', width: 80 },
  { title: '必填', dataIndex: 'mandatory', align: 'center', width: 50 },
  { title: '主键', dataIndex: 'primaryKey', align: 'center', width: 50 },
  { title: '描述', dataIndex: 'columnComment' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];

export const metadataFieldIndexColumns = [
  { title: '名称', dataIndex: 'indexName' },
  { title: '字段', dataIndex: 'indexFields' },
  { title: '类型', dataIndex: 'indexType', width: 120 },
  { title: '描述', dataIndex: 'indexComment' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];

export const metadataFieldInfoColumns = [
  { title: '代码', dataIndex: 'columnName' },
  { title: '名称', dataIndex: 'fieldLabelName' },
  { title: '属性名', dataIndex: 'columnNameDesc' },
  { title: '长度', dataIndex: 'columnLength', align: 'center', width: 80 },
  { title: '必填', dataIndex: 'mandatory', align: 'center', width: 80 },
  { title: '主键', dataIndex: 'primaryKey', align: 'center', width: 80 },
  { title: '生成规则', dataIndex: 'autoCreateRule' },
  { title: '引用数据', dataIndex: 'referenceData' },
  { title: '描述', dataIndex: 'columnComment' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];

export const metadataFieldRelColumns = [
  { title: '名称', dataIndex: 'relationName' },
  { title: '父表', dataIndex: 'parentTableId' },
  { title: '子表', dataIndex: 'childTableId' },
  { title: '明细', dataIndex: 'relationDetail' },
  { title: '描述', dataIndex: 'relationComment' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];

export const metadataFieldRelationColumns = [
  { title: '引用表', dataIndex: 'parentColumn' },
  { title: '被引用表', dataIndex: 'childColumn' },
  { title: '操作', dataIndex: 'action', width: 50, align: 'center' },
];

export function buildMetadataDataColumns(fieldOptions: SelectOption[], fields: string[] = []) {
  const selected = fields.length
    ? fieldOptions.filter((item) => fields.includes(String(item.value)))
    : fieldOptions;

  const columns: Array<Record<string, unknown>> = selected.map((item) => ({
    title: item.value,
    dataIndex: toCamelCase(String(item.value)),
  }));

  return columns.concat({ title: '操作', dataIndex: 'operation', width: 80 });
}

export function buildFieldOptions(columns: MetadataColumn[] = []): SelectOption[] {
  return columns
    .filter((item) => item.columnName !== undefined)
    .map((item) => ({
      ...item,
      value: String(item.columnName ?? ''),
      label: `${String(item.columnName ?? '')}（${String(item.fieldLabelName || item.columnName || '')}）`,
    }));
}
