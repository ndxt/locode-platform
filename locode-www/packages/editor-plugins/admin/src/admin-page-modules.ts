import type {
  AdminHostAction,
  AdminPageCapability,
  AdminPageListColumn,
  AdminPageModuleConfig,
  AdminPageModule,
  AdminPageQueryField,
  AdminPageTableLayout,
  AdminViewId,
} from './types';
import { ADMIN_NAVIGATION_GROUPS, findAdminNavigationItem } from './admin-navigation';

const CAPABILITIES: Record<AdminHostAction, AdminPageCapability> = {
  resourceState: {
    action: 'resourceState',
    label: '读取资源编辑基线',
    description: '在编辑开始时冻结项目代数，写入使用原基线',
  },
  list: {
    action: 'list',
    label: '查询',
    description: '通过 IDE 宿主命令读取列表或详情数据',
  },
  listAll: {
    action: 'listAll',
    label: '全部查询',
    description: '通过 IDE 宿主命令读取当前租户下的全部列表数据',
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
  deletePreview: {
    action: 'deletePreview',
    label: '删除预检',
    description: '通过宿主命令读取删除前的影响摘要',
  },
  exactQueryUser: {
    action: 'exactQueryUser',
    label: '精确查询用户',
    description: '通过宿主命令精确查询可邀请用户列表',
  },
  changeUserPassword: {
    action: 'changeUserPassword',
    label: '重置密码',
    description: '通过宿主命令重置指定用户密码',
  },
  acceptUserApply: {
    action: 'acceptUserApply',
    label: '同意申请',
    description: '通过宿主命令同意用户加入申请',
  },
  rejectUserApply: {
    action: 'rejectUserApply',
    label: '拒绝申请',
    description: '通过宿主命令拒绝用户加入申请',
  },
  testConnection: {
    action: 'testConnection',
    label: '连接测试',
    description: '通过宿主命令测试资源库连接',
  },
  getSoapNamespace: {
    action: 'getSoapNamespace',
    label: 'SOAP命名空间',
    description: '通过宿主命令读取 SOAP 服务命名空间',
  },
  previewTableSql: {
    action: 'previewTableSql',
    label: '预览发布 SQL',
    description: '通过宿主命令读取发布表前的 SQL 预览',
  },
  queryMetaTables: {
    action: 'queryMetaTables',
    label: '读取库表',
    description: '通过宿主命令读取反向工程可选的数据库表',
  },
  reverseSyncDatabase: {
    action: 'reverseSyncDatabase',
    label: '反向工程',
    description: '通过宿主命令执行数据库反向工程同步',
  },
  updateTableColumnsFromSql: {
    action: 'updateTableColumnsFromSql',
    label: 'SQL导入字段',
    description: '通过宿主命令根据 SQL 解析并回填表字段草稿',
  },
  batchUpdateTableAttrs: {
    action: 'batchUpdateTableAttrs',
    label: '批量改表属性',
    description: '通过宿主命令批量修改表属性',
  },
  batchCreateTableColumn: {
    action: 'batchCreateTableColumn',
    label: '批量加字段',
    description: '通过宿主命令批量为表新增字段',
  },
  setTableField: {
    action: 'setTableField',
    label: '改字段',
    description: '通过宿主命令修改单个表字段属性',
  },
  batchUpdateTableField: {
    action: 'batchUpdateTableField',
    label: '批量改字段',
    description: '通过宿主命令批量修改字段属性',
  },
  batchRemoveTableField: {
    action: 'batchRemoveTableField',
    label: '批量删字段',
    description: '通过宿主命令批量删除字段',
  },
  getMetaTable: {
    action: 'getMetaTable',
    label: '读取物理表',
    description: '通过宿主命令读取物理表元数据详情',
  },
  setMetaTable: {
    action: 'setMetaTable',
    label: '更新物理表',
    description: '通过宿主命令更新物理表元数据',
  },
  listTableFields: {
    action: 'listTableFields',
    label: '读取字段',
    description: '通过宿主命令读取表字段列表',
  },
  listTableRelations: {
    action: 'listTableRelations',
    label: '读取关系',
    description: '通过宿主命令读取表关联关系列表',
  },
  createTableRelation: {
    action: 'createTableRelation',
    label: '新增关系',
    description: '通过宿主命令新增表关联关系',
  },
  updateTableRelation: {
    action: 'updateTableRelation',
    label: '修改关系',
    description: '通过宿主命令修改表关联关系',
  },
  deleteTableRelation: {
    action: 'deleteTableRelation',
    label: '删除关系',
    description: '通过宿主命令删除表关联关系',
  },
  publishTable: {
    action: 'publishTable',
    label: '发布表',
    description: '通过宿主命令发布资源库表',
  },
  revertTables: {
    action: 'revertTables',
    label: '撤销变更',
    description: '从正式元数据和完整基线恢复草稿，不执行 DDL',
  },
  publishDatabase: {
    action: 'publishDatabase',
    label: '批量发布',
    description: '通过宿主命令批量发布资源库表',
  },
  import: {
    action: 'import',
    label: '导入',
    description: '通过宿主命令提交导入请求',
  },
  export: {
    action: 'export',
    label: '导出',
    description: '通过宿主命令触发后台导出能力',
  },
  preview: {
    action: 'preview',
    label: '运行',
    description: '通过宿主命令解析应用运行入口',
  },
  openIde: {
    action: 'openIde',
    label: '进入 IDE',
    description: '通过宿主命令解析应用设计器入口',
  },
  openDocuments: {
    action: 'openDocuments',
    label: '帮助文档',
    description: '通过宿主命令解析应用帮助文档入口',
  },
  changeManager: {
    action: 'changeManager',
    label: '更换项目经理',
    description: '通过宿主命令更换应用项目经理',
  },
  createLocalDatabase: {
    action: 'createLocalDatabase',
    label: '创建应用本地数据库',
    description: '通过宿主命令创建并关联应用本地数据库',
  },
  listServices: {
    action: 'listServices',
    label: '资源配置',
    description: '通过宿主命令读取应用关联资源',
  },
  listDictionaries: {
    action: 'listDictionaries',
    label: '字典配置',
    description: '通过宿主命令读取应用关联字典',
  },
  listRoleUsers: {
    action: 'listRoleUsers',
    label: '角色用户',
    description: '通过宿主命令读取角色用户列表',
  },
  addRoleUser: {
    action: 'addRoleUser',
    label: '新增角色用户',
    description: '通过宿主命令为角色新增用户',
  },
  removeRoleUser: {
    action: 'removeRoleUser',
    label: '删除角色用户',
    description: '通过宿主命令删除角色用户',
  },
  listRolePowers: {
    action: 'listRolePowers',
    label: '角色权限',
    description: '通过宿主命令读取角色权限列表',
  },
  addRolePower: {
    action: 'addRolePower',
    label: '新增角色权限',
    description: '通过宿主命令为角色新增权限',
  },
  removeRolePower: {
    action: 'removeRolePower',
    label: '删除角色权限',
    description: '通过宿主命令删除角色权限',
  },
  syncRoleApiPowers: {
    action: 'syncRoleApiPowers',
    label: '同步角色接口权限',
    description: '通过一次原子请求整体保存角色的接口授权与数据范围',
  },
  listPermissionTree: {
    action: 'listPermissionTree',
    label: '权限树',
    description: '通过宿主命令读取业务权限树',
  },
  listUserOptions: {
    action: 'listUserOptions',
    label: '用户选项',
    description: '通过 /sys/user 读取可选用户列表',
  },
  listUnitOptions: {
    action: 'listUnitOptions',
    label: '机构选项',
    description: '通过 /list/unit 读取可选机构列表',
  },
  listResourceOptions: {
    action: 'listResourceOptions',
    label: '可引入资源',
    description: '通过宿主命令读取可引入资源',
  },
  listDictionaryOptions: {
    action: 'listDictionaryOptions',
    label: '可引入字典',
    description: '通过宿主命令读取可引入字典',
  },
  uploadLogo: {
    action: 'uploadLogo',
    label: '上传 Logo',
    description: '通过宿主命令上传应用 Logo 文件',
  },
  getProfile: {
    action: 'getProfile',
    label: '获取资料',
    description: '通过宿主命令读取个人资料',
  },
  uploadAvatar: {
    action: 'uploadAvatar',
    label: '上传头像',
    description: '通过宿主命令上传个人头像',
  },
  loadVerifyCaptcha: {
    action: 'loadVerifyCaptcha',
    label: '加载校验码',
    description: '通过宿主命令读取发送验证码前的校验码图片',
  },
  sendVerifyCode: {
    action: 'sendVerifyCode',
    label: '发送验证码',
    description: '通过宿主命令发送验证码',
  },
  updateSelf: {
    action: 'updateSelf',
    label: '保存资料',
    description: '通过宿主命令保存个人资料',
  },
  changePhone: {
    action: 'changePhone',
    label: '修改手机号',
    description: '通过宿主命令修改手机号',
  },
  changeEmail: {
    action: 'changeEmail',
    label: '修改邮箱',
    description: '通过宿主命令修改邮箱',
  },
  changeLoginName: {
    action: 'changeLoginName',
    label: '修改登录名',
    description: '通过宿主命令修改登录名',
  },
  changePassword: {
    action: 'changePassword',
    label: '修改密码',
    description: '通过宿主命令修改密码',
  },
  blankOutAccount: {
    action: 'blankOutAccount',
    label: '注销账号',
    description: '通过宿主命令注销当前账号',
  },
  loginInfos: {
    action: 'loginInfos',
    label: '登录信息',
    description: '通过宿主命令读取登录信息',
  },
  cancelAutoLogin: {
    action: 'cancelAutoLogin',
    label: '关闭自动登录',
    description: '通过宿主命令关闭自动登录',
  },
  deleteLoginInfo: {
    action: 'deleteLoginInfo',
    label: '删除登录记录',
    description: '通过宿主命令删除登录记录',
  },
  canCreateTenant: {
    action: 'canCreateTenant',
    label: '校验创建租户',
    description: '通过宿主命令校验当前用户是否可以创建租户',
  },
  listTenants: {
    action: 'listTenants',
    label: '租户信息',
    description: '通过宿主命令读取个人租户信息',
  },
  listAvailableTenants: {
    action: 'listAvailableTenants',
    label: '可申请租户',
    description: '通过宿主命令读取可申请加入的租户',
  },
  quitTenant: {
    action: 'quitTenant',
    label: '退出租户',
    description: '通过宿主命令退出租户',
  },
  cancelJoinTenant: {
    action: 'cancelJoinTenant',
    label: '撤销申请',
    description: '通过宿主命令撤销租户申请',
  },
  applyJoinTenant: {
    action: 'applyJoinTenant',
    label: '申请加入',
    description: '通过宿主命令申请加入租户',
  },
  acceptTenant: {
    action: 'acceptTenant',
    label: '同意加入',
    description: '通过宿主命令同意租户申请',
  },
  rejectTenant: {
    action: 'rejectTenant',
    label: '拒绝加入',
    description: '通过宿主命令拒绝租户申请',
  },
  addDispense: {
    action: 'addDispense',
    label: '引入资源',
    description: '通过宿主命令引入应用资源',
  },
  removeDispense: {
    action: 'removeDispense',
    label: '解除关联',
    description: '通过宿主命令解除应用资源关联',
  },
  syncResources: {
    action: 'syncResources',
    label: '同步资源库',
    description: '通过宿主命令读取可同步的资源库',
  },
  syncTables: {
    action: 'syncTables',
    label: '同步表',
    description: '通过宿主命令读取资源表列表',
  },
  syncFields: {
    action: 'syncFields',
    label: '同步字段',
    description: '通过宿主命令读取表字段列表',
  },
  syncRows: {
    action: 'syncRows',
    label: '同步明细',
    description: '通过宿主命令读取并生成字典明细',
  },
  deleteBatch: {
    action: 'deleteBatch',
    label: '批量删除',
    description: '通过宿主命令按日期范围批量删除日志',
  },
  listCalendarMonth: {
    action: 'listCalendarMonth',
    label: '查询月份',
    description: '通过宿主命令读取指定月份的日历数据',
  },
  getCurrentTenant: {
    action: 'getCurrentTenant',
    label: '当前租户',
    description: '通过宿主命令读取当前租户详情',
  },
  listTenantAdmins: {
    action: 'listTenantAdmins',
    label: '租户管理员',
    description: '通过宿主命令读取租户管理员列表',
  },
  setTenantAdmin: {
    action: 'setTenantAdmin',
    label: '设置管理员',
    description: '通过宿主命令设置租户管理员',
  },
  removeTenantAdmin: {
    action: 'removeTenantAdmin',
    label: '移除管理员',
    description: '通过宿主命令移除租户管理员',
  },
  transferTenantOwner: {
    action: 'transferTenantOwner',
    label: '转让归属人',
    description: '通过宿主命令转让租户归属人',
  },
  blankOutTenant: {
    action: 'blankOutTenant',
    label: '注销租户',
    description: '通过宿主命令注销当前租户',
  },
  configTenantQuota: {
    action: 'configTenantQuota',
    label: '资源配额',
    description: '通过宿主命令设置租户资源配额',
  },
  listApplicationOptions: {
    action: 'listApplicationOptions',
    label: '应用选项',
    description: '通过宿主命令读取可选应用列表',
  },
  uploadApk: {
    action: 'uploadApk',
    label: '上传安装包',
    description: '通过宿主命令上传 Apk 安装包',
  },
  downloadApk: {
    action: 'downloadApk',
    label: '下载安装包',
    description: '通过宿主命令获取安装包下载地址',
  },
  listLdapDirectories: {
    action: 'listLdapDirectories',
    label: 'LDAP目录',
    description: '通过宿主命令读取 LDAP 目录列表',
  },
  createLdapDirectory: {
    action: 'createLdapDirectory',
    label: '新增LDAP目录',
    description: '通过宿主命令新增 LDAP 目录',
  },
  updateLdapDirectory: {
    action: 'updateLdapDirectory',
    label: '编辑LDAP目录',
    description: '通过宿主命令更新 LDAP 目录',
  },
  deleteLdapDirectory: {
    action: 'deleteLdapDirectory',
    label: '删除LDAP目录',
    description: '通过宿主命令删除 LDAP 目录',
  },
  syncLdapDirectory: {
    action: 'syncLdapDirectory',
    label: '同步LDAP目录',
    description: '通过宿主命令同步 LDAP 目录',
  },
};

function textField(key: string, label: string, placeholder: string): AdminPageQueryField {
  return { key, label, type: 'text', placeholder };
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
  textField('userCode', '操作用户', '按操作用户搜索'),
  textField('optMethod', '操作方法', '按操作方法搜索'),
  textField('moduleId', '操作模块', '按操作模块搜索'),
];

const LOG_TABLE_COLUMNS: AdminPageListColumn[] = [
  { key: 'optTime', label: '创建时间', width: 180 },
  { key: 'logLevel', label: '日志级别', width: 100 },
  { key: 'userName', label: '操作用户', width: 140 },
  { key: 'optMethod', label: '操作方法', width: 220 },
  { key: 'moduleId', label: '操作模块', width: 140 },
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
  'admin.personalSettings': {
    businessDomain: 'tenant',
    hostNamespace: 'admin.personalSettings',
    capabilityActions: [
      'getProfile',
      'uploadAvatar',
      'loadVerifyCaptcha',
      'sendVerifyCode',
      'updateSelf',
      'changePhone',
      'changeEmail',
      'changeLoginName',
      'changePassword',
      'blankOutAccount',
      'loginInfos',
      'cancelAutoLogin',
      'deleteLoginInfo',
      'canCreateTenant',
      'listTenants',
      'listAvailableTenants',
      'detail',
      'create',
      'update',
      'quitTenant',
      'cancelJoinTenant',
      'applyJoinTenant',
      'acceptTenant',
      'rejectTenant',
      'transferTenantOwner',
      'blankOutTenant',
      'listUserOptions',
    ],
    boundaryNotes: [
      '个人设置页面仅操作当前登录用户资料与会话相关数据。',
      '数据请求只能通过 admin.invoke 宿主命令桥接。',
    ],
    primaryKey: 'userCode',
    queryFields: [],
    columns: [],
  },
  'admin.myApplications': {
    businessDomain: 'application',
    hostNamespace: 'admin.application.myApplications',
    capabilityActions: [
      'list',
      'refresh',
      'detail',
      'create',
      'deletePreview',
      'delete',
      'preview',
      'openIde',
      'openDocuments',
      'changeManager',
      'createLocalDatabase',
      'listServices',
      'listDictionaries',
      'listUserOptions',
      'listResourceOptions',
      'listDictionaryOptions',
      'uploadLogo',
      'addDispense',
      'removeDispense',
    ],
    boundaryNotes: APPLICATION_BOUNDARY_NOTES,
    primaryKey: 'applicationId',
    queryFields: [textField('appName', '应用名称', '按应用名称搜索')],
    columns: [
      { key: 'logoFileId', label: 'Logo', width: 90 },
      { key: 'appName', label: '应用名称', width: 220 },
      { key: 'projectManagerName', label: '项目经理', width: 120 },
      { key: 'creatorName', label: '创建人', width: 110 },
      { key: 'createTime', label: '创建时间', width: 170 },
    ],
  },
  'admin.system.unit': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.unit',
    capabilityActions: [
      'list',
      'refresh',
      'detail',
      'create',
      'update',
      'delete',
      'listLdapDirectories',
      'createLdapDirectory',
      'updateLdapDirectory',
      'deleteLdapDirectory',
      'syncLdapDirectory',
      'export',
      'listUnitOptions',
      'listUserOptions',
    ],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'unitCode',
    queryFields: UNIT_QUERY_FIELDS,
    columns: UNIT_TABLE_COLUMNS,
  },
  'admin.system.user': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.user',
    capabilityActions: [
      'list',
      'refresh',
      'detail',
      'create',
      'update',
      'delete',
      'exactQueryUser',
      'changeUserPassword',
      'acceptUserApply',
      'rejectUserApply',
      'listUnitOptions',
      'export',
    ],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'userCode',
    queryFields: USER_QUERY_FIELDS,
    columns: USER_TABLE_COLUMNS,
  },
  'admin.system.log': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.log',
    capabilityActions: ['list', 'refresh', 'detail', 'export', 'deleteBatch', 'listUserOptions'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'logId',
    queryFields: LOG_QUERY_FIELDS,
    columns: LOG_TABLE_COLUMNS,
  },
  'admin.system.calendar': {
    businessDomain: 'system',
    hostNamespace: 'admin.system.calendar',
    capabilityActions: ['listCalendarMonth', 'refresh', 'create', 'update', 'delete'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'workDay',
    queryFields: CALENDAR_QUERY_FIELDS,
    columns: CALENDAR_TABLE_COLUMNS,
  },
  'admin.dept.unit': {
    businessDomain: 'system',
    hostNamespace: 'admin.dept.unit',
    capabilityActions: ['list', 'refresh', 'detail', 'create', 'update', 'delete', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'unitCode',
    queryFields: UNIT_QUERY_FIELDS,
    columns: UNIT_TABLE_COLUMNS,
  },
  'admin.dept.user': {
    businessDomain: 'system',
    hostNamespace: 'admin.dept.user',
    capabilityActions: ['list', 'refresh', 'detail', 'create', 'update', 'delete', 'export'],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'userCode',
    queryFields: USER_QUERY_FIELDS,
    columns: DEPT_USER_TABLE_COLUMNS,
  },
  'admin.application.authorization': {
    businessDomain: 'application',
    hostNamespace: 'admin.application.authorization',
    capabilityActions: [
      'list',
      'refresh',
      'detail',
      'create',
      'update',
      'delete',
      'listRoleUsers',
      'addRoleUser',
      'removeRoleUser',
      'listRolePowers',
      'addRolePower',
      'removeRolePower',
      'syncRoleApiPowers',
      'listPermissionTree',
      'listApplicationOptions',
      'listUserOptions',
    ],
    boundaryNotes: APPLICATION_BOUNDARY_NOTES,
    primaryKey: 'roleCode',
    queryFields: AUTHORIZATION_QUERY_FIELDS,
    columns: AUTHORIZATION_TABLE_COLUMNS,
  },
  'admin.application.apk': {
    businessDomain: 'application',
    hostNamespace: 'admin.application.apk',
    capabilityActions: [
      'list',
      'create',
      'update',
      'delete',
      'export',
      'listApplicationOptions',
      'uploadApk',
      'downloadApk',
    ],
    boundaryNotes: APPLICATION_BOUNDARY_NOTES,
    primaryKey: 'id',
    queryFields: APK_QUERY_FIELDS,
    columns: APK_TABLE_COLUMNS,
  },
  'admin.tenant.current': {
    businessDomain: 'tenant',
    hostNamespace: 'admin.tenant.current',
    capabilityActions: [
      'getCurrentTenant',
      'refresh',
      'update',
      'listTenantAdmins',
      'setTenantAdmin',
      'removeTenantAdmin',
      'transferTenantOwner',
      'blankOutTenant',
      'configTenantQuota',
      'listUserOptions',
    ],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'topUnit',
    queryFields: TENANT_QUERY_FIELDS,
    columns: TENANT_TABLE_COLUMNS,
  },
  'admin.tenant': {
    businessDomain: 'tenant',
    hostNamespace: 'admin.tenant',
    capabilityActions: [
      'list',
      'detail',
      'create',
      'update',
      'delete',
      'export',
      'listUserOptions',
      'uploadLogo',
      'configTenantQuota',
    ],
    boundaryNotes: ADMIN_BOUNDARY_NOTES,
    primaryKey: 'topUnit',
    queryFields: TENANT_QUERY_FIELDS,
    columns: TENANT_TABLE_COLUMNS,
  },
  'admin.resource.database': {
    businessDomain: 'resource',
    hostNamespace: 'admin.resource.database',
    capabilityActions: [
      'list',
      'refresh',
      'detail',
      'create',
      'update',
      'delete',
      'testConnection',
      'getSoapNamespace',
      'previewTableSql',
      'queryMetaTables',
      'reverseSyncDatabase',
      'updateTableColumnsFromSql',
      'batchUpdateTableAttrs',
      'batchCreateTableColumn',
      'setTableField',
      'batchUpdateTableField',
      'batchRemoveTableField',
      'getMetaTable',
      'setMetaTable',
      'listTableFields',
      'listTableRelations',
      'createTableRelation',
      'updateTableRelation',
      'deleteTableRelation',
      'publishTable',
      'publishDatabase',
      'revertTables',
      'export',
    ],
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
    capabilityActions: ['list', 'listAll', 'refresh', 'detail', 'create', 'update', 'delete'],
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
  if (!config) {
    return undefined;
  }
  const label =
    navItem?.label ??
    (viewId === 'admin.myApplications'
      ? '我的应用'
      : viewId === 'admin.personalSettings'
        ? '个人设置'
        : viewId);
  const description =
    navItem?.description ??
    (viewId === 'admin.myApplications'
      ? '查看和管理当前账号可访问的应用入口'
      : viewId === 'admin.personalSettings'
        ? '维护当前账号的个人信息、登录会话和租户关系'
        : '后台管理页面');
  const authorizationScope =
    navItem?.authorizationScope ?? (viewId === 'admin.myApplications' ? 'application' : 'admin');
  return {
    viewId: viewId as AdminViewId,
    label,
    description,
    authorizationScope,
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
