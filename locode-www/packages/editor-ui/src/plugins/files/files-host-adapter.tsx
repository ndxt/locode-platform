import {
  defineEditorPlugin,
  type EditorPluginManifest,
  type PluginBackendService,
} from '@shenbi/editor-plugin-api';
import {
  collectFileReferences,
  collectApiReferences,
  collectPageReferences,
  collectFlowReferences,
  createFilesPlugin,
  FileExplorer,
  type CreateFilesPluginOptions,
  type FileExplorerProps,
  type FileReferenceRequestTarget,
} from '@shenbi/editor-plugin-files';
import { AlertTriangle, Braces, Cloud, LoaderCircle } from 'lucide-react';
import { isFileTabState, isFileTabUnavailable } from '@shenbi/editor-core';
import { useDialog } from '../../hooks/use-dialog';
import type { WorkspaceHostState } from '../../hooks/useWorkspaceHost';

type WorkspaceFilesHostSource = Pick<
  WorkspaceHostState,
  | 'fsTree'
  | 'vfsInitialized'
  | 'vfsInitializationFailed'
  | 'tabSnapshot'
  | 'dirtyFileIds'
  | 'savingFileIds'
  | 'recycleBinFiles'
  | 'recycleBinLoading'
  | 'recycleBinError'
  | 'recycleBinSupported'
  | 'fileExplorerStatusText'
  | 'fileExplorerExpandedIds'
  | 'fileExplorerFocusedId'
  | 'handleExpandedIdsChange'
  | 'handleFocusedIdChange'
  | 'handleSaveGuarded'
  | 'handleCloseTab'
  | 'handleOpenFileFromTree'
  | 'handleCreateFile'
  | 'handleCreateDirectory'
  | 'handleDeleteNode'
  | 'handleDeleteNodes'
  | 'handleRefreshRecycleBin'
  | 'handleRestoreRecycleFiles'
  | 'handleDeleteRecycleFiles'
  | 'handleClearRecycleBin'
  | 'handleRenameNode'
  | 'refreshFsTree'
  | 'handleMoveNode'
  | 'handleCopyNode'
  | 'sharedFileTreeSyncSupported'
  | 'fileRecoveryWorkspaceId'
  | 'fileRecoveryApplicationName'
  | 'handleInspectRemoteFiles'
  | 'handleRecoverRemoteFiles'
  | 'handleReadLocalConflictFile'
  | 'sharedFileTreeInspection'
  | 'sharedFileTreeInspectionLoading'
  | 'sharedFileTreeInspectionError'
  | 'handleInspectSharedFileTree'
  | 'handleSyncSharedFileTree'
  | 'workspaceSyncDetails'
  | 'workspaceSyncLoading'
  | 'workspaceSyncError'
  | 'handleRefreshWorkspaceSync'
  | 'handleRetrySyncOperation'
  | 'handleDiscardSyncOperation'
  | 'handleResolveWorkspaceConflict'
  | 'handleOpenSyncRecovery'
  | 'filesystemService'
>;

type WorkspaceFilesHostSourceWithMeta = WorkspaceFilesHostSource & {
  renderFileNodeMeta?: FileExplorerProps['renderNodeMeta'];
};

export interface FilesHostAdapter {
  explorerProps: FileExplorerProps;
  activeFileId?: string | undefined;
  closeActiveFile: () => void;
}

export interface CreateFilesHostPluginOptions extends Omit<
  CreateFilesPluginOptions,
  'renderPrimaryPanel'
> {
  hostAdapter: FilesHostAdapter;
  /** When provided, render reads the latest adapter from this ref instead of the static hostAdapter. */
  hostAdapterRef?: { current: FilesHostAdapter } | undefined;
}

export interface CreateFilesHostCommandsPluginOptions {
  hostAdapter: FilesHostAdapter;
  /** When provided, execute reads the latest adapter from this ref. */
  hostAdapterRef?: { current: FilesHostAdapter } | undefined;
  title: string;
  category: string;
  commandId?: string | undefined;
  shortcutId?: string | undefined;
  keybinding?: string | undefined;
  when?: string | undefined;
  pluginId?: string | undefined;
  pluginName?: string | undefined;
}

export function createWorkspaceFilesHostAdapter(
  workspace: WorkspaceFilesHostSourceWithMeta,
  options?: {
    problemCountByFileId?: Record<string, number> | undefined;
    extraFileNodeMeta?: FileExplorerProps['renderNodeMeta'];
    onClearLocalDatabases?: FileExplorerProps['onClearLocalDatabases'];
  },
): FilesHostAdapter {
  const activeFileTab = workspace.tabSnapshot.tabs.find(
    (tab) => tab.fileId === workspace.tabSnapshot.activeTabId && tab.kind === 'file',
  );
  const activeFileId = activeFileTab?.fileId;
  return {
    explorerProps: {
      onClearLocalDatabases: options?.onClearLocalDatabases,
      tree: workspace.fsTree,
      treeLoadState: workspace.vfsInitializationFailed
        ? 'error'
        : workspace.vfsInitialized
          ? 'ready'
          : 'loading',
      activeFileId: isFileTabState(activeFileTab)
        ? (activeFileTab.openedFromFileId ?? activeFileId)
        : activeFileId,
      dirtyFileIds: workspace.dirtyFileIds,
      savingFileIds: workspace.savingFileIds,
      renderNodeMeta: options?.extraFileNodeMeta
        ? (node) => (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {(workspace.renderFileNodeMeta ?? renderWorkspaceFileNodeMeta)(node)}
              {options.extraFileNodeMeta?.(node)}
            </span>
          )
        : (workspace.renderFileNodeMeta ?? renderWorkspaceFileNodeMeta),
      ...(options?.problemCountByFileId
        ? { problemCountByFileId: options.problemCountByFileId }
        : {}),
      statusText: workspace.fileExplorerStatusText,
      canSaveActiveFile:
        !isFileTabUnavailable(activeFileTab) &&
        Boolean(activeFileId && workspace.dirtyFileIds.has(activeFileId)),
      onSaveActiveFile: workspace.handleSaveGuarded,
      initialExpandedIds: workspace.fileExplorerExpandedIds,
      initialFocusedId: workspace.fileExplorerFocusedId,
      onExpandedIdsChange: workspace.handleExpandedIdsChange,
      onFocusedIdChange: workspace.handleFocusedIdChange,
      onOpenFile: workspace.handleOpenFileFromTree,
      onCreateFile: workspace.handleCreateFile,
      onCreateDirectory: workspace.handleCreateDirectory,
      onDeleteNode: workspace.handleDeleteNode,
      onDeleteNodes: workspace.handleDeleteNodes,
      onRenameNode: workspace.handleRenameNode,
      onRefresh: workspace.refreshFsTree,
      onMoveNode: workspace.handleMoveNode,
      onCopyNode: workspace.handleCopyNode,
      ...(workspace.filesystemService
        ? {
            onLocatePageReferences: (target: FileReferenceRequestTarget) =>
              collectPageReferences({
                tree: workspace.fsTree,
                readFile: (fileId) => workspace.filesystemService!.readFile(fileId),
                targetFileId: target.fileId,
              }),
            onLocateFlowReferences: (target: FileReferenceRequestTarget) =>
              collectFlowReferences({
                tree: workspace.fsTree,
                readFile: (fileId) => workspace.filesystemService!.readFile(fileId),
                targetFileId: target.fileId,
              }),
            onLocateApiReferences: (target: FileReferenceRequestTarget) =>
              collectApiReferences({
                tree: workspace.fsTree,
                readFile: (fileId) => workspace.filesystemService!.readFile(fileId),
                targetFileId: target.fileId,
              }),
            onLocateReferences: (target: FileReferenceRequestTarget) =>
              collectFileReferences({
                tree: workspace.fsTree,
                readFile: (fileId) => workspace.filesystemService!.readFile(fileId),
                targetFileId: target.fileId,
              }),
          }
        : {}),
      ...(workspace.sharedFileTreeSyncSupported
        ? {
            sharedFileTreeInspection: workspace.sharedFileTreeInspection,
            sharedFileTreeInspectionLoading: workspace.sharedFileTreeInspectionLoading,
            sharedFileTreeInspectionError: workspace.sharedFileTreeInspectionError,
            onInspectSharedFileTree: workspace.handleInspectSharedFileTree,
            onSyncSharedFileTree: workspace.handleSyncSharedFileTree,
            recoveryWorkspaceId: workspace.fileRecoveryWorkspaceId,
            recoveryApplicationName: workspace.fileRecoveryApplicationName,
            onInspectRemoteFiles: workspace.handleInspectRemoteFiles,
            onRecoverRemoteFiles: workspace.handleRecoverRemoteFiles,
            onReadLocalConflictFile: workspace.handleReadLocalConflictFile,
            workspaceSyncDetails: workspace.workspaceSyncDetails,
            workspaceSyncLoading: workspace.workspaceSyncLoading,
            workspaceSyncError: workspace.workspaceSyncError,
            onRefreshWorkspaceSync: workspace.handleRefreshWorkspaceSync,
            onRetrySyncOperation: workspace.handleRetrySyncOperation,
            onDiscardSyncOperation: workspace.handleDiscardSyncOperation,
            onResolveWorkspaceConflict: workspace.handleResolveWorkspaceConflict,
            onOpenSyncRecovery: workspace.handleOpenSyncRecovery,
          }
        : {}),
      ...(workspace.recycleBinSupported
        ? {
            recycleBin: {
              files: workspace.recycleBinFiles,
              loading: workspace.recycleBinLoading,
              error: workspace.recycleBinError,
              onRefresh: workspace.handleRefreshRecycleBin,
              onRestore: workspace.handleRestoreRecycleFiles,
              onDelete: workspace.handleDeleteRecycleFiles,
              onClear: workspace.handleClearRecycleBin,
            },
          }
        : {}),
    },
    activeFileId,
    closeActiveFile: () => {
      if (activeFileId) {
        workspace.handleCloseTab(activeFileId);
      }
    },
  };
}

function renderWorkspaceFileNodeMeta(
  node: Parameters<NonNullable<FileExplorerProps['renderNodeMeta']>>[0],
) {
  const swagger = node.fileType === 'api' && node.hasSwaggerDoc ? <SwaggerFileBadge /> : null;
  const sync = node.syncStatus ? <WorkspaceSyncBadge status={node.syncStatus} /> : null;
  return swagger || sync ? (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
      {sync}
      {swagger}
    </span>
  ) : null;
}

function WorkspaceSyncBadge({
  status,
}: {
  status: NonNullable<FileExplorerProps['tree'][number]['syncStatus']>;
}) {
  const config =
    status === 'clean'
      ? { title: '已同步到后台', color: '#16a34a', Icon: Cloud }
      : status === 'metadata-only'
        ? { title: '内容将在首次打开时下载', color: '#64748b', Icon: Cloud }
        : status === 'syncing'
          ? { title: '正在同步到后台', color: '#2563eb', Icon: LoaderCircle }
          : status === 'conflict' || status === 'error'
            ? {
                title: status === 'conflict' ? '存在同步冲突' : '同步失败，可稍后重试',
                color: '#dc2626',
                Icon: AlertTriangle,
              }
            : {
                title: status === 'recovery' ? '待恢复文件' : '本地修改等待同步',
                color: '#d97706',
                Icon: Cloud,
              };
  return (
    <span
      title={config.title}
      aria-label={config.title}
      style={{ display: 'inline-flex', color: config.color, flexShrink: 0 }}
    >
      <config.Icon size={12} className={status === 'syncing' ? 'animate-spin' : undefined} />
    </span>
  );
}

function SwaggerFileBadge() {
  return (
    <span
      title="已生成 Swagger 文档"
      aria-label="已生成 Swagger 文档"
      style={{
        display: 'inline-flex',
        width: 14,
        height: 14,
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 7,
        border: '1px solid #15803d',
        background: '#86efac',
        color: '#052e16',
      }}
    >
      <Braces size={10} strokeWidth={2.4} />
    </span>
  );
}

function HostFileExplorer({
  explorerProps,
  backend,
}: {
  explorerProps: FileExplorerProps;
  backend?: PluginBackendService | undefined;
}) {
  const { confirm, DialogPortal } = useDialog();
  return (
    <FileExplorer
      {...explorerProps}
      modelBackend={backend}
      confirmDelete={confirm}
      dialogPortal={DialogPortal}
    />
  );
}

export function createFilesHostPlugin({
  hostAdapter,
  hostAdapterRef,
  ...options
}: CreateFilesHostPluginOptions): EditorPluginManifest {
  return createFilesPlugin({
    ...options,
    renderPrimaryPanel: (context) => {
      const adapter = hostAdapterRef ? hostAdapterRef.current : hostAdapter;
      const backend = context?.environment?.pluginContext?.backend;
      return (
        <HostFileExplorer
          key={backend?.applicationId}
          explorerProps={adapter.explorerProps}
          backend={backend}
        />
      );
    },
  });
}

export function createFilesHostCommandsPlugin({
  hostAdapter,
  hostAdapterRef,
  title,
  category,
  commandId = 'files.closeActiveTab',
  shortcutId = 'files.closeActiveTab.shortcut',
  keybinding = 'Ctrl+W',
  when = 'editorFocused && !inputFocused',
  pluginId = 'shenbi.plugin.files.commands',
  pluginName = 'Files Commands',
}: CreateFilesHostCommandsPluginOptions): EditorPluginManifest {
  return defineEditorPlugin({
    id: pluginId,
    name: pluginName,
    contributes: {
      commands: [
        {
          id: commandId,
          title,
          category,
          execute: () => {
            const adapter = hostAdapterRef ? hostAdapterRef.current : hostAdapter;
            adapter.closeActiveFile();
          },
        },
      ],
      shortcuts: [
        {
          id: shortcutId,
          commandId,
          keybinding,
          when,
        },
      ],
    },
  });
}
