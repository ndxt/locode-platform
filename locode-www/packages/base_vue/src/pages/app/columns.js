export const settingDatabaseColumn = [
  { title: '名称', dataIndex: 'resourceName' },
  { title: 'URL', dataIndex: 'resourceUrl' },
  { title: '类型', dataIndex: 'resourceType' },
  { title: '关联时间', dataIndex: 'allotTime', align: 'center', sorter: true, width: 170 },
  { title: '分配人', dataIndex: 'allotUser', align: 'center', width: 90 },
  { title: '操作', dataIndex: 'operation', width: 80 },
]
export const settingDictColumn = [
  { title: '编码', dataIndex: 'catalogCode' },
  { title: '名称', dataIndex: 'catalogName' },
  { title: '类别', dataIndex: 'catalogType', width: 80, align: 'center' },
  { title: '描述', dataIndex: 'catalogDesc' },
  { title: '操作', dataIndex: 'operation', width: 50 },
]
export const settingRuleColumn = [
  { title: '名称', dataIndex: 'ruleName' },
  { title: '类别', dataIndex: 'ruleType', align: 'center' },
  { title: '表达式', dataIndex: 'ruleFormula' },
  { title: '描述', dataIndex: 'ruleDesc' },
  { title: '操作', dataIndex: 'operation', align: 'center', width: 50 },
]
export const settingRoleColumn = [
  { title: '名称', dataIndex: 'roleName' },
  { title: '描述', dataIndex: 'roleDesc' },
  { title: '操作', dataIndex: 'operation', width: 80 },
]
export const settingVersionColumn = [
  { title: '标签', dataIndex: 'versionLabel' },
  { title: '创建日期', dataIndex: 'createTime', align: 'center', sorter: true, width: 170 },
  { title: '创建人', dataIndex: 'creator', align: 'center', width: 90 },
  { title: '描述', dataIndex: 'noteInfo' },
  { title: '操作', dataIndex: 'operation', width: 170 },
]
// export const appVersionFileColumn = [
//   { title: '名称', dataIndex: 'name' },
//   { title: '业务模块', dataIndex: 'optName' },
//   { title: '标签', dataIndex: 'label' },
//   { title: '描述', dataIndex: 'desc' },
// ]
// export const appVersionDiffColumn = [
//   { title: '名称', dataIndex: 'memo' },
//   { title: '对象类型', dataIndex: 'type', align: 'center', width: 80 },
//   { title: '差异类型', dataIndex: 'diff', align: 'center', width: 80 },
// ]
// export const appVersionLogColumn = [
//   { title: '对象类型', dataIndex: 'objectType', align: 'center', width: 100 },
//   { title: '合并类型', dataIndex: 'mergeType', align: 'center', width: 100 },
//   { title: '说明', dataIndex: 'mergeDesc' },
//   { title: '时间', dataIndex: 'mergeTime', align: 'center', width: 170 },
//   { title: '操作人', dataIndex: 'updateUserName', width: 100, align: 'center' },
//   { title: '操作', dataIndex: 'operation', width: 110, align: 'center' },
// ]
// export const appI18nColumn = [
//   { title: '条目', dataIndex: 'msgKey' },
//   { title: '描述', dataIndex: 'msgValue' },
//   { title: '操作', dataIndex: 'operation', width: 110, align: 'center' },
// ]
export const recyclePageColumn = [
  { title: '名称', dataIndex: 'modelName' },
  { title: '发布时间', dataIndex: 'lastModifyDate', align: 'center', sorter: true, width: 170 },
  { title: '创建人', dataIndex: 'recorderName', width: 100, align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 80 },
]
export const recycleDdeColumn = [
  { title: '名称', dataIndex: 'packetName' },
  { title: '类型', dataIndex: 'taskType', align: 'center', width: 120 },
  // { title: '所属菜单', dataIndex: 'optName' },
  { title: '创建时间', dataIndex: 'recordDate', align: 'center', sorter: true },
  { title: '上次执行时间', dataIndex: 'lastRunTime', align: 'center', sorter: true },
  { title: '下次执行时间', dataIndex: 'nextRunTime', align: 'center', sorter: true },
  { title: '发布时间', dataIndex: 'publishDate', align: 'center', sorter: true },
  { title: '操作', dataIndex: 'operation', width: 80 },
]
export const recycleFlowColumn = [
  { title: '名称', dataIndex: 'flowName' },
  { title: '代码', dataIndex: 'flowCode' },
  { title: '标签', dataIndex: 'flowTag', width: 100 },
  { title: '版本', dataIndex: 'version', width: 80 },
  { title: '操作', dataIndex: 'operation', width: 80 },
]
