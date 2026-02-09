export const applicationColumn = [
  { title: 'Logo', dataIndex: 'logoFileId', align: 'center', width: 130 },
  { title: '名称', dataIndex: 'appName' },
  { title: '创建人', dataIndex: 'creator', align: 'center', width: 100 },
  { title: '修改时间', dataIndex: 'lastUpdateTime', align: 'center' },
  { title: '修改人', dataIndex: 'lastUpdator', width: 100 },
  { title: '操作', dataIndex: 'operation', width: 140 },
]
export const appDatabaseColumn = [
  { title: '名称', dataIndex: 'resourceName' },
  { title: 'URL', dataIndex: 'resourceUrl' },
  { title: '类型', dataIndex: 'resourceType' },
  { title: '关联时间', dataIndex: 'allotTime', align: 'center', width: 170 },
  { title: '分配人', dataIndex: 'allotUser', width: 90, align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 50 },
]
export const appDictColumn = [
  { title: '编码', dataIndex: 'catalogCode' },
  { title: '名称', dataIndex: 'catalogName' },
  { title: '描述', dataIndex: 'catalogDesc' },
  { title: '操作', dataIndex: 'operation', width: 50 },
]
export const appRuleColumn = [
  { title: '名称', dataIndex: 'ruleName' },
  { title: '类别', dataIndex: 'ruleType', align: 'center' },
  { title: '表达式', dataIndex: 'ruleFormula' },
  { title: '描述', dataIndex: 'ruleDesc' },
  { title: '操作', dataIndex: 'operation', align: 'center', width: 50 },
]
export const appRoleColumn = [
  { title: '名称', dataIndex: 'roleName' },
  { title: '描述', dataIndex: 'roleDesc' },
  { title: '操作', dataIndex: 'operation', width: 80 },
]
export const appI18nColumn = [
  { title: '条目', dataIndex: 'msgKey' },
  { title: '描述', dataIndex: 'msgValue' },
  { title: '操作', dataIndex: 'operation', width: 110, align: 'center' },
]
export const appVersionColumn = [
  { title: 'id', dataIndex: 'versionId', align: 'center', width: 256 },
  { title: '标签', dataIndex: 'versionLabel' },
  { title: '创建日期', dataIndex: 'dateCreated', align: 'center', width: 170 },
  { title: '创建人', dataIndex: 'creatorName', width: 100, align: 'center' },
  { title: '说明', dataIndex: 'noteInfo' },
  { title: '操作', dataIndex: 'operation', width: 140 },
]
export const appVersionFileColumn = [
  { title: '名称', dataIndex: 'name' },
  { title: '业务模块', dataIndex: 'optName' },
  { title: '标签', dataIndex: 'label' },
  { title: '描述', dataIndex: 'desc' },
]
export const appVersionDiffColumn = [
  { title: '名称', dataIndex: 'memo' },
  { title: '对象类型', dataIndex: 'type', align: 'center', width: 80 },
  { title: '差异类型', dataIndex: 'diff', align: 'center', width: 80 },
]
export const appVersionLogColumn = [
  { title: '对象类型', dataIndex: 'objectType', align: 'center', width: 100 },
  { title: '合并类型', dataIndex: 'mergeType', align: 'center', width: 100 },
  { title: '说明', dataIndex: 'mergeDesc' },
  { title: '时间', dataIndex: 'mergeTime', align: 'center', width: 170 },
  { title: '操作人', dataIndex: 'updateUserName', width: 100, align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 110, align: 'center' },
]
