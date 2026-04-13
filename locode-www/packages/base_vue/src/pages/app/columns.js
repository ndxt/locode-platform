export const developPageColumn = [
  { title: '名称', dataIndex: 'pageName' },
  { title: '代码', dataIndex: 'pageId' },
  { title: '状态', dataIndex: 'pageState', align: 'center', width: 80 },
  { title: '标签', dataIndex: 'apiTag', align: 'center', width: 100 },
  { title: '更新人', dataIndex: 'lastUpdator', width: 100, align: 'center' },
  { title: '更新时间', dataIndex: 'lastUpdateTime', align: 'center', sorter: true },
  { title: '发布时间', dataIndex: 'publishTime', align: 'center', sorter: true },
  { title: '操作', dataIndex: 'operation', width: 140 },
];
export const developDdeColumn = [
  { title: '名称', dataIndex: 'optName' },
  { title: '代码', dataIndex: 'optApiId' },
  { title: '状态', dataIndex: 'ddeState', align: 'center', width: 80 },
  { title: '类型', dataIndex: 'taskType', align: 'center', width: 120 },
  { title: '级别', dataIndex: 'logLevel', align: 'center', width: 80 },
  { title: '标签', dataIndex: 'apiTag', align: 'center', width: 100 },
  { title: '上次执行时间', dataIndex: 'lastRunTime', align: 'center', sorter: true },
  { title: '下次执行时间', dataIndex: 'nextRunTime', align: 'center', sorter: true },
  { title: '发布时间', dataIndex: 'publishTime', align: 'center', sorter: true },
  { title: '操作', dataIndex: 'operation', width: 140 },
];
export const developDdePowerColumn = [
  { title: '编码', dataIndex: 'optScopeCode' },
  { title: '权限名称', dataIndex: 'scopeName' },
  { title: '过滤条件', dataIndex: 'filterCondition' },
  { title: '权限说明', dataIndex: 'scopeMemo' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];
export const developFlowColumn = [
  { title: '名称', dataIndex: 'flowName' },
  { title: '代码', dataIndex: 'flowCode' },
  { title: '状态', dataIndex: 'flowState', align: 'center', width: 80 },
  { title: '版本', dataIndex: 'flowVersion', align: 'center', width: 80 },
  { title: '发布时间', dataIndex: 'flowPublishTime', align: 'center', sorter: true },
  { title: '操作', dataIndex: 'operation', width: 230 },
];
export const developFlowVariableColumn = [
  { title: '名称', dataIndex: 'varName' },
  { title: '类型', dataIndex: 'varType', align: 'center', width: 80 },
  { title: '说明', dataIndex: 'varDesc' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];
export const developFlowStageColumn = [
  { title: '名称', dataIndex: 'stageName' },
  { title: '代码', dataIndex: 'stageCode' },
  { title: '时间限制', dataIndex: 'timeLimit' },
  { title: '超时操作', dataIndex: 'expireOpt' },
  { title: '顺序', dataIndex: 'stageOrder', align: 'center' },
  { title: '超时API', dataIndex: 'expireCallApi' },
  { title: '预警参数', dataIndex: 'warningParam' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];
export const developFlowRoleColumn = [
  { title: '名称', dataIndex: 'roleName' },
  { title: '代码', dataIndex: 'roleCode' },
  { title: '表达式', dataIndex: 'formulaCode' },
  { title: '排序', dataIndex: 'roleOrder', align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];
export const developFlowOrganizeColumn = [
  { title: '名称', dataIndex: 'roleName' },
  { title: '代码', dataIndex: 'roleCode' },
  { title: '排序', dataIndex: 'roleOrder', align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];
export const developFlowInstanceColumn = [
  { title: '实例号', dataIndex: 'flowInstId' },
  { title: '实例名称', dataIndex: 'flowOptName' },
  { title: '业务号', dataIndex: 'flowOptTag' },
  { title: '状态', dataIndex: 'instState', align: 'center', width: 90 },
  { title: '发起人', dataIndex: 'userCode', align: 'center', width: 90 },
  { title: '机构', dataIndex: 'unitCode', align: 'center' },
  { title: '计时状态', dataIndex: 'timerStatus', align: 'center', width: 90 },
  { title: '预警时间', dataIndex: 'warningTime', width: 160, align: 'center' },
  { title: '暂停时间', dataIndex: 'pauseTime', width: 160, align: 'center' },
  { title: '最后期限', dataIndex: 'deadlineTime', width: 160, align: 'center' },
  { title: '创建时间', dataIndex: 'createTime', width: 160, align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 120 },
];
export const developFlowVersionColumn = [
  { title: '类型', dataIndex: 'flowClass', align: 'center' },
  { title: '状态', dataIndex: 'flowState', align: 'center' },
  { title: '版本', dataIndex: 'flowVersion', align: 'center' },
  { title: '发布人', dataIndex: 'lastUpdator', align: 'center' },
  { title: '更新时间', dataIndex: 'lastUpdateTime', width: 160, align: 'center' },
];
export const developDataColumn = [
  { title: '名称', dataIndex: 'flowName' },
  { title: '代码', dataIndex: 'flowCode' },
  { title: '标签', dataIndex: 'flowTag', width: 100 },
  { title: '版本', dataIndex: 'version', width: 80 },
  { title: '操作', dataIndex: 'operation', width: 80 },
];
export const settingDatabaseColumn = [
  { title: '名称', dataIndex: 'serviceName' },
  { title: 'URL', dataIndex: 'serviceUrl' },
  { title: '类型', dataIndex: 'serviceType' },
  { title: '关联时间', dataIndex: 'allotTime', align: 'center', sorter: true, width: 160 },
  { title: '分配人', dataIndex: 'allotUser', align: 'center', width: 90 },
  { title: '操作', dataIndex: 'operation', width: 80 },
];
export const settingDictColumn = [
  { title: '编码', dataIndex: 'catalogCode' },
  { title: '名称', dataIndex: 'catalogName' },
  { title: '类别', dataIndex: 'catalogType', width: 80, align: 'center' },
  { title: '描述', dataIndex: 'catalogDesc' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];
export const settingRuleColumn = [
  { title: '名称', dataIndex: 'ruleName' },
  { title: '类别', dataIndex: 'ruleType', align: 'center' },
  { title: '表达式', dataIndex: 'ruleFormula' },
  { title: '描述', dataIndex: 'ruleDesc' },
  { title: '操作', dataIndex: 'operation', align: 'center', width: 50 },
];
export const settingRoleColumn = [
  { title: '名称', dataIndex: 'roleName' },
  { title: '描述', dataIndex: 'roleDesc' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];
export const settingVersionColumn = [
  { title: '标签', dataIndex: 'versionLabel' },
  { title: '合并状态', dataIndex: 'mergeStatus', align: 'center', width: 90 },
  { title: '创建日期', dataIndex: 'createTime', align: 'center', sorter: true, width: 160 },
  { title: '创建人', dataIndex: 'creator', align: 'center', width: 90 },
  { title: '描述', dataIndex: 'noteInfo' },
  { title: '操作', dataIndex: 'operation', width: 200 },
];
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
//   { title: '时间', dataIndex: 'mergeTime', align: 'center', width: 160 },
//   { title: '操作人', dataIndex: 'updateUserName', width: 100, align: 'center' },
//   { title: '操作', dataIndex: 'operation', width: 110, align: 'center' },
// ]
// export const appI18nColumn = [
//   { title: '条目', dataIndex: 'msgKey' },
//   { title: '描述', dataIndex: 'msgValue' },
//   { title: '操作', dataIndex: 'operation', width: 110, align: 'center' },
// ]
export const recyclePageColumn = [
  { title: '名称', dataIndex: 'pageName' },
  { title: '代码', dataIndex: 'pageId' },
  { title: '状态', dataIndex: 'pageState', align: 'center', width: 80 },
  { title: '标签', dataIndex: 'apiTag', align: 'center', width: 100 },
  { title: '更新人', dataIndex: 'lastUpdator', width: 100, align: 'center' },
  { title: '更新时间', dataIndex: 'lastUpdateTime', align: 'center', sorter: true },
  { title: '发布时间', dataIndex: 'publishTime', align: 'center', sorter: true },
  { title: '操作', dataIndex: 'operation', width: 80 },
];
export const recycleDdeColumn = [
  { title: '名称', dataIndex: 'optName' },
  { title: '代码', dataIndex: 'optApiId' },
  { title: '状态', dataIndex: 'ddeState', align: 'center', width: 80 },
  { title: '类型', dataIndex: 'taskType', align: 'center', width: 120 },
  { title: '级别', dataIndex: 'logLevel', align: 'center', width: 80 },
  { title: '标签', dataIndex: 'apiTag', align: 'center', width: 100 },
  { title: '上次执行时间', dataIndex: 'lastRunTime', align: 'center', sorter: true },
  { title: '下次执行时间', dataIndex: 'nextRunTime', align: 'center', sorter: true },
  { title: '发布时间', dataIndex: 'publishTime', align: 'center', sorter: true },
  { title: '操作', dataIndex: 'operation', width: 80 },
];
export const recycleFlowColumn = [
  { title: '名称', dataIndex: 'flowName' },
  { title: '代码', dataIndex: 'flowCode' },
  { title: '状态', dataIndex: 'flowState', align: 'center', width: 80 },
  { title: '版本', dataIndex: 'flowVersion', align: 'center', width: 80 },
  { title: '发布时间', dataIndex: 'flowPublishTime', align: 'center', sorter: true },
  { title: '操作', dataIndex: 'operation', width: 80 },
];
