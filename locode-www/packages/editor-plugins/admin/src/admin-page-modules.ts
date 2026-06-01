import type {
  AdminHostAction,
  AdminPageCapability,
  AdminPageListColumn,
  AdminPageModule,
  AdminPageQueryField,
  AdminPageTableLayout,
  AdminViewId,
} from './types';
import { ADMIN_NAVIGATION_GROUPS, findAdminNavigationItem } from './admin-navigation';

const CAPABILITIES: Record<AdminHostAction, AdminPageCapability> = {
  list: {
    action: 'list',
    label: '查询',
    description: '通过 IDE 宿主命令读取列表或详情数据',
  },
  refresh: {
    action: 'refresh',
    label: '刷新',
    description: '重新拉取当前页面所需的后台数据',
  },
  detail: {
    action: 'detail',
    label: '详情',
    description: '通过宿主命令读取后台资源详情',
  },
  create: {
    action: 'create',
    label: '新增',
    description: '通过宿主命令提交新增后台资源请求',
  },
  update: {
    action: 'update',
    label: '编辑',
    description: '通过宿主命令提交后台资源变更请求',
  },
  delete: {
    action: 'delete',
    label: '删除',
    description: '通过宿主命令提交后台资源删除请求',
  },
  import: {
    action: 'import',
    label: '\u5bfc\u5165',
    description: '\u901a\u8fc7\u5bbf\u4e3b\u547d\u4ee4\u63d0\u4ea4\u5bfc\u5165\u8bf7\u6c42',
  },
  export: {
    action: 'export',
    label: '导出',
    description: '通过宿主命令触发后台导出能力',
  },
  syncResources: {
    action: 'syncResources',
    label: '\u540c\u6b65\u8d44\u6e90\u5e93',
    description:
      '\u901a\u8fc7\u5bbf\u4e3b\u547d\u4ee4\u8bfb\u53d6\u53ef\u540c\u6b65\u7684\u8d44\u6e90\u5e93',
  },
  syncTables: {
    action: 'syncTables',
    label: '\u540c\u6b65\u8868',
    description: '\u901a\u8fc7\u5bbf\u4e3b\u547d\u4ee4\u8bfb\u53d6\u8d44\u6e90\u8868\u5217\u8868',
  },
  syncFields: {
    action: 'syncFields',
    label: '\u540c\u6b65\u5b57\u6bb5',
    description: '\u901a\u8fc7\u5bbf\u4e3b\u547d\u4ee4\u8bfb\u53d6\u8868\u5b57\u6bb5\u5217\u8868',
  },
  syncRows: {
    action: 'syncRows',
    label: '\u540c\u6b65\u660e\u7ec6',
    description:
      '\u901a\u8fc7\u5bbf\u4e3b\u547d\u4ee4\u8bfb\u53d6\u5e76\u751f\u6210\u5b57\u5178\u660e\u7ec6',
  },
};

function textField(key: string, label: string, placeholder: string): AdminPageQueryField {
  return { key, label, type: 'text', placeholder };
}

function selectField(
  key: string,
  label: string,
  options: AdminPageQueryField['options'],
): AdminPageQueryField {
  return { key, label, type: 'select', options };
}

const DEFAULT_QUERY_FIELDS: AdminPageQueryField[] = [textField('keyword', '关键词', '按名称搜索')];

const CATALOG_TYPE_OPTIONS = [
  { label: '全部', value: '' },
  { label: '列表', value: 'L' },
  { label: '树型', value: 'T' },
];

const DEFAULT_TABLE_COLUMNS: AdminPageListColumn[] = [{ key: 'id', label: 'ID' }];

const UNIT_QUERY_FIELDS: AdminPageQueryField[] = [
  textField('unitName', '名称', '按机构名称搜索'),
  textField('unitCode', '编码', '按机构编码搜索'),
];

const UNIT_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'unitCode', label: '编码', width: 160 },
  { key: 'unitName', label: '名称', width: 180 },
  { key: 'unitShortName', label: '简称', width: 120 },
  { key: 'unitType', label: '类别', width: 100 },
  { key: 'unitStatus', label: '启用', width: 80 },
  { key: 'unitDesc', label: '描述' },
];

const USER_QUERY_FIELDS: AdminPageQueryField[] = [
  textField('userName', '姓名', '按姓名搜索'),
  textField('loginName', '登录名', '按登录名搜索'),
  textField('phoneNumber', '手机', '按手机搜索'),
];

const USER_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'userName', label: '姓名', width: 140 },
  { key: 'loginName', label: '登录名', width: 140 },
  { key: 'phoneNumber', label: '手机', width: 140 },
  { key: 'emailId', label: '邮箱' },
];

const LOG_QUERY_FIELDS: AdminPageQueryField[] = [
  textField('userName', '操作用户', '按操作用户搜索'),
  textField('optMethod', '操作方法', '按操作方法搜索'),
  textField('moduleId', '操作模块', '按操作模块搜索'),
];

const LOG_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'optTime', label: '创建时间', width: 180 },
  { key: 'logLevel', label: '日志级别', width: 100 },
  { key: 'userName', label: '操作用户', width: 140 },
  { key: 'optMethod', label: '操作方法', width: 220 },
  { key: 'moduleId', label: '操作模块', width: 140 },
  { key: 'operationInfo', label: '日志内容' },
];

const CALENDAR_QUERY_FIELDS: AdminPageQueryField[] = [
  textField('year', '年份', '例如 2026'),
  textField('month', '月份', '例如 06'),
];

const CALENDAR_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'workDay', label: '日期', width: 140 },
  { key: 'dayType', label: '类型', width: 100 },
  { key: 'workDayDesc', label: '描述' },
  { key: 'topUnit', label: '租户', width: 140 },
];

const DEPT_USER_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'userName', label: '姓名', width: 120 },
  { key: 'loginName', label: '登录名', width: 140 },
  { key: 'unitName', label: '部门机构', width: 180 },
  { key: 'userStationText', label: '岗位', width: 120 },
  { key: 'userRankText', label: '职务', width: 120 },
  { key: 'userPostText', label: '职级', width: 120 },
  { key: 'relTypeText', label: '关系', width: 120 },
];

const AUTHORIZATION_QUERY_FIELDS: AdminPageQueryField[] = [
  textField('roleName', '名称', '按角色名称搜索'),
  textField('roleCode', '编码', '按角色编码搜索'),
];

const AUTHORIZATION_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'roleCode', label: '编码', width: 160 },
  { key: 'roleName', label: '名称', width: 180 },
  { key: 'roleType', label: '类型', width: 100 },
  { key: 'roleDesc', label: '描述' },
];

const APK_QUERY_FIELDS: AdminPageQueryField[] = [
  textField('appName', '应用名称', '按应用名称搜索'),
  textField('apkVersion', '版本号', '按版本号搜索'),
  textField('apkType', '设备类型', '按设备类型搜索'),
];

const APK_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'appName', label: '应用名称' },
  { key: 'apkVersion', label: '版本号', width: 120 },
  { key: 'apkType', label: '设备类型', width: 120 },
  { key: 'apkFileSize', label: '安装包大小', width: 130 },
  { key: 'createTime', label: '创建时间', width: 180 },
];

const TENANT_QUERY_FIELDS: AdminPageQueryField[] = [
  textField('tenantName', '名称', '按租户名称搜索'),
  textField('topUnit', '编码', '按租户编码搜索'),
];

const TENANT_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'topUnit', label: '编码', width: 160 },
  { key: 'tenantName', label: '名称', width: 180 },
  { key: 'tenantStatus', label: '状态', width: 90 },
  { key: 'ownUser', label: '归属人', width: 140 },
  { key: 'appNumberLimit', label: '应用数量', width: 100 },
  { key: 'remarks', label: '描述' },
];

const DATABASE_QUERY_FIELDS: AdminPageQueryField[] = [
  textField('serviceName', '名称', '按数据源名称搜索'),
  textField('serviceUrl', 'URL', '按 URL 搜索'),
  textField('serviceType', '类型', '按类型搜索'),
];

const DATABASE_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'serviceName', label: '名称', width: 180 },
  { key: 'serviceUrl', label: 'URL' },
  { key: 'username', label: '用户', width: 120 },
  { key: 'serviceType', label: '类型', width: 120 },
  { key: 'creator', label: '创建人', width: 100 },
  { key: 'createTime', label: '创建时间', width: 180 },
];

const DICTIONARY_QUERY_FIELDS: AdminPageQueryField[] = [
  {
    key: 'catalogCode',
    label: '编码',
    type: 'text',
    placeholder: '按字典编码搜索',
  },
  {
    key: 'catalogName',
    label: '名称',
    type: 'text',
    placeholder: '按字典名称搜索',
  },
  {
    key: 'catalogType',
    label: '类别',
    type: 'select',
    options: CATALOG_TYPE_OPTIONS,
  },
];

const DICTIONARY_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'catalogCode', label: '编码', width: 180 },
  { key: 'catalogName', label: '名称', width: 180 },
  { key: 'catalogType', label: '类别', width: 100 },
  { key: 'catalogDesc', label: '描述' },
  { key: 'lastUpdateTime', label: '更新时间', width: 180 },
];

const RULE_QUERY_FIELDS: AdminPageQueryField[] = [
  textField('ruleName', '名称', '按规则名称搜索'),
  textField('ruleType', '类别', '按规则类别搜索'),
];

const RULE_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'ruleId', label: 'ID', width: 160 },
  { key: 'ruleName', label: '名称', width: 180 },
  { key: 'ruleType', label: '类别', width: 120 },
  { key: 'ruleFormula', label: '表达式' },
  { key: 'ruleDesc', label: '描述' },
];

const FORMULA_QUERY_FIELDS: AdminPageQueryField[] = [
  textField('formulaName', '名称', '按表达式名称搜索'),
];

const FORMULA_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'formulaName', label: '名称', width: 180 },
  { key: 'roleFormula', label: '表达式' },
  { key: 'formulaDesc', label: '描述' },
  { key: 'lastUpdateTime', label: '更新时间', width: 180 },
];

const ADMIN_BOUNDARY_NOTES = [
  '后台治理页面不读取、不写入当前应用页面 schema。',
  '数据请求只能通过 admin.invoke 宿主命令桥接。',
];

const APPLICATION_BOUNDARY_NOTES = [
  '应用治理页面可携带当前应用上下文，但不复用设计器文件保存链路。',
  '应用鉴权与后台鉴权在页面模块上显式区分。',
];

interface AdminPageModuleConfig {
  businessDomain: AdminPageModule['businessDomain'];
  hostNamespace: string;
  capabilityActions: AdminHostAction[];
  boundaryNotes: string[];
  primaryKey?: string | undefined;
  queryFields?: AdminPageQueryField[] | undefined;
  columns?: AdminPageListColumn[] | undefined;
}

function pickCapabilities(actions: AdminHostAction[]): AdminPageCapability[] {
  return actions.map((action) => CAPABILITIES[action]);
}

function buildLayout(config: AdminPageModuleConfig): AdminPageTableLayout {
  const actionSet = new Set(config.capabilityActions);
  return {
    primaryKey: config.primaryKey ?? 'id',
    queryFields: config.queryFields ?? DEFAULT_QUERY_FIELDS,
    columns: config.columns ?? DEFAULT_TABLE_COLUMNS,
    toolbarActions: [
      ...(actionSet.has('create')
        ? [{ action: 'create' as const, label: '新增', variant: 'primary' as const }]
        : []),
      ...(actionSet.has('export') ? [{ action: 'export' as const, label: '导出' }] : []),
      ...(actionSet.has('refresh') ? [{ action: 'refresh' as const, label: '刷新' }] : []),
    ],
    rowActions: [
      ...(actionSet.has('update') ? [{ action: 'update' as const, label: '编辑' }] : []),
      ...(actionSet.has('delete')
        ? [{ action: 'delete' as const, label: '删除', variant: 'danger' as const }]
        : []),
    ],
  };
}

const ADMIN_PAGE_CONFIGS: Record<AdminViewId, AdminPageModuleConfig> = {
  'admin.system.unit': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.unit',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'unitCode',
    queryFields: UNIT_QUERY_FIELDS,
    columns: UNIT_TABLE_COLUMNS,
  },
  'admin.system.user': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.user',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'userCode',
    queryFields: USER_QUERY_FIELDS,
    columns: USER_TABLE_COLUMNS,
  },
  'admin.system.log': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.log',
    capabilityActions: ['list', 'refresh', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'logId',
    queryFields: LOG_QUERY_FIELDS,
    columns: LOG_TABLE_COLUMNS,
  },
  'admin.system.calendar': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.calendar',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'workDay',
    queryFields: CALENDAR_QUERY_FIELDS,
    columns: CALENDAR_TABLE_COLUMNS,
  },
  'admin.system.deptUnit': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.deptUnit',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'unitCode',
    queryFields: UNIT_QUERY_FIELDS,
    columns: UNIT_TABLE_COLUMNS,
  },
  'admin.system.deptUser': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.deptUser',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'userUnitId',
    queryFields: USER_QUERY_FIELDS,
    columns: DEPT_USER_TABLE_COLUMNS,
  },
  'admin.application.authorization': {
    businessDomain: 'application',
    hostNamespace: 'admin.application.authorization',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete'],
    boundaryNotes: APPLICATION_BOUNDARY_NOTES,
    primaryKey: 'roleCode',
    queryFields: AUTHORIZATION_QUERY_FIELDS,
    columns: AUTHORIZATION_TABLE_COLUMNS,
  },
  'admin.application.apk': {
    businessDomain: 'application',
    hostNamespace: 'admin.application.apk',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
    boundaryNotes: APPLICATION_BOUNDARY_NOTES,
    primaryKey: 'id',
    queryFields: APK_QUERY_FIELDS,
    columns: APK_TABLE_COLUMNS,
  },
  'admin.tenant.current': {
    businessDomain: 'tenant',
    hostNamespace: 'admin.tenant.current',
    capabilityActions: ['list', 'refresh', 'update'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'topUnit',
    queryFields: TENANT_QUERY_FIELDS,
    columns: TENANT_TABLE_COLUMNS,
  },
  'admin.tenant': {
    businessDomain: 'tenant',
    hostNamespace: 'admin.tenant',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'topUnit',
    queryFields: TENANT_QUERY_FIELDS,
    columns: TENANT_TABLE_COLUMNS,
  },
  'admin.resource.database': {
    businessDomain: 'resource',
    hostNamespace: 'admin.resource.database',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'serviceId',
    queryFields: DATABASE_QUERY_FIELDS,
    columns: DATABASE_TABLE_COLUMNS,
  },
  'admin.resource.dictionary': {
    businessDomain: 'resource',
    hostNamespace: 'admin.resource.dictionary',
    capabilityActions: [
      'list',
      'refresh',
      'detail',
      'create',
      'update',
      'delete',
      'import',
      'export',
      'syncResources',
      'syncTables',
      'syncFields',
      'syncRows',
    ],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'catalogCode',
    queryFields: DICTIONARY_QUERY_FIELDS,
    columns: DICTIONARY_TABLE_COLUMNS,
  },
  'admin.resource.validationRule': {
    businessDomain: 'resource',
    hostNamespace: 'admin.resource.validationRule',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'ruleId',
    queryFields: RULE_QUERY_FIELDS,
    columns: RULE_TABLE_COLUMNS,
  },
  'admin.resource.permissionExpression': {
    businessDomain: 'resource',
    hostNamespace: 'admin.resource.permissionExpression',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'formulaCode',
    queryFields: FORMULA_QUERY_FIELDS,
    columns: FORMULA_TABLE_COLUMNS,
  },
};

export function getAdminPageModule(viewId: unknown): AdminPageModule | undefined {
  if (typeof viewId !== 'string') {
    return undefined;
  }
  const navItem = findAdminNavigationItem(viewId as AdminViewId);
  const config = ADMIN_PAGE_CONFIGS[viewId as AdminViewId];
  if (!navItem || !config) {
    return undefined;
  }
  return {
    viewId: navItem.id,
    label: navItem.label,
    description: navItem.description,
    authorizationScope: navItem.authorizationScope,
    businessDomain: config.businessDomain,
    hostNamespace: config.hostNamespace,
    capabilities: pickCapabilities(config.capabilityActions),
    layout: buildLayout(config),
    boundaryNotes: config.boundaryNotes,
  };
}

export function listAdminPageModules(): AdminPageModule[] {
  return ADMIN_NAVIGATION_GROUPS.flatMap((group) =>
    group.items.map((item) => getAdminPageModule(item.id)).filter(Boolean),
  ) as AdminPageModule[];
}
