import { i18n, useTranslation } from '@shenbi/i18n';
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
  if (node.type === 'directory') {
    const states = new Set<NonNullable<typeof node.syncStatus>>();
    const collect = (current: typeof node) => {
      if (current.syncStatus && !['clean', 'metadata-only'].includes(current.syncStatus)) {
        states.add(current.syncStatus);
      }
      current.children?.forEach(collect);
    };
    collect(node);
    return states.size ? (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        {[...states].sort().map((status) => (
          <WorkspaceSyncBadge key={status} status={status} dot />
        ))}
      </span>
    ) : null;
  }
  const swagger = node.docType === 'api' && node.hasSwaggerDoc ? <SwaggerFileBadge /> : null;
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
  dot = false,
}: {
  status: NonNullable<FileExplorerProps['tree'][number]['syncStatus']>;
  dot?: boolean;
}) {
  const { t } = useTranslation('editorUi');
  const config =
    status === 'clean'
      ? { title: t('fileBadges.clean'), color: '#16a34a', Icon: Cloud }
      : status === 'metadata-only'
        ? { title: t('fileBadges.metadataOnly'), color: '#64748b', Icon: Cloud }
        : status === 'syncing'
          ? { title: t('fileBadges.syncing'), color: '#2563eb', Icon: LoaderCircle }
          : status === 'conflict' || status === 'error'
            ? {
                title: status === 'conflict' ? t('fileBadges.conflict') : t('fileBadges.error'),
                color: '#dc2626',
                Icon: AlertTriangle,
              }
            : {
                title: status === 'recovery' ? t('fileBadges.recovery') : t('fileBadges.pending'),
                color: '#d97706',
                Icon: Cloud,
              };
  return (
    <span
      title={config.title}
      aria-label={config.title}
      style={{ display: 'inline-flex', alignItems: 'center', color: config.color, flexShrink: 0 }}
    >
      {dot ? (
        <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: config.color }} />
      ) : (
        <config.Icon size={12} className={status === 'syncing' ? 'animate-spin' : undefined} />
      )}
    </span>
  );
}

function SwaggerFileBadge() {
  const { t } = useTranslation('editorUi');
  return (
    <span
      title={t('fileBadges.swagger')}
      aria-label={t('fileBadges.swagger')}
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

export function createFilesHostPlugin(options: CreateFilesHostPluginOptions): EditorPluginManifest {
  const { hostAdapter, hostAdapterRef } = options;
  const renderPrimaryPanel: CreateFilesPluginOptions['renderPrimaryPanel'] = (context) => {
    const adapter = hostAdapterRef ? hostAdapterRef.current : hostAdapter;
    const backend = context?.environment?.pluginContext?.backend;
    return (
      <HostFileExplorer
        key={backend?.applicationId}
        explorerProps={adapter.explorerProps}
        backend={backend}
      />
    );
  };
  return createFilesPlugin(
    Object.defineProperties(
      {},
      {
        ...Object.getOwnPropertyDescriptors(options),
        ...Object.getOwnPropertyDescriptors({ renderPrimaryPanel }),
      },
    ) as CreateFilesPluginOptions,
  );
}

export function createFilesHostCommandsPlugin(
  options: CreateFilesHostCommandsPluginOptions,
): EditorPluginManifest {
  const {
    hostAdapter,
    hostAdapterRef,
    commandId = 'files.closeActiveTab',
    shortcutId = 'files.closeActiveTab.shortcut',
    keybinding = 'Ctrl+W',
    when = 'editorFocused && !inputFocused',
    pluginId = 'shenbi.plugin.files.commands',
  } = options;
  return defineEditorPlugin({
    id: pluginId,
    get name() {
      return options.pluginName ?? i18n.t('hostCommands.filesCommandsName', { ns: 'editorUi' });
    },
    contributes: {
      commands: [
        {
          id: commandId,
          get title() {
            return options.title;
          },
          get category() {
            return options.category;
          },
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
