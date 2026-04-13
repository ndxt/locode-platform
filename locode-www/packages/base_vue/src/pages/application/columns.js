export const applicationColumn = [
  { title: 'Logo', dataIndex: 'logoFileId', align: 'center', width: 110 },
  { title: '名称', dataIndex: 'appName' },
  { title: '创建人', dataIndex: 'creator', align: 'center', width: 80 },
  { title: '修改时间', dataIndex: 'lastUpdateTime', align: 'center', width: 160 },
  { title: '修改人', dataIndex: 'lastUpdator', align: 'center', width: 80 },
  { title: '操作', dataIndex: 'operation', width: 180 },
];
export const appDatabaseColumn = [
  { title: '名称', dataIndex: 'serviceName' },
  { title: 'URL', dataIndex: 'serviceUrl' },
  { title: '类型', dataIndex: 'serviceType' },
  { title: '关联时间', dataIndex: 'allotTime', align: 'center', width: 160 },
  { title: '分配人', dataIndex: 'allotUser', width: 90, align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];
export const appDictColumn = [
  { title: '编码', dataIndex: 'catalogCode' },
  { title: '名称', dataIndex: 'catalogName' },
  { title: '描述', dataIndex: 'catalogDesc' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];
export const appRuleColumn = [
  { title: '名称', dataIndex: 'ruleName' },
  { title: '类别', dataIndex: 'ruleType', align: 'center' },
  { title: '表达式', dataIndex: 'ruleFormula' },
  { title: '描述', dataIndex: 'ruleDesc' },
  { title: '操作', dataIndex: 'operation', align: 'center', width: 50 },
];
export const appRoleColumn = [
  { title: '名称', dataIndex: 'roleName' },
  { title: '描述', dataIndex: 'roleDesc' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];
