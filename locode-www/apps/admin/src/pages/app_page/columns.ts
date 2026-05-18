export const developPageColumns = [
  { title: '名称', dataIndex: 'pageName' },
  { title: '代码', dataIndex: 'pageId' },
  { title: '状态', dataIndex: 'pageState', align: 'center', width: 80 },
  { title: '标签', dataIndex: 'apiTag', align: 'center', width: 100 },
  { title: '更新人', dataIndex: 'lastUpdator', width: 100, align: 'center' },
  { title: '更新时间', dataIndex: 'lastUpdateTime', align: 'center', sorter: true },
  { title: '发布时间', dataIndex: 'publishTime', align: 'center', sorter: true },
  { title: '操作', dataIndex: 'operation', width: 140 },
];

export const developDdeColumns = [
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

export const developDdePowerColumns = [
  { title: '编码', dataIndex: 'optScopeCode' },
  { title: '权限名称', dataIndex: 'scopeName' },
  { title: '过滤条件', dataIndex: 'filterCondition' },
  { title: '权限说明', dataIndex: 'scopeMemo' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];

export const developFlowColumns = [
  { title: '名称', dataIndex: 'flowName' },
  { title: '代码', dataIndex: 'flowCode' },
  { title: '状态', dataIndex: 'flowState', align: 'center', width: 80 },
  { title: '版本', dataIndex: 'flowVersion', align: 'center', width: 80 },
  { title: '发布时间', dataIndex: 'flowPublishTime', align: 'center', sorter: true },
  { title: '操作', dataIndex: 'operation', width: 240 },
];

export const developFlowVariableColumns = [
  { title: '名称', dataIndex: 'varName' },
  { title: '类型', dataIndex: 'varType', align: 'center', width: 80 },
  { title: '说明', dataIndex: 'varDesc' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];

export const developFlowStageColumns = [
  { title: '名称', dataIndex: 'stageName' },
  { title: '代码', dataIndex: 'stageCode' },
  { title: '顺序', dataIndex: 'stageOrder', align: 'center' },
  { title: '期限设置', dataIndex: 'timeLimit' },
  { title: '逾期处理', dataIndex: 'expireOpt', render: (value: string) => {
    const map: Record<string, string> = { O: '不处理', N: '仅通知', C: '强制提交', E: '终止流程', A: '调用API' };
    return map[String(value)] ?? value;
  }},
  { title: '提前预警时间', dataIndex: 'warningParam' },
  { title: '接口 API', dataIndex: 'expireCallApi' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];

export const developFlowRoleColumns = [
  { title: '名称', dataIndex: 'roleName' },
  { title: '代码', dataIndex: 'roleCode' },
  { title: '表达式', dataIndex: 'formulaCode' },
  { title: '排序', dataIndex: 'roleOrder', align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];

export const developFlowOrganizeColumns = [
  { title: '名称', dataIndex: 'roleName' },
  { title: '代码', dataIndex: 'roleCode' },
  { title: '排序', dataIndex: 'roleOrder', align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];

export const developFlowInstanceColumns = [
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

export const developFlowVersionColumns = [
  { title: '类型', dataIndex: 'flowClass', align: 'center' },
  { title: '状态', dataIndex: 'flowState', align: 'center' },
  { title: '版本', dataIndex: 'flowVersion', align: 'center' },
  { title: '发布人', dataIndex: 'lastUpdator', align: 'center' },
  { title: '更新时间', dataIndex: 'lastUpdateTime', width: 160, align: 'center' },
];

export const settingResourceColumns = [
  { title: '名称', dataIndex: 'name' },
  { title: '描述', dataIndex: 'desc' },
  { title: '关联时间', dataIndex: 'allotTime', align: 'center', sorter: true, width: 160 },
  { title: '分配人', dataIndex: 'allotUser', align: 'center', width: 90 },
  { title: '操作', dataIndex: 'operation', width: 80 },
];

export const settingDatabaseColumns = [
  { title: '名称', dataIndex: 'serviceName' },
  { title: 'URL', dataIndex: 'serviceUrl' },
  { title: '类型', dataIndex: 'serviceType' },
  { title: '关联时间', dataIndex: 'allotTime', align: 'center', sorter: true, width: 160 },
  { title: '分配人', dataIndex: 'allotUser', align: 'center', width: 90 },
  { title: '操作', dataIndex: 'operation', width: 80 },
];

export const settingDictColumns = [
  { title: '编码', dataIndex: 'catalogCode' },
  { title: '名称', dataIndex: 'catalogName' },
  { title: '类别', dataIndex: 'catalogType', width: 80, align: 'center' },
  { title: '描述', dataIndex: 'catalogDesc' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];

export const settingRuleColumns = [
  { title: '名称', dataIndex: 'ruleName' },
  { title: '类别', dataIndex: 'ruleType', align: 'center' },
  { title: '表达式', dataIndex: 'ruleFormula' },
  { title: '描述', dataIndex: 'ruleDesc' },
  { title: '操作', dataIndex: 'operation', align: 'center', width: 50 },
];

export const settingRoleColumns = [
  { title: '名称', dataIndex: 'roleName' },
  { title: '描述', dataIndex: 'roleDesc' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];

export const settingVersionColumns = [
  { title: '标签', dataIndex: 'versionLabel' },
  { title: '合并状态', dataIndex: 'mergeStatus', align: 'center', width: 90 },
  { title: '创建日期', dataIndex: 'createTime', align: 'center', sorter: true, width: 160 },
  { title: '创建人', dataIndex: 'creator', align: 'center', width: 90 },
  { title: '描述', dataIndex: 'noteInfo' },
  { title: '操作', dataIndex: 'operation', width: 200 },
];

export const recyclePageColumns = [
  { title: '名称', dataIndex: 'pageName' },
  { title: '代码', dataIndex: 'pageId' },
  { title: '状态', dataIndex: 'pageState', align: 'center', width: 80 },
  { title: '标签', dataIndex: 'apiTag', align: 'center', width: 100 },
  { title: '更新人', dataIndex: 'lastUpdator', width: 100, align: 'center' },
  { title: '更新时间', dataIndex: 'lastUpdateTime', align: 'center', sorter: true },
  { title: '发布时间', dataIndex: 'publishTime', align: 'center', sorter: true },
  { title: '操作', dataIndex: 'operation', width: 80 },
];

export const recycleDdeColumns = [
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

export const recycleFlowColumns = [
  { title: '名称', dataIndex: 'flowName' },
  { title: '代码', dataIndex: 'flowCode' },
  { title: '状态', dataIndex: 'flowState', align: 'center', width: 80 },
  { title: '版本', dataIndex: 'flowVersion', align: 'center', width: 80 },
  { title: '发布时间', dataIndex: 'flowPublishTime', align: 'center', sorter: true },
  { title: '操作', dataIndex: 'operation', width: 80 },
];
