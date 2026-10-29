import type { FileReference, FileIdentity } from '../resource-identity';
import type {
  VersionedFileContent,
  WorkspaceAtomicWriteOptions,
  WorkspaceChangeNotification,
  WorkspaceConflictRecord,
  WorkspaceFileSyncState,
  WorkspaceSearchQuery,
  WorkspaceSearchResult,
  WorkspaceSnapshot,
  WorkspaceSyncDetails,
  WorkspaceSyncSummary,
  WorkspaceSyncRecoveryPreview,
  WorkspaceSyncRecoveryInspectionOptions,
  WorkspaceSyncRecoveryBackup,
  WorkspaceSyncRecoveryOptions,
  WorkspaceRebuildOptions,
} from '../workspace-sync';
import type { FileContent, DocType, FSNodeMetadata } from './file-storage';

export interface CreateFileOptions {
  id?: string | undefined;
  /** Reject atomically when another writer has already created the same workspace path. */
  expectedPathAbsent?: boolean | undefined;
}

export interface CreateDirectoryOptions {
  id?: string | undefined;
  /** Reject atomically when another writer has already created the same workspace path. */
  expectedPathAbsent?: boolean | undefined;
}

export interface VirtualFileSystemCapabilities {
  atomicCreateDirectoryCas?: boolean | undefined;
  /** Only an explicitly local workspace may use node IDs as local runtime identities. */
  localRuntimeIdentity?: boolean | undefined;
}

export interface CopyNodeOptions {
  newName?: string | undefined;
}

export interface CopyNodeResult {
  root: FSNodeMetadata;
  nodes: FSNodeMetadata[];
}

export interface DeleteNodesFailure {
  nodeId: string;
  message: string;
}

export interface DeleteNodesResult {
  deletedNodeIds: string[];
  failures: DeleteNodesFailure[];
  /** The backend recycle operation is queued; refresh when subscribeWorkspace confirms it. */
  recycleRefreshDeferred?: boolean | undefined;
}

export type SharedFileTreeSyncMode = 'merge' | 'pullManifest' | 'pushLocal';

export interface SharedFileTreeSyncResult {
  localChanged: boolean;
  manifestChanged: boolean;
  changedFileIds: string[];
  skippedFileIds: string[];
  remaining?:
    | {
        pending: number;
        syncing: number;
        failed: number;
        conflicts: number;
        reason?: string | undefined;
      }
    | undefined;
}

export type SharedFileTreeDiffItemReason =
  | 'localOnly'
  | 'manifestOnly'
  | 'metadataDifferent'
  | 'skippedLocal'
  | 'manifestTombstone';

export interface SharedFileTreeDiffItem {
  id: string;
  name: string;
  type: 'file' | 'directory' | 'unknown';
  source: 'local' | 'manifest' | 'both';
  reason: SharedFileTreeDiffItemReason;
  docType?: DocType | undefined;
  parentId?: string | null | undefined;
  detail?: string | undefined;
}

export interface SharedFileTreeInspectionResult {
  localNodeCount: number;
  manifestNodeCount: number;
  localOnly: SharedFileTreeDiffItem[];
  manifestOnly: SharedFileTreeDiffItem[];
  metadataDifferent: SharedFileTreeDiffItem[];
  skippedLocal: SharedFileTreeDiffItem[];
  tombstones: SharedFileTreeDiffItem[];
  inspectedAt: string;
  manifestUpdatedAt?: string | undefined;
}

export interface RemoteFileRecoveryTarget {
  /** Opaque backend identity; never derive it from a display name. */
  identity: string;
  fingerprint: string;
}

export type ReconciliationAction = 'none' | 'register' | 'remove-stale' | 'recycle' | 'activate';

export interface RemoteFileRecoveryItem extends RemoteFileRecoveryTarget {
  docType: DocType;
  remoteId: string;
  name: string;
  proposedName: string;
  parentId: string | null;
  nodeId?: string | undefined;
  action?: ReconciliationAction | undefined;
  reasonCode?: string | undefined;
  recycled?: boolean | undefined;
  status: 'missing' | 'local-missing' | 'registered' | 'blocked';
  reason?: string | undefined;
}

export interface RemoteFileRecoveryPreview {
  scope?: 'consistency' | undefined;
  applicationId: string;
  applicationName?: string | undefined;
  tenantId?: string | undefined;
  revision: string;
  /** Present for a server-backed project; freezes the generation inspected by this preview. */
  generation?: string;
  projectRevision?: string;
  parentId: string | null;
  directories: Array<{ id: string; name: string; path: string }>;
  items: RemoteFileRecoveryItem[];
}

export interface RemoteFileRecoveryRequest {
  scope?: 'consistency' | undefined;
  previewRevision: string;
  expectedGeneration?: string;
  parentId: string | null;
  targets: RemoteFileRecoveryTarget[];
  /** Reuse for an uncertain result; recovery must not enter the offline outbox. */
  idempotencyKey: string;
}

export interface RemoteFileRecoveryResult {
  revision: string;
  items: Array<{
    identity: string;
    action?: ReconciliationAction | undefined;
    status: 'recovered' | 'existing' | 'failed' | 'unknown' | 'skipped';
    nodeId?: string | undefined;
    message?: string | undefined;
  }>;
  changedFileIds: string[];
  /** Remote registration succeeded, but local metadata still needs refreshing. */
  refreshError?: string | undefined;
}

export type RecycleDocType = Extract<
  DocType,
  | 'page'
  | 'mobile'
  | 'react-page'
  | 'api'
  | 'flow'
  | 'requirement'
  | 'tableDesign'
  | 'ontology'
  | 'ontoCandidate'
  | 'plan'
>;

export interface RecycleFileTarget {
  id: string;
  docType: RecycleDocType;
}

export interface RecycleFileMetadata extends RecycleFileTarget {
  name: string;
  path?: string | undefined;
  moduleId?: string | undefined;
  createdAt?: number | undefined;
  updatedAt?: number | undefined;
}

export interface WorkspaceTrackedMutationOptions {
  trackSync?: boolean | undefined;
}

export interface VirtualFileSystemAdapter {
  /** Synchronous capture of this editor's initialized project epoch; it never refreshes the server value. */
  captureProjectGeneration?(projectId: string): string;
  /** Wait for this editor's initial workspace baseline, then capture its established epoch. */
  captureReadyProjectGeneration?(projectId: string): Promise<string>;
  /** Freeze clean editor/cache/outbox state before a version operation; adopt only its committed receipt. */
  withProjectReplacement?<T>(
    projectId: string,
    expectedGeneration: string,
    action: () => Promise<T>,
    onReplaced: () => Promise<void>,
    options?: { signal?: AbortSignal | undefined },
  ): Promise<T>;
  resolveFileIdentity?(projectId: string, reference: FileReference): Promise<FileIdentity>;
  readonly capabilities?: Readonly<VirtualFileSystemCapabilities>;
  initialize(projectId: string): Promise<void>;
  listTree(projectId: string): Promise<FSNodeMetadata[]>;

  // File CRUD
  createFile(
    projectId: string,
    parentId: string | null,
    name: string,
    docType: DocType,
    content: FileContent,
    options?: CreateFileOptions,
  ): Promise<FSNodeMetadata>;
  readFile(projectId: string, fileId: string): Promise<FileContent>;
  /** Reload one clean native API/page, adopting its current content baseline without a save. */
  reloadRemoteFile?(
    projectId: string,
    fileId: string,
    options?: { beforeApply?: () => void },
  ): Promise<FileContent>;
  /** Read the authoritative remote value without mutating local working content. */
  readRemoteFile?(
    projectId: string,
    fileId: string,
    options?: {
      expectedNodeRevision?: string;
      expectedContentRevision?: string;
      includeProject?: boolean;
    },
  ): Promise<FileContent>;
  /** Replace the local cached value with the authoritative remote value without enqueueing a write. */
  acceptRemoteFile?(projectId: string, fileId: string): Promise<FileContent>;
  writeFile(projectId: string, fileId: string, content: FileContent): Promise<void>;
  deleteFile(projectId: string, fileId: string): Promise<void>;
  deleteNodes?(projectId: string, nodeIds: string[]): Promise<DeleteNodesResult>;

  // Directory CRUD
  createDirectory(
    projectId: string,
    parentId: string | null,
    name: string,
    options?: CreateDirectoryOptions,
  ): Promise<FSNodeMetadata>;
  deleteDirectory(projectId: string, dirId: string, recursive?: boolean): Promise<void>;

  // Rename & Move
  rename(
    projectId: string,
    nodeId: string,
    newName: string,
    options?: WorkspaceTrackedMutationOptions,
  ): Promise<FSNodeMetadata>;
  move(
    projectId: string,
    nodeId: string,
    newParentId: string | null,
    afterNodeId?: string | null,
    options?: WorkspaceTrackedMutationOptions,
  ): Promise<FSNodeMetadata>;
  copy?(
    projectId: string,
    nodeId: string,
    targetParentId: string | null,
    options?: CopyNodeOptions,
  ): Promise<CopyNodeResult>;

  syncSharedFileTree?(
    projectId: string,
    mode: SharedFileTreeSyncMode,
  ): Promise<SharedFileTreeSyncResult>;
  inspectSharedFileTree?(projectId: string): Promise<SharedFileTreeInspectionResult>;
  databaseDesignProtectionScope?(projectId: string): string;
  withDatabaseDesignProtection?<T>(
    projectId: string,
    targets: Array<{ resourceId: string; tableName: string }>,
    work: (blocked: Record<string, string>) => Promise<T>,
  ): Promise<T>;
  registerReconciliationProtection?(
    projectId: string,
    read: () => Record<string, string>,
  ): {
    refresh(): void;
    assertWritable(fileId: string): void;
    dispose(): void;
  };
  inspectRemoteFileRecovery?(
    projectId: string,
    options?: { parentId?: string | null; signal?: AbortSignal; scope?: 'consistency' },
  ): Promise<RemoteFileRecoveryPreview>;
  recoverRemoteFiles?(
    projectId: string,
    request: RemoteFileRecoveryRequest,
    options?: { signal?: AbortSignal },
  ): Promise<RemoteFileRecoveryResult>;

  // Query
  getNode(projectId: string, nodeId: string): Promise<FSNodeMetadata | undefined>;
  getNodeByPath(projectId: string, path: string): Promise<FSNodeMetadata | undefined>;

  // Recycle bin (optional)
  listRecycleFiles?(projectId: string): Promise<RecycleFileMetadata[]>;
  restoreRecycleFiles?(projectId: string, targets: RecycleFileTarget[]): Promise<void>;
  deleteRecycleFiles?(projectId: string, targets: RecycleFileTarget[]): Promise<void>;
  clearRecycleBin?(projectId: string): Promise<void>;

  // Optional high-performance and synchronization capabilities.
  getSnapshot?(projectId: string): Promise<WorkspaceSnapshot>;
  readFileVersioned?(projectId: string, fileId: string): Promise<VersionedFileContent>;
  getFileSyncState?(projectId: string, fileId: string): Promise<WorkspaceFileSyncState | undefined>;
  writeFileAtomic?(
    projectId: string,
    fileId: string,
    content: FileContent,
    options?: WorkspaceAtomicWriteOptions,
  ): Promise<VersionedFileContent>;
  getSyncSummary?(projectId: string): Promise<WorkspaceSyncSummary>;
  getSyncDetails?(projectId: string): Promise<WorkspaceSyncDetails>;
  flushPendingChanges?(projectId: string): Promise<WorkspaceSyncSummary>;
  retryWorkspaceSync?(projectId: string): Promise<WorkspaceSyncSummary>;
  inspectSyncRecovery?(
    projectId: string,
    fileId: string,
    options?: WorkspaceSyncRecoveryInspectionOptions,
  ): Promise<WorkspaceSyncRecoveryPreview>;
  inspectSyncRecoveries?(
    projectId: string,
    fileIds: string[],
    options?: WorkspaceSyncRecoveryInspectionOptions,
  ): Promise<WorkspaceSyncRecoveryPreview[]>;
  /** Archive local evidence and rebuild from a verified directory, with optional new local copies. */
  recoverWorkspace?(
    projectId: string,
    options: WorkspaceRebuildOptions,
  ): Promise<WorkspaceSyncRecoveryBackup>;
  resolveFileConflict?(
    projectId: string,
    fileId: string,
    resolution: 'keep-local' | 'accept-remote' | 'accept-deletion' | 'merged',
    options?: WorkspaceSyncRecoveryOptions,
  ): Promise<void>;
  listSyncRecoveryBackups?(projectId: string): Promise<WorkspaceSyncRecoveryBackup[]>;
  /** Read back matching remote copies and atomically retire redundant local jobs; never send drafts. */
  reconcileRemoteCopies?(projectId: string, fileIds?: readonly string[]): Promise<string[]>;
  restoreSyncRecoveryBackup?(
    projectId: string,
    backupId: string,
    fileId: string,
    version: 'local' | 'remote' | 'base' | 'working',
  ): Promise<void>;
  /** fresh waits for older pulls; fullSnapshot also repairs missing local directory metadata. */
  requestRemotePull?(
    projectId: string,
    options?: { fresh?: boolean; fullSnapshot?: boolean; readOnly?: boolean },
  ): Promise<WorkspaceSyncSummary>;
  retrySyncOperation?(projectId: string, operationId: string): Promise<void>;
  discardSyncOperation?(projectId: string, operationId: string): Promise<void>;
  listConflicts?(projectId: string): Promise<WorkspaceConflictRecord[]>;
  resolveConflict?(
    projectId: string,
    conflictId: string,
    resolution: 'keep-local' | 'accept-remote' | 'merged',
    mergedContent?: FileContent,
  ): Promise<void>;
  searchWorkspace?(
    projectId: string,
    query: WorkspaceSearchQuery,
    signal?: AbortSignal,
  ): Promise<WorkspaceSearchResult>;
  subscribeWorkspace?(
    projectId: string,
    listener: (notification?: WorkspaceChangeNotification) => void,
  ): () => void;
  dispose?(): void;
}
