import React from 'react';
import { AlertTriangle, Braces, Cloud, LoaderCircle } from 'lucide-react';
import {
  createFilesPlugin,
  FileExplorer,
  type CreateFilesPluginOptions,
  type FileExplorerProps,
} from '@shenbi/editor-plugin-files';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import type { WorkspaceHostState } from '../../hooks/useWorkspaceHost';
import { useDialog } from '../../hooks/use-dialog';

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
  | 'remoteOrphanSupported'
  | 'remoteOrphanScan'
  | 'remoteOrphanLoading'
  | 'remoteOrphanError'
  | 'handleScanRemoteOrphans'
  | 'handleRestoreRemoteOrphans'
  | 'handleRecycleRemoteOrphans'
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
  },
): FilesHostAdapter {
  const activeFileId = workspace.tabSnapshot.tabs.find(
    (tab) => tab.fileId === workspace.tabSnapshot.activeTabId && tab.kind === 'file',
  )?.fileId;
  return {
    explorerProps: {
      tree: workspace.fsTree,
      treeLoadState: workspace.vfsInitializationFailed
        ? 'error'
        : workspace.vfsInitialized
          ? 'ready'
          : 'loading',
      activeFileId,
      dirtyFileIds: workspace.dirtyFileIds,
      savingFileIds: workspace.savingFileIds,
      renderNodeMeta: workspace.renderFileNodeMeta ?? renderWorkspaceFileNodeMeta,
      ...(options?.problemCountByFileId
        ? { problemCountByFileId: options.problemCountByFileId }
        : {}),
      statusText: workspace.fileExplorerStatusText,
      canSaveActiveFile: Boolean(activeFileId && workspace.dirtyFileIds.has(activeFileId)),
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
      ...(workspace.sharedFileTreeSyncSupported
        ? {
            sharedFileTreeInspection: workspace.sharedFileTreeInspection,
            sharedFileTreeInspectionLoading: workspace.sharedFileTreeInspectionLoading,
            sharedFileTreeInspectionError: workspace.sharedFileTreeInspectionError,
            onInspectSharedFileTree: workspace.handleInspectSharedFileTree,
            onSyncSharedFileTree: workspace.handleSyncSharedFileTree,
            workspaceSyncDetails: workspace.workspaceSyncDetails,
            workspaceSyncLoading: workspace.workspaceSyncLoading,
            workspaceSyncError: workspace.workspaceSyncError,
            onRefreshWorkspaceSync: workspace.handleRefreshWorkspaceSync,
            onRetrySyncOperation: workspace.handleRetrySyncOperation,
            onDiscardSyncOperation: workspace.handleDiscardSyncOperation,
            onResolveWorkspaceConflict: workspace.handleResolveWorkspaceConflict,
            ...(workspace.remoteOrphanSupported
              ? {
                  remoteOrphanScan: workspace.remoteOrphanScan,
                  remoteOrphanLoading: workspace.remoteOrphanLoading,
                  remoteOrphanError: workspace.remoteOrphanError,
                  onScanRemoteOrphans: workspace.handleScanRemoteOrphans,
                  onRestoreRemoteOrphans: workspace.handleRestoreRemoteOrphans,
                  onRecycleRemoteOrphans: workspace.handleRecycleRemoteOrphans,
                }
              : {}),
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

function HostFileExplorer({ explorerProps }: { explorerProps: FileExplorerProps }) {
  const { confirm, DialogPortal } = useDialog();
  return <FileExplorer {...explorerProps} confirmDelete={confirm} dialogPortal={DialogPortal} />;
}

export function createFilesHostPlugin({
  hostAdapter,
  hostAdapterRef,
  ...options
}: CreateFilesHostPluginOptions): EditorPluginManifest {
  return createFilesPlugin({
    ...options,
    renderPrimaryPanel: () => {
      const adapter = hostAdapterRef ? hostAdapterRef.current : hostAdapter;
      return <HostFileExplorer explorerProps={adapter.explorerProps} />;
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
