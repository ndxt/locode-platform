import { shellText, shellError } from './i18n';
import type {
  DatabaseTableRevertInput,
  DatabaseTableBatchInput,
} from '@shenbi/editor-plugin-database-er';
import { LOCODE_USER_PROFILE_UPDATED_EVENT } from './client';
import { projectSharedWriteHeaders, projectWriteHeaders } from '@shenbi/editor-plugin-api';
import { createProjectVersionCommandBindings } from './project-version-bindings';
import { EXPRESSION_DIALOG_HOST_COMMAND_IDS } from '@shenbi/expression-tools';
import { FORMULA_DIALOG_HOST_COMMAND_IDS } from '@shenbi/formula-tools';
import {
  buildFileBrowsePath,
  parseFileResourcePath,
  type ContractCommandEnumResult,
} from '@shenbi/schema';
import {
  FLOW_HOST_COMMAND_IDS,
  type FlowHostDeletePayload,
  type FlowInstanceBatchDeletePayload,
  type FlowInstanceCreateInput,
  type FlowInstanceListQuery,
  type FlowInstanceNodeOperationPayload,
  type FlowInstanceNodeRollbackPayload,
  type FlowInstanceNodeStateUpdatePayload,
  type FlowInstanceNodeSubmitPayload,
  type FlowInstanceNodeTaskMovePayload,
  type FlowInstanceOperationPayload,
  type FlowInstanceRolePayload,
  type FlowInstanceVariablePayload,
} from '@shenbi/editor-plugin-workflow';
import type {
  DatabaseDiffScanEnqueueInput,
  DatabaseTablesRefreshInput,
  DatabaseDraftTableCreateInput,
  DatabaseMetadataSyncInput,
  DatabaseDraftTableColumnsSaveInput,
  DatabaseTableRemovalInput,
  DatabaseTablePropertiesSaveInput,
  DatabaseMetadataColumnBehaviorUpdateInput,
  DatabaseMetadataRelationSaveInput,
  DatabaseResourceCreateInput,
  DatabaseResourceDraftOpenInput,
  DatabaseResourceTableDesignPersistInput,
  DatabaseResourceUpdateInput,
  DatabaseSchemaBundleReadInput,
  DatabaseSchemaProjectionPositionPersistInput,
  DatabaseSingleTableMetadataSyncInput,
  DatabaseTableDataReadInput,
  DatabaseTableDataCreateInput,
  DatabaseTableDataUpdateInput,
  DatabaseTableDataDeleteInput,
  DatabaseTableDataSourceInput,
  DatabaseTablePublishInput,
  DatabaseTableDdlReadInput,
} from '@shenbi/editor-plugin-database-er';
import {
  LOCODE_ADMIN_DICTIONARY_COMMAND_IDS,
  buildLocodeDictionaryListRequestQuery,
  type LocodeAdminDictionaryListParams,
} from '../../../preview/src/features/admin/dictionary-admin-host';
import { LOCODE_ADMIN_UNIT_COMMAND_IDS as LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST } from '../../../preview/src/features/admin/unit-admin-host';
import { LOCODE_ADMIN_USER_COMMAND_IDS as LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST } from '../../../preview/src/features/admin/user-admin-host';
import { LOCODE_ADMIN_LOG_COMMAND_IDS as LOCODE_ADMIN_LOG_COMMAND_IDS_FROM_HOST } from '../../../preview/src/features/admin/log-admin-host';
import { LOCODE_ADMIN_CALENDAR_COMMAND_IDS as LOCODE_ADMIN_CALENDAR_COMMAND_IDS_FROM_HOST } from '../../../preview/src/features/admin/calendar-admin-host';
import {
  LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS as LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS_FROM_HOST,
  LOCODE_ADMIN_DEPT_USER_COMMAND_IDS as LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST,
} from '../../../preview/src/features/admin/dept-admin-host';
import { LOCODE_ADMIN_TENANT_COMMAND_IDS as LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST } from '../../../preview/src/features/admin/tenant-admin-host';
import { LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS as LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST } from '../../../preview/src/features/admin/authorization-admin-host';
import { LOCODE_ADMIN_APK_COMMAND_IDS as LOCODE_ADMIN_APK_COMMAND_IDS_FROM_HOST } from '../../../preview/src/features/admin/apk-admin-host';
import { LOCODE_ADMIN_APPLICATION_COMMAND_IDS as LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST } from '../../../preview/src/features/admin/application-admin-host';
import { LOCODE_ADMIN_PERSONAL_COMMAND_IDS as LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST } from '../../../preview/src/features/admin/personal-admin-host';
import { LOCODE_ADMIN_DATABASE_COMMAND_IDS as LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST } from '../../../preview/src/features/admin/database-admin-host';
import {
  LOCODE_ADMIN_RULE_COMMAND_IDS as LOCODE_ADMIN_RULE_COMMAND_IDS_FROM_HOST,
  LOCODE_ADMIN_FORMULA_COMMAND_IDS as LOCODE_ADMIN_FORMULA_COMMAND_IDS_FROM_HOST,
} from '../../../preview/src/features/admin/rule-formula-admin-host';
import { MEMBER_COMMAND_IDS } from '@shenbi/editor-plugin-im';
import { APP_SETTINGS_GIT_COMMAND_IDS } from '@shenbi/editor-plugin-app-settings';
import { LOCODE_PROJECT_FILE_COMMAND_IDS } from '../../../preview/src/features/project-files/project-files-host';
import {
  buildApplicationDocumentsEntryUrl,
  buildApplicationRuntimeEntryUrl,
} from './application-runtime-url';
import type {
  LocodeExpressionCalculateInput,
  LocodeDatabaseResourceApi,
} from './database-resources';
import {
  createLocodeDatabaseDraftTable,
  createLocodeDatabaseResourceEntry,
  createLocodeTableDesignDocumentEntry,
  deleteLocodeTableDesignDocumentEntry,
  enqueueLocodeDatabaseDiffScan,
  getLocodeDatabaseMetadataTableSchema,
  getLocodeDatabaseResourceDetail,
  listLocodeDatabaseFieldTypeLabels,
  listLocodeBoundDatabaseResourceOptions,
  listLocodeDatabaseMetadataTableOptions,
  listLocodeDatabaseResourceList,
  listLocodeTableDesignDocumentList,
  openLocodeDatabaseResourceDraft,
  openLocodeTableDesignDocumentDraft,
  openLocodeTableDesignNode,
  persistLocodeDatabaseResourceTableDesign,
  persistLocodeDatabaseSchemaProjectionPositions,
  previewLocodeDatabaseDraftTablePublishSql,
  previewLocodeDatabaseTableRevert,
  listLocodeDesignTables,
  listLocodePhysicalTables,
  batchPatchLocodeDatabaseTables,
  loadLocodeDesignTables,
  revertLocodeDatabaseTable,
  publishLocodeDatabaseDraftTable,
  readLocodeDatabaseTableData,
  readLocodeDatabaseTableDdl,
  createLocodeDatabaseTableData,
  updateLocodeDatabaseTableData,
  deleteLocodeDatabaseTableData,
  previewLocodeTableDeletion,
  deleteLocodeTableDefinition,
  resolveLocodeDatabaseTableDataSource,
  readCachedLocodeDatabaseSchemaBundle,
  refreshLocodeDatabaseTables,
  saveLocodeDatabaseDraftTableColumns,
  saveLocodeDatabaseTableProperties,
  saveLocodeDatabaseMetadataRelation,
  syncLocodeDatabaseMetadataTables,
  syncLocodeDatabaseSingleTableMetadata,
  testLocodeDatabaseResourceConnection,
  updateLocodeDatabaseResource,
  updateLocodeDatabaseMetadataColumnBehavior,
  type LocodeDatabaseCommandContext,
} from './database-resource-host';
import {
  getAccessToken,
  setAccessToken,
  type LocodeApiClient,
  resolveLocodeApiPrefix,
} from './client';
import type { LocodeFlowInstanceApi } from './flow-instance-resources';
import type { LocodeFlowModuleApi } from './flow-module-resources';
import type { LocodeFlowCommandContext } from './flow-resource-host';
import {
  createLocodeFlowOrganize,
  createLocodeFlowRole,
  createLocodeFlowStage,
  createLocodeFlowVariable,
  deleteLocodeFlowOrganize,
  deleteLocodeFlowRole,
  deleteLocodeFlowStage,
  deleteLocodeFlowVariable,
  getLocodeFlowModuleContext,
  listLocodeFlowInsideUnitExpressions,
  listLocodeFlowLogs,
  listLocodeFlowNodeLogs,
  listLocodeFlowOrganizes,
  listLocodeFlowRoles,
  listLocodeFlowRolesByType,
  listLocodeFlowRoleTypes,
  listLocodeFlowStages,
  listLocodeFlowSystemRoles,
  listLocodeFlowUserLogs,
  listLocodeFlowVariables,
  listLocodeFlowWarnings,
  listLocodeGatewayFlowOptions,
  updateLocodeFlowOrganize,
  updateLocodeFlowRole,
  updateLocodeFlowStage,
  updateLocodeFlowVariable,
} from './flow-resource-host';

type LocodeAdminCommandHandler = (payload?: unknown) => unknown | Promise<unknown>;

export interface LocodeAdminCommandBindingsInput {
  reloadWorkspace?: ((beforeReload: () => void | Promise<void>) => Promise<void>) | undefined;
  onPublicationChanged?: (() => Promise<void>) | undefined;
  withProjectReplacement?:
    | ((
        generation: string,
        action: () => Promise<unknown>,
        options?: { signal?: AbortSignal | undefined },
      ) => Promise<unknown>)
    | undefined;
  locodeDatabaseApiClient?: LocodeApiClient | undefined;
  locodeDatabaseApi?: LocodeDatabaseResourceApi | undefined;
  locodeFlowApi?: LocodeFlowModuleApi | undefined;
  locodeFlowInstanceApi?: LocodeFlowInstanceApi | undefined;
  locodeDatabaseHost?:
    | {
        applicationId?: string | undefined;
        topUnit?: string | undefined;
        userCode?: string | undefined;
        tenantRole?: string | undefined;
        isSystemAdmin?: boolean | undefined;
      }
    | undefined;
  locodeDatabaseCommandContext?: LocodeDatabaseCommandContext | undefined;
  locodeFlowCommandContext?: LocodeFlowCommandContext | undefined;
}

export type LocodeAdminCommandBindings = Record<string, LocodeAdminCommandHandler>;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function requireApplicationId(payload: Record<string, unknown>): string {
  if (typeof payload.applicationId !== 'string' || !payload.applicationId.trim()) {
    throw shellError(() => shellText('messages.missingApplicationId'));
  }
  return payload.applicationId.trim();
}

function requireDecimalRevision(payload: Record<string, unknown>, key: string): string {
  const revision = payload[key];
  if (typeof revision !== 'string' || !/^\d+$/.test(revision)) {
    throw shellError(() =>
      shellText('messages.theOriginalConfigurationRevisionIsInvalidReloadItBeforeSaving'),
    );
  }
  return revision;
}

function applicationSettingsUpdate(payload: unknown): Record<string, unknown> {
  const record = isPlainRecord(payload) ? payload : {};
  const body: Record<string, unknown> = {
    applicationId: requireApplicationId(record),
    projectRevision: requireDecimalRevision(record, 'projectRevision'),
  };
  for (const key of ['appName', 'applicationDesc', 'logoFileId'] as const) {
    if (Object.prototype.hasOwnProperty.call(record, key)) {
      if (typeof record[key] !== 'string')
        throw shellError(() => shellText('messages.invalidApplicationSettingField'));
      body[key] = record[key];
    }
  }
  if (Object.prototype.hasOwnProperty.call(record, 'appSetUp')) {
    if (!isPlainRecord(record.appSetUp))
      throw shellError(() => shellText('messages.applicationRuntimeSettingsMustBeAJsonObject'));
    body.appSetUp = record.appSetUp;
  }
  // Git credentials and backend-owned identity/counters never use the ordinary update route.
  return body;
}

function gitConfigurationUpdate(record: Record<string, unknown>): Record<string, unknown> {
  if (['developmentBranch', 'releaseBranch', 'tagPrefix'].some((key) => key in record))
    throw shellError(() => shellText('messages.invalidGitConfigurationField'));
  const body: Record<string, unknown> = {
    expectedConfigRevision: requireDecimalRevision(record, 'expectedConfigRevision'),
  };
  if (typeof record.enabled !== 'boolean')
    throw shellError(() => shellText('messages.invalidGitEnabledState'));
  body.enabled = record.enabled;
  for (const key of ['repositoryUrl', 'authorName', 'authorEmail'] as const) {
    if (typeof record[key] !== 'string')
      throw shellError(() => shellText('messages.invalidGitConfigurationField'));
    body[key] = record[key].trim();
  }
  const action = record.credentialAction;
  if (!['KEEP', 'REPLACE', 'CLEAR'].includes(String(action))) {
    throw shellError(() => shellText('messages.selectACredentialOperation'));
  }
  body.credentialAction = action;
  if (action === 'REPLACE') {
    if (typeof record.token !== 'string' || !record.token.trim()) {
      throw shellError(() => shellText('messages.enterANewToken'));
    }
    body.token = record.token.trim();
  } else if (record.token !== undefined && record.token !== '') {
    throw shellError(() => shellText('messages.doNotSubmitATokenWhenKeepingOrDeletingCredentials'));
  }
  return body;
}

function resolveLocodeRequestUrl(path: string, query?: Record<string, unknown>): string {
  const resolvedPath =
    path.startsWith('/apis/') || path.startsWith('/locode/')
      ? path
      : resolveLocodeApiPrefix() + (path.startsWith('/') ? path : '/' + path);
  const url = new URL(resolvedPath, window.location.origin);
  if (query) {
    for (const [key, rawValue] of Object.entries(query)) {
      if (rawValue === undefined || rawValue === null || rawValue === '') {
        continue;
      }
      if (Array.isArray(rawValue)) {
        rawValue.forEach((value) => url.searchParams.append(key, String(value)));
        continue;
      }
      url.searchParams.set(key, String(rawValue));
    }
  }
  return url.toString();
}

function extractLocodeErrorMessage(payload: unknown, fallback: string): string {
  if (!isPlainRecord(payload)) return fallback;
  const data = isPlainRecord(payload.data) ? payload.data : undefined;
  if (typeof data?.originMessage === 'string' && data.originMessage.trim()) {
    return data.originMessage.trim();
  }
  if (typeof payload.message === 'string' && payload.message.trim()) {
    return payload.message.trim();
  }
  return fallback;
}

function normalizeLocodeResponseCode(code: unknown): number | undefined {
  if (typeof code === 'number' && Number.isFinite(code)) return code;
  if (typeof code === 'string' && code.trim()) {
    const parsed = Number(code);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

async function readLocodeFetchPayload(response: Response): Promise<unknown> {
  const nextToken = response.headers.get('x-auth-token');
  if (nextToken) {
    setAccessToken(nextToken);
  }
  const text = await response.text();
  let payload: unknown = undefined;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }
  if (!response.ok) {
    throw shellError(() =>
      extractLocodeErrorMessage(payload, shellText('messages.requestFailed') + response.status),
    );
  }
  if (isPlainRecord(payload) && Object.prototype.hasOwnProperty.call(payload, 'code')) {
    const code = normalizeLocodeResponseCode(payload.code);
    if (code !== 0) {
      throw shellError(() =>
        extractLocodeErrorMessage(payload, shellText('messages.backendRequestFailed')),
      );
    }
    return payload.data;
  }
  return payload;
}

function postLocodeFormData(
  path: string,
  query: Record<string, unknown>,
  body: FormData,
): Promise<unknown> {
  const headers = new Headers({ Accept: 'application/json' });
  const token = getAccessToken();
  if (token) {
    headers.set('x-auth-token', token);
  }
  return fetch(resolveLocodeRequestUrl(path, query), {
    method: 'POST',
    credentials: 'include',
    headers,
    body,
  }).then(readLocodeFetchPayload);
}

async function resolveLocodePreviewUrl(fileId: string): Promise<string> {
  const normalizedFileId = fileId.trim();
  if (!normalizedFileId) {
    return '';
  }
  const previewPath = `/file/download/preview/${encodeURIComponent(normalizedFileId)}`;
  return resolveLocodeRequestUrl(previewPath);
}

function isImageFileName(fileName: string): boolean {
  const extension = fileName.split('.').pop()?.trim().toLowerCase() ?? '';
  return ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(extension);
}

async function attachLogoPreviewUrl(value: unknown): Promise<unknown> {
  if (!isPlainRecord(value)) {
    return value;
  }
  const logoFileId =
    typeof value.logoFileId === 'string' && value.logoFileId.trim() ? value.logoFileId.trim() : '';
  return {
    ...value,
    logoPreviewUrl: await resolveLocodePreviewUrl(logoFileId),
  };
}

function pickCommandRecord(payload: unknown): Record<string, unknown> {
  if (isPlainRecord(payload) && isPlainRecord(payload.record)) return payload.record;
  return isPlainRecord(payload) ? payload : {};
}

function pickCommandString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' && value.trim()
    ? value.trim()
    : value === undefined || value === null
      ? ''
      : String(value);
}

function pickCommandCode(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = pickCommandString(record, key);
    if (value) return value;
  }
  return '';
}

function parseDictionarySyncQuery(value: unknown): Record<string, string> {
  const source = typeof value === 'string' ? value.trim() : '';
  if (!source) return {};
  const result: Record<string, string> = {};
  new URLSearchParams(source).forEach((paramValue, key) => {
    result[key] = paramValue;
  });
  return result;
}

type ImportMetaWithOptionalEnv = ImportMeta & {
  env?: {
    DEV?: boolean;
    VITE_LOCODE_IDE_ORIGIN?: string;
    VITE_LOCODE_AGENT_PREFIX?: string;
    VITE_PREVIEW_PUBLIC_BASE?: string;
  };
};

type LocodePublicEnvKey =
  | 'VITE_LOCODE_IDE_ORIGIN'
  | 'VITE_LOCODE_AGENT_PREFIX'
  | 'VITE_PREVIEW_PUBLIC_BASE';

const DEFAULT_PRODUCTION_LOCODE2_IDE_PATH = '/locode2/';
const LOCODE_AGENT_RUNTIME_MODEL_OPTIONS_COMMAND_ID = 'locode.agent.listRuntimeModelOptions';
const LOCODE_AGENT_KNOWLEDGE_BASE_OPTIONS_COMMAND_ID = 'locode.agent.listKnowledgeBaseOptions';
const DEFAULT_AGENT_API_PREFIX = '/api/agent';
const DEFAULT_PRODUCTION_AGENT_PROXY_PREFIX = '/locode2/agents';

function normalizePublicBase(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim() || fallback;
  const normalized =
    trimmed.startsWith('/') || /^[a-z][a-z\d+\-.]*:\/\//i.test(trimmed) ? trimmed : `/${trimmed}`;
  return normalized.endsWith('/') ? normalized : `${normalized}/`;
}

function readPublicEnv(key: LocodePublicEnvKey): string | undefined {
  const processEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process?.env;
  return (import.meta.env as ImportMetaWithOptionalEnv['env'])?.[key] ?? processEnv?.[key];
}

function resolveLocodeIdeUrl(): URL {
  const configuredUrl = readPublicEnv('VITE_LOCODE_IDE_ORIGIN')?.trim();
  if (configuredUrl) {
    return new URL(configuredUrl.endsWith('/') ? configuredUrl : `${configuredUrl}/`);
  }

  const configuredPublicBase = readPublicEnv('VITE_PREVIEW_PUBLIC_BASE')?.trim();
  if (configuredPublicBase) {
    const url = new URL(normalizePublicBase(configuredPublicBase, '/'), window.location.origin);
    url.search = '';
    url.hash = '';
    return url;
  }

  const currentUrl = new URL(window.location.href);
  const url = new URL(window.location.origin);
  if ((import.meta.env as ImportMetaWithOptionalEnv['env'])?.DEV === true) {
    // dev server（含通过局域网 IP 访问）下 IDE 就是本应用根路径；
    // /locode2/ 前缀只属于生产部署形态（构建产物 base）。
    url.pathname = '/';
  } else if (isLocode2IdePath(currentUrl.pathname)) {
    url.pathname = DEFAULT_PRODUCTION_LOCODE2_IDE_PATH;
  } else if (currentUrl.hostname === 'localhost' || currentUrl.hostname === '127.0.0.1') {
    url.pathname = '/';
  } else {
    url.pathname = DEFAULT_PRODUCTION_LOCODE2_IDE_PATH;
  }
  url.search = '';
  url.hash = '';
  return url;
}

function isLocode2IdePath(pathname: string): boolean {
  return pathname === '/locode2' || pathname.startsWith(DEFAULT_PRODUCTION_LOCODE2_IDE_PATH);
}

function normalizeAgentPrefix(prefix: string | undefined): string | undefined {
  const trimmed = prefix?.trim();
  if (!trimmed) return undefined;
  return (trimmed.startsWith('/') ? trimmed : `/${trimmed}`).replace(/\/+$/g, '');
}

function resolveAgentModelOptionsUrl(): string {
  return resolveAgentApiUrl('/model/options');
}

function resolveAgentKnowledgeBaseOptionsUrl(applicationId: string | undefined): string {
  return resolveAgentApiUrl('/runtime/knowledge/bases/options', {
    ...(applicationId ? { applicationId } : {}),
  });
}

async function requestTenantModelAction(action: 'discover' | 'test', payload: unknown) {
  const { topUnit, scope, ...body } = payload as ModelSettingsTarget & Record<string, unknown>;
  const token = getAccessToken();
  const query = { topUnit, ...(scope === 'platform' ? { scope } : {}) };
  const response = await fetch(resolveAgentApiUrl(`/model/${action}`, query), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { 'x-auth-token': token } : {}),
    },
    body: JSON.stringify(body),
  });
  if (response.status === 404) {
    return {
      code: action === 'discover' ? 'LLM_DISCOVERY_UNAVAILABLE' : 'LLM_MODEL_CHECK_UNAVAILABLE',
    };
  }
  return response.json().catch(() => ({ code: 'LLM_BRIDGE_UNAVAILABLE' }));
}

type ModelSettingsTarget = { topUnit: string; scope?: 'platform' | 'tenant' | undefined };

function modelSettingsPath({ topUnit, scope }: ModelSettingsTarget): string {
  return scope === 'platform'
    ? '/sys/llm/platform/providers'
    : `/sys/llm/tenant/${encodeURIComponent(topUnit)}`;
}

function resolveAgentApiUrl(path: string, query?: Record<string, string>): string {
  const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
  const configuredPrefix = normalizeAgentPrefix(readPublicEnv('VITE_LOCODE_AGENT_PREFIX'));
  const prefix =
    configuredPrefix ??
    (typeof window !== 'undefined' && isLocode2IdePath(window.location.pathname)
      ? DEFAULT_PRODUCTION_AGENT_PROXY_PREFIX
      : DEFAULT_AGENT_API_PREFIX);
  const url = new URL(`${prefix}${path.startsWith('/') ? path : `/${path}`}`, origin);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value) {
        url.searchParams.set(key, value);
      }
    }
  }
  return url.toString();
}

function encodeAgentModelSelection(provider: string, model: string): string {
  return `${encodeURIComponent(provider)}::${encodeURIComponent(model)}`;
}

function normalizeAgentModelOptionsPayload(payload: unknown): ContractCommandEnumResult {
  const source = isPlainRecord(payload) && isPlainRecord(payload.data) ? payload.data : payload;
  const providers =
    isPlainRecord(source) && Array.isArray(source.providers) ? source.providers : [];
  const options = providers.flatMap((rawProvider) => {
    if (!isPlainRecord(rawProvider)) return [];
    const provider =
      typeof rawProvider.provider === 'string' && rawProvider.provider.trim()
        ? rawProvider.provider.trim()
        : '';
    const models = Array.isArray(rawProvider.models) ? rawProvider.models : [];
    if (!provider || models.length === 0) return [];
    return models
      .map((rawModel) => (typeof rawModel === 'string' ? rawModel.trim() : ''))
      .filter(Boolean)
      .map((model) => ({
        value: encodeAgentModelSelection(provider, model),
        label: model,
        groupLabel: provider,
      }));
  });
  return { options };
}

async function listLocodeAgentRuntimeModelOptions(): Promise<ContractCommandEnumResult> {
  const payload = await fetch(resolveAgentModelOptionsUrl(), {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  }).then(readLocodeFetchPayload);
  return normalizeAgentModelOptionsPayload(payload);
}

function normalizeAgentKnowledgeBaseOptionsPayload(payload: unknown): ContractCommandEnumResult {
  const source = isPlainRecord(payload) && isPlainRecord(payload.data) ? payload.data : payload;
  const options = isPlainRecord(source) && Array.isArray(source.options) ? source.options : [];
  return {
    options: options.flatMap((rawOption) => {
      if (!isPlainRecord(rawOption)) return [];
      const value =
        typeof rawOption.value === 'string' && rawOption.value.trim() ? rawOption.value.trim() : '';
      const label =
        typeof rawOption.label === 'string' && rawOption.label.trim()
          ? rawOption.label.trim()
          : value;
      if (!value || !label) return [];
      const groupLabel =
        typeof rawOption.groupLabel === 'string' && rawOption.groupLabel.trim()
          ? rawOption.groupLabel.trim()
          : undefined;
      return [{ value, label, ...(groupLabel ? { groupLabel } : {}) }];
    }),
  };
}

function normalizeDictionaryCatalogOptionsPayload(payload: unknown): ContractCommandEnumResult {
  const source = isPlainRecord(payload) && isPlainRecord(payload.data) ? payload.data : payload;
  const rows = Array.isArray(source)
    ? source
    : isPlainRecord(source)
      ? Array.isArray(source.objList)
        ? source.objList
        : Array.isArray(source.rows)
          ? source.rows
          : Array.isArray(source.list)
            ? source.list
            : []
      : [];
  return {
    options: rows.flatMap((row) => {
      if (!isPlainRecord(row)) return [];
      const value = String(row.catalogCode ?? row.code ?? row.value ?? '').trim();
      if (!value) return [];
      const label = String(row.catalogName ?? row.name ?? row.label ?? value).trim() || value;
      return [{ value, label }];
    }),
  };
}

async function listLocodeAgentKnowledgeBaseOptions(
  applicationId: string | undefined,
): Promise<ContractCommandEnumResult> {
  const payload = await fetch(resolveAgentKnowledgeBaseOptionsUrl(applicationId), {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  }).then(readLocodeFetchPayload);
  return normalizeAgentKnowledgeBaseOptionsPayload(payload);
}

function buildOpenIdeUrl(applicationId: string): string {
  const normalizedApplicationId = applicationId.trim();
  if (!normalizedApplicationId) return '';
  const url = resolveLocodeIdeUrl();
  url.searchParams.set('id', normalizedApplicationId);
  return url.toString();
}

function adminMetadataList(payload: unknown): Array<{ tableId: string; tableName: string }> {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object') {
    const value = payload as Record<string, unknown>;
    return adminMetadataList(value.objList ?? value.data ?? value.rows ?? []);
  }
  return [];
}
async function resolveAdminMetadataId(
  client: LocodeApiClient,
  input: Record<string, unknown>,
): Promise<string> {
  if (!input.draftTableId) return String(input.tableId ?? '');
  const draft = await client.request<{ serviceId: string; tableName: string }>(
    `/res/table/${encodeURIComponent(String(input.draftTableId))}`,
  );
  const databaseId = String(input.databaseId ?? input.serviceId ?? '');
  if (!databaseId || draft.serviceId !== databaseId)
    throw shellError(() => shellText('messages.theTableDoesNotBelongToThisDatabase'));
  const tables = adminMetadataList(
    await client.request(`/res/meta/tables/${encodeURIComponent(databaseId)}`, {
      query: { pageSize: -1 },
    }),
  );
  const matches = tables.filter((t) => t.tableName.toUpperCase() === draft.tableName.toUpperCase());
  if (matches.length !== 1)
    throw shellError(() =>
      shellText('messages.tableParameterHasNoUniqueMetadataRecordReverseEngineerItFirst', {
        value1: draft.tableName,
      }),
    );
  return matches[0]!.tableId;
}

export function createLocodeAdminCommandBindings({
  locodeDatabaseApiClient,
  locodeDatabaseApi,
  locodeFlowApi,
  locodeFlowInstanceApi,
  locodeDatabaseHost,
  locodeDatabaseCommandContext,
  locodeFlowCommandContext,
  withProjectReplacement,
  reloadWorkspace,
  onPublicationChanged,
}: LocodeAdminCommandBindingsInput): LocodeAdminCommandBindings {
  const databaseHostApplicationId = locodeDatabaseHost?.applicationId ?? '';
  const databaseHostTopUnit = locodeDatabaseHost?.topUnit ?? '';
  const flowTopUnit = locodeFlowCommandContext?.topUnit ?? '';
  const flowApplicationId = locodeFlowCommandContext?.applicationId ?? '';
  const projectFileLibraryId = databaseHostApplicationId;
  const projectFileFolders = new Set([databaseHostApplicationId]);

  const getProjectFileClient = () => {
    if (!locodeDatabaseApiClient || !projectFileLibraryId)
      throw shellError(() => shellText('messages.theFileLibraryIsNotConnected'));
    return locodeDatabaseApiClient;
  };
  const assertProjectFolder = (value: unknown) => {
    getProjectFileClient();
    if (typeof value !== 'string' || !projectFileFolders.has(value)) {
      throw shellError(() => shellText('messages.onlyFoldersInThisProjectFileLibraryCanBeChanged'));
    }
    return value;
  };
  const readProjectFile = async (value: unknown) => {
    const client = getProjectFileClient();
    if (typeof value !== 'string' || !value)
      throw shellError(() => shellText('messages.selectAFile'));
    const file = await client.request(`/file/info/file/${encodeURIComponent(value)}`);
    if (!isPlainRecord(file) || file.libraryId !== projectFileLibraryId) {
      throw shellError(() => shellText('messages.onlyFilesInThisProjectFileLibraryCanBeChanged'));
    }
    return file;
  };
  const projectFileBrowsePath = (value: string) => {
    getProjectFileClient();
    const resource = parseFileResourcePath(value, projectFileLibraryId);
    const path = buildFileBrowsePath(value, projectFileLibraryId);
    if (!resource || resource.libraryId !== projectFileLibraryId || !path) {
      throw shellError(() => shellText('messages.onlyFilesInThisProjectFileLibraryCanBeChanged'));
    }
    return path;
  };

  return {
    ...(locodeDatabaseApiClient && databaseHostApplicationId
      ? createProjectVersionCommandBindings({
          client: locodeDatabaseApiClient,
          applicationId: databaseHostApplicationId,
          getTrackingScope: async () => {
            const application = await locodeDatabaseApiClient.request<Record<string, unknown>>(
              `/app/info/${encodeURIComponent(databaseHostApplicationId)}`,
            );
            if (
              application.applicationId !== databaseHostApplicationId ||
              application.topUnit !== databaseHostTopUnit
            )
              throw shellError(() => shellText('messages.versionTrackingScopeRequired'));
            return {
              environment: locodeDatabaseApiClient.getApiScope(),
              applicationId: databaseHostApplicationId,
              topUnit: databaseHostTopUnit,
              userCode: locodeDatabaseHost?.userCode ?? '',
              projectIdentity:
                typeof application.projectIdentity === 'string' ? application.projectIdentity : '',
            };
          },
          withProjectReplacement,
          reloadWorkspace,
          onPublicationChanged,
        })
      : {}),
    [LOCODE_AGENT_RUNTIME_MODEL_OPTIONS_COMMAND_ID]: () => listLocodeAgentRuntimeModelOptions(),
    [LOCODE_AGENT_KNOWLEDGE_BASE_OPTIONS_COMMAND_ID]: () =>
      listLocodeAgentKnowledgeBaseOptions(databaseHostApplicationId),
    [EXPRESSION_DIALOG_HOST_COMMAND_IDS.calculate]: (payload) =>
      locodeDatabaseApi?.calculateExpression(payload as LocodeExpressionCalculateInput),
    [FORMULA_DIALOG_HOST_COMMAND_IDS.previewUsers]: (payload) => {
      const request = payload as { formula?: string; topUnit?: string; unitCode?: string };
      if (!request.formula) {
        return [];
      }
      const query = new URLSearchParams({
        formula: request.formula,
        topUnit: request.topUnit ?? databaseHostTopUnit ?? '',
      });
      if (request.unitCode) {
        query.set('unitCode', request.unitCode);
      }
      const token = getAccessToken();
      return fetch(`${resolveLocodeApiPrefix()}/res/roleFormula/calcUsers?${query.toString()}`, {
        headers: {
          Accept: 'application/json',
          ...(token ? { 'x-auth-token': token } : {}),
        },
      })
        .then((response) => response.json())
        .then((responsePayload) => responsePayload?.data ?? responsePayload ?? []);
    },

    [LOCODE_PROJECT_FILE_COMMAND_IDS.loadLibrary]: async () => {
      const result = await getProjectFileClient().request(
        `/file/info/library/${encodeURIComponent(databaseHostApplicationId)}`,
      );
      if (
        !isPlainRecord(result) ||
        typeof result.libraryId !== 'string' ||
        !result.libraryId.trim()
      ) {
        throw shellError(() => shellText('messages.theFileLibraryResponseIsMissingItsId'));
      }
      if (result.libraryId !== projectFileLibraryId) {
        throw shellError(() =>
          shellText('messages.theReturnedFileLibraryDoesNotBelongToThisProject'),
        );
      }
      const library = { ...result, libraryId: result.libraryId, folderId: result.libraryId };
      projectFileFolders.add(library.folderId);
      return library;
    },
    [LOCODE_PROJECT_FILE_COMMAND_IDS.listFolder]: async (payload: unknown) => {
      const client = getProjectFileClient();
      const p = isPlainRecord(payload) ? payload : {};
      const folderId = assertProjectFolder(p.folderId ?? projectFileLibraryId);
      const folders = await client.request(`/file/info/folder/${encodeURIComponent(folderId)}/sub`);
      const files = await client.request(`/file/info/folder/${encodeURIComponent(folderId)}/files`);
      if (!Array.isArray(folders) || !Array.isArray(files)) {
        throw shellError(() => shellText('messages.theReturnedFolderOrFileListHasAnInvalidFormat'));
      }
      const normalizedFolders = folders.filter(
        (folder) => isPlainRecord(folder) && folder.libraryId === projectFileLibraryId,
      );
      const normalizedFiles = files.filter(
        (file) => isPlainRecord(file) && file.libraryId === projectFileLibraryId,
      );
      for (const folder of normalizedFolders) {
        if (typeof folder.folderId === 'string' && folder.folderId) {
          projectFileFolders.add(folder.folderId);
        }
      }
      const filesWithUrls = await Promise.all(
        normalizedFiles.map(async (file) => {
          if (!isPlainRecord(file)) {
            return file;
          }
          const fileId = String(file.fileId ?? '').trim();
          const fileName = String(file.fileName ?? '');
          if (!fileId) {
            return file;
          }
          return {
            ...file,
            ...(isImageFileName(fileName)
              ? { previewUrl: await resolveLocodePreviewUrl(fileId) }
              : {}),
          };
        }),
      );
      return [...normalizedFolders, ...filesWithUrls];
    },
    [LOCODE_PROJECT_FILE_COMMAND_IDS.createFolder]: (payload: unknown) => {
      const client = getProjectFileClient();
      const p = isPlainRecord(payload) ? payload : {};
      const parentFolder = assertProjectFolder(p.parentFolderId ?? projectFileLibraryId);
      return client.request('/file/info/folder', {
        method: 'POST',
        body: {
          parentFolder,
          folderName: p.name,
          readPower: p.readPower,
          writePower: p.writePower,
        },
      });
    },
    [LOCODE_PROJECT_FILE_COMMAND_IDS.updateFolder]: (payload: unknown) => {
      const client = getProjectFileClient();
      const p = isPlainRecord(payload) ? payload : {};
      const folderId = assertProjectFolder(p.id);
      return client.request('/file/info/folder', {
        method: 'PUT',
        body: {
          folderId,
          folderName: p.name,
          readPower: p.readPower,
          writePower: p.writePower,
        },
      });
    },
    [LOCODE_PROJECT_FILE_COMMAND_IDS.removeFolder]: (payload: unknown) => {
      const client = getProjectFileClient();
      const p = isPlainRecord(payload) ? payload : {};
      const folderId = assertProjectFolder(p.id);
      return client.request(`/file/info/folder/${encodeURIComponent(folderId)}`, {
        method: 'DELETE',
      });
    },
    [LOCODE_PROJECT_FILE_COMMAND_IDS.renameFile]: async (payload: unknown) => {
      const p = isPlainRecord(payload) ? payload : {};
      await readProjectFile(p.id);
      return getProjectFileClient().request('/file/info/file', {
        method: 'PUT',
        body: { fileId: p.id, fileName: p.name },
      });
    },
    [LOCODE_PROJECT_FILE_COMMAND_IDS.moveFile]: async (payload: unknown) => {
      const p = isPlainRecord(payload) ? payload : {};
      const folderId = assertProjectFolder(p.folderId);
      const file = await readProjectFile(p.id);
      if (file.folderId === folderId) return file;
      return getProjectFileClient().request('/file/info/file', {
        method: 'PUT',
        body: { fileId: p.id, folderId },
      });
    },
    [LOCODE_PROJECT_FILE_COMMAND_IDS.removeFile]: async (payload: unknown) => {
      const p = isPlainRecord(payload) ? payload : {};
      await readProjectFile(p.id);
      return getProjectFileClient().request(`/file/info/file/${encodeURIComponent(String(p.id))}`, {
        method: 'DELETE',
      });
    },
    [LOCODE_PROJECT_FILE_COMMAND_IDS.downloadUrl]: async (payload: unknown) => {
      const p = isPlainRecord(payload) ? payload : {};
      const client = getProjectFileClient();
      if (typeof p.filePath === 'string') {
        return client.createObjectUrl(projectFileBrowsePath(p.filePath), { cache: 'no-cache' });
      }
      if (p.kind === 'folder') {
        const folderId = assertProjectFolder(p.id);
        return client.createObjectUrl(`/file/download/folder/${encodeURIComponent(folderId)}`, {
          query: { latestOnly: p.latestOnly !== false },
          cache: 'no-cache',
        });
      }
      await readProjectFile(p.id);
      return client.createObjectUrl(`/file/download/file/${encodeURIComponent(String(p.id))}`);
    },
    [LOCODE_PROJECT_FILE_COMMAND_IDS.previewUrl]: async (payload: unknown) => {
      const p = isPlainRecord(payload) ? payload : {};
      if (typeof p.filePath === 'string') {
        return getProjectFileClient().createObjectUrl(projectFileBrowsePath(p.filePath), {
          cache: 'no-cache',
        });
      }
      await readProjectFile(p.id);
      return resolveLocodePreviewUrl(String(p.id));
    },
    [LOCODE_PROJECT_FILE_COMMAND_IDS.browseUrl]: (payload: unknown) => {
      const p = isPlainRecord(payload) ? payload : {};
      const value = typeof p.filePath === 'string' ? p.filePath : '';
      const path = projectFileBrowsePath(value);
      const resource = parseFileResourcePath(value, projectFileLibraryId)!;
      if (resource.folderPath !== 'static' && !resource.folderPath.startsWith('static/')) {
        throw shellError(() => shellText('messages.onlyFilesInThisProjectFileLibraryCanBeChanged'));
      }
      // Only public static references are persisted; authenticated previews use temporary Blob URLs.
      return resolveLocodeRequestUrl(path);
    },
    [LOCODE_PROJECT_FILE_COMMAND_IDS.detail]: (payload: unknown) => {
      const p = isPlainRecord(payload) ? payload : {};
      return readProjectFile(p.id);
    },
    [LOCODE_PROJECT_FILE_COMMAND_IDS.uploadZip]: async (payload: unknown) => {
      getProjectFileClient();
      const p = isPlainRecord(payload) ? payload : {};
      const folderId = assertProjectFolder(p.folderId);
      if (!(p.file instanceof Blob))
        throw shellError(() => shellText('messages.missingUploadFile'));
      const formData = new FormData();
      formData.append('file', p.file);
      return postLocodeFormData(
        '/file/upload/zip',
        {
          folderId,
          libraryId: projectFileLibraryId,
          applicationId: databaseHostApplicationId,
          topUnit: databaseHostTopUnit,
        },
        formData,
      );
    },
    [LOCODE_PROJECT_FILE_COMMAND_IDS.upload]: async (payload: unknown) => {
      getProjectFileClient();
      const p = isPlainRecord(payload) ? payload : {};
      if (
        (p.applicationId !== undefined && p.applicationId !== databaseHostApplicationId) ||
        (p.libraryId !== undefined && p.libraryId !== projectFileLibraryId) ||
        (p.topUnit !== undefined && p.topUnit !== databaseHostTopUnit)
      ) {
        throw shellError(() =>
          shellText('messages.filesCanBeUploadedOnlyToThisProjectFileLibrary'),
        );
      }
      if (!(p.file instanceof Blob))
        throw shellError(() => shellText('messages.missingUploadFile'));
      const file = p.file as Blob & { name?: string };
      const folderPathValue =
        typeof p.folderPath === 'string' ? p.folderPath.replace(/^\/+|\/+$/g, '') || '/' : '/';
      const folderId = p.folderId === undefined ? undefined : assertProjectFolder(p.folderId);
      const fileNameValue =
        typeof p.fileName === 'string' && p.fileName.trim()
          ? p.fileName
          : typeof file.name === 'string' && file.name.trim()
            ? file.name
            : 'upload.bin';
      const formData = new FormData();
      formData.append('file', file);
      return postLocodeFormData(
        '/file/upload/whole',
        {
          topUnit: databaseHostTopUnit,
          applicationId: databaseHostApplicationId,
          libraryId: projectFileLibraryId,
          folderPath: folderPathValue,
          ...(folderId ? { folderId } : {}),
          fileName: fileNameValue,
        },
        formData,
      );
    },

    // Dictionary
    'locode.dictionary.listCatalogOptions': async () => {
      if (!locodeDatabaseApiClient) return { options: [] };
      const payload = await locodeDatabaseApiClient.request('/res/dict', {
        query: { pageNo: 1, pageSize: -1 },
      });
      return normalizeDictionaryCatalogOptionsPayload(payload);
    },
    [LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.list]: (payload) => {
      if (!locodeDatabaseApiClient) {
        return { rows: [], total: 0 };
      }
      return locodeDatabaseApiClient.request('/res/dict', {
        query: buildLocodeDictionaryListRequestQuery(
          (payload ?? {}) as LocodeAdminDictionaryListParams,
        ),
      });
    },
    [LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.detail]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const catalogCode = encodeURIComponent(String(p.catalogCode ?? ''));
      return locodeDatabaseApiClient.request(`/res/dict/details/${catalogCode}`, {
        query: { topUnit: p.topUnit },
      });
    },
    [LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.create]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/res/dict', {
        method: 'POST',
        body: p.record ?? payload,
      });
    },
    [LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.update]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const catalogCode = encodeURIComponent(String(p.catalogCode ?? ''));
      return locodeDatabaseApiClient.request(`/res/dict/${catalogCode}`, {
        method: 'PUT',
        body: p.record ?? payload,
      });
    },
    [LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.delete]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const catalogCode = encodeURIComponent(String(p.catalogCode ?? ''));
      return locodeDatabaseApiClient.request(`/res/dict/${catalogCode}`, {
        method: 'DELETE',
      });
    },
    [LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.import]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const envelope = isPlainRecord(payload) ? payload : {};
      const record = pickCommandRecord(payload);
      const file = envelope.file;
      if (!(file instanceof Blob)) {
        throw shellError(() => shellText('messages.selectAnExcelFileToImport'));
      }
      const catalogCode = encodeURIComponent(
        pickCommandString(envelope, 'catalogCode') || pickCommandString(record, 'catalogCode'),
      );
      const topUnit =
        pickCommandString(envelope, 'topUnit') || pickCommandString(record, 'topUnit');
      const formData = new FormData();
      formData.append('file', file);
      return postLocodeFormData(`/res/dict/fromExcel/${catalogCode}`, { topUnit }, formData);
    },
    [LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.export]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return '';
      const envelope = isPlainRecord(payload) ? payload : {};
      const record = pickCommandRecord(payload);
      const catalogCode = encodeURIComponent(
        pickCommandString(envelope, 'catalogCode') || pickCommandString(record, 'catalogCode'),
      );
      const topUnit =
        pickCommandString(envelope, 'topUnit') || pickCommandString(record, 'topUnit');
      const query = new URLSearchParams({ topUnit }).toString();
      return locodeDatabaseApiClient.createObjectUrl(`/res/dict/toExcel/${catalogCode}?${query}`);
    },
    [LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.syncResources]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const record = pickCommandRecord(payload);
      return locodeDatabaseApiClient.request('/res/service', {
        query: {
          ...record,
          topUnit: pickCommandString(record, 'topUnit'),
          serviceType: pickCommandString(record, 'serviceType') || 'D',
          pageSize: -1,
        },
      });
    },
    [LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.syncTables]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const record = pickCommandRecord(payload);
      const resourceId =
        pickCommandString(record, 'resId') ||
        pickCommandString(record, 'serviceId') ||
        pickCommandString(record, 'resourceId');
      if (!resourceId) return { objList: [], pageDesc: { totalRows: 0 } };
      const encodedResourceId = encodeURIComponent(resourceId);
      const query = { topUnit: pickCommandString(record, 'topUnit') };
      return locodeDatabaseApiClient
        .request(`/res/meta/database/${encodedResourceId}`, { query })
        .catch(() =>
          locodeDatabaseApiClient.request(`/res/meta/tables/${encodedResourceId}`, { query }),
        );
    },
    [LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.syncFields]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const record = pickCommandRecord(payload);
      const tableId = pickCommandString(record, 'tableId');
      if (!tableId) return { objList: [], pageDesc: { totalRows: 0 } };
      return locodeDatabaseApiClient.request(`/res/meta/columns/${encodeURIComponent(tableId)}`, {
        query: {
          ...record,
          tableId,
          pageSize: -1,
        },
      });
    },
    [LOCODE_ADMIN_DICTIONARY_COMMAND_IDS.syncRows]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const record = pickCommandRecord(payload);
      const tableId = pickCommandString(record, 'tableId');
      if (!tableId) return { objList: [], pageDesc: { totalRows: 0 } };
      const sort = pickCommandString(record, 'sort');
      return locodeDatabaseApiClient.request(`/res/tableData/${encodeURIComponent(tableId)}/list`, {
        query: {
          pageSize: -1,
          order: pickCommandString(record, 'order') || 'asc',
          ...(sort ? { sort } : {}),
          ...parseDictionarySyncQuery(record.params),
          tableId,
        },
      });
    },

    // Database
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.list]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/res/service', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.detail]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/res/service/${encodeURIComponent(String(p.serviceId ?? ''))}`,
        { captureDatabaseGeneration: String(p.serviceId ?? '') },
      );
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.detailTable]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/res/table/${encodeURIComponent(String(p.tableId ?? ''))}`,
        { captureDatabaseGeneration: 'table-owner' },
      );
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.create]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/res/service', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.update]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/res/service', {
        method: 'PUT',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.delete]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/res/service/${encodeURIComponent(String(p.serviceId ?? ''))}`,
        { method: 'DELETE' },
      );
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.testConnection]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/res/service/testConnect', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.getSoapNamespace]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/res/service/soapnamespace', {
        query: { url: String(p.url ?? p.serviceUrl ?? '') },
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.previewTableSql]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return '';
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/res/table/${p.intent === 'publish' ? 'publish/sql' : 'sql'}/${encodeURIComponent(String(p.tableId ?? ''))}`,
        {
          query: { dbtype: String(p.dbtype ?? p.serviceType ?? '') },
        },
      );
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.queryMetaTables]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/res/meta/database/${encodeURIComponent(String(p.databaseId ?? p.serviceId ?? ''))}`,
        { captureDatabaseGeneration: String(p.databaseId ?? p.serviceId ?? '') },
      );
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.reverseSyncDatabase]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const tableNames = String(p.tableNames ?? '');
      if (tableNames) {
        return locodeDatabaseApiClient.request('/res/meta/syncTables', {
          method: 'POST',
          body: {
            databaseId: String(p.databaseId ?? p.serviceId ?? ''),
            tableNames,
          },
        });
      }
      return locodeDatabaseApiClient.request(
        `/res/meta/syncDatabase/${encodeURIComponent(String(p.databaseId ?? p.serviceId ?? ''))}`,
        { method: 'POST' },
      );
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.export]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return '';
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.createObjectUrl(
        `/res/service/${encodeURIComponent(String(p.serviceId ?? ''))}`,
      );
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.listTables]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const databaseId = String(p.databaseId ?? p.serviceId ?? '');
      return locodeDatabaseApiClient.request(`/res/table/list/${encodeURIComponent(databaseId)}`, {
        captureDatabaseGeneration: databaseId,
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.createTable]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/res/table', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.updateTable]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/res/table', {
        method: 'PUT',
        body: payload,
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.updateTableColumnsFromSql]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/res/table/updateFromSql', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.batchUpdateTableAttrs]: async (
      payload: unknown,
    ) => {
      if (!locodeDatabaseApiClient)
        throw shellError(() => shellText('messages.theDatabaseServiceIsUnavailable'));
      const p = payload as {
        databaseId: string;
        tableIds: string[];
        props: Record<string, unknown>;
      };
      if (!p.tableIds?.length || p.tableIds.length > 100)
        throw shellError(() => shellText('messages.select1To100Tables'));
      const metadata = await locodeDatabaseApiClient.request<
        Array<{ tableId: string; tableName: string }>
      >(`/res/meta/tables/${encodeURIComponent(p.databaseId)}`);
      const ids: string[] = [];
      for (const draftId of p.tableIds) {
        const draft = await locodeDatabaseApiClient.request<{
          serviceId: string;
          tableName: string;
        }>(`/res/table/${encodeURIComponent(draftId)}`);
        if (draft.serviceId !== p.databaseId)
          throw shellError(() => shellText('messages.theTableDoesNotBelongToThisDatabase'));
        const matches = adminMetadataList(metadata).filter(
          (table) => table.tableName.toUpperCase() === draft.tableName.toUpperCase(),
        );
        if (matches.length !== 1)
          throw shellError(() =>
            shellText('messages.tableParameterHasNoUniqueMetadataRecordReverseEngineerItFirst', {
              value1: draft.tableName,
            }),
          );
        ids.push(matches[0]!.tableId);
      }
      return locodeDatabaseApiClient.request('/res/meta/batchUpdateTable', {
        method: 'PUT',
        body: { tableIds: ids, props: p.props },
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.batchCreateTableColumn]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as { tableIds: string[]; props: Record<string, unknown> };
      if (!p.tableIds?.length) throw shellError(() => shellText('messages.selectATableFirst'));
      return locodeDatabaseApiClient.request('/res/table/batchCreateColumns', {
        method: 'POST',
        body: { tableIds: p.tableIds, columns: { columns: [p.props] } },
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.setTableField]: async (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const tableId = await resolveAdminMetadataId(locodeDatabaseApiClient, p);
      return locodeDatabaseApiClient.request(
        `/res/meta/column/${encodeURIComponent(tableId)}/${encodeURIComponent(String(p.columnName ?? ''))}`,
        {
          method: 'PUT',
          body: { ...p, tableId },
        },
      );
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.batchUpdateTableField]: async (
      payload: unknown,
    ) => {
      if (!locodeDatabaseApiClient)
        throw shellError(() => shellText('messages.theDatabaseServiceIsUnavailable'));
      const p = payload as {
        databaseId: string;
        tableIds: string[];
        props: Record<string, unknown>;
      };
      if (!p.tableIds?.length || p.tableIds.length > 100)
        throw shellError(() => shellText('messages.select1To100Tables'));
      const metadata = await locodeDatabaseApiClient.request<
        Array<{ tableId: string; tableName: string }>
      >(`/res/meta/tables/${encodeURIComponent(p.databaseId)}`);
      const ids: string[] = [];
      for (const draftId of p.tableIds) {
        const draft = await locodeDatabaseApiClient.request<{
          serviceId: string;
          tableName: string;
        }>(`/res/table/${encodeURIComponent(draftId)}`);
        if (draft.serviceId !== p.databaseId)
          throw shellError(() => shellText('messages.theTableDoesNotBelongToThisDatabase'));
        const matches = adminMetadataList(metadata).filter(
          (table) => table.tableName.toUpperCase() === draft.tableName.toUpperCase(),
        );
        if (matches.length !== 1)
          throw shellError(() =>
            shellText('messages.tableParameterHasNoUniqueMetadataRecordReverseEngineerItFirst', {
              value1: draft.tableName,
            }),
          );
        ids.push(matches[0]!.tableId);
      }
      return locodeDatabaseApiClient.request('/res/meta/batchUpdateColumn', {
        method: 'PUT',
        body: { tableIds: ids, props: p.props },
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.batchRemoveTableField]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as { tableIds: string[]; props: { columnName: string } };
      if (!p.tableIds?.length) throw shellError(() => shellText('messages.selectATableFirst'));
      return locodeDatabaseApiClient.request('/res/table/batchDeleteColumn', {
        method: 'PUT',
        body: { tableIds: p.tableIds, columnName: p.props.columnName },
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.getMetaTable]: async (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const tableId = await resolveAdminMetadataId(locodeDatabaseApiClient, p);
      return locodeDatabaseApiClient.request(`/res/meta/table/${encodeURIComponent(tableId)}`);
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.setMetaTable]: async (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const tableId = await resolveAdminMetadataId(locodeDatabaseApiClient, p);
      return locodeDatabaseApiClient.request(`/res/meta/table/${encodeURIComponent(tableId)}`, {
        method: 'PUT',
        body: { ...p, tableId },
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.listTableFields]: async (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const tableId = await resolveAdminMetadataId(locodeDatabaseApiClient, p);
      return locodeDatabaseApiClient.request(`/res/meta/columns/${encodeURIComponent(tableId)}`, {
        query: { ...p, tableId, pageSize: -1 },
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.listTableRelations]: async (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const tableId = await resolveAdminMetadataId(locodeDatabaseApiClient, p);
      return locodeDatabaseApiClient.request(`/res/meta/relations/${encodeURIComponent(tableId)}`, {
        query: { ...p, tableId, pageSize: -1 },
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.createTableRelation]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/res/meta/relation', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.updateTableRelation]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/res/meta/relation', {
        method: 'PUT',
        body: payload,
      });
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.deleteTableRelation]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/res/meta/relation/${encodeURIComponent(String(p.relationId ?? ''))}`,
        { method: 'DELETE' },
      );
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.deleteTable]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/res/table/${encodeURIComponent(String(p.tableId ?? ''))}`,
        { method: 'DELETE' },
      );
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.publishTable]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/res/table/publish/${encodeURIComponent(String(p.tableId ?? ''))}`,
        { method: 'POST', body: payload },
      );
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.revertTables]: (payload: unknown) => {
      if (!locodeDatabaseApiClient)
        throw shellError(() => shellText('messages.theDatabaseServiceIsUnavailable'));
      const input = payload as { targets: unknown[]; execute?: boolean };
      if (!input.targets?.length || input.targets.length > 100)
        throw shellError(() => shellText('messages.select1To100Tables'));
      return locodeDatabaseApiClient.request(
        input.execute ? '/res/table/revert' : '/res/table/revert/preview',
        { method: 'POST', body: { targets: input.targets } },
      );
    },
    [LOCODE_ADMIN_DATABASE_COMMAND_IDS_FROM_HOST.publishDatabase]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/res/table/publishDatabase/${encodeURIComponent(String(p.databaseId ?? p.serviceId ?? ''))}`,
        { method: 'POST', body: payload },
      );
    },

    // Unit
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.list]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/list/unit', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.detail]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const unitCode = encodeURIComponent(String(p.unitCode ?? ''));
      return locodeDatabaseApiClient.request(`/sys/org/unit/${unitCode}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.listUnitOptions]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/list/unit', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.create]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/unit', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.update]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/unit', {
        method: 'PUT',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.delete]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/org/unit/${p.unitCode}`, { method: 'DELETE' });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.listUnitUsers]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const unitCode = pickCommandCode(p, ['unitCode', 'unitId', 'code', 'id', 'value']);
      return locodeDatabaseApiClient.request(`/sys/org/unitUsers/${p.topUnit ?? ''}/${unitCode}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.addUnitUser]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/userUnit', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.updateUnitUser]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/userUnit', {
        method: 'PUT',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.deleteUnitUser]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/org/userUnit/${p.userUnitId}`, {
        method: 'DELETE',
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.listPendingUsers]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/applyList', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.inviteUser]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/inviteUser', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.cancelInvite]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/cancelInvite', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.listLdapDirectories]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [] };
      const p = payload as Record<string, unknown>;
      const topUnit = databaseHostTopUnit || String(p.topUnit ?? '');
      return locodeDatabaseApiClient.request(`/sys/user-directory/list/${topUnit}`, {
        query: { ...p, topUnit },
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.createLdapDirectory]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/user-directory', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.updateLdapDirectory]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/user-directory', {
        method: 'PUT',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.deleteLdapDirectory]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/user-directory/${p.directoryId ?? ''}`, {
        method: 'DELETE',
      });
    },
    [LOCODE_ADMIN_UNIT_COMMAND_IDS_FROM_HOST.syncLdapDirectory]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/ldap/sync/${p.id ?? p.directoryId ?? ''}`, {
        method: 'POST',
        body: p,
      });
    },

    // User
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.list]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/user', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.exactQueryUser]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/user/exactQueryUser', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.detail]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const userCode = encodeURIComponent(String(p.userCode ?? ''));
      return locodeDatabaseApiClient.request(`/sys/user/get/${userCode}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.create]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/user/create', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.update]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/sys/user/update?topUnit=${databaseHostTopUnit || String(p.topUnit ?? '')}`,
        {
          method: 'PUT',
          body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
        },
      );
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.delete]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/sys/user/remove/${databaseHostTopUnit || String(p.topUnit ?? '')}/${p.userCode ?? ''}`,
        {
          method: 'DELETE',
        },
      );
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.changeUserPassword]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const topUnit = databaseHostTopUnit || String(p.topUnit ?? '');
      return locodeDatabaseApiClient.request(`/sys/user/changeUserPassword?topUnit=${topUnit}`, {
        method: 'PUT',
        body: { ...p, topUnit },
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.listPendingUsers]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/applyList', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.acceptApply]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/acceptApply', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.rejectApply]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/rejectApply', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.cancelInvite]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/cancelInvite', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.listUserUnits]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const userCode = pickCommandCode(p, ['userCode', 'userId', 'code', 'id', 'value']);
      return locodeDatabaseApiClient.request(`/sys/org/userUnits/${p.topUnit ?? ''}/${userCode}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.addUserUnit]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/userUnit', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.updateUserUnit]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/userUnit', {
        method: 'PUT',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.deleteUserUnit]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/org/userUnit/${p.userUnitId}`, {
        method: 'DELETE',
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.listUserRoles]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const userCode = pickCommandCode(p, ['userCode', 'userId', 'code', 'id', 'value']);
      return locodeDatabaseApiClient.request(`/sys/power/userRole/${userCode}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.addUserRole]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/power/userRole', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.updateUserRole]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/power/userRole', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_USER_COMMAND_IDS_FROM_HOST.deleteUserRole]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/sys/power/userRole/${p.userCode ?? ''}/${p.roleCode ?? ''}`,
        { method: 'DELETE' },
      );
    },

    // Log
    [LOCODE_ADMIN_LOG_COMMAND_IDS_FROM_HOST.list]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/log', { query: p as Record<string, unknown> });
    },
    [LOCODE_ADMIN_LOG_COMMAND_IDS_FROM_HOST.detail]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const logId = encodeURIComponent(String(p.logId ?? ''));
      return locodeDatabaseApiClient.request(`/sys/log/${logId}`);
    },
    [LOCODE_ADMIN_LOG_COMMAND_IDS_FROM_HOST.delete]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/log/delete/${p.beginDate}`, {
        method: 'DELETE',
      });
    },

    // Calendar
    [LOCODE_ADMIN_CALENDAR_COMMAND_IDS_FROM_HOST.list]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/calendar/month/${p.topUnit ?? ''}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_CALENDAR_COMMAND_IDS_FROM_HOST.create]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/calendar/save', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_CALENDAR_COMMAND_IDS_FROM_HOST.update]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/calendar/save', {
        method: 'PUT',
        body: payload,
      });
    },
    [LOCODE_ADMIN_CALENDAR_COMMAND_IDS_FROM_HOST.delete]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/calendar/${p.topUnit}/${p.sCurDate}`, {
        method: 'DELETE',
      });
    },

    // DeptUnit
    [LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS_FROM_HOST.list]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/managedUnit', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS_FROM_HOST.detail]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const unitCode = pickCommandCode(p, ['unitCode', 'unitId', 'code', 'id', 'value']);
      return locodeDatabaseApiClient.request(`/sys/org/unit/${unitCode}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS_FROM_HOST.listUnitUsers]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const unitCode = pickCommandCode(p, ['unitCode', 'unitId', 'code', 'id', 'value']);
      return locodeDatabaseApiClient.request(`/sys/org/unitUsers/${p.topUnit ?? ''}/${unitCode}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS_FROM_HOST.create]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/unit', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS_FROM_HOST.update]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/unit', {
        method: 'PUT',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS_FROM_HOST.delete]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const unitCode = pickCommandCode(p, ['unitCode', 'unitId', 'code', 'id', 'value']);
      return locodeDatabaseApiClient.request(`/sys/org/unit/${unitCode}`, { method: 'DELETE' });
    },
    [LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS_FROM_HOST.addUnitUser]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/userUnit', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS_FROM_HOST.updateUnitUser]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/userUnit', {
        method: 'PUT',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS_FROM_HOST.deleteUnitUser]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/org/userUnit/${p.userUnitId}`, {
        method: 'DELETE',
      });
    },

    // DeptUser
    [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST.list]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/managedUnitUser', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST.detail]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const userCode = pickCommandCode(p, ['userCode', 'userId', 'code', 'id', 'value']);
      return locodeDatabaseApiClient.request(`/sys/user/get/${userCode}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST.listUserUnits]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const userCode = pickCommandCode(p, ['userCode', 'userId', 'code', 'id', 'value']);
      return locodeDatabaseApiClient.request(`/sys/org/userUnits/${p.topUnit ?? ''}/${userCode}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST.listUserRoles]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const userCode = pickCommandCode(p, ['userCode', 'userId', 'code', 'id', 'value']);
      return locodeDatabaseApiClient.request(`/sys/power/userRole/${userCode}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST.create]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/user/create', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST.update]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/sys/user/update?topUnit=${databaseHostTopUnit || String(p.topUnit ?? '')}`,
        {
          method: 'PUT',
          body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
        },
      );
    },
    [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST.delete]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const userCode = pickCommandCode(p, ['userCode', 'userId', 'code', 'id', 'value']);
      return locodeDatabaseApiClient.request(
        `/sys/user/remove/${databaseHostTopUnit || String(p.topUnit ?? '')}/${userCode}`,
        {
          method: 'DELETE',
        },
      );
    },
    [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST.addUserUnit]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/userUnit', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST.updateUserUnit]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/org/userUnit', {
        method: 'PUT',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST.deleteUserUnit]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/org/userUnit/${p.userUnitId}`, {
        method: 'DELETE',
      });
    },
    [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST.addUserRole]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/power/userRole', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST.updateUserRole]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/power/userRole', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS_FROM_HOST.deleteUserRole]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/sys/power/userRole/${p.userCode ?? ''}/${p.roleCode ?? ''}`,
        {
          method: 'DELETE',
        },
      );
    },

    // Tenant
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.list]: async (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const result = (await locodeDatabaseApiClient.request('/sys/tenant/list', {
        query: p as Record<string, unknown>,
      })) as Record<string, unknown>;
      const rows = Array.isArray(result.rows)
        ? result.rows
        : Array.isArray(result.objList)
          ? result.objList
          : [];
      const withLogoPreview = await Promise.all(rows.map((row) => attachLogoPreviewUrl(row)));
      if (Array.isArray(result.rows)) {
        return { ...result, rows: withLogoPreview };
      }
      if (Array.isArray(result.objList)) {
        return { ...result, objList: withLogoPreview };
      }
      return result;
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.get]: async (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const result = await locodeDatabaseApiClient.request(`/sys/tenant/${p.topUnit ?? ''}`);
      return await attachLogoPreviewUrl(result);
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.listModels]: (payload: unknown) => {
      return locodeDatabaseApiClient!.request(modelSettingsPath(payload as ModelSettingsTarget));
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.saveModel]: (payload: unknown) => {
      const { topUnit, scope, provider, ...body } = payload as Record<string, unknown> &
        ModelSettingsTarget & {
          provider: string;
        };
      return locodeDatabaseApiClient!.request(
        `${modelSettingsPath({ topUnit, scope })}/${encodeURIComponent(provider)}`,
        { method: 'PUT', body },
      );
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.deleteModel]: (payload: unknown) => {
      const target = payload as ModelSettingsTarget & { provider: string };
      return locodeDatabaseApiClient!.request(
        `${modelSettingsPath(target)}/${encodeURIComponent(target.provider)}`,
        { method: 'DELETE' },
      );
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.setDefaultModelProvider]: (payload: unknown) => {
      const target = payload as ModelSettingsTarget & {
        provider: string;
        enabled: boolean;
      };
      return locodeDatabaseApiClient!.request(
        `${modelSettingsPath(target)}/${encodeURIComponent(target.provider)}/default?enabled=${target.enabled}`,
        { method: 'PUT' },
      );
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.discoverModels]: (payload: unknown) =>
      requestTenantModelAction('discover', payload),
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.testModel]: (payload: unknown) =>
      requestTenantModelAction('test', payload),
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.stat]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/tenant/stat/${p.topUnit ?? ''}`);
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.create]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/tenant', { method: 'POST', body: payload });
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.update]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/tenant', { method: 'PUT', body: payload });
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.delete]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/tenant/blankOut', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.listAdmins]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return [];
      const p = payload as Record<string, unknown>;
      const pageNo = typeof p.pageNo === 'number' ? p.pageNo : undefined;
      const pageSize = typeof p.pageSize === 'number' ? p.pageSize : undefined;
      return locodeDatabaseApiClient.request(`/sys/tenant/admin/${p.topUnit ?? ''}`, {
        query: {
          ...(pageNo !== undefined ? { pageNo } : {}),
          ...(pageSize !== undefined ? { pageSize } : {}),
        },
      });
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.setAdmin]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/tenant/admin', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.removeAdmin]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/sys/tenant/admin/${p.topUnit ?? ''}/${p.userCode ?? ''}`,
        { method: 'DELETE' },
      );
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.transferOwner]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/tenant/transferOwner', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_TENANT_COMMAND_IDS_FROM_HOST.configQuota]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/tenant/configResources', {
        method: 'POST',
        body: payload,
      });
    },

    // Authorization
    [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST.list]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return [];
      const p = payload as Record<string, unknown>;
      const topUnit = databaseHostTopUnit || String(p.topUnit ?? '');
      const query = { ...p };
      delete query.topUnit;
      return locodeDatabaseApiClient.request(`/sys/power/topUnitRole/${topUnit}`, {
        query,
      });
    },
    [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST.detail]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/power/role/${p.roleCode ?? ''}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST.create]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = isPlainRecord(payload) ? payload : {};
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Strip caller generation maps from the submitted role body.
      const { expectedGeneration, expectedGenerations, ...body } = p;
      return locodeDatabaseApiClient.request('/sys/power/role', {
        method: 'POST',
        ...(body.roleType === 'S' ? { headers: projectWriteHeaders(expectedGeneration) } : {}),
        body,
      });
    },
    [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST.update]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = isPlainRecord(payload) ? payload : {};
      const { expectedGeneration, expectedGenerations, ...body } = p;
      return locodeDatabaseApiClient.request('/sys/power/role', {
        method: 'PUT',
        body,
        headers:
          body.roleType === 'S'
            ? projectWriteHeaders(expectedGeneration)
            : projectSharedWriteHeaders(expectedGenerations),
      });
    },
    [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST.delete]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/power/role/${p.roleCode}`, {
        method: 'DELETE',
        headers:
          p.roleType === 'S'
            ? projectWriteHeaders(p.expectedGeneration)
            : projectSharedWriteHeaders(p.expectedGenerations),
      });
    },
    [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST.listRoleUsers]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return [];
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/power/roleUser/${p.roleCode ?? ''}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST.addRoleUser]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/power/userRole', {
        method: 'POST',
        body: { ...p, topUnit: databaseHostTopUnit || String(p.topUnit ?? '') },
      });
    },
    [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST.removeRoleUser]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/sys/power/userRole/${p.userCode ?? ''}/${p.roleCode ?? ''}`,
        { method: 'DELETE' },
      );
    },
    [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST.listRolePowers]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return [];
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/sys/power/rolePower/${p.roleCode ?? ''}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST.addRolePower]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const { expectedGeneration, ...body } = p;
      const topUnit = databaseHostTopUnit || String(p.topUnit ?? '');
      return locodeDatabaseApiClient.request('/sys/power/rolePower', {
        method: 'POST',
        headers: projectWriteHeaders(expectedGeneration),
        ...(topUnit ? { query: { topUnit } } : {}),
        body: topUnit ? { ...body, topUnit } : body,
      });
    },
    [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST.removeRolePower]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const topUnit = databaseHostTopUnit || String(p.topUnit ?? '');
      return locodeDatabaseApiClient.request(
        `/sys/power/rolePower/${encodeURIComponent(String(p.roleCode ?? ''))}/${encodeURIComponent(String(p.powerType ?? ''))}/${encodeURIComponent(String(p.optApiId ?? ''))}`,
        {
          method: 'DELETE',
          headers: projectWriteHeaders(p.expectedGeneration),
          ...(topUnit ? { query: { topUnit } } : {}),
        },
      );
    },
    [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST.syncRoleApiPowers]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const roleCode = encodeURIComponent(String(p.roleCode ?? ''));
      const applicationId = encodeURIComponent(String(p.applicationId ?? ''));
      return locodeDatabaseApiClient.request(
        `/sys/power/rolePower/${roleCode}/application/${applicationId}`,
        {
          method: 'PUT',
          headers: projectWriteHeaders(p.expectedGeneration),
          body: {
            managedApiIds: p.managedApiIds,
            managedModuleIds: p.managedModuleIds,
            powers: p.powers,
            expectedFingerprint: p.expectedFingerprint,
          },
        },
      );
    },
    [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS_FROM_HOST.listPermissionTree]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return [];
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/dde/info/apiTree/${encodeURIComponent(String(p.topUnit ?? ''))}`,
      );
    },

    // Apk
    [LOCODE_ADMIN_APK_COMMAND_IDS_FROM_HOST.list]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/app/apk/list/${p.topUnit ?? ''}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_APK_COMMAND_IDS_FROM_HOST.create]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/app/apk', { method: 'POST', body: payload });
    },
    [LOCODE_ADMIN_APK_COMMAND_IDS_FROM_HOST.update]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/app/apk', { method: 'PUT', body: payload });
    },
    [LOCODE_ADMIN_APK_COMMAND_IDS_FROM_HOST.delete]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/app/apk/${p.id}`, { method: 'DELETE' });
    },
    [LOCODE_ADMIN_APK_COMMAND_IDS_FROM_HOST.uploadApk]: async (payload: unknown) => {
      const p = payload as Record<string, unknown>;
      const file = p.file;
      if (!(file instanceof Blob)) {
        throw shellError(() => shellText('messages.selectAnInstallationPackageToUpload'));
      }
      const topUnitValue =
        typeof p.topUnit === 'string' && p.topUnit.trim() ? p.topUnit.trim() : databaseHostTopUnit;
      const applicationIdValue =
        typeof p.applicationId === 'string' && p.applicationId.trim()
          ? p.applicationId.trim()
          : databaseHostApplicationId;
      const fileNameValue =
        typeof p.fileName === 'string' && p.fileName.trim()
          ? p.fileName.trim()
          : typeof (file as Blob & { name?: string }).name === 'string' &&
              String((file as Blob & { name?: string }).name).trim()
            ? String((file as Blob & { name?: string }).name).trim()
            : 'upload.apk';
      const formData = new FormData();
      formData.append('file', file);
      return postLocodeFormData(
        '/file/upload/whole',
        {
          topUnit: topUnitValue,
          applicationId: applicationIdValue,
          libraryId: applicationIdValue,
          folderPath: 'static',
          fileName: fileNameValue,
        },
        formData,
      );
    },
    [LOCODE_ADMIN_APK_COMMAND_IDS_FROM_HOST.downloadApk]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return '';
      const p = payload as Record<string, unknown>;
      const fileId = String(p.fileId ?? p.apkFileId ?? '');
      return fileId ? locodeDatabaseApiClient.createObjectUrl(`/file/download/file/${fileId}`) : '';
    },

    // Application
    [APP_SETTINGS_GIT_COMMAND_IDS.readConfig]: (payload: unknown) => {
      if (!locodeDatabaseApiClient)
        throw shellError(() => shellText('messages.theHostIsNotConnectedToThePlatformApi'));
      const record = isPlainRecord(payload) ? payload : {};
      const applicationId = encodeURIComponent(requireApplicationId(record));
      return locodeDatabaseApiClient.request(`/app/git/${applicationId}/config`, {
        cache: 'no-store',
      });
    },
    [APP_SETTINGS_GIT_COMMAND_IDS.saveConfig]: (payload: unknown) => {
      if (!locodeDatabaseApiClient)
        throw shellError(() => shellText('messages.theHostIsNotConnectedToThePlatformApi'));
      const record = isPlainRecord(payload) ? payload : {};
      const applicationId = encodeURIComponent(requireApplicationId(record));
      return locodeDatabaseApiClient.request(`/app/git/${applicationId}/config`, {
        method: 'PUT',
        body: gitConfigurationUpdate(record),
      });
    },
    [APP_SETTINGS_GIT_COMMAND_IDS.testConnection]: (payload: unknown) => {
      if (!locodeDatabaseApiClient)
        throw shellError(() => shellText('messages.theHostIsNotConnectedToThePlatformApi'));
      const record = isPlainRecord(payload) ? payload : {};
      const applicationId = encodeURIComponent(requireApplicationId(record));
      return locodeDatabaseApiClient.request(`/app/git/${applicationId}/connection-tests`, {
        method: 'POST',
        timeoutMs: 60_000,
      });
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.list]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient
        .request('/app/info', {
          query: p as Record<string, unknown>,
        })
        .then((result) => {
          const response = result as Record<string, unknown>;
          const rows = Array.isArray(response?.rows)
            ? response.rows
            : Array.isArray(response?.objList)
              ? response.objList
              : [];
          const withLogoPreview = rows.map((row) => {
            if (!row || typeof row !== 'object' || Array.isArray(row)) {
              return row;
            }
            const record = row as Record<string, unknown>;
            const logoFileId = typeof record.logoFileId === 'string' ? record.logoFileId : '';
            return {
              ...record,
              logoPreviewUrl: logoFileId
                ? `${resolveLocodeApiPrefix()}/file/download/preview/${encodeURIComponent(logoFileId)}`
                : '',
            };
          });
          if (Array.isArray(response?.rows)) {
            return { ...response, rows: withLogoPreview };
          }
          if (Array.isArray(response?.objList)) {
            return { ...response, objList: withLogoPreview };
          }
          return result;
        });
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.create]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/app/info', { method: 'POST', body: payload });
    },
    ['locode.admin.application.createLocalDatabase']: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const applicationId = encodeURIComponent(String(p.applicationId ?? ''));
      const { expectedGeneration, ...body } = p;
      return locodeDatabaseApiClient.request(`/res/service/createH2/${applicationId}`, {
        method: 'POST',
        headers: projectWriteHeaders(expectedGeneration),
        body,
      });
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.set]: async (payload: unknown) => {
      if (!locodeDatabaseApiClient)
        throw shellError(() => shellText('messages.theHostIsNotConnectedToThePlatformApi'));
      const result = await locodeDatabaseApiClient.request('/app/info', {
        method: 'PUT',
        headers: projectWriteHeaders(isPlainRecord(payload) ? payload.generation : undefined),
        body: applicationSettingsUpdate(payload),
      });
      return attachLogoPreviewUrl(result);
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.remove]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const applicationId = encodeURIComponent(String(p.applicationId ?? ''));
      return locodeDatabaseApiClient.request(`/app/info/${applicationId}`, {
        method: 'DELETE',
        query: {
          confirmApplicationId: String(p.confirmApplicationId ?? ''),
          confirmAppName: String(p.confirmAppName ?? ''),
        },
      });
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.deletePreview]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const applicationId = encodeURIComponent(String(p.applicationId ?? ''));
      return locodeDatabaseApiClient.request(`/app/info/${applicationId}/statistics`);
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.detail]: async (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const applicationId = encodeURIComponent(String(p.applicationId ?? ''));
      const detailResult = await locodeDatabaseApiClient.request(
        `/app/info/detail/${applicationId}`,
      );
      let managerResult: unknown;
      try {
        managerResult = await locodeDatabaseApiClient.request(`/app/info/manager/${applicationId}`);
      } catch {
        managerResult = {};
      }
      const mergedResult =
        isPlainRecord(detailResult) || isPlainRecord(managerResult)
          ? {
              ...(isPlainRecord(detailResult) ? detailResult : {}),
              ...(isPlainRecord(managerResult) ? managerResult : {}),
            }
          : detailResult;
      return attachLogoPreviewUrl(mergedResult);
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.preview]: (payload: unknown) => {
      const p = payload as Record<string, unknown>;
      const applicationId = String(p.applicationId ?? '');
      const token = getAccessToken();
      const topUnit =
        typeof p.topUnit === 'string' && p.topUnit.trim() ? p.topUnit.trim() : databaseHostTopUnit;
      return {
        url: buildApplicationRuntimeEntryUrl(applicationId, {
          ...(token ? { token } : {}),
          ...(topUnit ? { unit: topUnit } : {}),
        }),
      };
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.openIde]: (payload: unknown) => {
      const p = payload as Record<string, unknown>;
      const applicationId = String(p.applicationId ?? '');
      return { url: buildOpenIdeUrl(applicationId) };
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.openDocuments]: (payload: unknown) => {
      const p = payload as Record<string, unknown>;
      const applicationId = String(p.applicationId ?? '');
      const topUnit = typeof p.topUnit === 'string' ? p.topUnit : undefined;
      return {
        url: buildApplicationDocumentsEntryUrl(applicationId, { topUnit }),
      };
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.changeManager]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/app/info/chgPM/${encodeURIComponent(String(p.applicationId ?? ''))}`,
        { method: 'PUT', body: payload },
      );
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.listServices]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const applicationId = encodeURIComponent(String(p.applicationId ?? ''));
      return locodeDatabaseApiClient.request(`/app/info/resources/services/${applicationId}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.resourceState]: (payload: unknown) => {
      if (!locodeDatabaseApiClient)
        throw shellError(() => shellText('messages.theHostIsNotConnectedToThePlatformApi'));
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(
        `/app/info/resources/${encodeURIComponent(String(p.applicationId ?? ''))}/state`,
      );
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.listDictionaries]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const applicationId = encodeURIComponent(String(p.applicationId ?? ''));
      return locodeDatabaseApiClient.request(`/app/info/resources/dictionaries/${applicationId}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.listRules]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const applicationId = encodeURIComponent(String(p.applicationId ?? ''));
      return locodeDatabaseApiClient.request(`/app/info/resources/checkRules/${applicationId}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.listFormulas]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const applicationId = encodeURIComponent(String(p.applicationId ?? ''));
      return locodeDatabaseApiClient.request(`/app/info/resources/roleFormulas/${applicationId}`, {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.listResourceOptions]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/res/service', {
        query: { ...p, pageSize: -1 },
      });
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.listDictionaryOptions]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { rows: [], total: 0 };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/res/dict', {
        query: { ...p, pageSize: -1 },
      });
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.uploadLogo]: async (payload: unknown) => {
      const p = payload as Record<string, unknown>;
      const rawFile = p.file;
      if (!(rawFile instanceof File)) {
        throw shellError(() => shellText('messages.missingUploadFile'));
      }
      const formData = new FormData();
      formData.append('file', rawFile);
      const topUnitValue =
        typeof p.topUnit === 'string' && p.topUnit.trim() ? p.topUnit.trim() : databaseHostTopUnit;
      const applicationIdValue =
        typeof p.applicationId === 'string' && p.applicationId.trim()
          ? p.applicationId.trim()
          : 'locode';
      const fileNameValue =
        typeof p.fileName === 'string' && p.fileName.trim() ? p.fileName.trim() : rawFile.name;
      const result = await postLocodeFormData(
        '/file/upload/whole',
        {
          topUnit: topUnitValue,
          applicationId: applicationIdValue,
          libraryId: 'locode',
          folderPath: 'static',
          fileName: fileNameValue,
        },
        formData,
      );
      const record = isPlainRecord(result) ? result : {};
      const fileId =
        typeof record.fileId === 'string' && record.fileId.trim() ? record.fileId.trim() : '';
      return {
        ...record,
        fileId,
        previewUrl: await resolveLocodePreviewUrl(fileId),
      };
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.addDispense]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const { expectedGeneration, ...body } = isPlainRecord(payload) ? payload : {};
      return locodeDatabaseApiClient.request('/app/info/resources', {
        method: 'POST',
        headers: projectWriteHeaders(expectedGeneration),
        body,
      });
    },
    [LOCODE_ADMIN_APPLICATION_COMMAND_IDS_FROM_HOST.removeDispense]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const applicationId = encodeURIComponent(String(p.applicationId ?? ''));
      const resourceId = encodeURIComponent(String(p.resourceId ?? ''));
      return locodeDatabaseApiClient.request(`/app/info/resources/${applicationId}/${resourceId}`, {
        method: 'DELETE',
        headers: projectWriteHeaders(p.expectedGeneration),
      });
    },
    // Personal
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.getProfile]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const userCode = String(p.userCode ?? '');
      return locodeDatabaseApiClient
        .request('/sys/auth/currentUser', {
          ...(userCode ? { query: { userCode } } : {}),
        })
        .then((result) => {
          const record = isPlainRecord(result) ? result : {};
          if (typeof record.userCode === 'string' && record.userCode) {
            window.dispatchEvent(
              new CustomEvent(LOCODE_USER_PROFILE_UPDATED_EVENT, { detail: record }),
            );
          }

          const avatarImage =
            typeof record.avatarImage === 'string' && record.avatarImage.trim()
              ? record.avatarImage.trim()
              : '';
          return {
            ...record,
            userInfo: record,
            avatarPreviewUrl: avatarImage
              ? `${resolveLocodeApiPrefix()}/file/download/preview/${encodeURIComponent(avatarImage)}`
              : '',
          };
        });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.uploadAvatar]: async (payload: unknown) => {
      const p = payload as Record<string, unknown>;
      const rawFile = p.file;
      if (!(rawFile instanceof File)) {
        throw shellError(() => shellText('messages.missingUploadFile'));
      }
      const formData = new FormData();
      formData.append('file', rawFile);
      const topUnitValue =
        typeof p.topUnit === 'string' && p.topUnit.trim() ? p.topUnit.trim() : databaseHostTopUnit;
      const fileNameValue =
        typeof p.fileName === 'string' && p.fileName.trim() ? p.fileName.trim() : rawFile.name;
      const result = await postLocodeFormData(
        '/file/upload/whole',
        {
          topUnit: topUnitValue,
          applicationId: 'locode',
          libraryId: 'locode',
          folderPath: 'avatar',
          fileName: fileNameValue,
        },
        formData,
      );
      const record = isPlainRecord(result) ? result : {};
      const fileId =
        typeof record.fileId === 'string' && record.fileId.trim() ? record.fileId.trim() : '';
      return {
        ...record,
        fileId,
        previewUrl: fileId
          ? `${resolveLocodeApiPrefix()}/file/download/preview/${encodeURIComponent(fileId)}`
          : '',
      };
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.loadVerifyCaptcha]: async () => {
      if (!locodeDatabaseApiClient) {
        return { captchaUrl: '' };
      }
      const captchaUrl = await locodeDatabaseApiClient.createObjectUrl(
        `/sys/auth/captcha?rand=${Math.random()}`,
      );
      return { captchaUrl };
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.sendVerifyCode]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/auth/sendVerifyCode', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.updateSelf]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/person/updateSelf', {
        method: 'PUT',
        body: payload,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.changePhone]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/person/changePhone', {
        method: 'PUT',
        body: payload,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.changeEmail]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/person/changeEmail', {
        method: 'PUT',
        body: payload,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.changeLoginName]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/person/changeLoginName', {
        method: 'PUT',
        body: payload,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.changePassword]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/person/changePassword', {
        method: 'PUT',
        body: payload,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.blankOutAccount]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/person/blankOut', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.loginInfos]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/person/loginInfos', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.cancelAutoLogin]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/person/closeAutoLogin', {
        method: 'PUT',
        body: payload,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.deleteLoginInfo]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const loginSource = encodeURIComponent(String(p.loginSource ?? ''));
      return locodeDatabaseApiClient.request(`/sys/person/loginInfo/${loginSource}`, {
        method: 'DELETE',
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.canCreateTenant]: () => {
      if (!locodeDatabaseApiClient) return false;
      return locodeDatabaseApiClient.request('/sys/person/canCreateTenant');
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.createTenant]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/person/createTenant', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.listTenants]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const mode = String(p.mode ?? 'O');
      const query = { ...p };
      delete query.mode;
      if (mode === 'O') {
        return locodeDatabaseApiClient.request('/sys/auth/userTenants');
      }
      return locodeDatabaseApiClient.request('/sys/person/applyList', {
        query,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.listAvailableTenants]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/tenant/listTopUnit', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.quitTenant]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/sys/person/exitTenant', {
        method: 'DELETE',
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.cancelJoinTenant]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/person/cancelJoinTenant', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.applyJoinTenant]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/person/applyJoinTenant', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.acceptTenant]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/person/acceptTenant', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_PERSONAL_COMMAND_IDS_FROM_HOST.rejectTenant]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/sys/person/rejectTenant', {
        method: 'POST',
        body: payload,
      });
    },

    // Rule
    [LOCODE_ADMIN_RULE_COMMAND_IDS_FROM_HOST.list]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/res/check/list', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_RULE_COMMAND_IDS_FROM_HOST.listAll]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/res/check/listAll', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_RULE_COMMAND_IDS_FROM_HOST.detail]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/res/check/${encodeURIComponent(String(p.ruleId))}`);
    },
    [LOCODE_ADMIN_RULE_COMMAND_IDS_FROM_HOST.create]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/res/check', { method: 'POST', body: payload });
    },
    [LOCODE_ADMIN_RULE_COMMAND_IDS_FROM_HOST.update]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/res/check', { method: 'PUT', body: payload });
    },
    [LOCODE_ADMIN_RULE_COMMAND_IDS_FROM_HOST.delete]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/res/check/${p.ruleId}`, { method: 'DELETE' });
    },

    // Formula
    [LOCODE_ADMIN_FORMULA_COMMAND_IDS_FROM_HOST.list]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request('/res/roleFormula', {
        query: p as Record<string, unknown>,
      });
    },
    [LOCODE_ADMIN_FORMULA_COMMAND_IDS_FROM_HOST.create]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/res/roleFormula', {
        method: 'POST',
        body: payload,
      });
    },
    [LOCODE_ADMIN_FORMULA_COMMAND_IDS_FROM_HOST.update]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      return locodeDatabaseApiClient.request('/res/roleFormula', {
        method: 'PUT',
        body: payload,
      });
    },
    [LOCODE_ADMIN_FORMULA_COMMAND_IDS_FROM_HOST.delete]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      return locodeDatabaseApiClient.request(`/res/roleFormula/${p.formulaCode}`, {
        method: 'DELETE',
      });
    },

    // Project members
    [MEMBER_COMMAND_IDS.list]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
      const p = payload as Record<string, unknown>;
      const applicationId =
        pickCommandString(p, 'applicationId') ||
        databaseHostApplicationId ||
        pickCommandString(p, 'groupId');
      if (!applicationId) return { objList: [], pageDesc: { totalRows: 0 } };
      const topUnit = databaseHostTopUnit || pickCommandString(p, 'topUnit');
      return locodeDatabaseApiClient.request(`/sys/group/${encodeURIComponent(applicationId)}`, {
        query: {
          topUnit,
          groupId: applicationId,
          pageSize: -1,
        },
      });
    },
    [MEMBER_COMMAND_IDS.add]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const applicationId =
        pickCommandString(p, 'applicationId') ||
        databaseHostApplicationId ||
        pickCommandString(p, 'groupId');
      if (!applicationId) {
        throw shellError(() => shellText('messages.missingApplicationId'));
      }
      const userCode = pickCommandString(p, 'userCode');
      if (!userCode) {
        throw shellError(() => shellText('messages.missingMemberAccount'));
      }
      return locodeDatabaseApiClient.request('/sys/group', {
        method: 'POST',
        body: {
          ...p,
          topUnit: databaseHostTopUnit || pickCommandString(p, 'topUnit'),
          groupId: applicationId,
          userCode,
          roleCode: pickCommandString(p, 'roleCode') || 'developer',
        },
      });
    },
    [MEMBER_COMMAND_IDS.remove]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const applicationId =
        pickCommandString(p, 'applicationId') ||
        databaseHostApplicationId ||
        pickCommandString(p, 'groupId');
      const userCode = pickCommandString(p, 'userCode');
      if (!applicationId || !userCode) {
        throw shellError(() => shellText('messages.missingApplicationIdOrMemberAccount'));
      }
      return locodeDatabaseApiClient.request(
        `/sys/group/${encodeURIComponent(applicationId)}/${encodeURIComponent(userCode)}`,
        {
          method: 'DELETE',
          query: {
            topUnit: databaseHostTopUnit || pickCommandString(p, 'topUnit'),
            groupId: applicationId,
            userCode,
          },
        },
      );
    },
    [MEMBER_COMMAND_IDS.removeGroupMember]: (payload: unknown) => {
      if (!locodeDatabaseApiClient) return {};
      const p = payload as Record<string, unknown>;
      const groupId = pickCommandString(p, 'groupId');
      const userCode = pickCommandString(p, 'userCode');
      if (!groupId || !userCode) {
        throw shellError(() => shellText('messages.missingGroupIdOrMemberAccount'));
      }
      return locodeDatabaseApiClient.request(
        `/im/group/${encodeURIComponent(groupId)}/members/${encodeURIComponent(userCode)}`,
        {
          method: 'DELETE',
          query: {
            topUnit: databaseHostTopUnit || pickCommandString(p, 'topUnit'),
            groupId,
            userCode,
          },
        },
      );
    },
    ...((locodeDatabaseApi && locodeDatabaseCommandContext
      ? {
          'locode.database.listFieldTypeLabels': () =>
            listLocodeDatabaseFieldTypeLabels(locodeDatabaseCommandContext, locodeDatabaseApi),
          'locode.database.listResources': () =>
            listLocodeDatabaseResourceList(locodeDatabaseCommandContext, locodeDatabaseApi),
          'locode.database.listTableDesignDocuments': () =>
            listLocodeTableDesignDocumentList(locodeDatabaseCommandContext, locodeDatabaseApi),
          'locode.database.createTableDesignDocument': (payload: unknown) =>
            createLocodeTableDesignDocumentEntry(
              locodeDatabaseCommandContext,
              (payload ?? {}) as { docName: string; parentId?: string | null },
            ),
          'locode.database.deleteTableDesignDocument': (payload: unknown) =>
            deleteLocodeTableDesignDocumentEntry(
              locodeDatabaseCommandContext,
              (payload ?? {}) as { docId: string },
            ),
          'locode.database.openTableDesignDocument': (payload: unknown) =>
            openLocodeTableDesignDocumentDraft(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as { docId: string; openTab?: boolean },
            ),
          'locode.database.openTableDesignNode': (payload: unknown) =>
            openLocodeTableDesignNode(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as { docId: string; openTab?: boolean },
            ),
          'locode.database.createResource': (payload: unknown) =>
            createLocodeDatabaseResourceEntry(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as DatabaseResourceCreateInput,
            ),
          'locode.database.listBoundResourceOptions': () =>
            listLocodeBoundDatabaseResourceOptions(locodeDatabaseCommandContext, locodeDatabaseApi),
          'locode.database.listMetadataTableOptions': (payload: unknown) =>
            listLocodeDatabaseMetadataTableOptions(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as { resourceId?: string },
            ),
          'locode.database.getMetadataTableSchema': (payload: unknown) =>
            getLocodeDatabaseMetadataTableSchema(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as { tableId: string; resourceId?: string },
            ),
          'locode.database.getResourceDetail': (payload: unknown) =>
            getLocodeDatabaseResourceDetail(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as { resourceId: string },
            ),
          'locode.database.testResourceConnection': (payload: unknown) =>
            testLocodeDatabaseResourceConnection(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as DatabaseResourceCreateInput,
            ),
          'locode.database.updateResource': (payload: unknown) =>
            updateLocodeDatabaseResource(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as DatabaseResourceUpdateInput,
            ),
          'locode.database.openResourceDraft': (payload: unknown) =>
            openLocodeDatabaseResourceDraft(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseResourceDraftOpenInput,
            ),
          'locode.database.enqueueDiffScan': (payload: unknown) =>
            enqueueLocodeDatabaseDiffScan(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseDiffScanEnqueueInput,
            ),
          'locode.database.refreshTables': (payload: unknown) =>
            refreshLocodeDatabaseTables(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as DatabaseTablesRefreshInput,
            ),
          'locode.database.readCachedSchemaBundle': (payload: unknown) =>
            readCachedLocodeDatabaseSchemaBundle(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseSchemaBundleReadInput,
            ),
          'locode.database.persistProjectionPositions': (payload: unknown) =>
            persistLocodeDatabaseSchemaProjectionPositions(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseSchemaProjectionPositionPersistInput,
            ),
          'locode.database.persistTableDesign': (payload: unknown) =>
            persistLocodeDatabaseResourceTableDesign(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseResourceTableDesignPersistInput,
            ),
          'locode.database.createDraftTable': (payload: unknown) =>
            createLocodeDatabaseDraftTable(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseDraftTableCreateInput,
            ),
          'locode.database.previewTableDeletion': (payload: unknown) =>
            previewLocodeTableDeletion(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as DatabaseTableRemovalInput,
            ),
          'locode.database.deleteTableDefinition': (payload: unknown) =>
            deleteLocodeTableDefinition(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as DatabaseTableRemovalInput,
            ),
          'locode.database.saveDraftTableColumns': (payload: unknown) =>
            saveLocodeDatabaseDraftTableColumns(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseDraftTableColumnsSaveInput,
            ),
          'locode.database.updateMetadataColumn': (payload: unknown) =>
            updateLocodeDatabaseMetadataColumnBehavior(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseMetadataColumnBehaviorUpdateInput,
            ),
          'locode.database.saveTableProperties': (payload: unknown) =>
            saveLocodeDatabaseTableProperties(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as DatabaseTablePropertiesSaveInput,
            ),
          'locode.database.saveMetadataRelation': (payload: unknown) =>
            saveLocodeDatabaseMetadataRelation(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseMetadataRelationSaveInput,
            ),
          'locode.database.batchPatch': (payload: unknown) =>
            batchPatchLocodeDatabaseTables(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as DatabaseTableBatchInput,
            ),
          'locode.database.listDesignTables': (payload: unknown) =>
            listLocodeDesignTables(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as DatabaseSchemaBundleReadInput,
            ),
          'locode.database.listPhysicalTables': (payload: unknown) =>
            listLocodePhysicalTables(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as DatabaseSchemaBundleReadInput,
            ),
          'locode.database.loadDesignTables': (payload: unknown) =>
            loadLocodeDesignTables(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as DatabaseMetadataSyncInput,
            ),
          'locode.database.previewRevert': (payload: unknown) =>
            previewLocodeDatabaseTableRevert(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as DatabaseTableRevertInput,
            ),
          'locode.database.revertTable': (payload: unknown) =>
            revertLocodeDatabaseTable(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              payload as DatabaseTableRevertInput,
            ),
          'locode.database.readTableDdl': (payload: unknown) =>
            readLocodeDatabaseTableDdl(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseTableDdlReadInput,
            ),
          'locode.database.previewPublishTableSql': (payload: unknown) =>
            previewLocodeDatabaseDraftTablePublishSql(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseTablePublishInput,
            ),
          'locode.database.readTableData': (payload: unknown) =>
            readLocodeDatabaseTableData(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseTableDataReadInput,
            ),
          'locode.database.resolveTableDataSource': (payload: unknown) =>
            resolveLocodeDatabaseTableDataSource(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseTableDataSourceInput,
            ),
          'locode.database.createTableData': (payload: unknown) =>
            createLocodeDatabaseTableData(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseTableDataCreateInput,
            ),
          'locode.database.updateTableData': (payload: unknown) =>
            updateLocodeDatabaseTableData(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseTableDataUpdateInput,
            ),
          'locode.database.deleteTableData': (payload: unknown) =>
            deleteLocodeDatabaseTableData(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseTableDataDeleteInput,
            ),
          'locode.database.syncTables': (payload: unknown) =>
            syncLocodeDatabaseMetadataTables(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseMetadataSyncInput,
            ),
          'locode.database.syncSingleTableMetadata': (payload: unknown) =>
            syncLocodeDatabaseSingleTableMetadata(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseSingleTableMetadataSyncInput,
            ),
          'locode.database.publishTable': (payload: unknown) =>
            publishLocodeDatabaseDraftTable(
              locodeDatabaseCommandContext,
              locodeDatabaseApi,
              (payload ?? {}) as DatabaseTablePublishInput,
            ),
        }
      : {}) as LocodeAdminCommandBindings),
    ...((locodeFlowApi && locodeFlowCommandContext && locodeDatabaseApiClient
      ? {
          [FLOW_HOST_COMMAND_IDS.getModuleContext]: (payload: unknown) =>
            getLocodeFlowModuleContext({
              ...locodeFlowCommandContext,
              moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
            }),
          'locode.flow.listGatewayFlowOptions': (payload: unknown) =>
            listLocodeGatewayFlowOptions(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              locodeDatabaseApiClient,
            ),
          [FLOW_HOST_COMMAND_IDS.listInsideUnitExpressions]: (payload: unknown) =>
            listLocodeFlowInsideUnitExpressions(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
            ),
          [FLOW_HOST_COMMAND_IDS.listRoleTypes]: (payload: unknown) =>
            listLocodeFlowRoleTypes(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
            ),
          [FLOW_HOST_COMMAND_IDS.listRolesByType]: (payload: unknown) =>
            listLocodeFlowRolesByType(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              String((payload as { roleType?: string } | undefined)?.roleType ?? ''),
            ),
          [FLOW_HOST_COMMAND_IDS.listSystemRoles]: (payload: unknown) =>
            listLocodeFlowSystemRoles(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
            ),
          [FLOW_HOST_COMMAND_IDS.listVariables]: (payload: unknown) =>
            listLocodeFlowVariables(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
            ),
          [FLOW_HOST_COMMAND_IDS.createVariable]: (payload: unknown) =>
            createLocodeFlowVariable(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              locodeDatabaseApiClient,
              (payload ?? {}) as Record<string, unknown>,
            ),
          [FLOW_HOST_COMMAND_IDS.updateVariable]: (payload: unknown) =>
            updateLocodeFlowVariable(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              locodeDatabaseApiClient,
              (payload ?? {}) as Record<string, unknown>,
            ),
          [FLOW_HOST_COMMAND_IDS.deleteVariable]: (payload: unknown) =>
            deleteLocodeFlowVariable(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              locodeDatabaseApiClient,
              ((payload ?? {}) as FlowHostDeletePayload).code,
            ),
          [FLOW_HOST_COMMAND_IDS.listStages]: (payload: unknown) =>
            listLocodeFlowStages(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
            ),
          [FLOW_HOST_COMMAND_IDS.createStage]: (payload: unknown) =>
            createLocodeFlowStage(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              locodeDatabaseApiClient,
              (payload ?? {}) as Record<string, unknown>,
            ),
          [FLOW_HOST_COMMAND_IDS.updateStage]: (payload: unknown) =>
            updateLocodeFlowStage(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              locodeDatabaseApiClient,
              (payload ?? {}) as Record<string, unknown>,
            ),
          [FLOW_HOST_COMMAND_IDS.deleteStage]: (payload: unknown) =>
            deleteLocodeFlowStage(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              locodeDatabaseApiClient,
              ((payload ?? {}) as FlowHostDeletePayload).code,
            ),
          [FLOW_HOST_COMMAND_IDS.listRoles]: (payload: unknown) =>
            listLocodeFlowRoles(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
            ),
          [FLOW_HOST_COMMAND_IDS.createRole]: (payload: unknown) =>
            createLocodeFlowRole(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              locodeDatabaseApiClient,
              (payload ?? {}) as Record<string, unknown>,
            ),
          [FLOW_HOST_COMMAND_IDS.updateRole]: (payload: unknown) =>
            updateLocodeFlowRole(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              locodeDatabaseApiClient,
              (payload ?? {}) as Record<string, unknown>,
            ),
          [FLOW_HOST_COMMAND_IDS.deleteRole]: (payload: unknown) =>
            deleteLocodeFlowRole(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              locodeDatabaseApiClient,
              ((payload ?? {}) as FlowHostDeletePayload).code,
            ),
          [FLOW_HOST_COMMAND_IDS.listOrganizes]: (payload: unknown) =>
            listLocodeFlowOrganizes(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
            ),
          [FLOW_HOST_COMMAND_IDS.createOrganize]: (payload: unknown) =>
            createLocodeFlowOrganize(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              locodeDatabaseApiClient,
              (payload ?? {}) as Record<string, unknown>,
            ),
          [FLOW_HOST_COMMAND_IDS.updateOrganize]: (payload: unknown) =>
            updateLocodeFlowOrganize(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              locodeDatabaseApiClient,
              (payload ?? {}) as Record<string, unknown>,
            ),
          [FLOW_HOST_COMMAND_IDS.deleteOrganize]: (payload: unknown) =>
            deleteLocodeFlowOrganize(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowApi,
              locodeDatabaseApiClient,
              ((payload ?? {}) as FlowHostDeletePayload).code,
            ),
          [FLOW_HOST_COMMAND_IDS.listInstances]: (payload: unknown) =>
            locodeFlowInstanceApi?.listInstances((payload ?? {}) as FlowInstanceListQuery),
          [FLOW_HOST_COMMAND_IDS.createInstance]: (payload: unknown) =>
            locodeFlowInstanceApi?.createInstance((payload ?? {}) as FlowInstanceCreateInput),
          [FLOW_HOST_COMMAND_IDS.deleteInstance]: (payload: unknown) =>
            locodeFlowInstanceApi?.deleteInstance((payload ?? {}) as FlowInstanceOperationPayload),
          [FLOW_HOST_COMMAND_IDS.deleteInstances]: (payload: unknown) =>
            locodeFlowInstanceApi?.deleteInstances(
              (payload ?? {}) as FlowInstanceBatchDeletePayload,
            ),
          [FLOW_HOST_COMMAND_IDS.suspendInstance]: (payload: unknown) =>
            locodeFlowInstanceApi?.suspendInstance((payload ?? {}) as FlowInstanceOperationPayload),
          [FLOW_HOST_COMMAND_IDS.activateInstance]: (payload: unknown) =>
            locodeFlowInstanceApi?.activateInstance(
              (payload ?? {}) as FlowInstanceOperationPayload,
            ),
          [FLOW_HOST_COMMAND_IDS.stopInstance]: (payload: unknown) =>
            locodeFlowInstanceApi?.stopInstance((payload ?? {}) as FlowInstanceOperationPayload),
          [FLOW_HOST_COMMAND_IDS.restartInstance]: (payload: unknown) =>
            locodeFlowInstanceApi?.restartInstance((payload ?? {}) as FlowInstanceOperationPayload),
          [FLOW_HOST_COMMAND_IDS.updateInstance]: (payload: unknown) =>
            locodeFlowInstanceApi?.updateInstance(
              (payload ?? {}) as FlowInstanceOperationPayload & { timerStatus?: string },
            ),
          [FLOW_HOST_COMMAND_IDS.listInstanceRoles]: (payload: unknown) =>
            locodeFlowInstanceApi?.listInstanceRoles(
              (payload ?? {}) as FlowInstanceOperationPayload,
            ),
          [FLOW_HOST_COMMAND_IDS.createInstanceRole]: (payload: unknown) =>
            locodeFlowInstanceApi?.createInstanceRole((payload ?? {}) as FlowInstanceRolePayload),
          [FLOW_HOST_COMMAND_IDS.deleteInstanceRole]: (payload: unknown) =>
            locodeFlowInstanceApi?.deleteInstanceRole((payload ?? {}) as FlowInstanceRolePayload),
          [FLOW_HOST_COMMAND_IDS.listInstanceVariables]: (payload: unknown) =>
            locodeFlowInstanceApi?.listInstanceVariables(
              (payload ?? {}) as FlowInstanceOperationPayload,
            ),
          [FLOW_HOST_COMMAND_IDS.saveInstanceVariable]: (payload: unknown) =>
            locodeFlowInstanceApi?.saveInstanceVariable(
              (payload ?? {}) as FlowInstanceVariablePayload,
            ),
          [FLOW_HOST_COMMAND_IDS.deleteInstanceVariable]: (payload: unknown) =>
            locodeFlowInstanceApi?.deleteInstanceVariable(
              (payload ?? {}) as FlowInstanceVariablePayload,
            ),
          [FLOW_HOST_COMMAND_IDS.listUsers]: () => locodeFlowInstanceApi?.listUsers(flowTopUnit),
          [FLOW_HOST_COMMAND_IDS.listUnits]: () => locodeFlowInstanceApi?.listUnits(flowTopUnit),
          [FLOW_HOST_COMMAND_IDS.getInstanceGraph]: (payload: unknown) =>
            locodeFlowInstanceApi?.getInstanceGraph(
              (payload ?? {}) as {
                flowInstId?: string;
                flowCode?: string;
                runtimeOnly?: boolean;
              },
            ),
          [FLOW_HOST_COMMAND_IDS.listInstanceNodes]: (payload: unknown) =>
            locodeFlowInstanceApi?.listInstanceNodes(
              (payload ?? {}) as FlowInstanceOperationPayload,
            ),
          [FLOW_HOST_COMMAND_IDS.getNodeProgress]: (payload: unknown) =>
            locodeFlowInstanceApi?.getNodeProgress(
              (payload ?? {}) as { flowInstId: string; nodeId: string; nodeInstId?: string },
            ),
          [FLOW_HOST_COMMAND_IDS.listInstanceNodeOperators]: (payload: unknown) =>
            locodeFlowInstanceApi?.listInstanceNodeOperators({
              ...((payload ?? {}) as FlowInstanceNodeOperationPayload),
              applicationId: flowApplicationId,
            }),
          [FLOW_HOST_COMMAND_IDS.listDeadLetters]: (payload: unknown) =>
            locodeFlowInstanceApi?.listDeadLetters(
              String((payload as { applicationId?: string } | undefined)?.applicationId ?? ''),
            ),
          [FLOW_HOST_COMMAND_IDS.resetNodeTimer]: (payload: unknown) =>
            locodeFlowInstanceApi?.resetNodeTimer(
              String((payload as { nodeInstId?: string } | undefined)?.nodeInstId ?? ''),
            ),
          [FLOW_HOST_COMMAND_IDS.updateInstanceNodeState]: (payload: unknown) =>
            locodeFlowInstanceApi?.updateInstanceNodeState(
              (payload ?? {}) as FlowInstanceNodeStateUpdatePayload,
            ),
          [FLOW_HOST_COMMAND_IDS.rollbackInstanceNode]: (payload: unknown) =>
            locodeFlowInstanceApi?.rollbackInstanceNode(
              (payload ?? {}) as FlowInstanceNodeRollbackPayload,
            ),
          [FLOW_HOST_COMMAND_IDS.resetInstanceNode]: (payload: unknown) =>
            locodeFlowInstanceApi?.resetInstanceNode(
              (payload ?? {}) as FlowInstanceNodeOperationPayload,
            ),
          [FLOW_HOST_COMMAND_IDS.submitInstanceNode]: (payload: unknown) =>
            locodeFlowInstanceApi?.submitInstanceNode(
              (payload ?? {}) as FlowInstanceNodeSubmitPayload,
            ),
          [FLOW_HOST_COMMAND_IDS.moveInstanceNodeTasks]: (payload: unknown) =>
            locodeFlowInstanceApi?.moveInstanceNodeTasks({
              ...((payload ?? {}) as FlowInstanceNodeTaskMovePayload),
              applicationId: flowApplicationId,
            }),
          [FLOW_HOST_COMMAND_IDS.listFlowLogs]: (payload: unknown) =>
            listLocodeFlowLogs(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowInstanceApi,
              String((payload as { flowInstId?: string } | undefined)?.flowInstId ?? ''),
            ),
          [FLOW_HOST_COMMAND_IDS.listFlowWarnings]: (payload: unknown) =>
            listLocodeFlowWarnings(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowInstanceApi,
              String((payload as { flowInstId?: string } | undefined)?.flowInstId ?? ''),
            ),
          [FLOW_HOST_COMMAND_IDS.listFlowUserLogs]: (payload: unknown) =>
            listLocodeFlowUserLogs(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowInstanceApi,
              String((payload as { userCode?: string } | undefined)?.userCode ?? ''),
            ),
          [FLOW_HOST_COMMAND_IDS.listFlowNodeLogs]: (payload: unknown) => {
            const p = (payload ?? {}) as { flowInstId?: string; nodeInstId?: string };
            return listLocodeFlowNodeLogs(
              {
                ...locodeFlowCommandContext,
                moduleId: String((payload as { moduleId?: string } | undefined)?.moduleId ?? ''),
              },
              locodeFlowInstanceApi,
              String(p.flowInstId ?? ''),
              String(p.nodeInstId ?? ''),
            );
          },
        }
      : {}) as LocodeAdminCommandBindings),
  };
}
