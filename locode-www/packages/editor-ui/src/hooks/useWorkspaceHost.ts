import { createDisplayError } from '@shenbi/i18n/core';
import { i18n, useCurrentLocale } from '@shenbi/i18n';
import {
  buildFSTree,
  createEditorCoreDisplayError,
  getEditorCoreDisplayMessage,
  resolveFileIdentity,
  sameFileContent,
  cloneSchema,
  EDITOR_UNSAVED_TAB_REASON,
  EDITOR_UNSAVED_SESSION_REASON,
  hasSchemaContent,
  isFileTabUnavailable,
  type DeleteNodesResult,
  type EditorEventMap,
  type EditorStateSnapshot,
  type DocType,
  type FileContent,
  type FSNodeMetadata,
  type FSTreeNode,
  type RecycleFileMetadata,
  type RecycleFileTarget,
  type RemoteFileRecoveryPreview,
  type RemoteFileRecoveryRequest,
  type RemoteFileRecoveryResult,
  type SharedFileTreeInspectionResult,
  type SharedFileTreeSyncMode,
  type SharedFileTreeSyncResult,
  type TabManager,
  type TabManagerSnapshot,
  type VirtualFileSystemAdapter,
  type WorkspaceSyncDetails,
  type WorkspaceSyncRecoveryOptions,
  type WorkspaceSyncRecoveryPreview,
  type WorkspaceSyncRecoveryBackup,
  type WorkspaceConflictResolutionOptions,
} from '@shenbi/editor-core';
import type {
  PluginDebugCommandRequest,
  PluginDebugSessionStartOptions,
  PluginDebugSessionState,
  PluginFileOption,
  PluginFileSystemService,
} from '@shenbi/editor-plugin-api';
import { useFileWorkspace } from '@shenbi/editor-plugin-files';
import type { PageSchema } from '@shenbi/schema';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { flushSync } from 'react-dom';
import { useTabManager } from './useTabManager';
import {
  recoverWorkspaceFile,
  recoverWorkspaceFiles,
  type RecoveryEditor,
  type WorkspaceRecoveryBatchResult,
} from './workspace-recovery';

const FS_TREE_REFRESH_DEBOUNCE_MS = 150;
const AGENT_RUNTIME_ROOT_PATH = '/.agent-runtime';

function areStringArraysEqual(left: string[], right: string[]): boolean {
  if (left.length !== right.length) {
    return false;
  }
  return left.every((value, index) => value === right[index]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function getErrorMessage(error: unknown): string {
  const displayMessage = getEditorCoreDisplayMessage(error);
  if (displayMessage !== undefined) return displayMessage;
  return isRecord(error) && typeof error.message === 'string' && error.message
    ? error.message
    : i18n.t('workspaceHost.unknownError', { ns: 'editorUi' });
}

function isCommandNotFoundError(error: unknown): boolean {
  return error instanceof Error && /command not found/i.test(error.message);
}

function getSharedFileTreeSyncModeLabel(mode: SharedFileTreeSyncMode): string {
  if (mode === 'pullManifest') {
    return i18n.t('workspaceHost.pullManifest', { ns: 'editorUi' });
  }
  if (mode === 'pushLocal') {
    return i18n.t('workspaceHost.pushManifest', { ns: 'editorUi' });
  }
  return i18n.t('workspaceHost.mergeSync', { ns: 'editorUi' });
}

function formatSharedFileTreeSyncSuccessMessage(
  mode: SharedFileTreeSyncMode,
  result: SharedFileTreeSyncResult,
): string {
  const label = getSharedFileTreeSyncModeLabel(mode);
  const changedFileCount = result.changedFileIds.length;
  const skippedFileCount = result.skippedFileIds.length;
  if (!result.localChanged && !result.manifestChanged && skippedFileCount === 0) {
    return i18n.t('workspaceHost.syncClean', { ns: 'editorUi', value1: label });
  }
  const localChangeText = result.localChanged
    ? changedFileCount > 0
      ? i18n.t('workspaceHost.localCount', { ns: 'editorUi', value1: changedFileCount })
      : i18n.t('workspaceHost.localUpdated', { ns: 'editorUi' })
    : i18n.t('workspaceHost.localUnchanged', { ns: 'editorUi' });
  const parts = [
    localChangeText,
    result.manifestChanged
      ? i18n.t('workspaceHost.manifestUpdated', { ns: 'editorUi' })
      : i18n.t('workspaceHost.manifestUnchanged', { ns: 'editorUi' }),
  ];
  if (skippedFileCount > 0) {
    parts.push(i18n.t('workspaceHost.skippedCount', { ns: 'editorUi', value1: skippedFileCount }));
  }
  return i18n.t('workspaceHost.syncCompleted', {
    ns: 'editorUi',
    value1: label,
    value2: parts.join(i18n.t('workspaceHost.separator', { ns: 'editorUi' })),
  });
}

function isRecycleDocType(value: unknown): value is RecycleFileMetadata['docType'] {
  return (
    value === 'page' ||
    value === 'mobile' ||
    value === 'react-page' ||
    value === 'api' ||
    value === 'flow' ||
    value === 'requirement' ||
    value === 'tableDesign' ||
    value === 'ontology' ||
    value === 'ontoCandidate' ||
    value === 'plan'
  );
}

function normalizeRecycleFiles(value: unknown): RecycleFileMetadata[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      typeof item.name !== 'string' ||
      !isRecycleDocType(item.docType)
    ) {
      return [];
    }
    return [
      {
        id: item.id,
        name: item.name,
        docType: item.docType,
        ...(typeof item.path === 'string' ? { path: item.path } : {}),
        ...(typeof item.moduleId === 'string' ? { moduleId: item.moduleId } : {}),
        ...(typeof item.createdAt === 'number' ? { createdAt: item.createdAt } : {}),
        ...(typeof item.updatedAt === 'number' ? { updatedAt: item.updatedAt } : {}),
      },
    ];
  });
}

function normalizeTreePath(path: string | undefined): string {
  if (!path) {
    return '';
  }
  const normalizedPath = path.replace(/\\/g, '/');
  return normalizedPath.startsWith('/') ? normalizedPath : `/${normalizedPath}`;
}

function isAgentRuntimeTreePath(path: string | undefined): boolean {
  const normalizedPath = normalizeTreePath(path);
  return (
    normalizedPath === AGENT_RUNTIME_ROOT_PATH ||
    normalizedPath.startsWith(`${AGENT_RUNTIME_ROOT_PATH}/`)
  );
}

function shouldSuppressFileTreeRefreshForNode(node: { path?: string; name?: string } | undefined) {
  return Boolean(node && (isAgentRuntimeTreePath(node.path) || node.name === '.agent-runtime'));
}

function flattenFsTree(nodes: FSTreeNode[], parentId: string | null = null): FSNodeMetadata[] {
  const result: FSNodeMetadata[] = [];
  nodes.forEach((node, index) => {
    const metadata: FSNodeMetadata = {
      id: node.id,
      name: node.name,
      type: node.type,
      ...(node.docType ? { docType: node.docType } : {}),
      parentId,
      path: node.path,
      createdAt: node.updatedAt ?? 0,
      updatedAt: node.updatedAt ?? 0,
      ...(node.hasSwaggerDoc ? { hasSwaggerDoc: true } : {}),
      sortOrder: index * 1000,
    };
    result.push(metadata);
    if (node.children) {
      result.push(...flattenFsTree(node.children, node.id));
    }
  });
  return result;
}

function cloneFsTree(nodes: FSTreeNode[]): FSTreeNode[] {
  return nodes.map((node) => ({
    ...node,
    ...(node.children ? { children: cloneFsTree(node.children) } : {}),
  }));
}

function replaceNodeInFlatTree(
  nodes: FSNodeMetadata[],
  nextNode: FSNodeMetadata,
  oldPath?: string | undefined,
): FSNodeMetadata[] {
  const pathChanged = Boolean(oldPath && oldPath !== nextNode.path);
  return nodes.map((node) => {
    if (node.id === nextNode.id) {
      return {
        ...node,
        ...nextNode,
      };
    }
    if (pathChanged && node.path.startsWith(`${oldPath}/`)) {
      return {
        ...node,
        path: `${nextNode.path}${node.path.slice(oldPath!.length)}`,
      };
    }
    return node;
  });
}

function findNodeAncestors(
  nodes: FSTreeNode[],
  targetId: string,
  ancestors: string[] = [],
): string[] | undefined {
  for (const node of nodes) {
    if (node.id === targetId) {
      return ancestors;
    }
    const childAncestors = node.children
      ? findNodeAncestors(node.children, targetId, [...ancestors, node.id])
      : undefined;
    if (childAncestors) {
      return childAncestors;
    }
  }
  return undefined;
}

type SaveSource = 'manual' | 'auto' | 'agent' | 'external';

const MIN_SAVE_PENDING_MS = 300;

export interface WorkspaceHostMessages {
  promptEnterFileName: string;
  promptConfirmClose: string;
  toolbarUntitled: string;
  generationLockReasonFallback: string;
  statusNoActiveFile: string;
  statusUnsavedShort: string;
  statusSavingShort: string;
  statusAutoSaved: string;
  statusSavedShort: string;
}

/**
 * Tree-node metadata passed by the files plugin when a node is opened or when
 * a node-scoped database action fires. `remoteId` (when resolvable) is the
 * synced remote id; for db nodes it equals the backend tableDesign docId.
 */
export interface WorkspaceTreeNodeOpenInfo {
  fileId: string;
  fileName?: string | undefined;
  filePath?: string | undefined;
  docType?: string | undefined;
  remoteId?: string | undefined;
}

export interface WorkspaceHostDialogs {
  promptFileName?: (defaultName: string) => string | null | Promise<string | null>;
  confirmClose?: (message: string) => boolean | Promise<boolean>;
}

export interface WorkspaceHostNotifications {
  warning: (message: string) => void;
  error: (message: string) => void;
  success: (message: string) => void;
}

export interface WorkspaceHostVfsAdapter extends Pick<
  VirtualFileSystemAdapter,
  | 'capabilities'
  | 'initialize'
  | 'listTree'
  | 'createFile'
  | 'readFile'
  | 'reloadRemoteFile'
  | 'writeFile'
  | 'deleteFile'
  | 'deleteNodes'
  | 'createDirectory'
  | 'getNode'
  | 'getNodeByPath'
> {
  withProjectReplacement?: VirtualFileSystemAdapter['withProjectReplacement'];
  listRecycleFiles?: VirtualFileSystemAdapter['listRecycleFiles'];
  restoreRecycleFiles?: VirtualFileSystemAdapter['restoreRecycleFiles'];
  deleteRecycleFiles?: VirtualFileSystemAdapter['deleteRecycleFiles'];
  clearRecycleBin?: VirtualFileSystemAdapter['clearRecycleBin'];
  syncSharedFileTree?: VirtualFileSystemAdapter['syncSharedFileTree'];
  inspectSharedFileTree?: VirtualFileSystemAdapter['inspectSharedFileTree'];
  inspectRemoteFileRecovery?: VirtualFileSystemAdapter['inspectRemoteFileRecovery'];
  recoverRemoteFiles?: VirtualFileSystemAdapter['recoverRemoteFiles'];
  registerReconciliationProtection?: VirtualFileSystemAdapter['registerReconciliationProtection'];
  subscribeWorkspace?: VirtualFileSystemAdapter['subscribeWorkspace'];
  getSyncDetails?: VirtualFileSystemAdapter['getSyncDetails'];
  /**
   * Optional remote-pull trigger (present on the locode synced vfs). Used to
   * make server-side created documents (e.g. database connections) appear in
   * the tree without waiting for the next scheduled sync.
   */
  requestRemotePull?: VirtualFileSystemAdapter['requestRemotePull'];
  /**
   * Optional per-file sync-state lookup. When exposed by the host vfs it
   * resolves the synced `remoteId` (for db nodes: the backend tableDesign
   * docId) for a local fileId.
   */
  getFileSyncState?:
    | ((
        projectId: string,
        fileId: string,
      ) => Promise<{ remoteId?: string | undefined } | undefined>)
    | undefined;
  retrySyncOperation?: VirtualFileSystemAdapter['retrySyncOperation'];
  discardSyncOperation?: VirtualFileSystemAdapter['discardSyncOperation'];
  resolveConflict?: VirtualFileSystemAdapter['resolveConflict'];
  inspectSyncRecovery?: VirtualFileSystemAdapter['inspectSyncRecovery'];
  resolveFileConflict?: VirtualFileSystemAdapter['resolveFileConflict'];
  retryWorkspaceSync?: VirtualFileSystemAdapter['retryWorkspaceSync'];
  listSyncRecoveryBackups?: VirtualFileSystemAdapter['listSyncRecoveryBackups'];
  restoreSyncRecoveryBackup?: VirtualFileSystemAdapter['restoreSyncRecoveryBackup'];
  hasFiles?: ((projectId: string) => Promise<boolean>) | undefined;
  copyProject?: ((sourceProjectId: string, targetProjectId: string) => Promise<void>) | undefined;
  executeFile?:
    | ((
        projectId: string,
        fileId: string,
        request: Record<string, unknown>,
        options?: {
          mode?: 'debug' | 'run';
          method?: string;
          query?: Record<string, unknown>;
          params?: Record<string, unknown>;
          headers?: Record<string, unknown>;
          cookies?: Record<string, unknown>;
          bodyMode?: 'json' | 'formData';
          formData?: Record<string, unknown>;
          runTargetNodeId?: string;
        },
      ) => Promise<{
        status: number;
        data: unknown;
        logs: unknown[];
        duration: number;
        error?: unknown;
      }>)
    | undefined;
  startDebugSession?:
    | ((
        projectId: string,
        fileId: string,
        request: Record<string, unknown>,
        options?: PluginDebugSessionStartOptions,
      ) => Promise<PluginDebugSessionState>)
    | undefined;
  sendDebugCommand?:
    | ((
        projectId: string,
        sessionId: string,
        command: PluginDebugCommandRequest,
      ) => Promise<PluginDebugSessionState>)
    | undefined;
  stopDebugSession?:
    | ((projectId: string, sessionId: string) => Promise<PluginDebugSessionState>)
    | undefined;
}

export interface WorkspaceHostState {
  vfs: WorkspaceHostVfsAdapter;
  tabManager: TabManager;
  vfsInitialized: boolean;
  vfsInitializationFailed: boolean;
  fsTree: FSTreeNode[];
  recycleBinFiles: RecycleFileMetadata[];
  recycleBinLoading: boolean;
  recycleBinError?: string | undefined;
  recycleBinSupported: boolean;
  fileExplorerExpandedIds: string[];
  fileExplorerFocusedId?: string | undefined;
  setFileExplorerExpandedIds: Dispatch<SetStateAction<string[]>>;
  setFileExplorerFocusedId: Dispatch<SetStateAction<string | undefined>>;
  handleExpandedIdsChange: (nextExpandedIds: string[]) => void;
  handleFocusedIdChange: (nextFocusedId: string | undefined) => void;
  tabSnapshot: TabManagerSnapshot;
  dirtyFileIds: Set<string>;
  savingFileIds: Set<string>;
  rendererContentVersion: number;
  activeFileName?: string | undefined;
  filesPrimaryPanelOptions: unknown;
  isDirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  fileExplorerStatusText: string;
  shellGenerationLock: boolean;
  shellGenerationReason: string;
  notifyGenerationLock: () => boolean;
  withProjectReplacement: (
    generation: string,
    action: () => Promise<unknown>,
    options?: { signal?: AbortSignal | undefined },
  ) => Promise<unknown>;
  reloadWorkspace: (reload: () => void, beforeReload?: () => void | Promise<void>) => Promise<void>;
  reloadRecoveredWorkspace: (
    backup: WorkspaceSyncRecoveryBackup,
    reload: () => void,
  ) => Promise<void>;
  filesystemService?: PluginFileSystemService | undefined;
  handleSaveGuarded: () => Promise<void>;
  handleUndoGuarded: () => void;
  handleRedoGuarded: () => void;
  ensureCurrentShellTab: () => Promise<string | undefined>;
  refreshFsTree: () => void;
  handleActivateTab: (fileId: string) => void;
  handleCloseTab: (fileId: string) => void;
  handleCloseOtherTabs: (fileId: string) => void;
  handleCloseRightTabs: (fileId: string) => Promise<void>;
  handleCloseAllTabs: () => void;
  handleCloseSavedTabs: () => void;
  handleMoveTab: (fromIndex: number, toIndex: number) => void;
  handlePinTab: (fileId: string) => void;
  handleRevealNodeInExplorer: (nodeId: string) => void;
  handleOpenFileFromTree: (
    fileId: string,
    node?: WorkspaceTreeNodeOpenInfo,
    options?: { activate?: boolean },
  ) => Promise<unknown>;
  handleCreateFile: (
    parentId: string | null,
    name: string,
    docType: string,
    content?: Record<string, unknown>,
  ) => void;
  handleCreateDirectory: (parentId: string | null, name: string) => void;
  handleDeleteNode: (nodeId: string) => Promise<void>;
  handleDeleteNodes: (nodeIds: string[]) => Promise<void>;
  handleRefreshRecycleBin: () => void;
  handleRestoreRecycleFiles: (targets: RecycleFileTarget[]) => void;
  handleDeleteRecycleFiles: (targets: RecycleFileTarget[]) => void;
  handleClearRecycleBin: () => void;
  handleRenameNode: (nodeId: string, newName: string) => void;
  handleMoveNode: (
    nodeId: string,
    newParentId: string | null,
    afterNodeId: string | null,
  ) => Promise<void>;
  handleCopyNode: (nodeId: string, targetParentId: string | null) => Promise<void>;
  sharedFileTreeSyncSupported: boolean;
  fileRecoveryWorkspaceId: string;
  fileRecoveryApplicationName?: string | undefined;
  handleInspectRemoteFiles: (parentId: string | null) => Promise<RemoteFileRecoveryPreview>;
  handleRecoverRemoteFiles: (
    request: RemoteFileRecoveryRequest,
  ) => Promise<RemoteFileRecoveryResult>;
  handleReadLocalConflictFile: (conflictId: string) => Promise<FileContent>;
  sharedFileTreeInspection?: SharedFileTreeInspectionResult | undefined;
  sharedFileTreeInspectionLoading: boolean;
  sharedFileTreeInspectionError?: string | undefined;
  handleInspectSharedFileTree: () => Promise<SharedFileTreeInspectionResult | undefined>;
  handleSyncSharedFileTree: (mode: SharedFileTreeSyncMode) => Promise<void>;
  workspaceSyncDetails?: WorkspaceSyncDetails | undefined;
  workspaceSyncLoading: boolean;
  workspaceSyncError?: string | undefined;
  handleRefreshWorkspaceSync: () => Promise<WorkspaceSyncDetails | undefined>;
  handleRetrySyncOperation: (operationId: string) => Promise<void>;
  handleRetryWorkspaceSync: () => Promise<void>;
  syncRecoveryOpen: boolean;
  syncRecoveryFileId: string | undefined;
  syncRecoveryMode: 'recovery' | 'save-conflict';
  handleOpenSyncRecovery: (fileId?: string) => void;
  handleCloseSyncRecovery: () => void;
  handleResolveFileConflict: (
    fileId: string,
    resolution: 'keep-local' | 'accept-remote' | 'accept-deletion',
    localContent?: FileContent | ((content: FileContent) => FileContent),
    expectedRemoteRevisions?: WorkspaceSyncRecoveryOptions['expectedRemoteRevisions'],
    preview?: WorkspaceSyncRecoveryPreview,
  ) => Promise<boolean>;
  handleResolveFileConflicts: (
    fileIds: string[],
    resolution: 'keep-local' | 'accept-remote' | 'accept-deletion',
    previews?: WorkspaceSyncRecoveryPreview[],
  ) => Promise<WorkspaceRecoveryBatchResult>;
  handleDiscardSyncOperation: (operationId: string) => Promise<void>;
  handleResolveWorkspaceConflict: (
    conflictId: string,
    resolution: 'keep-local' | 'accept-remote',
    options?: WorkspaceConflictResolutionOptions,
  ) => Promise<void>;
}

export interface UseWorkspaceHostOptions {
  appMode: 'shell' | 'scenarios';
  activeProjectId: string;
  activeProjectName?: string | undefined;
  activeScenarioSnapshot: EditorStateSnapshot;
  fileEditor: {
    sessions?: RecoveryEditor['sessions'];
    commands: {
      execute: (commandId: string, payload?: unknown) => Promise<unknown>;
      /** Optional registry lookup used to detect host-provided commands. */
      has?: ((commandId: string) => boolean) | undefined;
    };
    eventBus?:
      | {
          on?:
            | (<K extends keyof EditorEventMap>(
                event: K,
                handler: (payload: EditorEventMap[K]) => void,
              ) => (() => void) | undefined)
            | undefined;
        }
      | undefined;
  };
  shellSnapshot: {
    schema: PageSchema;
    currentFileId?: string | undefined;
    isDirty: boolean;
    canUndo: boolean;
    canRedo: boolean;
  };
  tabManager: TabManager;
  vfs: WorkspaceHostVfsAdapter;
  createEmptySchema: () => PageSchema;
  messages: WorkspaceHostMessages;
  dialogs?: WorkspaceHostDialogs;
  notifications: WorkspaceHostNotifications;
  /**
   * App-level command channel (App dispatch: host/plugin command maps →
   * editor-core fallback). locode.* host commands live in the app-level
   * dispatcher, NOT in fileEditor.commands, so database routing must prefer
   * this channel when provided. Absent → fall back to fileEditor.commands.
   */
  hostCommands?:
    | {
        execute: (commandId: string, payload?: unknown) => Promise<unknown>;
        has?: ((commandId: string) => boolean) | undefined;
      }
    | undefined;
  activeDocument?:
    | {
        fileId: string;
        docType: DocType;
        state: {
          isDirty: boolean;
          canUndo: boolean;
          canRedo: boolean;
        };
        actions: {
          save: () => void | Promise<void>;
          undo: () => void | Promise<void>;
          redo: () => void | Promise<void>;
        };
      }
    | undefined;
}

export function useWorkspaceHost({
  appMode,
  activeProjectId,
  activeProjectName,
  activeScenarioSnapshot,
  fileEditor,
  shellSnapshot,
  tabManager,
  vfs,
  createEmptySchema,
  messages,
  dialogs,
  notifications,
  hostCommands,
  activeDocument,
}: UseWorkspaceHostOptions): WorkspaceHostState {
  useCurrentLocale();
  const [syncRecoveryOpen, setSyncRecoveryOpen] = useState(false);
  const [syncRecoveryFileId, setSyncRecoveryFileId] = useState<string>();
  const [syncRecoveryMode, setSyncRecoveryMode] = useState<'recovery' | 'save-conflict'>(
    'recovery',
  );
  const pendingSaveConflicts = useRef<string[]>([]);
  const seenSyncConflicts = useRef(new Set<string>());
  const openSyncRecoveryRef = useRef<
    { fileId?: string; mode: 'recovery' | 'save-conflict' } | undefined
  >(undefined);
  const handleOpenSyncRecovery = useCallback((fileId?: string) => {
    openSyncRecoveryRef.current = { ...(fileId ? { fileId } : {}), mode: 'recovery' };
    setSyncRecoveryMode('recovery');
    setSyncRecoveryFileId(fileId);
    setSyncRecoveryOpen(true);
  }, []);
  const openSaveConflict = useCallback((fileId: string) => {
    if (
      openSyncRecoveryRef.current?.fileId === fileId ||
      pendingSaveConflicts.current.includes(fileId)
    )
      return;
    if (openSyncRecoveryRef.current) {
      pendingSaveConflicts.current.push(fileId);
      return;
    }
    openSyncRecoveryRef.current = { fileId, mode: 'save-conflict' };
    setSyncRecoveryMode('save-conflict');
    setSyncRecoveryFileId(fileId);
    setSyncRecoveryOpen(true);
  }, []);
  const handleCloseSyncRecovery = useCallback(() => {
    openSyncRecoveryRef.current = undefined;
    setSyncRecoveryOpen(false);
    const next = pendingSaveConflicts.current.shift();
    if (next) openSaveConflict(next);
  }, [openSaveConflict]);
  useEffect(() => {
    pendingSaveConflicts.current = [];
    seenSyncConflicts.current.clear();
    openSyncRecoveryRef.current = undefined;
    setSyncRecoveryOpen(false);
    setSyncRecoveryFileId(undefined);
  }, [activeProjectId, vfs]);
  const tabSnapshot = useTabManager(tabManager);
  const recoveryScopeRef = useRef({
    projectId: activeProjectId,
    vfs,
    recoveringFileIds: new Set<string>(),
  });
  const nativeReloadScopeRef = useRef({
    projectId: activeProjectId,
    vfs,
    mounted: false,
    readiness: undefined as Promise<void> | undefined,
    reads: new Map<
      string,
      { promise: Promise<Record<string, unknown> | string>; assertSafe: () => void }
    >(),
  });
  if (
    recoveryScopeRef.current.projectId !== activeProjectId ||
    recoveryScopeRef.current.vfs !== vfs
  ) {
    recoveryScopeRef.current = {
      projectId: activeProjectId,
      vfs,
      recoveringFileIds: new Set<string>(),
    };
    nativeReloadScopeRef.current = {
      projectId: activeProjectId,
      vfs,
      mounted: false,
      readiness: undefined,
      reads: new Map(),
    };
  }
  useEffect(() => {
    const scope = recoveryScopeRef.current;
    const reloadScope = nativeReloadScopeRef.current;
    // StrictMode replays effects without changing the mounted workspace. Read
    // callers may share its pending result; real unmounts and scope changes fail.
    reloadScope.mounted = true;
    return () => {
      reloadScope.mounted = false;
      if (recoveryScopeRef.current === scope) recoveryScopeRef.current = { ...scope };
    };
  }, [activeProjectId, vfs]);
  // Host (app-level) command channel: locode.* host commands are registered in
  // the app dispatcher (App.tsx executeAppCommand), not in the editor-core
  // registry behind fileEditor.commands. Prefer it whenever provided.
  const hostCommandsRef = useRef(hostCommands);
  hostCommandsRef.current = hostCommands;
  const hasHostCommand = useCallback(
    (commandId: string): boolean =>
      hostCommandsRef.current?.has?.(commandId) ?? fileEditor.commands.has?.(commandId) ?? false,
    [fileEditor.commands],
  );
  const executeHostCommand = useCallback(
    (commandId: string, payload?: unknown): Promise<unknown> =>
      hostCommandsRef.current
        ? hostCommandsRef.current.execute(commandId, payload)
        : fileEditor.commands.execute(commandId, payload),
    [fileEditor.commands],
  );
  const [vfsInitialized, setVfsInitialized] = useState(false);
  const [vfsInitializationFailed, setVfsInitializationFailed] = useState(false);
  const [fsTree, setFsTree] = useState<FSTreeNode[]>([]);
  const fsTreeRef = useRef<FSTreeNode[]>([]);
  const workspaceFailureMessage = useCallback(
    (cause: unknown, stepKey: string, ids: readonly string[] = [], nextKey = 'syncFailureNext') => {
      const metadata = isRecord(cause) ? cause : undefined;
      const affected = [
        ...new Set([
          ...ids,
          ...(typeof metadata?.fileId === 'string' ? [metadata.fileId] : []),
          ...(Array.isArray(metadata?.fileIds)
            ? metadata.fileIds.filter((id): id is string => typeof id === 'string')
            : []),
        ]),
      ];
      const nodes = flattenFsTree(fsTreeRef.current);
      const files = affected.length
        ? affected
            .map((id) => {
              const node = nodes.find((item) => item.id === id);
              const tab = tabManager.getTab(id);
              return (
                node?.path ??
                (tab?.kind === 'file' ? tab.filePath : undefined) ??
                node?.name ??
                tab?.fileName ??
                id
              );
            })
            .join(i18n.t('workspaceHost.separator', { ns: 'editorUi' }))
        : i18n.t('workspaceHost.currentWorkspace', { ns: 'editorUi' });
      return i18n.t('workspaceHost.operationFailure', {
        ns: 'editorUi',
        files,
        step: i18n.t(`workspaceHost.${stepKey}`, { ns: 'editorUi' }),
        reason: getErrorMessage(cause),
        next: i18n.t(`workspaceHost.${nextKey}`, { ns: 'editorUi' }),
      });
    },
    [tabManager],
  );
  const [sharedFileTreeInspection, setSharedFileTreeInspection] = useState<
    SharedFileTreeInspectionResult | undefined
  >();
  const [sharedFileTreeInspectionLoading, setSharedFileTreeInspectionLoading] = useState(false);
  const [sharedFileTreeInspectionError, setSharedFileTreeInspectionError] = useState<
    { message: () => string } | undefined
  >();
  const [workspaceSyncDetails, setWorkspaceSyncDetails] = useState<
    WorkspaceSyncDetails | undefined
  >();
  const [workspaceSyncLoading, setWorkspaceSyncLoading] = useState(false);
  const [workspaceSyncError, setWorkspaceSyncError] = useState<
    { message: () => string } | undefined
  >();
  const workspaceSyncGenerationRef = useRef(0);
  const workspaceSyncDetailsScope = useRef<{ projectId: string; vfs: typeof vfs } | undefined>(
    undefined,
  );
  const workspaceSyncInFlightRef = useRef<Promise<WorkspaceSyncDetails | undefined> | undefined>(
    undefined,
  );
  const workspaceSyncRefreshQueuedRef = useRef(false);
  const refreshWorkspaceSyncRef = useRef<
    (() => Promise<WorkspaceSyncDetails | undefined>) | undefined
  >(undefined);
  const [recycleBinFiles, setRecycleBinFiles] = useState<RecycleFileMetadata[]>([]);
  const [recycleBinLoading, setRecycleBinLoading] = useState(false);
  const [recycleBinError, setRecycleBinError] = useState<{ message: () => string } | undefined>();
  const [fileExplorerExpandedIds, setFileExplorerExpandedIds] = useState<string[]>([]);
  const [fileExplorerFocusedId, setFileExplorerFocusedId] = useState<string | undefined>();
  const [shellSaveSources, setShellSaveSources] = useState<Record<string, SaveSource>>({});
  const notificationsRef = useRef(notifications);
  notificationsRef.current = notifications;
  const vfsInitializationGenerationRef = useRef(0);
  const [savingFileIds, setSavingFileIds] = useState<Set<string>>(() => new Set());
  const [rendererContentVersion, setRendererContentVersion] = useState(0);
  const [projectReplacementBusy, setProjectReplacementBusy] = useState(false);
  const projectReplacementBusyRef = useRef(false);
  const [workspaceReloadBusy, setWorkspaceReloadBusy] = useState(false);
  const workspaceReloadStateRef = useRef({
    currentFileId: shellSnapshot.currentFileId,
    documentFileId: activeDocument?.fileId,
    shellDirty: shellSnapshot.isDirty,
    documentDirty: activeDocument?.state.isDirty === true,
  });
  workspaceReloadStateRef.current = {
    currentFileId: shellSnapshot.currentFileId,
    documentFileId: activeDocument?.fileId,
    shellDirty: shellSnapshot.isDirty,
    documentDirty: activeDocument?.state.isDirty === true,
  };
  const savingFileIdsRef = useRef(savingFileIds);
  savingFileIdsRef.current = savingFileIds;
  const protectionRefreshRef = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    if (!vfs.registerReconciliationProtection) return;
    const registration = vfs.registerReconciliationProtection(activeProjectId, () => {
      const result: Record<string, string> = {};
      for (const tab of tabManager.getTabs()) {
        const reason = tab.isGenerating
          ? i18n.t('workspaceHost.skipGenerating', { ns: 'editorUi' })
          : tab.isDirty || fileEditor.sessions?.getSession(tab.fileId)?.dirty
            ? EDITOR_UNSAVED_TAB_REASON
            : tab.kind === 'file' && tab.loadState === 'loading'
              ? i18n.t('workspaceHost.skipLoading', { ns: 'editorUi' })
              : undefined;
        if (reason) {
          result[tab.fileId] = reason;
          if (tab.kind === 'file' && tab.openedFromFileId) result[tab.openedFromFileId] = reason;
        }
      }
      for (const id of fileEditor.sessions?.getDirtyFileIds?.() ?? [])
        result[id] = EDITOR_UNSAVED_SESSION_REASON;
      for (const id of savingFileIdsRef.current)
        result[id] = i18n.t('workspaceHost.skipSaving', { ns: 'editorUi' });
      return result;
    });
    protectionRefreshRef.current = registration.refresh;
    tabManager.setMutationGuard(registration.assertWritable);
    fileEditor.sessions?.setMutationGuard?.(registration.assertWritable);
    const unsubscribeTabs = tabManager.subscribe(registration.refresh);
    const unsubscribeSessions = fileEditor.sessions?.subscribe?.(registration.refresh);
    return () => {
      protectionRefreshRef.current = undefined;
      unsubscribeTabs();
      unsubscribeSessions?.();
      tabManager.setMutationGuard(undefined);
      fileEditor.sessions?.setMutationGuard?.(undefined);
      registration.dispose();
    };
  }, [activeProjectId, vfs, tabManager, fileEditor.sessions]);
  useEffect(() => {
    protectionRefreshRef.current?.();
  }, [savingFileIds]);

  const setFsTreeSnapshot = useCallback(
    (nextOrUpdater: FSTreeNode[] | ((current: FSTreeNode[]) => FSTreeNode[])) => {
      const next =
        typeof nextOrUpdater === 'function' ? nextOrUpdater(fsTreeRef.current) : nextOrUpdater;
      fsTreeRef.current = next;
      setFsTree(next);
    },
    [],
  );

  useEffect(() => {
    setVfsInitialized(false);
    setVfsInitializationFailed(false);
    setFsTreeSnapshot([]);
    setRecycleBinFiles([]);
    setRecycleBinLoading(false);
    setRecycleBinError(undefined);
  }, [activeProjectId, setFsTreeSnapshot, vfs]);

  useEffect(() => {
    const generation = ++vfsInitializationGenerationRef.current;
    if (typeof indexedDB === 'undefined') {
      if (vfsInitializationGenerationRef.current === generation) {
        setVfsInitializationFailed(true);
      }
      return;
    }

    void vfs
      .initialize(activeProjectId)
      .then(() => {
        if (vfsInitializationGenerationRef.current !== generation) {
          return;
        }
        if (vfsInitializationGenerationRef.current === generation) {
          setVfsInitialized(true);
        }
      })
      .catch((error) => {
        if (vfsInitializationGenerationRef.current === generation) {
          setVfsInitializationFailed(true);
          notificationsRef.current.error(workspaceFailureMessage(error, 'syncInitStep'));
        }
      });
    return () => {
      if (vfsInitializationGenerationRef.current === generation) {
        vfsInitializationGenerationRef.current += 1;
      }
    };
  }, [activeProjectId, vfs, workspaceFailureMessage]);

  const recycleBinSupported = Boolean(vfs.listRecycleFiles);
  const fsTreeRefreshInFlightRef = useRef(false);
  const fsTreeRefreshQueuedRef = useRef(false);
  const fsTreeRefreshGenerationRef = useRef(0);
  const fsTreeRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshFsTree = useCallback(() => {
    if (!vfsInitialized) {
      return;
    }

    const clearScheduledRefresh = () => {
      if (fsTreeRefreshTimerRef.current !== null) {
        clearTimeout(fsTreeRefreshTimerRef.current);
        fsTreeRefreshTimerRef.current = null;
      }
    };

    if (fsTreeRefreshInFlightRef.current) {
      fsTreeRefreshQueuedRef.current = true;
      return;
    }

    const runRefresh = (generation: number) => {
      fsTreeRefreshInFlightRef.current = true;
      void vfs
        .listTree(activeProjectId)
        .then((nodes) => {
          if (fsTreeRefreshGenerationRef.current === generation) {
            setFsTreeSnapshot(
              buildFSTree(nodes.filter((node) => !shouldSuppressFileTreeRefreshForNode(node))),
            );
          }
        })
        .catch((error) => {
          if (fsTreeRefreshGenerationRef.current === generation) {
            notificationsRef.current.error(
              i18n.t('workspaceHost.treeRefreshFailed', {
                ns: 'editorUi',
                value1: getErrorMessage(error),
              }),
            );
          }
        })
        .finally(() => {
          if (fsTreeRefreshGenerationRef.current !== generation) {
            return;
          }
          if (fsTreeRefreshQueuedRef.current) {
            fsTreeRefreshQueuedRef.current = false;
            runRefresh(generation);
            return;
          }
          fsTreeRefreshInFlightRef.current = false;
        });
    };

    clearScheduledRefresh();
    const generation = fsTreeRefreshGenerationRef.current;
    fsTreeRefreshTimerRef.current = setTimeout(() => {
      fsTreeRefreshTimerRef.current = null;
      if (fsTreeRefreshGenerationRef.current !== generation) {
        return;
      }
      if (fsTreeRefreshInFlightRef.current) {
        fsTreeRefreshQueuedRef.current = true;
        return;
      }
      runRefresh(generation);
    }, FS_TREE_REFRESH_DEBOUNCE_MS);
  }, [activeProjectId, setFsTreeSnapshot, vfs, vfsInitialized]);

  useEffect(() => {
    fsTreeRefreshGenerationRef.current += 1;
    fsTreeRefreshInFlightRef.current = false;
    fsTreeRefreshQueuedRef.current = false;
    if (fsTreeRefreshTimerRef.current !== null) {
      clearTimeout(fsTreeRefreshTimerRef.current);
      fsTreeRefreshTimerRef.current = null;
    }
    return () => {
      if (fsTreeRefreshTimerRef.current !== null) {
        clearTimeout(fsTreeRefreshTimerRef.current);
        fsTreeRefreshTimerRef.current = null;
      }
    };
  }, [activeProjectId, vfs]);

  const recycleRefreshInFlightRef = useRef(false);
  const recycleRefreshQueuedRef = useRef(false);
  const recycleRefreshGenerationRef = useRef(0);
  const recycleRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshRecycleBin = useCallback(() => {
    if (!vfsInitialized || !recycleBinSupported) {
      return;
    }
    if (recycleRefreshTimerRef.current !== null) {
      clearTimeout(recycleRefreshTimerRef.current);
      recycleRefreshTimerRef.current = null;
    }
    if (recycleRefreshInFlightRef.current) {
      recycleRefreshQueuedRef.current = true;
      return;
    }

    const runRefresh = (generation: number): void => {
      recycleRefreshInFlightRef.current = true;
      setRecycleBinLoading(true);
      setRecycleBinError(undefined);
      void fileEditor.commands
        .execute('fs.listRecycleFiles')
        .then((files) => {
          if (recycleRefreshGenerationRef.current === generation) {
            setRecycleBinFiles(normalizeRecycleFiles(files));
          }
        })
        .catch((error) => {
          if (recycleRefreshGenerationRef.current === generation) {
            const message = getErrorMessage(error);
            setRecycleBinFiles([]);
            setRecycleBinError({ message: () => getErrorMessage(error) });
            notificationsRef.current.error(
              i18n.t('workspaceHost.recycleRefreshFailed', { ns: 'editorUi', value1: message }),
            );
          }
        })
        .finally(() => {
          if (recycleRefreshGenerationRef.current !== generation) {
            return;
          }
          if (recycleRefreshQueuedRef.current) {
            recycleRefreshQueuedRef.current = false;
            runRefresh(generation);
            return;
          }
          recycleRefreshInFlightRef.current = false;
          setRecycleBinLoading(false);
        });
    };

    const generation = recycleRefreshGenerationRef.current;
    recycleRefreshTimerRef.current = setTimeout(() => {
      recycleRefreshTimerRef.current = null;
      if (recycleRefreshGenerationRef.current !== generation) {
        return;
      }
      if (recycleRefreshInFlightRef.current) {
        recycleRefreshQueuedRef.current = true;
        return;
      }
      runRefresh(generation);
    }, FS_TREE_REFRESH_DEBOUNCE_MS);
  }, [fileEditor.commands, recycleBinSupported, vfsInitialized]);

  useEffect(() => {
    recycleRefreshGenerationRef.current += 1;
    recycleRefreshInFlightRef.current = false;
    recycleRefreshQueuedRef.current = false;
    if (recycleRefreshTimerRef.current !== null) {
      clearTimeout(recycleRefreshTimerRef.current);
      recycleRefreshTimerRef.current = null;
    }
    return () => {
      if (recycleRefreshTimerRef.current !== null) {
        clearTimeout(recycleRefreshTimerRef.current);
        recycleRefreshTimerRef.current = null;
      }
    };
  }, [activeProjectId, vfs]);

  const handleRefreshWorkspaceSync = useCallback(async (): Promise<
    WorkspaceSyncDetails | undefined
  > => {
    if (!vfsInitialized || !vfs.getSyncDetails) {
      setWorkspaceSyncDetails(undefined);
      return undefined;
    }
    const existing = workspaceSyncInFlightRef.current;
    if (existing) {
      workspaceSyncRefreshQueuedRef.current = true;
      return await existing;
    }
    const generation = workspaceSyncGenerationRef.current;
    setWorkspaceSyncLoading(true);
    setWorkspaceSyncError(undefined);
    let pending!: Promise<WorkspaceSyncDetails | undefined>;
    pending = vfs
      .getSyncDetails(activeProjectId)
      .then((details) => {
        if (workspaceSyncGenerationRef.current === generation) {
          workspaceSyncDetailsScope.current = { projectId: activeProjectId, vfs };
          setWorkspaceSyncDetails(details);
        }
        return details;
      })
      .catch((error) => {
        if (workspaceSyncGenerationRef.current === generation) {
          setWorkspaceSyncError({ message: () => workspaceFailureMessage(error, 'readSyncStep') });
        }
        throw error;
      })
      .finally(() => {
        if (workspaceSyncInFlightRef.current === pending) {
          workspaceSyncInFlightRef.current = undefined;
        }
        if (workspaceSyncGenerationRef.current === generation) {
          setWorkspaceSyncLoading(false);
          if (workspaceSyncRefreshQueuedRef.current) {
            workspaceSyncRefreshQueuedRef.current = false;
            queueMicrotask(() => void refreshWorkspaceSyncRef.current?.().catch(() => undefined));
          }
        }
      });
    workspaceSyncInFlightRef.current = pending;
    return await pending;
  }, [activeProjectId, vfs, vfsInitialized, workspaceFailureMessage]);
  refreshWorkspaceSyncRef.current = handleRefreshWorkspaceSync;

  const refreshChangedOpenTabs = useCallback(
    async (changedFileIds: string[], unavailableIds: string[] = []) => {
      const scope = recoveryScopeRef.current;
      const unavailable = new Set(unavailableIds);
      const changed = new Set(changedFileIds);
      if (changed.size === 0) return;
      const openFileIds = tabManager
        .getTabs()
        .filter((tab) => tab.kind === 'file' && changed.has(tab.fileId))
        .map((tab) => tab.fileId);
      await Promise.all(
        openFileIds.map(async (fileId) => {
          const currentTab = tabManager.getTab(fileId);
          if (!currentTab || scope.recoveringFileIds.has(fileId)) return;
          const session = fileEditor.sessions?.getSession(fileId);
          if (currentTab.isDirty || session?.dirty) {
            // The core compares the current VFS body without replacing unsaved
            // content; competing changes expose the shared recovery entry.
            await fileEditor.commands.execute('tab.reloadFromVfs', { fileId, source: 'external' });
            return;
          }
          const expectedSessionContent = structuredClone(session?.workingContent);
          const node = unavailable.has(fileId)
            ? undefined
            : await vfs.getNode(activeProjectId, fileId);
          if (recoveryScopeRef.current !== scope || scope.recoveringFileIds.has(fileId)) return;
          const latestTab = tabManager.getTab(fileId);
          if (!latestTab || latestTab.isDirty || fileEditor.sessions?.getSession(fileId)?.dirty)
            return;
          if (fileEditor.sessions?.getSession(fileId) !== session) return;
          if (!node) {
            tabManager.updateTab(fileId, {
              loadState: 'error',
              loadError: i18n.t('workspaceHost.missingResource', { ns: 'editorUi' }),
              readOnlyReason: i18n.t('workspaceHost.missingResourceSaveCopy', { ns: 'editorUi' }),
            });
            return;
          }
          await fileEditor.commands.execute('tab.reloadFromVfs', {
            fileId,
            ...(node ? { source: 'external' } : {}),
            ...(expectedSessionContent !== undefined ? { expectedSessionContent } : {}),
          });
        }),
      );
    },
    [activeProjectId, fileEditor.commands, fileEditor.sessions, tabManager, vfs],
  );

  useEffect(() => {
    if (vfsInitialized && appMode === 'shell') {
      refreshFsTree();
      refreshRecycleBin();
      void handleRefreshWorkspaceSync().catch(() => undefined);
    }
  }, [appMode, handleRefreshWorkspaceSync, refreshFsTree, refreshRecycleBin, vfsInitialized]);

  useEffect(() => {
    if (!vfsInitialized || appMode !== 'shell' || !vfs.subscribeWorkspace) {
      return;
    }
    return vfs.subscribeWorkspace(activeProjectId, (notification) => {
      refreshFsTree();
      if (notification?.recycleChanged) refreshRecycleBin();
      if (notification?.changedFileIds?.length) {
        void refreshChangedOpenTabs(notification.changedFileIds).catch(() => undefined);
      }
      void handleRefreshWorkspaceSync().catch(() => undefined);
    });
  }, [
    activeProjectId,
    appMode,
    handleRefreshWorkspaceSync,
    refreshFsTree,
    refreshRecycleBin,
    refreshChangedOpenTabs,
    vfs,
    vfsInitialized,
  ]);

  useEffect(() => {
    if (appMode !== 'shell') {
      return;
    }
    const unsubscribe = fileEditor.eventBus?.on?.('fs:treeChanged', () => {
      refreshFsTree();
    });
    return unsubscribe;
  }, [appMode, fileEditor.eventBus, refreshFsTree]);

  useEffect(() => {
    if (appMode !== 'shell') return;
    return fileEditor.eventBus?.on?.('fs:recycleChanged', () => refreshRecycleBin());
  }, [appMode, fileEditor.eventBus, refreshRecycleBin]);

  useEffect(() => {
    if (appMode !== 'shell') {
      return;
    }
    const unsubscribeRenamed = fileEditor.eventBus?.on?.(
      'fs:nodeRenamed',
      ({ node, oldPath }: { node: FSNodeMetadata; oldPath?: string | undefined }) => {
        if (shouldSuppressFileTreeRefreshForNode(node)) {
          return;
        }
        setFsTreeSnapshot((current) =>
          buildFSTree(replaceNodeInFlatTree(flattenFsTree(current), node, oldPath)),
        );
      },
    );
    const unsubscribeMoved = fileEditor.eventBus?.on?.(
      'fs:nodeMoved',
      ({ node, oldPath }: { node: FSNodeMetadata; oldPath?: string | undefined }) => {
        if (shouldSuppressFileTreeRefreshForNode(node)) {
          return;
        }
        setFsTreeSnapshot((current) =>
          buildFSTree(replaceNodeInFlatTree(flattenFsTree(current), node, oldPath)),
        );
      },
    );
    const unsubscribeCopied = fileEditor.eventBus?.on?.(
      'fs:nodeCopied',
      ({ nodes }: { nodes: FSNodeMetadata[] }) => {
        const visibleCopiedNodes = nodes.filter(
          (node) => !shouldSuppressFileTreeRefreshForNode(node),
        );
        if (visibleCopiedNodes.length === 0) {
          return;
        }
        setFsTreeSnapshot((current) =>
          buildFSTree([...flattenFsTree(current), ...visibleCopiedNodes]),
        );
      },
    );
    return () => {
      unsubscribeRenamed?.();
      unsubscribeMoved?.();
      unsubscribeCopied?.();
    };
  }, [appMode, fileEditor.eventBus, setFsTreeSnapshot]);

  useEffect(() => {
    const scope = recoveryScopeRef.current;
    const onConflict = ({ fileId }: { fileId: string }) => {
      if (recoveryScopeRef.current !== scope || scope.recoveringFileIds.has(fileId)) return;
      openSaveConflict(fileId);
    };
    const external = fileEditor.eventBus?.on?.('file:externalConflict', onConflict);
    const save = fileEditor.eventBus?.on?.('file:saveConflict', onConflict);
    return () => {
      external?.();
      save?.();
    };
  }, [activeProjectId, vfs, fileEditor.eventBus, openSaveConflict]);

  useEffect(() => {
    if (
      !workspaceSyncDetails ||
      workspaceSyncDetailsScope.current?.projectId !== activeProjectId ||
      workspaceSyncDetailsScope.current.vfs !== vfs
    )
      return;
    const current = new Set<string>();
    for (const conflict of workspaceSyncDetails.conflicts) {
      // Path/identity issues need the full recovery tools. Only a competing
      // version of this file belongs in the two-choice content dialog.
      if (
        conflict.observation?.kind === 'path' ||
        (conflict.remoteFileId && conflict.remoteFileId !== conflict.fileId)
      )
        continue;
      const pending = workspaceSyncDetails.operations.some((operation) =>
        operation.aggregateIds.includes(conflict.fileId),
      );
      const blocked = workspaceSyncDetails.summary.blocked;
      const versionConflict =
        conflict.observation?.kind === 'version' ||
        (blocked?.code === 'WORKSPACE_VERSION_CONFLICT' &&
          blocked.operationId === conflict.operationId);
      if (!pending || !versionConflict) continue;
      const key = `${conflict.id}:${conflict.remoteContentRevision ?? ''}`;
      current.add(key);
      if (
        !seenSyncConflicts.current.has(key) &&
        !recoveryScopeRef.current.recoveringFileIds.has(conflict.fileId)
      )
        openSaveConflict(conflict.fileId);
    }
    seenSyncConflicts.current = current;
  }, [workspaceSyncDetails, activeProjectId, vfs, openSaveConflict]);

  useEffect(() => {
    const unsubscribe = fileEditor.eventBus?.on?.(
      'file:saved',
      ({ fileId, source }: { fileId: string; source?: SaveSource }) => {
        const nextSource = source ?? 'manual';
        setShellSaveSources((previous) =>
          previous[fileId] === nextSource ? previous : { ...previous, [fileId]: nextSource },
        );
        if (nextSource === 'agent' || nextSource === 'external') {
          setRendererContentVersion((version) => version + 1);
        }
      },
    );
    return unsubscribe;
  }, [fileEditor.eventBus]);

  const promptFileName = useCallback(
    async (defaultName: string) => {
      return (await dialogs?.promptFileName?.(defaultName)) ?? null;
    },
    [dialogs],
  );

  const {
    activeFileName,
    filesPrimaryPanelOptions,
    isDirty,
    canUndo,
    canRedo,
    handleSave,
    handleUndo,
    handleRedo,
  } = useFileWorkspace({
    mode: appMode,
    snapshot: {
      currentFileId:
        appMode === 'shell' ? shellSnapshot.currentFileId : activeScenarioSnapshot.currentFileId,
      activeDocType:
        appMode === 'shell'
          ? tabSnapshot.tabs.find(
              (tab): tab is Extract<(typeof tabSnapshot.tabs)[number], { kind: 'file' }> =>
                tab.fileId === tabSnapshot.activeTabId && tab.kind === 'file',
            )?.docType
          : undefined,
      schemaName: (appMode === 'shell' ? shellSnapshot.schema : activeScenarioSnapshot.schema).name,
      fileName:
        appMode === 'shell'
          ? tabSnapshot.tabs.find(
              (tab) => tab.fileId === tabSnapshot.activeTabId && tab.kind === 'file',
            )?.fileName
          : undefined,
      isDirty: appMode === 'shell' ? shellSnapshot.isDirty : activeScenarioSnapshot.isDirty,
      canUndo: appMode === 'shell' ? shellSnapshot.canUndo : activeScenarioSnapshot.canUndo,
      canRedo: appMode === 'shell' ? shellSnapshot.canRedo : activeScenarioSnapshot.canRedo,
    },
    commands: fileEditor.commands,
    onError: notifications.error,
    promptFileName,
    documentState: appMode === 'shell' ? activeDocument?.state : undefined,
    documentActions: appMode === 'shell' ? activeDocument?.actions : undefined,
  });

  const dirtyFileIds = useMemo(
    () => new Set(tabSnapshot.tabs.filter((tab) => tab.isDirty).map((tab) => tab.fileId)),
    [tabSnapshot.tabs],
  );

  const activeShellSaveSource = useMemo(
    () => (tabSnapshot.activeTabId ? shellSaveSources[tabSnapshot.activeTabId] : undefined),
    [shellSaveSources, tabSnapshot.activeTabId],
  );
  const activeShellTab = useMemo(
    () => tabSnapshot.tabs.find((tab) => tab.fileId === tabSnapshot.activeTabId),
    [tabSnapshot.activeTabId, tabSnapshot.tabs],
  );
  const activeShellFileTab = useMemo(
    () => (activeShellTab?.kind === 'file' ? activeShellTab : undefined),
    [activeShellTab],
  );
  const activeSavingFileId = activeDocument?.fileId ?? activeShellFileTab?.fileId;
  const activeSavingFileIdRef = useRef<string | undefined>(activeSavingFileId);
  activeSavingFileIdRef.current = activeSavingFileId;
  const canSyncActiveDocumentStateToTab = useMemo(() => {
    if (appMode !== 'shell' || !activeShellTab || !activeDocument) {
      return false;
    }
    return (
      activeDocument.fileId === activeShellTab.fileId &&
      shellSnapshot.currentFileId === activeShellTab.fileId
    );
  }, [activeDocument, activeShellTab, appMode, shellSnapshot.currentFileId]);
  const shellGenerationLock =
    appMode === 'shell' &&
    (projectReplacementBusy ||
      Boolean(activeShellTab?.isGenerating) ||
      isFileTabUnavailable(activeShellTab));
  const shellGenerationReason = workspaceReloadBusy
    ? i18n.t('workspaceHost.checkingSync', { ns: 'editorUi' })
    : projectReplacementBusy
      ? i18n.t('workspaceHost.replacingWorkspace', { ns: 'editorUi' })
      : isFileTabUnavailable(activeShellTab)
        ? i18n.t('workspaceHost.fileNotLoaded', { ns: 'editorUi' })
        : (activeShellTab?.readOnlyReason ?? messages.generationLockReasonFallback);

  useEffect(() => {
    if (
      !activeDocument ||
      !activeShellTab ||
      !canSyncActiveDocumentStateToTab ||
      activeShellTab.isDirty === activeDocument.state.isDirty
    ) {
      return;
    }

    void fileEditor.commands.execute('tab.syncState', {
      fileId: activeShellTab.fileId,
      isDirty: activeDocument.state.isDirty,
    });
  }, [activeDocument, activeShellTab, canSyncActiveDocumentStateToTab, fileEditor.commands]);

  const fileExplorerStatusText = useMemo(() => {
    if (!activeShellFileTab) {
      return messages.statusNoActiveFile;
    }
    if (savingFileIds.has(activeShellFileTab.fileId)) {
      return messages.statusSavingShort;
    }
    if (isDirty) {
      return messages.statusUnsavedShort;
    }
    return activeShellSaveSource === 'auto' ? messages.statusAutoSaved : messages.statusSavedShort;
  }, [
    activeShellSaveSource,
    isDirty,
    messages.statusAutoSaved,
    messages.statusNoActiveFile,
    messages.statusSavedShort,
    messages.statusSavingShort,
    messages.statusUnsavedShort,
    activeShellFileTab,
    savingFileIds,
  ]);

  // Stable Ref Pattern: notifyGenerationLock must have a stable identity
  // because it's a dependency of handleSaveGuarded, handleUndoGuarded,
  // and handleRedoGuarded. Without this, any change
  // to notifications/shellGenerationLock cascades into ALL those callbacks.
  const shellGenerationLockRef = useRef(shellGenerationLock);
  shellGenerationLockRef.current = shellGenerationLock;
  const shellGenerationReasonRef = useRef(shellGenerationReason);
  shellGenerationReasonRef.current = shellGenerationReason;

  const notifyGenerationLock = useCallback(() => {
    if (!shellGenerationLockRef.current) {
      return false;
    }
    notificationsRef.current.warning(shellGenerationReasonRef.current);
    return true;
  }, []);

  const executeFileTreeMutationCommand = useCallback(
    async (commandId: string, payload?: unknown): Promise<void> => {
      try {
        await fileEditor.commands.execute(commandId, payload);
      } catch (error) {
        notificationsRef.current.error(getErrorMessage(error));
        throw error;
      }
    },
    [fileEditor.commands],
  );

  const ensureCurrentShellTab = useCallback(async () => {
    if (appMode !== 'shell' || !vfsInitialized) {
      return undefined;
    }

    const currentTab = tabSnapshot.tabs.find((tab) => tab.fileId === tabSnapshot.activeTabId);
    if (currentTab?.kind === 'file') {
      return currentTab.fileId;
    }

    if (shellSnapshot.currentFileId) {
      await fileEditor.commands.execute('tab.open', { fileId: shellSnapshot.currentFileId });
      return shellSnapshot.currentFileId;
    }

    const schema = cloneSchema(shellSnapshot.schema);
    const emptySchema = createEmptySchema();
    const shouldMaterialize =
      shellSnapshot.isDirty ||
      hasSchemaContent(schema) ||
      ((schema.name?.trim().length ?? 0) > 0 && schema.name !== emptySchema.name);
    if (!shouldMaterialize) {
      return undefined;
    }

    const createdNode = (await fileEditor.commands.execute('fs.createFile', {
      parentId: null,
      name: schema.name?.trim() || messages.toolbarUntitled,
      docType: 'page',
      content: schema,
    })) as { id?: string } | undefined;
    if (!createdNode?.id) {
      throw createDisplayError(() => i18n.t('workspace.errors.materializeTab', { ns: 'editorUi' }));
    }

    await fileEditor.commands.execute('tab.open', { fileId: createdNode.id });
    return createdNode.id;
  }, [
    appMode,
    createEmptySchema,
    fileEditor.commands,
    messages.toolbarUntitled,
    shellSnapshot.currentFileId,
    shellSnapshot.isDirty,
    shellSnapshot.schema,
    tabSnapshot.activeTabId,
    vfsInitialized,
  ]);

  const filesystemService = useMemo<PluginFileSystemService | undefined>(() => {
    if (!vfsInitialized) {
      return undefined;
    }
    const assertReadScope = (scope: typeof nativeReloadScopeRef.current, fileId?: string) => {
      if (
        nativeReloadScopeRef.current !== scope ||
        !scope.mounted ||
        scope.projectId !== activeProjectId ||
        scope.vfs !== vfs
      )
        throw createEditorCoreDisplayError(
          'The local file changed during reload; its working content was preserved.',
          'fs.remoteLoadingLocalChanged',
          { fileId },
        );
    };
    const awaitReadiness = async (scope: typeof nativeReloadScopeRef.current, fileId?: string) => {
      assertReadScope(scope, fileId);
      if (!scope.readiness) {
        // Local initialize finishes before the native bootstrap. Join the
        // adapter's existing read-only readiness work once per mounted scope.
        const pending = Promise.resolve().then(async () => {
          assertReadScope(scope, fileId);
          const details = await vfs.getSyncDetails?.(activeProjectId);
          if (details?.summary.blocked?.code === 'WORKSPACE_BOOTSTRAP_FAILED')
            throw new Error(details.summary.blocked.message);
        });
        scope.readiness = pending;
        void pending.catch(() => {
          if (scope.readiness === pending) scope.readiness = undefined;
        });
      }
      await scope.readiness;
      assertReadScope(scope, fileId);
    };
    return {
      subscribe: (listener) => {
        const workspaceCleanup = vfs.subscribeWorkspace?.(activeProjectId, listener);
        const treeCleanup = fileEditor.eventBus?.on?.('fs:treeChanged', listener);
        return () => {
          workspaceCleanup?.();
          treeCleanup?.();
        };
      },
      listTree: async () => {
        const scope = nativeReloadScopeRef.current;
        await awaitReadiness(scope);
        // The debounced explorer snapshot may still be empty on the first
        // plugin read. Read the initialized VFS without recreating its context.
        const nodes = await vfs.listTree(activeProjectId);
        assertReadScope(scope);
        return cloneFsTree(
          buildFSTree(nodes.filter((node) => !shouldSuppressFileTreeRefreshForNode(node))),
        );
      },
      createFile: async (
        name: string,
        docType: string,
        content: Record<string, unknown> | string,
        parentId?: string,
        options?: { id?: string | undefined; suppressFileTreeRefresh?: boolean | undefined },
      ) => {
        const node = await vfs.createFile(
          activeProjectId,
          parentId ?? null,
          name,
          docType as DocType,
          content,
          options?.id ? { id: options.id } : undefined,
        );
        if (
          !options?.suppressFileTreeRefresh &&
          !shouldSuppressFileTreeRefreshForNode({
            name: node.name,
            path: node.path,
          })
        ) {
          refreshFsTree();
        }
        return node.id;
      },
      readFile: async (fileId: string) => {
        const identity = await resolveFileIdentity(vfs, activeProjectId, {
          kind: 'legacy',
          id: fileId,
        });
        return (await vfs.readFile(activeProjectId, identity.nodeId)) as
          | Record<string, unknown>
          | string;
      },
      ...(vfs.reloadRemoteFile
        ? {
            reloadFile: async (fileId: string) => {
              const reloadScope = nativeReloadScopeRef.current;
              await awaitReadiness(reloadScope, fileId);
              const identity = await resolveFileIdentity(vfs, activeProjectId, {
                kind: 'legacy',
                id: fileId,
              });
              const nodeId = identity.nodeId;
              const assertScope = () => assertReadScope(reloadScope, nodeId);
              assertScope();
              const pendingRead = reloadScope.reads.get(nodeId);
              if (pendingRead) {
                pendingRead.assertSafe();
                const content = await pendingRead.promise;
                pendingRead.assertSafe();
                return content;
              }
              const scope = recoveryScopeRef.current;
              const initialSession = fileEditor.sessions?.getSession(nodeId);
              const expectedSessionContent = structuredClone(initialSession?.workingContent);
              const initiallyOpen = tabManager.getTab(nodeId);
              const assertSafe = (checkCapturedContent = true) => {
                assertScope();
                const tab = tabManager.getTab(nodeId);
                const session = fileEditor.sessions?.getSession(nodeId);
                const state = workspaceReloadStateRef.current;
                if (
                  savingFileIdsRef.current.has(nodeId) ||
                  projectReplacementBusyRef.current ||
                  Boolean(initiallyOpen) !== Boolean(tab) ||
                  tab?.isDirty ||
                  tab?.isGenerating ||
                  (tab?.kind === 'file' && tab.loadState === 'loading') ||
                  session !== initialSession ||
                  (checkCapturedContent &&
                    !sameFileContent(session?.workingContent, expectedSessionContent)) ||
                  session?.dirty ||
                  (state.currentFileId === nodeId && state.shellDirty) ||
                  (state.documentFileId === nodeId && state.documentDirty)
                )
                  throw createEditorCoreDisplayError(
                    'The local file changed during reload; its working content was preserved.',
                    'fs.remoteLoadingLocalChanged',
                    { fileId: nodeId },
                  );
              };
              if (scope.recoveringFileIds.has(nodeId))
                throw createEditorCoreDisplayError('The file is busy.', 'maintenance.fileBusy', {});
              assertSafe();
              scope.recoveringFileIds.add(nodeId);
              const promise = Promise.resolve().then(async () => {
                try {
                  assertSafe();
                  const content = await vfs.reloadRemoteFile!(activeProjectId, nodeId, {
                    beforeApply: assertSafe,
                  });
                  assertSafe();
                  if (initiallyOpen?.kind === 'file') {
                    const result = await fileEditor.commands.execute('tab.reloadFromVfs', {
                      fileId: nodeId,
                      content,
                      source: 'external',
                      ...(expectedSessionContent !== undefined ? { expectedSessionContent } : {}),
                    });
                    if (!isRecord(result) || result.reloaded !== true)
                      throw createEditorCoreDisplayError(
                        'The open file changed during reload; its working content was preserved.',
                        'fs.remoteLoadingLocalChanged',
                        { fileId: nodeId },
                      );
                  }
                  // Core adoption replaces the captured working content itself.
                  // Scope and dirty checks still apply until all readers receive it.
                  assertSafe(false);
                  return content as Record<string, unknown> | string;
                } finally {
                  reloadScope.reads.delete(nodeId);
                  scope.recoveringFileIds.delete(nodeId);
                }
              });
              // Joining readers do not adopt independently. The first read owns
              // the captured-revision check and the core command's revision CAS.
              reloadScope.reads.set(nodeId, {
                promise,
                assertSafe: () => assertSafe(false),
              });
              return promise;
            },
          }
        : {}),
      writeFile: async (fileId: string, content: Record<string, unknown> | string) => {
        await vfs.writeFile(activeProjectId, fileId, content);
        await fileEditor.commands.execute('tab.reloadFromVfs', {
          fileId,
          content,
          source: 'external',
          force: true,
        });
      },
      deleteFile: async (
        fileId: string,
        options?: { suppressFileTreeRefresh?: boolean | undefined },
      ) => {
        const node = await vfs.getNode(activeProjectId, fileId).catch(() => undefined);
        const shouldRefreshVisibleTree =
          !options?.suppressFileTreeRefresh &&
          !shouldSuppressFileTreeRefreshForNode(
            node
              ? {
                  name: node.name,
                  path: node.path,
                }
              : undefined,
          );
        const result = await fileEditor.commands.execute('fs.deleteNodes', {
          nodeIds: [fileId],
          ...(!shouldRefreshVisibleTree ? { suppressTreeChanged: true } : {}),
        });
        if (isRecord(result) && Array.isArray(result.failures) && result.failures.length > 0) {
          const failures = result.failures as DeleteNodesResult['failures'];
          throw createEditorCoreDisplayError(
            failures.map((failure) => failure.message).join('; '),
            'fs.deleteFailed',
            {
              get details() {
                return failures
                  .map((failure) => getEditorCoreDisplayMessage(failure) ?? failure.message)
                  .join('; ');
              },
            },
          );
        }
        if (shouldRefreshVisibleTree) {
          setFsTreeSnapshot((current) =>
            buildFSTree(flattenFsTree(current).filter((treeNode) => treeNode.id !== fileId)),
          );
        }
      },
      renameNode: async (nodeId: string, newName: string) => {
        await fileEditor.commands.execute('fs.rename', { nodeId, newName });
      },
      moveNode: async (
        nodeId: string,
        targetParentId: string | null,
        afterNodeId?: string | null,
      ) => {
        await fileEditor.commands.execute('fs.move', {
          nodeId,
          newParentId: targetParentId,
          ...(afterNodeId !== undefined ? { afterNodeId } : {}),
        });
      },
      copyNode: async (
        nodeId: string,
        targetParentId: string | null,
        options?: { newName?: string | undefined },
      ) => {
        const result = await fileEditor.commands.execute('fs.copy', {
          nodeId,
          targetParentId,
          ...(options?.newName ? { newName: options.newName } : {}),
        });
        return isRecord(result) && isRecord(result.root) && typeof result.root.id === 'string'
          ? result.root.id
          : '';
      },
      ...(vfs.executeFile
        ? {
            executeFile: async (
              fileId: string,
              request: Record<string, unknown>,
              options?: {
                mode?: 'debug' | 'run';
                method?: string;
                query?: Record<string, unknown>;
                params?: Record<string, unknown>;
                headers?: Record<string, unknown>;
                cookies?: Record<string, unknown>;
                bodyMode?: 'json' | 'formData';
                formData?: Record<string, unknown>;
                runTargetNodeId?: string;
              },
            ) => {
              return await vfs.executeFile!(activeProjectId, fileId, request, options);
            },
          }
        : {}),
      ...(vfs.startDebugSession
        ? {
            startDebugSession: async (
              fileId: string,
              request: Record<string, unknown>,
              options?: PluginDebugSessionStartOptions,
            ) => {
              return await vfs.startDebugSession!(activeProjectId, fileId, request, options);
            },
          }
        : {}),
      ...(vfs.sendDebugCommand
        ? {
            sendDebugCommand: async (sessionId: string, command: PluginDebugCommandRequest) => {
              return await vfs.sendDebugCommand!(activeProjectId, sessionId, command);
            },
          }
        : {}),
      ...(vfs.stopDebugSession
        ? {
            stopDebugSession: async (sessionId: string) => {
              return await vfs.stopDebugSession!(activeProjectId, sessionId);
            },
          }
        : {}),
      queryFileOptions: (type) => {
        const options: PluginFileOption[] = [];
        const traverse = (nodes: FSTreeNode[]) => {
          for (const node of nodes) {
            if (node.type === 'directory' && node.children) {
              traverse(node.children);
            } else if (
              node.type === 'file' &&
              (node.docType === type ||
                node.name.endsWith(`.${type}.json`) ||
                node.id?.endsWith(`.${type}.json`) ||
                node.path?.endsWith(`.${type}.json`))
            ) {
              options.push({
                label: node.name,
                path: `${type === 'api' ? 'gateway' : type}.${node.id}`,
                filePath: node.path,
                fileName: node.name,
                docType: node.docType ?? type,
                rawValue: node.id,
                remoteId: node.remoteId,
                runtimeId:
                  node.remoteId?.trim() ||
                  (vfs.capabilities?.localRuntimeIdentity ? node.id : undefined),
                category:
                  type === 'api'
                    ? 'gateway'
                    : type === 'page' || type === 'mobile' || type === 'react-page'
                      ? 'page'
                      : 'ds',
                status: 'available',
                typeHint: type,
              });
            }
          }
        };
        traverse(fsTreeRef.current);
        return options;
      },
    };
  }, [
    activeProjectId,
    fileEditor.commands,
    fileEditor.eventBus,
    fileEditor.sessions,
    fsTree,
    refreshFsTree,
    setFsTreeSnapshot,
    tabManager,
    vfs,
    vfsInitialized,
  ]);

  const handleActivateTab = useCallback(
    (fileId: string) => {
      void fileEditor.commands.execute('tab.activate', { fileId });
    },
    [fileEditor.commands],
  );

  // Stable Ref Pattern: dialogs/messages may change frequently but we only
  // read them inside close handlers.
  const dialogsRef = useRef(dialogs);
  dialogsRef.current = dialogs;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const confirmCloseIfNeeded = useCallback(
    async (fileIds: string[]) => {
      const dirtyFileIdsToClose = Array.from(new Set(fileIds)).filter((fileId) =>
        Boolean(tabManager.getTab(fileId)?.isDirty),
      );
      if (dirtyFileIdsToClose.length === 0 || !dialogsRef.current?.confirmClose) {
        return true;
      }
      return await dialogsRef.current.confirmClose(messagesRef.current.promptConfirmClose);
    },
    [tabManager],
  );

  const handleCloseTab = useCallback(
    async (fileId: string) => {
      const confirmed = await confirmCloseIfNeeded([fileId]);
      if (!confirmed) {
        return;
      }
      void fileEditor.commands.execute('tab.close', { fileId });
    },
    [confirmCloseIfNeeded, fileEditor.commands],
  );

  const handleCloseRightTabs = useCallback(
    async (fileId: string) => {
      const tabs = tabManager.getTabs();
      const index = tabs.findIndex((tab) => tab.fileId === fileId);
      if (index < 0) return;
      const fileIdsToClose = tabs.slice(index + 1).map((tab) => tab.fileId);
      if (fileIdsToClose.length === 0 || !(await confirmCloseIfNeeded(fileIdsToClose))) return;
      for (const closingFileId of fileIdsToClose.reverse()) {
        await fileEditor.commands.execute('tab.close', { fileId: closingFileId });
      }
    },
    [confirmCloseIfNeeded, fileEditor.commands, tabManager],
  );

  const handleCloseOtherTabs = useCallback(
    async (fileId: string) => {
      const fileIdsToClose = tabManager
        .getTabs()
        .map((tab) => tab.fileId)
        .filter((currentFileId) => currentFileId !== fileId);
      const confirmed = await confirmCloseIfNeeded(fileIdsToClose);
      if (!confirmed) {
        return;
      }
      if (fileIdsToClose.length === 0) {
        return;
      }
      void fileEditor.commands.execute('tab.closeOthers', { fileId });
    },
    [confirmCloseIfNeeded, fileEditor.commands, tabManager],
  );

  const handleCloseAllTabs = useCallback(async () => {
    const fileIdsToClose = tabManager.getTabs().map((tab) => tab.fileId);
    const confirmed = await confirmCloseIfNeeded(fileIdsToClose);
    if (!confirmed || fileIdsToClose.length === 0) {
      return;
    }
    void fileEditor.commands.execute('tab.closeAll');
  }, [confirmCloseIfNeeded, fileEditor.commands, tabManager]);

  const handleCloseSavedTabs = useCallback(() => {
    void fileEditor.commands.execute('tab.closeSaved');
  }, [fileEditor.commands]);

  const handleMoveTab = useCallback(
    (fromIndex: number, toIndex: number) => {
      tabManager.moveTab(fromIndex, toIndex);
    },
    [tabManager],
  );

  const handlePinTab = useCallback(
    (fileId: string) => {
      void fileEditor.commands.execute('tab.pin', { fileId });
    },
    [fileEditor.commands],
  );

  const handleRevealNodeInExplorer = useCallback(
    (nodeId: string) => {
      setFileExplorerFocusedId(nodeId);
      const ancestorIds = findNodeAncestors(fsTree, nodeId) ?? [];
      if (ancestorIds.length === 0) {
        return;
      }
      setFileExplorerExpandedIds((previous) => {
        const next = new Set(previous);
        let changed = false;
        for (const id of ancestorIds) {
          if (!next.has(id)) {
            next.add(id);
            changed = true;
          }
        }
        return changed ? [...next] : previous;
      });
    },
    [fsTree],
  );

  // Resolve the backend tableDesign docId for a db tree node. The synced vfs
  // convention is `remoteId ?? node.id` (documents created/pushed from the
  // workspace always use the local node id as docId), so the local fileId is
  // the final fallback. Any failure falls back to the generic tab.open path.
  const resolveDbDocumentId = useCallback(
    async (fileId: string, remoteId?: string): Promise<string | undefined> => {
      if (remoteId) {
        return remoteId;
      }
      const state = await vfs.getFileSyncState?.(activeProjectId, fileId).catch(() => undefined);
      if (state?.remoteId) {
        return state.remoteId;
      }
      return fileId;
    },
    [activeProjectId, vfs],
  );

  const handleOpenFileFromTree = useCallback(
    (fileId: string, node?: WorkspaceTreeNodeOpenInfo, options?: { activate?: boolean }) => {
      const isTableDesignNode = node?.docType === 'tableDesign';
      return fileEditor.commands
        .execute('tab.open', {
          fileId,
          ...(options?.activate !== undefined ? { activate: options.activate } : {}),
          ...(node?.fileName ? { fileName: node.fileName } : {}),
          ...(node?.filePath ? { filePath: node.filePath } : {}),
          ...(node?.docType ? { docType: node.docType } : {}),
          ...(isTableDesignNode && hasHostCommand('locode.database.openTableDesignNode')
            ? {
                // Resolve without activating: core owns the loading tab and last-click ordering.
                resolveFile: async () => {
                  const docId = await resolveDbDocumentId(fileId, node?.remoteId);
                  const result = await executeHostCommand('locode.database.openTableDesignNode', {
                    docId,
                    fileId,
                    openTab: false,
                  });
                  if (!isRecord(result) || typeof result.fileId !== 'string') {
                    throw new Error(
                      i18n.t('workspaceHost.invalidDesignDocument', { ns: 'editorUi' }),
                    );
                  }
                  return {
                    fileId: result.fileId,
                    ...(isRecord(result.document) ? { content: result.document } : {}),
                  };
                },
              }
            : {}),
        })
        .catch((error: unknown) => {
          // A reserved tab presents its own retryable error state.
          if (!tabManager.getTab(fileId)) notificationsRef.current.error(getErrorMessage(error));
        });
    },
    [fileEditor.commands, hasHostCommand, executeHostCommand, resolveDbDocumentId, tabManager],
  );

  const handleCreateFile = useCallback(
    (parentId: string | null, name: string, docType: string, content?: Record<string, unknown>) => {
      if (docType === 'tableDesign') {
        const createPlainDbFile = () => {
          void fileEditor.commands
            .execute('fs.createFile', {
              parentId,
              name,
              docType,
              ...(content ? { content } : {}),
            })
            .then((result: unknown) => {
              if (isRecord(result) && typeof result.id === 'string') {
                void fileEditor.commands.execute('tab.open', { fileId: result.id });
              }
            });
        };
        const createViaTableDesignDocument = () => {
          // In locode mode the shell registers a dedicated database-design creation
          // flow:
          // it creates the table-design document itself, so skip fs.createFile and
          // the automatic tab.open here.
          if (!hasHostCommand('locode.database.createTableDesignDocument')) {
            return false;
          }
          void executeHostCommand('locode.database.createTableDesignDocument', {
            docName: name,
          }).catch((error: unknown) => {
            notificationsRef.current.error(getErrorMessage(error));
          });
          return true;
        };
        // Prefer the shell's global connection modal: it creates the database
        // resource (or blank design doc), opens the bound canvas and refreshes
        // the tree itself. NOTE: this command is contributed by the database-er
        // plugin and dispatched app-wide by the app-level command channel, so it
        // is NOT visible in the editor-core command registry — attempt it and
        // treat "Command not found" as the fallback signal.
        void executeHostCommand('locode.database.openResourceEditor', {
          mode: 'create',
          initialName: name,
        })
          .then((result: unknown) => {
            if (!isRecord(result) || result.saved !== true) {
              return;
            }
            // Defensive refresh (the modal flow already triggers one): pull
            // remote workspace changes when supported, then refresh the tree.
            void vfs.requestRemotePull?.(activeProjectId).catch(() => undefined);
            if (fileEditor.commands.has?.('fs.refreshTree')) {
              void fileEditor.commands.execute('fs.refreshTree').catch(() => undefined);
            } else {
              refreshFsTree();
            }
          })
          .catch((error: unknown) => {
            if (isCommandNotFoundError(error)) {
              // Local mode (no shell plugin commands): dedicated creation flow,
              // then plain db file (editor-core supplies the blank ER doc).
              if (!createViaTableDesignDocument()) {
                createPlainDbFile();
              }
              return;
            }
            notificationsRef.current.error(getErrorMessage(error));
          });
        return;
      }
      void fileEditor.commands
        .execute('fs.createFile', {
          parentId,
          name,
          docType,
          ...(content ? { content } : {}),
        })
        .then((result: unknown) => {
          if (isRecord(result) && typeof result.id === 'string') {
            void fileEditor.commands.execute('tab.open', { fileId: result.id });
          }
        });
    },
    [activeProjectId, fileEditor.commands, hasHostCommand, executeHostCommand, refreshFsTree, vfs],
  );

  const handleCreateDirectory = useCallback(
    (parentId: string | null, name: string) => {
      void fileEditor.commands.execute('fs.createDirectory', { parentId, name });
    },
    [fileEditor.commands],
  );

  const handleDeleteNode = useCallback(
    async (nodeId: string): Promise<void> => {
      await executeFileTreeMutationCommand('fs.deleteNode', { nodeId });
    },
    [executeFileTreeMutationCommand],
  );

  const handleDeleteNodes = useCallback(
    async (nodeIds: string[]): Promise<void> => {
      try {
        const rawResult = await fileEditor.commands.execute('fs.deleteNodes', {
          nodeIds,
        });
        const result: DeleteNodesResult =
          isRecord(rawResult) &&
          Array.isArray(rawResult.deletedNodeIds) &&
          Array.isArray(rawResult.failures)
            ? (rawResult as unknown as DeleteNodesResult)
            : { deletedNodeIds: [], failures: [] };
        if (result.failures.length > 0) {
          const details = result.failures
            .slice(0, 3)
            .map(
              (failure) =>
                `${failure.nodeId}: ${getEditorCoreDisplayMessage(failure) ?? failure.message}`,
            )
            .join('；');
          const remaining = result.failures.length - 3;
          notificationsRef.current.warning(
            i18n.t('workspaceHost.batchDelete', {
              ns: 'editorUi',
              value1: result.deletedNodeIds.length,
              value2: result.failures.length,
              value3: details,
              value4:
                remaining > 0
                  ? i18n.t('workspaceHost.moreFailures', { ns: 'editorUi', value1: remaining })
                  : '',
            }),
          );
        }
      } catch (error) {
        notificationsRef.current.error(getErrorMessage(error));
        throw error;
      }
    },
    [fileEditor.commands],
  );

  const handleRefreshRecycleBin = useCallback(() => {
    refreshRecycleBin();
  }, [refreshRecycleBin]);

  const handleRestoreRecycleFiles = useCallback(
    (targets: RecycleFileTarget[]) => {
      if (targets.length === 0) {
        return;
      }
      void fileEditor.commands.execute('fs.restoreRecycleFiles', { targets }).catch((error) => {
        notificationsRef.current.error(getErrorMessage(error));
      });
    },
    [fileEditor.commands],
  );

  const handleDeleteRecycleFiles = useCallback(
    (targets: RecycleFileTarget[]) => {
      if (targets.length === 0) {
        return;
      }
      void fileEditor.commands.execute('fs.deleteRecycleFiles', { targets }).catch((error) => {
        notificationsRef.current.error(getErrorMessage(error));
      });
    },
    [fileEditor.commands],
  );

  const handleClearRecycleBin = useCallback(() => {
    void fileEditor.commands.execute('fs.clearRecycleBin').catch((error) => {
      notificationsRef.current.error(getErrorMessage(error));
    });
  }, [fileEditor.commands]);

  const handleRenameNode = useCallback(
    (nodeId: string, newName: string) => {
      void fileEditor.commands.execute('fs.rename', { nodeId, newName });
    },
    [fileEditor.commands],
  );

  const handleMoveNode = useCallback(
    async (
      nodeId: string,
      newParentId: string | null,
      afterNodeId: string | null,
    ): Promise<void> => {
      await executeFileTreeMutationCommand('fs.move', { nodeId, newParentId, afterNodeId });
    },
    [executeFileTreeMutationCommand],
  );

  const handleCopyNode = useCallback(
    async (nodeId: string, targetParentId: string | null): Promise<void> => {
      await executeFileTreeMutationCommand('fs.copy', { nodeId, targetParentId });
    },
    [executeFileTreeMutationCommand],
  );

  const sharedFileTreeSyncSupported = Boolean(vfsInitialized && vfs.syncSharedFileTree);

  const handleInspectRemoteFiles = useCallback(
    async (parentId: string | null): Promise<RemoteFileRecoveryPreview> => {
      if (!vfsInitialized || !vfs.inspectRemoteFileRecovery) {
        throw createDisplayError(() =>
          i18n.t('workspaceHost.recoveryUnsupported', { ns: 'editorUi' }),
        );
      }
      return vfs.inspectRemoteFileRecovery(activeProjectId, { parentId, scope: 'consistency' });
    },
    [activeProjectId, vfs, vfsInitialized],
  );

  const handleReadLocalConflictFile = useCallback(
    async (conflictId: string): Promise<FileContent> => {
      if (!vfsInitialized || !vfs.getSyncDetails || !conflictId.startsWith('metadata-alias:')) {
        throw createDisplayError(() =>
          i18n.t('workspaceHost.localCopyUnavailable', { ns: 'editorUi' }),
        );
      }
      const scope = recoveryScopeRef.current;
      if (scope.projectId !== activeProjectId || scope.vfs !== vfs)
        throw createDisplayError(() =>
          i18n.t('workspaceHost.workspaceChanged', { ns: 'editorUi' }),
        );
      const details = await vfs.getSyncDetails(activeProjectId);
      if (recoveryScopeRef.current !== scope)
        throw createDisplayError(() =>
          i18n.t('workspaceHost.workspaceChanged', { ns: 'editorUi' }),
        );
      const conflict = details.conflicts.find((item) => item.id === conflictId);
      if (!conflict || conflict.localContentMissing)
        throw createDisplayError(() => i18n.t('workspaceHost.localCopyLost', { ns: 'editorUi' }));
      // The synced VFS explicitly forbids remote fallback for metadata-alias copies.
      return vfs.readFile(activeProjectId, conflict.fileId);
    },
    [activeProjectId, vfs, vfsInitialized],
  );

  const handleRecoverRemoteFiles = useCallback(
    async (request: RemoteFileRecoveryRequest): Promise<RemoteFileRecoveryResult> => {
      if (!vfsInitialized || !vfs.recoverRemoteFiles) {
        throw createDisplayError(() =>
          i18n.t('workspaceHost.recoveryUnsupported', { ns: 'editorUi' }),
        );
      }
      const scope = recoveryScopeRef.current;
      if (scope.projectId !== activeProjectId || scope.vfs !== vfs) {
        throw createDisplayError(() => i18n.t('workspaceHost.checkCurrentApp', { ns: 'editorUi' }));
      }
      // Recovery only updates directory references. Do not save tabs or flush the draft outbox.
      const result = (await fileEditor.commands.execute('fs.recoverRemoteFiles', {
        projectId: activeProjectId,
        ...request,
      })) as RemoteFileRecoveryResult;
      if (recoveryScopeRef.current === scope) {
        refreshFsTree();
        refreshRecycleBin();
        await refreshChangedOpenTabs(
          result.changedFileIds,
          result.items.flatMap((item) =>
            item.nodeId &&
            item.status === 'recovered' &&
            (item.action === 'remove-stale' || item.action === 'recycle')
              ? [item.nodeId]
              : [],
          ),
        );
        void handleRefreshWorkspaceSync().catch(() => undefined);
      }
      return result;
    },
    [
      activeProjectId,
      fileEditor.commands,
      handleRefreshWorkspaceSync,
      refreshFsTree,
      refreshRecycleBin,
      refreshChangedOpenTabs,
      vfs,
      vfsInitialized,
    ],
  );

  const handleInspectSharedFileTree = useCallback(async (): Promise<
    SharedFileTreeInspectionResult | undefined
  > => {
    if (!vfsInitialized || !vfs.inspectSharedFileTree) {
      return undefined;
    }
    setSharedFileTreeInspectionLoading(true);
    setSharedFileTreeInspectionError(undefined);
    try {
      const inspection = await vfs.inspectSharedFileTree(activeProjectId);
      setSharedFileTreeInspection(inspection);
      return inspection;
    } catch (error) {
      setSharedFileTreeInspectionError({ message: () => getErrorMessage(error) });
      throw error;
    } finally {
      setSharedFileTreeInspectionLoading(false);
    }
  }, [activeProjectId, vfs, vfsInitialized]);

  const handleSyncSharedFileTree = useCallback(
    async (mode: SharedFileTreeSyncMode): Promise<void> => {
      if (!vfs.syncSharedFileTree) {
        const error = createDisplayError(() =>
          i18n.t('workspace.errors.sharedSyncUnsupported', { ns: 'editorUi' }),
        );
        notificationsRef.current.error(getErrorMessage(error));
        throw error;
      }
      try {
        const result = (await fileEditor.commands.execute('fs.syncSharedFileTree', {
          mode,
        })) as SharedFileTreeSyncResult;
        refreshFsTree();
        refreshRecycleBin();
        if (vfs.inspectSharedFileTree) {
          void handleInspectSharedFileTree().catch(() => undefined);
        }
        const remaining = result.remaining;
        if (
          remaining &&
          (remaining.pending ||
            remaining.syncing ||
            remaining.failed ||
            remaining.conflicts ||
            remaining.reason)
        ) {
          notificationsRef.current.error(
            i18n.t('workspaceHost.syncIncomplete', {
              ns: 'editorUi',
              value1: getSharedFileTreeSyncModeLabel(mode),
              value2: remaining.pending,
              value3: remaining.syncing,
              value4: remaining.failed,
              value5: remaining.conflicts,
              value6:
                remaining.reason ?? i18n.t('workspaceHost.syncDetailsHint', { ns: 'editorUi' }),
            }),
          );
        } else
          notificationsRef.current.success(formatSharedFileTreeSyncSuccessMessage(mode, result));
      } catch (error) {
        notificationsRef.current.error(workspaceFailureMessage(error, 'manifestSyncStep'));
        throw error;
      }
    },
    [
      fileEditor.commands,
      handleInspectSharedFileTree,
      refreshFsTree,
      refreshRecycleBin,
      vfs,
      workspaceFailureMessage,
    ],
  );

  const handleRetryWorkspaceSync = useCallback(async () => {
    if (!vfs.retryWorkspaceSync)
      throw createDisplayError(() =>
        i18n.t('workspaceHost.reconnectUnsupported', { ns: 'editorUi' }),
      );
    let failure: unknown;
    let failed = false;
    let step = 'retrySyncStep';
    let affected: string[] = [];
    try {
      const summary = await vfs.retryWorkspaceSync(activeProjectId);
      if (summary.failed || summary.conflicts || summary.recoveryRequired || summary.blocked) {
        failed = true;
        failure = Object.assign(
          createDisplayError(() =>
            i18n.t('workspaceHost.retryIncomplete', {
              ns: 'editorUi',
              failed: summary.failed,
              conflicts: summary.conflicts,
              recovery: summary.recoveryRequired ?? 0,
              reason:
                summary.blocked?.message ??
                summary.lastError ??
                i18n.t('workspaceHost.syncDetailsHint', { ns: 'editorUi' }),
            }),
          ),
          {
            code: 'WORKSPACE_SYNC_INCOMPLETE',
            fileIds: summary.blocked?.fileIds ?? [],
          },
        );
      }
    } catch (cause) {
      failed = true;
      failure = cause;
    }
    try {
      const details = await handleRefreshWorkspaceSync();
      affected = [
        ...new Set([
          ...(details?.summary.blocked?.fileIds ?? []),
          ...(details?.fileIssues?.map((item) => item.fileId) ?? []),
          ...(details?.conflicts.map((item) => item.fileId) ?? []),
          ...(details?.operations.flatMap((item) => item.aggregateIds) ?? []),
        ]),
      ];
    } catch (cause) {
      // A failed status refresh cannot replace the original synchronization cause.
      if (!failed) {
        failed = true;
        failure = cause;
        step = 'readSyncStep';
      }
    }
    if (failed) {
      if (
        isRecord(failure) &&
        failure.code === 'WORKSPACE_SYNC_INCOMPLETE' &&
        (!Array.isArray(failure.fileIds) || !failure.fileIds.length)
      )
        failure.fileIds = affected;
      notificationsRef.current.error(workspaceFailureMessage(failure, step, affected));
      throw failure;
    }
  }, [activeProjectId, vfs, handleRefreshWorkspaceSync, workspaceFailureMessage]);

  const beginRecovery = useCallback((fileIds: string[]) => {
    const { recoveringFileIds } = recoveryScopeRef.current;
    if (fileIds.some((id) => recoveringFileIds.has(id)))
      throw createDisplayError(() => i18n.t('workspaceHost.recovering', { ns: 'editorUi' }));
    fileIds.forEach((id) => recoveringFileIds.add(id));
    return () => fileIds.forEach((id) => recoveringFileIds.delete(id));
  }, []);

  const handleResolveFileConflict = useCallback(
    async (
      fileId: string,
      resolution: 'keep-local' | 'accept-remote' | 'accept-deletion',
      localContent?: FileContent | ((content: FileContent) => FileContent),
      expectedRemoteRevisions?: WorkspaceSyncRecoveryOptions['expectedRemoteRevisions'],
      preview?: WorkspaceSyncRecoveryPreview,
    ): Promise<boolean> => {
      const scope = recoveryScopeRef.current;
      if (scope.projectId !== activeProjectId || scope.vfs !== vfs)
        throw createDisplayError(() => i18n.t('workspaceHost.reopenRecovery', { ns: 'editorUi' }));
      const resolved = await recoverWorkspaceFile({
        beginRecovery,
        vfs,
        projectId: activeProjectId,
        fileId,
        resolution,
        editor: fileEditor,
        localContent,
        expectedRemoteRevisions,
        ...(preview ? { preview } : {}),
        assertSafe: (ids) => {
          if (
            ids.some((id) => savingFileIdsRef.current.has(id)) ||
            tabManager
              .getTabs()
              .some(
                (tab) =>
                  (ids.includes(tab.fileId) ||
                    (tab.kind === 'file' &&
                      !!tab.openedFromFileId &&
                      ids.includes(tab.openedFromFileId))) &&
                  (tab.isDirty ||
                    tab.isGenerating ||
                    (tab.kind === 'file' && tab.loadState === 'loading')),
              )
          )
            throw createDisplayError(() =>
              i18n.t('workspaceHost.finishBeforeCleanup', { ns: 'editorUi' }),
            );
        },
        assertScope: () => {
          if (recoveryScopeRef.current !== scope)
            throw createDisplayError(() =>
              i18n.t('workspaceHost.reopenRecovery', { ns: 'editorUi' }),
            );
        },
        confirm: async (message) =>
          (openSyncRecoveryRef.current?.mode === 'save-conflict' &&
            openSyncRecoveryRef.current.fileId === fileId &&
            !!preview) ||
          ((await dialogs?.confirmClose?.(message)) ?? window.confirm(message)),
      });
      refreshFsTree();
      await handleRefreshWorkspaceSync();
      return resolved;
    },
    [
      beginRecovery,
      activeProjectId,
      vfs,
      fileEditor,
      dialogs,
      refreshFsTree,
      handleRefreshWorkspaceSync,
      tabManager,
    ],
  );

  const handleResolveFileConflicts = useCallback(
    async (
      fileIds: string[],
      resolution: 'keep-local' | 'accept-remote' | 'accept-deletion',
      previews?: WorkspaceSyncRecoveryPreview[],
    ) => {
      const scope = recoveryScopeRef.current;
      const assertScope = () => {
        if (
          recoveryScopeRef.current !== scope ||
          scope.projectId !== activeProjectId ||
          scope.vfs !== vfs
        )
          throw createDisplayError(() =>
            i18n.t('workspaceHost.reopenRecovery', { ns: 'editorUi' }),
          );
      };
      try {
        return await recoverWorkspaceFiles({
          beginRecovery,
          vfs,
          projectId: activeProjectId,
          fileIds,
          resolution,
          ...(previews ? { previews } : {}),
          editor: fileEditor,
          assertScope,
          confirm: async (message) =>
            (await dialogs?.confirmClose?.(message)) ?? window.confirm(message),
          assertSafe: (ids) => {
            const protectedFile = tabManager
              .getTabs()
              .find(
                (tab) =>
                  (ids.includes(tab.fileId) ||
                    (tab.kind === 'file' &&
                      !!tab.openedFromFileId &&
                      ids.includes(tab.openedFromFileId))) &&
                  (tab.isDirty ||
                    tab.isGenerating ||
                    (tab.kind === 'file' && tab.loadState === 'loading')),
              );
            if (protectedFile || ids.some((id) => savingFileIdsRef.current.has(id)))
              throw Object.assign(
                createDisplayError(() => i18n.t('workspaceHost.processLater', { ns: 'editorUi' })),
                {
                  code: 'WORKSPACE_BATCH_SKIPPED',
                },
              );
          },
        });
      } finally {
        if (recoveryScopeRef.current === scope) {
          refreshFsTree();
          await handleRefreshWorkspaceSync();
        }
      }
    },
    [
      beginRecovery,
      activeProjectId,
      vfs,
      fileEditor,
      tabManager,
      dialogs,
      refreshFsTree,
      handleRefreshWorkspaceSync,
    ],
  );

  const handleRetrySyncOperation = useCallback(
    async (operationId: string): Promise<void> => {
      if (!vfs.retrySyncOperation)
        throw createDisplayError(() =>
          i18n.t('workspace.errors.retryUnsupported', { ns: 'editorUi' }),
        );
      let step = 'retrySyncStep';
      try {
        await vfs.retrySyncOperation(activeProjectId, operationId);
        step = 'readSyncStep';
        await handleRefreshWorkspaceSync();
      } catch (error) {
        notificationsRef.current.error(
          workspaceFailureMessage(
            error,
            step,
            workspaceSyncDetails?.operations.find((item) => item.id === operationId)?.aggregateIds,
          ),
        );
        throw error;
      }
    },
    [
      activeProjectId,
      handleRefreshWorkspaceSync,
      vfs,
      workspaceFailureMessage,
      workspaceSyncDetails,
    ],
  );

  const handleDiscardSyncOperation = useCallback(
    async (operationId: string): Promise<void> => {
      if (!vfs.discardSyncOperation)
        throw createDisplayError(() =>
          i18n.t('workspace.errors.discardUnsupported', { ns: 'editorUi' }),
        );
      let step = 'discardSyncStep';
      try {
        await vfs.discardSyncOperation(activeProjectId, operationId);
        step = 'readSyncStep';
        await handleRefreshWorkspaceSync();
      } catch (error) {
        notificationsRef.current.error(
          workspaceFailureMessage(
            error,
            step,
            workspaceSyncDetails?.operations.find((item) => item.id === operationId)?.aggregateIds,
          ),
        );
        throw error;
      }
    },
    [
      activeProjectId,
      handleRefreshWorkspaceSync,
      vfs,
      workspaceFailureMessage,
      workspaceSyncDetails,
    ],
  );

  const handleResolveWorkspaceConflict = useCallback(
    async (
      conflictId: string,
      resolution: 'keep-local' | 'accept-remote',
      options?: WorkspaceConflictResolutionOptions,
    ): Promise<void> => {
      if (!vfs.resolveConflict)
        throw createDisplayError(() =>
          i18n.t('workspace.errors.conflictUnsupported', { ns: 'editorUi' }),
        );
      let step = 'readSyncStep';
      try {
        const scope = recoveryScopeRef.current;
        const assertScope = () => {
          if (
            recoveryScopeRef.current !== scope ||
            scope.projectId !== activeProjectId ||
            scope.vfs !== vfs
          )
            throw createDisplayError(() =>
              i18n.t('workspaceHost.refreshAfterSwitch', { ns: 'editorUi' }),
            );
        };
        assertScope();
        const details = await vfs.getSyncDetails?.(activeProjectId);
        assertScope();
        const targetConflict = details?.conflicts.find((item) => item.id === conflictId);
        step = 'resolveConflictStep';
        if (options) {
          if (!targetConflict)
            throw Object.assign(
              createDisplayError(() => i18n.t('workspaceHost.conflictChanged', { ns: 'editorUi' })),
              {
                code: 'WORKSPACE_BATCH_SKIPPED',
              },
            );
          if (conflictId.startsWith('metadata-alias:'))
            throw Object.assign(
              createDisplayError(() => i18n.t('workspaceHost.checkLegacyCopy', { ns: 'editorUi' })),
              {
                code: 'WORKSPACE_BATCH_SKIPPED',
              },
            );
          if (!vfs.resolveFileConflict)
            throw createDisplayError(() =>
              i18n.t('workspaceHost.batchUnsupported', { ns: 'editorUi' }),
            );
          await recoverWorkspaceFile({
            beginRecovery,
            vfs,
            projectId: activeProjectId,
            fileId: targetConflict.fileId,
            resolution,
            editor: fileEditor,
            assertScope,
            confirm: async () => false,
            batch: {
              confirmedFileIds: options.confirmedFileIds,
              assertSafe: (ids) => {
                const protectedFile = tabManager
                  .getTabs()
                  .find(
                    (tab) =>
                      (ids.includes(tab.fileId) ||
                        (tab.kind === 'file' &&
                          !!tab.openedFromFileId &&
                          ids.includes(tab.openedFromFileId))) &&
                      (tab.isDirty ||
                        tab.isGenerating ||
                        (tab.kind === 'file' && tab.loadState === 'loading')),
                  );
                if (protectedFile || ids.some((id) => savingFileIdsRef.current.has(id)))
                  throw Object.assign(
                    createDisplayError(() =>
                      i18n.t('workspaceHost.processLater', { ns: 'editorUi' }),
                    ),
                    {
                      code: 'WORKSPACE_BATCH_SKIPPED',
                    },
                  );
              },
            },
          });
          assertScope();
          refreshFsTree();
          step = 'readSyncStep';
          await handleRefreshWorkspaceSync();
          return;
        }
        if (
          vfs.resolveFileConflict &&
          targetConflict &&
          (!conflictId.startsWith('metadata-alias:') || !targetConflict.localContentMissing)
        ) {
          if (!(await handleResolveFileConflict(targetConflict.fileId, resolution)))
            throw Object.assign(
              createDisplayError(() => i18n.t('workspaceHost.cancelled', { ns: 'editorUi' })),
              {
                code: 'WORKSPACE_BATCH_SKIPPED',
              },
            );
          return;
        }
        if (conflictId.startsWith('metadata-alias:')) {
          const scope = recoveryScopeRef.current;
          if (scope.projectId !== activeProjectId || scope.vfs !== vfs) {
            throw createDisplayError(() =>
              i18n.t('workspaceHost.refreshAfterSwitch', { ns: 'editorUi' }),
            );
          }
          if (!vfs.getSyncDetails)
            throw createDisplayError(() =>
              i18n.t('workspaceHost.cannotCheckCopy', { ns: 'editorUi' }),
            );
          const details = await vfs.getSyncDetails(activeProjectId);
          if (recoveryScopeRef.current !== scope)
            throw createDisplayError(() =>
              i18n.t('workspaceHost.refreshAfterSwitch', { ns: 'editorUi' }),
            );
          const conflict = details.conflicts.find((item) => item.id === conflictId);
          if (!conflict || resolution !== 'accept-remote' || !conflict.localContentMissing) {
            throw createDisplayError(() => i18n.t('workspaceHost.copyChanged', { ns: 'editorUi' }));
          }
          if (tabManager.getTab(conflict.fileId) || dirtyFileIds.has(conflict.fileId)) {
            throw createDisplayError(() =>
              i18n.t('workspaceHost.closeCopyTab', { ns: 'editorUi' }),
            );
          }
          // Empty-alias cleanup archives metadata only. Never save or close an editing session.
        }
        await vfs.resolveConflict(activeProjectId, conflictId, resolution);
        refreshFsTree();
        step = 'readSyncStep';
        await handleRefreshWorkspaceSync();
      } catch (error) {
        notificationsRef.current.error(
          workspaceFailureMessage(
            error,
            step,
            workspaceSyncDetails?.conflicts
              .filter((item) => item.id === conflictId)
              .map((item) => item.fileId),
            'recoveryFailureNext',
          ),
        );
        throw error;
      }
    },
    [
      activeProjectId,
      beginRecovery,
      dirtyFileIds,
      handleRefreshWorkspaceSync,
      handleResolveFileConflict,
      fileEditor,
      refreshFsTree,
      tabManager,
      vfs,
      workspaceFailureMessage,
      workspaceSyncDetails,
    ],
  );

  // Stable refs for save/undo/redo handlers — they may change when
  // file workspace state changes but we only call them inside the handler.
  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;
  const handleUndoRef = useRef(handleUndo);
  handleUndoRef.current = handleUndo;
  const handleRedoRef = useRef(handleRedo);
  handleRedoRef.current = handleRedo;

  const markFileSaving = useCallback((fileId: string, saving: boolean) => {
    setSavingFileIds((current) => {
      const next = new Set(current);
      if (saving) {
        next.add(fileId);
      } else {
        next.delete(fileId);
      }
      if (next.size === current.size && next.has(fileId) === current.has(fileId)) {
        savingFileIdsRef.current = current;
        return current;
      }
      savingFileIdsRef.current = next;
      return next;
    });
  }, []);

  const handleSaveGuarded = useCallback(async () => {
    if (!notifyGenerationLock()) {
      const fileId = activeSavingFileIdRef.current;
      if (fileId && savingFileIdsRef.current.has(fileId)) {
        return;
      }
      const startedAt = Date.now();
      if (fileId) {
        markFileSaving(fileId, true);
      }
      try {
        await handleSaveRef.current();
      } finally {
        if (fileId) {
          const elapsed = Date.now() - startedAt;
          const remaining = Math.max(0, MIN_SAVE_PENDING_MS - elapsed);
          if (remaining > 0) {
            await new Promise((resolve) => setTimeout(resolve, remaining));
          }
          markFileSaving(fileId, false);
        }
      }
    }
  }, [markFileSaving, notifyGenerationLock]);

  const handleUndoGuarded = useCallback(() => {
    if (!notifyGenerationLock()) {
      handleUndoRef.current();
    }
  }, [notifyGenerationLock]);

  const handleRedoGuarded = useCallback(() => {
    if (!notifyGenerationLock()) {
      handleRedoRef.current();
    }
  }, [notifyGenerationLock]);

  const stableExpandedIds = useCallback((nextExpandedIds: string[]) => {
    setFileExplorerExpandedIds((previous) =>
      areStringArraysEqual(previous, nextExpandedIds) ? previous : nextExpandedIds,
    );
  }, []);

  const stableFocusedId = useCallback((nextFocusedId: string | undefined) => {
    setFileExplorerFocusedId((previous) => (previous === nextFocusedId ? previous : nextFocusedId));
  }, []);

  const reloadWorkspace = useCallback(
    async (reload: () => void, beforeReload?: () => void | Promise<void>): Promise<void> => {
      if (appMode !== 'shell' || !vfsInitialized || vfsInitializationFailed || !vfs.getSyncDetails)
        throw createDisplayError(() =>
          i18n.t('workspaceHost.waitForWorkspace', { ns: 'editorUi' }),
        );
      if (projectReplacementBusyRef.current)
        throw createDisplayError(() => i18n.t('workspaceHost.workspaceBusy', { ns: 'editorUi' }));
      const scope = recoveryScopeRef.current;
      const assertClean = () => {
        if (scope !== recoveryScopeRef.current)
          throw createDisplayError(() =>
            i18n.t('workspaceHost.projectChanged', { ns: 'editorUi' }),
          );
        if (
          tabManager
            .getTabs()
            .some(
              (tab) =>
                tab.isDirty ||
                tab.isGenerating ||
                (tab.kind === 'file' && tab.loadState === 'loading'),
            ) ||
          fileEditor.sessions?.getDirtyFileIds?.().length ||
          savingFileIdsRef.current.size ||
          scope.recoveringFileIds.size ||
          workspaceReloadStateRef.current.shellDirty ||
          workspaceReloadStateRef.current.documentDirty
        )
          throw createDisplayError(() =>
            i18n.t('workspaceHost.finishBeforeReload', {
              ns: 'editorUi',
              details: [
                ...new Set([
                  ...tabManager
                    .getTabs()
                    .filter(
                      (tab) =>
                        tab.isDirty ||
                        tab.isGenerating ||
                        (tab.kind === 'file' && tab.loadState === 'loading'),
                    )
                    .map((tab) => (tab.kind === 'file' ? tab.filePath : tab.fileName)),
                  ...(fileEditor.sessions?.getDirtyFileIds?.() ?? []).map(
                    (id) => tabManager.getTab(id)?.fileName ?? id,
                  ),
                  ...savingFileIdsRef.current,
                  ...scope.recoveringFileIds,
                ]),
              ].join('; '),
            }),
          );
      };
      assertClean();
      projectReplacementBusyRef.current = true;
      setProjectReplacementBusy(true);
      setWorkspaceReloadBusy(true);
      try {
        const details = await vfs.getSyncDetails(activeProjectId);
        assertClean();
        const summary = details.summary;
        if (
          details.operations.length ||
          details.conflicts.length ||
          details.fileIssues?.length ||
          summary.pending ||
          summary.syncing ||
          summary.conflicts ||
          summary.failed ||
          summary.recoveryRequired
        )
          throw createDisplayError(() =>
            i18n.t('workspaceHost.resolveBeforeReload', {
              ns: 'editorUi',
              pending: summary.pending,
              syncing: summary.syncing,
              failed: summary.failed,
              conflicts: summary.conflicts,
              recovery: summary.recoveryRequired ?? 0,
              details: [
                ...new Set([
                  ...details.operations.flatMap((operation) => operation.aggregateIds),
                  ...details.conflicts.map((conflict) => conflict.fileId),
                  ...(details.fileIssues ?? []).map((issue) => issue.fileId),
                ]),
              ]
                .map((id) => tabManager.getTab(id)?.fileName ?? id)
                .join('; '),
            }),
          );
        // A clean editor may be blocked on an obsolete or missing generation.
        // Reopening establishes a new editor; never relabel its old requests.
        await beforeReload?.();
        assertClean();
        reload();
      } finally {
        projectReplacementBusyRef.current = false;
        setProjectReplacementBusy(false);
        setWorkspaceReloadBusy(false);
      }
    },
    [
      activeProjectId,
      appMode,
      fileEditor.sessions,
      tabManager,
      vfs,
      vfsInitialized,
      vfsInitializationFailed,
    ],
  );

  const reloadRecoveredWorkspace = useCallback(
    async (backup: WorkspaceSyncRecoveryBackup, reload: () => void): Promise<void> => {
      const scope = recoveryScopeRef.current;
      const changed = () =>
        createDisplayError(() => i18n.t('workspaceHost.sessionsChanged', { ns: 'editorUi' }));
      if (scope.projectId !== activeProjectId || scope.vfs !== vfs) throw changed();
      if (projectReplacementBusyRef.current)
        throw createDisplayError(() => i18n.t('workspaceHost.workspaceBusy', { ns: 'editorUi' }));
      const archived = new Map(backup.files.map((file) => [file.fileId, file.working]));
      const expected = new Map<string, FileContent>();
      const assertArchived = (capture = false) => {
        if (
          scope !== recoveryScopeRef.current ||
          savingFileIdsRef.current.size ||
          scope.recoveringFileIds.size
        )
          throw changed();
        const tabs = tabManager.getTabs();
        const dirty = new Set([
          ...tabs.filter((tab) => tab.isDirty).map((tab) => tab.fileId),
          ...(fileEditor.sessions?.getDirtyFileIds?.() ?? []),
        ]);
        const current = workspaceReloadStateRef.current;
        for (const [isDirty, fileId] of [
          [current.shellDirty, current.currentFileId],
          [current.documentDirty, current.documentFileId],
        ] as const) {
          if (!isDirty) continue;
          if (!fileId) throw changed();
          if (
            capture ||
            !expected.has(fileId) ||
            fileEditor.sessions?.getSession(fileId) ||
            tabManager.getTab(fileId)
          )
            dirty.add(fileId);
        }
        for (const id of dirty) {
          const session = fileEditor.sessions?.getSession(id);
          if (
            !session ||
            archived.get(id) === undefined ||
            !sameFileContent(session.workingContent, archived.get(id)) ||
            (!capture && !sameFileContent(expected.get(id), session.workingContent))
          )
            throw changed();
          if (capture) expected.set(id, structuredClone(session.workingContent));
        }
      };
      // Never clear an editor buffer just because rebuilding the persisted cache succeeded.
      assertArchived(true);
      projectReplacementBusyRef.current = true;
      setProjectReplacementBusy(true);
      try {
        const activeId = tabManager.getActiveTabId();
        const ids = [...expected.keys()].sort(
          (left, right) => Number(left === activeId) - Number(right === activeId),
        );
        for (const fileId of ids) {
          assertArchived();
          const closed = await fileEditor.commands.execute('tab.close', {
            fileId,
            expectedSessionContent: expected.get(fileId),
          });
          if (isRecord(closed) && closed.closed === false) throw changed();
        }
        assertArchived();
        if (tabManager.getActiveTab()?.kind !== 'file')
          await fileEditor.commands.execute('editor.restoreSnapshot', {
            snapshot: { schema: createEmptySchema(), isDirty: false },
          });
        // Commit the clean source state and its effect cleanup before navigation.
        // Independent unload guards (for example unsaved table data) remain installed.
        flushSync(() => setProjectReplacementBusy(false));
        assertArchived();
        reload();
      } finally {
        projectReplacementBusyRef.current = false;
        setProjectReplacementBusy(false);
      }
    },
    [activeProjectId, createEmptySchema, fileEditor.commands, fileEditor.sessions, tabManager, vfs],
  );

  const withProjectReplacement = useCallback(
    async (
      generation: string,
      action: () => Promise<unknown>,
      options?: { signal?: AbortSignal | undefined },
    ): Promise<unknown> => {
      if (!vfsInitialized || vfsInitializationFailed || !vfs.withProjectReplacement)
        throw createDisplayError(() =>
          i18n.t('workspaceHost.freezeUnsupported', { ns: 'editorUi' }),
        );
      if (projectReplacementBusyRef.current)
        throw createDisplayError(() =>
          i18n.t('workspaceHost.replacingProject', { ns: 'editorUi' }),
        );
      const tabs = tabManager.getTabs();
      if (
        tabs.some(
          (tab) =>
            tab.isDirty || tab.isGenerating || (tab.kind === 'file' && tab.loadState === 'loading'),
        ) ||
        fileEditor.sessions?.getDirtyFileIds?.().length ||
        savingFileIdsRef.current.size ||
        (appMode === 'shell' && shellSnapshot.isDirty)
      )
        throw createDisplayError(() =>
          i18n.t('workspaceHost.finishBeforeImport', {
            ns: 'editorUi',
            details: [
              ...new Set([
                ...tabs
                  .filter(
                    (tab) =>
                      tab.isDirty ||
                      tab.isGenerating ||
                      (tab.kind === 'file' && tab.loadState === 'loading'),
                  )
                  .map((tab) => (tab.kind === 'file' ? tab.filePath : tab.fileName)),
                ...(fileEditor.sessions?.getDirtyFileIds?.() ?? []).map(
                  (id) => tabManager.getTab(id)?.fileName ?? id,
                ),
                ...savingFileIdsRef.current,
              ]),
            ].join('; '),
          }),
        );
      projectReplacementBusyRef.current = true;
      setProjectReplacementBusy(true);
      try {
        return await vfs.withProjectReplacement(
          activeProjectId,
          generation,
          action,
          async () => {
            // Keep the version workbench and its receipt visible; clean resource
            // tabs are closed because every cached body/history belongs to the old epoch.
            const openFiles = tabManager.getTabs().filter((tab) => tab.kind === 'file');
            const activeId = tabManager.getActiveTabId();
            openFiles.sort(
              (left, right) => Number(left.fileId === activeId) - Number(right.fileId === activeId),
            );
            for (const tab of openFiles) {
              const closed = await fileEditor.commands.execute('tab.close', {
                fileId: tab.fileId,
                expectedSessionContent: fileEditor.sessions?.getSession(tab.fileId)
                  ?.persistedContent,
              });
              if (isRecord(closed) && closed.closed === false)
                throw createDisplayError(() =>
                  i18n.t('workspaceHost.sessionsChanged', { ns: 'editorUi' }),
                );
            }
            await fileEditor.commands.execute('editor.restoreSnapshot', {
              snapshot: { schema: createEmptySchema(), isDirty: false },
            });
            setRendererContentVersion((value) => value + 1);
            refreshFsTree();
          },
          options,
        );
      } finally {
        projectReplacementBusyRef.current = false;
        setProjectReplacementBusy(false);
      }
    },
    [
      activeProjectId,
      appMode,
      createEmptySchema,
      fileEditor.commands,
      fileEditor.sessions,
      refreshFsTree,
      shellSnapshot.isDirty,
      tabManager,
      vfs,
      vfsInitialized,
      vfsInitializationFailed,
    ],
  );

  return {
    vfs,
    tabManager,
    vfsInitialized,
    vfsInitializationFailed,
    fsTree,
    recycleBinFiles,
    recycleBinLoading,
    recycleBinError: recycleBinError?.message(),
    recycleBinSupported,
    fileExplorerExpandedIds,
    fileExplorerFocusedId,
    setFileExplorerExpandedIds,
    setFileExplorerFocusedId,
    handleExpandedIdsChange: stableExpandedIds,
    handleFocusedIdChange: stableFocusedId,
    tabSnapshot,
    dirtyFileIds,
    savingFileIds,
    rendererContentVersion,
    activeFileName,
    filesPrimaryPanelOptions,
    isDirty,
    canUndo,
    canRedo,
    fileExplorerStatusText,
    shellGenerationLock,
    shellGenerationReason,
    notifyGenerationLock,
    withProjectReplacement,
    reloadWorkspace,
    reloadRecoveredWorkspace,
    filesystemService,
    handleSaveGuarded,
    handleUndoGuarded,
    handleRedoGuarded,
    ensureCurrentShellTab,
    refreshFsTree,
    handleActivateTab,
    handleCloseTab,
    handleCloseOtherTabs,
    handleCloseRightTabs,
    handleCloseAllTabs,
    handleCloseSavedTabs,
    handleMoveTab,
    handlePinTab,
    handleRevealNodeInExplorer,
    handleOpenFileFromTree,
    handleCreateFile,
    handleCreateDirectory,
    handleDeleteNode,
    handleDeleteNodes,
    handleRefreshRecycleBin,
    handleRestoreRecycleFiles,
    handleDeleteRecycleFiles,
    handleClearRecycleBin,
    handleRenameNode,
    handleMoveNode,
    handleCopyNode,
    sharedFileTreeSyncSupported,
    fileRecoveryWorkspaceId: activeProjectId,
    fileRecoveryApplicationName: activeProjectName,
    handleInspectRemoteFiles,
    handleRecoverRemoteFiles,
    handleReadLocalConflictFile,
    sharedFileTreeInspection,
    sharedFileTreeInspectionLoading,
    sharedFileTreeInspectionError: sharedFileTreeInspectionError?.message(),
    handleInspectSharedFileTree,
    handleSyncSharedFileTree,
    workspaceSyncDetails,
    workspaceSyncLoading,
    workspaceSyncError: workspaceSyncError?.message(),
    handleRefreshWorkspaceSync,
    handleRetrySyncOperation,
    handleRetryWorkspaceSync,
    syncRecoveryOpen,
    syncRecoveryFileId,
    syncRecoveryMode,
    handleOpenSyncRecovery,
    handleCloseSyncRecovery,
    handleResolveFileConflict,
    handleResolveFileConflicts,
    handleDiscardSyncOperation,
    handleResolveWorkspaceConflict,
  };
}
