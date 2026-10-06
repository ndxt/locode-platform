import { createDisplayError } from '@shenbi/i18n/core';
import { previewText } from './frontend-i18n';
import { i18n } from '@shenbi/i18n';
import {
  defineEditorPlugin,
  type CanvasRendererRevealTarget,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import {
  resolveFileIdentity,
  requireRuntimeFileId,
  isFileTabState,
  type FileType,
  type FSNodeMetadata,
} from '@shenbi/editor-core';
import {
  createFilesHostCommandsPlugin,
  createFilesHostPlugin,
  getEnabledHostPluginRegistrationIds,
  resolveHostPluginRegistrations,
} from '@shenbi/editor-ui';
import { createShadowDocsViewerPlugin } from '@shenbi/editor-plugin-shadow-docs-viewer';
import { type CreateFilesPluginOptions } from '@shenbi/editor-plugin-files';
import { createAdminPlugin } from '@shenbi/editor-plugin-admin';
import { createSetterPlugin } from '@shenbi/editor-plugin-setter';
import { createGatewayPlugin } from '@shenbi/editor-plugin-gateway';
import { createFlowManagementPlugin } from '@shenbi/editor-plugin-workflow';
import { createDatabaseErPlugin } from '@shenbi/editor-plugin-database-er';
import { createDictionaryPlugin } from '@shenbi/editor-plugin-dictionary';
import { createPermissionPlugin } from '@shenbi/editor-plugin-permission';
import { createPageCanvasPlugin } from '@shenbi/editor-plugin-page-canvas';
import { createReactPagePlugin } from '@shenbi/editor-plugin-react-page';
import { createAiUsagePlugin, type AiUsageLogRecord } from '@shenbi/editor-plugin-ai-usage';
import {
  createTestCenterInstance,
  TEST_CENTER_WORKBENCH_VIEW_ID,
} from '@shenbi/editor-plugin-test-center';
import { BugPlay } from 'lucide-react';
import { createImPlugin } from '@shenbi/editor-plugin-im';
import { createIssuesPlugin, ISSUES_PRIMARY_PANEL_ID } from '@shenbi/editor-plugin-issues';
import { createProjectStatsPlugin } from '@shenbi/editor-plugin-project-stats';
import { createRuntimeMonitorPlugin } from '@shenbi/editor-plugin-runtime-monitor';
import { createMcpActivityPlugin } from '@shenbi/editor-plugin-mcp-activity';
import { createLocodeAgentPlugin } from '@shenbi/editor-plugin-agent';
import {
  ClaudeWebDatabase,
  listAiRequestLogs,
  type WebAiRequestLogRecord,
} from '@local/claude-code-agent-web';
import {
  createAppSettingsPlugin,
  createProjectVersionPlugin,
} from '@shenbi/editor-plugin-app-settings';
import { createOntologyStudioPlugin } from '@shenbi/editor-plugin-ontology';
import type { PreviewPluginFactoryContext, PreviewPluginRegistration } from './preview-types';
import '../../../vendor/claude-lib/packages/web-ui/src/styles.css';
import '../../../vendor/claude-lib/packages/locode-bridge/src/styles.css';

const FILE_TAB_TYPES = new Set<FileType>([
  'page',
  'mobile',
  'api',
  'flow',
  'db',
  'dict',
  'md',
  'react-page',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function getActiveVfsProjectId(context: PreviewPluginFactoryContext): string | undefined {
  return (
    context.project.activeProjectId ??
    context.project.activeProjectConfig?.vfsProjectId ??
    context.locode?.applicationId
  );
}

function normalizeWorkspaceLookupPath(path: string): string {
  const normalized = path.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/g, '');
  if (normalized === '/workspace') return '';
  if (normalized.startsWith('/workspace/')) return normalized.slice('/workspace'.length);
  return normalized.startsWith('/') ? normalized : `/${normalized}`;
}

async function resolveResourceNode(
  context: PreviewPluginFactoryContext,
  payload: unknown,
  pluginContext?: PluginContext,
): Promise<FSNodeMetadata | undefined> {
  if (!isRecord(payload)) return undefined;
  const projectId = getActiveVfsProjectId(context);
  if (!projectId) return undefined;
  const activityTarget = isRecord(payload.target) ? payload.target : undefined;
  const fileId =
    typeof payload.fileId === 'string' && payload.fileId.trim()
      ? payload.fileId.trim()
      : (activityTarget?.kind === 'file' || activityTarget?.kind === 'workspace-node') &&
          typeof activityTarget.fileId === 'string' &&
          activityTarget.fileId.trim()
        ? activityTarget.fileId.trim()
        : undefined;
  if (fileId) {
    const directNode = await context.vfs.getNode(projectId, fileId);
    if (directNode?.type === 'directory') return directNode;
    const identity = await resolveFileIdentity(context.vfs, projectId, {
      kind: 'legacy',
      id: fileId,
    });
    return await context.vfs.getNode(projectId, identity.nodeId);
  }
  const path =
    typeof payload.path === 'string' && payload.path.trim()
      ? payload.path.trim()
      : activityTarget?.kind === 'workspace-node' &&
          typeof activityTarget.path === 'string' &&
          activityTarget.path.trim()
        ? activityTarget.path.trim()
        : undefined;
  if (path) {
    const lookupPath = normalizeWorkspaceLookupPath(path);
    return (await context.vfs.listTree(projectId)).find(
      (node) => normalizeWorkspaceLookupPath(node.path) === lookupPath,
    );
  }

  const resourceId =
    typeof payload.resourceId === 'string' && payload.resourceId.trim()
      ? payload.resourceId.trim()
      : activityTarget?.kind === 'database' &&
          typeof activityTarget.resourceId === 'string' &&
          activityTarget.resourceId.trim()
        ? activityTarget.resourceId.trim()
        : undefined;
  if (resourceId && pluginContext?.commands?.execute) {
    const resourceList = (await pluginContext.commands.execute('locode.database.listResources')) as
      | { resources?: Array<Record<string, unknown>> }
      | undefined;
    const resource = resourceList?.resources?.find(
      (item) => typeof item.serviceId === 'string' && item.serviceId.trim() === resourceId,
    );
    if (resource) {
      const draft = (await pluginContext.commands.execute('locode.database.openResourceDraft', {
        resource,
        openTab: false,
        refreshSchemaBundle: true,
        includeSchemaBundle: true,
      })) as { fileId?: string } | undefined;
      if (draft?.fileId) {
        return await context.vfs.getNode(projectId, draft.fileId);
      }
    }
  }
  return undefined;
}

function isCanvasRendererRevealTarget(value: unknown): value is CanvasRendererRevealTarget {
  if (!isRecord(value)) return false;
  if (value.kind === 'schema-node' || value.kind === 'gateway-node') {
    return typeof value.id === 'string' && Boolean(value.id.trim());
  }
  if (value.kind === 'database-table') {
    return typeof value.tableName === 'string' && Boolean(value.tableName.trim());
  }
  return (
    value.kind === 'database-relation' &&
    typeof value.sourceTable === 'string' &&
    Boolean(value.sourceTable.trim()) &&
    typeof value.targetTable === 'string' &&
    Boolean(value.targetTable.trim())
  );
}

function resolveRevealTarget(payload: unknown): CanvasRendererRevealTarget | undefined {
  if (!isRecord(payload)) return undefined;
  if (isCanvasRendererRevealTarget(payload.focusTarget)) return payload.focusTarget;
  const activityTarget = isRecord(payload.target) ? payload.target : undefined;
  return isCanvasRendererRevealTarget(activityTarget?.focus) ? activityTarget.focus : undefined;
}

function isDatabaseActivityPayload(payload: unknown): boolean {
  return isRecord(payload) && isRecord(payload.target) && payload.target.kind === 'database';
}

function createWorkspaceCommandPlugin(context: PreviewPluginFactoryContext) {
  return defineEditorPlugin({
    id: 'preview.workspace',
    name: 'Preview Workspace Commands',
    contributes: {
      commands: [
        {
          id: 'workspace.resolveResource',
          get title() {
            return i18n.t('hostCommands.resolveWorkspaceResource', { ns: 'editorUi' });
          },
          get category() {
            return i18n.t('hostCommands.category.workspace', { ns: 'editorUi' });
          },
          execute: async (_pluginContext, payload) => {
            const projectId = getActiveVfsProjectId(context);
            if (!projectId || !isRecord(payload) || typeof payload.nodeId !== 'string') {
              throw createDisplayError(() =>
                previewText('theResourceHasNotBeenSynchronizedOrDoesNotExist'),
              );
            }
            const identity = await resolveFileIdentity(context.vfs, projectId, {
              kind: 'node',
              id: payload.nodeId,
              requireRemote: true,
              ...(typeof payload.fileType === 'string'
                ? { fileType: payload.fileType as FileType }
                : {}),
            });
            return { ...identity, runtimeId: requireRuntimeFileId(identity) };
          },
        },
        {
          id: 'workspace.resetDocument',
          get title() {
            return i18n.t('commands.resetDocument.title', { ns: 'preview' });
          },
          get category() {
            return i18n.t('hostCommands.category.workspace', { ns: 'editorUi' });
          },
          get description() {
            return i18n.t('commands.resetDocument.description', { ns: 'preview' });
          },
          execute: () => {
            void context.commands.executeAppCommand('workspace.resetDocument');
          },
        },
        {
          id: 'engine.openResource',
          get title() {
            return i18n.t('hostCommands.openEngineResource', { ns: 'editorUi' });
          },
          get category() {
            return i18n.t('hostCommands.category.workspace', { ns: 'editorUi' });
          },
          get description() {
            return i18n.t('hostCommands.description.openEngineResource', { ns: 'editorUi' });
          },
          execute: async (pluginContext, payload) => {
            const node = await resolveResourceNode(context, payload, pluginContext);
            if (!node) {
              return { opened: false, reason: 'not-found' };
            }
            const shouldReveal = !isRecord(payload) || payload.reveal !== false;
            if (shouldReveal) {
              await pluginContext.commands?.execute?.('files.revealNode', { nodeId: node.id });
            }
            if (node.type !== 'file') {
              return { opened: false, revealed: shouldReveal };
            }
            const fileType = node.fileType;
            if (fileType === 'menu') {
              const hasBackendMenuSource = Boolean(
                pluginContext.backend?.request && pluginContext.backend.applicationId,
              );
              await pluginContext.commands?.execute?.(
                'workbench.openView',
                hasBackendMenuSource
                  ? {
                      viewId: 'permission.menu',
                      get label() {
                        return previewText('businessModules');
                      },
                      params: { refreshKey: Date.now(), sourceFileId: node.id },
                    }
                  : {
                      viewId: 'permission.menu',
                      label: node.name,
                      instanceId: node.id,
                      params: { fileId: node.id },
                    },
              );
              await pluginContext.commands?.execute?.('workbench.openPrimaryPanel', {
                panelId: 'dictionary',
              });
              return { opened: true, fileId: node.id, fileType };
            }
            if (fileType && FILE_TAB_TYPES.has(fileType)) {
              const preview =
                isRecord(payload) && typeof payload.preview === 'boolean' ? payload.preview : true;
              const activate =
                isRecord(payload) && typeof payload.activate === 'boolean'
                  ? payload.activate
                  : undefined;
              const replacePreviewFileId =
                isRecord(payload) &&
                typeof payload.replacePreviewFileId === 'string' &&
                payload.replacePreviewFileId.trim()
                  ? payload.replacePreviewFileId.trim()
                  : undefined;
              const focusTarget = resolveRevealTarget(payload);
              if (fileType === 'db' && isDatabaseActivityPayload(payload) && focusTarget) {
                const existingTab = context.workspace.tabManager.getTab(node.id);
                if (
                  context.workspace.tabManager.getActiveTabId() === node.id &&
                  isFileTabState(existingTab)
                ) {
                  if (existingTab.isDirty) {
                    return { opened: false, fileId: node.id, fileType, reason: 'dirty' };
                  }
                  if (existingTab.isPreview && preview === false) {
                    await pluginContext.commands?.execute?.('tab.pin', { fileId: node.id });
                  }
                  const latestTab = context.workspace.tabManager.getTab(node.id);
                  if (latestTab?.isDirty) {
                    return { opened: false, fileId: node.id, fileType, reason: 'dirty' };
                  }
                  if (
                    context.workspace.tabManager.getActiveTabId() === node.id &&
                    isFileTabState(latestTab)
                  ) {
                    await pluginContext.commands?.execute?.('canvas.revealTarget', {
                      fileId: node.id,
                      target: focusTarget,
                    });
                    return { opened: true, fileId: node.id, fileType };
                  }
                }
              }
              await pluginContext.commands?.execute?.('tab.open', {
                fileId: node.id,
                preview,
                ...(activate !== undefined ? { activate } : {}),
                ...(replacePreviewFileId ? { replacePreviewFileId } : {}),
              });
              if (focusTarget) {
                await pluginContext.commands?.execute?.('canvas.revealTarget', {
                  fileId: node.id,
                  target: focusTarget,
                });
              }
              return { opened: true, fileId: node.id, fileType };
            }
            return { opened: false, fileId: node.id, fileType, reason: 'unsupported-file-type' };
          },
        },
        {
          id: 'engine.openRuntimeResource',
          get title() {
            return i18n.t('hostCommands.openRuntimeResource', { ns: 'editorUi' });
          },
          get category() {
            return i18n.t('hostCommands.category.workspace', { ns: 'editorUi' });
          },
          get description() {
            return i18n.t('hostCommands.description.openRuntimeResource', { ns: 'editorUi' });
          },
          execute: async (_pluginContext, payload) => {
            const node = await resolveResourceNode(context, payload);
            if (!node || node.type !== 'file') {
              return { opened: false, reason: 'not-found' };
            }
            if (!node.fileType || !['page', 'mobile', 'react-page'].includes(node.fileType)) {
              return { opened: false, reason: 'unsupported-file-type' };
            }
            return context.commands.executeAppCommand('workspace.openRuntimeResource', {
              ...(isRecord(payload) ? payload : {}),
              fileId: node.id,
              fileType: node.fileType,
              fileName: node.name,
            });
          },
        },
      ],
    },
  });
}

function createCanvasEditingPlugin(context: PreviewPluginFactoryContext) {
  return defineEditorPlugin({
    id: 'preview.canvas-editing',
    name: 'Preview Canvas Editing',
    contributes: {
      commands: [
        {
          id: 'canvas.deleteSelectedNode',
          get title() {
            return i18n.t('hostCommands.deleteSelectedNode', { ns: 'editorUi' });
          },
          get category() {
            return i18n.t('hostCommands.category.canvas', { ns: 'editorUi' });
          },
          enabledWhen: 'hasSelection && !canvasReadOnly && canCanvasDeleteSelection',
          execute: () => {
            context.canvas.handleDeleteSelectedNode();
          },
        },
        {
          id: 'canvas.duplicateSelectedNode',
          get title() {
            return i18n.t('hostCommands.duplicateSelectedNode', { ns: 'editorUi' });
          },
          get category() {
            return i18n.t('hostCommands.category.canvas', { ns: 'editorUi' });
          },
          enabledWhen: 'hasSelection && !canvasReadOnly && canCanvasDuplicateSelection',
          execute: () => {
            context.canvas.handleDuplicateSelectedNode();
          },
        },
        {
          id: 'canvas.moveSelectedNodeUp',
          get title() {
            return i18n.t('hostCommands.moveSelectedNodeUp', { ns: 'editorUi' });
          },
          get category() {
            return i18n.t('hostCommands.category.canvas', { ns: 'editorUi' });
          },
          enabledWhen: 'hasSelection && !canvasReadOnly && canCanvasMoveSelectionUp',
          execute: () => {
            context.canvas.moveSelectedNode(-1);
          },
        },
        {
          id: 'canvas.moveSelectedNodeDown',
          get title() {
            return i18n.t('hostCommands.moveSelectedNodeDown', { ns: 'editorUi' });
          },
          get category() {
            return i18n.t('hostCommands.category.canvas', { ns: 'editorUi' });
          },
          enabledWhen: 'hasSelection && !canvasReadOnly && canCanvasMoveSelectionDown',
          execute: () => {
            context.canvas.moveSelectedNode(1);
          },
        },
        {
          id: 'canvas.handleEscape',
          get title() {
            return i18n.t('hostCommands.handleEscape', { ns: 'editorUi' });
          },
          get category() {
            return i18n.t('hostCommands.category.canvas', { ns: 'editorUi' });
          },
          execute: () => {
            if (context.canvas.activeSubviewScope) {
              context.canvas.exitOneSubview();
            } else {
              context.canvas.handleCanvasDeselectNode();
            }
          },
        },
      ],
      shortcuts: [
        {
          id: 'canvas.deleteSelectedNode.delete',
          commandId: 'canvas.deleteSelectedNode',
          keybinding: 'Delete',
          when: 'editorFocused && !inputFocused',
        },
        {
          id: 'canvas.deleteSelectedNode.backspace',
          commandId: 'canvas.deleteSelectedNode',
          keybinding: 'Backspace',
          when: 'editorFocused && !inputFocused',
        },
        {
          id: 'canvas.moveSelectedNodeUp.shortcut',
          commandId: 'canvas.moveSelectedNodeUp',
          keybinding: 'Alt+ArrowUp',
          when: 'editorFocused && !inputFocused',
        },
        {
          id: 'canvas.moveSelectedNodeDown.shortcut',
          commandId: 'canvas.moveSelectedNodeDown',
          keybinding: 'Alt+ArrowDown',
          when: 'editorFocused && !inputFocused',
        },
        {
          id: 'canvas.handleEscape.shortcut',
          commandId: 'canvas.handleEscape',
          keybinding: 'Escape',
          when: 'editorFocused && !inputFocused',
        },
      ],
      contextMenus: [
        {
          id: 'canvas.moveSelectedNodeUp.context',
          get label() {
            return i18n.t('selectionActions.moveUp', { ns: 'editorUi' });
          },
          commandId: 'canvas.moveSelectedNodeUp',
          area: 'canvas',
          group: 'edit',
        },
        {
          id: 'canvas.duplicateSelectedNode.context',
          get label() {
            return i18n.t('selectionActions.duplicate', { ns: 'editorUi' });
          },
          commandId: 'canvas.duplicateSelectedNode',
          area: 'canvas',
          group: 'edit',
        },
        {
          id: 'canvas.moveSelectedNodeDown.context',
          get label() {
            return i18n.t('selectionActions.moveDown', { ns: 'editorUi' });
          },
          commandId: 'canvas.moveSelectedNodeDown',
          area: 'canvas',
          group: 'edit',
        },
        {
          id: 'canvas.deleteSelectedNode.context',
          get label() {
            return i18n.t('selectionActions.delete', { ns: 'editorUi' });
          },
          commandId: 'canvas.deleteSelectedNode',
          area: 'canvas',
          group: 'edit',
        },
      ],
    },
  });
}

function createPreviewSetterPlugin() {
  return createSetterPlugin();
}

function createFilesPrimaryPlugin(context: PreviewPluginFactoryContext) {
  const options = (context.workspace.filesPrimaryPanelOptions as
    | CreateFilesPluginOptions
    | undefined) ?? {
    files: [],
    activeFileId: undefined,
    status: context.workspace.fileExplorerStatusText,
    onOpenFile: () => undefined,
    onSaveFile: () => undefined,
    onSaveAsFile: () => undefined,
    onRefresh: () => undefined,
  };
  return createFilesHostPlugin(
    Object.defineProperties(
      {},
      {
        ...Object.getOwnPropertyDescriptors(options),
        ...Object.getOwnPropertyDescriptors({
          hostAdapter: context.adapters.files,
          hostAdapterRef: context.adapters.files.ref,
        }),
      },
    ) as Parameters<typeof createFilesHostPlugin>[0],
  );
}

function createFilesCommandsPlugin(context: PreviewPluginFactoryContext) {
  return createFilesHostCommandsPlugin({
    hostAdapter: context.adapters.files,
    hostAdapterRef: context.adapters.files.ref,
    get title() {
      return i18n.t('plugins.files.closeActiveTab', { ns: 'preview' });
    },
    get category() {
      return i18n.t('title', { ns: 'pluginFiles' });
    },
    get pluginName() {
      return i18n.t('hostCommands.filesCommandsName', { ns: 'editorUi' });
    },
  });
}

export function buildPreviewLocodeAgentContext(context: PreviewPluginFactoryContext) {
  return {
    applicationId:
      context.locode?.applicationId ??
      context.project.activeProjectConfig?.applicationId ??
      context.project.activeProjectId ??
      undefined,
    moduleId: context.locode?.moduleId,
    topUnit: context.locode?.topUnit,
    userCode: context.locode?.userCode,
  };
}

function createLocodeAgentManifest(context: PreviewPluginFactoryContext) {
  return createLocodeAgentPlugin({
    vfs: context.vfs,
    getProjectId: () =>
      context.project.activeProjectId ??
      context.project.activeProjectConfig?.vfsProjectId ??
      context.locode?.applicationId,
    getProjectName: () => context.project.activeProjectConfig?.projectName,
    getLocodeContext: () => buildPreviewLocodeAgentContext(context),
    getActiveFile: () => {
      const activeTabId = context.workspace.tabSnapshot.activeTabId;
      const tab = context.workspace.tabSnapshot.tabs.find((item) => item.fileId === activeTabId);
      if (!tab || tab.kind !== 'file') return undefined;
      return {
        fileId: tab.fileId,
        fileName: tab.fileName,
        fileType: tab.fileType,
        filePath: tab.filePath,
        isDirty: tab.isDirty,
      };
    },
    isWorkspaceReady: () =>
      context.workspace.vfsInitialized && !context.workspace.vfsInitializationFailed,
    refreshWorkspace: () => context.workspace.refreshFsTree(),
    subscribeWorkspaceChanges: context.workspaceEvents?.subscribeWorkspaceChanges,
    headerTrailingActionSlot: context.agentHeaderTrailingActionSlot,
  });
}

export function locodeAgentAiUsageDatabaseName(projectId: string | undefined): string {
  return `claude-code-agent-locode-${safeAiUsageDatabaseName(projectId ?? '')}`;
}

function safeAiUsageDatabaseName(projectId: string): string {
  return projectId.replace(/[^A-Za-z0-9_-]/g, '_') || 'default';
}

function mapWebAiRequestLogRecord(record: WebAiRequestLogRecord): AiUsageLogRecord {
  return {
    id: record.id,
    provider: record.provider,
    model: record.model,
    startedAt: record.startedAt,
    firstTokenAt: record.firstTokenAt,
    endedAt: record.endedAt,
    durationMs: record.durationMs,
    firstTokenLatencyMs: record.firstTokenLatencyMs,
    streamed: record.streamed,
    status: record.status,
    inputTokens: record.inputTokens,
    inputMissTokens: record.inputMissTokens,
    outputTokens: record.outputTokens,
    inputCacheTokens: record.inputCacheTokens,
    totalTokens: record.totalTokens,
    creditMultiplier: record.creditMultiplier,
    credits: record.credits,
    inputMissCost: record.inputMissCost,
    inputCacheCost: record.inputCacheCost,
    outputCost: record.outputCost,
    totalCost: record.totalCost,
    currency: record.currency,
    pricingMatchedModel: record.pricingMatchedModel,
    stopReason: record.stopReason,
  };
}

export function createLocodeAgentAiUsageDataSource(context: PreviewPluginFactoryContext) {
  return {
    async listLogs() {
      const projectId = getActiveVfsProjectId(context);
      if (!projectId) return [];
      const db = new ClaudeWebDatabase(locodeAgentAiUsageDatabaseName(projectId));
      try {
        const records = await listAiRequestLogs(db);
        return records.map(mapWebAiRequestLogRecord);
      } finally {
        db.close();
      }
    },
    async deleteLogs(ids: string[]) {
      const projectId = getActiveVfsProjectId(context);
      if (!projectId) return;
      const db = new ClaudeWebDatabase(locodeAgentAiUsageDatabaseName(projectId));
      try {
        await db.aiRequestLogs.bulkDelete([...new Set(ids)].filter(Boolean));
      } finally {
        db.close();
      }
    },
  };
}

export function createAiUsageManifest(context: PreviewPluginFactoryContext) {
  return createAiUsagePlugin({
    dataSource: createLocodeAgentAiUsageDataSource(context),
  });
}

export const PREVIEW_PLUGIN_REGISTRATIONS: PreviewPluginRegistration[] = [
  {
    id: 'preview.workspace',
    order: 10,
    when: () => true,
    create: createWorkspaceCommandPlugin,
  },
  {
    id: 'preview.canvas-editing',
    order: 20,
    when: () => true,
    create: createCanvasEditingPlugin,
  },
  {
    id: 'shenbi.plugin.setter',
    order: 30,
    when: () => true,
    create: createPreviewSetterPlugin,
  },
  {
    id: 'shenbi.plugin.gateway',
    order: 50,
    when: () => true,
    create: (context) => createGatewayPlugin(context.gatewayHistoryStore),
  },
  {
    id: 'shenbi.plugin.workflow',
    order: 52,
    when: (context) => context.featureFlags.shellMode,
    create: () => createFlowManagementPlugin(),
  },
  {
    id: 'shenbi.plugin.shadow-docs-viewer',
    order: 55,
    when: () => true,
    create: () => createShadowDocsViewerPlugin(),
  },
  {
    id: 'shenbi.plugin.database-er',
    order: 56,
    when: () => true,
    create: (context) => createDatabaseErPlugin(context.databaseEditSessions),
  },
  {
    id: 'shenbi.plugin.project-stats',
    order: 56.2,
    when: (context) => context.featureFlags.shellMode,
    create: (context) => context.projectStatsPlugin ?? createProjectStatsPlugin(),
  },
  {
    id: 'shenbi.plugin.im',
    order: 56.33,
    when: (context) => context.featureFlags.shellMode && Boolean(context.locode?.applicationId),
    create: createImPlugin,
  },
  {
    id: 'shenbi.plugin.admin',
    order: 56.25,
    when: (context) => context.featureFlags.shellMode,
    create: (context) =>
      createAdminPlugin({
        hostAdapters: context.adapters.adminHost,
        runtimeContext: context.adapters.adminRuntimeContext,
      }),
  },
  {
    id: 'shenbi.plugin.app-settings',
    order: 56.4,
    when: (context) => context.featureFlags.shellMode,
    create: () => createAppSettingsPlugin(),
  },
  {
    id: 'shenbi.plugin.ontology-studio',
    order: 56.46,
    when: (context) => context.featureFlags.shellMode,
    create: (context) => createOntologyStudioPlugin(context.ontologySessionStore),
  },
  {
    id: 'shenbi.plugin.project-version',
    order: 57.65,
    when: (context) => context.featureFlags.shellMode && Boolean(context.locode?.applicationId),
    create: () => createProjectVersionPlugin(),
  },
  {
    id: 'shenbi.plugin.dictionary',
    order: 56.5,
    when: (context) => context.featureFlags.shellMode,
    create: () => createDictionaryPlugin(),
  },
  {
    id: 'shenbi.plugin.permission',
    order: 57,
    when: (context) => context.featureFlags.shellMode,
    create: () => createPermissionPlugin(),
  },
  {
    id: 'shenbi.plugin.test-center',
    order: 57.5,
    when: (context) => context.featureFlags.shellMode,
    create: (context) => context.testCenterInstance!.plugin,
  },
  {
    id: 'shenbi.plugin.issues',
    order: 57.6,
    when: (context) => context.featureFlags.shellMode && Boolean(context.locode?.applicationId),
    create: (context) =>
      createIssuesPlugin({
        relatedViewIds: [TEST_CENTER_WORKBENCH_VIEW_ID],
        secondarySection: {
          id: 'test-center',
          get label() {
            return i18n.t('activityBar.testCenter', { ns: 'editorUi' });
          },
          icon: <BugPlay size={14} />,
          render: context.testCenterInstance!.renderSidebar,
        },
      }),
  },
  {
    id: 'shenbi.plugin.mcp-activity',
    order: 57.7,
    when: (context) => context.featureFlags.shellMode && Boolean(context.mcpActivityController),
    create: (context) =>
      createMcpActivityPlugin({
        controller: context.mcpActivityController!,
      }),
  },
  {
    id: 'local.claude-code-agent.locode',
    order: 58,
    when: (context) => context.featureFlags.shellMode,
    create: createLocodeAgentManifest,
  },
  {
    id: 'shenbi.plugin.ai-usage',
    order: 58.5,
    when: (context) => context.featureFlags.shellMode,
    create: createAiUsageManifest,
  },
  {
    id: 'shenbi.plugin.runtime-monitor',
    order: 58.6,
    when: (context) => context.featureFlags.shellMode,
    create: createRuntimeMonitorPlugin,
  },
  {
    id: 'shenbi.plugin.page-canvas',
    order: 60,
    when: () => true,
    create: () => createPageCanvasPlugin(),
  },
  {
    id: 'shenbi.plugin.react-page',
    order: 62,
    when: () => true,
    create: () => createReactPagePlugin(),
  },
  {
    id: 'shenbi.plugin.files',
    order: 70,
    when: (context) => context.featureFlags.shellMode,
    create: createFilesPrimaryPlugin,
  },
  {
    id: 'shenbi.plugin.files.commands',
    order: 80,
    when: (context) => context.featureFlags.shellMode,
    create: createFilesCommandsPlugin,
  },
];

export function getEnabledPreviewPluginIds(context: PreviewPluginFactoryContext): string[] {
  return getEnabledHostPluginRegistrationIds(PREVIEW_PLUGIN_REGISTRATIONS, context);
}

export function resolvePreviewPlugins(context: PreviewPluginFactoryContext) {
  return resolveHostPluginRegistrations(PREVIEW_PLUGIN_REGISTRATIONS, {
    ...context,
    testCenterInstance:
      context.testCenterInstance ??
      createTestCenterInstance({
        hostPanelId: context.locode?.applicationId ? ISSUES_PRIMARY_PANEL_ID : undefined,
      }),
  });
}
