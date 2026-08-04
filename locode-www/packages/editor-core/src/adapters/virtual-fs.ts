import type { FileContent, FileType, FSNodeMetadata } from './file-storage';

export interface CreateFileOptions {
  id?: string | undefined;
}

export interface CreateDirectoryOptions {
  id?: string | undefined;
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
  source: 'page' | 'api' | 'flow' | 'recycle';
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

export type RecycleFileType = Extract<FileType, 'page' | 'api' | 'flow'>;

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

export interface VirtualFileSystemAdapter {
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
  rename(projectId: string, nodeId: string, newName: string): Promise<FSNodeMetadata>;
  move(
    projectId: string,
    nodeId: string,
    newParentId: string | null,
    afterNodeId?: string | null,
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
}
