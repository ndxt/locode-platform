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
  export: {
    action: 'export',
    label: '导出',
    description: '通过宿主命令触发后台导出能力',
  },
};

const DEFAULT_QUERY_FIELDS: AdminPageQueryField[] = [
  {
    key: 'keyword',
    label: '关键词',
    type: 'text',
    placeholder: '按名称搜索',
  },
  {
    key: 'status',
    label: '状态',
    type: 'select',
    options: [
      { label: '全部', value: '' },
      { label: '平台治理', value: '平台治理' },
      { label: '应用上下文', value: '应用上下文' },
      { label: '租户维护', value: '租户维护' },
      { label: '资源治理', value: '资源治理' },
      { label: '待接真实接口', value: '待接真实接口' },
    ],
  },
];

const LOG_QUERY_FIELDS: AdminPageQueryField[] = [
  {
    key: 'keyword',
    label: '关键词',
    type: 'text',
    placeholder: '按操作人 / 日志内容搜索',
  },
  {
    key: 'status',
    label: '类型',
    type: 'select',
    options: [
      { label: '全部', value: '' },
      { label: '平台治理', value: '平台治理' },
      { label: '待接真实接口', value: '待接真实接口' },
    ],
  },
];

const DEFAULT_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'name', label: '名称' },
  { key: 'scope', label: '鉴权范围', width: 120 },
  { key: 'status', label: '状态', width: 140 },
  { key: 'owner', label: '来源', width: 140 },
];

const LOG_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'name', label: '日志摘要' },
  { key: 'scope', label: '鉴权范围', width: 120 },
  { key: 'status', label: '类型', width: 140 },
  { key: 'owner', label: '来源', width: 140 },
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
    options: [
      { label: '全部', value: '' },
      { label: '列表', value: 'L' },
      { label: '树型', value: 'T' },
    ],
  },
];

const DICTIONARY_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'catalogCode', label: '编码', width: 180 },
  { key: 'catalogName', label: '名称', width: 180 },
  { key: 'catalogType', label: '类别', width: 100 },
  { key: 'catalogDesc', label: '描述' },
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
  },
  'admin.system.user': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.user',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
  },
  'admin.system.log': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.log',
    capabilityActions: ['list', 'refresh', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    queryFields: LOG_QUERY_FIELDS,
    columns: LOG_TABLE_COLUMNS,
  },
  'admin.system.calendar': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.calendar',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
  },
  'admin.system.deptUnit': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.deptUnit',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
  },
  'admin.system.deptUser': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.deptUser',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
  },
  'admin.application.authorization': {
    businessDomain: 'application',
    hostNamespace: 'admin.application.authorization',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete'],
    boundaryNotes: APPLICATION_BOUNDARY_NOTES,
  },
  'admin.application.apk': {
    businessDomain: 'application',
    hostNamespace: 'admin.application.apk',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
    boundaryNotes: APPLICATION_BOUNDARY_NOTES,
  },
  'admin.tenant.current': {
    businessDomain: 'tenant',
    hostNamespace: 'admin.tenant.current',
    capabilityActions: ['list', 'refresh', 'update'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
  },
  'admin.tenant': {
    businessDomain: 'tenant',
    hostNamespace: 'admin.tenant',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
  },
  'admin.resource.database': {
    businessDomain: 'resource',
    hostNamespace: 'admin.resource.database',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
  },
  'admin.resource.dictionary': {
    businessDomain: 'resource',
    hostNamespace: 'admin.resource.dictionary',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete', 'export'],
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
  },
  'admin.resource.permissionExpression': {
    businessDomain: 'resource',
    hostNamespace: 'admin.resource.permissionExpression',
    capabilityActions: ['list', 'refresh', 'create', 'update', 'delete'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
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
