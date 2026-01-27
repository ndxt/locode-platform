export const resourceDatabaseColumn = [
  { title: '名称', dataIndex: 'databaseName' },
  { title: 'URL', dataIndex: 'databaseUrl' },
  { title: '用户', dataIndex: 'username', align: 'center', width: 100 },
  { title: '类型', dataIndex: 'sourceType' },
  { title: '所属应用', dataIndex: 'relativeOs' },
  { title: '创建人', dataIndex: 'createUserName', align: 'center', width: 90 },
  { title: '创建时间', dataIndex: 'lastModifyDate', align: 'center', sorter: true, width: 170 },
  { title: '操作', dataIndex: 'operation', width: 110 }
]
export const applicationDatabaseColumn = [
  { title: '名称', dataIndex: 'databaseName' },
  { title: 'URL', dataIndex: 'databaseUrl' },
  { title: '类型', dataIndex: 'sourceType' },
  { title: '关联时间', dataIndex: 'pushTime', align: 'center', width: 170 },
  { title: '分配人', dataIndex: 'pushUserName', width: 90, align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 80 }
]