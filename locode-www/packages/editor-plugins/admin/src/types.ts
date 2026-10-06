import type { LucideIcon } from 'lucide-react';

import type { HTMLAttributes, ReactNode } from 'react';

import type {
  SelectProps,
  TableColumnsType,
  TreeProps,
  TreeSelectProps,
  UploadFile,
  UploadProps,
} from 'antd';
import type { PluginContext } from '@shenbi/editor-plugin-api';

export type AdminCopyTextOptions = {
  value: string;
};

export type AdminLocalCacheEntry<T> = {
  expiresAt: number;
  value?: T | undefined;
  promise?: Promise<T> | undefined;
};

export type AdminAuthorizationScope = 'admin' | 'application';

export type AdminViewPermissionLevel = 'orgAdmin' | 'admin' | 'system+admin';

export type AdminViewId =
  | 'admin.myApplications'
  | 'admin.personalSettings'
  | 'admin.system.unit'
  | 'admin.system.user'
  | 'admin.system.log'
  | 'admin.system.calendar'
  | 'admin.dept.unit'
  | 'admin.dept.user'
  | 'admin.application.authorization'
  | 'admin.application.apk'
  | 'admin.tenant.current'
  | 'admin.tenant'
  | 'admin.resource.database'
  | 'admin.resource.dictionary'
  | 'admin.resource.validationRule'
  | 'admin.resource.permissionExpression';

export interface AdminNavigationItem {
  id: AdminViewId;
  label: string;
  description: string;
  authorizationScope: AdminAuthorizationScope;
  icon: LucideIcon;
}

export interface AdminNavigationGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  items: AdminNavigationItem[];
}

export interface AdminTreeNode extends Record<string, unknown> {
  key: string;
  children?: AdminTreeNode[] | undefined;
}

export type AdminHostAction =
  | 'resourceState'
  | 'list'
  | 'listAll'
  | 'refresh'
  | 'detail'
  | 'create'
  | 'update'
  | 'delete'
  | 'deletePreview'
  | 'exactQueryUser'
  | 'changeUserPassword'
  | 'acceptUserApply'
  | 'rejectUserApply'
  | 'testConnection'
  | 'getSoapNamespace'
  | 'previewTableSql'
  | 'queryMetaTables'
  | 'reverseSyncDatabase'
  | 'updateTableColumnsFromSql'
  | 'batchUpdateTableAttrs'
  | 'batchCreateTableColumn'
  | 'setTableField'
  | 'batchUpdateTableField'
  | 'batchRemoveTableField'
  | 'getMetaTable'
  | 'setMetaTable'
  | 'listTableFields'
  | 'listTableRelations'
  | 'createTableRelation'
  | 'updateTableRelation'
  | 'deleteTableRelation'
  | 'publishTable'
  | 'publishDatabase'
  | 'revertTables'
  | 'listLdapDirectories'
  | 'createLdapDirectory'
  | 'updateLdapDirectory'
  | 'deleteLdapDirectory'
  | 'syncLdapDirectory'
  | 'import'
  | 'export'
  | 'preview'
  | 'openIde'
  | 'openDocuments'
  | 'changeManager'
  | 'createLocalDatabase'
  | 'listServices'
  | 'listDictionaries'
  | 'listRoleUsers'
  | 'addRoleUser'
  | 'removeRoleUser'
  | 'listRolePowers'
  | 'addRolePower'
  | 'removeRolePower'
  | 'syncRoleApiPowers'
  | 'listPermissionTree'
  | 'listUserOptions'
  | 'listUnitOptions'
  | 'listResourceOptions'
  | 'listDictionaryOptions'
  | 'uploadLogo'
  | 'getProfile'
  | 'uploadAvatar'
  | 'loadVerifyCaptcha'
  | 'sendVerifyCode'
  | 'updateSelf'
  | 'changePhone'
  | 'changeEmail'
  | 'changeLoginName'
  | 'changePassword'
  | 'blankOutAccount'
  | 'loginInfos'
  | 'cancelAutoLogin'
  | 'deleteLoginInfo'
  | 'canCreateTenant'
  | 'listTenants'
  | 'listAvailableTenants'
  | 'quitTenant'
  | 'cancelJoinTenant'
  | 'applyJoinTenant'
  | 'acceptTenant'
  | 'rejectTenant'
  | 'addDispense'
  | 'removeDispense'
  | 'syncResources'
  | 'syncTables'
  | 'syncFields'
  | 'syncRows'
  | 'deleteBatch'
  | 'listCalendarMonth'
  | 'getCurrentTenant'
  | 'listTenantAdmins'
  | 'setTenantAdmin'
  | 'removeTenantAdmin'
  | 'transferTenantOwner'
  | 'blankOutTenant'
  | 'configTenantQuota'
  | 'listApplicationOptions'
  | 'uploadApk'
  | 'downloadApk';

export type AdminBusinessDomain = 'system' | 'application' | 'tenant' | 'resource';

export type AdminPageQueryFieldType = 'text' | 'select';

export type AdminPageQueryValues = Record<string, string>;

export interface AdminPageQueryOption {
  label: string;
  value: string;
}

export interface AdminPageQueryField {
  key: string;
  label: string;
  type: AdminPageQueryFieldType;
  placeholder?: string | undefined;
  options?: AdminPageQueryOption[] | undefined;
}

export interface AdminPageCapability {
  action: AdminHostAction;
  label: string;
  description: string;
}

export type AdminPageActionVariant = 'primary' | 'secondary' | 'danger';

export interface AdminPageActionContribution {
  action: AdminHostAction;
  label: string;
  variant?: AdminPageActionVariant | undefined;
}

export interface AdminPageListColumn {
  key: string;
  label: string;
  width?: number | undefined;
}

export interface AdminPageTableLayout {
  primaryKey: string;
  queryFields: AdminPageQueryField[];
  columns: AdminPageListColumn[];
  toolbarActions: AdminPageActionContribution[];
  rowActions: AdminPageActionContribution[];
}

export interface AdminPageModule {
  viewId: AdminViewId;
  businessDomain: AdminBusinessDomain;
  label: string;
  description: string;
  authorizationScope: AdminAuthorizationScope;
  hostNamespace: string;
  capabilities: AdminPageCapability[];
  layout: AdminPageTableLayout;
  boundaryNotes: string[];
}

export interface AdminPageModuleConfig {
  businessDomain: AdminPageModule['businessDomain'];
  hostNamespace: string;
  capabilityActions: AdminHostAction[];
  boundaryNotes: string[];
  primaryKey?: string | undefined;
  queryFields?: AdminPageQueryField[] | undefined;
  columns?: AdminPageListColumn[] | undefined;
}

export interface AdminPaginatedBlockProps {
  paginationState: AdminListPaginationState;
  total: number;
  onPageChange: (pagination: AdminListPaginationState) => void;
  children: (pagination: import('antd').TablePaginationConfig) => ReactNode;
}

export interface AdminTreeBlockProps<Row extends object> {
  columns: TableColumnsType<Row>;
  treeData: Row[];
  rowKey: string;
  loading?: boolean | undefined;
  selectedKeys?: import('react').Key[] | undefined;
  draggable?: boolean | undefined;
  defaultExpandAll?: boolean | undefined;
  className?: string | undefined;
  onDrop?: TreeProps<Row>['onDrop'] | undefined;
  onSelect?: TreeProps<Row>['onSelect'] | undefined;
  titleRender: NonNullable<TreeProps<Row>['titleRender']>;
}

export type AdminTableTreeDropPosition = 'before' | 'inside' | 'after';

export interface AdminTableTreeRow<T> {
  record: T;
  depth: number;
  displayOrder: number;
}

export interface AdminTableTreeBlockProps<T> {
  className?: string | undefined;
  columns: AdminTableTreeColumn<T>[];
  dataSource: T[];
  disabled?: boolean | undefined;
  emptyText?: string | undefined;
  getKey: (record: T) => string;
  getParentKey: (record: T) => string;
  getSortValue: (record: T) => number;
  isTree?: boolean | undefined;
  loading?: boolean | undefined;
  onInvalidDrop?: ((reason: 'cycle') => void) | undefined;
  onReorder?: ((records: T[]) => void | Promise<void>) | undefined;
  scroll?: { y?: number | string | undefined } | undefined;
  setParentKey: (record: T, parentKey: string) => T;
  setSortValue: (record: T, sortValue: number) => T;
}

export interface AdminTableTreeColumn<T> {
  align?: 'left' | 'right' | 'center' | undefined;
  className?: string | undefined;
  dataIndex?: string | number | readonly (string | number)[] | undefined;
  ellipsis?: boolean | undefined;
  key?: import('react').Key | undefined;
  render?: ((value: unknown, row: AdminTableTreeRow<T>, index: number) => ReactNode) | undefined;
  title?: ReactNode | (() => ReactNode);
  width?: number | string | undefined;
}

export interface AdminTableTreeIndentProps {
  children: ReactNode;
  depth: number;
}

export interface AdminTableTreeDragHandleProps {
  depth?: number | undefined;
}

export interface AdminHostInvokeRequest {
  viewId: AdminViewId;
  action: AdminHostAction;
  authorizationScope: AdminAuthorizationScope;
  params?: Record<string, unknown> | undefined;
}

export interface AdminHostInvokeResult {
  ok: boolean;
  reason?: string | undefined;
  data?: unknown;
}

export interface AdminPageListData {
  viewId: AdminViewId;
  title: string;
  description: string;
  authorizationScope: AdminAuthorizationScope;
  hostNamespace: string;
  columns: AdminPageListColumn[];
  rows: Record<string, unknown>[];
  total: number;
  mock: boolean;
  appliedQuery?: AdminPageQueryValues | undefined;
}

export interface AdminListPaginationState {
  current: number;
  pageSize: number;
}

// ---------- Admin Plugin ----------

export interface CreateAdminPluginOptions {
  hostAdapters?: AdminHostAdapter[] | undefined;
  runtimeContext?: AdminHostRuntimeContext | undefined;
}

// ---------- Admin Host Adapter ----------

export interface AdminHostRuntimeContext {
  projectId?: string | undefined;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  userCode?: string | undefined;
  tenantRole?: string | undefined;
  isSystemAdmin?: boolean | undefined;
  authorizationScope?: AdminAuthorizationScope | undefined;
  businessDomain?: AdminBusinessDomain | undefined;
  viewId?: AdminViewId | undefined;
  hostNamespace?: string | undefined;
  source?: string | undefined;
}

export interface AdminHostAdapterContext {
  request: AdminHostInvokeRequest;
  pageModule: AdminPageModule;
  runtimeContext: AdminHostRuntimeContext;
}

export interface AdminHostAdapter {
  id: string;
  order?: number | undefined;
  supports: (context: AdminHostAdapterContext) => boolean;
  invoke: (
    context: AdminHostAdapterContext,
  ) => AdminHostInvokeResult | Promise<AdminHostInvokeResult>;
}

export interface AdminHostAdapterRegistry {
  adapters: readonly AdminHostAdapter[];
  invoke: (
    request: AdminHostInvokeRequest,
    pageModule: AdminPageModule,
  ) => Promise<AdminHostInvokeResult>;
}

export interface CreateAdminHostAdapterRegistryOptions {
  adapters?: AdminHostAdapter[] | undefined;
  runtimeContext?: AdminHostRuntimeContext | undefined;
}

// ---------- Admin Host Invoke Parse Result ----------

export interface AdminHostInvokeParseSuccess {
  ok: true;
  request: AdminHostInvokeRequest;
  pageModule: AdminPageModule;
}

export interface AdminHostInvokeParseFailure {
  ok: false;
  reason: string;
}

export type AdminHostInvokeParseResult = AdminHostInvokeParseSuccess | AdminHostInvokeParseFailure;

// ---------- Admin Dictionary View ----------

export type AdminDictionaryCatalogType = 'list' | 'tree';

export type AdminDictionaryDetailStatus = 'enabled' | 'disabled';

export type AdminDictionaryFieldDescKey =
  | 'dataCode'
  | 'dataValue'
  | 'dataOrder'
  | 'parentCode'
  | 'extraCode'
  | 'dataDesc';

export interface AdminDictionaryFieldDescEntry {
  isUse?: 'T' | 'F' | string | undefined;
  value?: string | undefined;
}

export type AdminDictionaryFieldDescPayload = Record<
  AdminDictionaryFieldDescKey,
  AdminDictionaryFieldDescEntry
>;

export type AdminDictionaryFieldDescDraft = Record<AdminDictionaryFieldDescKey, string>;

export interface AdminDictionarySyncFormData {
  resId?: string | undefined;
  tableId?: string | undefined;
  valueKey?: string | undefined;
  titleKey?: string | undefined;
  sort?: string | undefined;
  order: 'asc' | 'desc';
  params?: string | undefined;
}

export interface AdminDictionarySyncOption {
  label: string;
  value: string;
  raw?: Record<string, unknown> | undefined;
  [key: string]: unknown;
}

export interface AdminDictionaryCatalog {
  id: string;
  catalogCode: string;
  catalogName: string;
  catalogType: AdminDictionaryCatalogType;
  catalogStyle: string;
  catalogDesc: string;
  createTime?: string | undefined;
  raw?: Record<string, unknown> | undefined;
  isNew?: boolean | undefined;
}

export interface AdminDictionaryDetail {
  id: string;
  dictionaryId: string;
  dataCode: string;
  dataValue: string;
  dataOrder: number;
  parentCode: string;
  extraCode: string;
  dataDesc: string;
  dataStatus: AdminDictionaryDetailStatus;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminDictionaryFilters {
  catalogCode: string;
  catalogName: string;
  catalogType: AdminDictionaryCatalogType | '';
}

export interface AdminDictionaryDetailRow {
  detail: AdminDictionaryDetail;
  depth: number;
  displayOrder: number;
}

export interface AdminDictionaryVirtualDetailRow extends AdminDictionaryDetailRow {
  virtualIndex: number;
}

export type AdminDictionaryDetailDropPosition = 'before' | 'inside' | 'after';

export interface AdminDictionaryDetailDragTarget {
  detailId: string;
  position: AdminDictionaryDetailDropPosition;
}

export interface AdminDictionaryViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
  /** Changes when an external writer asks the open dictionary view to reload. */
  refreshKey?: string | number | undefined;
  /** Catalog to reveal after an external refresh, when present. */
  focusCatalogCode?: string | undefined;
  runtimeContext?: AdminHostRuntimeContext | undefined;
  disableListDelete?: boolean | undefined;
  invokeHostAction?:
    | ((
        action: AdminHostAction,
        params?: Record<string, unknown> | undefined,
      ) => Promise<AdminHostInvokeResult>)
    | undefined;
  selectionAction?: ReactNode;
  selectionMode?: boolean | undefined;
  selectedCatalogIds?: string[] | undefined;
  disabledCatalogIds?: string[] | undefined;
  onSelectionChange?: ((catalogs: AdminDictionaryCatalog[]) => void) | undefined;
}

// ---------- Admin Database View ----------

export interface AdminDatabaseFilters {
  serviceName: string;
  serviceType: string;
}

export interface AdminDatabaseRow extends Record<string, unknown> {
  id: string;
  key: string;
  serviceId: string;
  serviceName: string;
  serviceUrl?: string | undefined;
  serviceType?: string | undefined;
  username?: string | undefined;
  password?: string | undefined;
  serviceDesc?: string | undefined;
  creator?: string | undefined;
  createTime?: string | undefined;
  extProps?: Record<string, string> | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminDatabaseFormValues {
  serviceType: string;
  serviceName: string;
  serviceUrl: string;
  username?: string | undefined;
  password?: string | undefined;
  serviceDesc?: string | undefined;
  extProps: { key?: string | undefined; value?: string | undefined }[];
}

export interface AdminDatabaseTableFilters {
  likeTableNameOrLabel: string;
  tableType: string;
  publishStatus: string;
}

export interface AdminDatabaseTableRow extends Record<string, unknown> {
  id: string;
  key: string;
  tableId: string;
  serviceId?: string | undefined;
  tableName: string;
  tableLabelName: string;
  tableType?: string | undefined;
  publishStatus?: string | undefined;
  tableComment?: string | undefined;
  viewSql?: string | undefined;
  lastUpdateTime?: string | undefined;
  lastUpdator?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminDatabaseTableFormValues {
  tableName: string;
  tableLabelName: string;
  tableType: string;
  tableComment?: string | undefined;
  viewSql?: string | undefined;
  fulltextSearch?: boolean | undefined;
  writeOptLog?: boolean | undefined;
  deleteTagField?: string | undefined;
  checkVersionField?: string | undefined;
}

export interface AdminDatabaseColumnRow extends Record<string, unknown> {
  key: string;
  index: number;
  columnName: string;
  fieldLabelName: string;
  fieldType: string;
  maxLength?: number | undefined;
  scale?: number | undefined;
  mandatory?: boolean | undefined;
  primaryKey?: boolean | undefined;
  columnComment?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminDatabaseIndexRow extends Record<string, unknown> {
  key: string;
  index: number;
  indexName: string;
  indexFields: string;
  indexType: string;
  indexComment?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminDatabaseRelationRow extends Record<string, unknown> {
  key: string;
  relationId?: string | undefined;
  relationName: string;
  parentTableId?: string | undefined;
  parentTable?: string | undefined;
  childTableId?: string | undefined;
  childTable?: string | undefined;
  relationComment?: string | undefined;
  relationDetail?: Record<string, string> | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminDatabaseRelationMapRow extends Record<string, unknown> {
  key: string;
  index: number;
  parentColumn: string[];
  childColumn: string[];
}

export interface AdminDatabaseReverseTableOption {
  value: string;
  label: string;
  tableName: string;
  tableLabelName: string;
  tableType: string;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminDatabaseRollbackFormValues {
  tableMode: string;
  tableType: string;
  tableNames: string[];
}

export interface AdminDatabaseBatchTableAttrFormValues {
  deleteTagField?: string | undefined;
  checkVersionField?: string | undefined;
}

export interface AdminDatabaseBatchTableFieldFormValues {
  fieldLabelName?: string | undefined;
  columnName: string;
  fieldType?: string | undefined;
  columnLength?: number | undefined;
  scale?: number | undefined;
  columnOrder?: number | undefined;
  mandatory?: boolean | undefined;
  primaryKey?: boolean | undefined;
  columnComment?: string | undefined;
  autoCreateRule?: string | undefined;
  autoCreateCondition?: string | undefined;
  autoCreateParam?: string | undefined;
  sensitiveType?: string | undefined;
  checkRuleId?: string | undefined;
  checkRuleParams?: Record<string, string> | string | undefined;
  referenceType?: string | undefined;
  referenceData?: string | undefined;
  lazyFetch?: boolean | undefined;
}

export interface AdminDatabaseViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
  runtimeContext?: AdminHostRuntimeContext | undefined;
  selectionAction?: ReactNode;
  selectionMode?: boolean | undefined;
  selectedServiceIds?: string[] | undefined;
  disabledServiceIds?: string[] | undefined;
  onSelectionChange?: ((databases: AdminDatabaseRow[]) => void) | undefined;
}

// ---------- Admin Application View ----------

export interface AdminApplicationRow {
  applicationId: string;
  appName: string;
  applicationDesc: string;
  creatorName: string;
  createTime: string;
  projectManager: string;
  projectManagerName: string;
  managerName: string;
  topUnit: string;
  logoFileId: string;
  logoPreviewUrl: string;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminApplicationDeletionPreview {
  applicationId: string;
  appName: string;
  topUnit: string;
  moduleCount: number;
  pageCount: number;
  apiCount: number;
  flowCount: number;
}

export interface AdminApplicationResourceRow {
  id: string;
  applicationId: string;
  resourceId: string;
  serviceId: string;
  serviceName: string;
  serviceUrl: string;
  serviceType: string;
  catalogCode: string;
  catalogName: string;
  catalogDesc: string;
  allotTime: string;
  allotUser: string;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminApplicationOption {
  label: string;
  value: string;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminUserOption {
  label: string;
  value: string;
  disabled?: boolean;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminUnitOption {
  label: string;
  value: string;
  disabled?: boolean;
  raw?: Record<string, unknown> | undefined;
  children?: AdminUnitOption[] | undefined;
}

export interface AdminUsersBlockProps extends Omit<
  SelectProps<string>,
  'options' | 'value' | 'onChange' | 'loading' | 'showSearch' | 'optionFilterProp'
> {
  pluginContext: PluginContext;
  pageModule: AdminPageModule;
  topUnit?: string | undefined;
  value?: string;
  onChange?: ((value: string) => void) | undefined;
  disabledValues?: string[] | undefined;
  invokeHostAction?:
    | ((
        action: AdminHostAction,
        params?: Record<string, unknown> | undefined,
      ) => Promise<AdminHostInvokeResult>)
    | undefined;
}

export interface AdminUnitsBlockProps extends Omit<
  TreeSelectProps<string>,
  | 'treeData'
  | 'value'
  | 'onChange'
  | 'onSelect'
  | 'onDeselect'
  | 'loading'
  | 'showSearch'
  | 'treeNodeFilterProp'
  | 'fieldNames'
  | 'multiple'
  | 'treeCheckable'
  | 'treeCheckStrictly'
> {
  pluginContext: PluginContext;
  pageModule: AdminPageModule;
  topUnit?: string | undefined;
  value?: string | string[] | undefined;
  onChange?: ((value: string | string[]) => void) | undefined;
  disabledValues?: string[] | undefined;
  multiple?: boolean | undefined;
}

export interface AdminApplicationFilters {
  appName: string;
  /** 我参与的：true 时仅列出当前用户在 f_work_group 中的应用 */
  involved: boolean;
}

export interface AdminApplicationViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
  runtimeContext?: AdminHostRuntimeContext | undefined;
}

export interface AdminApplicationFormValues {
  appName: string;
  projectManager: string;
  createLocalDatabase?: boolean | undefined;
  applicationId?: string | undefined;
  logoFileId?: string | undefined;
}

export interface AdminApplicationLogoUploadState {
  fileList: UploadFile[];
  uploading: boolean;
}

export interface AdminApplicationManagerDraft {
  projectManager: string;
}

export type AdminApplicationPullResourceType = 'database' | 'dictionary';

export interface AdminWorkbenchViewProps {
  viewId: AdminViewId;
  pluginContext: PluginContext;
  runtimeContext?: AdminHostRuntimeContext | undefined;
}

export interface AdminAuthorizationViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
  runtimeContext?: AdminHostRuntimeContext | undefined;
}

export interface AdminAuthorizationFilters {
  roleName: string;
  applicationId: string;
}

export interface AdminAuthorizationAppOption {
  value: string;
  label: string;
  generation?: string | undefined;
}

export interface AdminAuthorizationRoleRow extends Record<string, unknown> {
  id: string;
  key: string;
  roleCode: string;
  roleName: string;
  applicationId: string;
  appName: string;
  roleDesc: string;
  roleType: string;
  raw: Record<string, unknown>;
}

export interface AdminAuthorizationRoleDraftValues {
  expectedGeneration?: unknown;
  expectedGenerations?: unknown;
  roleCode: string;
  roleName: string;
  applicationId: string;
  roleDesc: string;
}

export interface AdminAuthorizationRoleUserRow extends Record<string, unknown> {
  id: string;
  key: string;
  userCode: string;
  userName: string;
  loginName: string;
  obtainDate?: string | undefined;
  secedeDate?: string | undefined;
  changeDesc?: string | undefined;
}

export interface AdminAuthorizationRoleUserDraftValues {
  userCode: string;
  userName: string;
  loginName: string;
  obtainDate: string;
  secedeDate: string;
  changeDesc: string;
}

export interface AdminAuthorizationPowerNode extends AdminTreeNode {
  expectedGeneration?: string | undefined;
  title: string;
  checkable?: boolean | undefined;
  optApiId?: string | undefined;
  moduleId?: string | undefined;
  applicationId?: string | undefined;
  isBlue?: boolean | undefined;
  children?: AdminAuthorizationPowerNode[] | undefined;
}

// ---------- Admin Apk View ----------

export interface AdminApkRow {
  id: string;
  apkId: string;
  appName: string;
  applicationId: string;
  apkVersion: string;
  apkType: string;
  apkFileId: string;
  apkFileName: string;
  apkFileSize?: number | undefined;
  publishDate?: string | undefined;
  publishDesc?: string | undefined;
  createTime?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminApkFilters {
  appName: string;
  apkVersion: string;
  apkType: string;
}

export interface AdminApkFormValues {
  applicationId: string;
  apkVersion: string;
  apkType: string;
  apkFileId: string;
  apkFileName?: string | undefined;
  apkFileSize?: number | undefined;
  publishDate?: string | undefined;
  publishDesc?: string | undefined;
}

export interface AdminApkUploadState {
  fileList: UploadFile[];
  uploading: boolean;
}

export interface AdminApkViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
}

// ---------- Admin Current Tenant View ----------

export interface AdminCurrentTenantRow {
  topUnit: string;
  tenantName: string;
  tenantStatus?: string | undefined;
  logoFileId?: string | undefined;
  ownUser?: string | undefined;
  ownerName?: string | undefined;
  appNumberLimit?: number | undefined;
  appCount?: number | undefined;
  serviceNumberLimit?: number | undefined;
  serviceCount?: number | undefined;
  userNumberLimit?: number | undefined;
  userCount?: number | undefined;
  unitNumberLimit?: number | undefined;
  unitCount?: number | undefined;
  dataSpaceLimit?: number | undefined;
  fileSpaceLimit?: number | undefined;
  remarks?: string | undefined;
  tenantDesc?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminTenantAdminRow {
  id: string;
  userCode: string;
  userName: string;
  roleCode: string;
  authParams?: string | string[] | undefined;
  authDesc?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminTenantAdminFormValues {
  userCode: string;
  roleCode: string;
  authDesc?: string | undefined;
  authParams?: string | string[] | undefined;
}

export interface AdminTenantTransferFormValues {
  tenantName: string;
  userName: string;
  userCode: string;
}

export interface AdminTenantBlankOutFormValues {
  tenantName: string;
}

export interface AdminCurrentTenantViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
}

export type AdminUploadVariant = 'file' | 'image' | 'avatar';

export interface AdminUploadVariantConfig {
  accept?: string | undefined;
  fileType?: string | undefined;
  maxSizeMb: number;
  showUploadList: NonNullable<UploadProps['showUploadList']>;
  triggerLabel: string;
  uploadKind: 'image' | 'other';
  useCardStyle: boolean;
}

export interface AdminUploadBlockProps {
  fileList: UploadFile[];
  uploading: boolean;
  onUpload: (file: File) => Promise<void>;
  onRemove?: (() => void) | undefined;
  defaultFile?: UploadFile | undefined;
  variant?: AdminUploadVariant | undefined;
  accept?: string | undefined;
  triggerLabel?: string | undefined;
  children?: ReactNode;
  maxSizeMb?: number | undefined;
}

export interface AdminDatabaseListBlockProps extends Omit<
  SelectProps<string>,
  'options' | 'value' | 'onChange' | 'loading' | 'showSearch' | 'optionFilterProp'
> {
  pluginContext: PluginContext;
  value?: string | undefined;
  onChange?: ((value: string) => void) | undefined;
  disabledValues?: string[] | undefined;
}

export interface AdminDatabaseOption {
  value: string;
  label: string;
  disabled?: boolean;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminDictsBlockProps extends Omit<
  SelectProps<string>,
  'options' | 'value' | 'onChange' | 'loading' | 'showSearch' | 'optionFilterProp'
> {
  pluginContext: PluginContext;
  catalogCode: string;
  topUnit?: string | undefined;
  value?: string | undefined;
  onChange?: ((value: string) => void) | undefined;
  disabledValues?: string[] | undefined;
}

export interface AdminDictListBlockProps extends Omit<
  SelectProps<string>,
  'options' | 'value' | 'onChange' | 'loading' | 'showSearch' | 'optionFilterProp'
> {
  pluginContext: PluginContext;
  value?: string | undefined;
  onChange?: ((value: string) => void) | undefined;
  disabledValues?: string[] | undefined;
}

export interface AdminDictListOption {
  value: string;
  label: string;
  disabled?: boolean;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminDictionaryOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface AdminRolesBlockProps extends Omit<
  SelectProps<string>,
  'options' | 'value' | 'onChange' | 'loading' | 'showSearch' | 'optionFilterProp'
> {
  pluginContext: PluginContext;
  value?: string | undefined;
  onChange?: ((value: string) => void) | undefined;
  disabledValues?: string[] | undefined;
}

export interface AdminRoleRow {
  roleCode: string;
  roleName: string;
  raw: Record<string, unknown>;
}

export interface AdminUnitRow {
  value: string;
  label: string;
  unitCode: string;
  unitName: string;
  parentUnit: string;
  raw: Record<string, unknown>;
}

// ---------- Admin Tenant View ----------

export interface AdminTenantRow {
  topUnit: string;
  tenantName: string;
  tenantStatus?: string | undefined;
  logoFileId?: string | undefined;
  logoPreviewUrl?: string | undefined;
  ownUser?: string | undefined;
  ownerName?: string | undefined;
  appNumberLimit?: number | undefined;
  appCount?: number | undefined;
  serviceNumberLimit?: number | undefined;
  serviceCount?: number | undefined;
  userNumberLimit?: number | undefined;
  userCount?: number | undefined;
  unitNumberLimit?: number | undefined;
  unitCount?: number | undefined;
  fileSpaceLimit?: number | undefined;
  tenantDesc?: string | undefined;
  remarks?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminTenantFilters {
  tenantName: string;
}

export interface AdminTenantFormValues {
  tenantName: string;
  ownUser?: string | undefined;
  logoFileId?: string | undefined;
  tenantDesc?: string | undefined;
  appNumberLimit?: number | undefined;
  serviceNumberLimit?: number | undefined;
  userNumberLimit?: number | undefined;
  unitNumberLimit?: number | undefined;
  fileSpaceLimit?: number | undefined;
}

export interface AdminTenantViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
}

// ---------- Admin Personal Settings View ----------

export interface AdminPersonalProfile {
  userCode?: string | undefined;
  userName?: string | undefined;
  loginName?: string | undefined;
  userSex?: string | undefined;
  userBirthday?: string | undefined;
  userDesc?: string | undefined;
  phoneNumber?: string | undefined;
  emailId?: string | undefined;
  avatarImage?: string | undefined;
  avatarPreviewUrl?: string | undefined;
  userStatus?: string | undefined;
}

export interface AdminPersonalTenantRow {
  topUnit?: string | undefined;
  tenantName?: string | undefined;
  tenantDesc?: string | undefined;
  remarks?: string | undefined;
  logoFileId?: string | undefined;
  ownUser?: string | undefined;
  ownerName?: string | undefined;
  appNumberLimit?: number | undefined;
  appCount?: number | undefined;
  serviceNumberLimit?: number | undefined;
  serviceCount?: number | undefined;
  userNumberLimit?: number | undefined;
  userCount?: number | undefined;
  unitNumberLimit?: number | undefined;
  unitCount?: number | undefined;
  fileSpaceLimit?: number | undefined;
  applyState?: string | undefined;
  applyRemark?: string | undefined;
  approveRemark?: string | undefined;
  applied?: boolean | undefined;
  joined?: boolean | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminPersonalLoginInfoRow {
  loginTime?: string | undefined;
  loginSource?: string | undefined;
  loginType?: string | undefined;
  loginIp?: string | undefined;
  autoLogin?: boolean | undefined;
  accessToken?: string | undefined;
  userCode?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

// ---------- Admin Validation ----------

export type AdminValidationRuleName =
  | 'primary'
  | 'english'
  | 'chinese'
  | 'loginName'
  | 'password'
  | 'email'
  | 'phone'
  | 'globe'
  | 'card';

export interface AdminValidationRuleConfig {
  rule: RegExp;
  message: string;
  text?: string | undefined;
}

// ---------- Admin Validation Rule View ----------

export interface AdminValidationRuleParameter {
  key: string;
  name: string;
  type: string;
}

export interface AdminValidationRuleRow {
  id: string;
  ruleId: string;
  ruleName: string;
  ruleType: string;
  ruleFormula: string;
  faultMessage: string;
  ruleDesc: string;
  createTime?: string | undefined;
  ruleParamDesc?: string | Record<string, { name?: string; type?: string }> | undefined;
  ruleParamSum?: number | undefined;
  topUnit?: string | undefined;
  params?: AdminValidationRuleParameter[] | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminValidationRuleFilters {
  ruleName: string;
  ruleType: string;
}

export interface AdminValidationRuleDraft extends AdminValidationRuleRow {
  params: AdminValidationRuleParameter[];
}

export interface AdminValidationRuleFormValues {
  ruleId: string;
  ruleName: string;
  ruleType: string;
  faultMessage: string;
  ruleFormula: string;
  ruleDesc: string;
  params: AdminValidationRuleParameter[];
}

export interface AdminValidationRuleViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
  runtimeContext?: AdminHostRuntimeContext | undefined;
  disableListDelete?: boolean | undefined;
  invokeHostAction?:
    | ((
        action: AdminHostAction,
        params?: Record<string, unknown> | undefined,
      ) => Promise<AdminHostInvokeResult>)
    | undefined;
}

// ---------- Admin System Unit View ----------

export interface AdminSystemUnitRow extends Record<string, unknown> {
  id: string;
  key: string;
  unitCode: string;
  unitName: string;
  parentUnit?: string | undefined;
  depNo?: string | undefined;
  unitShortName?: string | undefined;
  englishName?: string | undefined;
  unitOrder?: number | undefined;
  unitType?: string | undefined;
  unitTag?: string | undefined;
  unitStatus?: string | undefined;
  unitDesc?: string | undefined;
  unitWord?: string | undefined;
  raw?: Record<string, unknown> | undefined;
  children?: AdminSystemUnitRow[] | undefined;
}

export interface AdminSystemUnitFormValues {
  unitCode?: string | undefined;
  parentUnit?: string | undefined;
  depNo?: string | undefined;
  unitName: string;
  unitShortName?: string | undefined;
  englishName?: string | undefined;
  unitOrder?: number | undefined;
  unitType?: string | undefined;
  unitTag?: string | undefined;
  unitStatus?: boolean | undefined;
  unitDesc?: string | undefined;
  unitWord?: string | undefined;
}

export interface AdminSystemUnitUserRow extends Record<string, unknown> {
  id: string;
  key: string;
  userUnitId?: string | undefined;
  userCode: string;
  userName: string;
  loginName?: string | undefined;
  userStation?: string | undefined;
  userStationText?: string | undefined;
  userRank?: string | undefined;
  userRankText?: string | undefined;
  postRank?: string | undefined;
  userPostText?: string | undefined;
  relType?: string | undefined;
  relTypeText?: string | undefined;
  userOrder?: number | undefined;
  rankMemo?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminSystemUnitUserFormValues {
  userCode: string;
  userStation?: string | undefined;
  userRank?: string | undefined;
  postRank?: string | undefined;
  relType?: string | undefined;
  userOrder?: number | undefined;
  rankMemo?: string | undefined;
}

export interface AdminSystemUnitPendingRow extends Record<string, unknown> {
  id: string;
  key: string;
  userCode: string;
  userName: string;
  loginName?: string | undefined;
  unitCode?: string | undefined;
  unitName?: string | undefined;
  userStation?: string | undefined;
  userStationText?: string | undefined;
  userRank?: string | undefined;
  userRankText?: string | undefined;
  applyState?: string | undefined;
  applyRemark?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminSystemUnitInviteFormValues {
  userCode: string;
  userStation?: string | undefined;
  userRank?: string | undefined;
}

export interface AdminSystemUnitViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
  runtimeContext?: AdminHostRuntimeContext | undefined;
}

export interface AdminSystemUnitLdapDirectoryRow extends Record<string, unknown> {
  id: string;
  key: string;
  directoryId?: string | number | undefined;
  directoryName: string;
  directoryType: string;
  directoryUrl?: string | undefined;
  userName?: string | undefined;
  userPwd?: string | undefined;
  defaultStation?: string | undefined;
  defaultRank?: string | undefined;
  defaultUserRole?: string | undefined;
  canLogin?: boolean | string | undefined;
  extProps?: unknown;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminSystemUnitLdapDirectoryFormValues {
  directoryName: string;
  directoryType: string;
  userName?: string | undefined;
  userPwd?: string | undefined;
  directoryUrl?: string | undefined;
  defaultStation?: string | undefined;
  defaultRank?: string | undefined;
  defaultUserRole?: string | undefined;
  extProps?: string | undefined;
  canLogin?: boolean | undefined;
}

// ---------- Admin System User View ----------

export type AdminSystemUserLeftTab = 'O' | 'U' | 'T';

export interface AdminSystemUserFilters {
  userName: string;
  loginName: string;
  phoneNumber: string;
  unitCode: string;
  userStation: string;
  userRank: string;
  userTag: string;
  subUnit: boolean;
}

export interface AdminSystemUserRow extends Record<string, unknown> {
  id: string;
  key: string;
  userCode: string;
  loginName?: string | undefined;
  userName: string;
  phoneNumber?: string | undefined;
  emailId?: string | undefined;
  userType?: string | undefined;
  userStatus?: string | undefined;
  jobNumber?: string | undefined;
  userOrder?: number | undefined;
  userTag?: string | undefined;
  userWord?: string | undefined;
  avatarImage?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminSystemUserEditingDraft extends AdminSystemUserRow {
  draftId: string;
  isNew: boolean;
}

export interface AdminSystemUserFormValues {
  loginName: string;
  userName: string;
  unitCode?: string | undefined;
  userStation?: string | undefined;
  userRank?: string | undefined;
  postRank?: string | undefined;
  relType?: string | undefined;
  phoneNumber?: string | undefined;
  emailId?: string | undefined;
  jobNumber?: string | undefined;
  userOrder?: number | undefined;
  userTag?: string | undefined;
  newPassword?: string | undefined;
  userStatus?: boolean | undefined;
}

export interface AdminSystemUserPendingRow extends Record<string, unknown> {
  id: string;
  key: string;
  userCode: string;
  userName: string;
  loginName?: string | undefined;
  unitCode?: string | undefined;
  unitName?: string | undefined;
  userStation?: string | undefined;
  userStationText?: string | undefined;
  userRank?: string | undefined;
  userRankText?: string | undefined;
  applyState?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminSystemUserApplyFormValues {
  isAccept: boolean;
  unitCode?: string | undefined;
  userStation?: string | undefined;
  userRank?: string | undefined;
  approveRemark?: string | undefined;
}

export interface AdminSystemUserUnitRow extends Record<string, unknown> {
  id: string;
  key: string;
  userUnitId?: string | undefined;
  unitCode?: string | undefined;
  unitName: string;
  unitPathName?: string | undefined;
  userStation?: string | undefined;
  userStationText?: string | undefined;
  userRank?: string | undefined;
  userRankText?: string | undefined;
  postRank?: string | undefined;
  userPostText?: string | undefined;
  relType?: string | undefined;
  relTypeText?: string | undefined;
  userOrder?: number | undefined;
  rankMemo?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminSystemUserUnitFormValues {
  unitCode: string;
  userStation?: string | undefined;
  userRank?: string | undefined;
  postRank?: string | undefined;
  relType?: string | undefined;
  userOrder?: number | undefined;
  rankMemo?: string | undefined;
}

export interface AdminSystemUserRoleRow extends Record<string, unknown> {
  id: string;
  key: string;
  userRoleId?: string | undefined;
  roleCode: string;
  roleName: string;
  obtainDate?: string | undefined;
  secedeDate?: string | undefined;
  createTime?: string | undefined;
  changeDesc?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminSystemUserRoleFormValues {
  roleCode: string;
  obtainDate?: string | undefined;
  secedeDate?: string | undefined;
  changeDesc?: string | undefined;
}

export interface AdminSystemUserPasswordFormValues {
  newPassword: string;
}

export interface AdminSystemUserViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
  runtimeContext?: AdminHostRuntimeContext | undefined;
}

// ---------- Admin Department Views ----------

export interface AdminDeptUnitRow extends Record<string, unknown> {
  id: string;
  key: string;
  unitCode: string;
  unitName: string;
  parentUnit?: string | undefined;
  depNo?: string | undefined;
  unitShortName?: string | undefined;
  englishName?: string | undefined;
  unitOrder?: number | undefined;
  unitType?: string | undefined;
  unitTag?: string | undefined;
  unitStatus?: string | undefined;
  unitDesc?: string | undefined;
  raw?: Record<string, unknown> | undefined;
  children?: AdminDeptUnitRow[] | undefined;
}

export interface AdminDeptUnitFilters {
  unitCode: string;
  unitName: string;
}

export interface AdminDeptUnitFormValues {
  parentUnit?: string | undefined;
  depNo?: string | undefined;
  unitName: string;
  unitShortName?: string | undefined;
  englishName?: string | undefined;
  unitOrder?: number | undefined;
  unitType?: string | undefined;
  unitTag?: string | undefined;
  unitStatus?: boolean | undefined;
  unitDesc?: string | undefined;
}

export interface AdminDeptUnitUserRow extends Record<string, unknown> {
  id: string;
  key: string;
  userUnitId?: string | undefined;
  userCode: string;
  userName: string;
  loginName?: string | undefined;
  userStationText?: string | undefined;
  userRankText?: string | undefined;
  userPostText?: string | undefined;
  relTypeText?: string | undefined;
  userOrder?: number | undefined;
  rankMemo?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminDeptUnitUserFormValues {
  userCode: string;
  userName?: string | undefined;
  loginName?: string | undefined;
  userStation?: string | undefined;
  userRank?: string | undefined;
  postRank?: string | undefined;
  relType?: string | undefined;
  userOrder?: number | undefined;
  rankMemo?: string | undefined;
}

export interface AdminDeptUnitViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
}

export interface AdminDeptUserFormValues {
  loginName: string;
  userName: string;
  unitCode: string;
  userStation?: string | undefined;
  userRank?: string | undefined;
  postRank?: string | undefined;
  phoneNumber?: string | undefined;
  emailId?: string | undefined;
  jobNumber?: string | undefined;
  userOrder?: number | undefined;
  userTag?: string | undefined;
  newPassword?: string | undefined;
  userStatus?: boolean | undefined;
}

export interface AdminDeptUserTreeRow extends Record<string, unknown> {
  id: string;
  key: string;
  nodeType: 'unit' | 'user';
  unitCode?: string | undefined;
  unitName?: string | undefined;
  parentUnit?: string | undefined;
  userUnitId?: string | undefined;
  userCode?: string | undefined;
  userName?: string | undefined;
  loginName?: string | undefined;
  raw?: Record<string, unknown> | undefined;
  children?: AdminDeptUserTreeRow[] | undefined;
}

export interface AdminDeptUserFilters {
  keyword: string;
}

export interface AdminDeptUserRow extends Record<string, unknown> {
  id: string;
  key: string;
  userCode: string;
  userName: string;
  loginName?: string | undefined;
  phoneNumber?: string | undefined;
  emailId?: string | undefined;
  userType?: string | undefined;
  userStatus?: string | undefined;
  jobNumber?: string | undefined;
  userOrder?: number | undefined;
  userTag?: string | undefined;
  userWord?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminDeptUserUnitRow extends Record<string, unknown> {
  id: string;
  key: string;
  userUnitId?: string | undefined;
  unitCode?: string | undefined;
  unitName: string;
  unitPathName?: string | undefined;
  userStationText?: string | undefined;
  userRankText?: string | undefined;
  userPostText?: string | undefined;
  relTypeText?: string | undefined;
  userOrder?: number | undefined;
  rankMemo?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminDeptUserRoleRow extends Record<string, unknown> {
  id: string;
  key: string;
  userRoleId?: string | undefined;
  roleCode: string;
  roleName: string;
  obtainDate?: string | undefined;
  secedeDate?: string | undefined;
  changeDesc?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminDeptUserUnitFormValues {
  unitCode: string;
  unitName?: string | undefined;
  userStation?: string | undefined;
  userRank?: string | undefined;
  postRank?: string | undefined;
  relType?: string | undefined;
  userOrder?: number | undefined;
  rankMemo?: string | undefined;
}

export interface AdminDeptUserRoleFormValues {
  roleCode: string;
  obtainDate?: string | undefined;
  secedeDate?: string | undefined;
  changeDesc?: string | undefined;
}

export interface AdminDeptUserViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
}

// ---------- Admin Permission Expression View ----------

export interface AdminPermissionExpressionRow {
  id: string;
  formulaCode: string;
  formulaName: string;
  roleFormula: string;
  formulaDesc: string;
  lastUpdateTime?: string | undefined;
  topUnit?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminPermissionExpressionFilters {
  formulaName: string;
}

export type AdminPermissionExpressionDraft = AdminPermissionExpressionRow;

export interface AdminPermissionExpressionFormValues {
  formulaCode: string;
  formulaName: string;
  roleFormula: string;
  formulaDesc: string;
}

export interface AdminPermissionExpressionViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
  runtimeContext?: AdminHostRuntimeContext | undefined;
  disableListDelete?: boolean | undefined;
  invokeHostAction?:
    | ((
        action: AdminHostAction,
        params?: Record<string, unknown> | undefined,
      ) => Promise<AdminHostInvokeResult>)
    | undefined;
}

// ---------- Admin System Log View ----------

export interface AdminSystemLogRow {
  id: string;
  logId: string;
  optTime: string;
  logLevel: string;
  userName: string;
  optMethod: string;
  moduleId: string;
  optContent?: string | undefined;
  newValue?: string | undefined;
  optId?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminSystemLogFilters {
  userCode: string;
  optMethod: string;
  moduleId: string;
  logLevel: string;
  optTimeStart: string;
  optTimeEnd: string;
}

export interface AdminSystemLogViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
  readOnly?: boolean | undefined;
  invokeHostAction?:
    | ((
        action: AdminHostAction,
        params?: Record<string, unknown> | undefined,
      ) => Promise<AdminHostInvokeResult>)
    | undefined;
}

// ---------- Admin Calendar View ----------

export type AdminCalendarDayType = 'A' | 'B' | 'C' | 'D';

export interface AdminCalendarFlag {
  workDay: string;
  dayType: string;
  workDayDesc: string;
  topUnit: string;
  workDate?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminCalendarFlagFormValues {
  workDate: string;
  dayType: string;
  workDayDesc: string;
}

export interface AdminCalendarViewProps {
  viewId: AdminViewId;
  pageModule: AdminPageModule;
  pluginContext: PluginContext;
}

export type AdminCalendarDayjs = import('dayjs').Dayjs;

export interface AdminCalendarHeaderRenderProps {
  value: AdminCalendarDayjs;
  type: 'month' | 'year';
  onChange: (value: AdminCalendarDayjs) => void;
  onTypeChange: (value: 'month' | 'year') => void;
}

export type AdminDeptUnitRelationTabKey = 'basicInfo' | 'unitUsers';

export interface AdminDeptUnitEditingDraft extends AdminDeptUnitRow {
  draftId: string;
  isNew?: boolean | undefined;
}

export interface AdminDeptUnitEditableUserRow extends AdminDeptUnitUserRow {
  id: string;
  key: string;
  userUnitId?: string | undefined;
  userCode: string;
  userName: string;
  loginName?: string | undefined;
  userStation?: string | undefined;
  userStationText?: string | undefined;
  userRank?: string | undefined;
  userRankText?: string | undefined;
  postRank?: string | undefined;
  userPostText?: string | undefined;
  relType?: string | undefined;
  relTypeText?: string | undefined;
  userOrder?: number | undefined;
  rankMemo?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export type AdminDeptUserRelationTabKey = 'userUnits' | 'userRoles';

export interface AdminTenantAdminDraft extends AdminTenantAdminFormValues {
  id: string;
  userName?: string | undefined;
  draftId: string;
  isNew?: boolean | undefined;
}

export type AdminSystemUnitRelationTabKey = 'basicInfo' | 'unitUsers' | 'pendingUsers';

export interface AdminSystemUnitEditingDraft extends AdminSystemUnitRow {
  id: string;
  draftId: string;
  isNew?: boolean | undefined;
}

export interface AdminSystemUnitInviteQueryRow {
  id: string;
  key: string;
  userCode: string;
  userName: string;
  loginName?: string | undefined;
  phoneNumber?: string | undefined;
  emailId?: string | undefined;
  raw?: Record<string, unknown> | undefined;
}

export interface AdminTenantDraft extends AdminTenantRow {
  draftId: string;
  isNew?: boolean | undefined;
}

export interface AdminValidationRuleEditingDraft extends AdminValidationRuleDraft {
  draftId: string;
  isNew?: boolean | undefined;
}

export interface AdminSystemUnitBootstrapCacheEntry {
  expiresAt: number;
  promise?: Promise<AdminHostInvokeResult> | undefined;
  result?: AdminHostInvokeResult | undefined;
}

export interface UserBootstrapCacheEntry {
  expiresAt: number;
  promise?: Promise<AdminHostInvokeResult> | undefined;
  result?: AdminHostInvokeResult | undefined;
}

export interface TimedInvokeCacheEntry {
  expiresAt: number;
  promise?: Promise<AdminHostInvokeResult> | undefined;
  result?: AdminHostInvokeResult | undefined;
}

export interface SortableTableRowProps extends HTMLAttributes<HTMLTableRowElement> {
  'data-row-key': string;
}
