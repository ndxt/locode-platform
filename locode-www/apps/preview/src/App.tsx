import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as antd from 'antd';
import { builtinContracts, type PageSchema } from '@shenbi/schema';
import {
  IndexedDBFileSystemAdapter,
  type FileContent,
  type FileTabState,
  type TabState,
  PageDocumentProvider,
  TabManager,
  createEditor,
  getSchemaNodeByTreeId,
  isFileTabState,
  isWorkbenchTabState,
  type VirtualFileSystemAdapter,
} from '@shenbi/editor-core';
import type { GatewayExecutor } from '@shenbi/engine';
import {
  EXPRESSION_DIALOG_HOST_COMMAND_IDS,
  setExpressionCalculateHostCommandExecutor,
} from '@shenbi/expression-dialog';
import {
  FORMULA_DIALOG_HOST_COMMAND_IDS,
  setFormulaDialogHostCommandExecutor,
} from '@shenbi/formula-dialog';
import {
  AppShell,
  createWorkspacePersistenceService,
  LocodeCacheWorkspacePersistenceAdapter,
  isCommandBlockedDuringGeneration,
  type ProjectDropdownItem,
  useHostCommandPolicy,
  useDialog,
  useEditorHostBridge,
  useEditorSession,
  usePluginContext,
  useScenarioSession,
  useTabManager,
} from '@shenbi/editor-ui';
import { useCurrentLocale, useTranslation } from '@shenbi/i18n';
import type {
  DatabaseResourceBindInput,
  DatabaseResourceCreateInput,
  DatabaseDiffScanEnqueueInput,
  DatabaseMetadataSyncInput,
  DatabaseSingleTableMetadataSyncInput,
  DatabaseSchemaBundleReadInput,
  DatabaseSchemaProjectionPositionPersistInput,
  DatabaseTableDataReadInput,
  DatabaseTablePublishInput,
  DatabaseResourceUnbindInput,
  DatabaseResourceUpdateInput,
  DatabaseResourceDraftOpenInput,
} from '@shenbi/editor-plugin-database-er';
import {
  FLOW_HOST_COMMAND_IDS,
  buildFlowExportFileName,
  buildFlowJsonExportPayload,
  getFlowInspectorState,
  getFlowCreateInstanceContextWarning,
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
import { PREVIEW_WORKSPACE_ID, getProjectDisplayName } from './constants';
import type { ActiveProjectConfig } from './constants';
import { loadProjectList } from './project-registry';
import { clearAllPreviewIndexedDatabases } from './project-registry';
import {
  mergeProjectCatalog,
  selectRecentProjects,
  selectTenantApplications,
} from './project-catalog';
import type { RuntimeProjectListItem } from './project-catalog';
import { ProjectManagerDialog } from './ProjectManagerDialog';
import { PreviewCanvasStage } from './components/PreviewCanvasStage';
import { PreviewToolbar } from './components/PreviewToolbar';
import {
  canSchemaNodeAcceptCanvasChildren,
  cloneSchema,
  createEmptyShellSchema,
  createInitialScenarioSnapshots,
  createInitialScenarioState,
  createScenarioSnapshot,
  resolveCanvasDropPosition,
} from './editor/previewSchemaUtils';
import { usePreviewCanvasState } from './hooks/usePreviewCanvasState';
import { usePreviewPersistence } from './hooks/usePreviewPersistence';
import { usePreviewPlugins } from './hooks/usePreviewPlugins';
import { usePreviewProjectState } from './hooks/usePreviewProjectState';
import { buildCanonicalProjectUrl, useProjectIdFromUrl } from './hooks/useProjectIdFromUrl';
import { usePreviewWorkspaceState } from './hooks/usePreviewWorkspaceState';
import { WelcomeScreen } from './WelcomeScreen';
import {
  LOCODE_ADMIN_DICTIONARY_COMMAND_IDS,
  buildLocodeDictionaryListRequestQuery,
  type LocodeAdminDictionaryListParams,
} from './features/admin/dictionary-admin-host';
import { LOCODE_ADMIN_UNIT_COMMAND_IDS } from './features/admin/unit-admin-host';
import { LOCODE_ADMIN_USER_COMMAND_IDS } from './features/admin/user-admin-host';
import { LOCODE_ADMIN_LOG_COMMAND_IDS } from './features/admin/log-admin-host';
import { LOCODE_ADMIN_CALENDAR_COMMAND_IDS } from './features/admin/calendar-admin-host';
import {
  LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS,
  LOCODE_ADMIN_DEPT_USER_COMMAND_IDS,
} from './features/admin/dept-admin-host';
import { LOCODE_ADMIN_TENANT_COMMAND_IDS } from './features/admin/tenant-admin-host';
import { LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS } from './features/admin/authorization-admin-host';
import { LOCODE_ADMIN_APK_COMMAND_IDS } from './features/admin/apk-admin-host';
import { LOCODE_ADMIN_APPLICATION_COMMAND_IDS } from './features/admin/application-admin-host';
import { LOCODE_ADMIN_PERSONAL_COMMAND_IDS } from './features/admin/personal-admin-host';
import { LOCODE_ADMIN_DATABASE_COMMAND_IDS } from './features/admin/database-admin-host';
import {
  LOCODE_ADMIN_RULE_COMMAND_IDS,
  LOCODE_ADMIN_FORMULA_COMMAND_IDS,
} from './features/admin/rule-formula-admin-host';
import {
  type AppMode,
  DEFAULT_RENDER_MODE,
  type RenderMode,
  type ScenarioKey,
} from './preview-types';
import {
  resolvePreviewMarkdownDownloadPayload,
  resolvePreviewJsonExportPayload,
  resolvePreviewJsonTransferVisibility,
} from './json-transfer';
import { createPreviewServiceContainer } from './services';
import type { LocodeShellContext } from '../../locode-shell/src/locode/context';
import { parseLocodeShellContext } from '../../locode-shell/src/locode/context';
import type {
  LocodeApplicationListItem,
  LocodeTenantOption,
} from '../../locode-shell/src/locode/application';
import {
  getAccessToken,
  LocodeApiClient,
  resolveLocodeApiPrefix,
  setAccessToken,
} from '../../locode-shell/src/locode/client';
import {
  createLocodeDatabaseResourceApi,
  type LocodeExpressionCalculateInput,
  type LocodeDatabaseResourceApi,
} from '../../locode-shell/src/locode/database-resources';
import {
  bindLocodeDatabaseResource,
  createAndBindLocodeDatabaseResource,
  enqueueLocodeDatabaseDiffScan,
  getLocodeDatabaseMetadataTableSchema,
  getLocodeDatabaseResourceDetail,
  listLocodeDatabaseFieldTypeLabels,
  listLocodeBoundDatabaseResourceOptions,
  listLocodeDatabaseMetadataTableOptions,
  listLocodeDatabaseResourceList,
  listLocodeReferenceableDatabaseResources,
  openLocodeDatabaseResourceDraft,
  persistLocodeDatabaseResourceTableDesign,
  persistLocodeDatabaseSchemaProjectionPositions,
  publishLocodeDatabaseDraftTable,
  readLocodeDatabaseTableData,
  readCachedLocodeDatabaseSchemaBundle,
  syncLocodeDatabaseSingleTableMetadata,
  syncLocodeDatabaseMetadataTables,
  testLocodeDatabaseResourceConnection,
  unbindLocodeDatabaseResource,
  updateLocodeDatabaseResource,
  type LocodeDatabaseCommandContext,
} from '../../locode-shell/src/locode/database-resource-host';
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
  listLocodeFlowSystemRoles,
  listLocodeFlowRoleTypes,
  listLocodeFlowStages,
  listLocodeFlowUserLogs,
  listLocodeFlowVariables,
  listLocodeFlowWarnings,
  type LocodeFlowCommandContext,
  updateLocodeFlowOrganize,
  updateLocodeFlowRole,
  updateLocodeFlowStage,
  updateLocodeFlowVariable,
} from '../../locode-shell/src/locode/flow-resource-host';
import { LocodeFlowModuleApi } from '../../locode-shell/src/locode/flow-module-resources';
import { LocodeFlowInstanceApi } from '../../locode-shell/src/locode/flow-instance-resources';
import { useLocodePreviewHost } from '../../locode-shell/src/locode/useLocodePreviewHost';

export { canSchemaNodeAcceptCanvasChildren, resolveCanvasDropPosition };

const TITLE_BAR_TENANT_APPLICATION_LIMIT = 5;

function collectProjectIdentityKeys(project: {
  applicationId?: string | undefined;
  id?: string | undefined;
  vfsProjectId?: string | undefined;
}): string[] {
  return [project.applicationId, project.id, project.vfsProjectId].filter(
    (value): value is string => Boolean(value),
  );
}

export function selectTitleBarTenantApplications(
  tenantApplications: RuntimeProjectListItem[],
  recentProjects: RuntimeProjectListItem[],
  limit = TITLE_BAR_TENANT_APPLICATION_LIMIT,
): ProjectDropdownItem[] {
  const recentKeys = new Set<string>();
  recentProjects.forEach((project) => {
    collectProjectIdentityKeys(project).forEach((value) => recentKeys.add(value));
  });

  return tenantApplications
    .filter((project) => {
      const keys = collectProjectIdentityKeys(project);
      return keys.length > 0 && keys.every((key) => !recentKeys.has(key));
    })
    .slice(0, limit)
    .map((project): ProjectDropdownItem | undefined => {
      const id = project.applicationId ?? project.id ?? project.vfsProjectId;
      if (!id) {
        return undefined;
      }
      return {
        id,
        name: getProjectDisplayName(project),
        ...(project.applicationId ? { applicationId: project.applicationId } : {}),
        ...(project.topUnit ? { topUnit: project.topUnit } : {}),
        ...(project.tenantName ? { tenantName: project.tenantName } : {}),
        syncStatus: project.syncStatus,
      };
    })
    .filter((project): project is ProjectDropdownItem => Boolean(project));
}

type ImportMetaWithOptionalEnv = ImportMeta & {
  env?: {
    DEV?: boolean;
    VITE_DOCUMENTS_URL?: string;
    VITE_APPLICATIONS_ORIGIN?: string;
  };
};

const DEFAULT_DOCUMENTS_URL = 'https://cloud.centit.com/locode/shenbi/documents/';

function resolveDocumentsUrl(): string {
  const configuredUrl = (import.meta as ImportMetaWithOptionalEnv).env?.VITE_DOCUMENTS_URL?.trim();
  return configuredUrl || DEFAULT_DOCUMENTS_URL;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function appendLocodeQuery(url: URL, query?: Record<string, unknown>): void {
  if (!query) return;
  for (const [key, rawValue] of Object.entries(query)) {
    if (rawValue === undefined || rawValue === null || rawValue === '') continue;
    if (Array.isArray(rawValue)) {
      rawValue.forEach((value) => url.searchParams.append(key, String(value)));
      continue;
    }
    url.searchParams.set(key, String(rawValue));
  }
}

function resolveLocodeRequestUrl(
  path: string,
  query?: Record<string, unknown> | undefined,
): string {
  const resolvedPath =
    path.startsWith('/apis/') || path.startsWith('/locode/')
      ? path
      : resolveLocodeApiPrefix() + (path.startsWith('/') ? path : '/' + path);
  const url = new URL(resolvedPath, window.location.origin);
  appendLocodeQuery(url, query);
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
    throw new Error(
      extractLocodeErrorMessage(payload, '\u8bf7\u6c42\u5931\u8d25\uff1a' + response.status),
    );
  }
  if (isPlainRecord(payload) && Object.prototype.hasOwnProperty.call(payload, 'code')) {
    const code = normalizeLocodeResponseCode(payload.code);
    if (code !== 0) {
      throw new Error(
        extractLocodeErrorMessage(payload, '\u540e\u53f0\u63a5\u53e3\u8c03\u7528\u5931\u8d25'),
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

function parseDictionarySyncQuery(value: unknown): Record<string, string> {
  const source = typeof value === 'string' ? value.trim() : '';
  if (!source) return {};
  const result: Record<string, string> = {};
  new URLSearchParams(source).forEach((paramValue, key) => {
    result[key] = paramValue;
  });
  return result;
}

function resolveApplicationsRuntimeUrl(): URL {
  const configuredOrigin = (
    import.meta as ImportMetaWithOptionalEnv
  ).env?.VITE_APPLICATIONS_ORIGIN?.trim();
  const url = new URL(window.location.href);
  const isLocalDev =
    (import.meta as ImportMetaWithOptionalEnv).env?.DEV === true &&
    (url.hostname === 'localhost' || url.hostname === '127.0.0.1');

  if (isLocalDev) {
    if (configuredOrigin) {
      return new URL('/applications/', configuredOrigin);
    }
    url.port = '8888';
    url.pathname = '/applications/';
  } else {
    url.pathname = '/locode/v2/applications/';
  }

  url.search = '';
  url.hash = '';
  return url;
}

export function buildApplicationsRuntimePageUrl(input: {
  pageId: string;
  applicationId?: string | undefined;
  token?: string | undefined;
  unit?: string | undefined;
}): string {
  const url = resolveApplicationsRuntimeUrl();
  const params = new URLSearchParams();
  if (input.token) {
    params.set('token', input.token);
  }
  if (input.unit) {
    params.set('unit', input.unit);
  }
  const path = input.applicationId
    ? `/app/${encodeURIComponent(input.applicationId)}/page/${encodeURIComponent(input.pageId)}`
    : `/page/${encodeURIComponent(input.pageId)}`;
  const query = params.toString();
  url.hash = query ? `${path}?${query}` : path;
  return url.toString();
}

export function resolveForcedOpenDialogId(
  schema: PageSchema,
  breadcrumbItems?: { id: string }[] | undefined,
): string | undefined {
  const dialogs = Array.isArray((schema as { dialogs?: unknown }).dialogs)
    ? ((schema as { dialogs?: Array<{ id?: unknown }> }).dialogs ?? [])
    : [];
  if (dialogs.length === 0 || !breadcrumbItems?.length) {
    return undefined;
  }

  return dialogs.find(
    (dialog): dialog is { id: string } =>
      typeof dialog.id === 'string' &&
      breadcrumbItems.some((item) => {
        const treeId = item.id.replace(/^__subview_scope__/, '');
        return getSchemaNodeByTreeId(schema, treeId)?.id === dialog.id;
      }),
  )?.id;
}

export function shouldNotifyRendererSave(
  source?: 'manual' | 'auto' | 'agent' | 'external',
): boolean {
  return source !== 'agent' && source !== 'external';
}

export interface PreviewShellAppProps {
  workspaceId?: string;
  vfsAdapter?: VirtualFileSystemAdapter;
  projectId?: string;
  urlProjectIdOverride?: string | null;
  title?: string;
  subtitle?: string;
  tenantName?: string;
  topUnit?: string;
  disableProjectChrome?: boolean;
  autoOpenFileId?: string;
  userAvatarUrl?: string;
  userName?: string;
  onLogout?: () => void;
  onCreateProject?: ((config: ActiveProjectConfig) => Promise<ActiveProjectConfig>) | undefined;
  backendApplications?: LocodeApplicationListItem[] | undefined;
  tenantOptions?: LocodeTenantOption[] | undefined;
  selectedTopUnit?: string | undefined;
  tenantApplicationsLoading?: boolean | undefined;
  onSelectTenant?: ((topUnit: string) => Promise<void> | void) | undefined;
  documentsUrl?: string | undefined;
  onOpenDocuments?: (() => void) | undefined;
  locodeDatabaseHost?:
    | {
        applicationId?: string;
        topUnit?: string;
        userCode?: string;
        tenantRole?: string;
      }
    | undefined;
}

function PreviewShellAppContent({
  workspaceId = PREVIEW_WORKSPACE_ID,
  vfsAdapter,
  projectId,
  urlProjectIdOverride,
  title,
  subtitle,
  tenantName,
  topUnit,
  disableProjectChrome = false,
  autoOpenFileId,
  userAvatarUrl,
  userName,
  onLogout,
  onCreateProject,
  backendApplications = [],
  tenantOptions = [],
  selectedTopUnit,
  tenantApplicationsLoading = false,
  onSelectTenant,
  documentsUrl,
  onOpenDocuments,
  locodeDatabaseHost,
}: PreviewShellAppProps = {}) {
  const { message: messageApi } = antd.App.useApp();
  // If we're inside an OAuth popup (opened by window.open), close it immediately.
  // After GitLab OAuth completes, the redirect_uri points back to our app.
  // The opener (main window) polls popup.closed to detect completion.
  useEffect(() => {
    if (window.opener && window.name === 'gitlab-oauth') {
      window.close();
    }
  }, []);

  // Don't render anything if we're in the OAuth popup
  if (window.opener && window.name === 'gitlab-oauth') {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100vh',
          color: '#888',
          fontSize: 14,
        }}
      >
        授权完成，正在关闭窗口...
      </div>
    );
  }

  const { t: previewT } = useTranslation('preview');
  const { t: filesT } = useTranslation('pluginFiles');
  const currentLocale = useCurrentLocale();
  const appMode: AppMode = 'shell';
  const [activeScenario, setActiveScenario] = useState<ScenarioKey>('user-management');
  const [renderMode, setRenderMode] = useState<RenderMode>(DEFAULT_RENDER_MODE);
  const [showProjectManager, setShowProjectManager] = useState(false);
  const [showWelcomeOverride, setShowWelcomeOverride] = useState(false);
  const [localProjects, setLocalProjects] = useState<ActiveProjectConfig[]>([]);
  const [welcomeInitialMode, setWelcomeInitialMode] = useState<
    'new' | 'open' | 'clone' | undefined
  >(undefined);
  const [rendererUndoRedoStateByFile, setRendererUndoRedoStateByFile] = useState<
    Record<string, { canUndo: boolean; canRedo: boolean }>
  >({});
  const resolvedDocumentsUrl = useMemo(() => documentsUrl ?? resolveDocumentsUrl(), [documentsUrl]);
  const activeRendererDispatchRef = useRef<{
    save: () => void;
    undo: () => void;
    redo: () => void;
  } | null>(null);
  const locodeDatabasePersistenceRef = useRef<{
    api?: LocodeDatabaseResourceApi | undefined;
    context?: LocodeDatabaseCommandContext | undefined;
  }>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { confirm: dialogConfirm, prompt: dialogPrompt, DialogPortal } = useDialog();

  // Listen for Clone button event from WelcomeScreen
  useEffect(() => {
    const handleOpenProjectManager = () => setShowProjectManager(true);
    window.addEventListener('shenbi:open-project-manager', handleOpenProjectManager);
    return () =>
      window.removeEventListener('shenbi:open-project-manager', handleOpenProjectManager);
  }, []);

  const usesEmbeddedProject = Boolean(projectId);
  const persistenceAdapter = useMemo(() => new LocodeCacheWorkspacePersistenceAdapter(), []);
  const workspacePersistence = useMemo(
    () => createWorkspacePersistenceService(workspaceId, persistenceAdapter),
    [persistenceAdapter, workspaceId],
  );
  const services = useMemo(() => createPreviewServiceContainer(), []);
  const { urlProjectId: parsedUrlProjectId, navigateToProject } = useProjectIdFromUrl();
  const urlProjectId =
    urlProjectIdOverride === undefined ? parsedUrlProjectId : urlProjectIdOverride;
  const projectState = usePreviewProjectState({
    gitlabService: services.gitlab,
    urlProjectId,
  });
  const runtimeProjectId = projectId ?? projectState.activeProjectId ?? urlProjectId ?? '';

  // If we are at the root path (no projectId in URL) but have an active project
  // loaded from localStorage, redirect to the correct project URL.
  useEffect(() => {
    if (
      !usesEmbeddedProject &&
      !urlProjectId &&
      urlProjectIdOverride !== null &&
      projectState.activeProjectId &&
      !showWelcomeOverride
    ) {
      navigateToProject(projectState.activeProjectId);
    }
  }, [
    navigateToProject,
    projectState.activeProjectId,
    showWelcomeOverride,
    urlProjectId,
    urlProjectIdOverride,
    usesEmbeddedProject,
  ]);

  // Load project list for the project switcher dropdown
  useEffect(() => {
    if (disableProjectChrome) {
      setLocalProjects([]);
      return;
    }
    void loadProjectList().then((list) => {
      setLocalProjects(list);
    });
  }, [disableProjectChrome, projectState.activeProjectConfig]);
  const mergedProjects = useMemo(
    () => mergeProjectCatalog(localProjects, backendApplications),
    [backendApplications, localProjects],
  );
  const recentProjects = useMemo(() => selectRecentProjects(mergedProjects), [mergedProjects]);
  const tenantApplications = useMemo(
    () => selectTenantApplications(mergedProjects, selectedTopUnit),
    [mergedProjects, selectedTopUnit],
  );
  const projectList = useMemo(
    () =>
      recentProjects.map((project) => ({
        id: project.id ?? project.vfsProjectId,
        name: getProjectDisplayName(project),
        ...(project.gitlabProjectId !== undefined
          ? { gitlabProjectId: project.gitlabProjectId }
          : {}),
        ...(project.branch !== undefined ? { branch: project.branch } : {}),
        ...(project.applicationId ? { applicationId: project.applicationId } : {}),
        ...(project.topUnit ? { topUnit: project.topUnit } : {}),
        ...(project.tenantName ? { tenantName: project.tenantName } : {}),
        syncStatus: project.syncStatus,
      })),
    [recentProjects],
  );
  const titleBarTenantApplications = useMemo(() => {
    return selectTitleBarTenantApplications(tenantApplications, recentProjects);
  }, [recentProjects, tenantApplications]);
  const titleBarTenantName = tenantName ?? projectState.activeProjectConfig?.tenantName;
  const titleBarTopUnit = topUnit ?? projectState.activeProjectConfig?.topUnit;

  // Sync browser tab title with project name
  useEffect(() => {
    const displayName = title ?? getProjectDisplayName(projectState.activeProjectConfig);
    const titleSuffix = import.meta.env.DEV ? '本地开发' : '乐扣 IDE';
    document.title = displayName ? `${displayName} — ${titleSuffix}` : titleSuffix;
  }, [projectState.activeProjectConfig, title]);
  const vfs = useMemo(() => vfsAdapter ?? new IndexedDBFileSystemAdapter(), [vfsAdapter]);
  const tabManager = useMemo(() => new TabManager(), []);
  const initialScenarioSnapshots = useMemo(() => createInitialScenarioSnapshots(), []);
  const initialScenarioSchemas = useMemo(() => createInitialScenarioState(), []);
  const initialShellSchema = useMemo(() => createEmptyShellSchema(), []);
  const scenarioOptions = useMemo<{ label: string; value: ScenarioKey }[]>(
    () => [
      { label: previewT('scenarios.userManagement'), value: 'user-management' },
      { label: previewT('scenarios.formList'), value: 'form-list' },
      { label: previewT('scenarios.tabsDetail'), value: 'tabs-detail' },
      { label: previewT('scenarios.treeManagement'), value: 'tree-management' },
      { label: previewT('scenarios.descriptions'), value: 'descriptions' },
      { label: previewT('scenarios.drawerDetail'), value: 'drawer-detail' },
      { label: previewT('scenarios.nineGrid'), value: 'nine-grid' },
    ],
    [currentLocale, previewT],
  );

  const {
    activeScenarioSnapshot,
    updateScenarioSnapshot,
    updateScenarioSchema,
    setScenarioSelectedNodeId,
    executeScenarioCommand,
  } = useScenarioSession({
    activeScenario,
    initialSnapshots: initialScenarioSnapshots,
  });
  const {
    editor: fileEditor,
    shellSnapshot,
    setShellSelectedNodeId,
    updateActiveSchema,
  } = useEditorSession({
    mode: appMode,
    initialShellSchema,
    updateScenarioSchema,
    onError: (message) => {
      messageApi.error(message);
    },
    createEditorInstance: () =>
      createEditor({
        initialSchema: createEmptyShellSchema(),
        vfs,
        tabManager,
        projectId: runtimeProjectId,
      }),
  });
  const documentTabSnapshot = useTabManager(tabManager);
  const activeDocumentTab = useMemo(() => {
    const tab = documentTabSnapshot.tabs.find(
      (item) => item.fileId === documentTabSnapshot.activeTabId,
    );
    return isFileTabState(tab) ? tab : undefined;
  }, [documentTabSnapshot.activeTabId, documentTabSnapshot.tabs]);
  const activeEditorTab = useMemo<TabState | undefined>(() => {
    return documentTabSnapshot.tabs.find((item) => item.fileId === documentTabSnapshot.activeTabId);
  }, [documentTabSnapshot.activeTabId, documentTabSnapshot.tabs]);
  const jsonTransferVisibility = useMemo(
    () =>
      resolvePreviewJsonTransferVisibility({
        appMode,
        activeTab: activeEditorTab,
      }),
    [activeEditorTab, appMode],
  );
  const pageDocumentProvider = useMemo(() => {
    if (!activeDocumentTab || activeDocumentTab.fileType !== 'page') {
      return undefined;
    }
    return new PageDocumentProvider({
      fileId: activeDocumentTab.fileId,
      state: fileEditor.state,
      commands: fileEditor.commands,
    });
  }, [activeDocumentTab, fileEditor.commands, fileEditor.state]);
  const [pageDocumentState, setPageDocumentState] = useState<
    ReturnType<PageDocumentProvider['getState']> | undefined
  >(() => {
    return pageDocumentProvider?.getState();
  });
  useEffect(() => {
    if (!pageDocumentProvider) {
      setPageDocumentState(undefined);
      return undefined;
    }
    setPageDocumentState(pageDocumentProvider.getState());
    const unsubscribe = pageDocumentProvider.subscribe((state) => {
      setPageDocumentState(state);
    });
    return () => {
      unsubscribe();
      pageDocumentProvider.dispose();
    };
  }, [pageDocumentProvider]);
  const activeDocument = useMemo(() => {
    if (appMode !== 'shell' || !activeDocumentTab) {
      return undefined;
    }

    if (activeDocumentTab.fileType !== 'page') {
      const undoRedoState = rendererUndoRedoStateByFile[activeDocumentTab.fileId] ?? {
        canUndo: false,
        canRedo: false,
      };
      return {
        fileId: activeDocumentTab.fileId,
        fileType: activeDocumentTab.fileType,
        state: {
          isDirty: activeDocumentTab.isDirty,
          canUndo: undoRedoState.canUndo,
          canRedo: undoRedoState.canRedo,
        },
        actions: {
          save: async () => {
            await fileEditor.commands.execute('tab.save');
            if (activeDocumentTab.fileType === 'flow') {
              const flowDocument = fileEditor.sessions?.getSession(activeDocumentTab.fileId)
                ?.workingContent as Parameters<typeof getFlowCreateInstanceContextWarning>[0];
              const contextWarning = getFlowCreateInstanceContextWarning(flowDocument);
              if (contextWarning) {
                messageApi.warning(contextWarning);
              }
            }
            if (activeDocumentTab.fileType !== 'db') {
              return;
            }
            const { api, context } = locodeDatabasePersistenceRef.current;
            if (api && context) {
              await persistLocodeDatabaseResourceTableDesign(context, api, {
                fileId: activeDocumentTab.fileId,
              });
            }
          },
          undo: () => {
            activeRendererDispatchRef.current?.undo();
          },
          redo: () => {
            activeRendererDispatchRef.current?.redo();
          },
        },
      };
    }

    const pageDocumentIsCurrent =
      pageDocumentState?.fileId === activeDocumentTab.fileId &&
      shellSnapshot.currentFileId === activeDocumentTab.fileId;
    const pageDocumentSnapshot = pageDocumentIsCurrent ? pageDocumentState : undefined;

    return {
      fileId: activeDocumentTab.fileId,
      fileType: activeDocumentTab.fileType,
      state: {
        isDirty: pageDocumentSnapshot?.isDirty ?? shellSnapshot.isDirty,
        canUndo: pageDocumentSnapshot?.canUndo ?? shellSnapshot.canUndo,
        canRedo: pageDocumentSnapshot?.canRedo ?? shellSnapshot.canRedo,
      },
      actions: {
        save: () => fileEditor.commands.execute('tab.save').then(() => undefined),
        undo: () => {
          pageDocumentProvider?.undo();
        },
        redo: () => {
          pageDocumentProvider?.redo();
        },
      },
    };
  }, [
    activeDocumentTab,
    appMode,
    fileEditor.commands,
    fileEditor.sessions,
    locodeDatabasePersistenceRef,
    messageApi,
    pageDocumentProvider,
    pageDocumentState,
    rendererUndoRedoStateByFile,
    shellSnapshot.canRedo,
    shellSnapshot.canUndo,
    shellSnapshot.isDirty,
  ]);

  const workspaceDialogs = useMemo(
    () => ({
      confirmClose: (message: string) => dialogConfirm(message),
      promptFileName: (defaultName: string) =>
        dialogPrompt(previewT('prompt.enterFileName'), defaultName),
    }),
    [dialogConfirm, dialogPrompt, previewT],
  );

  const workspaceState = usePreviewWorkspaceState({
    appMode,
    activeProjectId: runtimeProjectId,
    activeScenarioSnapshot,
    consumePendingMigration: projectState.consumePendingMigration,
    fileEditor,
    previewT: previewT as (...args: any[]) => string,
    filesT: filesT as (...args: any[]) => string,
    shellSnapshot,
    tabManager,
    vfs,
    activeDocument,
    dialogs: workspaceDialogs,
    messageApi,
  });

  usePreviewPersistence({
    appMode,
    activeProjectId: runtimeProjectId,
    activeScenario,
    setActiveScenario,
    renderMode,
    setRenderMode,
    fileEditor,
    fileExplorerExpandedIds: workspaceState.fileExplorerExpandedIds,
    fileExplorerFocusedId: workspaceState.fileExplorerFocusedId,
    setFileExplorerExpandedIds: (value) => workspaceState.setFileExplorerExpandedIds(value),
    setFileExplorerFocusedId: (value) => workspaceState.setFileExplorerFocusedId(value),
    scenarioValues: scenarioOptions.map((option) => option.value),
    tabManager,
    tabSnapshot: workspaceState.tabSnapshot,
    vfs,
    vfsInitialized: workspaceState.vfsInitialized,
    vfsInitializationFailed: workspaceState.vfsInitializationFailed,
    workspacePersistence,
    sessions: fileEditor.sessions!,
  });

  const openedInitialFileRef = useRef(false);
  useEffect(() => {
    if (
      !autoOpenFileId ||
      openedInitialFileRef.current ||
      !workspaceState.vfsInitialized ||
      workspaceState.vfsInitializationFailed
    ) {
      return;
    }
    openedInitialFileRef.current = true;
    void fileEditor.commands.execute('tab.open', { fileId: autoOpenFileId });
  }, [
    autoOpenFileId,
    fileEditor.commands,
    workspaceState.vfsInitializationFailed,
    workspaceState.vfsInitialized,
  ]);

  const activeSchema = appMode === 'shell' ? shellSnapshot.schema : activeScenarioSnapshot.schema;
  const shellSchemaName =
    appMode === 'shell' && workspaceState.tabSnapshot.tabs.length === 0
      ? undefined
      : activeSchema.name;
  const handleExportJSON = useCallback(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    let exportPayload:
      | { content: PageSchema | Record<string, unknown>; fileNameBase: string }
      | undefined;
    if (activeEditorTab && isWorkbenchTabState(activeEditorTab)) {
      if (activeEditorTab.viewId !== 'workflow.instance') {
        return;
      }
      const flowState = getFlowInspectorState();
      const flowInstId =
        typeof activeEditorTab.params?.flowInstId === 'string'
          ? activeEditorTab.params.flowInstId
          : flowState.flowInstId;
      exportPayload = {
        content: buildFlowJsonExportPayload({
          kind: 'instance',
          flowInstId,
          instanceDetail: flowState.instanceDetail,
          document: flowState.document,
          nodes: flowState.runtimeNodes ?? [],
          edges: flowState.runtimeEdges ?? [],
        }) as unknown as Record<string, unknown>,
        fileNameBase: buildFlowExportFileName({
          kind: 'instance',
          flowInstId,
          instanceDetail: flowState.instanceDetail,
          document: flowState.document,
        }),
      };
    } else {
      exportPayload = resolvePreviewJsonExportPayload({
        activeFileTab: activeDocumentTab
          ? {
              fileId: activeDocumentTab.fileId,
              fileType: activeDocumentTab.fileType,
              fileName: activeDocumentTab.fileName,
            }
          : undefined,
        activeSchema,
        shellSchemaName,
        sessions: fileEditor.sessions,
      });
    }
    if (!exportPayload) {
      return;
    }

    const blob = new Blob([JSON.stringify(exportPayload.content, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const downloadUrl = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = downloadUrl;
    anchor.download = `${exportPayload.fileNameBase}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.URL.revokeObjectURL(downloadUrl);
  }, [activeDocumentTab, activeEditorTab, activeSchema, fileEditor.sessions, shellSchemaName]);

  const handleDownloadMarkdown = useCallback(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    const downloadPayload = resolvePreviewMarkdownDownloadPayload({
      activeFileTab: activeDocumentTab
        ? {
            fileId: activeDocumentTab.fileId,
            fileType: activeDocumentTab.fileType,
            fileName: activeDocumentTab.fileName,
            filePath: activeDocumentTab.filePath,
          }
        : undefined,
      sessions: fileEditor.sessions,
    });
    if (!downloadPayload) {
      return;
    }

    const blob = new Blob([downloadPayload.content], {
      type: 'text/markdown;charset=utf-8',
    });
    const downloadUrl = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = downloadUrl;
    anchor.download = downloadPayload.fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.URL.revokeObjectURL(downloadUrl);
  }, [activeDocumentTab, fileEditor.sessions]);

  const handleOpenRuntimePage = useCallback(
    (file: FileTabState) => {
      if (file.fileType !== 'page') {
        void messageApi.warning('只有页面文件可以打开运行时');
        return;
      }

      const token = getAccessToken();
      const runtimeUrl = buildApplicationsRuntimePageUrl({
        pageId: file.fileId,
        ...(runtimeProjectId ? { applicationId: runtimeProjectId } : {}),
        ...(token ? { token } : {}),
        ...(locodeDatabaseHost?.topUnit ? { unit: locodeDatabaseHost.topUnit } : {}),
      });
      const opened = window.open(runtimeUrl, '_blank');
      if (!opened) {
        void messageApi.warning('浏览器阻止了新窗口，请允许弹出窗口后重试');
      }
    },
    [locodeDatabaseHost?.topUnit, messageApi, runtimeProjectId],
  );

  const gatewayLoader = useCallback(
    async (gatewayFileId: string) => {
      return (await vfs.readFile(runtimeProjectId, gatewayFileId)) as Record<string, unknown>;
    },
    [runtimeProjectId, vfs],
  );
  const gatewayExecutor = useMemo<GatewayExecutor | undefined>(() => {
    const executeFile = workspaceState.filesystemService?.executeFile;
    if (!executeFile) {
      return undefined;
    }
    return async (gatewayFileId, request) => {
      return await executeFile(
        gatewayFileId,
        {
          method: request.method,
          path: request.path,
          query: request.query,
          params: request.params,
          body: request.body,
          headers: request.headers,
        },
        {
          mode: 'debug',
          method: request.method,
          query: request.query,
          headers: request.headers,
        },
      );
    };
  }, [workspaceState.filesystemService]);

  const fileLoader = useCallback(
    async (fileId: string) => {
      const content = await vfs.readFile(runtimeProjectId, fileId);
      if (!content) {
        throw new Error(`File not found: ${fileId}`);
      }
      return content as PageSchema;
    },
    [runtimeProjectId, vfs],
  );

  const canvasState = usePreviewCanvasState({
    appMode,
    activeSchema,
    executeScenarioCommand,
    fileEditor,
    messageApi,
    notifyGenerationLock: workspaceState.notifyGenerationLock,
    scenarioSelectedNodeId: activeScenarioSnapshot.selectedNodeId,
    setScenarioSelectedNodeId,
    shellSelectedNodeId: shellSnapshot.selectedNodeId,
    setShellSelectedNodeId,
    updateScenarioSchema,
  });

  const notifications = useMemo(
    () => ({
      info: (message: string) => messageApi.info(message),
      success: (message: string) => messageApi.success(message),
      warning: (message: string) => messageApi.warning(message),
      error: (message: string) => messageApi.error(message),
    }),
    [messageApi],
  );
  const promptFileName = useCallback(
    async (defaultName: string) => {
      return await dialogPrompt(previewT('prompt.enterFileName'), defaultName);
    },
    [dialogPrompt, previewT],
  );
  const { executePluginCommand: executeHostPluginCommand } = useEditorHostBridge({
    mode: appMode,
    shellCommands: fileEditor.commands,
    scenarioCommands: executeScenarioCommand,
    activeFileId:
      appMode === 'shell' ? shellSnapshot.currentFileId : activeScenarioSnapshot.currentFileId,
    schemaName: activeSchema.name,
    promptFileName,
    allowUntitledSaveAs:
      appMode !== 'shell' ||
      documentTabSnapshot.tabs.find((tab) => tab.fileId === documentTabSnapshot.activeTabId)
        ?.kind !== 'workbench',
  });
  const locodeDatabaseApiClient = useMemo(
    () => (locodeDatabaseHost ? new LocodeApiClient() : undefined),
    [locodeDatabaseHost],
  );
  const locodeDatabaseApi = useMemo<LocodeDatabaseResourceApi | undefined>(
    () =>
      locodeDatabaseApiClient
        ? createLocodeDatabaseResourceApi(locodeDatabaseApiClient)
        : undefined,
    [locodeDatabaseApiClient],
  );
  const locodeFlowApi = useMemo<LocodeFlowModuleApi | undefined>(
    () => (locodeDatabaseApiClient ? new LocodeFlowModuleApi(locodeDatabaseApiClient) : undefined),
    [locodeDatabaseApiClient],
  );
  const locodeFlowInstanceApi = useMemo<LocodeFlowInstanceApi | undefined>(
    () =>
      locodeDatabaseApiClient ? new LocodeFlowInstanceApi(locodeDatabaseApiClient) : undefined,
    [locodeDatabaseApiClient],
  );
  const locodeDatabaseCommandContext = useMemo<LocodeDatabaseCommandContext | undefined>(
    () =>
      locodeDatabaseHost
        ? {
            ...(locodeDatabaseHost.applicationId
              ? { applicationId: locodeDatabaseHost.applicationId }
              : {}),
            ...(locodeDatabaseHost.topUnit ? { topUnit: locodeDatabaseHost.topUnit } : {}),
            ...(locodeDatabaseHost.userCode ? { userCode: locodeDatabaseHost.userCode } : {}),
            ...(workspaceState.filesystemService
              ? { filesystem: workspaceState.filesystemService }
              : {}),
            persistence: workspacePersistence,
            openTab: async (fileId: string) => {
              await fileEditor.commands.execute('tab.open', { fileId });
            },
          }
        : undefined,
    [
      fileEditor.commands,
      locodeDatabaseHost,
      workspacePersistence,
      workspaceState.filesystemService,
    ],
  );
  const locodeFlowCommandContext = useMemo<LocodeFlowCommandContext | undefined>(
    () =>
      locodeDatabaseHost
        ? {
            ...(locodeDatabaseHost.applicationId
              ? { applicationId: locodeDatabaseHost.applicationId }
              : {}),
            ...(locodeDatabaseHost.topUnit ? { topUnit: locodeDatabaseHost.topUnit } : {}),
            ...(locodeDatabaseHost.userCode ? { userCode: locodeDatabaseHost.userCode } : {}),
          }
        : undefined,
    [locodeDatabaseHost],
  );
  locodeDatabasePersistenceRef.current = {
    api: locodeDatabaseApi,
    context: locodeDatabaseCommandContext,
  };
  const locodeDatabaseCommandHandlers = useMemo<
    Record<string, (payload?: unknown) => unknown | Promise<unknown>>
  >(
    () =>
      locodeDatabaseApi && locodeDatabaseCommandContext
        ? {
            'locode.database.listFieldTypeLabels': () =>
              listLocodeDatabaseFieldTypeLabels(locodeDatabaseCommandContext, locodeDatabaseApi),
            'locode.database.listResources': () =>
              listLocodeDatabaseResourceList(locodeDatabaseCommandContext, locodeDatabaseApi),
            'locode.database.listBoundResourceOptions': () =>
              listLocodeBoundDatabaseResourceOptions(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
              ),
            'locode.database.listMetadataTableOptions': (payload) =>
              listLocodeDatabaseMetadataTableOptions(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                (payload ?? {}) as { resourceId?: string },
              ),
            'locode.database.getMetadataTableSchema': (payload) =>
              getLocodeDatabaseMetadataTableSchema(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                (payload ?? {}) as { tableId: string; resourceId?: string },
              ),
            'locode.database.listReferenceableResources': () =>
              listLocodeReferenceableDatabaseResources(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
              ),
            'locode.database.getResourceDetail': (payload) =>
              getLocodeDatabaseResourceDetail(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                payload as { resourceId: string },
              ),
            'locode.database.testResourceConnection': (payload) =>
              testLocodeDatabaseResourceConnection(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                payload as DatabaseResourceCreateInput,
              ),
            'locode.database.createAndBindResource': (payload) =>
              createAndBindLocodeDatabaseResource(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                payload as DatabaseResourceCreateInput,
              ),
            'locode.database.bindResource': (payload) =>
              bindLocodeDatabaseResource(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                payload as DatabaseResourceBindInput,
              ),
            'locode.database.updateResource': (payload) =>
              updateLocodeDatabaseResource(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                payload as DatabaseResourceUpdateInput,
              ),
            'locode.database.unbindResource': (payload) =>
              unbindLocodeDatabaseResource(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                payload as DatabaseResourceUnbindInput,
              ),
            'locode.database.openResourceDraft': (payload) =>
              openLocodeDatabaseResourceDraft(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                (payload ?? {}) as DatabaseResourceDraftOpenInput,
              ),
            'locode.database.enqueueDiffScan': (payload) =>
              enqueueLocodeDatabaseDiffScan(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                (payload ?? {}) as DatabaseDiffScanEnqueueInput,
              ),
            'locode.database.readCachedSchemaBundle': (payload) =>
              readCachedLocodeDatabaseSchemaBundle(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                (payload ?? {}) as DatabaseSchemaBundleReadInput,
              ),
            'locode.database.persistProjectionPositions': (payload) =>
              persistLocodeDatabaseSchemaProjectionPositions(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                (payload ?? {}) as DatabaseSchemaProjectionPositionPersistInput,
              ),
            'locode.database.persistTableDesign': (payload) =>
              persistLocodeDatabaseResourceTableDesign(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                (payload ?? {}) as DatabaseSchemaBundleReadInput,
              ),
            'locode.database.readTableData': (payload) =>
              readLocodeDatabaseTableData(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                (payload ?? {}) as DatabaseTableDataReadInput,
              ),
            'locode.database.syncTables': (payload) =>
              syncLocodeDatabaseMetadataTables(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                (payload ?? {}) as DatabaseMetadataSyncInput,
              ),
            'locode.database.syncSingleTableMetadata': (payload) =>
              syncLocodeDatabaseSingleTableMetadata(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                (payload ?? {}) as DatabaseSingleTableMetadataSyncInput,
              ),
            'locode.database.publishTable': (payload) =>
              publishLocodeDatabaseDraftTable(
                locodeDatabaseCommandContext,
                locodeDatabaseApi,
                (payload ?? {}) as DatabaseTablePublishInput,
              ),
          }
        : {},
    [locodeDatabaseApi, locodeDatabaseCommandContext],
  );
  const locodeFlowCommandHandlers = useMemo<
    Record<string, (payload?: unknown) => unknown | Promise<unknown>>
  >(
    () =>
      locodeFlowApi && locodeFlowCommandContext && locodeDatabaseApiClient
        ? {
            [FLOW_HOST_COMMAND_IDS.getModuleContext]: () =>
              getLocodeFlowModuleContext(locodeFlowCommandContext),
            [FLOW_HOST_COMMAND_IDS.listInsideUnitExpressions]: () =>
              listLocodeFlowInsideUnitExpressions(locodeFlowCommandContext, locodeFlowApi),
            [FLOW_HOST_COMMAND_IDS.listRoleTypes]: () =>
              listLocodeFlowRoleTypes(locodeFlowCommandContext, locodeFlowApi),
            [FLOW_HOST_COMMAND_IDS.listRolesByType]: (payload) =>
              listLocodeFlowRolesByType(
                locodeFlowCommandContext,
                locodeFlowApi,
                String((payload as { roleType?: string } | undefined)?.roleType ?? ''),
              ),
            [FLOW_HOST_COMMAND_IDS.listSystemRoles]: () =>
              listLocodeFlowSystemRoles(locodeFlowCommandContext, locodeFlowApi),
            [FLOW_HOST_COMMAND_IDS.listVariables]: () =>
              listLocodeFlowVariables(locodeFlowCommandContext, locodeFlowApi),
            [FLOW_HOST_COMMAND_IDS.createVariable]: (payload) =>
              createLocodeFlowVariable(
                locodeFlowCommandContext,
                locodeFlowApi,
                locodeDatabaseApiClient,
                (payload ?? {}) as Record<string, unknown>,
              ),
            [FLOW_HOST_COMMAND_IDS.updateVariable]: (payload) =>
              updateLocodeFlowVariable(
                locodeFlowCommandContext,
                locodeFlowApi,
                locodeDatabaseApiClient,
                (payload ?? {}) as Record<string, unknown>,
              ),
            [FLOW_HOST_COMMAND_IDS.deleteVariable]: (payload) =>
              deleteLocodeFlowVariable(
                locodeFlowCommandContext,
                locodeFlowApi,
                locodeDatabaseApiClient,
                ((payload ?? {}) as FlowHostDeletePayload).code,
              ),
            [FLOW_HOST_COMMAND_IDS.listStages]: () =>
              listLocodeFlowStages(locodeFlowCommandContext, locodeFlowApi),
            [FLOW_HOST_COMMAND_IDS.createStage]: (payload) =>
              createLocodeFlowStage(
                locodeFlowCommandContext,
                locodeFlowApi,
                locodeDatabaseApiClient,
                (payload ?? {}) as Record<string, unknown>,
              ),
            [FLOW_HOST_COMMAND_IDS.updateStage]: (payload) =>
              updateLocodeFlowStage(
                locodeFlowCommandContext,
                locodeFlowApi,
                locodeDatabaseApiClient,
                (payload ?? {}) as Record<string, unknown>,
              ),
            [FLOW_HOST_COMMAND_IDS.deleteStage]: (payload) =>
              deleteLocodeFlowStage(
                locodeFlowCommandContext,
                locodeFlowApi,
                locodeDatabaseApiClient,
                ((payload ?? {}) as FlowHostDeletePayload).code,
              ),
            [FLOW_HOST_COMMAND_IDS.listRoles]: () =>
              listLocodeFlowRoles(locodeFlowCommandContext, locodeFlowApi),
            [FLOW_HOST_COMMAND_IDS.createRole]: (payload) =>
              createLocodeFlowRole(
                locodeFlowCommandContext,
                locodeFlowApi,
                locodeDatabaseApiClient,
                (payload ?? {}) as Record<string, unknown>,
              ),
            [FLOW_HOST_COMMAND_IDS.updateRole]: (payload) =>
              updateLocodeFlowRole(
                locodeFlowCommandContext,
                locodeFlowApi,
                locodeDatabaseApiClient,
                (payload ?? {}) as Record<string, unknown>,
              ),
            [FLOW_HOST_COMMAND_IDS.deleteRole]: (payload) =>
              deleteLocodeFlowRole(
                locodeFlowCommandContext,
                locodeFlowApi,
                locodeDatabaseApiClient,
                ((payload ?? {}) as FlowHostDeletePayload).code,
              ),
            [FLOW_HOST_COMMAND_IDS.listOrganizes]: () =>
              listLocodeFlowOrganizes(locodeFlowCommandContext, locodeFlowApi),
            [FLOW_HOST_COMMAND_IDS.createOrganize]: (payload) =>
              createLocodeFlowOrganize(
                locodeFlowCommandContext,
                locodeFlowApi,
                locodeDatabaseApiClient,
                (payload ?? {}) as Record<string, unknown>,
              ),
            [FLOW_HOST_COMMAND_IDS.updateOrganize]: (payload) =>
              updateLocodeFlowOrganize(
                locodeFlowCommandContext,
                locodeFlowApi,
                locodeDatabaseApiClient,
                (payload ?? {}) as Record<string, unknown>,
              ),
            [FLOW_HOST_COMMAND_IDS.deleteOrganize]: (payload) =>
              deleteLocodeFlowOrganize(
                locodeFlowCommandContext,
                locodeFlowApi,
                locodeDatabaseApiClient,
                ((payload ?? {}) as FlowHostDeletePayload).code,
              ),
            [FLOW_HOST_COMMAND_IDS.listInstances]: (payload) =>
              locodeFlowInstanceApi?.listInstances((payload ?? {}) as FlowInstanceListQuery),
            [FLOW_HOST_COMMAND_IDS.createInstance]: (payload) =>
              locodeFlowInstanceApi?.createInstance((payload ?? {}) as FlowInstanceCreateInput),
            [FLOW_HOST_COMMAND_IDS.deleteInstance]: (payload) =>
              locodeFlowInstanceApi?.deleteInstance(
                (payload ?? {}) as FlowInstanceOperationPayload,
              ),
            [FLOW_HOST_COMMAND_IDS.deleteInstances]: (payload) =>
              locodeFlowInstanceApi?.deleteInstances(
                (payload ?? {}) as FlowInstanceBatchDeletePayload,
              ),
            [FLOW_HOST_COMMAND_IDS.suspendInstance]: (payload) =>
              locodeFlowInstanceApi?.suspendInstance(
                (payload ?? {}) as FlowInstanceOperationPayload,
              ),
            [FLOW_HOST_COMMAND_IDS.activateInstance]: (payload) =>
              locodeFlowInstanceApi?.activateInstance(
                (payload ?? {}) as FlowInstanceOperationPayload,
              ),
            [FLOW_HOST_COMMAND_IDS.stopInstance]: (payload) =>
              locodeFlowInstanceApi?.stopInstance((payload ?? {}) as FlowInstanceOperationPayload),
            [FLOW_HOST_COMMAND_IDS.restartInstance]: (payload) =>
              locodeFlowInstanceApi?.restartInstance(
                (payload ?? {}) as FlowInstanceOperationPayload,
              ),
            [FLOW_HOST_COMMAND_IDS.updateInstance]: (payload) =>
              locodeFlowInstanceApi?.updateInstance(
                (payload ?? {}) as FlowInstanceOperationPayload & { timerStatus?: string },
              ),
            [FLOW_HOST_COMMAND_IDS.listInstanceRoles]: (payload) =>
              locodeFlowInstanceApi?.listInstanceRoles(
                (payload ?? {}) as FlowInstanceOperationPayload,
              ),
            [FLOW_HOST_COMMAND_IDS.createInstanceRole]: (payload) =>
              locodeFlowInstanceApi?.createInstanceRole((payload ?? {}) as FlowInstanceRolePayload),
            [FLOW_HOST_COMMAND_IDS.deleteInstanceRole]: (payload) =>
              locodeFlowInstanceApi?.deleteInstanceRole((payload ?? {}) as FlowInstanceRolePayload),
            [FLOW_HOST_COMMAND_IDS.listInstanceVariables]: (payload) =>
              locodeFlowInstanceApi?.listInstanceVariables(
                (payload ?? {}) as FlowInstanceOperationPayload,
              ),
            [FLOW_HOST_COMMAND_IDS.saveInstanceVariable]: (payload) =>
              locodeFlowInstanceApi?.saveInstanceVariable(
                (payload ?? {}) as FlowInstanceVariablePayload,
              ),
            [FLOW_HOST_COMMAND_IDS.deleteInstanceVariable]: (payload) =>
              locodeFlowInstanceApi?.deleteInstanceVariable(
                (payload ?? {}) as FlowInstanceVariablePayload,
              ),
            [FLOW_HOST_COMMAND_IDS.listUsers]: () =>
              locodeFlowInstanceApi?.listUsers(locodeFlowCommandContext.topUnit),
            [FLOW_HOST_COMMAND_IDS.listUnits]: () =>
              locodeFlowInstanceApi?.listUnits(locodeFlowCommandContext.topUnit),
            [FLOW_HOST_COMMAND_IDS.getInstanceGraph]: (payload) =>
              locodeFlowInstanceApi?.getInstanceGraph(
                (payload ?? {}) as {
                  flowInstId?: string;
                  flowCode?: string;
                  runtimeOnly?: boolean;
                },
              ),
            [FLOW_HOST_COMMAND_IDS.listInstanceNodes]: (payload) =>
              locodeFlowInstanceApi?.listInstanceNodes(
                (payload ?? {}) as FlowInstanceOperationPayload,
              ),
            [FLOW_HOST_COMMAND_IDS.getNodeProgress]: (payload) =>
              locodeFlowInstanceApi?.getNodeProgress(
                (payload ?? {}) as { flowInstId: string; nodeId: string; nodeInstId?: string },
              ),
            [FLOW_HOST_COMMAND_IDS.listInstanceNodeOperators]: (payload) =>
              locodeFlowInstanceApi?.listInstanceNodeOperators({
                ...((payload ?? {}) as FlowInstanceNodeOperationPayload),
                applicationId: locodeFlowCommandContext.applicationId,
              }),
            [FLOW_HOST_COMMAND_IDS.updateInstanceNodeState]: (payload) =>
              locodeFlowInstanceApi?.updateInstanceNodeState(
                (payload ?? {}) as FlowInstanceNodeStateUpdatePayload,
              ),
            [FLOW_HOST_COMMAND_IDS.rollbackInstanceNode]: (payload) =>
              locodeFlowInstanceApi?.rollbackInstanceNode(
                (payload ?? {}) as FlowInstanceNodeRollbackPayload,
              ),
            [FLOW_HOST_COMMAND_IDS.resetInstanceNode]: (payload) =>
              locodeFlowInstanceApi?.resetInstanceNode(
                (payload ?? {}) as FlowInstanceNodeOperationPayload,
              ),
            [FLOW_HOST_COMMAND_IDS.submitInstanceNode]: (payload) =>
              locodeFlowInstanceApi?.submitInstanceNode(
                (payload ?? {}) as FlowInstanceNodeSubmitPayload,
              ),
            [FLOW_HOST_COMMAND_IDS.moveInstanceNodeTasks]: (payload) =>
              locodeFlowInstanceApi?.moveInstanceNodeTasks({
                ...((payload ?? {}) as FlowInstanceNodeTaskMovePayload),
                applicationId: locodeFlowCommandContext.applicationId,
                operatorUser: locodeFlowCommandContext.userCode,
              }),
            [FLOW_HOST_COMMAND_IDS.listFlowLogs]: (payload) =>
              listLocodeFlowLogs(
                locodeFlowCommandContext,
                locodeFlowInstanceApi,
                String((payload as { flowInstId?: string } | undefined)?.flowInstId ?? ''),
              ),
            [FLOW_HOST_COMMAND_IDS.listFlowWarnings]: (payload) =>
              listLocodeFlowWarnings(
                locodeFlowCommandContext,
                locodeFlowInstanceApi,
                String((payload as { flowInstId?: string } | undefined)?.flowInstId ?? ''),
              ),
            [FLOW_HOST_COMMAND_IDS.listFlowUserLogs]: (payload) =>
              listLocodeFlowUserLogs(
                locodeFlowCommandContext,
                locodeFlowInstanceApi,
                String((payload as { userCode?: string } | undefined)?.userCode ?? ''),
              ),
            [FLOW_HOST_COMMAND_IDS.listFlowNodeLogs]: (payload) => {
              const p = (payload ?? {}) as { flowInstId?: string; nodeInstId?: string };
              return listLocodeFlowNodeLogs(
                locodeFlowCommandContext,
                locodeFlowInstanceApi,
                String(p.flowInstId ?? ''),
                String(p.nodeInstId ?? ''),
              );
            },
          }
        : {},
    [locodeDatabaseApiClient, locodeFlowApi, locodeFlowCommandContext, locodeFlowInstanceApi],
  );

  const handleResetWorkspace = useCallback(async () => {
    if (appMode === 'shell') {
      const emptySchema = createEmptyShellSchema();
      await fileEditor.commands.execute('editor.restoreSnapshot', {
        snapshot: {
          schema: emptySchema,
          isDirty: Boolean(shellSnapshot.currentFileId),
          ...(shellSnapshot.currentFileId ? { currentFileId: shellSnapshot.currentFileId } : {}),
        },
      });
      return;
    }

    updateScenarioSnapshot(activeScenario, (previousSnapshot) => ({
      ...previousSnapshot,
      ...createScenarioSnapshot(cloneSchema(initialScenarioSchemas[activeScenario])),
      ...(previousSnapshot.currentFileId ? { currentFileId: previousSnapshot.currentFileId } : {}),
    }));
    setScenarioSelectedNodeId(undefined);
  }, [
    activeScenario,
    appMode,
    fileEditor.commands,
    initialScenarioSchemas,
    setScenarioSelectedNodeId,
    shellSnapshot.currentFileId,
    updateScenarioSnapshot,
  ]);

  const executeBaseCommand = useCallback(
    (commandId: string, payload?: unknown) => {
      return Promise.resolve(executeHostPluginCommand(commandId, payload));
    },
    [executeHostPluginCommand],
  );
  const { executeCommand: executeAppCommand } = useHostCommandPolicy({
    executeBaseCommand,
    interceptors: [
      {
        matches: (commandId) =>
          appMode === 'shell' &&
          workspaceState.shellGenerationLock &&
          isCommandBlockedDuringGeneration(commandId),
        handle: () => {
          messageApi.warning(workspaceState.shellGenerationReason);
          return undefined;
        },
      },
    ],
    commandHandlers: {
      'file.saveSchema': (payload) =>
        appMode === 'shell'
          ? workspaceState.handleSaveGuarded()
          : executeBaseCommand('file.saveSchema', payload),
      'shell.ensureCurrentTab': workspaceState.ensureCurrentShellTab,
      'workspace.resetDocument': handleResetWorkspace,
      [EXPRESSION_DIALOG_HOST_COMMAND_IDS.calculate]: (payload) =>
        locodeDatabaseApi?.calculateExpression(payload as LocodeExpressionCalculateInput),
      [FORMULA_DIALOG_HOST_COMMAND_IDS.previewUsers]: (payload) => {
        const request = payload as { formula?: string; topUnit?: string; unitCode?: string };
        if (!request.formula) {
          return [];
        }
        const query = new URLSearchParams({
          formula: request.formula,
          topUnit: request.topUnit ?? locodeDatabaseHost?.topUnit ?? '',
        });
        if (request.unitCode) {
          query.set('unitCode', request.unitCode);
        }
        const token = getAccessToken();
        return fetch(`/apis/locode/res/roleFormula/calcUsers?${query.toString()}`, {
          headers: {
            Accept: 'application/json',
            ...(token ? { 'x-auth-token': token } : {}),
          },
        })
          .then((response) => response.json())
          .then((payload) => payload?.data ?? payload ?? []);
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
        return locodeDatabaseApiClient.request(`/res/dict/${catalogCode}`, {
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
          throw new Error('\u8bf7\u9009\u62e9\u8981\u5bfc\u5165\u7684 Excel \u6587\u4ef6');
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
        return locodeDatabaseApiClient.request(
          `/res/tableData/${encodeURIComponent(tableId)}/list`,
          {
            query: {
              pageSize: -1,
              order: pickCommandString(record, 'order') || 'asc',
              ...(sort ? { sort } : {}),
              ...parseDictionarySyncQuery(record.params),
              tableId,
            },
          },
        );
      },

      // --- Unit ---
      [LOCODE_ADMIN_UNIT_COMMAND_IDS.list]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/sys/org/managedUnit', {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_UNIT_COMMAND_IDS.create]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/org/unit', { method: 'POST', body: payload });
      },
      [LOCODE_ADMIN_UNIT_COMMAND_IDS.update]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/org/unit', { method: 'PUT', body: payload });
      },
      [LOCODE_ADMIN_UNIT_COMMAND_IDS.delete]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/sys/org/unit/${p.unitCode}`, { method: 'DELETE' });
      },

      // --- User ---
      [LOCODE_ADMIN_USER_COMMAND_IDS.list]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/sys/user', {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_USER_COMMAND_IDS.create]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/sys/user/create', {
          method: 'POST',
          body: payload,
        });
      },
      [LOCODE_ADMIN_USER_COMMAND_IDS.update]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/sys/user/update?topUnit=${p.topUnit ?? ''}`, {
          method: 'PUT',
          body: payload,
        });
      },
      [LOCODE_ADMIN_USER_COMMAND_IDS.delete]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/sys/user/remove/${p.topUnit}/${p.userCode}`, {
          method: 'DELETE',
        });
      },

      // --- Log ---
      [LOCODE_ADMIN_LOG_COMMAND_IDS.list]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/sys/log', { query: p as Record<string, unknown> });
      },
      [LOCODE_ADMIN_LOG_COMMAND_IDS.delete]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/sys/log/delete/${p.beginDate}`, {
          method: 'DELETE',
        });
      },

      // --- Calendar ---
      [LOCODE_ADMIN_CALENDAR_COMMAND_IDS.list]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/sys/calendar/month/${p.topUnit ?? ''}`, {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_CALENDAR_COMMAND_IDS.create]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/calendar/save', {
          method: 'POST',
          body: payload,
        });
      },
      [LOCODE_ADMIN_CALENDAR_COMMAND_IDS.update]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/calendar/save', {
          method: 'PUT',
          body: payload,
        });
      },
      [LOCODE_ADMIN_CALENDAR_COMMAND_IDS.delete]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/sys/calendar/${p.topUnit}/${p.sCurDate}`, {
          method: 'DELETE',
        });
      },

      // --- DeptUnit ---
      [LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.list]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/sys/org/managedUnit', {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.create]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/org/unit', { method: 'POST', body: payload });
      },
      [LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.update]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/org/unit', { method: 'PUT', body: payload });
      },
      [LOCODE_ADMIN_DEPT_UNIT_COMMAND_IDS.delete]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/sys/org/unit/${p.unitCode}`, { method: 'DELETE' });
      },

      // --- DeptUser ---
      [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.list]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/sys/org/managedUnitUser', {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.create]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/org/userUnit', {
          method: 'POST',
          body: payload,
        });
      },
      [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.update]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/org/userUnit', {
          method: 'PUT',
          body: payload,
        });
      },
      [LOCODE_ADMIN_DEPT_USER_COMMAND_IDS.delete]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/sys/org/userUnit/${p.userUnitId}`, {
          method: 'DELETE',
        });
      },

      // --- Tenant ---
      [LOCODE_ADMIN_TENANT_COMMAND_IDS.list]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/sys/tenant/list', {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_TENANT_COMMAND_IDS.create]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/tenant', { method: 'POST', body: payload });
      },
      [LOCODE_ADMIN_TENANT_COMMAND_IDS.update]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/tenant', { method: 'PUT', body: payload });
      },
      [LOCODE_ADMIN_TENANT_COMMAND_IDS.delete]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/tenant/blankOut', {
          method: 'POST',
          body: payload,
        });
      },

      // --- Authorization ---
      [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.list]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return [];
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/sys/power/topUnitRole/${p.topUnit ?? ''}`, {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.create]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/power/role', {
          method: 'POST',
          body: payload,
        });
      },
      [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.update]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/power/role', { method: 'PUT', body: payload });
      },
      [LOCODE_ADMIN_AUTHORIZATION_COMMAND_IDS.delete]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/sys/power/role/${p.roleCode}`, {
          method: 'DELETE',
        });
      },

      // --- Apk ---
      [LOCODE_ADMIN_APK_COMMAND_IDS.list]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/apis/app/apk/list/${p.topUnit ?? ''}`, {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_APK_COMMAND_IDS.create]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/app/apk', { method: 'POST', body: payload });
      },
      [LOCODE_ADMIN_APK_COMMAND_IDS.update]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/app/apk', { method: 'PUT', body: payload });
      },
      [LOCODE_ADMIN_APK_COMMAND_IDS.delete]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/app/apk/${p.id}`, { method: 'DELETE' });
      },

      // --- Application ---
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.list]: (payload: unknown) => {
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
                  ? `/apis/locode/file/download/preview/${encodeURIComponent(logoFileId)}`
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
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.create]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/app/info', { method: 'POST', body: payload });
      },
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.detail]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(
          `/app/info/manager/${encodeURIComponent(String(p.applicationId ?? ''))}`,
        );
      },
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.preview]: (payload: unknown) => {
        const p = payload as Record<string, unknown>;
        const applicationId = String(p.applicationId ?? '');
        return { url: applicationId ? `/page/#/apps/${encodeURIComponent(applicationId)}` : '' };
      },
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.openIde]: (payload: unknown) => {
        const p = payload as Record<string, unknown>;
        const applicationId = String(p.applicationId ?? '');
        const topUnit = String(p.topUnit ?? locodeDatabaseHost?.topUnit ?? '');
        const token = getAccessToken();
        if (!applicationId || !topUnit || !token) return { url: '' };
        const url = new URL('/locode/shenbi', window.location.origin);
        url.searchParams.set('id', applicationId);
        url.searchParams.set('unit', topUnit);
        url.searchParams.set('token', token);
        return { url: url.toString() };
      },
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.changeManager]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(
          `/app/info/chgPM/${encodeURIComponent(String(p.applicationId ?? ''))}`,
          { method: 'PUT', body: payload },
        );
      },
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.listServices]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        const applicationId = encodeURIComponent(String(p.applicationId ?? ''));
        return locodeDatabaseApiClient.request(`/app/info/resources/services/${applicationId}`, {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.listDictionaries]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        const applicationId = encodeURIComponent(String(p.applicationId ?? ''));
        return locodeDatabaseApiClient.request(
          `/app/info/resources/dictionaries/${applicationId}`,
          {
            query: p as Record<string, unknown>,
          },
        );
      },
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.listUserOptions]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        const keyword = typeof p.keyword === 'string' && p.keyword.trim() ? p.keyword.trim() : '';
        if (keyword) {
          return locodeDatabaseApiClient.request('/sys/user/exactQueryUser', {
            query: {
              topUnit: p.topUnit,
              loginName: keyword,
            },
          });
        }
        return locodeDatabaseApiClient.request('/sys/user', {
          query: {
            topUnit: p.topUnit,
            pageSize: -1,
          },
        });
      },
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.listResourceOptions]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/res/service', {
          query: { ...p, pageSize: -1 },
        });
      },
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.listDictionaryOptions]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { rows: [], total: 0 };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/res/dict', {
          query: { ...p, pageSize: -1 },
        });
      },
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.uploadLogo]: async (payload: unknown) => {
        const p = payload as Record<string, unknown>;
        const rawFile = p.file;
        if (!(rawFile instanceof File)) {
          throw new Error('缺少上传文件');
        }
        const formData = new FormData();
        formData.append('file', rawFile);
        const topUnitValue =
          typeof p.topUnit === 'string' && p.topUnit.trim()
            ? p.topUnit.trim()
            : locodeDatabaseHost?.topUnit ?? '';
        const applicationIdValue =
          typeof p.applicationId === 'string' && p.applicationId.trim()
            ? p.applicationId.trim()
            : 'locode';
        const fileNameValue =
          typeof p.fileName === 'string' && p.fileName.trim()
            ? p.fileName.trim()
            : rawFile.name;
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
          previewUrl: fileId
            ? `/apis/locode/file/download/preview/${encodeURIComponent(fileId)}`
            : '',
        };
      },
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.addDispense]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/app/info/resources', {
          method: 'POST',
          body: payload,
        });
      },
      [LOCODE_ADMIN_APPLICATION_COMMAND_IDS.removeDispense]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        const applicationId = encodeURIComponent(String(p.applicationId ?? ''));
        const resourceId = encodeURIComponent(String(p.resourceId ?? ''));
        return locodeDatabaseApiClient.request(
          `/app/info/resources/${applicationId}/${resourceId}`,
          {
            method: 'DELETE',
          },
        );
      },

      // --- Personal ---
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.getProfile]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        const userCode = String(p.userCode ?? '');
        return locodeDatabaseApiClient
          .request('/sys/auth/currentUser', {
            ...(userCode ? { query: { userCode } } : {}),
          })
          .then((result) => {
            const record = isPlainRecord(result) ? result : {};
            const avatarImage =
              typeof record.avatarImage === 'string' && record.avatarImage.trim()
                ? record.avatarImage.trim()
                : '';
            return {
              ...record,
              userInfo: record,
              avatarPreviewUrl: avatarImage
                ? `/apis/locode/file/download/preview/${encodeURIComponent(avatarImage)}`
                : '',
            };
          });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.uploadAvatar]: async (payload: unknown) => {
        const p = payload as Record<string, unknown>;
        const rawFile = p.file;
        if (!(rawFile instanceof File)) {
          throw new Error('缺少上传文件');
        }
        const formData = new FormData();
        formData.append('file', rawFile);
        const topUnitValue =
          typeof p.topUnit === 'string' && p.topUnit.trim()
            ? p.topUnit.trim()
            : locodeDatabaseHost?.topUnit ?? '';
        const fileNameValue =
          typeof p.fileName === 'string' && p.fileName.trim()
            ? p.fileName.trim()
            : rawFile.name;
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
            ? `/apis/locode/file/download/preview/${encodeURIComponent(fileId)}`
            : '',
        };
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.loadVerifyCaptcha]: async () => {
        if (!locodeDatabaseApiClient) {
          return { captchaUrl: '' };
        }
        const captchaUrl = await locodeDatabaseApiClient.createObjectUrl(
          `/sys/auth/captcha?rand=${Math.random()}`,
        );
        return { captchaUrl };
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.sendVerifyCode]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/auth/sendVerifyCode', {
          method: 'POST',
          body: payload,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.updateSelf]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/person/updateSelf', {
          method: 'PUT',
          body: payload,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.changePhone]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/person/changePhone', {
          method: 'PUT',
          body: payload,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.changeEmail]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/person/changeEmail', {
          method: 'PUT',
          body: payload,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.changeLoginName]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/person/changeLoginName', {
          method: 'PUT',
          body: payload,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.changePassword]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/person/changePassword', {
          method: 'PUT',
          body: payload,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.loginInfos]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/sys/person/loginInfos', {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.cancelAutoLogin]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/person/closeAutoLogin', {
          method: 'PUT',
          body: payload,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.deleteLoginInfo]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        const loginSource = encodeURIComponent(String(p.loginSource ?? ''));
        return locodeDatabaseApiClient.request(`/sys/person/loginInfo/${loginSource}`, {
          method: 'DELETE',
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.listTenants]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        const mode = String(p.mode ?? 'O');
        if (mode === 'O') {
          return locodeDatabaseApiClient.request('/sys/user/listTenant', {
            query: p as Record<string, unknown>,
          });
        }
        return locodeDatabaseApiClient.request('/sys/person/applyList', {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.listAvailableTenants]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/sys/tenant/listTopUnit', {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.quitTenant]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/sys/person/exitTenant', {
          method: 'DELETE',
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.cancelJoinTenant]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/person/cancelJoinTenant', {
          method: 'POST',
          body: payload,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.applyJoinTenant]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/person/applyJoinTenant', {
          method: 'POST',
          body: payload,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.acceptTenant]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/person/acceptTenant', {
          method: 'POST',
          body: payload,
        });
      },
      [LOCODE_ADMIN_PERSONAL_COMMAND_IDS.rejectTenant]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/sys/person/rejectTenant', {
          method: 'POST',
          body: payload,
        });
      },

      // --- Database ---
      [LOCODE_ADMIN_DATABASE_COMMAND_IDS.list]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/res/service', {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_DATABASE_COMMAND_IDS.create]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/res/service', { method: 'POST', body: payload });
      },
      [LOCODE_ADMIN_DATABASE_COMMAND_IDS.update]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/res/service', { method: 'PUT', body: payload });
      },
      [LOCODE_ADMIN_DATABASE_COMMAND_IDS.delete]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/res/service/${p.serviceId}`, { method: 'DELETE' });
      },

      // --- Rule ---
      [LOCODE_ADMIN_RULE_COMMAND_IDS.list]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/res/check/list', {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_RULE_COMMAND_IDS.create]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/res/check', { method: 'POST', body: payload });
      },
      [LOCODE_ADMIN_RULE_COMMAND_IDS.update]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/res/check', { method: 'PUT', body: payload });
      },
      [LOCODE_ADMIN_RULE_COMMAND_IDS.delete]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/res/check/${p.ruleId}`, { method: 'DELETE' });
      },

      // --- Formula ---
      [LOCODE_ADMIN_FORMULA_COMMAND_IDS.list]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return { objList: [], pageDesc: { totalRows: 0 } };
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request('/res/roleFormula', {
          query: p as Record<string, unknown>,
        });
      },
      [LOCODE_ADMIN_FORMULA_COMMAND_IDS.create]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/res/roleFormula', {
          method: 'POST',
          body: payload,
        });
      },
      [LOCODE_ADMIN_FORMULA_COMMAND_IDS.update]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        return locodeDatabaseApiClient.request('/res/roleFormula', {
          method: 'PUT',
          body: payload,
        });
      },
      [LOCODE_ADMIN_FORMULA_COMMAND_IDS.delete]: (payload: unknown) => {
        if (!locodeDatabaseApiClient) return {};
        const p = payload as Record<string, unknown>;
        return locodeDatabaseApiClient.request(`/res/roleFormula/${p.formulaCode}`, {
          method: 'DELETE',
        });
      },

      ...locodeDatabaseCommandHandlers,
      ...locodeFlowCommandHandlers,
    },
  });

  useEffect(() => {
    setExpressionCalculateHostCommandExecutor(executeAppCommand);
    setFormulaDialogHostCommandExecutor(executeAppCommand);
    return () => {
      setExpressionCalculateHostCommandExecutor(undefined);
      setFormulaDialogHostCommandExecutor(undefined);
    };
  }, [executeAppCommand]);

  const pluginContext = usePluginContext({
    schema: activeSchema,
    selectedNode: canvasState.selectedNode,
    selectedNodeId: canvasState.selectedNodeId,
    replaceSchema: (schema) => {
      if (!workspaceState.notifyGenerationLock()) {
        updateActiveSchema(() => schema);
      }
    },
    patchSelectedNode: canvasState.patchSelectedNode,
    executeCommand: executeAppCommand,
    notifications,
    dialogs: {
      confirm: dialogConfirm,
      prompt: dialogPrompt,
    },
    ...(workspaceState.filesystemService ? { filesystem: workspaceState.filesystemService } : {}),
  });

  const plugins = usePreviewPlugins({
    appMode,
    previewT: previewT as (...args: any[]) => string,
    filesT: filesT as (...args: any[]) => string,
    vfs,
    locode: locodeDatabaseHost,
    executeAppCommand,
    services,
    workspace: workspaceState,
    canvas: canvasState,
    project: projectState,
  });

  const handleSwitchProject = useCallback(
    async (nextProjectId: string) => {
      const target = mergedProjects.find(
        (p: RuntimeProjectListItem) =>
          p.applicationId === nextProjectId ||
          p.id === nextProjectId ||
          p.vfsProjectId === nextProjectId,
      );
      if (target) {
        projectState.handleSelectProject({ ...target, lastOpenedAt: Date.now() });
      }
    },
    [mergedProjects, projectState],
  );
  const handleCreateProject = useCallback(() => {
    setShowWelcomeOverride(true);
    setWelcomeInitialMode('new');
  }, []);
  const handleCloneRepository = useCallback(() => {
    setShowWelcomeOverride(true);
    setWelcomeInitialMode('clone');
  }, []);
  const handleOpenTenantApplications = useCallback(() => {
    setShowWelcomeOverride(true);
    setWelcomeInitialMode('open');
  }, []);
  const handleClearLocalDatabases = useCallback(async () => {
    const ok = await dialogConfirm(
      '确认清除本地数据库？这会删除所有本地 IndexedDB 项目数据和项目注册表，且不可恢复。确认后页面会自动刷新。',
    );
    if (!ok) {
      return;
    }
    const projects = await loadProjectList();
    const knownProjectIds = Array.from(
      new Set(
        projects.flatMap((project) => {
          const ids = [project.id, project.vfsProjectId];
          return ids.filter(
            (value): value is string => typeof value === 'string' && value.length > 0,
          );
        }),
      ),
    );
    await clearAllPreviewIndexedDatabases(knownProjectIds);
    messageApi.success('本地数据库已清除，正在刷新页面');
    window.setTimeout(() => {
      window.location.href = window.location.pathname;
    }, 300);
  }, [dialogConfirm, messageApi]);
  const forcedOpenDialogId = resolveForcedOpenDialogId(activeSchema, canvasState.breadcrumbItems);

  return (
    <>
      <AppShell
        workspaceId={workspaceId}
        persistenceAdapter={persistenceAdapter}
        renderMode={renderMode}
        canvasReadOnly={workspaceState.shellGenerationLock}
        title={title ?? getProjectDisplayName(projectState.activeProjectConfig)}
        subtitle={
          subtitle ??
          (projectState.activeProjectConfig?.gitlabProjectId
            ? projectState.activeProjectConfig.branch
            : undefined)
        }
        tenantName={titleBarTenantName}
        topUnit={titleBarTopUnit}
        userAvatarUrl={
          userAvatarUrl ?? (disableProjectChrome ? undefined : projectState.gitlabUser?.avatarUrl)
        }
        userName={
          userName ?? (disableProjectChrome ? undefined : projectState.gitlabUser?.username)
        }
        branches={
          disableProjectChrome
            ? undefined
            : projectState.gitlabBranches.length > 0
              ? projectState.gitlabBranches
              : undefined
        }
        onBranchChange={disableProjectChrome ? undefined : projectState.handleBranchChange}
        onLogout={
          onLogout ??
          (disableProjectChrome
            ? undefined
            : projectState.gitlabUser
              ? projectState.handleLogout
              : undefined)
        }
        gitlabUrl={disableProjectChrome ? undefined : projectState.activeProjectConfig?.gitlabUrl}
        onOpenProjectManager={disableProjectChrome ? undefined : handleOpenTenantApplications}
        projectList={disableProjectChrome ? undefined : projectList}
        tenantApplications={disableProjectChrome ? undefined : titleBarTenantApplications}
        activeProjectId={runtimeProjectId}
        onSwitchProject={disableProjectChrome ? undefined : handleSwitchProject}
        onNewProject={disableProjectChrome ? undefined : handleCreateProject}
        onCloneRepository={disableProjectChrome ? undefined : handleCloneRepository}
        onClearLocalDatabases={handleClearLocalDatabases}
        documentsUrl={resolvedDocumentsUrl}
        onOpenDocuments={onOpenDocuments}
        sidebarProps={{
          contracts: builtinContracts,
          treeNodes: canvasState.treeNodes,
          onSelectNode: canvasState.selectTreeNode,
          ...(canvasState.selectedNodeId ? { selectedNodeId: canvasState.selectedNodeId } : {}),
          onInsertComponent: canvasState.handleInsertComponent,
          onInsertComponentPreset: canvasState.handleInsertComponentPreset,
          onEnterSubview: canvasState.enterSubview,
        }}
        inspectorProps={{
          ...(canvasState.selectedNode ? { selectedNode: canvasState.selectedNode } : {}),
          ...(canvasState.selectedContract ? { contract: canvasState.selectedContract } : {}),
          onPatchProps: canvasState.patchSelectedNode.props,
          onPatchChildren: canvasState.patchSelectedNode.children,
          onPatchColumns: canvasState.patchSelectedNode.columns,
          onPatchStyle: canvasState.patchSelectedNode.style,
          onPatchEvents: canvasState.patchSelectedNode.events,
          onPatchEventMeta: canvasState.patchSelectedNode.eventMeta,
          onPatchLogic: canvasState.patchSelectedNode.logic,
        }}
        plugins={plugins}
        pluginContext={pluginContext}
        onCanvasSelectNode={canvasState.handleCanvasSelectNode}
        onCanvasDeselectNode={canvasState.handleCanvasDeselectNode}
        {...(canvasState.selectedNodeId ? { selectedNodeTreeId: canvasState.selectedNodeId } : {})}
        canCanvasDropInsideNode={canvasState.canCanvasDropInsideNode}
        onCanvasInsertComponent={canvasState.handleCanvasInsertComponent}
        onCanvasMoveSelectedNode={canvasState.handleCanvasMoveSelectedNode}
        canDeleteSelectedNode={
          canvasState.canDeleteSelectedNode && !workspaceState.shellGenerationLock
        }
        canDuplicateSelectedNode={
          canvasState.canDuplicateSelectedNode && !workspaceState.shellGenerationLock
        }
        canMoveSelectedNodeUp={
          canvasState.canMoveSelectedNodeUp && !workspaceState.shellGenerationLock
        }
        canMoveSelectedNodeDown={
          canvasState.canMoveSelectedNodeDown && !workspaceState.shellGenerationLock
        }
        {...(canvasState.selectedNode?.id
          ? { selectedNodeSchemaId: canvasState.selectedNode.id }
          : {})}
        {...(canvasState.breadcrumbHoveredSchemaId
          ? { hoveredNodeSchemaId: canvasState.breadcrumbHoveredSchemaId }
          : {})}
        schemaName={shellSchemaName}
        breadcrumbItems={canvasState.breadcrumbItems}
        onBreadcrumbSelect={canvasState.handleBreadcrumbSelect}
        onBreadcrumbHover={canvasState.handleBreadcrumbHover}
        tabs={appMode === 'shell' ? workspaceState.tabSnapshot.tabs : undefined}
        activeTabId={workspaceState.tabSnapshot.activeTabId}
        savingFileIds={workspaceState.savingFileIds}
        rendererContentVersion={workspaceState.rendererContentVersion}
        onActivateTab={workspaceState.handleActivateTab}
        onCloseTab={workspaceState.handleCloseTab}
        onCloseOtherTabs={workspaceState.handleCloseOtherTabs}
        onCloseAllTabs={workspaceState.handleCloseAllTabs}
        onCloseSavedTabs={workspaceState.handleCloseSavedTabs}
        onMoveTab={workspaceState.handleMoveTab}
        onPinTab={workspaceState.handlePinTab}
        onRevealNodeInExplorer={workspaceState.handleRevealNodeInExplorer}
        onOpenRuntimePage={handleOpenRuntimePage}
        onCanvasDocumentDirtyChange={useCallback(
          (fileId: string, dirty: boolean) => {
            void fileEditor.commands.execute('tab.syncState', { fileId, isDirty: dirty });
          },
          [fileEditor.commands],
        )}
        onCanvasDocumentSchemaChange={useCallback(
          (fileId: string, schema: FileContent) => {
            void fileEditor.commands.execute('tab.syncState', { fileId, schema });
          },
          [fileEditor.commands],
        )}
        onCanvasDocumentUndoRedoStateChange={useCallback(
          (fileId: string, state: { canUndo: boolean; canRedo: boolean }) => {
            setRendererUndoRedoStateByFile((previous) => {
              const current = previous[fileId];
              if (current?.canUndo === state.canUndo && current?.canRedo === state.canRedo) {
                return previous;
              }
              return { ...previous, [fileId]: state };
            });
          },
          [],
        )}
        onRendererSaveNotify={useCallback(
          (dispatch: () => void) => {
            return fileEditor.eventBus!.on('file:saved', ({ source }) => {
              if (!shouldNotifyRendererSave(source)) {
                return;
              }
              dispatch();
            });
          },
          [fileEditor.eventBus],
        )}
        onRendererDocumentDispatchChange={useCallback(
          (dispatch: { save: () => void; undo: () => void; redo: () => void } | null) => {
            activeRendererDispatchRef.current = dispatch;
          },
          [],
        )}
        getRendererContent={useCallback(
          (fileId: string) => {
            const session = fileEditor.sessions?.getSession(fileId);
            return session?.workingContent;
          },
          [fileEditor.sessions],
        )}
        toolbarExtra={
          <PreviewToolbar
            previewT={previewT as (...args: any[]) => string}
            appMode={appMode}
            activeScenario={activeScenario}
            scenarioOptions={scenarioOptions}
            onActiveScenarioChange={setActiveScenario}
            fileInputRef={fileInputRef}
            onImportJSONFile={workspaceState.handleImportJSONFile}
            onExportJSON={handleExportJSON}
            onDownloadMarkdown={handleDownloadMarkdown}
            showSaveAction={jsonTransferVisibility.save}
            showImportJSON={jsonTransferVisibility.importJSON}
            showExportJSON={jsonTransferVisibility.exportJSON}
            showDownloadMarkdown={jsonTransferVisibility.downloadMarkdown}
            showHistoryActions={jsonTransferVisibility.history}
            isDirty={workspaceState.isDirty}
            isSaving={Boolean(
              workspaceState.tabSnapshot.activeTabId &&
              workspaceState.savingFileIds.has(workspaceState.tabSnapshot.activeTabId),
            )}
            canUndo={workspaceState.canUndo}
            canRedo={workspaceState.canRedo}
            shellGenerationLock={workspaceState.shellGenerationLock}
            onSave={workspaceState.handleSaveGuarded}
            onUndo={workspaceState.handleUndoGuarded}
            onRedo={workspaceState.handleRedoGuarded}
          />
        }
      >
        <PreviewCanvasStage
          appMode={appMode}
          activeScenario={activeScenario}
          schema={activeSchema}
          {...(canvasState.activeSubviewScope?.treeId
            ? { activeSubviewTreeId: canvasState.activeSubviewScope.treeId }
            : {})}
          {...(forcedOpenDialogId ? { forcedOpenDialogId } : {})}
          shellGenerationLock={workspaceState.shellGenerationLock}
          shellGenerationReason={workspaceState.shellGenerationReason}
          fileId={activeDocumentTab?.fileId ?? shellSnapshot.currentFileId ?? activeScenario}
          gatewayLoader={gatewayLoader}
          {...(gatewayExecutor ? { gatewayExecutor } : {})}
          fileLoader={fileLoader}
        />

        {!disableProjectChrome && (
          <ProjectManagerDialog
            open={showProjectManager}
            activeProjectId={runtimeProjectId}
            projects={recentProjects}
            tenantApplications={tenantApplications}
            tenantOptions={tenantOptions}
            selectedTopUnit={selectedTopUnit}
            tenantApplicationsLoading={tenantApplicationsLoading}
            onSelectTenant={onSelectTenant}
            gitlabUser={projectState.gitlabUser}
            gitlabService={services.gitlab}
            onClose={() => setShowProjectManager(false)}
            onSelectProject={projectState.handleSelectProject}
            onDeleteProject={projectState.handleDeleteProject}
            onCreateProject={onCreateProject}
          />
        )}
      </AppShell>

      {DialogPortal}
      {!disableProjectChrome && (projectState.isFirstLaunch || showWelcomeOverride) && (
        <WelcomeScreen
          projects={recentProjects}
          tenantApplications={tenantApplications}
          tenantOptions={tenantOptions}
          selectedTopUnit={selectedTopUnit}
          tenantApplicationsLoading={tenantApplicationsLoading}
          onSelectTenant={onSelectTenant}
          gitlabUser={projectState.gitlabUser}
          gitlabService={services.gitlab}
          onCreateProject={onCreateProject}
          onSelectProject={(config) => {
            projectState.handleSelectProject(config);
            setShowWelcomeOverride(false);
            setWelcomeInitialMode(undefined);
          }}
          initialMode={welcomeInitialMode}
          onClose={
            showWelcomeOverride
              ? () => {
                  setShowWelcomeOverride(false);
                  setWelcomeInitialMode(undefined);
                }
              : undefined
          }
        />
      )}
    </>
  );
}

function PreviewLocodeHost({ context }: { context: LocodeShellContext }) {
  const { message: messageApi } = antd.App.useApp();
  const { custom, closeCustom, DialogPortal } = useDialog();
  const { auth, projectBootstrap, previewShellProps } = useLocodePreviewHost({
    context,
    custom,
    closeCustom,
    notifyWarning: messageApi.warning,
  });

  useEffect(() => {
    const canonicalUrl = buildCanonicalProjectUrl(
      window.location.pathname,
      window.location.search,
      window.location.hash,
    );
    if (canonicalUrl) {
      window.history.replaceState(null, '', canonicalUrl);
    }
  }, []);

  const previewProps = {
    workspaceId: 'shenbi-locode-shell',
    ...(projectBootstrap.projectId !== undefined ? { projectId: projectBootstrap.projectId } : {}),
    ...(projectBootstrap.urlProjectIdOverride !== undefined
      ? { urlProjectIdOverride: projectBootstrap.urlProjectIdOverride }
      : {}),
    disableProjectChrome: false,
    ...(previewShellProps.title !== undefined ? { title: previewShellProps.title } : {}),
    ...(previewShellProps.subtitle !== undefined ? { subtitle: previewShellProps.subtitle } : {}),
    ...(previewShellProps.resolvedTenantName !== undefined
      ? { tenantName: previewShellProps.resolvedTenantName }
      : {}),
    ...(previewShellProps.resolvedTopUnit !== undefined
      ? { topUnit: previewShellProps.resolvedTopUnit }
      : {}),
    ...(previewShellProps.userName !== undefined ? { userName: previewShellProps.userName } : {}),
    ...(previewShellProps.userAvatarUrl !== undefined
      ? { userAvatarUrl: previewShellProps.userAvatarUrl }
      : {}),
    ...(previewShellProps.vfsAdapter !== undefined
      ? { vfsAdapter: previewShellProps.vfsAdapter }
      : {}),
    onLogout: previewShellProps.onLogout,
    onCreateProject: previewShellProps.onCreateProject,
    backendApplications: previewShellProps.backendApplications,
    tenantOptions: previewShellProps.tenantOptions,
    ...(previewShellProps.selectedTopUnit !== undefined
      ? { selectedTopUnit: previewShellProps.selectedTopUnit }
      : {}),
    tenantApplicationsLoading: previewShellProps.tenantApplicationsLoading,
    onSelectTenant: previewShellProps.onSelectTenant,
    locodeDatabaseHost: {
      ...(projectBootstrap.projectId ? { applicationId: projectBootstrap.projectId } : {}),
      ...(previewShellProps.resolvedTopUnit ? { topUnit: previewShellProps.resolvedTopUnit } : {}),
      ...(auth.state.user?.userCode ? { userCode: auth.state.user.userCode } : {}),
    },
  } satisfies PreviewShellAppProps;

  return (
    <>
      {auth.state.status === 'authenticated' && projectBootstrap.status === 'ready' ? (
        <PreviewShellAppContent {...previewProps} />
      ) : (
        <div
          className="theme-light"
          style={{
            height: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--bg-canvas)',
            color: 'var(--text-primary)',
          }}
        >
          <antd.Spin
            size="large"
            description={
              auth.state.status === 'checking'
                ? '正在校验乐扣登录状态...'
                : auth.state.status === 'authenticated'
                  ? '正在初始化项目...'
                  : '请先登录乐扣后台...'
            }
          />
        </div>
      )}
      {DialogPortal}
    </>
  );
}

export function PreviewShellApp(props: PreviewShellAppProps = {}) {
  return (
    <antd.App>
      <PreviewShellAppContent {...props} />
    </antd.App>
  );
}

function AppContent() {
  const locodeContext = useMemo(() => parseLocodeShellContext(), []);
  return <PreviewLocodeHost context={locodeContext} />;
}

export function App() {
  return (
    <antd.App>
      <AppContent />
    </antd.App>
  );
}
