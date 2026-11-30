import { createDisplayError } from '@shenbi/i18n/core';
import { previewText } from './frontend-i18n';
import { readWorkspaceConflictComparison } from './workspace-conflict-comparison';
import { WorkspaceRecoveryPanel } from './components/WorkspaceRecoveryPanel';
import { resolveFileIdentity, requireRuntimeFileId } from '@shenbi/editor-core';
import { waitForFileOpenPaint } from './utils/wait-for-file-open-paint';
import {
  getPreviewSearchWorkingContent,
  searchPreviewWorkspaceContent,
} from './features/search/workspace-search';
import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import * as antd from 'antd';
import { Eye } from 'lucide-react';
import { type PageSchema } from '@shenbi/schema';
import { useResourcePublication } from './hooks/useResourcePublication';
import {
  ResourcePublicationBadge,
  ResourcePublicationFolderBadge,
  ResourcePublicationPanel,
  ResourcePublicationToolbar,
  PublicationEntry,
} from './components/ResourcePublication';
import {
  isPublishableResourceType,
  needsResourcePublication,
  type ResourcePublicationTarget,
} from '../../locode-shell/src/locode/resource-publication';
import { DocumentsShell } from '@shenbi/editor-plugin-documents';
import { DatabaseResourceEditorHost } from '@shenbi/editor-plugin-database-er';
import {
  convertFigmaToPageSchema,
  parseFigmaImportPackage,
  type FigmaAssetManifest,
  type FigmaImportAsset,
  type FigmaImportMode,
} from '@shenbi/figma-importer';
import { sampleFigmaAdminPage } from '@shenbi/figma-importer/fixtures';
import {
  IndexedDBFileSystemAdapter,
  type FileContent,
  type FSNodeMetadata,
  type FSTreeNode,
  type FileTabState,
  type TabState,
  PageDocumentProvider,
  TabManager,
  createEditor,
  getSchemaNodeByTreeId,
  isFileTabState,
  isFileTabUnavailable,
  isFileSaveConflict,
  createFileSaveConflict,
  sameFileContent,
  getEditorCoreDisplayMessage,
  isPageSchemaDocType,
  isWorkbenchTabState,
  type VirtualFileSystemAdapter,
  type IdeHistoryOwner,
  type WorkspaceSyncRecoveryPreview,
} from '@shenbi/editor-core';
import type { GatewayExecutor } from '@shenbi/engine';
import {
  EXPRESSION_DIALOG_HOST_COMMAND_IDS,
  setExpressionCalculateHostCommandExecutor,
} from '@shenbi/expression-tools';
import {
  FORMULA_DIALOG_HOST_COMMAND_IDS,
  setFormulaDialogHostCommandExecutor,
} from '@shenbi/formula-tools';
import {
  AppShell,
  GatewayDebugHistoryScopeContext,
  TooltipButton,
  createWorkspacePersistenceService,
  LocodeCacheWorkspacePersistenceAdapter,
  isCommandBlockedDuringGeneration,
  type CodexMcpStatus,
  type ProjectDropdownItem,
  useHostCommandPolicy,
  useDialog,
  useEditorHostBridge,
  useEditorSession,
  usePluginContext,
  useScenarioSession,
  useTabManager,
  isRuntimePreviewableDocType,
  type JobRunRecord,
  type JobStatusController,
} from '@shenbi/editor-ui';
import { useCurrentLocale, useTranslation } from '@shenbi/i18n';
import { LocodeAuthUnavailable } from '../../locode-shell/src/locode/LocodeAuthUnavailable';
import {
  buildDocumentPortalLinks,
  buildPlatformPageUrl,
  platformBasePath,
  productDocumentsPath,
} from '../../documents/site-path';
import { templateText } from '@shenbi/editor-plugin-app-settings';
import { consumeTemplateImportHandoff } from '@shenbi/editor-plugin-app-settings/template-center';
import { FLOW_HOST_COMMAND_IDS } from '@shenbi/editor-plugin-workflow';
import {
  createMcpActivityController,
  type McpActivityController,
  type McpActivityControllerSnapshot,
  type McpActivityNavigationResult,
} from '@shenbi/editor-plugin-mcp-activity';
import type { McpActivityEventV1, McpActivityTarget } from '@shenbi/locode-mcp-activity';
import { PREVIEW_WORKSPACE_ID, getProjectDisplayName } from './constants';
import type { ActiveProjectConfig } from './constants';
import { loadProjectList } from './project-registry';
import { clearAllPreviewIndexedDatabases } from './project-registry';
import type { RuntimeProjectListItem } from './project-catalog';
import { useProjectPicker } from './hooks/useProjectPicker';
import { ApplicationPickerPage } from './ApplicationPickerPage';
import { PreviewCanvasStage } from './components/PreviewCanvasStage';
import { PreviewToolbar } from './components/PreviewToolbar';
import { fetchFigmaUrlImportSource } from './figma-url-import';
import { CodexMcpSetupDialog } from './locode/CodexMcpSetupDialog';
import { CODEX_MCP_SETUP_ACTION, CodexMcpSetupControlContext } from './locode/CodexMcpSetupControl';
import type { LocodeMcpTargetApplicationInput } from './locode/codex-mcp-setup';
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
import { OPEN_IM_COMMAND_ID } from '@shenbi/editor-plugin-im';
import {
  ConnectionProvider,
  createApi,
  type BackendRequest,
  type ChatFocusTarget,
} from '@shenbi/im';
import { readApplicationImConfig } from '@shenbi/im/config';
import { ChatWindow, useChatNotifications } from '@shenbi/im/runtime-chat';
import { LOCODE_PROJECT_FILE_COMMAND_IDS } from './features/project-files/project-files-host';
import {
  type AppMode,
  DEFAULT_RENDER_MODE,
  type LocodeWorkspaceChange,
  type RenderMode,
  type ScenarioKey,
} from './preview-types';
import {
  resolvePreviewMarkdownDownloadPayload,
  resolvePreviewFileToolbarVisibility,
} from './file-toolbar';
import {
  isMcpWorkspaceNodeSynchronized,
  planMcpWorkspaceNodeNavigation,
  resolveMcpWorkspaceTargetNode,
} from './mcp-workspace-navigation';
import type { LocodeShellContext } from '../../locode-shell/src/locode/context';
import {
  resolvePreviewComponentContract,
  resolvePreviewComponentContractSurface,
  resolvePreviewComponentContracts,
} from './component-contracts';
import {
  buildCanonicalLocodeAdminUrl,
  buildLocodeTenantWorkbenchUrl,
  LOCODE_ADMIN_WORKSPACE_ID,
  parseLocodeShellContext,
  resolveLocodeHostTopUnit,
  resolveLocodeShellWorkspaceId,
} from '../../locode-shell/src/locode/context';
import type {
  LocodeApplicationListItem,
  LocodeTenantOption,
} from '../../locode-shell/src/locode/application';
import { createLocodeAuthorizedFetch } from '../../locode-shell/src/locode/runtime-api';
import { LOCODE_RUNTIME_PREVIEW_QUERY_KEY } from '../../runtime-preview';
import {
  createLocodeMcpAccessToken,
  getAccessToken,
  listLocodeMcpAccessTokens,
  LocodeApiClient,
  resolveLocodeApiPrefix,
  revokeLocodeMcpAccessToken,
} from '../../locode-shell/src/locode/client';
import {
  createLocodeDatabaseResourceApi,
  type LocodeDatabaseResourceApi,
} from '../../locode-shell/src/locode/database-resources';
import {
  persistLocodeDatabaseResourceTableDesign,
  releaseLocodeDatabaseContext,
  retainLocodeDatabaseContext,
  type LocodeDatabaseCommandContext,
} from '../../locode-shell/src/locode/database-resource-host';
import type { LocodeFlowCommandContext } from '../../locode-shell/src/locode/flow-resource-host';
import { LocodeFlowModuleApi } from '../../locode-shell/src/locode/flow-module-resources';
import { LocodeFlowInstanceApi } from '../../locode-shell/src/locode/flow-instance-resources';
import { createLocodeAdminCommandBindings } from '../../locode-shell/src/locode/admin-command-bindings';
import {
  createFileVersionCommandBindings,
  isFileVersionScopeActive,
} from '../../locode-shell/src/locode/file-version-bindings';
import { createFlowReleaseCommandBindings } from '../../locode-shell/src/locode/flow-release-bindings';
import { bindDatabaseProjectGeneration } from '../../locode-shell/src/locode/database-project-generations';
import { buildRuntimePageUrl } from '../../application-runtime-path';
import {
  buildApplicationDocumentsEntryUrl,
  buildApplicationRuntimeEntryUrl,
  buildRuntimeAuthFragment,
  buildApplicationSwaggerEntryUrl,
  resolveApplicationsRuntimeBase,
} from '../../locode-shell/src/locode/application-runtime-url';
import { useLocodeAuth, resolveLocodeUserAvatarUrl } from '../../locode-shell/src/locode/auth';
import { useLocodePreviewHost } from '../../locode-shell/src/locode/useLocodePreviewHost';
import type { LocodeExternalWorkspaceChange } from '../../locode-shell/src/locode/external-workspace-change';
import type { LocodeMcpActivityBatch } from '../../locode-shell/src/locode/mcp-realtime-activity';
import {
  isDictionaryWriteToolName,
  readDictionaryCatalogCodeFromOperationId,
  refreshDictionaryWorkbench,
} from './dictionary-mcp-refresh';

export { canSchemaNodeAcceptCanvasChildren, resolveCanvasDropPosition };

const TITLE_BAR_TENANT_APPLICATION_LIMIT = 5;
const LOCODE_ADMIN_WORKSPACE_PROJECT_ID = 'locode-admin-workspace';

interface LocodeRemoteFileTreeRefreshResult {
  changed?: boolean;
  changedFileIds?: string[];
  workspaceRevision?: string;
}

type LocodeRemoteRefreshVfsAdapter = VirtualFileSystemAdapter & {
  refreshRemoteFileTree?: (projectId: string) => Promise<LocodeRemoteFileTreeRefreshResult>;
};

function getRemoteFileTreeRefresh(
  vfs: VirtualFileSystemAdapter,
): ((projectId: string) => Promise<LocodeRemoteFileTreeRefreshResult>) | undefined {
  const adapter = vfs as LocodeRemoteRefreshVfsAdapter;
  return typeof adapter.refreshRemoteFileTree === 'function'
    ? adapter.refreshRemoteFileTree.bind(adapter)
    : undefined;
}

export function hasReachedWorkspaceRevision(
  current: string | undefined,
  target: string | undefined,
) {
  if (!target) return true;
  if (!current) return false;
  if (current === target) return true;
  if (/^\d+$/.test(current) && /^\d+$/.test(target)) {
    return BigInt(current) >= BigInt(target);
  }
  const currentTime = Date.parse(current);
  const targetTime = Date.parse(target);
  return Number.isFinite(currentTime) && Number.isFinite(targetTime) && currentTime >= targetTime;
}

function isReloadableExternalDocType(docType: string | undefined): boolean {
  return Boolean(
    docType &&
    (isPageSchemaDocType(docType) ||
      docType === 'api' ||
      docType === 'flow' ||
      docType === 'react-page'),
  );
}

function getDatabaseResourceId(value: unknown): string | undefined {
  if (!isPlainRecord(value)) return undefined;
  const resourceId = value.resourceId;
  if (typeof resourceId === 'string' && resourceId.trim()) return resourceId.trim();
  const locodeResource = value.locodeResource;
  if (!isPlainRecord(locodeResource)) return undefined;
  const serviceId = locodeResource.serviceId;
  return typeof serviceId === 'string' && serviceId.trim() ? serviceId.trim() : undefined;
}

const EMPTY_MCP_ACTIVITY_SNAPSHOT: McpActivityControllerSnapshot = {
  records: [],
  unreadCount: 0,
  followMode: 'smart',
};

export function readNavigationOutcome(value: unknown): McpActivityNavigationResult {
  if (!isPlainRecord(value))
    return {
      outcome: 'failed',
      get message() {
        return previewText('theDesignerDidNotReturnAnOpenResult');
      },
    };
  if (value.opened === true || value.revealed === true) return { outcome: 'opened' };
  const reason = typeof value.reason === 'string' ? value.reason : 'not-found';
  return {
    outcome:
      reason === 'not-found'
        ? 'not-found'
        : reason === 'dirty' || reason === 'conflict'
          ? 'conflict'
          : 'failed',
    message: reason === 'dirty' ? previewText('unsavedLocalContentHasBeenPreserved') : reason,
  };
}

function toLocodeWorkspaceEventPath(path: string): string {
  const normalized = path.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/g, '');
  if (!normalized || normalized === '/') return '/workspace';
  if (normalized === '/workspace' || normalized.startsWith('/workspace/')) return normalized;
  if (normalized === 'workspace' || normalized.startsWith('workspace/')) return `/${normalized}`;
  return normalized.startsWith('/') ? `/workspace${normalized}` : `/workspace/${normalized}`;
}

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

export interface LocodeMcpActiveTargetContext {
  backendApplications: LocodeApplicationListItem[];
  tenantOptions?: LocodeTenantOption[] | undefined;
  hostApplicationId?: string | undefined;
  runtimeApplicationId?: string | undefined;
  activeProject?: ActiveProjectConfig | undefined;
  hostTopUnit?: string | undefined;
  titleBarTopUnit?: string | undefined;
}

export function resolveLocodeMcpActiveTarget(
  context: LocodeMcpActiveTargetContext,
): LocodeMcpTargetApplicationInput {
  const normalize = (value?: string) => value?.trim() || '';
  const hostApplicationId = normalize(context.hostApplicationId);
  const runtimeApplicationId = normalize(context.runtimeApplicationId);
  const activeApplicationId = normalize(context.activeProject?.applicationId);
  const applicationId = hostApplicationId || runtimeApplicationId || activeApplicationId;
  if (!applicationId) {
    return {};
  }

  const applicationIds = new Set(
    [hostApplicationId, runtimeApplicationId, activeApplicationId].filter(Boolean),
  );
  const backendMatches = context.backendApplications.filter(
    (application) => normalize(application.applicationId) === applicationId,
  );
  const backendApplication = backendMatches.length === 1 ? backendMatches[0] : undefined;
  if (!backendApplication) {
    return {
      applicationId,
      verificationIssue:
        backendMatches.length > 1 || applicationIds.size > 1
          ? 'context-conflict'
          : 'missing-backend-record',
    };
  }

  const backendTopUnit = normalize(backendApplication.topUnit);
  const activeProjectMatches = Boolean(
    activeApplicationId === applicationId ||
    (!activeApplicationId &&
      (normalize(context.activeProject?.id) === applicationId ||
        normalize(context.activeProject?.vfsProjectId) === applicationId)),
  );
  const topUnits = new Set(
    [
      backendTopUnit,
      normalize(context.hostTopUnit),
      activeProjectMatches ? normalize(context.activeProject?.topUnit) : '',
      normalize(context.titleBarTopUnit),
    ].filter(Boolean),
  );
  const tenantName =
    normalize(backendApplication.tenantName) ||
    normalize(
      context.tenantOptions?.find(
        (tenantOption) => normalize(tenantOption.topUnit) === backendTopUnit,
      )?.tenantName,
    );
  const contextConflict = applicationIds.size > 1 || topUnits.size > 1;

  return {
    applicationId,
    ...(normalize(backendApplication.appName)
      ? { applicationName: normalize(backendApplication.appName) }
      : {}),
    ...(backendTopUnit ? { topUnit: backendTopUnit } : {}),
    ...(tenantName ? { tenantName } : {}),
    ...(contextConflict ? { verificationIssue: 'context-conflict' as const } : {}),
  };
}

type ImportMetaWithOptionalEnv = ImportMeta & {
  env?: {
    BASE_URL?: string;
    VITE_DOCUMENTS_URL?: string;
    VITE_LOCODE_MCP_STATUS_TOKEN?: string;
  };
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickRecordString(value: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const item = value[key];
    if (typeof item === 'string' && item.trim()) {
      return item.trim();
    }
  }
  return undefined;
}

async function readBrowserFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
        return;
      }
      reject(createDisplayError(() => previewText('fileReaderBuffer')));
    };
    reader.onerror = () =>
      reject(reader.error ?? createDisplayError(() => previewText('fileReadFailed')));
    reader.readAsArrayBuffer(file);
  });
}

function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

interface ApplicationsRuntimeUrlOptions {
  isLocalDev?: boolean | undefined;
  applicationsOrigin?: string | undefined;
  applicationsPublicBase?: string | undefined;
}

export function buildApplicationsRuntimePageUrl(
  input: {
    pageId: string;
    applicationId: string;
    token?: string | undefined;
    standalone?: boolean | undefined;
    draftPreview?: boolean | undefined;
    issueNo?: string | number | undefined;
    issueTaskId?: string | undefined;
    ideOrigin?: string | undefined;
    query?: Record<string, string | number | boolean | undefined> | undefined;
  },
  options: ApplicationsRuntimeUrlOptions = {},
): string {
  const base = new URL(resolveApplicationsRuntimeBase(options), window.location.origin);
  const url = buildRuntimePageUrl(base, input.applicationId, input.pageId, {
    standalone: input.standalone === true,
    draftPreview: input.draftPreview === true,
  });
  const params = url.searchParams;
  if (input.issueNo !== undefined) {
    params.set('sourceIssueNo', String(input.issueNo));
  }
  if (input.issueTaskId) {
    params.set('sourceIssueTaskId', input.issueTaskId);
  }
  if (input.issueTaskId && input.ideOrigin) {
    params.set('sourceIdeOrigin', input.ideOrigin);
  }
  // 附加业务参数（工作流任务上下文等），自动成为目标页 params.*
  for (const [key, value] of Object.entries(input.query ?? {})) {
    if (
      key === LOCODE_RUNTIME_PREVIEW_QUERY_KEY ||
      key === 'token' ||
      key === 'unit' ||
      key === 'view' ||
      key === 'applicationId'
    ) {
      continue;
    }
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      params.set(key, String(value));
    }
  }
  url.hash = buildRuntimeAuthFragment(input.token);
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

export function resolveShellEntryWorkbenchMode({
  usesEmbeddedProject,
  isExplicitAdminEntry,
}: {
  usesEmbeddedProject: boolean;
  isExplicitAdminEntry: boolean;
}): 'ide' | 'admin' | undefined {
  if (usesEmbeddedProject) {
    return 'ide';
  }
  if (isExplicitAdminEntry) {
    return 'admin';
  }
  return undefined;
}

export function shouldRestoreProjectShellTab(tab: TabState): boolean {
  return !isWorkbenchTabState(tab) || !tab.viewId.startsWith('admin.');
}

/** Keep renderer command bindings alive while providers refresh within the same workspace. */
export function useLocodeDatabaseWorkspaceContext(
  workspaceScope: string,
  nextContext: LocodeDatabaseCommandContext | undefined,
): LocodeDatabaseCommandContext | undefined {
  const latestContextRef = useRef(nextContext);
  latestContextRef.current = nextContext;
  const activeContextRef = useRef<LocodeDatabaseCommandContext | undefined>(undefined);
  const hasContext = Boolean(nextContext);
  const binding = useMemo(() => {
    const initial = latestContextRef.current;
    if (!initial) return undefined;
    const services = { current: initial };
    const scoped: LocodeDatabaseCommandContext = {
      ...initial,
      isActive: () =>
        activeContextRef.current === scoped && (services.current.isActive?.() ?? true),
    };
    return { context: scoped, services };
  }, [workspaceScope, hasContext]);
  const context = binding?.context;
  if (binding && nextContext) {
    binding.services.current = nextContext;
    for (const key of Object.keys(binding.context) as Array<keyof LocodeDatabaseCommandContext>) {
      if (key !== 'isActive' && !(key in nextContext)) delete binding.context[key];
    }
    Object.assign(binding.context, nextContext, { isActive: binding.context.isActive });
  }
  activeContextRef.current = context;
  useEffect(() => {
    if (context) {
      activeContextRef.current = context;
      retainLocodeDatabaseContext(context);
    }
    return () => {
      if (context) {
        if (activeContextRef.current === context) activeContextRef.current = undefined;
        releaseLocodeDatabaseContext(context);
      }
    };
  }, [context]);
  return context;
}

function isAdminShellReady(input: {
  projectBootstrap: { status: string; urlProjectIdOverride?: string | null | undefined };
  selectedTopUnit?: string | undefined;
  resolvedTopUnit?: string | undefined;
  tenantApplicationsLoading: boolean;
}): boolean {
  if (input.projectBootstrap.status !== 'ready') {
    return false;
  }
  if (input.projectBootstrap.urlProjectIdOverride !== null) {
    return true;
  }
  return (
    Boolean(input.selectedTopUnit ?? input.resolvedTopUnit) && !input.tenantApplicationsLoading
  );
}

export function isProjectHelpRoute(pathname: string): boolean {
  const hostPath = platformBasePath(import.meta.env.BASE_URL);
  return pathname.replace(/\/+$/, '') === buildPlatformPageUrl('helpdoc', hostPath);
}

function openDocumentsLogin(): void {
  const hostPath = platformBasePath(import.meta.env.BASE_URL);
  window.location.assign(buildDocumentPortalLinks(hostPath, window.location).login);
}

export function ProjectHelpPage() {
  const context = useMemo(() => parseLocodeShellContext(), []);
  const auth = useLocodeAuth(context);
  const client = useMemo(() => new LocodeApiClient(), []);
  const applicationId = context.applicationId ?? '';
  const sessionUser = auth.state.status === 'authenticated' ? auth.state.user : undefined;
  const avatarUrl = resolveLocodeUserAvatarUrl(sessionUser);
  const user = sessionUser
    ? {
        displayName: sessionUser.displayName,
        ...(avatarUrl ? { avatarUrl } : {}),
      }
    : undefined;

  if (auth.state.status === 'unavailable')
    return (
      <LocodeAuthUnavailable
        error={auth.state.error}
        onRetry={() => {
          void auth.refreshSession();
        }}
      />
    );
  return (
    <DocumentsShell
      status={auth.state.status}
      user={user}
      onLogout={() => void auth.logout()}
      onLogin={openDocumentsLogin}
      applicationId={applicationId}
      applicationName={context.appName}
      clientAdapter={client}
      userCode={sessionUser?.userCode}
    />
  );
}

export interface PreviewShellAppProps {
  ideHistoryOwner?: IdeHistoryOwner | undefined;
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
  unitAsImGroup?: boolean | undefined;
  userTenantRoleName?: string;
  onLogout?: () => void;
  allowCreateLocalProjects?: boolean | undefined;
  hostProject?: ActiveProjectConfig | undefined;
  refreshApplicationDirectory?: (() => void) | undefined;
  backendApplications?: LocodeApplicationListItem[] | undefined;
  tenantOptions?: LocodeTenantOption[] | undefined;
  selectedTopUnit?: string | undefined;
  tenantApplicationsLoading?: boolean | undefined;
  onSelectTenant?: ((topUnit: string) => Promise<void> | void) | undefined;
  documentsUrl?: string | undefined;
  onOpenDocuments?: (() => void) | undefined;
  showCodexMcpSetup?: boolean | undefined;
  codexMcpStatus?: CodexMcpStatus | undefined;
  codexMcpConnected?: boolean | undefined;
  codexMcpStatusScope?: string | undefined;
  onRegenerateCodexMcpStatusScope?: (() => string | undefined) | undefined;
  externalWorkspaceChange?: LocodeExternalWorkspaceChange | undefined;
  externalMcpActivityBatch?: LocodeMcpActivityBatch | undefined;
  acknowledgeMcpActivityBatch?: ((batchId: string) => void) | undefined;
  locodeDatabaseHost?:
    | {
        applicationId?: string;
        moduleId?: string;
        topUnit?: string;
        userCode?: string;
        tenantRole?: string;
        isSystemAdmin?: boolean;
      }
    | undefined;
}

function PreviewShellAppContent({
  ideHistoryOwner,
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
  unitAsImGroup,
  userTenantRoleName,
  onLogout,
  allowCreateLocalProjects = true,
  hostProject,
  refreshApplicationDirectory,
  backendApplications = [],
  tenantOptions = [],
  selectedTopUnit,
  tenantApplicationsLoading = false,
  onSelectTenant,
  documentsUrl = (import.meta as ImportMetaWithOptionalEnv).env?.VITE_DOCUMENTS_URL?.trim() ||
    undefined,
  onOpenDocuments,
  showCodexMcpSetup = false,
  codexMcpStatus,
  codexMcpConnected = false,
  codexMcpStatusScope,
  onRegenerateCodexMcpStatusScope,
  externalWorkspaceChange,
  externalMcpActivityBatch,
  acknowledgeMcpActivityBatch,
  locodeDatabaseHost,
}: PreviewShellAppProps = {}) {
  const { message: messageApi } = antd.App.useApp();
  const mcpTokenClient = useMemo(() => new LocodeApiClient(), []);
  const { t: previewT } = useTranslation('preview');
  const { t: filesT } = useTranslation('pluginFiles');
  const currentLocale = useCurrentLocale();
  const appMode: AppMode = 'shell';
  const [activeScenario, setActiveScenario] = useState<ScenarioKey>('user-management');
  const [renderMode, setRenderMode] = useState<RenderMode>(DEFAULT_RENDER_MODE);
  const [imWindow, setImWindow] = useState<{
    open: boolean;
    scopeKey: string;
    focusTarget: ChatFocusTarget | undefined;
    modal: boolean;
  }>();
  const [showCodexMcpSetupDialog, setShowCodexMcpSetupDialog] = useState(false);
  const [showWelcomeOverride, setShowWelcomeOverride] = useState(false);
  const [rendererUndoRedoStateByFile, setRendererUndoRedoStateByFile] = useState<
    Record<string, { canUndo: boolean; canRedo: boolean }>
  >({});
  const activeRendererDispatchRef = useRef<{
    fileId: string;
    save: () => Promise<void>;
    undo: () => void;
    redo: () => void;
    getWorkingDocument: () => FileContent;
    replaceWorkingDocument: (content: FileContent) => void;
  } | null>(null);
  const locodeDatabasePersistenceRef = useRef<{
    api?: LocodeDatabaseResourceApi | undefined;
    context?: LocodeDatabaseCommandContext | undefined;
  }>({});
  const figmaFileInputRef = useRef<HTMLInputElement>(null);
  const figmaObjectUrlsRef = useRef<string[]>([]);
  const [figmaImportDialogOpen, setFigmaImportDialogOpen] = useState(false);
  const [figmaImportUrl, setFigmaImportUrl] = useState('');
  const [figmaImportToken, setFigmaImportToken] = useState('');
  const [figmaImportMode, setFigmaImportMode] = useState<FigmaImportMode>('pixel');
  const [figmaImporting, setFigmaImporting] = useState(false);
  const { confirm: dialogConfirm, prompt: dialogPrompt, DialogPortal } = useDialog();

  useEffect(() => {
    try {
      window.localStorage.removeItem('shenbi:preview:figma-token');
    } catch {
      // The imported file and token can both be used without browser storage.
    }
    return () => {
      figmaObjectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      figmaObjectUrlsRef.current = [];
    };
  }, []);

  const usesEmbeddedProject = Boolean(projectId);
  const isExplicitAdminEntry = !usesEmbeddedProject && urlProjectIdOverride === null;
  const initialIssueWorkbenchView = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const action = params.get('issueAction');
    if (action === 'view' && params.get('issueTaskId')) {
      return {
        viewId: 'issues.detail',
        instanceId: params.get('issueTaskId')!,
        get label() {
          return previewText('taskDetails');
        },
        preview: false,
        params: { taskId: params.get('issueTaskId')! },
      };
    }
    if (action !== 'create') return undefined;
    const issueResourceType = params.get('issueResourceType');
    const issueResourceId = params.get('issueResourceId');
    const issueResourceName = params.get('issueResourceName');
    const issueTemplateId = params.get('issueTemplateId');
    return {
      viewId: 'issues.compose',
      instanceId: 'new',
      get label() {
        return previewText('newTask');
      },
      preview: false,
      params: {
        issueTemplateId:
          issueTemplateId === 'bug' ||
          issueTemplateId === 'feature' ||
          issueTemplateId === 'task' ||
          issueTemplateId === 'blank'
            ? issueTemplateId
            : 'bug',
        ...(issueResourceType === 'page' || issueResourceType === 'api'
          ? { issueResourceType }
          : {}),
        ...(issueResourceId ? { issueResourceId } : {}),
        ...(issueResourceName ? { issueResourceName } : {}),
      },
    };
  }, []);
  const initialWorkbenchView = useMemo(
    () =>
      isExplicitAdminEntry
        ? {
            viewId: 'admin.myApplications',
            get label() {
              return previewText('myApplications');
            },
          }
        : initialIssueWorkbenchView,
    [initialIssueWorkbenchView, isExplicitAdminEntry],
  );
  const initialWorkbenchModeId = resolveShellEntryWorkbenchMode({
    usesEmbeddedProject,
    isExplicitAdminEntry,
  });
  const persistenceAdapter = useMemo(() => new LocodeCacheWorkspacePersistenceAdapter(), []);
  const workspacePersistence = useMemo(
    () => createWorkspacePersistenceService(workspaceId, persistenceAdapter),
    [persistenceAdapter, workspaceId],
  );
  const { urlProjectId: parsedUrlProjectId, navigateToProject } = useProjectIdFromUrl();
  const urlProjectId =
    urlProjectIdOverride === undefined ? (parsedUrlProjectId ?? undefined) : urlProjectIdOverride;
  const projectState = usePreviewProjectState({
    urlProjectId,
    localPreview: allowCreateLocalProjects,
    hostProject,
  });
  const runtimeProjectId = isExplicitAdminEntry
    ? ''
    : (projectId ?? projectState.activeProjectId ?? urlProjectId ?? '');
  const workspaceProjectId = isExplicitAdminEntry
    ? LOCODE_ADMIN_WORKSPACE_PROJECT_ID
    : runtimeProjectId;
  const comparedMcpVersions = useRef(
    new Map<string, WorkspaceSyncRecoveryPreview['remoteRevisions']>(),
  );
  useEffect(() => {
    comparedMcpVersions.current.clear();
  }, [runtimeProjectId, vfsAdapter]);
  const [mcpActivityController, setMcpActivityController] = useState<
    McpActivityController | undefined
  >(undefined);
  const [mcpActivitySnapshot, setMcpActivitySnapshot] = useState<McpActivityControllerSnapshot>(
    EMPTY_MCP_ACTIVITY_SNAPSHOT,
  );
  useEffect(() => {
    if (!runtimeProjectId || !codexMcpStatusScope) {
      setMcpActivityController(undefined);
      return undefined;
    }
    const controller = createMcpActivityController({
      applicationId: runtimeProjectId,
      statusScope: codexMcpStatusScope,
    });
    setMcpActivityController(controller);
    return () => controller.dispose();
  }, [codexMcpStatusScope, runtimeProjectId]);
  useEffect(() => {
    if (!mcpActivityController) {
      setMcpActivitySnapshot(EMPTY_MCP_ACTIVITY_SNAPSHOT);
      return undefined;
    }
    const updateSnapshot = () => setMcpActivitySnapshot(mcpActivityController.getSnapshot());
    updateSnapshot();
    return mcpActivityController.subscribe(updateSnapshot);
  }, [mcpActivityController]);
  const canShowCodexMcpSetup = showCodexMcpSetup;
  const handleOpenCodexMcpSetup = useCallback(() => setShowCodexMcpSetupDialog(true), []);
  const codexMcpSetupControl = useMemo(
    () => ({
      enabled: canShowCodexMcpSetup,
      status: codexMcpStatus,
      connected: codexMcpConnected,
      onOpen: handleOpenCodexMcpSetup,
    }),
    [canShowCodexMcpSetup, codexMcpStatus, codexMcpConnected, handleOpenCodexMcpSetup],
  );
  const currentProjectTopUnit = locodeDatabaseHost
    ? locodeDatabaseHost.topUnit
    : (topUnit ?? projectState.activeProjectConfig?.topUnit);
  const handleOpenDocuments = useCallback(() => {
    if (onOpenDocuments) {
      onOpenDocuments();
      return;
    }
    const currentProjectId = projectId ?? projectState.activeProjectId ?? urlProjectId ?? '';
    const targetUrl = currentProjectId
      ? buildApplicationDocumentsEntryUrl(currentProjectId, {
          currentOrigin: window.location.origin,
        })
      : (documentsUrl ?? productDocumentsPath(import.meta.env.BASE_URL));
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  }, [onOpenDocuments, projectId, projectState.activeProjectId, documentsUrl, urlProjectId]);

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

  const { mergedProjects, recentProjects, tenantApplications, openProject } = useProjectPicker({
    ideHistoryOwner,
    localPreview: allowCreateLocalProjects,
    backendApplications,
    selectedTopUnit,
    onSelectTenant,
    onSelectProject: projectState.handleSelectProject,
    activeProject: projectState.activeProjectConfig,
    enabled: !disableProjectChrome,
  });
  const projectList = useMemo(
    () =>
      recentProjects.map((project) => ({
        id: project.id ?? project.vfsProjectId,
        name: getProjectDisplayName(project),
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
  const titleBarTopUnit = currentProjectTopUnit;
  const previewApplicationId = (
    locodeDatabaseHost?.applicationId ?? projectState.activeProjectConfig?.applicationId
  )?.trim();
  const handlePreviewApplication = useCallback(() => {
    if (!previewApplicationId) return;
    const runtimeUrl = buildApplicationRuntimeEntryUrl(previewApplicationId, {
      draftPreview: true,
      token: getAccessToken(),
    });
    const opened = window.open(runtimeUrl, '_blank');
    if (!opened) {
      void messageApi.warning(previewText('theBrowserBlockedTheNewWindowAllowPopUpsAndRetry'));
    }
  }, [messageApi, previewApplicationId]);
  const handleOpenTenantWorkbench = useCallback(() => {
    const url = buildLocodeTenantWorkbenchUrl(titleBarTopUnit);
    if (url) window.location.assign(url);
  }, [titleBarTopUnit]);
  const resolvedHostTopUnit = locodeDatabaseHost?.topUnit;
  const locodeMcpTargetApplication = useMemo<LocodeMcpTargetApplicationInput>(
    () =>
      resolveLocodeMcpActiveTarget({
        backendApplications,
        tenantOptions,
        ...(locodeDatabaseHost?.applicationId
          ? { hostApplicationId: locodeDatabaseHost.applicationId }
          : {}),
        ...(runtimeProjectId ? { runtimeApplicationId: runtimeProjectId } : {}),
        ...(projectState.activeProjectConfig
          ? { activeProject: projectState.activeProjectConfig }
          : {}),
        ...(locodeDatabaseHost?.topUnit ? { hostTopUnit: locodeDatabaseHost.topUnit } : {}),
        ...(titleBarTopUnit ? { titleBarTopUnit } : {}),
      }),
    [
      backendApplications,
      locodeDatabaseHost?.applicationId,
      locodeDatabaseHost?.topUnit,
      projectState.activeProjectConfig,
      runtimeProjectId,
      tenantOptions,
      titleBarTopUnit,
    ],
  );

  const browserTitleName = isExplicitAdminEntry
    ? (tenantOptions.find((tenant) => tenant.topUnit === (selectedTopUnit ?? topUnit))
        ?.tenantName ?? tenantName)
    : (title ?? getProjectDisplayName(projectState.activeProjectConfig));

  useEffect(() => {
    const displayName = browserTitleName?.trim();
    document.title = displayName
      ? previewText('platformBrowserTitle', { name: displayName })
      : previewText('locodePlatform');
  }, [browserTitleName, currentLocale]);
  const vfs = useMemo<VirtualFileSystemAdapter>(
    () => vfsAdapter ?? new IndexedDBFileSystemAdapter(),
    [vfsAdapter],
  );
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
        projectId: workspaceProjectId,
        beforeFileLoad: waitForFileOpenPaint,
      }),
  });
  // App-level command channel for the workspace host: locode.* host commands
  // (locodeAdminCommandBindings + plugin-contributed commands) are dispatched
  // by executeAppCommand, which is created further below. Forward through refs
  // so the workspace host (created before them) can still reach the channel.
  const appCommandExecutorRef = useRef<
    ((commandId: string, payload?: unknown) => Promise<unknown>) | undefined
  >(undefined);
  const hostCommandHandlersRef = useRef<Record<string, unknown>>({});
  const workspaceHostCommands = useMemo(
    () => ({
      execute: (commandId: string, payload?: unknown): Promise<unknown> => {
        const executor = appCommandExecutorRef.current;
        if (!executor) {
          return Promise.reject(
            createDisplayError(() => previewText('commandMissing', { id: commandId })),
          );
        }
        return executor(commandId, payload);
      },
      has: (commandId: string): boolean =>
        Boolean(hostCommandHandlersRef.current[commandId]) ||
        Boolean(fileEditor.commands.has?.(commandId)),
    }),
    [fileEditor.commands],
  );
  const documentTabSnapshot = useTabManager(tabManager);
  const fileVersionActivationRef = useRef({ fileId: tabManager.getActiveTabId(), activation: 0 });
  useEffect(
    () =>
      tabManager.subscribe(() => {
        const fileId = tabManager.getActiveTabId();
        if (fileVersionActivationRef.current.fileId !== fileId) {
          fileVersionActivationRef.current = {
            fileId,
            activation: fileVersionActivationRef.current.activation + 1,
          };
        }
      }),
    [tabManager],
  );
  const documentTabsRef = useRef(documentTabSnapshot.tabs);
  documentTabsRef.current = documentTabSnapshot.tabs;
  const activeDocumentTab = useMemo(() => {
    const tab = documentTabSnapshot.tabs.find(
      (item) => item.fileId === documentTabSnapshot.activeTabId,
    );
    return isFileTabState(tab) ? tab : undefined;
  }, [documentTabSnapshot.activeTabId, documentTabSnapshot.tabs]);
  const activeEditorTab = useMemo<TabState | undefined>(() => {
    return documentTabSnapshot.tabs.find((item) => item.fileId === documentTabSnapshot.activeTabId);
  }, [documentTabSnapshot.activeTabId, documentTabSnapshot.tabs]);
  const fileToolbarVisibility = useMemo(
    () =>
      resolvePreviewFileToolbarVisibility({
        appMode,
        activeTab: activeEditorTab,
      }),
    [activeEditorTab, appMode],
  );
  const pageDocumentProvider = useMemo(() => {
    if (
      !activeDocumentTab ||
      isFileTabUnavailable(activeDocumentTab) ||
      !isPageSchemaDocType(activeDocumentTab.docType)
    ) {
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
    if (appMode !== 'shell' || !activeDocumentTab || isFileTabUnavailable(activeDocumentTab)) {
      return undefined;
    }

    if (!isPageSchemaDocType(activeDocumentTab.docType)) {
      const undoRedoState = rendererUndoRedoStateByFile[activeDocumentTab.fileId] ?? {
        canUndo: false,
        canRedo: false,
      };
      return {
        fileId: activeDocumentTab.fileId,
        docType: activeDocumentTab.docType,
        state: {
          isDirty: activeDocumentTab.isDirty,
          canUndo: undoRedoState.canUndo,
          canRedo: undoRedoState.canRedo,
        },
        actions: {
          save: async () => {
            const rendererDispatch =
              activeRendererDispatchRef.current?.fileId === activeDocumentTab.fileId
                ? activeRendererDispatchRef.current
                : null;
            if (rendererDispatch) {
              await rendererDispatch.save();
              const savedSession = fileEditor.sessions?.getSession(activeDocumentTab.fileId);
              const saved = savedSession?.persistedContent;
              if (
                activeDocumentTab.docType === 'tableDesign' &&
                savedSession &&
                !savedSession.dirty &&
                savedSession.savedRevision === savedSession.revision &&
                saved &&
                typeof saved === 'object' &&
                'type' in saved &&
                saved.type === 'database-er-module-table-design'
              )
                return;
            }
            await fileEditor.commands.execute('tab.saveFile', {
              fileId: activeDocumentTab.fileId,
              source: 'manual',
            });
            if (activeDocumentTab.docType !== 'tableDesign') {
              return;
            }
            const { api, context } = locodeDatabasePersistenceRef.current;
            if (!rendererDispatch && api && context) {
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
      docType: activeDocumentTab.docType,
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
    activeProjectId: workspaceProjectId,
    activeProjectName: isExplicitAdminEntry
      ? undefined
      : getProjectDisplayName(projectState.activeProjectConfig),
    activeScenarioSnapshot,
    fileEditor,
    hostCommands: workspaceHostCommands,
    previewT: (key: string) => previewT(key),
    filesT: (key: string) => filesT(key),
    shellSnapshot,
    tabManager,
    vfs,
    activeDocument,
    dialogs: workspaceDialogs,
    messageApi,
  });

  const publicationEnabled = Boolean(
    locodeDatabaseHost?.applicationId && 'flushPendingChanges' in vfs && vfs.flushPendingChanges,
  );
  const savePublicationFile = useCallback(
    async (fileId: string) => {
      if (workspaceState.notifyGenerationLock())
        throw createDisplayError(() =>
          previewText('thePageIsBeingGeneratedWaitForCompletionBeforePublishing'),
        );
      const tab = tabManager.getTab(fileId);
      if (!tab || !isFileTabState(tab))
        throw createDisplayError(() => previewText('thePageToSaveWasClosedReopenItAndRetry'));
      if (isFileTabUnavailable(tab))
        throw createDisplayError(() =>
          previewText('fileContentHasNotFinishedLoadingLoadItSuccessfullyBeforePublishing'),
        );
      if (tabManager.getActiveTabId() === fileId && !isPageSchemaDocType(tab.docType)) {
        const renderer = activeRendererDispatchRef.current;
        if (renderer?.fileId === fileId) await renderer.save();
      }
      const result = (await fileEditor.commands.execute('tab.saveFile', {
        fileId,
        source: 'external',
      })) as { saved?: boolean } | undefined;
      if (!result?.saved) throw createDisplayError(() => previewText('theDraftCouldNotBeSaved'));
    },
    [fileEditor, tabManager, workspaceState.notifyGenerationLock],
  );
  const publication = useResourcePublication({
    enabled: publicationEnabled && workspaceState.vfsInitialized,
    applicationId: locodeDatabaseHost?.applicationId ?? runtimeProjectId ?? '',
    projectId: workspaceProjectId,
    vfs,
    activeFileId: activeDocumentTab?.fileId,
    getDirtyFileIds: () =>
      new Set(
        tabManager
          .getTabs()
          .filter((tab) => tab.kind === 'file' && tab.isDirty)
          .map((tab) => tab.fileId),
      ),
    // Session revisions also advance on tab/selection bookkeeping. Compare content so
    // switching tabs during a batch does not reject unchanged working copies.
    getFileRevision: (fileId) =>
      JSON.stringify(fileEditor.sessions?.getSession(fileId)?.workingContent),
    saveFile: savePublicationFile,
  });
  const activePublicationTarget = publication.targets.find(
    (target) => target.fileId === activeDocumentTab?.fileId,
  );
  const activePublicationDirty = Boolean(
    activePublicationTarget?.relatedFileIds.some((id) => workspaceState.dirtyFileIds.has(id)),
  );
  const publicationCount = publication.targets.filter((target) =>
    needsResourcePublication(target, workspaceState.dirtyFileIds),
  ).length;
  const publishSelectedResources = useCallback(
    async (targets: ResourcePublicationTarget[]) => {
      if (workspaceState.notifyGenerationLock()) return;
      const results = await publication.publish(targets);
      const failures = results.filter((result) => result.phase === 'failed');
      if (failures.length) {
        messageApi.error(previewText('publicationFailureCount', { count: failures.length }));
        publication.setOpen(true);
      } else if (results.length) {
        messageApi.success(
          results.some((result) => result.phase === 'success')
            ? previewText('published')
            : previewText('theSelectedContentIsAlreadyUpToDate'),
        );
      }
    },
    [publication, workspaceState.notifyGenerationLock, messageApi],
  );
  const openPublicationPage = useCallback(
    async (target: ResourcePublicationTarget, draft: boolean) => {
      const applicationId = locodeDatabaseHost?.applicationId ?? runtimeProjectId;
      if (!applicationId) {
        void messageApi.warning(previewText('noApplicationIsCurrentlyOpen'));
        return;
      }
      // Reserve the window during the user gesture; slow saves must not trigger popup blockers.
      const opened = window.open('about:blank', '_blank');
      if (!opened) {
        messageApi.warning(previewText('theBrowserBlockedTheNewWindowAllowPopUpsAndRetry'));
        return;
      }
      opened.opener = null;
      try {
        const pageId = draft
          ? (await publication.preparePreview(target)).resourceId
          : target.resourceId;
        const token = getAccessToken();
        opened.location.href = buildApplicationsRuntimePageUrl({
          pageId,
          applicationId,
          standalone: target.docType === 'mobile',
          ...(token ? { token } : {}),
          draftPreview: draft,
        });
      } catch (error) {
        opened.close();
        messageApi.error(error instanceof Error ? error.message : previewText('pagePreviewFailed'));
      }
    },
    [publication, locodeDatabaseHost, runtimeProjectId, messageApi],
  );

  const synchronizeExternalWorkspace = useCallback(
    async (options: { requireRemote: boolean }) => {
      if (appMode !== 'shell' || !runtimeProjectId) return undefined;
      const refreshRemoteFileTree = getRemoteFileTreeRefresh(vfs);
      if (!refreshRemoteFileTree && options.requireRemote) {
        throw createDisplayError(() =>
          previewText('thisWorkspaceDoesNotSupportIncrementalRemoteSynchronization'),
        );
      }
      const refreshResult = refreshRemoteFileTree
        ? await refreshRemoteFileTree(runtimeProjectId)
        : undefined;
      workspaceState.refreshFsTree();
      // Synced VFS emits precise file ids after applying the pull. The host subscription
      // owns clean-tab reloads in that mode, avoiding two reloads for the same change.
      if ('subscribeWorkspace' in vfs && typeof vfs.subscribeWorkspace === 'function') {
        return refreshResult;
      }
      const changedFileIds = new Set(refreshResult?.changedFileIds ?? []);
      if (changedFileIds.size === 0) return refreshResult;
      const tabsToReload = documentTabsRef.current
        .filter(isFileTabState)
        .filter(
          (tab) =>
            changedFileIds.has(tab.fileId) &&
            !tab.isDirty &&
            isReloadableExternalDocType(tab.docType),
        );
      await Promise.all(
        tabsToReload.map((tab) =>
          fileEditor.commands.execute('tab.reloadFromVfs', {
            fileId: tab.fileId,
            source: 'external',
          }),
        ),
      );
      return refreshResult;
    },
    [appMode, fileEditor.commands, runtimeProjectId, vfs, workspaceState.refreshFsTree],
  );

  useEffect(() => {
    if (
      !externalWorkspaceChange ||
      !runtimeProjectId ||
      externalWorkspaceChange.applicationId !== runtimeProjectId
    ) {
      return;
    }
    void synchronizeExternalWorkspace({ requireRemote: false }).catch(() => {
      workspaceState.refreshFsTree();
    });
  }, [
    externalWorkspaceChange,
    runtimeProjectId,
    synchronizeExternalWorkspace,
    workspaceState.refreshFsTree,
  ]);

  const locodeHostApplicationId = locodeDatabaseHost?.applicationId;
  const locodeHostModuleId = locodeDatabaseHost?.moduleId;
  const locodeHostTopUnit = locodeDatabaseHost?.topUnit;
  const locodeHostUserCode = locodeDatabaseHost?.userCode;
  const ideApplicationScope = useMemo(
    () =>
      ideHistoryOwner &&
      ideHistoryOwner.userCode === locodeHostUserCode &&
      locodeHostTopUnit &&
      locodeHostApplicationId
        ? { ...ideHistoryOwner, topUnit: locodeHostTopUnit, applicationId: locodeHostApplicationId }
        : undefined,
    [ideHistoryOwner, locodeHostApplicationId, locodeHostTopUnit, locodeHostUserCode],
  );
  usePreviewPersistence({
    appMode,
    activeProjectId: workspaceProjectId,
    localPreview: allowCreateLocalProjects,
    ideApplicationScope,
    shellSessionPersistenceEnabled: !isExplicitAdminEntry,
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
    shouldRestoreShellTab: usesEmbeddedProject ? shouldRestoreProjectShellTab : undefined,
    openPendingFile: (node) =>
      workspaceState.handleOpenFileFromTree(
        node.id,
        {
          fileId: node.id,
          fileName: node.name,
          filePath: node.path,
          docType: node.docType,
          remoteId: node.remoteId,
        },
        { activate: false },
      ),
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
    void fileEditor.commands
      .execute('tab.open', { fileId: autoOpenFileId, preview: false })
      .catch(
        () =>
          void messageApi.warning(
            previewText('theLinkedResourceDoesNotExistOrCannotBeOpenedRightNow'),
          ),
      );
  }, [
    autoOpenFileId,
    fileEditor.commands,
    messageApi,
    workspaceState.vfsInitializationFailed,
    workspaceState.vfsInitialized,
  ]);

  const activeSchema = appMode === 'shell' ? shellSnapshot.schema : activeScenarioSnapshot.schema;
  const activeComponentSurface = useMemo(
    () => resolvePreviewComponentContractSurface(appMode, activeDocumentTab?.docType),
    [activeDocumentTab?.docType, appMode],
  );
  const activeComponentContracts = useMemo(
    () => resolvePreviewComponentContracts(appMode, activeDocumentTab?.docType),
    [activeDocumentTab?.docType, appMode],
  );
  const getActiveComponentContract = useCallback(
    (componentType: string) =>
      resolvePreviewComponentContract(appMode, activeDocumentTab?.docType, componentType),
    [activeDocumentTab?.docType, appMode],
  );
  const shellSchemaName =
    appMode === 'shell' && workspaceState.tabSnapshot.tabs.length === 0
      ? undefined
      : activeSchema.name;
  const handleDownloadMarkdown = useCallback(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    const downloadPayload = resolvePreviewMarkdownDownloadPayload({
      activeFileTab: activeDocumentTab
        ? {
            fileId: activeDocumentTab.fileId,
            docType: activeDocumentTab.docType,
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

  const runtimeWorkspaceRef = useRef({ projectId: runtimeProjectId, vfs });
  if (
    runtimeWorkspaceRef.current.projectId !== runtimeProjectId ||
    runtimeWorkspaceRef.current.vfs !== vfs
  ) {
    runtimeWorkspaceRef.current = { projectId: runtimeProjectId, vfs };
  }
  useEffect(
    () => () => {
      runtimeWorkspaceRef.current = { projectId: '', vfs };
    },
    [vfs],
  );

  const searchTreeRef = useRef(workspaceState.fsTree);
  searchTreeRef.current = workspaceState.fsTree;
  const searchWorkspaceText = useCallback(
    async (query: string, files: readonly FSTreeNode[], signal: AbortSignal) => {
      const scope = runtimeWorkspaceRef.current;
      if (scope.projectId !== runtimeProjectId || scope.vfs !== vfs) {
        throw new DOMException('Workspace changed', 'AbortError');
      }
      const result = await searchPreviewWorkspaceContent({
        vfs: scope.vfs,
        projectId: scope.projectId,
        files,
        query,
        signal,
        getWorkingContent: (fileId) =>
          getPreviewSearchWorkingContent({
            fileId,
            tab: tabManager.getTab(fileId),
            pageFileId: fileEditor.state.getSnapshot().currentFileId,
            getPageSchema: () => fileEditor.state.getSchema(),
            renderer: activeRendererDispatchRef.current,
            getSessionContent: () => fileEditor.sessions?.getSession(fileId)?.workingContent,
          }),
      });
      if (signal.aborted) throw signal.reason;
      if (runtimeWorkspaceRef.current !== scope) {
        throw new DOMException('Workspace changed', 'AbortError');
      }
      const visibleIds = new Set<string>();
      const collectIds = (nodes: readonly FSTreeNode[]) => {
        for (const node of nodes) {
          if (node.type === 'file') visibleIds.add(node.id);
          if (node.children) collectIds(node.children);
        }
      };
      collectIds(searchTreeRef.current);
      return {
        ...result,
        matches: result.matches.filter((match) => visibleIds.has(match.fileId)),
        failedFileIds: result.failedFileIds.filter((id) => visibleIds.has(id)),
      };
    },
    [fileEditor, runtimeProjectId, tabManager, vfs],
  );

  const handleOpenRuntimePage = useCallback(
    async (file: FileTabState) => {
      if (!isRuntimePreviewableDocType(file.docType)) {
        void messageApi.warning(
          previewText('onlyPCMobileAndReactPageFilesCanBeOpenedInTheRuntime'),
        );
        return;
      }
      if (publicationEnabled) {
        const target = publication.targets.find((item) => item.fileId === file.fileId);
        if (target) void openPublicationPage(target, true);
        else void messageApi.warning(previewText('pageInformationIsLoadingTryAgainShortly'));
        return;
      }

      if (!runtimeProjectId) {
        void messageApi.warning(previewText('noApplicationIsCurrentlyOpen'));
        return;
      }
      const workspaceGeneration = runtimeWorkspaceRef.current;
      let identity;
      try {
        identity = await resolveFileIdentity(vfs, runtimeProjectId, {
          kind: 'node',
          id: file.fileId,
          docType: file.docType,
          requireRemote: true,
        });
      } catch (error) {
        void messageApi.warning(
          error instanceof Error
            ? error.message
            : previewText('theResourceHasNotBeenSynchronizedOrDoesNotExist'),
        );
        return;
      }
      if (runtimeWorkspaceRef.current !== workspaceGeneration) return;
      const token = getAccessToken();
      const isMobileFile = file.docType === 'mobile';
      const isReactPageFile = file.docType === 'react-page';
      const runtimeUrl = buildApplicationsRuntimePageUrl({
        pageId: requireRuntimeFileId(identity),
        applicationId: runtimeProjectId,
        ...(token ? { token } : {}),
        standalone: isMobileFile,
        draftPreview: isMobileFile || isReactPageFile,
      });
      const opened = window.open(runtimeUrl, '_blank');
      if (!opened) {
        void messageApi.warning(previewText('theBrowserBlockedTheNewWindowAllowPopUpsAndRetry'));
      }
    },
    [
      locodeDatabaseHost?.topUnit,
      messageApi,
      runtimeProjectId,
      publicationEnabled,
      publication.targets,
      openPublicationPage,
      vfs,
    ],
  );

  const handleOpenRuntimeResource = useCallback(
    async (payload?: unknown) => {
      if (!runtimeProjectId || !isPlainRecord(payload) || typeof payload.fileId !== 'string') {
        return { opened: false, reason: 'invalid-resource' };
      }
      const node = await vfs.getNode(runtimeProjectId, payload.fileId);
      const docType = typeof payload.docType === 'string' ? payload.docType : node?.docType;
      if (
        !node ||
        node.type !== 'file' ||
        !docType ||
        !isRuntimePreviewableDocType(docType as import('@shenbi/editor-core').DocType)
      ) {
        void messageApi.warning(
          previewText('onlyPCMobileAndReactPageFilesCanBeOpenedInTheRuntime'),
        );
        return { opened: false, reason: 'unsupported-file-type' };
      }
      const workspaceGeneration = runtimeWorkspaceRef.current;
      let identity;
      try {
        identity = await resolveFileIdentity(vfs, runtimeProjectId, {
          kind: 'node',
          id: node.id,
          docType: node.docType,
          requireRemote: true,
        });
      } catch (error) {
        void messageApi.warning(
          error instanceof Error
            ? error.message
            : previewText('theResourceHasNotBeenSynchronizedOrDoesNotExist'),
        );
        return { opened: false, reason: 'unresolved-resource' };
      }
      if (runtimeWorkspaceRef.current !== workspaceGeneration) return;
      const token = getAccessToken();
      const isMobileFile = docType === 'mobile';
      const isReactPageFile = docType === 'react-page';
      const runtimeUrl = buildApplicationsRuntimePageUrl({
        pageId: requireRuntimeFileId(identity),
        ...(isPlainRecord(payload.query) ? { query: payload.query as Record<string, string> } : {}),
        applicationId: runtimeProjectId,
        ...(token ? { token } : {}),
        standalone: isMobileFile,
        draftPreview: isMobileFile || isReactPageFile,
        ...(typeof payload.issueNo === 'string' || typeof payload.issueNo === 'number'
          ? { issueNo: payload.issueNo }
          : {}),
        ...(typeof payload.taskId === 'string' ? { issueTaskId: payload.taskId } : {}),
        ideOrigin: window.location.origin,
      });
      const openedWindow = window.open(runtimeUrl, '_blank');
      if (!openedWindow) {
        void messageApi.warning(previewText('theBrowserBlockedTheNewWindowAllowPopUpsAndRetry'));
        return { opened: false, reason: 'popup-blocked' };
      }
      return { opened: true, url: runtimeUrl };
    },
    [messageApi, runtimeProjectId, vfs],
  );

  const handleOpenSwaggerDocs = useCallback(() => {
    if (!runtimeProjectId) {
      void messageApi.warning(
        previewText('theCurrentProjectHasNoApplicationIDSwaggerDocumentationCannotBeOpened'),
      );
      return;
    }
    const token = getAccessToken();
    const swaggerUrl = buildApplicationSwaggerEntryUrl(runtimeProjectId, {
      ...(token ? { token } : {}),
    });
    const opened = window.open(swaggerUrl, '_blank');
    if (!opened) {
      void messageApi.warning(previewText('theBrowserBlockedTheNewWindowAllowPopUpsAndRetry'));
    }
  }, [messageApi, runtimeProjectId]);

  const gatewayLoader = useCallback(
    async (gatewayFileId: string) => {
      return (await vfs.readFile(runtimeProjectId, gatewayFileId)) as Record<string, unknown>;
    },
    [runtimeProjectId, vfs],
  );
  const systemPickerFetcher = useMemo(() => createLocodeAuthorizedFetch(), []);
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
      const identity = await resolveFileIdentity(vfs, runtimeProjectId, {
        kind: 'legacy',
        id: fileId,
        docType: 'page',
      });
      const content = await vfs.readFile(runtimeProjectId, identity.nodeId);
      if (!content) {
        throw createDisplayError(() => previewText('fileMissing', { id: fileId }));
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
    getComponentContract: getActiveComponentContract,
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
  const handleImportFigmaSample = useCallback(
    (mode: FigmaImportMode = 'pixel') => {
      if (workspaceState.notifyGenerationLock()) {
        return;
      }

      const result = convertFigmaToPageSchema(sampleFigmaAdminPage, { surface: 'page', mode });
      updateActiveSchema(() => result.schema);

      const warningCount = result.diagnostics.filter((item) => item.level === 'warning').length;
      if (warningCount > 0) {
        void messageApi.warning(
          previewT('import.figmaSampleSuccessWithWarnings', { count: warningCount }),
        );
        return;
      }
      void messageApi.success(previewT('import.figmaSampleSuccess'));
    },
    [messageApi, previewT, updateActiveSchema, workspaceState],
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
  const locodeHostTenantRole = locodeDatabaseHost?.tenantRole;
  const locodeHostIsSystemAdmin = locodeDatabaseHost?.isSystemAdmin === true;
  const hasLocodeDatabaseHost = Boolean(locodeDatabaseHost);
  const stableLocodeDatabaseHost = useMemo(
    () =>
      hasLocodeDatabaseHost
        ? {
            ...(locodeHostApplicationId ? { applicationId: locodeHostApplicationId } : {}),
            ...(locodeHostModuleId ? { moduleId: locodeHostModuleId } : {}),
            ...(locodeHostTopUnit ? { topUnit: locodeHostTopUnit } : {}),
            ...(locodeHostUserCode ? { userCode: locodeHostUserCode } : {}),
            ...(locodeHostTenantRole ? { tenantRole: locodeHostTenantRole } : {}),
            ...(locodeHostIsSystemAdmin ? { isSystemAdmin: true } : {}),
          }
        : undefined,
    [
      hasLocodeDatabaseHost,
      locodeHostApplicationId,
      locodeHostModuleId,
      locodeHostIsSystemAdmin,
      locodeHostTenantRole,
      locodeHostTopUnit,
      locodeHostUserCode,
    ],
  );
  const [databaseClientEpoch, setDatabaseClientEpoch] = useState(0);
  const locodeDatabaseApiClient = useMemo(() => {
    if (!stableLocodeDatabaseHost) return undefined;
    const client = new LocodeApiClient();
    if (runtimeProjectId)
      bindDatabaseProjectGeneration(client, runtimeProjectId, () => {
        if (!vfs.captureReadyProjectGeneration)
          throw createDisplayError(() => previewText('theProjectVersionContextHasNotLoaded'));
        return vfs.captureReadyProjectGeneration(runtimeProjectId);
      });
    return client;
  }, [stableLocodeDatabaseHost, runtimeProjectId, vfs, databaseClientEpoch]);
  const imBackendRequest = useMemo<BackendRequest | undefined>(
    () =>
      locodeDatabaseApiClient
        ? <T,>(
            path: string,
            requestOptions?: { method?: string; query?: Record<string, unknown>; body?: unknown },
          ) => locodeDatabaseApiClient.request<T>(path, requestOptions)
        : undefined,
    [locodeDatabaseApiClient],
  );
  const imConnectionResetKey = useMemo(
    () =>
      [
        locodeHostUserCode ?? '',
        locodeHostTopUnit ?? '',
        locodeHostApplicationId ?? runtimeProjectId ?? '',
      ].join(':'),
    [locodeHostApplicationId, locodeHostTopUnit, locodeHostUserCode, runtimeProjectId],
  );
  const activeImWindow = imWindow?.scopeKey === imConnectionResetKey ? imWindow : undefined;
  useEffect(() => {
    setImWindow((current) => (current?.scopeKey === imConnectionResetKey ? current : undefined));
  }, [imConnectionResetKey]);
  const locodeDatabaseApi = useMemo<LocodeDatabaseResourceApi | undefined>(
    () =>
      locodeDatabaseApiClient
        ? createLocodeDatabaseResourceApi(locodeDatabaseApiClient)
        : undefined,
    [locodeDatabaseApiClient],
  );
  const locodeFlowApi = useMemo<LocodeFlowModuleApi | undefined>(
    () =>
      locodeDatabaseApiClient
        ? new LocodeFlowModuleApi(locodeDatabaseApiClient, () => {
            if (!vfs.captureProjectGeneration)
              throw createDisplayError(() => previewText('theProjectVersionContextHasNotLoaded'));
            return vfs.captureProjectGeneration(runtimeProjectId);
          })
        : undefined,
    [locodeDatabaseApiClient, vfs, runtimeProjectId],
  );
  const locodeFlowInstanceApi = useMemo<LocodeFlowInstanceApi | undefined>(
    () =>
      locodeDatabaseApiClient ? new LocodeFlowInstanceApi(locodeDatabaseApiClient) : undefined,
    [locodeDatabaseApiClient],
  );
  // 数据中台定时任务控制接口：供接口日志面板的任务状态区查询/取消/触发作业（/dde/job）。
  const jobController = useMemo<JobStatusController | undefined>(
    () =>
      locodeDatabaseApiClient
        ? {
            listRuns: async (optApiId: string) => {
              const result = await locodeDatabaseApiClient.request<{
                objList?: JobRunRecord[];
              }>('/dde/job/runs', {
                query: { topUnit: locodeHostTopUnit ?? '', optApiId },
              });
              return result?.objList ?? [];
            },
            cancel: async (runId: string) => {
              await locodeDatabaseApiClient.request(
                `/dde/job/runs/${encodeURIComponent(runId)}/cancel`,
                { method: 'POST' },
              );
            },
            trigger: async (optApiId: string) => {
              return locodeDatabaseApiClient.request<JobRunRecord | undefined>('/dde/job/submit', {
                method: 'POST',
                body: { optApiId },
              });
            },
          }
        : undefined,
    [locodeDatabaseApiClient, locodeHostTopUnit],
  );
  const databaseWorkspaceScope = JSON.stringify([
    locodeHostTopUnit ?? '',
    locodeHostUserCode ?? '',
    locodeHostApplicationId ?? '',
    workspaceProjectId,
    databaseClientEpoch,
  ]);
  const activeDatabaseWorkspaceScopeRef = useRef(databaseWorkspaceScope);
  activeDatabaseWorkspaceScopeRef.current = databaseWorkspaceScope;
  const nextLocodeDatabaseCommandContext = useMemo<LocodeDatabaseCommandContext | undefined>(
    () =>
      stableLocodeDatabaseHost
        ? {
            isActive: () => activeDatabaseWorkspaceScopeRef.current === databaseWorkspaceScope,
            onSaveConflict: (fileId, error) => {
              if (
                activeDatabaseWorkspaceScopeRef.current !== databaseWorkspaceScope ||
                !isFileSaveConflict(error)
              )
                return;
              fileEditor.eventBus?.emit('file:saveConflict', {
                fileId,
                message: error.message,
                get displayMessage() {
                  return getEditorCoreDisplayMessage(error) ?? error.message;
                },
              });
            },
            acceptDesignFile: (fileId, content, submittedContent, options) => {
              if (activeDatabaseWorkspaceScopeRef.current !== databaseWorkspaceScope) return;
              const session = fileEditor.sessions?.getSession(fileId);
              if (!session) return;
              if (
                !options.acknowledgedSubmission &&
                !sameFileContent(session.workingContent, submittedContent) &&
                !sameFileContent(content, submittedContent) &&
                !sameFileContent(session.workingContent, content)
              ) {
                const error = createFileSaveConflict(fileId);
                fileEditor.eventBus?.emit('file:saveConflict', {
                  fileId,
                  message: error.message,
                  get displayMessage() {
                    return getEditorCoreDisplayMessage(error) ?? error.message;
                  },
                });
                throw error;
              }
              const revision = session.revision;
              const saved = fileEditor.sessions?.acknowledgeSavedContent(
                fileId,
                content as FileContent,
                sameFileContent(session.workingContent, submittedContent) ? revision : revision - 1,
                submittedContent as FileContent,
              );
              tabManager.markDirty(fileId, saved?.dirty ?? true);
              fileEditor.eventBus?.emit('file:saved', {
                fileId,
                source: 'external',
                contentAcknowledged: options.acknowledgedSubmission,
              });
            },
            ...(locodeHostApplicationId ? { applicationId: locodeHostApplicationId } : {}),
            ...(locodeHostTopUnit ? { topUnit: locodeHostTopUnit } : {}),
            ...(locodeHostUserCode ? { userCode: locodeHostUserCode } : {}),
            ...(workspaceState.filesystemService
              ? { filesystem: workspaceState.filesystemService }
              : {}),
            persistence: workspacePersistence,
            ...(vfs.databaseDesignProtectionScope
              ? { protectionScope: vfs.databaseDesignProtectionScope(workspaceProjectId) }
              : {}),
            ...(vfs.withDatabaseDesignProtection
              ? {
                  withDatabaseProtection: <T,>(
                    targets: Array<{ resourceId: string; tableName: string }>,
                    work: (blocked: Record<string, string>) => Promise<T>,
                  ) => vfs.withDatabaseDesignProtection!(workspaceProjectId, targets, work),
                }
              : {}),
            ...(vfs.readFileVersioned
              ? {
                  readDesignFile: async (fileId: string) => {
                    const session = fileEditor.sessions?.getSession(fileId);
                    const editorBaseline = session?.persistedContent;
                    const editorWorkingContent = session?.workingContent;
                    const current = await vfs.readFileVersioned!(workspaceProjectId, fileId);
                    return {
                      ...current,
                      ...(editorBaseline !== undefined ? { editorBaseline } : {}),
                      ...(editorWorkingContent !== undefined ? { editorWorkingContent } : {}),
                    };
                  },
                }
              : {}),
            ...(vfs.writeFileAtomic
              ? {
                  writeDesignFile: async (
                    fileId: string,
                    content: Record<string, unknown>,
                    expectedLocalRevision: number,
                    submittedContent = content,
                  ) => {
                    const session = fileEditor.sessions?.getSession(fileId);
                    const revision = session?.revision;
                    const result = await vfs.writeFileAtomic!(
                      workspaceProjectId,
                      fileId,
                      content as FileContent,
                      { expectedLocalRevision },
                    );
                    if (
                      revision !== undefined &&
                      activeDatabaseWorkspaceScopeRef.current === databaseWorkspaceScope &&
                      fileEditor.sessions?.getSession(fileId) === session
                    ) {
                      const saved = fileEditor.sessions?.acknowledgeSavedContent(
                        fileId,
                        result.content,
                        sameFileContent(session?.workingContent, submittedContent)
                          ? revision
                          : revision - 1,
                        submittedContent,
                      );
                      tabManager.markDirty(fileId, saved?.dirty ?? true);
                      fileEditor.eventBus?.emit('file:saved', {
                        fileId,
                        source: 'external',
                        contentAcknowledged: true,
                      });
                    }
                    return {
                      localRevision: result.localRevision,
                      content: result.content as Record<string, unknown>,
                    };
                  },
                }
              : {}),
            openTab: async (fileId: string) => {
              await fileEditor.commands.execute('tab.open', { fileId });
            },
          }
        : undefined,
    [
      vfs,
      workspaceProjectId,
      fileEditor.sessions,
      fileEditor.eventBus,
      tabManager,
      databaseWorkspaceScope,
      fileEditor.commands,
      locodeHostApplicationId,
      locodeHostTopUnit,
      locodeHostUserCode,
      stableLocodeDatabaseHost,
      workspacePersistence,
      workspaceState.filesystemService,
    ],
  );
  const locodeDatabaseCommandContext = useLocodeDatabaseWorkspaceContext(
    databaseWorkspaceScope,
    nextLocodeDatabaseCommandContext,
  );
  const locodeFlowCommandContext = useMemo<LocodeFlowCommandContext | undefined>(
    () =>
      stableLocodeDatabaseHost
        ? {
            ...(locodeHostApplicationId ? { applicationId: locodeHostApplicationId } : {}),
            ...(locodeHostTopUnit ? { topUnit: locodeHostTopUnit } : {}),
            ...(locodeHostUserCode ? { userCode: locodeHostUserCode } : {}),
          }
        : undefined,
    [locodeHostApplicationId, locodeHostTopUnit, locodeHostUserCode, stableLocodeDatabaseHost],
  );
  locodeDatabasePersistenceRef.current = {
    api: locodeDatabaseApi,
    context: locodeDatabaseCommandContext,
  };
  const locodeAdminCommandBindings = useMemo(
    () =>
      createLocodeAdminCommandBindings({
        locodeDatabaseApiClient,
        locodeDatabaseApi,
        locodeFlowApi,
        locodeFlowInstanceApi,
        locodeDatabaseHost: stableLocodeDatabaseHost,
        locodeDatabaseCommandContext,
        locodeFlowCommandContext,
        reloadWorkspace: async (beforeReload) => {
          await workspaceState.reloadWorkspace(() => window.location.reload(), beforeReload);
        },
        onPublicationChanged: publication.refresh,
        withProjectReplacement: async (generation, action, options) => {
          const receipt = await workspaceState.withProjectReplacement(generation, action, options);
          if (
            locodeDatabaseApiClient &&
            receipt &&
            typeof receipt === 'object' &&
            (receipt as Record<string, unknown>).dbApplied === true &&
            (receipt as Record<string, unknown>).generation !== generation
          )
            // Retire this client with its original map. Already-started tasks
            // must never borrow the replacement client's new project baseline.
            setDatabaseClientEpoch((epoch) => epoch + 1);
          return receipt;
        },
      }),
    [
      locodeDatabaseApiClient,
      locodeDatabaseApi,
      locodeFlowApi,
      locodeFlowInstanceApi,
      stableLocodeDatabaseHost,
      locodeDatabaseCommandContext,
      locodeFlowCommandContext,
      workspaceState.withProjectReplacement,
      workspaceState.reloadWorkspace,
      publication.refresh,
    ],
  );

  const fileVersionWriteGateRef = useRef({ locked: false, reason: '' });
  fileVersionWriteGateRef.current = {
    locked: workspaceState.shellGenerationLock,
    reason: workspaceState.shellGenerationReason,
  };
  const fileVersionScope = useMemo(
    () => ({ projectId: runtimeProjectId, vfs, client: locodeDatabaseApiClient }),
    [runtimeProjectId, vfs, locodeDatabaseApiClient],
  );
  const fileVersionScopeRef = useRef(fileVersionScope);
  fileVersionScopeRef.current = fileVersionScope;
  const fileVersionCommandBindings = useMemo(() => {
    if (appMode !== 'shell' || !locodeDatabaseApiClient || !locodeHostApplicationId) return {};
    const isCurrentScope = () =>
      isFileVersionScopeActive(
        fileVersionScope,
        fileVersionScopeRef.current,
        runtimeWorkspaceRef.current,
      );
    const getActiveFile = () => {
      if (!isCurrentScope()) return undefined;
      const tab = tabManager.getActiveTab();
      if (!isFileTabState(tab)) return undefined;
      return {
        fileId: tab.fileId,
        docType: tab.docType,
        fileName: tab.fileName,
        activation: fileVersionActivationRef.current.activation,
      };
    };
    const getActiveDocument = () => {
      const file = getActiveFile();
      if (!file) return undefined;
      const tab = tabManager.getActiveTab();
      if (!isFileTabState(tab) || isFileTabUnavailable(tab))
        throw createDisplayError(() =>
          previewText('fileContentIsLoadingReadTheCurrentVersionAgainShortly'),
        );
      const renderer = activeRendererDispatchRef.current;
      const document = isPageSchemaDocType(tab.docType)
        ? fileEditor.state.getSnapshot().currentFileId === tab.fileId
          ? fileEditor.state.getSchema()
          : undefined
        : renderer?.fileId === tab.fileId
          ? renderer.getWorkingDocument()
          : undefined;
      if (document === undefined)
        throw createDisplayError(() =>
          previewText('theActiveEditorIsChangingReadTheVersionAgainShortly'),
        );
      return {
        ...file,
        document,
        readOnlyReason: fileVersionWriteGateRef.current.locked
          ? fileVersionWriteGateRef.current.reason || previewText('frozenWorkspace')
          : tab.readOnlyReason ||
            (tab.isGenerating
              ? previewText('theFileIsBeingGeneratedWaitForCompletionBeforeReplacingIt')
              : undefined),
      };
    };
    const fileVersionPublication = {
      vfs,
      projectId: runtimeProjectId,
      getDirtyFileIds: () =>
        new Set([
          ...tabManager
            .getTabs()
            .filter((tab) => tab.kind === 'file' && tab.isDirty)
            .map((tab) => tab.fileId),
          // Save live edits even before the renderer's dirty event reaches the host.
          ...(getActiveFile() ? [getActiveFile()!.fileId] : []),
        ]),
      getFileRevision: (fileId: string) =>
        getActiveFile()?.fileId === fileId
          ? JSON.stringify(getActiveDocument()?.document)
          : JSON.stringify(fileEditor.sessions?.getSession(fileId)?.workingContent),
      saveFile: savePublicationFile,
    };
    const fileVersionHost: Parameters<typeof createFileVersionCommandBindings>[0] = {
      client: locodeDatabaseApiClient,
      applicationId: locodeHostApplicationId,
      topUnit: locodeHostTopUnit,
      publication: fileVersionPublication,
      commitScope:
        ideApplicationScope &&
        hostProject?.applicationId === ideApplicationScope.applicationId &&
        hostProject.topUnit === ideApplicationScope.topUnit &&
        hostProject.projectIdentity
          ? {
              ...ideApplicationScope,
              projectIdentity: hostProject.projectIdentity,
              isCurrent: () => isCurrentScope() && ideApplicationScope.isCurrent(),
            }
          : undefined,
      getActiveDocument,
      getActiveFile,
      resolveFileIdentity: async (fileId) => {
        if (!runtimeProjectId || !isCurrentScope())
          throw createDisplayError(() => previewText('theCurrentProjectHasChanged'));
        const node = await vfs.getNode(runtimeProjectId, fileId);
        if (node?.type !== 'file')
          throw createDisplayError(() => previewText('theCurrentFileDoesNotExist'));
        if (!node.remoteId && (node.remoteNodeRevision || node.remoteContentRevision)) {
          throw createDisplayError(() =>
            previewText('theRegisteredBackendFileHasNoNativeIdentityReviewTheWorkspaceFirst'),
          );
        }
        return {
          ...(node.remoteId ? { nativeId: node.remoteId } : {}),
          ...(node.docType ? { docType: node.docType } : {}),
        };
      },
      replaceDocument: async (fileId, expectedDocument, content) => {
        const current = getActiveDocument();
        if (current?.fileId !== fileId || JSON.stringify(current.document) !== expectedDocument) {
          throw createDisplayError(() =>
            previewText('theFileOrItsContentHasChangedReviewAndConfirmAgain'),
          );
        }
        if (current.readOnlyReason) throw new Error(current.readOnlyReason);
        if (isPageSchemaDocType(current.docType)) {
          await fileEditor.commands.execute('schema.replace', { schema: content });
        } else {
          const renderer = activeRendererDispatchRef.current;
          if (renderer?.fileId !== fileId)
            throw createDisplayError(() => previewText('theActiveEditorHasChanged'));
          renderer.replaceWorkingDocument(content);
          await fileEditor.commands.execute('tab.syncState', {
            fileId,
            schema: content,
            isDirty: true,
          });
        }
      },
    };
    return {
      ...createFileVersionCommandBindings(fileVersionHost),
      ...createFlowReleaseCommandBindings({
        ...fileVersionHost,
        listUsers: () =>
          locodeFlowInstanceApi?.listUsers(locodeHostTopUnit ?? '') ?? Promise.resolve([]),
        publication: fileVersionPublication,
      }),
    };
  }, [
    appMode,
    fileEditor.commands,
    fileEditor.state,
    fileVersionScope,
    hostProject,
    ideApplicationScope,
    locodeDatabaseApiClient,
    locodeFlowInstanceApi,
    locodeHostApplicationId,
    locodeHostTopUnit,
    runtimeProjectId,
    savePublicationFile,
    tabManager,
    vfs,
  ]);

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
  const openImWindow = useCallback(
    (focusTarget?: ChatFocusTarget, modal = false) => {
      setImWindow({ open: true, scopeKey: imConnectionResetKey, focusTarget, modal });
    },
    [imConnectionResetKey],
  );
  const { onIncomingMessage, notificationHolder } = useChatNotifications({
    scopeKey: imConnectionResetKey,
    onOpenChat: openImWindow,
  });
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
      'workspace.refreshRemote': async () => {
        if (appMode !== 'shell' || !runtimeProjectId)
          throw createDisplayError(() =>
            previewText('thisModeDoesNotSupportRemoteWorkspaceSynchronization'),
          );
        await synchronizeExternalWorkspace({ requireRemote: true });
        return { refreshed: true };
      },
      'file.saveSchema': (payload) => {
        const activeTab = workspaceState.tabSnapshot.tabs.find(
          (tab) => tab.fileId === workspaceState.tabSnapshot.activeTabId,
        );
        if (
          isWorkbenchTabState(activeTab) &&
          activeTab.isDirty &&
          (activeTab.viewId === 'issues.compose' || activeTab.viewId === 'issues.detail')
        ) {
          return executeBaseCommand('issues.saveActive', payload);
        }
        return appMode === 'shell'
          ? workspaceState.handleSaveGuarded()
          : executeBaseCommand('file.saveSchema', payload);
      },
      'shell.ensureCurrentTab': workspaceState.ensureCurrentShellTab,
      'workspace.resetDocument': handleResetWorkspace,
      'workspace.openRuntimeResource': handleOpenRuntimeResource,
      'workspace.openSwaggerDocs': () => {
        handleOpenSwaggerDocs();
        return { opened: true };
      },
      [OPEN_IM_COMMAND_ID]: async (payload) => {
        const contact = isPlainRecord(payload) ? payload : {};
        const id = pickRecordString(contact, ['userCode']);
        if (id) {
          if (!imBackendRequest || !locodeHostUserCode)
            throw createDisplayError(() => previewText('signInToLocodeFirst'));
          await createApi(imBackendRequest).openPrivateConversation(id);
          openImWindow(
            { type: 'private', id, title: pickRecordString(contact, ['userName']) ?? id },
            true,
          );
          return { open: true };
        }
        openImWindow(
          locodeHostApplicationId
            ? {
                type: 'group',
                id: locodeHostApplicationId,
                title:
                  title ||
                  getProjectDisplayName(projectState.activeProjectConfig) ||
                  locodeHostApplicationId,
                groupType: 'W',
              }
            : undefined,
        );
        return { open: true };
      },
      ...locodeAdminCommandBindings,
      ...fileVersionCommandBindings,
    },
  });

  // Expose the app-level command channel to the workspace host (see
  // workspaceHostCommands above): latest executor + host command ids.
  appCommandExecutorRef.current = executeAppCommand;
  hostCommandHandlersRef.current = { ...locodeAdminCommandBindings, ...fileVersionCommandBindings };

  useEffect(() => {
    setExpressionCalculateHostCommandExecutor(executeAppCommand);
    setFormulaDialogHostCommandExecutor(executeAppCommand);
    return () => {
      setExpressionCalculateHostCommandExecutor(undefined);
      setFormulaDialogHostCommandExecutor(undefined);
    };
  }, [executeAppCommand]);

  const closeFigmaImportDialog = useCallback(() => {
    setFigmaImportDialogOpen(false);
    setFigmaImportToken('');
  }, []);

  const clearFigmaObjectUrls = useCallback(() => {
    figmaObjectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    figmaObjectUrlsRef.current = [];
  }, []);

  const createLocalFigmaAssetUrl = useCallback((asset: FigmaImportAsset): string | undefined => {
    if (!asset.bytes || typeof URL.createObjectURL !== 'function') {
      return undefined;
    }
    const blob = new Blob([bytesToArrayBuffer(asset.bytes)], {
      type: asset.mimeType || 'application/octet-stream',
    });
    const url = URL.createObjectURL(blob);
    figmaObjectUrlsRef.current.push(url);
    return url;
  }, []);

  const uploadFigmaAsset = useCallback(
    async (asset: FigmaImportAsset): Promise<string | undefined> => {
      if (!asset.bytes || typeof File === 'undefined') {
        return undefined;
      }
      const fileName =
        asset.path?.split('/').filter(Boolean).pop() ??
        `${asset.nodeId ?? asset.imageRef ?? 'figma-asset'}.bin`;
      const file = new File([bytesToArrayBuffer(asset.bytes)], fileName, {
        type: asset.mimeType || 'application/octet-stream',
      });
      try {
        const uploaded = await executeAppCommand(LOCODE_PROJECT_FILE_COMMAND_IDS.upload, {
          file,
          fileName,
          folderPath: 'static/figma-import',
          ...(locodeHostApplicationId || runtimeProjectId
            ? {
                applicationId: locodeHostApplicationId || runtimeProjectId,
                libraryId: locodeHostApplicationId || runtimeProjectId,
              }
            : {}),
          ...(titleBarTopUnit ? { topUnit: titleBarTopUnit } : {}),
        });
        if (!isPlainRecord(uploaded)) {
          return undefined;
        }
        const filePath = typeof uploaded.path === 'string' ? uploaded.path : '';
        if (!filePath.trim()) {
          return undefined;
        }
        const browseUrl = await executeAppCommand(LOCODE_PROJECT_FILE_COMMAND_IDS.browseUrl, {
          filePath,
        });
        return typeof browseUrl === 'string' && browseUrl.trim() ? browseUrl.trim() : undefined;
      } catch {
        return undefined;
      }
    },
    [executeAppCommand, locodeHostApplicationId, runtimeProjectId, titleBarTopUnit],
  );

  const resolveFigmaAssetRecord = useCallback(
    async (
      record: Record<string, FigmaImportAsset> | undefined,
    ): Promise<Record<string, FigmaImportAsset> | undefined> => {
      if (!record) {
        return undefined;
      }
      const entries = await Promise.all(
        Object.entries(record).map(async ([key, asset]) => {
          const src =
            asset.src ?? (await uploadFigmaAsset(asset)) ?? createLocalFigmaAssetUrl(asset);
          return [key, src ? { ...asset, src } : asset] as const;
        }),
      );
      return Object.fromEntries(entries);
    },
    [createLocalFigmaAssetUrl, uploadFigmaAsset],
  );

  const resolveFigmaAssets = useCallback(
    async (assets: FigmaAssetManifest): Promise<FigmaAssetManifest> => ({
      byNodeId: await resolveFigmaAssetRecord(assets.byNodeId),
      byImageRef: await resolveFigmaAssetRecord(assets.byImageRef),
    }),
    [resolveFigmaAssetRecord],
  );

  const handleImportFigmaUrl = useCallback(async () => {
    const url = figmaImportUrl.trim();
    const token = figmaImportToken.trim();
    if (workspaceState.notifyGenerationLock()) {
      return;
    }
    if (!url) {
      void messageApi.error(previewT('import.figmaUrlRequired'));
      return;
    }
    if (!token) {
      void messageApi.error(previewT('import.figmaTokenRequired'));
      return;
    }

    const workspace = runtimeWorkspaceRef.current;
    const isCurrent = () =>
      runtimeWorkspaceRef.current === workspace && (ideHistoryOwner?.isCurrent() ?? true);
    if (!isCurrent()) return;
    setFigmaImportToken('');
    setFigmaImporting(true);
    try {
      clearFigmaObjectUrls();
      const source = await fetchFigmaUrlImportSource({
        url,
        token,
        mode: figmaImportMode,
      });
      if (!isCurrent()) return;
      const assets = await resolveFigmaAssets(source.assets);
      if (!isCurrent()) return;
      const result = convertFigmaToPageSchema(source.figma, {
        surface: 'page',
        mode: figmaImportMode,
        assets,
        assetUrlResolver: createLocalFigmaAssetUrl,
      });
      updateActiveSchema(() => result.schema);

      const warningCount = result.diagnostics.filter((item) => item.level === 'warning').length;
      if (warningCount > 0) {
        void messageApi.warning(
          previewT('import.figmaPackageSuccessWithWarnings', { count: warningCount }),
        );
      } else {
        void messageApi.success(previewT('import.figmaPackageSuccess'));
      }
      closeFigmaImportDialog();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      void messageApi.error(previewT('import.figmaPackageFailed', { message }));
    } finally {
      setFigmaImporting(false);
    }
  }, [
    clearFigmaObjectUrls,
    closeFigmaImportDialog,
    createLocalFigmaAssetUrl,
    figmaImportMode,
    figmaImportToken,
    figmaImportUrl,
    ideHistoryOwner,
    messageApi,
    previewT,
    resolveFigmaAssets,
    updateActiveSchema,
    workspaceState,
  ]);

  const handleImportFigmaFile = useCallback(
    async (event: ChangeEvent<HTMLInputElement>, mode: FigmaImportMode = 'pixel') => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file || workspaceState.notifyGenerationLock()) {
        return;
      }

      try {
        clearFigmaObjectUrls();
        const isJson = file.name.toLowerCase().endsWith('.json');
        const bytes = await readBrowserFileBytes(file);
        const parsed = isJson
          ? { figma: JSON.parse(new TextDecoder().decode(bytes)) as unknown, assets: {} }
          : parseFigmaImportPackage(bytes);
        const assets = await resolveFigmaAssets(parsed.assets);
        const result = convertFigmaToPageSchema(parsed.figma, {
          surface: 'page',
          mode,
          assets,
          assetUrlResolver: createLocalFigmaAssetUrl,
        });
        updateActiveSchema(() => result.schema);

        const warningCount = result.diagnostics.filter((item) => item.level === 'warning').length;
        if (warningCount > 0) {
          void messageApi.warning(
            previewT('import.figmaPackageSuccessWithWarnings', { count: warningCount }),
          );
          return;
        }
        void messageApi.success(previewT('import.figmaPackageSuccess'));
        closeFigmaImportDialog();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        void messageApi.error(previewT('import.figmaPackageFailed', { message }));
      }
    },
    [
      clearFigmaObjectUrls,
      closeFigmaImportDialog,
      createLocalFigmaAssetUrl,
      messageApi,
      previewT,
      resolveFigmaAssets,
      updateActiveSchema,
      workspaceState,
    ],
  );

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
    ...(locodeDatabaseApiClient
      ? {
          backend: {
            ...(locodeHostApplicationId ? { applicationId: locodeHostApplicationId } : {}),
            ...(locodeHostTopUnit ? { topUnit: locodeHostTopUnit } : {}),
            ...(locodeHostUserCode ? { userCode: locodeHostUserCode } : {}),
            captureProjectGeneration: () => {
              if (!vfs.captureProjectGeneration)
                throw createDisplayError(() => previewText('theProjectVersionContextHasNotLoaded'));
              return vfs.captureProjectGeneration(runtimeProjectId);
            },
            request: <T,>(
              path: string,
              requestOptions?: {
                method?: string;
                query?: Record<string, unknown>;
                body?: unknown;
                headers?: Record<string, string>;
              },
            ) => locodeDatabaseApiClient.request<T>(path, requestOptions),
          },
        }
      : {}),
  });

  const findDirtyActivityTab = useCallback(
    (target: McpActivityTarget): FileTabState | undefined => {
      const directFileIds =
        target.kind === 'file'
          ? [target.fileId]
          : target.kind === 'workspace-node'
            ? [target.fileId, target.nodeId].filter((id): id is string => Boolean(id))
            : [];
      if (directFileIds.length > 0) {
        const directTab = documentTabsRef.current.find(
          (tab): tab is FileTabState =>
            isFileTabState(tab) && directFileIds.includes(tab.fileId) && tab.isDirty,
        );
        if (directTab) return directTab;
      }
      if (target.kind !== 'database') return undefined;
      return documentTabsRef.current.find((tab): tab is FileTabState => {
        if (!isFileTabState(tab) || tab.docType !== 'tableDesign' || !tab.isDirty) return false;
        if (tab.fileId === target.resourceId) return true;
        const session = fileEditor.sessions?.getSession(tab.fileId);
        return getDatabaseResourceId(session?.workingContent) === target.resourceId;
      });
    },
    [fileEditor.sessions],
  );

  const resolveActivityFileId = useCallback(
    async (target: McpActivityTarget): Promise<string | undefined> => {
      if (target.kind === 'file') return target.fileId;
      if (target.kind === 'workspace-node') {
        const nodes = await vfs.listTree(runtimeProjectId);
        return resolveMcpWorkspaceTargetNode(nodes, target)?.id ?? target.fileId ?? target.nodeId;
      }
      if (target.kind !== 'database') return undefined;
      const resourceList = (await mcpActivityController?.executeCommand(
        'locode.database.listResources',
      )) as { resources?: Array<Record<string, unknown>> } | undefined;
      const resource = resourceList?.resources?.find(
        (item) => item.serviceId === target.resourceId,
      );
      if (!resource) return undefined;
      const openResult = (await mcpActivityController?.executeCommand(
        'locode.database.openResourceDraft',
        {
          resource,
          openTab: false,
          refreshSchemaBundle: true,
          includeSchemaBundle: true,
        },
      )) as { fileId?: string } | undefined;
      return openResult?.fileId;
    },
    [mcpActivityController, runtimeProjectId, vfs],
  );

  const handleResolveFileConflict = useCallback(
    async (...args: Parameters<typeof workspaceState.handleResolveFileConflict>) => {
      const observed = mcpActivityController?.getSnapshot();
      const resolved = await workspaceState.handleResolveFileConflict(...args);
      if (resolved && observed)
        mcpActivityController?.markFileConflictsResolved([args[0]], observed);
      return resolved;
    },
    [mcpActivityController, workspaceState.handleResolveFileConflict],
  );
  const handleResolveFileConflicts = useCallback(
    async (...args: Parameters<typeof workspaceState.handleResolveFileConflicts>) => {
      const observed = mcpActivityController?.getSnapshot();
      const result = await workspaceState.handleResolveFileConflicts(...args);
      if (observed)
        mcpActivityController?.markFileConflictsResolved(result.resolvedFileIds, observed);
      return result;
    },
    [mcpActivityController, workspaceState.handleResolveFileConflicts],
  );

  const mcpRemoteConflicts = useMemo(() => {
    const openTabs = documentTabsRef.current.filter(isFileTabState);
    return mcpActivitySnapshot.records.flatMap((record) =>
      record.targets.flatMap((storedTarget) => {
        if (storedTarget.outcome !== 'conflict') return [];
        const target = storedTarget.target;
        const fileId =
          target.kind === 'file'
            ? target.fileId
            : target.kind === 'workspace-node'
              ? (target.fileId ?? target.nodeId)
              : target.kind === 'database'
                ? openTabs.find((tab) => {
                    if (tab.docType !== 'tableDesign') return false;
                    const session = fileEditor.sessions?.getSession(tab.fileId);
                    return getDatabaseResourceId(session?.workingContent) === target.resourceId;
                  })?.fileId
                : undefined;
        if (!fileId) return [];
        return [
          {
            fileId,
            operationId: record.operationId,
            targetId: target.targetId,
            message: storedTarget.message ?? previewText('mcpDirtyPreserved'),
          },
        ];
      }),
    );
  }, [fileEditor.sessions, mcpActivitySnapshot, workspaceState.tabSnapshot]);
  const mcpRemoteConflictFileIds = useMemo(
    () => new Set(mcpRemoteConflicts.map((conflict) => conflict.fileId)),
    [mcpRemoteConflicts],
  );
  const activeMcpRemoteConflict = activeDocumentTab
    ? mcpRemoteConflicts.find((conflict) => conflict.fileId === activeDocumentTab.fileId)
    : undefined;
  const handleCompareMcpRemoteConflict = useCallback(
    async (operationId: string, targetId: string) => {
      if (!mcpActivityController) return;
      try {
        const comparison = await mcpActivityController.compareConflict(operationId, targetId);
        if (comparison.handled) return;
        await mcpActivityController.executeCommand('workbench.openView', {
          viewId: 'mcp-activity.conflict-diff',
          instanceId: `${operationId}:${targetId}`,
          label: comparison.title,
          preview: false,
          params: comparison,
        });
      } catch (error) {
        void messageApi.error(
          error instanceof Error ? error.message : previewText('conflictComparisonFailed'),
        );
      }
    },
    [mcpActivityController, messageApi],
  );

  const hasActivityWorkspaceTargets = useCallback(
    async (activity: McpActivityEventV1): Promise<boolean> => {
      const nodes = await vfs.listTree(runtimeProjectId);
      return activity.targets.every((target) => {
        if (target.kind === 'file') {
          return nodes.some((node) => node.id === target.fileId);
        }
        if (target.kind !== 'workspace-node') return true;
        return isMcpWorkspaceNodeSynchronized(nodes, target);
      });
    },
    [runtimeProjectId, vfs],
  );

  useEffect(() => {
    if (!mcpActivityController) return undefined;
    mcpActivityController.setRuntime({
      syncWorkspace: async (activity: McpActivityEventV1) => {
        if (isDictionaryWriteToolName(activity.toolName)) {
          await refreshDictionaryWorkbench(mcpActivityController.executeCommand, {
            refreshKey: activity.eventId,
            catalogCode: readDictionaryCatalogCodeFromOperationId(activity.operationId),
          });
        }
        const needsWorkspaceSync = activity.targets.some(
          (target) => target.kind === 'file' || target.kind === 'workspace-node',
        );
        if (!needsWorkspaceSync) return;
        const deadline = Date.now() + 2_000;
        do {
          const refresh = await synchronizeExternalWorkspace({ requireRemote: true });
          const revisionReached = hasReachedWorkspaceRevision(
            refresh?.workspaceRevision,
            activity.workspace?.revision,
          );
          if (revisionReached && (await hasActivityWorkspaceTargets(activity))) return;
          await new Promise((resolve) => window.setTimeout(resolve, 200));
        } while (Date.now() < deadline);
        throw createDisplayError(() =>
          previewText('theLatestResourceIsNotInTheWorkspaceYetRetryLaterFromMCPActivity'),
        );
      },
      navigateTarget: async (target, options) => {
        const commandExecutor = mcpActivityController.executeCommand;
        const readAutomaticPreviewFileId = (fileId: string): string | undefined => {
          if (options.intent !== 'automatic') return undefined;
          const tab = tabManager.getTab(fileId);
          return isFileTabState(tab) && tab.isPreview === true && !tab.isDirty ? fileId : undefined;
        };
        const dirtyTab = findDirtyActivityTab(target);
        if (dirtyTab) {
          return {
            outcome: 'conflict',
            message: previewText('dirtyFilePreserved', { name: dirtyTab.fileName }),
          };
        }

        if (target.kind === 'menu') {
          const result = await commandExecutor('workbench.openView', {
            viewId: 'permission.menu',
            get label() {
              return previewText('businessModules');
            },
            preview: false,
            activate: options.activate,
            params: {
              refreshKey: Date.now(),
              ...(target.menuId ? { menuId: target.menuId } : {}),
              ...(target.parentMenuId ? { parentMenuId: target.parentMenuId } : {}),
            },
          });
          if (options.activate) {
            await commandExecutor('workbench.openPrimaryPanel', { panelId: 'dictionary' });
          }
          return isPlainRecord(result) && result.opened === false
            ? {
                outcome: 'failed',
                get message() {
                  return previewText('theMenuWorkbenchCouldNotBeOpened');
                },
              }
            : { outcome: options.activate ? 'opened' : 'background' };
        }

        if (target.kind === 'workspace-node') {
          const nodes = await vfs.listTree(runtimeProjectId);
          const navigationPlan = planMcpWorkspaceNodeNavigation(nodes, target);

          if (target.action === 'deleted') {
            const deletedFileIds = [target.fileId, target.nodeId].filter((id): id is string =>
              Boolean(id),
            );
            if (deletedFileIds.length > 0) {
              const existing = documentTabsRef.current.find(
                (tab) => isFileTabState(tab) && deletedFileIds.includes(tab.fileId),
              );
              if (existing?.isDirty) {
                return {
                  outcome: 'conflict',
                  get message() {
                    return previewText(
                      'theRemoteResourceWasDeletedUnsavedLocalContentHasBeenPreserved',
                    );
                  },
                };
              }
              if (existing) {
                await fileEditor.commands.execute('tab.close', { fileId: existing.fileId });
              }
            }
          }

          if (navigationPlan.kind === 'open-resource') {
            const resolvedDirtyTab = documentTabsRef.current.find(
              (tab) => isFileTabState(tab) && tab.fileId === navigationPlan.node.id && tab.isDirty,
            );
            if (resolvedDirtyTab) {
              return {
                outcome: 'conflict',
                message: previewText('dirtyFilePreserved', { name: resolvedDirtyTab.fileName }),
              };
            }
            const useAutomaticPreview =
              options.intent === 'automatic' && navigationPlan.node.docType !== 'tableDesign';
            const openResult = await commandExecutor('engine.openResource', {
              target: {
                ...target,
                fileId: navigationPlan.node.id,
                path: navigationPlan.node.path,
              },
              fileId: navigationPlan.node.id,
              path: navigationPlan.node.path,
              preview: useAutomaticPreview,
              activate: options.activate,
              reveal: options.activate,
              ...(useAutomaticPreview && options.replacePreviewFileId
                ? { replacePreviewFileId: options.replacePreviewFileId }
                : {}),
            });
            const openOutcome = readNavigationOutcome(openResult);
            if (openOutcome.outcome !== 'opened') return openOutcome;
            const previewFileId = useAutomaticPreview
              ? readAutomaticPreviewFileId(navigationPlan.node.id)
              : undefined;
            return {
              outcome: options.activate ? 'opened' : 'background',
              ...(previewFileId ? { previewFileId } : {}),
            };
          }

          if (navigationPlan.kind === 'not-found') {
            if (options.activate) {
              await commandExecutor('workbench.openPrimaryPanel', { panelId: 'files' });
            }
            return {
              outcome: 'not-found',
              get message() {
                return previewText('theFileTreeWasRefreshedButTheTargetNodeWasNotFound');
              },
            };
          }

          if (options.activate) {
            const revealNode =
              navigationPlan.kind === 'reveal-node'
                ? navigationPlan.node
                : navigationPlan.parentNode;
            if (revealNode) {
              await commandExecutor('files.revealNode', { nodeId: revealNode.id });
            } else {
              await commandExecutor('workbench.openPrimaryPanel', { panelId: 'files' });
            }
          }
          return { outcome: options.activate ? 'opened' : 'background' };
        }

        const useAutomaticPreview = options.intent === 'automatic' && target.kind === 'file';
        const openResult = await commandExecutor('engine.openResource', {
          target,
          ...(target.kind === 'file' ? { fileId: target.fileId } : {}),
          ...(target.kind === 'database' ? { resourceId: target.resourceId } : {}),
          preview: useAutomaticPreview,
          activate: options.activate,
          reveal: options.activate,
          ...(useAutomaticPreview && options.replacePreviewFileId
            ? { replacePreviewFileId: options.replacePreviewFileId }
            : {}),
          ...('focus' in target && target.focus ? { focusTarget: target.focus } : {}),
        });
        const openOutcome = readNavigationOutcome(openResult);
        if (openOutcome.outcome !== 'opened') return openOutcome;

        const previewFileId =
          target.kind === 'file' ? readAutomaticPreviewFileId(target.fileId) : undefined;
        return {
          outcome: options.activate ? 'opened' : 'background',
          ...(previewFileId ? { previewFileId } : {}),
        };
      },
      navigateBrowserWorkspaceChange: async (change, options) => {
        const commandExecutor = mcpActivityController.executeCommand;
        if (change.fileId) {
          const dirty = documentTabsRef.current.find(
            (tab) => isFileTabState(tab) && tab.fileId === change.fileId && tab.isDirty,
          );
          if (dirty)
            return {
              outcome: 'conflict',
              get message() {
                return previewText('unsavedLocalContentHasBeenPreserved');
              },
            };
          const result = await commandExecutor('engine.openResource', {
            fileId: change.fileId,
            path: change.path,
            preview: false,
            activate: options.activate,
            reveal: options.activate,
          });
          const outcome = readNavigationOutcome(result);
          return outcome.outcome === 'opened' && !options.activate
            ? { outcome: 'background' }
            : outcome;
        }
        const nodes = await vfs.listTree(runtimeProjectId);
        const workspaceTarget: Extract<McpActivityTarget, { kind: 'workspace-node' }> = {
          targetId: `browser:${change.path}`,
          kind: 'workspace-node',
          action: change.operation === 'mkdir' ? 'mkdir' : 'moved',
          path: change.path,
        };
        const navigationPlan = planMcpWorkspaceNodeNavigation(nodes, workspaceTarget);
        if (navigationPlan.kind === 'not-found') {
          return {
            outcome: 'not-found',
            get message() {
              return previewText('theFileTreeWasRefreshedButTheTargetNodeWasNotFound');
            },
          };
        }
        if (options.activate) {
          const revealNode =
            navigationPlan.kind === 'reveal-node'
              ? navigationPlan.node
              : navigationPlan.kind === 'files-only'
                ? navigationPlan.parentNode
                : undefined;
          if (revealNode) {
            await commandExecutor('files.revealNode', { nodeId: revealNode.id });
          } else {
            await commandExecutor('workbench.openPrimaryPanel', { panelId: 'files' });
          }
        }
        return { outcome: options.activate ? 'opened' : 'background' };
      },
      readConflictComparison: async (target) => {
        const scope = runtimeWorkspaceRef.current;
        const assertScope = () => {
          if (
            runtimeWorkspaceRef.current !== scope ||
            scope.projectId !== runtimeProjectId ||
            scope.vfs !== vfs
          )
            throw createDisplayError(() =>
              previewText('theWorkspaceHasChangedCompareTheConflictAgain'),
            );
        };
        assertScope();
        const fileId = await resolveActivityFileId(target);
        assertScope();
        if (!fileId)
          throw createDisplayError(() => previewText('theConflictingResourceCouldNotBeParsed'));
        if (target.kind === 'database') {
          const resourceList = (await mcpActivityController.executeCommand(
            'locode.database.listResources',
          )) as { resources?: Array<Record<string, unknown>> } | undefined;
          assertScope();
          const resource = resourceList?.resources?.find(
            (item) => item.serviceId === target.resourceId,
          );
          await mcpActivityController.executeCommand('locode.database.enqueueDiffScan', {
            ...(resource ? { resource } : {}),
            fileId,
            force: true,
          });
          assertScope();
          await mcpActivityController.executeCommand('engine.openResource', {
            target,
            resourceId: target.resourceId,
            preview: false,
            activate: true,
            ...('focus' in target && target.focus ? { focusTarget: target.focus } : {}),
          });
          return {
            get title() {
              return previewText('databaseERDifferences');
            },
            handled: true,
            language: 'json',
            local: '',
            remote: '',
          };
        }
        const { local, remote, node, preview } = await readWorkspaceConflictComparison({
          vfs,
          projectId: runtimeProjectId,
          fileId,
          assertScope,
          getWorkingContent: (id) => {
            const session = fileEditor.sessions?.getSession(id);
            return session?.dirty ? session.workingContent : undefined;
          },
        });
        assertScope();
        comparedMcpVersions.current.set(`${runtimeProjectId}:${fileId}`, preview.remoteRevisions);
        const serialize = (value: FileContent) =>
          typeof value === 'string' ? value : JSON.stringify(value, null, 2);
        return {
          title: previewText('mcpComparisonTitle', { name: node?.name ?? fileId }),
          get localLabel() {
            return previewText('unsavedLocally');
          },
          get remoteLabel() {
            return previewText('mCPRemoteVersion');
          },
          language:
            typeof local === 'string' && node?.docType === 'react-page' ? 'typescript' : 'json',
          local: local === undefined ? previewText('localContentDoesNotExist') : serialize(local),
          remote: remote === undefined ? previewText('theRemoteFileWasDeleted') : serialize(remote),
        };
      },
      resolveConflict: async (target, resolution) => {
        const scope = runtimeWorkspaceRef.current;
        const assertScope = () => {
          if (
            runtimeWorkspaceRef.current !== scope ||
            scope.projectId !== runtimeProjectId ||
            scope.vfs !== vfs
          )
            throw createDisplayError(() =>
              previewText('theWorkspaceHasChangedCompareTheConflictAgain'),
            );
        };
        assertScope();
        const fileId = await resolveActivityFileId(target);
        assertScope();
        if (!fileId)
          return {
            outcome: 'not-found',
            get message() {
              return previewText('theConflictingResourceCouldNotBeParsed');
            },
          };
        if (target.kind !== 'database') {
          const resolved = await handleResolveFileConflict(
            fileId,
            resolution,
            undefined,
            comparedMcpVersions.current.get(`${runtimeProjectId}:${fileId}`),
          );
          assertScope();
          return resolved
            ? {
                outcome: 'opened',
                message:
                  resolution === 'keep-local'
                    ? previewText('localContentWasKeptAndTheBackendDraftWasConfirmed')
                    : previewText('theRemoteVersionWasAcceptedTheLocalVersionWasBackedUp'),
              }
            : {
                outcome: 'conflict',
                get message() {
                  return previewText('conflictResolutionWasCanceled');
                },
              };
        }
        if (resolution === 'keep-local')
          return {
            outcome: 'conflict',
            get message() {
              return previewText('resolveDatabaseStructureDifferencesInTheERDifferencesPanel');
            },
          };
        const confirmed = await dialogConfirm(
          previewText(
            'acceptingTheRemoteVersionWillDiscardUnsavedChangesAndCannotBeUndoneContinue',
          ),
        );
        assertScope();
        if (!confirmed)
          return {
            outcome: 'conflict',
            get message() {
              return previewText('acceptingTheRemoteVersionWasCanceled');
            },
          };
        if (target.kind === 'database') {
          const resourceList = (await mcpActivityController.executeCommand(
            'locode.database.listResources',
          )) as { resources?: Array<Record<string, unknown>> } | undefined;
          assertScope();
          const resource = resourceList?.resources?.find(
            (item) => item.serviceId === target.resourceId,
          );
          await mcpActivityController.executeCommand('locode.database.openResourceDraft', {
            ...(resource ? { resource } : {}),
            fileId,
            openTab: false,
            refreshSchemaBundle: true,
            includeSchemaBundle: true,
          });
          assertScope();
          await fileEditor.commands.execute('tab.reloadFromVfs', {
            fileId,
            source: 'external',
            force: true,
          });
          assertScope();
          await mcpActivityController.executeCommand('engine.openResource', {
            target,
            resourceId: target.resourceId,
            preview: false,
            activate: true,
            ...('focus' in target && target.focus ? { focusTarget: target.focus } : {}),
          });
          return {
            outcome: 'opened',
            get message() {
              return previewText('theRemoteDatabaseStructureWasAccepted');
            },
          };
        }
        return {
          outcome: 'failed',
          get message() {
            return previewText('unsupportedResourceType');
          },
        };
      },
      notify: (level, message) => {
        void messageApi[level](message);
      },
    });
    return () => mcpActivityController.setRuntime(undefined);
  }, [
    fileEditor.commands,
    findDirtyActivityTab,
    handleResolveFileConflict,
    hasActivityWorkspaceTargets,
    mcpActivityController,
    messageApi,
    dialogConfirm,
    resolveActivityFileId,
    synchronizeExternalWorkspace,
    tabManager,
    runtimeProjectId,
    vfs,
  ]);

  useEffect(() => {
    if (!mcpActivityController || !externalMcpActivityBatch) return;
    let cancelled = false;
    void mcpActivityController
      .ingest(externalMcpActivityBatch.activities)
      .catch((error) => {
        void messageApi.error(
          error instanceof Error ? error.message : previewText('mCPActivityProcessingFailed'),
        );
      })
      .finally(() => {
        if (!cancelled) acknowledgeMcpActivityBatch?.(externalMcpActivityBatch.batchId);
      });
    return () => {
      cancelled = true;
    };
  }, [acknowledgeMcpActivityBatch, externalMcpActivityBatch, mcpActivityController, messageApi]);

  const issueDeepLinkHandledRef = useRef(false);
  useEffect(() => {
    if (
      issueDeepLinkHandledRef.current ||
      !initialIssueWorkbenchView ||
      !workspaceState.vfsInitialized
    ) {
      return;
    }
    issueDeepLinkHandledRef.current = true;
    void pluginContext.commands?.execute('workbench.openView', {
      viewId: initialIssueWorkbenchView.viewId,
      label: initialIssueWorkbenchView.label,
      ...(initialIssueWorkbenchView.instanceId
        ? { instanceId: initialIssueWorkbenchView.instanceId }
        : {}),
      ...(typeof initialIssueWorkbenchView.preview === 'boolean'
        ? { preview: initialIssueWorkbenchView.preview }
        : {}),
      params: initialIssueWorkbenchView.params,
    });
    const url = new URL(window.location.href);
    for (const key of [
      'issueAction',
      'issueTaskId',
      'issueTemplateId',
      'issueResourceType',
      'issueResourceId',
      'issueResourceName',
    ]) {
      url.searchParams.delete(key);
    }
    window.history.replaceState(window.history.state, '', url);
  }, [initialIssueWorkbenchView, pluginContext.commands, workspaceState.vfsInitialized]);

  useEffect(() => {
    const commands = pluginContext.commands;
    if (!workspaceState.vfsInitialized || !runtimeProjectId || !commands?.execute) return;
    const url = new URL(window.location.href);
    const templateId = url.searchParams.get('templateImport')?.trim();
    const uploadToken = url.searchParams.get('templateUpload')?.trim();
    if (!templateId) return;
    url.searchParams.delete('templateImport');
    url.searchParams.delete('templateUpload');
    window.history.replaceState(window.history.state, '', url);
    const preparedSource = uploadToken
      ? consumeTemplateImportHandoff(uploadToken, {
          applicationId: runtimeProjectId,
          templateId,
        })
      : undefined;
    void commands.execute('workbench.openView', {
      viewId: 'project-version.import',
      label: templateText('fromTemplate'),
      preview: false,
      params: { templateId, ...(preparedSource ? { preparedSource } : {}) },
    });
  }, [pluginContext.commands, runtimeProjectId, workspaceState.vfsInitialized]);

  useEffect(() => {
    const trustedOrigins = new Set([window.location.origin]);
    try {
      trustedOrigins.add(
        new URL(resolveApplicationsRuntimeBase({}), window.location.origin).origin,
      );
    } catch {
      /* ignore invalid configuration */
    }
    const handleMessage = (event: MessageEvent) => {
      if (!trustedOrigins.has(event.origin) || !isPlainRecord(event.data)) return;
      if (event.data.applicationId !== runtimeProjectId) return;
      if (event.data.type === 'locode:create-issue' && typeof event.data.pageId === 'string') {
        void pluginContext.commands?.execute('workbench.openView', {
          viewId: 'issues.compose',
          instanceId: 'new',
          get label() {
            return previewText('newTask');
          },
          preview: false,
          params: {
            issueTemplateId: 'bug',
            issueResourceType: 'page',
            issueResourceId: event.data.pageId,
            ...(typeof event.data.pageName === 'string'
              ? { issueResourceName: event.data.pageName }
              : {}),
          },
        });
        window.focus();
      }
      if (event.data.type === 'locode:open-issue' && typeof event.data.taskId === 'string') {
        void pluginContext.commands?.execute('workbench.openView', {
          viewId: 'issues.detail',
          instanceId: event.data.taskId,
          get label() {
            return previewText('taskDetails');
          },
          preview: false,
          params: { taskId: event.data.taskId },
        });
        window.focus();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [pluginContext.commands, runtimeProjectId]);

  const subscribeLocodeWorkspaceChanges = useCallback(
    (listener: (change?: LocodeWorkspaceChange) => void | Promise<void>) => {
      const eventBus = fileEditor.eventBus;
      const on = eventBus?.on?.bind(eventBus);
      if (!on) return () => undefined;
      const emit = (change?: LocodeWorkspaceChange) => {
        void listener(change);
      };
      const unsubscribers = [
        on('fs:nodeDeleted', ({ nodeId, path }: { nodeId: string; path: string }) => {
          emit({
            operation: 'delete',
            fileId: nodeId,
            path: toLocodeWorkspaceEventPath(path),
          });
        }),
        on('fs:nodeCreated', ({ node }: { node: FSNodeMetadata }) => {
          if (node.type !== 'file') {
            emit(undefined);
            return;
          }
          emit({
            operation: 'create',
            fileId: node.id,
            path: toLocodeWorkspaceEventPath(node.path),
            docType: node.docType,
          });
        }),
        on('fs:treeChanged', () => emit(undefined)),
        on('fs:nodeRenamed', () => emit(undefined)),
        on('fs:nodeMoved', () => emit(undefined)),
      ].filter((unsubscribe): unsubscribe is () => void => typeof unsubscribe === 'function');
      return () => {
        for (const unsubscribe of unsubscribers) {
          unsubscribe();
        }
      };
    },
    [fileEditor.eventBus],
  );
  const locodeWorkspaceEvents = useMemo(
    () => ({ subscribeWorkspaceChanges: subscribeLocodeWorkspaceChanges }),
    [subscribeLocodeWorkspaceChanges],
  );

  const handleClearLocalDatabases = useCallback(async () => {
    const ok = await dialogConfirm(
      previewText(
        'clearTheLocalDatabaseThisPermanentlyDeletesAllLocalIndexedDBProjectDataAndTheProjectRegistryThePageWillRefreshAfterConfirmation',
      ),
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
    messageApi.success(previewText('theLocalDatabaseWasClearedRefreshingThePage'));
    window.setTimeout(() => {
      window.location.href = window.location.pathname;
    }, 300);
  }, [dialogConfirm, messageApi]);

  const plugins = usePreviewPlugins({
    onClearLocalDatabases: handleClearLocalDatabases,
    extraFileNodeMeta: publicationEnabled
      ? (node) => {
          if (node.type === 'directory') {
            return <ResourcePublicationFolderBadge node={node} targets={publication.targets} />;
          }
          if (!isPublishableResourceType(node.docType)) return null;
          const target = publication.targets.find((item) => item.fileId === node.id);
          return (
            <ResourcePublicationBadge
              compact
              target={target}
              dirty={target?.relatedFileIds.some((id) => workspaceState.dirtyFileIds.has(id))}
              onRefresh={() => void publication.refresh()}
            />
          );
        }
      : undefined,
    workspaceProjectId,
    appMode,
    vfs,
    locode: stableLocodeDatabaseHost,
    executeAppCommand,
    agentHeaderTrailingActionSlot: CODEX_MCP_SETUP_ACTION,
    workspace: workspaceState,
    workspaceEvents: locodeWorkspaceEvents,
    canvas: canvasState,
    project: projectState,
    ...(mcpActivityController ? { mcpActivityController } : {}),
  });

  const handleSwitchProject = useCallback(
    async (nextProjectId: string) => {
      const target = mergedProjects.find(
        (p: RuntimeProjectListItem) =>
          p.applicationId === nextProjectId ||
          p.id === nextProjectId ||
          p.vfsProjectId === nextProjectId,
      );
      if (!target) {
        return;
      }
      await openProject({ ...target, lastOpenedAt: Date.now() });
    },
    [mergedProjects, openProject],
  );
  const handleOpenTenantApplications = useCallback(() => {
    setShowWelcomeOverride(true);
  }, []);
  const forcedOpenDialogId = resolveForcedOpenDialogId(activeSchema, canvasState.breadcrumbItems);

  const editorShell = createElement(
    CodexMcpSetupControlContext.Provider,
    { value: codexMcpSetupControl },
    <ConnectionProvider
      enabled={Boolean(imBackendRequest)}
      request={imBackendRequest}
      resetKey={imConnectionResetKey}
      currentUserCode={locodeHostUserCode}
      endpoint={`${resolveLocodeApiPrefix()}/ws`}
      tokenProvider={getAccessToken}
      onIncomingMessage={onIncomingMessage}
    >
      {notificationHolder}
      <AppShell
        workspaceId={workspaceId}
        persistenceAdapter={persistenceAdapter}
        renderMode={renderMode}
        canvasReadOnly={workspaceState.shellGenerationLock}
        title={title ?? getProjectDisplayName(projectState.activeProjectConfig)}
        subtitle={subtitle}
        tenantName={titleBarTenantName}
        topUnit={titleBarTopUnit}
        onOpenTenantWorkbench={
          previewApplicationId && titleBarTopUnit?.trim() ? handleOpenTenantWorkbench : undefined
        }
        userAvatarUrl={userAvatarUrl}
        userName={userName}
        userTenantRoleName={userTenantRoleName}
        onLogout={onLogout}
        onOpenProjectManager={disableProjectChrome ? undefined : handleOpenTenantApplications}
        onOpenProjectDropdown={refreshApplicationDirectory}
        tenantOptions={tenantOptions}
        selectedTopUnit={selectedTopUnit}
        onSelectTenant={onSelectTenant}
        projectList={disableProjectChrome ? undefined : projectList}
        tenantApplications={disableProjectChrome ? undefined : titleBarTenantApplications}
        activeProjectId={runtimeProjectId}
        onSwitchProject={disableProjectChrome ? undefined : handleSwitchProject}
        documentsUrl={
          documentsUrl ??
          productDocumentsPath((import.meta as ImportMetaWithOptionalEnv).env?.BASE_URL)
        }
        onOpenDocuments={handleOpenDocuments}
        {...(initialWorkbenchModeId ? { initialWorkbenchModeId } : {})}
        {...(initialWorkbenchView ? { initialWorkbenchView } : {})}
        sidebarProps={{
          contracts: activeComponentContracts,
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
        resourceCommandExecutor={executeAppCommand}
        {...(jobController ? { jobController } : {})}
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
        searchFiles={workspaceState.fsTree}
        onSearchOpenFile={workspaceState.handleOpenFileFromTree}
        searchText={vfs.searchWorkspace ? searchWorkspaceText : undefined}
        savingFileIds={workspaceState.savingFileIds}
        remoteConflictFileIds={mcpRemoteConflictFileIds}
        remoteChangeConflict={
          activeMcpRemoteConflict
            ? {
                message: activeMcpRemoteConflict.message,
                onCompare: () => {
                  void handleCompareMcpRemoteConflict(
                    activeMcpRemoteConflict.operationId,
                    activeMcpRemoteConflict.targetId,
                  );
                },
                onKeepLocal: () => {
                  void mcpActivityController
                    ?.resolveConflict(
                      activeMcpRemoteConflict.operationId,
                      activeMcpRemoteConflict.targetId,
                      'keep-local',
                    )
                    .catch((error) => {
                      void messageApi.error(
                        error instanceof Error
                          ? error.message
                          : previewText('failedToKeepLocalContent'),
                      );
                    });
                },
                onAcceptRemote: () => {
                  void mcpActivityController
                    ?.resolveConflict(
                      activeMcpRemoteConflict.operationId,
                      activeMcpRemoteConflict.targetId,
                      'accept-remote',
                    )
                    .catch((error) => {
                      void messageApi.error(
                        error instanceof Error
                          ? error.message
                          : previewText('failedToAcceptRemoteContent'),
                      );
                    });
                },
              }
            : undefined
        }
        rendererContentVersion={workspaceState.rendererContentVersion}
        onActivateTab={workspaceState.handleActivateTab}
        onCloseTab={workspaceState.handleCloseTab}
        onCloseOtherTabs={workspaceState.handleCloseOtherTabs}
        onCloseRightTabs={workspaceState.handleCloseRightTabs}
        onCloseAllTabs={workspaceState.handleCloseAllTabs}
        onCloseSavedTabs={workspaceState.handleCloseSavedTabs}
        onMoveTab={workspaceState.handleMoveTab}
        onPinTab={workspaceState.handlePinTab}
        onRevealNodeInExplorer={workspaceState.handleRevealNodeInExplorer}
        onOpenRuntimePage={handleOpenRuntimePage}
        onOpenSwaggerDocs={appMode === 'shell' ? handleOpenSwaggerDocs : undefined}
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
        getRendererHistory={(fileId) => {
          const saved = tabManager.getHistorySnapshot(fileId);
          if (
            !saved ||
            typeof saved.current !== 'string' ||
            !saved.undoStack.every((value) => typeof value === 'string') ||
            !saved.redoStack.every((value) => typeof value === 'string')
          )
            return undefined;
          return saved as { current: string; undoStack: string[]; redoStack: string[] };
        }}
        setRendererHistory={(fileId, snapshot) => tabManager.saveHistorySnapshot(fileId, snapshot)}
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
          (
            dispatch: (
              fileId: string,
              content: FileContent,
              working: FileContent,
              options?: { contentAcknowledged?: boolean },
            ) => void,
          ) => {
            return fileEditor.eventBus!.on('file:saved', ({ fileId, contentAcknowledged }) => {
              const session = fileEditor.sessions?.getSession(fileId);
              if (session)
                dispatch(fileId, session.persistedContent, session.workingContent, {
                  contentAcknowledged: contentAcknowledged === true,
                });
            });
          },
          [fileEditor.eventBus, fileEditor.sessions],
        )}
        onRendererDocumentDispatchChange={useCallback(
          (
            dispatch: {
              fileId: string;
              save: () => Promise<void>;
              undo: () => void;
              redo: () => void;
              getWorkingDocument: () => FileContent;
              replaceWorkingDocument: (content: FileContent) => void;
            } | null,
          ) => {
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
        applicationActions={
          <>
            {previewApplicationId ? (
              <TooltipButton
                label={previewText('previewApplication')}
                onClick={handlePreviewApplication}
                className="inline-flex h-7 w-7 items-center justify-center rounded border-0 bg-transparent p-1.5 text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
              >
                <Eye size={16} aria-hidden="true" />
              </TooltipButton>
            ) : null}
            {publicationEnabled ? (
              <PublicationEntry
                count={publicationCount}
                unknown={Boolean(publication.error)}
                onClick={() => {
                  publication.setOpen(true);
                  void publication.refresh();
                }}
              />
            ) : null}
          </>
        }
        showRuntimePageButton={!publicationEnabled}
        toolbarExtra={
          <div className="flex items-center gap-2">
            <PreviewToolbar
              previewT={previewT as (...args: any[]) => string}
              appMode={appMode}
              activeScenario={activeScenario}
              scenarioOptions={scenarioOptions}
              onActiveScenarioChange={setActiveScenario}
              figmaFileInputRef={figmaFileInputRef}
              onImportFigmaFile={handleImportFigmaFile}
              onOpenFigmaImport={() => setFigmaImportDialogOpen(true)}
              onImportFigmaSample={handleImportFigmaSample}
              onDownloadMarkdown={handleDownloadMarkdown}
              showSaveAction={
                fileToolbarVisibility.save &&
                !(publicationEnabled && isPublishableResourceType(activeDocumentTab?.docType))
              }
              showImportFigmaSample={fileToolbarVisibility.importFigma}
              showDownloadMarkdown={fileToolbarVisibility.downloadMarkdown}
              showHistoryActions={fileToolbarVisibility.history}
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
            {publicationEnabled && isPublishableResourceType(activeDocumentTab?.docType) ? (
              <ResourcePublicationToolbar
                target={activePublicationTarget}
                dirty={activePublicationDirty}
                busy={publication.busy || workspaceState.shellGenerationLock}
                onRefresh={() => void publication.refresh()}
                onSave={() => {
                  if (activePublicationTarget)
                    void publication
                      .saveDraft(activePublicationTarget)
                      .catch((error) =>
                        messageApi.error(
                          error instanceof Error ? error.message : previewText('saveFailed'),
                        ),
                      );
                }}
                onPreview={() => {
                  if (activePublicationTarget)
                    void openPublicationPage(activePublicationTarget, true);
                }}
                onViewPublished={() => {
                  if (activePublicationTarget)
                    void openPublicationPage(activePublicationTarget, false);
                }}
                onPublish={() => {
                  if (activePublicationTarget)
                    void publishSelectedResources([activePublicationTarget]);
                }}
              />
            ) : null}
          </div>
        }
      >
        <PreviewCanvasStage
          appMode={appMode}
          activeScenario={activeScenario}
          schema={activeSchema}
          surface={activeComponentSurface}
          {...(canvasState.activeSubviewScope?.treeId
            ? { activeSubviewTreeId: canvasState.activeSubviewScope.treeId }
            : {})}
          {...(forcedOpenDialogId ? { forcedOpenDialogId } : {})}
          shellGenerationLock={workspaceState.shellGenerationLock}
          shellGenerationReason={workspaceState.shellGenerationReason}
          fileId={activeDocumentTab?.fileId ?? shellSnapshot.currentFileId ?? activeScenario}
          gatewayLoader={gatewayLoader}
          systemPickerFetcher={systemPickerFetcher}
          {...(locodeDatabaseHost?.applicationId
            ? { applicationId: locodeDatabaseHost.applicationId }
            : {})}
          {...(locodeDatabaseHost?.topUnit ? { topUnit: locodeDatabaseHost.topUnit } : {})}
          {...(gatewayExecutor ? { gatewayExecutor } : {})}
          fileLoader={fileLoader}
        />
      </AppShell>
      <DatabaseResourceEditorHost key={databaseWorkspaceScope} />
      {publicationEnabled ? (
        <ResourcePublicationPanel
          open={publication.open}
          targets={publication.targets}
          dirtyIds={workspaceState.dirtyFileIds}
          loading={publication.loading}
          busy={publication.busy}
          error={publication.error}
          results={publication.results}
          onClose={() => publication.setOpen(false)}
          onRefresh={() => void publication.refresh()}
          onPublish={(targets) => void publishSelectedResources(targets)}
          onRecover={workspaceState.handleOpenSyncRecovery}
        />
      ) : null}

      <WorkspaceRecoveryPanel
        open={workspaceState.syncRecoveryOpen}
        mode={workspaceState.syncRecoveryMode}
        fileId={workspaceState.syncRecoveryFileId}
        projectId={runtimeProjectId}
        applicationId={locodeDatabaseHost?.applicationId}
        vfs={vfs}
        getWorkingContent={(fileId) => {
          const session = fileEditor.sessions?.getSession(fileId);
          const selectedConflict =
            workspaceState.syncRecoveryMode === 'save-conflict' &&
            workspaceState.syncRecoveryFileId === fileId;
          return session && (selectedConflict || session.dirty)
            ? session.workingContent
            : undefined;
        }}
        getWorkingFileIds={() => fileEditor.sessions?.getDirtyFileIds() ?? []}
        onReload={(backup) =>
          workspaceState.reloadRecoveredWorkspace(backup, () => window.location.reload())
        }
        onResolve={handleResolveFileConflict}
        onResolveBatch={handleResolveFileConflicts}
        onOpenFile={async (fileId) => {
          await fileEditor.commands.execute('tab.open', { fileId });
          workspaceState.handleCloseSyncRecovery();
        }}
        onRetry={workspaceState.handleRetryWorkspaceSync}
        onClose={workspaceState.handleCloseSyncRecovery}
        onChanged={() => {
          workspaceState.refreshFsTree();
          void publication.refresh();
        }}
      />

      <antd.Modal
        open={figmaImportDialogOpen}
        title={previewT('import.figmaDialogTitle')}
        onCancel={closeFigmaImportDialog}
        footer={
          <>
            <antd.Button onClick={() => figmaFileInputRef.current?.click()}>
              {previewT('import.figmaImportPackage')}
            </antd.Button>
            <antd.Button onClick={closeFigmaImportDialog}>
              {previewT('import.figmaCancel')}
            </antd.Button>
            <antd.Button type="primary" loading={figmaImporting} onClick={handleImportFigmaUrl}>
              {previewT('import.figmaImport')}
            </antd.Button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="block text-xs text-text-secondary">
            <span className="mb-1 block">{previewT('import.figmaUrlLabel')}</span>
            <input
              className="h-8 w-full rounded border border-border-ide bg-bg-panel px-2 text-text-primary outline-none focus:border-blue-500"
              placeholder={previewT('import.figmaUrlPlaceholder')}
              value={figmaImportUrl}
              onChange={(event) => setFigmaImportUrl(event.target.value)}
            />
          </label>
          <label className="block text-xs text-text-secondary">
            <span className="mb-1 block">{previewT('import.figmaTokenLabel')}</span>
            <input
              className="h-8 w-full rounded border border-border-ide bg-bg-panel px-2 text-text-primary outline-none focus:border-blue-500"
              type="password"
              autoComplete="off"
              placeholder={previewT('import.figmaTokenPlaceholder')}
              value={figmaImportToken}
              onChange={(event) => setFigmaImportToken(event.target.value)}
            />
          </label>
          <label className="block text-xs text-text-secondary">
            <span className="mb-1 block">{previewT('import.figmaModeLabel')}</span>
            <select
              className="h-8 w-full rounded border border-border-ide bg-bg-panel px-2 text-text-primary outline-none focus:border-blue-500"
              aria-label={previewT('import.figmaModeLabel')}
              value={figmaImportMode}
              onChange={(event) => setFigmaImportMode(event.target.value as FigmaImportMode)}
            >
              <option value="pixel">{previewT('toolbar.importFigmaPixel')}</option>
              <option value="editable">{previewT('toolbar.importFigmaEditable')}</option>
            </select>
          </label>
        </div>
      </antd.Modal>

      <CodexMcpSetupDialog
        open={showCodexMcpSetupDialog}
        onClose={() => setShowCodexMcpSetupDialog(false)}
        baseUrl={window.location.origin}
        apiPrefix={resolveLocodeApiPrefix()}
        legacyAuthToken={getAccessToken()}
        mcpStatusScope={codexMcpStatusScope}
        mcpStatusToken={
          (import.meta as ImportMetaWithOptionalEnv).env?.VITE_LOCODE_MCP_STATUS_TOKEN
        }
        targetApplication={locodeMcpTargetApplication}
        onRegenerateMcpStatusScope={onRegenerateCodexMcpStatusScope}
        onCreateMcpToken={(input) => createLocodeMcpAccessToken(mcpTokenClient, input)}
        onListMcpTokens={() => listLocodeMcpAccessTokens(mcpTokenClient)}
        onRevokeMcpToken={(tokenId) => revokeLocodeMcpAccessToken(mcpTokenClient, tokenId)}
      />
      <ChatWindow
        open={activeImWindow?.open ?? false}
        modal={activeImWindow?.modal ?? false}
        onClose={() => setImWindow((current) => current && { ...current, open: false })}
        applicationId={locodeHostApplicationId}
        topUnit={locodeHostTopUnit}
        currentUserCode={locodeHostUserCode}
        currentUserName={userName}
        showWorkGroups
        unitAsImGroup={unitAsImGroup}
        request={imBackendRequest}
        focusTarget={activeImWindow?.focusTarget}
      />
      {DialogPortal}
      {!disableProjectChrome &&
        !isExplicitAdminEntry &&
        (projectState.isFirstLaunch || showWelcomeOverride) && (
          <WelcomeScreen
            projects={recentProjects}
            tenantApplications={tenantApplications}
            tenantOptions={tenantOptions}
            selectedTopUnit={selectedTopUnit}
            tenantApplicationsLoading={tenantApplicationsLoading}
            onSelectTenant={onSelectTenant}
            allowCreateProject={allowCreateLocalProjects}
            onSelectProject={async (config) => {
              await openProject(config);
              setShowWelcomeOverride(false);
            }}
            onClose={
              showWelcomeOverride
                ? () => {
                    setShowWelcomeOverride(false);
                  }
                : undefined
            }
          />
        )}
    </ConnectionProvider>,
  );
  return (
    <GatewayDebugHistoryScopeContext.Provider value={ideApplicationScope}>
      {editorShell}
    </GatewayDebugHistoryScopeContext.Provider>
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
    if (auth.state.status !== 'authenticated') {
      return;
    }
    const canonicalUrl = buildCanonicalProjectUrl(
      window.location.pathname,
      window.location.search,
      window.location.hash,
    );
    if (canonicalUrl) {
      window.history.replaceState(null, '', canonicalUrl);
    }
  }, [auth.state.status]);

  const resolvedHostTopUnit = resolveLocodeHostTopUnit({
    projectId: projectBootstrap.projectId,
    resolvedApplicationTopUnit: previewShellProps.resolvedApplicationTopUnit,
    selectedTopUnit: previewShellProps.selectedTopUnit,
    resolvedTopUnit: previewShellProps.resolvedTopUnit,
  });

  useEffect(() => {
    if (auth.state.status !== 'authenticated' || !previewShellProps.selectedTopUnit) {
      return;
    }
    const canonicalAdminUrl = buildCanonicalLocodeAdminUrl(
      window.location.pathname,
      window.location.search,
      previewShellProps.selectedTopUnit,
      window.location.hash,
    );
    if (canonicalAdminUrl) {
      window.history.replaceState(null, '', canonicalAdminUrl);
    }
  }, [auth.state.status, previewShellProps.selectedTopUnit]);

  const locodeDatabaseHost = useMemo(
    () => ({
      ...(projectBootstrap.projectId ? { applicationId: projectBootstrap.projectId } : {}),
      ...(context.moduleId ? { moduleId: context.moduleId } : {}),
      ...(resolvedHostTopUnit !== undefined ? { topUnit: resolvedHostTopUnit } : {}),
      ...(auth.state.user?.userCode ? { userCode: auth.state.user.userCode } : {}),
      ...(previewShellProps.resolvedTenantRole
        ? { tenantRole: previewShellProps.resolvedTenantRole }
        : {}),
      ...(auth.state.user?.loginName === 'admin' || auth.state.user?.userCode === 'admin'
        ? { isSystemAdmin: true }
        : {}),
    }),
    [
      auth.state.user?.userCode,
      auth.state.user?.loginName,
      previewShellProps.resolvedTenantRole,
      projectBootstrap.projectId,
      context.moduleId,
      resolvedHostTopUnit,
    ],
  );

  const baseWorkspaceId = useMemo(() => resolveLocodeShellWorkspaceId(context), [context]);
  const workspaceId = useMemo(() => {
    if (baseWorkspaceId !== LOCODE_ADMIN_WORKSPACE_ID) {
      return baseWorkspaceId;
    }
    return `${baseWorkspaceId}:${resolvedHostTopUnit ?? 'default'}`;
  }, [baseWorkspaceId, resolvedHostTopUnit]);
  const shellReady = isAdminShellReady({
    projectBootstrap,
    selectedTopUnit: previewShellProps.selectedTopUnit,
    resolvedTopUnit: previewShellProps.resolvedTopUnit,
    tenantApplicationsLoading: previewShellProps.tenantApplicationsLoading,
  });
  const editorReady =
    shellReady && (!projectBootstrap.projectId || Boolean(previewShellProps.vfsAdapter));
  const previewProps = {
    workspaceId,
    ideHistoryOwner: previewShellProps.ideHistoryOwner,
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
    unitAsImGroup: readApplicationImConfig(previewShellProps.applicationSetup).unitAsImGroup,
    ...(previewShellProps.resolvedTenantRoleName !== undefined
      ? { userTenantRoleName: previewShellProps.resolvedTenantRoleName }
      : {}),
    ...(previewShellProps.userAvatarUrl !== undefined
      ? { userAvatarUrl: previewShellProps.userAvatarUrl }
      : {}),
    ...(previewShellProps.vfsAdapter !== undefined
      ? { vfsAdapter: previewShellProps.vfsAdapter }
      : {}),
    ...(previewShellProps.externalWorkspaceChange !== undefined
      ? { externalWorkspaceChange: previewShellProps.externalWorkspaceChange }
      : {}),
    ...(previewShellProps.externalMcpActivityBatch !== undefined
      ? { externalMcpActivityBatch: previewShellProps.externalMcpActivityBatch }
      : {}),
    ...(previewShellProps.acknowledgeMcpActivityBatch !== undefined
      ? { acknowledgeMcpActivityBatch: previewShellProps.acknowledgeMcpActivityBatch }
      : {}),
    ...(previewShellProps.codexMcpStatus !== undefined
      ? { codexMcpStatus: previewShellProps.codexMcpStatus }
      : {}),
    ...(previewShellProps.codexMcpConnected !== undefined
      ? { codexMcpConnected: previewShellProps.codexMcpConnected }
      : {}),
    ...(previewShellProps.codexMcpStatusScope !== undefined
      ? { codexMcpStatusScope: previewShellProps.codexMcpStatusScope }
      : {}),
    ...(previewShellProps.onRegenerateCodexMcpStatusScope !== undefined
      ? { onRegenerateCodexMcpStatusScope: previewShellProps.onRegenerateCodexMcpStatusScope }
      : {}),
    ...(context.fileId !== undefined ? { autoOpenFileId: context.fileId } : {}),
    onLogout: previewShellProps.onLogout,
    allowCreateLocalProjects: false,
    hostProject: projectBootstrap.project,
    refreshApplicationDirectory: previewShellProps.refreshApplicationDirectory,
    backendApplications: previewShellProps.backendApplications,
    tenantOptions: previewShellProps.tenantOptions,
    ...(previewShellProps.selectedTopUnit !== undefined
      ? { selectedTopUnit: previewShellProps.selectedTopUnit }
      : {}),
    tenantApplicationsLoading: previewShellProps.tenantApplicationsLoading,
    onSelectTenant: previewShellProps.onSelectTenant,
    locodeDatabaseHost,
    showCodexMcpSetup: true,
  } satisfies PreviewShellAppProps;
  if (context.applicationPicker && auth.state.status === 'authenticated') {
    return <ApplicationPickerPage {...previewShellProps} />;
  }

  return (
    <>
      {auth.state.status === 'authenticated' && editorReady ? (
        <PreviewShellAppContent key={previewShellKey(previewProps)} {...previewProps} />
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
                ? previewText('checkingLocodeLoginStatus')
                : auth.state.status === 'authenticated'
                  ? projectBootstrap.status === 'ready'
                    ? projectBootstrap.projectId && !previewShellProps.vfsAdapter
                      ? previewText('initializingTheLocalWorkspace')
                      : previewText('loadingTenantApplications')
                    : previewText('initializingTheProject')
                  : previewText('signInToLocodeFirst')
            }
          />
        </div>
      )}
      {DialogPortal}
    </>
  );
}

function previewShellKey(props: PreviewShellAppProps) {
  return JSON.stringify([
    props.workspaceId,
    props.ideHistoryOwner?.environment,
    props.ideHistoryOwner?.userCode,
    props.locodeDatabaseHost?.topUnit,
    props.projectId,
  ]);
}

export function PreviewShellApp(props: PreviewShellAppProps = {}) {
  return (
    <antd.App>
      <PreviewShellAppContent key={previewShellKey(props)} {...props} />
    </antd.App>
  );
}

function AppContent() {
  const locodeContext = useMemo(() => parseLocodeShellContext(), []);
  return <PreviewLocodeHost context={locodeContext} />;
}

export function App() {
  if (isProjectHelpRoute(window.location.pathname)) {
    return (
      <antd.App>
        <ProjectHelpPage />
      </antd.App>
    );
  }
  return (
    <antd.App>
      <AppContent />
    </antd.App>
  );
}
