export const resourceDatabaseColumn = [
  { title: '名称', dataIndex: 'serviceName' },
  { title: 'URL', dataIndex: 'serviceUrl' },
  { title: '用户', dataIndex: 'username', align: 'center', width: 100 },
  { title: '类型', dataIndex: 'serviceType' },
  { title: '所属应用', dataIndex: 'applicationId' },
  { title: '创建人', dataIndex: 'creator', align: 'center', width: 90 },
  { title: '创建时间', dataIndex: 'createTime', align: 'center', sorter: true, width: 160 },
  { title: '操作', dataIndex: 'operation', width: 110 },
];
export const resourceTableColumn = [
  { title: '名称', dataIndex: 'tableName' },
  { title: '中文名', dataIndex: 'tableLabelName' },
  { title: '类型', dataIndex: 'tableType', align: 'center', width: 90 },
  { title: '状态', dataIndex: 'publishStatus', align: 'center', width: 90 },
  { title: '修改日期', dataIndex: 'lastUpdateTime', align: 'center', sorter: true, width: 160 },
  { title: '修改人', dataIndex: 'lastUpdator', align: 'center', width: 90 },
  { title: '描述', dataIndex: 'tableComment' },
  { title: '操作', dataIndex: 'operation', width: 110 },
];
export const resourceTableIndexColumn = [
  { title: '名称', dataIndex: 'indexName' },
  { title: '字段', dataIndex: 'indexFields' },
  { title: '类型', dataIndex: 'indexType', width: 120 },
  { title: '描述', dataIndex: 'indexComment' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];