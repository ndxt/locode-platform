export const resourceDatabaseColumn = [
  { title: '名称', dataIndex: 'resourceName' },
  { title: 'URL', dataIndex: 'resourceUrl' },
  { title: '用户', dataIndex: 'username', align: 'center', width: 100 },
  { title: '类型', dataIndex: 'resourceType' },
  { title: '所属应用', dataIndex: 'applicationId' },
  { title: '创建人', dataIndex: 'creator', align: 'center', width: 90 },
  { title: '创建时间', dataIndex: 'createTime', align: 'center', sorter: true, width: 170 },
  { title: '操作', dataIndex: 'operation', width: 110 },
]
export const resourceTableColumn = [
  { title: '名称', dataIndex: 'tableName' },
  { title: '中文名', dataIndex: 'tableLabelName' },
  { title: '类型', dataIndex: 'tableType', align: 'center', width: 90 },
  { title: '状态', dataIndex: 'publishStatus', align: 'center', width: 90 },
  { title: '修改日期', dataIndex: 'lastUpdateTime', align: 'center', sorter: true, width: 170 },
  { title: '修改人', dataIndex: 'lastUpdator', align: 'center', width: 90 },
  { title: '描述', dataIndex: 'tableComment' },
  { title: '操作', dataIndex: 'operation', width: 110 },
]
export const resourceTableFieldColumn = [
  { title: '代码', dataIndex: 'columnName' },
  { title: '名称', dataIndex: 'fieldLabelName' },
  { title: '类型', dataIndex: 'fieldType', align: 'center', width: 100 },
  { title: '长度', dataIndex: 'columnLength', align: 'center', width: 80 },
  { title: '精度', dataIndex: 'scale', align: 'center', width: 80 },
  { title: '必填', dataIndex: 'mandatory', align: 'center', width: 80 },
  { title: '主键', dataIndex: 'primaryKey', align: 'center', width: 80 },
  { title: '排序', dataIndex: 'columnOrder', align: 'center', width: 80 },
  { title: '修改日期', dataIndex: 'lastUpdateTime', align: 'center', sorter: true, width: 170 },
  { title: '操作', dataIndex: 'operation', width: 80 },
]
export const resourceTableField2Column = [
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
export const resourceTableRelColumn = [
  { title: '表名', dataIndex: 'tableName' },
  { title: '名称', dataIndex: 'relationName' },
  { title: '描述', dataIndex: 'relationComment' },
  { title: '操作', dataIndex: 'operation', width: 110 },
]
export const applicationDatabaseColumn = [
  { title: '名称', dataIndex: 'resourceName' },
  { title: 'URL', dataIndex: 'resourceUrl' },
  { title: '类型', dataIndex: 'resourceType' },
  { title: '关联时间', dataIndex: 'allotTime', align: 'center', width: 170 },
  { title: '分配人', dataIndex: 'allotUser', width: 90, align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 80 },
]