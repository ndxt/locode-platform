import type { FileContent, FileType, FSNodeMetadata } from './file-storage';
import type {
  VersionedFileContent,
  WorkspaceAtomicWriteOptions,
  WorkspaceChangeNotification,
  WorkspaceConflictRecord,
  WorkspaceSearchQuery,
  WorkspaceSearchResult,
  WorkspaceSnapshot,
  WorkspaceSyncDetails,
  WorkspaceSyncSummary,
} from '../workspace-sync';

export interface CreateFileOptions {
  docType?: string | undefined;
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
  fileType?: FileType | undefined;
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

export type RemoteOrphanScanStatus = 'complete' | 'partial' | 'error';

export type RemoteOrphanErrorCode =
  | 'REMOTE_ORPHAN_NOT_FOUND'
  | 'REMOTE_ORPHAN_SCAN_INCOMPLETE'
  | 'REMOTE_ORPHAN_CONTENT_FAILED'
  | 'REMOTE_ORPHAN_PATH_CONFLICT'
  | 'REMOTE_ORPHAN_MANIFEST_CONFLICT'
  | 'REMOTE_ORPHAN_RECYCLE_FAILED'
  | 'REMOTE_ORPHAN_LOCAL_ROLLBACK_FAILED';

export interface RemoteOrphanDraftMetadata {
  remoteId: string;
  name: string;
  fileType: FileType;
  proposedName: string;
  proposedPath: string;
  pathConflict: boolean;
  hasLocalSnapshot: boolean;
  createdAt?: number | undefined;
  updatedAt?: number | undefined;
}

export interface RemoteOrphanScanError {
  source: 'page' | 'api' | 'flow' | 'recycle' | 'document';
  message: string;
}

export interface RemoteOrphanScanResult {
  status: RemoteOrphanScanStatus;
  items: RemoteOrphanDraftMetadata[];
  errors: RemoteOrphanScanError[];
  scannedAt: string;
}

export interface RemoteOrphanBatchFailure {
  remoteId: string;
  code: RemoteOrphanErrorCode;
  message: string;
}

export interface RemoteOrphanBatchResult {
  succeededRemoteIds: string[];
  failures: RemoteOrphanBatchFailure[];
}

export type RecycleFileType = Extract<FileType, 'page' | 'api' | 'flow' | 'md' | 'db' | 'document'>;

export interface RecycleFileTarget {
  id: string;
  fileType: RecycleFileType;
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
  readonly capabilities?: Readonly<VirtualFileSystemCapabilities>;
  initialize(projectId: string): Promise<void>;
  listTree(projectId: string): Promise<FSNodeMetadata[]>;

  // File CRUD
  createFile(
    projectId: string,
    parentId: string | null,
    name: string,
    fileType: FileType,
    content: FileContent,
    options?: CreateFileOptions,
  ): Promise<FSNodeMetadata>;
  readFile(projectId: string, fileId: string): Promise<FileContent>;
  /** Read the authoritative remote value without mutating local working content. */
  readRemoteFile?(projectId: string, fileId: string): Promise<FileContent>;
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
  scanRemoteOrphans?(projectId: string): Promise<RemoteOrphanScanResult>;
  restoreRemoteOrphans?(projectId: string, remoteIds: string[]): Promise<RemoteOrphanBatchResult>;
  recycleRemoteOrphans?(projectId: string, remoteIds: string[]): Promise<RemoteOrphanBatchResult>;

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
  writeFileAtomic?(
    projectId: string,
    fileId: string,
    content: FileContent,
    options?: WorkspaceAtomicWriteOptions,
  ): Promise<VersionedFileContent>;
  getSyncSummary?(projectId: string): Promise<WorkspaceSyncSummary>;
  getSyncDetails?(projectId: string): Promise<WorkspaceSyncDetails>;
  flushPendingChanges?(projectId: string): Promise<WorkspaceSyncSummary>;
  requestRemotePull?(projectId: string): Promise<WorkspaceSyncSummary>;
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
