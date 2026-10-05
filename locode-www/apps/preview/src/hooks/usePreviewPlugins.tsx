import { DatabaseEditSessions } from '@shenbi/editor-plugin-database-er';
import { OntologySessionStore } from '@shenbi/editor-plugin-ontology';
import { GatewayHistoryStore } from '@shenbi/editor-plugin-gateway';
import { createTestCenterInstance } from '@shenbi/editor-plugin-test-center';
import { createProjectStatsPlugin } from '@shenbi/editor-plugin-project-stats';
import { ISSUES_PRIMARY_PANEL_ID } from '@shenbi/editor-plugin-issues';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  createWorkspaceFilesHostAdapter,
  type FilesHostAdapter,
  useDiagnosticStore,
  getPresentedFileErrorCountMap,
  connectDebugWorkspace,
} from '@shenbi/editor-ui';
import { type VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { createLocodeDictionaryAdminHostAdapter } from '../features/admin/dictionary-admin-host';
import { createLocodeAdminHostAdapter } from '../features/admin/createLocodeAdminHostAdapter';
import {
  createPreviewAdminHostAdapter,
  createPreviewAdminHostRuntimeContext,
} from '../features/admin/createPreviewAdminHostAdapter';
import { createLocodeUnitAdminHostAdapter } from '../features/admin/unit-admin-host';
import { createLocodeUserAdminHostAdapter } from '../features/admin/user-admin-host';
import { createLocodeLogAdminHostAdapter } from '../features/admin/log-admin-host';
import { createLocodeCalendarAdminHostAdapter } from '../features/admin/calendar-admin-host';
import {
  createLocodeDeptUnitAdminHostAdapter,
  createLocodeDeptUserAdminHostAdapter,
} from '../features/admin/dept-admin-host';
import { createLocodeTenantAdminHostAdapter } from '../features/admin/tenant-admin-host';
import { createLocodeAuthorizationAdminHostAdapter } from '../features/admin/authorization-admin-host';
import { createLocodeApkAdminHostAdapter } from '../features/admin/apk-admin-host';
import { createLocodeApplicationAdminHostAdapter } from '../features/admin/application-admin-host';
import { createLocodePersonalAdminHostAdapter } from '../features/admin/personal-admin-host';
import { createLocodeDatabaseAdminHostAdapter } from '../features/admin/database-admin-host';
import {
  createLocodeRuleAdminHostAdapter,
  createLocodeFormulaAdminHostAdapter,
} from '../features/admin/rule-formula-admin-host';
import { createPreviewGitLabSyncAdapter } from '../features/gitlab-sync/createPreviewGitLabSyncAdapter';
import { resolvePreviewPlugins } from '../preview-plugin-registry';
import type {
  PreviewCanvasState,
  PreviewProjectState,
  PreviewServiceContainer,
  PreviewWorkspaceState,
  PreviewWorkspaceEvents,
} from '../preview-types';

interface UsePreviewPluginsOptions {
  workspaceProjectId?: string | undefined;
  appMode: import('../preview-types').AppMode;
  previewT: (...args: any[]) => string;
  filesT: (...args: any[]) => string;
  executeAppCommand: (commandId: string, payload?: unknown) => Promise<unknown>;
  vfs: VirtualFileSystemAdapter;
  services: PreviewServiceContainer;
  project: PreviewProjectState;
  workspace: PreviewWorkspaceState;
  extraFileNodeMeta?: import('@shenbi/editor-plugin-files').FileExplorerProps['renderNodeMeta'];
  workspaceEvents?: PreviewWorkspaceEvents | undefined;
  canvas: PreviewCanvasState;
  locode?: import('../preview-types').PreviewPluginFactoryContext['locode'];
  mcpActivityController?: import('@shenbi/editor-plugin-mcp-activity').McpActivityController;
  agentHeaderTrailingActionSlot?: import('react').ReactNode | undefined;
  onClearLocalDatabases?: import('@shenbi/editor-plugin-files').FileExplorerProps['onClearLocalDatabases'];
}

/**
 * Create a proxy that delegates all property access to `ref.current`,
 * so closures capturing the proxy always see the latest value.
 */
function createRefProxy<T extends object>(ref: { current: T }): T {
  return new Proxy({} as T, {
    get(_target, prop, receiver) {
      const value = Reflect.get(ref.current, prop, receiver);
      return typeof value === 'function' ? value.bind(ref.current) : value;
    },
    has(_target, prop) {
      return prop in ref.current;
    },
    ownKeys() {
      return Reflect.ownKeys(ref.current);
    },
    getOwnPropertyDescriptor(_target, prop) {
      return Object.getOwnPropertyDescriptor(ref.current, prop);
    },
  });
}

export function usePreviewPlugins({
  workspaceProjectId,
  appMode,
  previewT,
  filesT,
  executeAppCommand,
  vfs,
  services,
  project,
  workspace,
  extraFileNodeMeta,
  workspaceEvents,
  canvas,
  locode,
  mcpActivityController,
  agentHeaderTrailingActionSlot,
  onClearLocalDatabases,
}: UsePreviewPluginsOptions) {
  // Store rapidly-changing objects in refs so plugin manifests stay stable.
  // Plugin render / execute closures use proxies over these refs to always
  // read the latest values without forcing manifest recreation.
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;

  const canvasRef = useRef(canvas);
  canvasRef.current = canvas;

  const projectRef = useRef(project);
  projectRef.current = project;

  // Stable proxies — same object identity across renders, but always
  // delegate to the latest ref.current.
  const workspaceProxy = useMemo(() => createRefProxy(workspaceRef), []);
  const canvasProxy = useMemo(() => createRefProxy(canvasRef), []);
  const projectProxy = useMemo(() => createRefProxy(projectRef), []);
  // 插件列表会随权限、工作区恢复等变化重建，统计 store 必须在同一项目会话内复用。
  const projectStatsPlugin = useMemo(
    () => createProjectStatsPlugin(),
    [vfs, locode?.applicationId, locode?.topUnit, locode?.userCode],
  );
  const testCenterInstance = useMemo(
    () =>
      createTestCenterInstance({
        embeddedInPanel: locode?.applicationId ? ISSUES_PRIMARY_PANEL_ID : undefined,
      }),
    [workspaceProjectId, vfs, locode?.applicationId, locode?.topUnit, locode?.userCode],
  );

  const databaseEditSessions = useMemo(
    () =>
      new DatabaseEditSessions(
        () =>
          new Set(
            workspaceRef.current.tabManager
              .getTabs()
              .filter((tab) => tab.kind === 'file')
              .map((tab) => tab.fileId),
          ),
        (fileId) => {
          const tab = workspaceRef.current.tabManager
            .getTabs()
            .find((tab) => tab.kind === 'file' && tab.fileId === fileId);
          if (tab && !tab.isDirty) workspaceRef.current.tabManager.markDirty(fileId, true);
        },
        (fileId) =>
          workspaceRef.current.tabManager
            .getTabs()
            .some((tab) => tab.kind === 'file' && tab.fileId === fileId && tab.isDirty),
      ),
    [workspaceProjectId, vfs, locode?.topUnit, locode?.userCode],
  );
  useEffect(
    () =>
      databaseEditSessions.connect((listener) =>
        workspaceRef.current.tabManager.subscribe(listener),
      ),
    [databaseEditSessions],
  );

  const gatewayHistoryStore = useMemo(
    () =>
      new GatewayHistoryStore(
        () =>
          new Set(
            workspaceRef.current.tabManager
              .getTabs()
              .filter((tab) => tab.kind === 'file')
              .map((tab) => tab.fileId),
          ),
      ),
    [workspaceProjectId, vfs, locode?.topUnit, locode?.userCode],
  );
  useEffect(
    () =>
      gatewayHistoryStore.connect((callback) =>
        workspaceRef.current.tabManager.subscribe(callback),
      ),
    [gatewayHistoryStore],
  );

  const ontologySessionStore = useMemo(
    () =>
      new OntologySessionStore(
        () =>
          new Set(
            workspaceRef.current.tabManager
              .getTabs()
              .filter((tab) => tab.kind === 'file')
              .map((tab) => tab.fileId),
          ),
      ),
    [workspaceProjectId, vfs, locode?.topUnit, locode?.userCode],
  );
  useEffect(
    () =>
      ontologySessionStore.connect((callback) =>
        workspaceRef.current.tabManager.subscribe(callback),
      ),
    [ontologySessionStore],
  );

  // Keep configuration identity when returning to a workspace; execution data is cleared on exit.
  const debugScopes = useRef(new Map<string, object>());
  const debugScope = useMemo(() => {
    const key = JSON.stringify([appMode, workspaceProjectId, locode?.topUnit, locode?.userCode]);
    let scope = debugScopes.current.get(key);
    if (!scope) {
      scope = {};
      debugScopes.current.set(key, scope);
    }
    return scope;
  }, [appMode, workspaceProjectId, vfs, locode?.topUnit, locode?.userCode]);
  useLayoutEffect(
    () =>
      connectDebugWorkspace(
        debugScope,
        () =>
          new Set(
            workspaceRef.current.tabManager
              .getTabs()
              .filter((tab) => tab.kind === 'file')
              .map((tab) => tab.fileId),
          ),
        (callback) => workspaceRef.current.tabManager.subscribe(callback),
        appMode === 'shell',
      ),
    [debugScope, appMode],
  );

  const diagnosticFiles = useDiagnosticStore((state) => state.files);
  const problemCountByFileId = useMemo(() => getPresentedFileErrorCountMap(), [diagnosticFiles]);

  // Stable ref for the files host adapter — updated each render.
  const filesHostAdapterRef = useRef<FilesHostAdapter>(
    createWorkspaceFilesHostAdapter(workspace, { problemCountByFileId, onClearLocalDatabases }),
  );
  filesHostAdapterRef.current = createWorkspaceFilesHostAdapter(workspace, {
    problemCountByFileId,
    extraFileNodeMeta,
    onClearLocalDatabases,
  });

  // Only recreate plugins when truly structural properties change:
  // - appMode (shell vs scenarios)
  // All fast-moving runtime state (tabs, schemas, dirty flags, files options)
  // flows through proxies/refs so manifests stay stable across shell updates.
  const scenarioWorkspaceDependency = appMode === 'shell' ? null : workspace;
  const scenarioCanvasDependency = appMode === 'shell' ? null : canvas;
  const scenarioProjectDependency = appMode === 'shell' ? null : project;
  const gitlabProjectId = project.activeProjectConfig?.gitlabProjectId;
  const gitlabProjectName = project.activeProjectConfig?.projectName;
  const gitlabBranch = project.activeProjectConfig?.branch;
  const adminHostRuntimeContext = useMemo(
    () => createPreviewAdminHostRuntimeContext({ project, locode }),
    [
      locode?.applicationId,
      locode?.isSystemAdmin,
      locode?.tenantRole,
      locode?.topUnit,
      locode?.userCode,
      project.activeProjectConfig?.applicationId,
      project.activeProjectConfig?.vfsProjectId,
      project.activeProjectId,
      project.gitlabUser?.username,
    ],
  );
  const adminHostAdapters = useMemo(
    () => [
      ...(locode
        ? [
            createLocodeDictionaryAdminHostAdapter({
              executeCommand: executeAppCommand,
            }),
            createLocodeUnitAdminHostAdapter({ executeCommand: executeAppCommand }),
            createLocodeUserAdminHostAdapter({ executeCommand: executeAppCommand }),
            createLocodeLogAdminHostAdapter({ executeCommand: executeAppCommand }),
            createLocodeCalendarAdminHostAdapter({ executeCommand: executeAppCommand }),
            createLocodeDeptUnitAdminHostAdapter({ executeCommand: executeAppCommand }),
            createLocodeDeptUserAdminHostAdapter({ executeCommand: executeAppCommand }),
            createLocodeTenantAdminHostAdapter({ executeCommand: executeAppCommand }),
            createLocodeAuthorizationAdminHostAdapter({ executeCommand: executeAppCommand }),
            createLocodeApkAdminHostAdapter({ executeCommand: executeAppCommand }),
            createLocodeApplicationAdminHostAdapter({ executeCommand: executeAppCommand }),
            createLocodePersonalAdminHostAdapter({ executeCommand: executeAppCommand }),
            createLocodeDatabaseAdminHostAdapter({ executeCommand: executeAppCommand }),
            createLocodeRuleAdminHostAdapter({ executeCommand: executeAppCommand }),
            createLocodeFormulaAdminHostAdapter({ executeCommand: executeAppCommand }),
          ]
        : []),
      createPreviewAdminHostAdapter(),
      createLocodeAdminHostAdapter(),
    ],
    [executeAppCommand, locode],
  );
  const gitlabSyncAdapter = useMemo(
    () =>
      createPreviewGitLabSyncAdapter({
        applicationId: locode?.applicationId,
        activeProjectId: project.activeProjectId,
        project,
        refreshFileTree: () => workspaceRef.current.refreshFsTree(),
        vfs,
      }),
    [
      gitlabBranch,
      gitlabProjectId,
      gitlabProjectName,
      locode?.applicationId,
      project.activeProjectConfig?.applicationId,
      project.activeProjectId,
      project.handleSelectGitLabProject,
      project.handleUnbindProject,
      vfs,
    ],
  );

  return useMemo(() => {
    const context = {
      appMode,
      projectStatsPlugin,
      databaseEditSessions,
      gatewayHistoryStore,
      ontologySessionStore,
      testCenterInstance,
      project: projectProxy,
      workspace: workspaceProxy,
      workspaceEvents,
      canvas: canvasProxy,
      vfs,
      locode,
      mcpActivityController,
      agentHeaderTrailingActionSlot,
      services,
      commands: {
        executeAppCommand,
      },
      translations: {
        previewT,
        filesT,
      },
      featureFlags: {
        shellMode: appMode === 'shell',
      },
      adapters: {
        files: {
          ...filesHostAdapterRef.current,
          ref: filesHostAdapterRef,
        },
        gitlabSync: gitlabSyncAdapter,
        adminHost: adminHostAdapters,
        adminRuntimeContext: adminHostRuntimeContext,
      },
    };

    return resolvePreviewPlugins(context as any);
  }, [
    projectStatsPlugin,
    databaseEditSessions,
    gatewayHistoryStore,
    ontologySessionStore,
    testCenterInstance,
    appMode,
    executeAppCommand,
    filesT,
    previewT,
    services,
    workspaceEvents,
    locode?.applicationId,
    locode?.topUnit,
    locode?.userCode,
    mcpActivityController,
    agentHeaderTrailingActionSlot,
    vfs,
    gitlabSyncAdapter,
    adminHostAdapters,
    adminHostRuntimeContext,
    workspaceProxy,
    canvasProxy,
    projectProxy,
    scenarioWorkspaceDependency,
    scenarioCanvasDependency,
    scenarioProjectDependency,
  ]);
}
