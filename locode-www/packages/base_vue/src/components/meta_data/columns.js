export const metadataFieldListColumn = [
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
]
export const metadataFieldIndexColumn = [
  { title: '名称', dataIndex: 'indexName' },
  { title: '字段', dataIndex: 'indexFields' },
  { title: '类型', dataIndex: 'indexType', width: 120 },
  { title: '描述', dataIndex: 'indexComment' },
  { title: '操作', dataIndex: 'operation', width: 50 },
]
export const metadataFieldInfoColumn = [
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
]
export const metadataFieldRelColumn = [
  { title: '名称', dataIndex: 'relationName' },
  { title: '父表', dataIndex: 'parentTableId' },
  { title: '子表', dataIndex: 'childTableId' },
  { title: '明细', dataIndex: 'relationDetail' },
  { title: '描述', dataIndex: 'relationComment' },
  { title: '操作', dataIndex: 'operation', width: 80 },
]
export const metadataFieldRelationColumn = [
  { title: '引用表', dataIndex: 'parentColumn' },
  { title: '被引用表', dataIndex: 'childColumn' },
  { title: '操作', dataIndex: 'action', width: 50, align: 'center' },
]