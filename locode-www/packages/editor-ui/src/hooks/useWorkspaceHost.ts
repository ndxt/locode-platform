import {
  buildFSTree,
  resolveFileIdentity,
  cloneSchema,
  EDITOR_UNSAVED_TAB_REASON,
  EDITOR_UNSAVED_SESSION_REASON,
  exportPageApiProjectZip,
  hasSchemaContent,
  importPageApiProjectZip,
  isPageSchemaFileType,
  isFileTabUnavailable,
  previewImportPageApiProjectZip,
  type DeleteNodesResult,
  type EditorEventMap,
  type EditorStateSnapshot,
  type FileType,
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
  type ChangeEvent,
  type Dispatch,
  type SetStateAction,
} from 'react';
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
  return error instanceof Error && error.message ? error.message : 'unknown error';
}

function isCommandNotFoundError(error: unknown): boolean {
  return error instanceof Error && /command not found/i.test(error.message);
}

function getSharedFileTreeSyncModeLabel(mode: SharedFileTreeSyncMode): string {
  if (mode === 'pullManifest') {
    return '从 Manifest 同步';
  }
  if (mode === 'pushLocal') {
    return '同步到 Manifest';
  }
  return '合并同步';
}

function formatSharedFileTreeSyncSuccessMessage(
  mode: SharedFileTreeSyncMode,
  result: SharedFileTreeSyncResult,
): string {
  const label = getSharedFileTreeSyncModeLabel(mode);
  const changedFileCount = result.changedFileIds.length;
  const skippedFileCount = result.skippedFileIds.length;
  if (!result.localChanged && !result.manifestChanged && skippedFileCount === 0) {
    return `${label}完成：未发现差异`;
  }
  const localChangeText = result.localChanged
    ? changedFileCount > 0
      ? `本地更新 ${changedFileCount} 项`
      : '本地已更新'
    : '本地无变化';
  const parts = [localChangeText, result.manifestChanged ? 'Manifest 已更新' : 'Manifest 无变化'];
  if (skippedFileCount > 0) {
    parts.push(`跳过 ${skippedFileCount} 项`);
  }
  return `${label}完成：${parts.join('，')}`;
}

function isRecycleFileType(value: unknown): value is RecycleFileMetadata['fileType'] {
  return (
    value === 'page' ||
    value === 'api' ||
    value === 'flow' ||
    value === 'md' ||
    value === 'db' ||
    value === 'ontology' ||
    value === 'document'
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
      !isRecycleFileType(item.fileType)
    ) {
      return [];
    }
    return [
      {
        id: item.id,
        name: item.name,
        fileType: item.fileType,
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
      ...(node.fileType ? { fileType: node.fileType } : {}),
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
const PROJECT_ZIP_FILE_TYPES = new Set<FileType>([
  'page',
  'mobile',
  'api',
  'md',
  'react-page',
  'react-page-module',
]);

function formatMessageTemplate(template: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce(
    (message, [key, value]) => message.replaceAll(`{{${key}}}`, String(value)),
    template,
  );
}

function formatZipTimestamp(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

function sanitizeProjectZipFileNamePrefix(value: string | undefined): string {
  const normalized =
    value
      ?.trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .split('')
      .map((char) => (char.charCodeAt(0) < 32 ? '-' : char))
      .join('')
      .replace(/\s+/g, '-') ?? '';
  return normalized.replace(/^[.]+|[.]+$/g, '') || 'locode-pages-apis-docs';
}

function downloadProjectZip(bytes: Uint8Array, filename: string): void {
  const payload = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([payload], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export class WorkspaceHostImportValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceHostImportValidationError';
  }
}

export interface WorkspaceHostJsonImportHandlerArgs {
  parsedContent: unknown;
  fileId: string;
  fileType: Exclude<FileType, 'page' | 'mobile'>;
}

export type WorkspaceHostJsonImportHandler = (
  args: WorkspaceHostJsonImportHandlerArgs,
) => unknown | Promise<unknown>;

export type WorkspaceHostJsonImportHandlers = Partial<
  Record<Exclude<FileType, 'page' | 'mobile'>, WorkspaceHostJsonImportHandler>
>;

export interface WorkspaceHostMessages {
  promptEnterFileName: string;
  promptConfirmClose: string;
  toolbarUntitled: string;
  importInvalidJSON: string;
  importMissingBody: string;
  importSuccess: string;
  importReadError: string;
  projectExportSuccess: string;
  projectExportFailed: string;
  projectImportOverwriteConfirm: string;
  projectImportSuccess: string;
  projectImportFailed: string;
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
  fileType?: string | undefined;
  docType?: string | undefined;
  remoteId?: string | undefined;
}

export interface WorkspaceHostDialogs {
  promptFileName?: (defaultName: string) => string | null | Promise<string | null>;
  confirmClose?: (message: string) => boolean | Promise<boolean>;
  confirmProjectImportOverwrite?: (message: string) => boolean | Promise<boolean>;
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
  withProjectReplacement: (generation: string, action: () => Promise<unknown>) => Promise<unknown>;
  reloadWorkspace: (reload: () => void, beforeReload?: () => void) => Promise<void>;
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
    fileType: string,
    content?: Record<string, unknown>,
    docType?: string,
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
  handleOpenSyncRecovery: (fileId?: string) => void;
  handleCloseSyncRecovery: () => void;
  handleResolveFileConflict: (
    fileId: string,
    resolution: 'keep-local' | 'accept-remote' | 'accept-deletion',
    localContent?: FileContent | ((content: FileContent) => FileContent),
    expectedRemoteRevisions?: WorkspaceSyncRecoveryOptions['expectedRemoteRevisions'],
  ) => Promise<boolean>;
  handleResolveFileConflicts: (
    fileIds: string[],
    resolution: 'keep-local' | 'accept-remote' | 'accept-deletion',
  ) => Promise<WorkspaceRecoveryBatchResult>;
  handleDiscardSyncOperation: (operationId: string) => Promise<void>;
  handleResolveWorkspaceConflict: (
    conflictId: string,
    resolution: 'keep-local' | 'accept-remote',
    options?: WorkspaceConflictResolutionOptions,
  ) => Promise<void>;
  handleImportJSONFile: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  handleExportProjectZip: () => Promise<void>;
  handleImportProjectZip: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
}

export interface UseWorkspaceHostOptions {
  appMode: 'shell' | 'scenarios';
  activeProjectId: string;
  activeProjectName?: string | undefined;
  activeScenarioSnapshot: EditorStateSnapshot;
  consumePendingMigration: () => { sourceProjectId: string; targetProjectId: string } | null;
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
  jsonImportHandlers?: WorkspaceHostJsonImportHandlers | undefined;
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
        fileType: FileType;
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
  consumePendingMigration,
  fileEditor,
  shellSnapshot,
  tabManager,
  vfs,
  createEmptySchema,
  messages,
  dialogs,
  notifications,
  jsonImportHandlers,
  hostCommands,
  activeDocument,
}: UseWorkspaceHostOptions): WorkspaceHostState {
  const [syncRecoveryOpen, setSyncRecoveryOpen] = useState(false);
  const [syncRecoveryFileId, setSyncRecoveryFileId] = useState<string>();
  const handleOpenSyncRecovery = useCallback((fileId?: string) => {
    setSyncRecoveryFileId(fileId);
    setSyncRecoveryOpen(true);
  }, []);
  const handleCloseSyncRecovery = useCallback(() => setSyncRecoveryOpen(false), []);
  useEffect(() => {
    setSyncRecoveryOpen(false);
    setSyncRecoveryFileId(undefined);
  }, [activeProjectId, vfs]);
  const tabSnapshot = useTabManager(tabManager);
  const recoveryScopeRef = useRef({
    projectId: activeProjectId,
    vfs,
    recoveringFileIds: new Set<string>(),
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
  }
  useEffect(() => {
    const scope = recoveryScopeRef.current;
    return () => {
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
  const [sharedFileTreeInspection, setSharedFileTreeInspection] = useState<
    SharedFileTreeInspectionResult | undefined
  >();
  const [sharedFileTreeInspectionLoading, setSharedFileTreeInspectionLoading] = useState(false);
  const [sharedFileTreeInspectionError, setSharedFileTreeInspectionError] = useState<
    string | undefined
  >();
  const [workspaceSyncDetails, setWorkspaceSyncDetails] = useState<
    WorkspaceSyncDetails | undefined
  >();
  const [workspaceSyncLoading, setWorkspaceSyncLoading] = useState(false);
  const [workspaceSyncError, setWorkspaceSyncError] = useState<string | undefined>();
  const workspaceSyncGenerationRef = useRef(0);
  const workspaceSyncInFlightRef = useRef<Promise<WorkspaceSyncDetails | undefined> | undefined>(
    undefined,
  );
  const workspaceSyncRefreshQueuedRef = useRef(false);
  const refreshWorkspaceSyncRef = useRef<
    (() => Promise<WorkspaceSyncDetails | undefined>) | undefined
  >(undefined);
  const [recycleBinFiles, setRecycleBinFiles] = useState<RecycleFileMetadata[]>([]);
  const [recycleBinLoading, setRecycleBinLoading] = useState(false);
  const [recycleBinError, setRecycleBinError] = useState<string | undefined>();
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
    shellDirty: shellSnapshot.isDirty,
    documentDirty: activeDocument?.state.isDirty === true,
  });
  workspaceReloadStateRef.current = {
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
          ? '文件正在生成，已跳过'
          : tab.isDirty || fileEditor.sessions?.getSession(tab.fileId)?.dirty
            ? EDITOR_UNSAVED_TAB_REASON
            : tab.kind === 'file' && tab.loadState === 'loading'
              ? '文件正在加载，已跳过'
              : undefined;
        if (reason) {
          result[tab.fileId] = reason;
          if (tab.kind === 'file' && tab.openedFromFileId) result[tab.openedFromFileId] = reason;
        }
      }
      for (const id of fileEditor.sessions?.getDirtyFileIds?.() ?? [])
        result[id] = EDITOR_UNSAVED_SESSION_REASON;
      for (const id of savingFileIdsRef.current) result[id] = '文件正在保存，已跳过';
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
      .then(async () => {
        if (vfsInitializationGenerationRef.current !== generation) {
          return;
        }
        const migration = consumePendingMigration();
        if (migration && vfs.hasFiles && vfs.copyProject) {
          try {
            const targetHasFiles = await vfs.hasFiles(migration.targetProjectId);
            if (!targetHasFiles) {
              const sourceHasFiles = await vfs.hasFiles(migration.sourceProjectId);
              if (sourceHasFiles) {
                await vfs.copyProject(migration.sourceProjectId, migration.targetProjectId);
              }
            }
          } catch {
            // Non-critical migration failure.
          }
        }
        if (vfsInitializationGenerationRef.current === generation) {
          setVfsInitialized(true);
        }
      })
      .catch((error) => {
        if (vfsInitializationGenerationRef.current === generation) {
          setVfsInitializationFailed(true);
          notificationsRef.current.error(`文件同步初始化失败: ${getErrorMessage(error)}`);
        }
      });
    return () => {
      if (vfsInitializationGenerationRef.current === generation) {
        vfsInitializationGenerationRef.current += 1;
      }
    };
  }, [activeProjectId, consumePendingMigration, vfs]);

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
            notificationsRef.current.error(`文件树刷新失败: ${getErrorMessage(error)}`);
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
            setRecycleBinError(message);
            notificationsRef.current.error(`回收站刷新失败: ${message}`);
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
          setWorkspaceSyncDetails(details);
        }
        return details;
      })
      .catch((error) => {
        if (workspaceSyncGenerationRef.current === generation) {
          setWorkspaceSyncError(getErrorMessage(error));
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
  }, [activeProjectId, vfs, vfsInitialized]);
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
          const expectedSessionRevision = session?.revision;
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
              loadError: '资源已不存在或已移入回收站；本地内容已保留',
              readOnlyReason: '资源已不存在或已移入回收站，请另存副本',
            });
            return;
          }
          await fileEditor.commands.execute('tab.reloadFromVfs', {
            fileId,
            ...(node ? { source: 'external' } : {}),
            ...(expectedSessionRevision !== undefined ? { expectedSessionRevision } : {}),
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
    return fileEditor.eventBus?.on?.('file:externalConflict', ({ fileId, message }) => {
      if (recoveryScopeRef.current.recoveringFileIds.has(fileId)) return;
      notificationsRef.current.warning(message);
      handleOpenSyncRecovery(fileId);
    });
  }, [fileEditor.eventBus, handleOpenSyncRecovery]);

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
      activeFileType:
        appMode === 'shell'
          ? tabSnapshot.tabs.find(
              (tab): tab is Extract<(typeof tabSnapshot.tabs)[number], { kind: 'file' }> =>
                tab.fileId === tabSnapshot.activeTabId && tab.kind === 'file',
            )?.fileType
          : undefined,
      schemaName: (appMode === 'shell' ? shellSnapshot.schema : activeScenarioSnapshot.schema).name,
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
    ? '正在检查工作区同步状态，请等待重新加载完成。'
    : projectReplacementBusy
      ? '正在替换项目工作区，请等待操作回执与目录刷新完成。'
      : isFileTabUnavailable(activeShellTab)
        ? '文件内容尚未加载完成，请加载成功后操作。'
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
  // handleRedoGuarded, and handleImportJSONFile. Without this, any change
  // to notifications/shellGenerationLock cascades into ALL those callbacks.
  const shellGenerationLockRef = useRef(shellGenerationLock);
  shellGenerationLockRef.current = shellGenerationLock;
  const shellGenerationReasonRef = useRef(shellGenerationReason);
  shellGenerationReasonRef.current = shellGenerationReason;
  const jsonImportHandlersRef = useRef(jsonImportHandlers);
  jsonImportHandlersRef.current = jsonImportHandlers;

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
      fileType: 'page',
      content: schema,
    })) as { id?: string } | undefined;
    if (!createdNode?.id) {
      throw new Error('Failed to materialize current shell page as a tab');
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
    return {
      listTree: async () => cloneFsTree(fsTreeRef.current),
      createFile: async (
        name: string,
        fileType: string,
        content: Record<string, unknown> | string,
        parentId?: string,
        options?: { id?: string | undefined; suppressFileTreeRefresh?: boolean | undefined },
      ) => {
        const node = await vfs.createFile(
          activeProjectId,
          parentId ?? null,
          name,
          fileType as FileType,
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
          throw new Error(
            (result.failures as DeleteNodesResult['failures'])
              .map((failure) => failure.message)
              .join('; '),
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
              (node.fileType === type ||
                node.name.endsWith(`.${type}.json`) ||
                node.id?.endsWith(`.${type}.json`) ||
                node.path?.endsWith(`.${type}.json`))
            ) {
              options.push({
                label: node.name,
                path: `${type === 'api' ? 'gateway' : type}.${node.id}`,
                filePath: node.path,
                fileName: node.name,
                fileType: node.fileType ?? type,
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
    fsTree,
    refreshFsTree,
    setFsTreeSnapshot,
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
      const isTableDesignNode =
        node?.fileType === 'db' && (node.docType === undefined || node.docType === 'tableDesign');
      return fileEditor.commands
        .execute('tab.open', {
          fileId,
          ...(options?.activate !== undefined ? { activate: options.activate } : {}),
          ...(node?.fileName ? { fileName: node.fileName } : {}),
          ...(node?.filePath ? { filePath: node.filePath } : {}),
          ...(node?.fileType ? { fileType: node.fileType } : {}),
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
                    throw new Error('设计文档内容为空或格式不受支持，无法打开。');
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
    (
      parentId: string | null,
      name: string,
      fileType: string,
      content?: Record<string, unknown>,
      docType?: string,
    ) => {
      if (fileType === 'db') {
        const createPlainDbFile = () => {
          void fileEditor.commands
            .execute('fs.createFile', {
              parentId,
              name,
              fileType,
              ...(content ? { content } : {}),
              ...(docType ? { docType } : {}),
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
          fileType,
          ...(content ? { content } : {}),
          ...(docType ? { docType } : {}),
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
            .map((failure) => `${failure.nodeId}: ${failure.message}`)
            .join('；');
          const remaining = result.failures.length - 3;
          notificationsRef.current.warning(
            `批量删除完成：成功 ${result.deletedNodeIds.length} 项，失败 ${result.failures.length} 项。${details}${remaining > 0 ? `；另有 ${remaining} 项失败` : ''}`,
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
        throw new Error('当前工作区暂不支持找回后台文件，请确认后台版本或连接后重试。');
      }
      return vfs.inspectRemoteFileRecovery(activeProjectId, { parentId, scope: 'consistency' });
    },
    [activeProjectId, vfs, vfsInitialized],
  );

  const handleReadLocalConflictFile = useCallback(
    async (conflictId: string): Promise<FileContent> => {
      if (!vfsInitialized || !vfs.getSyncDetails || !conflictId.startsWith('metadata-alias:')) {
        throw new Error('当前本地副本不可读取，请刷新同步状态。');
      }
      const scope = recoveryScopeRef.current;
      if (scope.projectId !== activeProjectId || scope.vfs !== vfs)
        throw new Error('工作区已切换。');
      const details = await vfs.getSyncDetails(activeProjectId);
      if (recoveryScopeRef.current !== scope) throw new Error('工作区已切换。');
      const conflict = details.conflicts.find((item) => item.id === conflictId);
      if (!conflict || conflict.localContentMissing)
        throw new Error('本地副本内容已丢失，无法读取。');
      // The synced VFS explicitly forbids remote fallback for metadata-alias copies.
      return vfs.readFile(activeProjectId, conflict.fileId);
    },
    [activeProjectId, vfs, vfsInitialized],
  );

  const handleRecoverRemoteFiles = useCallback(
    async (request: RemoteFileRecoveryRequest): Promise<RemoteFileRecoveryResult> => {
      if (!vfsInitialized || !vfs.recoverRemoteFiles) {
        throw new Error('当前工作区暂不支持找回后台文件，请确认后台版本或连接后重试。');
      }
      const scope = recoveryScopeRef.current;
      if (scope.projectId !== activeProjectId || scope.vfs !== vfs) {
        throw new Error('工作区已切换，请重新检查当前应用。');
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
      const message = getErrorMessage(error);
      setSharedFileTreeInspectionError(message);
      throw error;
    } finally {
      setSharedFileTreeInspectionLoading(false);
    }
  }, [activeProjectId, vfs, vfsInitialized]);

  const handleSyncSharedFileTree = useCallback(
    async (mode: SharedFileTreeSyncMode): Promise<void> => {
      if (!vfs.syncSharedFileTree) {
        const error = new Error('VFS shared file tree sync is not supported');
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
            `${getSharedFileTreeSyncModeLabel(mode)}尚未全部完成：待同步 ${remaining.pending}，同步中 ${remaining.syncing}，失败 ${remaining.failed}，冲突 ${remaining.conflicts}。${remaining.reason ?? '请查看同步详情，本地内容已保留。'}`,
          );
        } else
          notificationsRef.current.success(formatSharedFileTreeSyncSuccessMessage(mode, result));
      } catch (error) {
        notificationsRef.current.error(`Manifest 同步失败: ${getErrorMessage(error)}`);
        throw error;
      }
    },
    [fileEditor.commands, handleInspectSharedFileTree, refreshFsTree, refreshRecycleBin, vfs],
  );

  const handleRetryWorkspaceSync = useCallback(async () => {
    if (!vfs.retryWorkspaceSync) throw new Error('当前工作区不支持重新连接同步');
    try {
      await vfs.retryWorkspaceSync(activeProjectId);
    } finally {
      await handleRefreshWorkspaceSync();
    }
  }, [activeProjectId, vfs, handleRefreshWorkspaceSync]);

  const beginRecovery = useCallback((fileIds: string[]) => {
    const { recoveringFileIds } = recoveryScopeRef.current;
    if (fileIds.some((id) => recoveringFileIds.has(id)))
      throw new Error('文件正在恢复，请等待处理完成');
    fileIds.forEach((id) => recoveringFileIds.add(id));
    return () => fileIds.forEach((id) => recoveringFileIds.delete(id));
  }, []);

  const handleResolveFileConflict = useCallback(
    async (
      fileId: string,
      resolution: 'keep-local' | 'accept-remote' | 'accept-deletion',
      localContent?: FileContent | ((content: FileContent) => FileContent),
      expectedRemoteRevisions?: WorkspaceSyncRecoveryOptions['expectedRemoteRevisions'],
    ): Promise<boolean> => {
      const scope = recoveryScopeRef.current;
      if (scope.projectId !== activeProjectId || scope.vfs !== vfs)
        throw new Error('工作区已切换，请重新打开恢复面板');
      const resolved = await recoverWorkspaceFile({
        beginRecovery,
        vfs,
        projectId: activeProjectId,
        fileId,
        resolution,
        editor: fileEditor,
        localContent,
        expectedRemoteRevisions,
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
            throw new Error('文件正在编辑、生成或保存，请完成或撤销修改后再清理');
        },
        assertScope: () => {
          if (recoveryScopeRef.current !== scope)
            throw new Error('工作区已切换，请重新打开恢复面板');
        },
        confirm: async (message) =>
          (await dialogs?.confirmClose?.(message)) ?? window.confirm(message),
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
    async (fileIds: string[], resolution: 'keep-local' | 'accept-remote' | 'accept-deletion') => {
      const scope = recoveryScopeRef.current;
      const assertScope = () => {
        if (
          recoveryScopeRef.current !== scope ||
          scope.projectId !== activeProjectId ||
          scope.vfs !== vfs
        )
          throw new Error('工作区已切换，请重新打开恢复面板');
      };
      try {
        return await recoverWorkspaceFiles({
          beginRecovery,
          vfs,
          projectId: activeProjectId,
          fileIds,
          resolution,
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
              throw Object.assign(new Error('文件正在编辑、生成或保存，请稍后单独处理'), {
                code: 'WORKSPACE_BATCH_SKIPPED',
              });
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
      if (!vfs.retrySyncOperation) throw new Error('VFS sync retry is not supported');
      try {
        await vfs.retrySyncOperation(activeProjectId, operationId);
        await handleRefreshWorkspaceSync();
      } catch (error) {
        notificationsRef.current.error(`重试同步失败: ${getErrorMessage(error)}`);
        throw error;
      }
    },
    [activeProjectId, handleRefreshWorkspaceSync, vfs],
  );

  const handleDiscardSyncOperation = useCallback(
    async (operationId: string): Promise<void> => {
      if (!vfs.discardSyncOperation) throw new Error('VFS sync discard is not supported');
      try {
        await vfs.discardSyncOperation(activeProjectId, operationId);
        await handleRefreshWorkspaceSync();
      } catch (error) {
        notificationsRef.current.error(`放弃同步任务失败: ${getErrorMessage(error)}`);
        throw error;
      }
    },
    [activeProjectId, handleRefreshWorkspaceSync, vfs],
  );

  const handleResolveWorkspaceConflict = useCallback(
    async (
      conflictId: string,
      resolution: 'keep-local' | 'accept-remote',
      options?: WorkspaceConflictResolutionOptions,
    ): Promise<void> => {
      if (!vfs.resolveConflict) throw new Error('VFS conflict resolution is not supported');
      try {
        const scope = recoveryScopeRef.current;
        const assertScope = () => {
          if (
            recoveryScopeRef.current !== scope ||
            scope.projectId !== activeProjectId ||
            scope.vfs !== vfs
          )
            throw new Error('工作区已切换，请刷新同步状态');
        };
        assertScope();
        const details = await vfs.getSyncDetails?.(activeProjectId);
        assertScope();
        const targetConflict = details?.conflicts.find((item) => item.id === conflictId);
        if (options) {
          if (!targetConflict)
            throw Object.assign(new Error('冲突已处理或状态已变化，请刷新查看'), {
              code: 'WORKSPACE_BATCH_SKIPPED',
            });
          if (conflictId.startsWith('metadata-alias:'))
            throw Object.assign(new Error('旧身份副本须单独核对处理'), {
              code: 'WORKSPACE_BATCH_SKIPPED',
            });
          if (!vfs.resolveFileConflict) throw new Error('当前工作区不支持安全批量处理');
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
                  throw Object.assign(new Error('文件正在编辑、生成或保存，请稍后单独处理'), {
                    code: 'WORKSPACE_BATCH_SKIPPED',
                  });
              },
            },
          });
          assertScope();
          refreshFsTree();
          await handleRefreshWorkspaceSync();
          return;
        }
        if (
          vfs.resolveFileConflict &&
          targetConflict &&
          (!conflictId.startsWith('metadata-alias:') || !targetConflict.localContentMissing)
        ) {
          if (!(await handleResolveFileConflict(targetConflict.fileId, resolution)))
            throw Object.assign(new Error('已取消处理'), { code: 'WORKSPACE_BATCH_SKIPPED' });
          return;
        }
        if (conflictId.startsWith('metadata-alias:')) {
          const scope = recoveryScopeRef.current;
          if (scope.projectId !== activeProjectId || scope.vfs !== vfs) {
            throw new Error('工作区已切换，请刷新同步状态。');
          }
          if (!vfs.getSyncDetails) throw new Error('无法核对本地副本，请刷新同步状态。');
          const details = await vfs.getSyncDetails(activeProjectId);
          if (recoveryScopeRef.current !== scope) throw new Error('工作区已切换，请刷新同步状态。');
          const conflict = details.conflicts.find((item) => item.id === conflictId);
          if (!conflict || resolution !== 'accept-remote' || !conflict.localContentMissing) {
            throw new Error('本地副本状态已变化，请刷新同步状态后查看，不能清理提示。');
          }
          if (tabManager.getTab(conflict.fileId) || dirtyFileIds.has(conflict.fileId)) {
            throw new Error('该旧副本仍在编辑器中打开，请先关闭对应标签页，再清理空副本提示。');
          }
          // Empty-alias cleanup archives metadata only. Never save or close an editing session.
        }
        await vfs.resolveConflict(activeProjectId, conflictId, resolution);
        refreshFsTree();
        await handleRefreshWorkspaceSync();
      } catch (error) {
        notificationsRef.current.error(`处理同步冲突失败: ${getErrorMessage(error)}`);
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
    ],
  );

  // tabSnapshot is read via ref so handleImportJSONFile doesn't cascade
  const tabSnapshotRef = useRef(tabSnapshot);
  tabSnapshotRef.current = tabSnapshot;

  const handleImportJSONFile = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) {
        return;
      }

      const input = event.target;
      input.value = '';

      try {
        if (notifyGenerationLock()) {
          return;
        }
        const text = await file.text();
        let parsedContent: unknown;

        try {
          parsedContent = JSON.parse(text);
        } catch {
          notificationsRef.current.error(messagesRef.current.importInvalidJSON);
          return;
        }

        const snap = tabSnapshotRef.current;
        const activeTab = snap.tabs.find((tab) => tab.fileId === snap.activeTabId);

        if (activeTab?.kind === 'file' && !isPageSchemaFileType(activeTab.fileType)) {
          const importHandler = jsonImportHandlersRef.current?.[activeTab.fileType];
          if (!importHandler) {
            notificationsRef.current.error(messagesRef.current.importInvalidJSON);
            return;
          }

          try {
            const schema = await importHandler({
              parsedContent,
              fileId: activeTab.fileId,
              fileType: activeTab.fileType,
            });

            await fileEditor.commands.execute('tab.syncState', {
              fileId: activeTab.fileId,
              schema,
              isDirty: true,
            });
            setRendererContentVersion((version) => version + 1);
            notificationsRef.current.success(messagesRef.current.importSuccess);
            return;
          } catch (error) {
            if (error instanceof WorkspaceHostImportValidationError) {
              notificationsRef.current.error(error.message);
              return;
            }
            throw error;
          }
        }

        const schema = parsedContent as PageSchema;
        if (!isRecord(schema) || !('body' in schema)) {
          notificationsRef.current.error(messagesRef.current.importMissingBody);
          return;
        }

        const currentFileId =
          activeTab?.kind === 'file' && isPageSchemaFileType(activeTab.fileType)
            ? activeTab.fileId
            : shellSnapshot.currentFileId;

        await fileEditor.commands.execute('editor.restoreSnapshot', {
          snapshot: {
            schema,
            isDirty: true,
            ...(currentFileId ? { currentFileId } : {}),
          },
        });

        notificationsRef.current.success(messagesRef.current.importSuccess);
      } catch {
        notificationsRef.current.error(messagesRef.current.importReadError);
      }
    },
    [fileEditor.commands, notifyGenerationLock, shellSnapshot.currentFileId],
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

  const saveDirtyPageApiTabs = useCallback(async () => {
    const dirtyTabs = tabManager
      .getTabs()
      .filter(
        (tab) => tab.kind === 'file' && tab.isDirty && PROJECT_ZIP_FILE_TYPES.has(tab.fileType),
      );

    for (const tab of dirtyTabs) {
      markFileSaving(tab.fileId, true);
      try {
        await fileEditor.commands.execute('tab.saveFile', {
          fileId: tab.fileId,
          source: 'manual',
        });
      } finally {
        markFileSaving(tab.fileId, false);
      }
    }
  }, [fileEditor.commands, markFileSaving, tabManager]);

  const handleExportProjectZip = useCallback(async () => {
    try {
      if (notifyGenerationLock()) {
        return;
      }
      await saveDirtyPageApiTabs();
      const bytes = await exportPageApiProjectZip(vfs, activeProjectId);
      const filenamePrefix = sanitizeProjectZipFileNamePrefix(activeProjectName);
      downloadProjectZip(bytes, `${filenamePrefix}-${formatZipTimestamp()}.zip`);
      notificationsRef.current.success(messagesRef.current.projectExportSuccess);
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : 'unknown error';
      notificationsRef.current.error(
        formatMessageTemplate(messagesRef.current.projectExportFailed, { message }),
      );
    }
  }, [activeProjectId, activeProjectName, notifyGenerationLock, saveDirtyPageApiTabs, vfs]);

  const confirmProjectImportOverwrite = useCallback(async (message: string): Promise<boolean> => {
    const dialog = dialogsRef.current;
    if (dialog?.confirmProjectImportOverwrite) {
      return await dialog.confirmProjectImportOverwrite(message);
    }
    if (dialog?.confirmClose) {
      return await dialog.confirmClose(message);
    }
    return window.confirm(message);
  }, []);

  const handleImportProjectZip = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) {
        return;
      }

      const input = event.target;
      input.value = '';

      try {
        if (notifyGenerationLock()) {
          return;
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const preview = await previewImportPageApiProjectZip(vfs, activeProjectId, bytes);
        if (preview.blockingConflicts.length > 0) {
          const first = preview.blockingConflicts[0]!;
          notificationsRef.current.error(
            formatMessageTemplate(messagesRef.current.projectImportFailed, {
              message:
                first.reason === 'id-used-by-other-path'
                  ? `文件 ID 已被其他路径占用: ${first.fileId ?? ''}`
                  : `路径冲突: ${first.path}`,
            }),
          );
          return;
        }

        if (preview.conflicts.length > 0) {
          const confirmed = await confirmProjectImportOverwrite(
            formatMessageTemplate(messagesRef.current.projectImportOverwriteConfirm, {
              count: preview.conflicts.length,
            }),
          );
          if (!confirmed) {
            return;
          }
        }

        const result = await importPageApiProjectZip(vfs, activeProjectId, bytes, {
          overwriteExisting: true,
        });
        refreshFsTree();
        for (const node of result.updated) {
          if (tabManager.getTab(node.id)) {
            await fileEditor.commands.execute('tab.reloadFromVfs', {
              fileId: node.id,
              force: true,
              source: 'external',
            });
          }
        }
        notificationsRef.current.success(
          formatMessageTemplate(messagesRef.current.projectImportSuccess, {
            created: result.created.length,
            updated: result.updated.length,
          }),
        );
      } catch (error) {
        const message = error instanceof Error && error.message ? error.message : 'unknown error';
        notificationsRef.current.error(
          formatMessageTemplate(messagesRef.current.projectImportFailed, { message }),
        );
      }
    },
    [
      activeProjectId,
      confirmProjectImportOverwrite,
      fileEditor.commands,
      notifyGenerationLock,
      refreshFsTree,
      tabManager,
      vfs,
    ],
  );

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
    async (reload: () => void, beforeReload?: () => void): Promise<void> => {
      if (appMode !== 'shell' || !vfsInitialized || vfsInitializationFailed || !vfs.getSyncDetails)
        throw new Error('当前工作区尚不能核对同步状态，请等待加载完成后重试');
      if (projectReplacementBusyRef.current) throw new Error('项目工作区正在处理，请稍后重试');
      const scope = recoveryScopeRef.current;
      const assertClean = () => {
        if (scope !== recoveryScopeRef.current) throw new Error('当前项目已切换，请在新工作区操作');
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
          throw new Error('工作区存在未保存或正在处理的内容，请先保存并完成处理后重新加载');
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
          throw new Error(
            '工作区存在待同步、冲突或待恢复内容，请先在文件面板处理同步问题后重新加载',
          );
        // A clean editor may be blocked on an obsolete or missing generation.
        // Reopening establishes a new editor; never relabel its old requests.
        beforeReload?.();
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

  const withProjectReplacement = useCallback(
    async (generation: string, action: () => Promise<unknown>): Promise<unknown> => {
      if (!vfsInitialized || vfsInitializationFailed || !vfs.withProjectReplacement)
        throw new Error('当前宿主尚未提供安全导入的工作区冻结能力');
      if (projectReplacementBusyRef.current) throw new Error('项目工作区正在替换');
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
        throw new Error('工作区存在未保存、正在加载或正在保存的内容，请先处理后导入');
      projectReplacementBusyRef.current = true;
      setProjectReplacementBusy(true);
      try {
        return await vfs.withProjectReplacement(activeProjectId, generation, action, async () => {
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
              expectedSessionDirty: false,
            });
            if (isRecord(closed) && closed.closed === false)
              throw new Error('文件会话在项目替换期间发生变化，请保留本地内容并重新载入项目');
          }
          await fileEditor.commands.execute('editor.restoreSnapshot', {
            snapshot: { schema: createEmptySchema(), isDirty: false },
          });
          setRendererContentVersion((value) => value + 1);
          refreshFsTree();
        });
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
    recycleBinError,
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
    sharedFileTreeInspectionError,
    handleInspectSharedFileTree,
    handleSyncSharedFileTree,
    workspaceSyncDetails,
    workspaceSyncLoading,
    workspaceSyncError,
    handleRefreshWorkspaceSync,
    handleRetrySyncOperation,
    handleRetryWorkspaceSync,
    syncRecoveryOpen,
    syncRecoveryFileId,
    handleOpenSyncRecovery,
    handleCloseSyncRecovery,
    handleResolveFileConflict,
    handleResolveFileConflicts,
    handleDiscardSyncOperation,
    handleResolveWorkspaceConflict,
    handleImportJSONFile,
    handleExportProjectZip,
    handleImportProjectZip,
  };
}
