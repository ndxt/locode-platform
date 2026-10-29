import type { FileContent, DocType, FSNodeMetadata } from './adapters/file-storage';

const workspaceSyncedDocTypes = [
  'page',
  'mobile',
  'api',
  'flow',
  'react-page',
  'requirement',
  'tableDesign',
  'ontology',
  'ontoCandidate',
  'plan',
] as const satisfies readonly DocType[];

export type WorkspaceSyncedDocType = (typeof workspaceSyncedDocTypes)[number];

/** One capability definition for synchronization, comparison and recoverable draft copies. */
export function isWorkspaceSyncedDocType(docType: unknown): docType is WorkspaceSyncedDocType {
  return workspaceSyncedDocTypes.some((type) => type === docType);
}

export type WorkspaceFileSyncStatus =
  | 'local-only'
  | 'metadata-only'
  | 'clean'
  | 'pending'
  | 'syncing'
  | 'conflict'
  | 'error'
  | 'recovery';

export interface WorkspaceFileSyncState {
  /** Remote object cached locally without a workspace directory reference. */
  fileId: string;
  docType?: DocType | undefined;
  remoteId?: string | undefined;
  status: WorkspaceFileSyncStatus;
  /** Pending directory edits do not change the business draft. Missing on legacy dirty states means content. */
  pendingChange?: 'metadata' | 'content' | undefined;
  localRevision: number;
  remoteNodeRevision?: string | undefined;
  remoteContentRevision?: string | undefined;
  lastSyncedDigest?: string | undefined;
  lastPublishedDigest?: string | undefined;
  lastError?: string | undefined;
  updatedAt: number;
}

export interface WorkspaceSnapshot {
  projectId: string;
  version: number;
  nodes: FSNodeMetadata[];
  createdAt: number;
}

export interface VersionedFileContent {
  node: FSNodeMetadata;
  content: FileContent;
  localRevision: number;
  /** Exact submitted predecessor of this still-current server-normalized save. */
  acknowledgedNormalization?: { submittedContent: FileContent };
}

export interface WorkspaceAtomicWriteOptions {
  /**
   * Compare-and-swap guard used by background agents and other concurrent
   * editors. The write must fail instead of overwriting when the current
   * local revision differs from this value.
   */
  expectedLocalRevision?: number | undefined;
  /** Internal VFS hint: non-synchronized files still need CAS without entering the sync outbox. */
  trackSync?: boolean | undefined;
}

/** A single clean cache replacement; it never settles or modifies the sync queue. */
export interface WorkspaceCleanRemoteFileReplacement {
  expectedState: WorkspaceFileSyncState;
  expectedGeneration: string;
  remoteNodeRevision: string;
  remoteContentRevision: string;
  lastSyncedDigest: string;
  beforeApply?: () => void;
  /** Durable follow-up metadata to repair when an external store cannot share this transaction. */
  repairMarker?: WorkspaceMetaRecord;
}

/** Cache files derived from a remotely loaded owner without replacing local bodies. */
export interface WorkspaceDerivedFilesCacheRequest {
  expectedGeneration: string;
  ownerId: string;
  expectedOwnerNode: FSNodeMetadata;
  expectedOwnerState: WorkspaceFileSyncState;
  entries: Array<{ node: FSNodeMetadata; content?: FileContent }>;
}

export interface WorkspaceDerivedFilesCacheResult {
  hydratedFileIds: string[];
  skippedFileIds: string[];
}

export interface WorkspaceSyncSummary {
  mode: 'v2';
  revision: string;
  pending: number;
  syncing: number;
  conflicts: number;
  failed: number;
  /** Files requiring recovery which are not represented by an outbox task or conflict. */
  recoveryRequired?: number | undefined;
  online: boolean;
  lastPulledAt?: number | undefined;
  lastPushedAt?: number | undefined;
  lastError?: string | undefined;
  blocked?: { code: string; message: string; operationId?: string; fileIds?: string[] } | undefined;
}

export interface WorkspaceSyncFileIssue {
  fileId: string;
  /** Also available for quarantined nodes which are hidden from the normal file tree. */
  fileName?: string;
  code: string;
  message: string;
  localContentAvailable: boolean;
  remoteIdentityKnown: boolean;
}

export interface WorkspaceSyncRecoveryInspectionOptions {
  /** Read persisted local bodies only; never wait for synchronization or the network. */
  localOnly?: boolean;
}

export interface WorkspaceSyncRecoveryPreview {
  fileId: string;
  ownerFileId?: string;
  affectedFileIds: string[];
  expectedLocalRevisions: Record<string, number>;
  conflicts: WorkspaceConflictRecord[];
  unknownOperationIds: string[];
  fileNames?: Record<string, string>;
  /** Ephemeral inspection bodies shared with comparison; never persisted as another sync state. */
  localContent?: FileContent;
  remoteContent?: FileContent;
  /** Available local bundle members, so working copies can complete a partial React cache. */
  localContents?: Record<string, FileContent>;
  /** Selected local version; absent fields remain unknown rather than implying empty content. */
  localVersion?: {
    available: boolean;
    updatedAt?: number;
    byteSize?: number;
    reason?: string;
  };
  /** Canonical remote version, verified against remoteRevisions when available is true. */
  remoteVersion?: {
    available: boolean;
    updatedAt?: number;
    byteSize?: number;
    reason?: string;
  };
  /** All affected remote entries and bodies were verified for explicit remote recovery. */
  restore?: { allowed: boolean; reason: string };
  /** Explicit local cleanup is separate from restoring a remote draft. */
  deletion?: { allowed: boolean; reason: string };
  remoteRevisions?: Record<
    string,
    { exists: boolean; nodeRevision?: string; contentRevision?: string }
  >;
}

export interface WorkspaceSyncRecoveryBackup {
  id: string;
  createdAt: number;
  resolution: 'keep-local' | 'accept-remote' | 'accept-deletion' | 'merged';
  /** Equivalent remote saves retire stale local jobs without replay; retain their full evidence. */
  outbox?: WorkspaceOutboxRecord[];
  reason?: 'matching-remote' | 'rejected-replaced' | 'generation-recovery';
  /** Original durable project generation; absent when the old workspace had no baseline. */
  generation?: string | undefined;
  /** Full conflict evidence retained when replacing an entire project generation. */
  conflicts?: WorkspaceConflictRecord[];
  /** Original non-history metadata, including any retired repair journals. */
  workspaceMeta?: WorkspaceMetaRecord[];
  /** Raw auxiliary baseline-store records retained before clearing the active cache. */
  baselineRecords?: unknown[];
  /** Original independently stored draft links retained before rebuilding their projection. */
  draftLinks?: unknown[];
  files: Array<{
    fileId: string;
    node?: FSNodeMetadata;
    local?: FileContent;
    remote?: FileContent;
    base?: FileContent;
    state?: WorkspaceFileSyncState;
    /** Unsaved editor contents are separate from the original persisted local body. */
    working?: FileContent;
  }>;
}

export interface WorkspaceSyncRecoveryOptions {
  expectedLocalRevision?: number;
  expectedLocalRevisions?: Record<string, number>;
  expectedRemoteRevisions?: WorkspaceSyncRecoveryPreview['remoteRevisions'];
  localContent?: FileContent;
  localContents?: Record<string, FileContent>;
  signal?: AbortSignal;
  /** The host checks unsaved editor revisions immediately before the atomic write. */
  beforeApply?: () => void;
}

export type WorkspaceRebuildOptions = Pick<
  WorkspaceSyncRecoveryOptions,
  'localContents' | 'beforeApply' | 'signal'
> & {
  source: 'local' | 'remote';
  fileIds?: string[];
};

/** One durable decision: backup, replace content/queue and clear covered conflicts together. */
export interface WorkspaceRecoveryTransaction {
  beforeApply?: () => void;
  /** A confirmed recovery may adopt a restored server baseline; reject another tab's advance. */
  expectedWorkspaceRevision?: string;
  workspaceRevision?: string;
  /** Explicit whole-workspace replacement after archiving the previous generation. */
  generationRecovery?: {
    expectedGeneration: string | undefined;
    generation: string;
    projectRevision: string;
  };
  /** A directory identity migration must reject newly created/moved children as well. */
  expectedNodes?: FSNodeMetadata[];
  expectedLocalRevisions: Record<string, number>;
  expectedOutbox: WorkspaceOutboxRecord[];
  /** Includes remote baselines/status when queue repair must preserve them unchanged. */
  expectedFileStates?: WorkspaceFileSyncState[];
  /** Automatic queue repair must also reject conflicts created during comparison. */
  expectedConflicts?: WorkspaceConflictRecord[];
  backup: WorkspaceSyncRecoveryBackup;
  files: Array<{
    fileId: string;
    /** Independent editable copy with a fresh identity; never a new-generation remote baseline. */
    localCopy?: true;
    /** Plan-only owner of a fresh derived directory/module; derived cache nodes have no sync state. */
    derivedFrom?: string;
    node?: FSNodeMetadata;
    content?: FileContent;
    state?: WorkspaceFileSyncState;
    remove?: boolean;
  }>;
  replacementOutbox: WorkspaceOutboxRecord[];
  /** Confirmed local representation when wire-format equivalence differs from decoded defaults. */
  acknowledgedBases?: Record<string, FileContent>;
  archiveAliases?: WorkspaceArchivedAliasMarker[];
  /** Persist removal guards with the cleanup, preventing stale editors from resurrecting files. */
  removedAtRevision?: string;
}

export interface WorkspaceSyncOperationSummary {
  id: string;
  aggregateIds: string[];
  state: WorkspaceOutboxState;
  attempts: number;
  nextAttemptAt: number;
  createdAt: number;
  updatedAt: number;
  lastError?: string | undefined;
}

export interface WorkspaceSyncDetails {
  copyConfirmation?:
    | {
        checkedAt: number;
        applied: boolean;
        items: Array<{ fileId: string; path: string; reason: string }>;
      }
    | undefined;
  summary: WorkspaceSyncSummary;
  operations: WorkspaceSyncOperationSummary[];
  conflicts: WorkspaceConflictRecord[];
  /** Includes stranded file states even when both operations and conflicts are empty. */
  fileIssues?: WorkspaceSyncFileIssue[] | undefined;
}

export interface WorkspaceChangeNotification {
  /** The remote recycle bin changed after a durable workspace commit. */
  recycleChanged?: boolean | undefined;
  /** Files whose committed metadata/content changed or disappeared from the local cache. */
  changedFileIds?: string[] | undefined;
}

export type WorkspaceOutboxState =
  | 'preparing'
  | 'pending'
  | 'sending'
  | 'retry'
  | 'conflict'
  | 'failed';

export interface WorkspaceOutboxRecord {
  id: string;
  projectId: string;
  transactionId: string;
  aggregateIds: string[];
  state: WorkspaceOutboxState;
  /** Frozen when created; absent on untrusted stored records which must never be relabelled. */
  expectedGeneration?: string;
  payload: unknown;
  localRevisions: Record<string, number>;
  attempts: number;
  nextAttemptAt: number;
  createdAt: number;
  updatedAt: number;
  lastError?: string | undefined;
  blockedCode?: string;
  blockedFileIds?: string[];
}

export type WorkspaceOutboxMetadata = Omit<WorkspaceOutboxRecord, 'payload'>;

/** Explicit batch consent is limited to these nodes; hosts must reject dirty or additional files. */
export interface WorkspaceConflictResolutionOptions {
  confirmedFileIds: readonly string[];
}

export interface WorkspaceConflictRecord {
  id: string;
  projectId: string;
  fileId: string;
  /** Display metadata only; never load document contents for the conflict list. */
  fileName?: string | undefined;
  filePath?: string | undefined;
  docType?: DocType | undefined;
  remoteFilePath?: string | undefined;
  /** Remote node involved when a local path is occupied by a different node id. */
  remoteFileId?: string | undefined;
  operationId: string;
  base?: FileContent | undefined;
  local?: FileContent | undefined;
  remote?: FileContent | undefined;
  remoteNodeRevision?: string | undefined;
  remoteContentRevision?: string | undefined;
  /** File-level evidence captured atomically when metadata could not be applied. */
  observation?:
    | {
        kind: 'path' | 'version';
        localRevision: number;
        baseNodeRevision?: string | undefined;
        baseContentRevision?: string | undefined;
        localPath: string;
        remotePath: string;
        remoteId?: string | undefined;
      }
    | undefined;
  /** Display grouping only. All original records remain available to recovery transactions. */
  relatedConflictIds?: string[] | undefined;
  reason: string;
  /**
   * Computed when conflict details are read. It is intentionally not persisted
   * because the local content store is the source of truth for this condition.
   */
  localContentMissing?: boolean | undefined;
  createdAt: number;
}

export type WorkspaceConflictMetadata = Omit<WorkspaceConflictRecord, 'base' | 'local' | 'remote'>;

export interface WorkspaceMetaRecord {
  key: string;
  value: unknown;
  updatedAt: number;
}

export interface WorkspaceMetadataAliasArchiveRequest {
  conflictId: string;
  fileId: string;
  remoteFileId: string;
  remoteId: string;
  docType: DocType;
  /** Compare against the alias's local sync revision. */
  expectedLocalRevision?: number | undefined;
  /** Compare against the canonical file's remote node revision. */
  expectedCanonicalNodeRevision?: string | undefined;
}

export interface WorkspaceArchivedAliasMarker {
  conflictId: string;
  fileId: string;
  remoteFileId: string;
  remoteId: string;
  docType: DocType;
  archivedAt: number;
}

export function workspaceArchivedAliasKey(fileId: string): string {
  return `workspace-sync:archived-alias:${fileId}`;
}

export interface WorkspaceRemoteMetadataEntry {
  node: FSNodeMetadata;
  state: WorkspaceFileSyncState;
}

export interface WorkspaceRemoteMetadataApplyResult {
  snapshot: WorkspaceSnapshot;
  conflictedFileIds: string[];
  pathConflicts: Array<{ remoteFileId: string; localFileId: string }>;
  removedFileIds: string[];
  invalidatedContentFileIds: string[];
  applied: boolean;
  revision: string;
}

export interface WorkspaceRemoteMetadataApplyOptions {
  /** Persist file-version conflict evidence in the metadata transaction. */
  recordConflicts?: boolean | undefined;
  /** Remote revision committed together with the metadata mutation. */
  revision?: string | undefined;
  /** Apply only when the locally committed remote revision still equals this value. */
  expectedRevision?: string | undefined;
  /** A snapshot replaces remote-owned metadata; a delta only mutates supplied ids. */
  mode?: 'replace' | 'merge' | undefined;
  /** First V2 bootstrap must not trust V1 content that has no verified sync state. */
  invalidateUntrackedContent?: boolean | undefined;
  /** Persist the actual project epoch with this metadata transaction. */
  projectVersion?: { generation: string; projectRevision: string } | undefined;
  /** Clean cold-start replacement; compare the old durable epoch and clear cached bodies. */
  replaceGeneration?: { expectedGeneration?: string | undefined } | undefined;
}

export interface WorkspaceSearchQuery {
  kind: 'path' | 'text' | 'regex';
  query: string;
  docTypes?: DocType[] | undefined;
  /** Limit the query to the files visible in the current workspace selection. */
  fileIds?: string[] | undefined;
  /** Read-only working document snapshots; own keys override persisted content, including empty text. */
  workingContents?: Record<string, FileContent> | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
}

export interface WorkspaceSearchMatch {
  fileId: string;
  path: string;
  line?: number | undefined;
  column?: number | undefined;
  preview?: string | undefined;
  matchStart?: number | undefined;
  matchLength?: number | undefined;
}

export interface WorkspaceSearchResult {
  matches: WorkspaceSearchMatch[];
  nextCursor?: string | undefined;
  complete: boolean;
  searchedFileCount?: number | undefined;
  unavailableFileIds?: string[] | undefined;
}

export interface WorkspaceSyncPersistenceCapability {
  acknowledgeWorkspaceCommit?(
    projectId: string,
    record: WorkspaceOutboxRecord,
    revisions: Array<{ fileId: string; nodeRevision?: string; contentRevision?: string }>,
    bases: Record<string, FileContent>,
    workspaceRevision?: string,
    options?: {
      deletedFileIds?: string[];
      modules?: Record<string, string>;
      /** Server-confirmed bodies; adopt only while the acknowledged local revision is current. */
      committedContents?: Record<
        string,
        {
          content: FileContent;
          submittedContent: FileContent;
          lastSyncedDigest: string;
        }
      >;
    },
  ): Promise<void>;
  applyWorkspaceRecovery?(projectId: string, request: WorkspaceRecoveryTransaction): Promise<void>;
  listSyncRecoveryBackups?(projectId: string): Promise<WorkspaceSyncRecoveryBackup[]>;
  getWorkspaceSnapshot(projectId: string): Promise<WorkspaceSnapshot>;
  readFileVersioned(projectId: string, fileId: string): Promise<VersionedFileContent>;
  writeFileAtomic(
    projectId: string,
    fileId: string,
    content: FileContent,
    options?: WorkspaceAtomicWriteOptions,
  ): Promise<VersionedFileContent>;
  writeRemoteFileAtomic(
    projectId: string,
    fileId: string,
    content: FileContent,
    state: WorkspaceFileSyncState,
    /** Frozen before fetching the remote body; never adopt a newer epoch at cache-write time. */
    expectedGeneration: string,
    baseContent?: FileContent,
  ): Promise<VersionedFileContent>;
  cacheDerivedFilesAtomic?(
    projectId: string,
    request: WorkspaceDerivedFilesCacheRequest,
  ): Promise<WorkspaceDerivedFilesCacheResult>;
  replaceCleanRemoteFileAtomic?(
    projectId: string,
    fileId: string,
    content: FileContent,
    replacement: WorkspaceCleanRemoteFileReplacement,
  ): Promise<VersionedFileContent>;
  applyRemoteMetadataSnapshot(
    projectId: string,
    entries: WorkspaceRemoteMetadataEntry[],
    tombstonedFileIds?: string[],
    options?: WorkspaceRemoteMetadataApplyOptions,
  ): Promise<WorkspaceRemoteMetadataApplyResult>;
  advanceWorkspaceRevision(projectId: string, revision: string): Promise<string>;
  listFileSyncStates(projectId: string): Promise<WorkspaceFileSyncState[]>;
  getFileSyncState(projectId: string, fileId: string): Promise<WorkspaceFileSyncState | undefined>;
  putFileSyncState(projectId: string, state: WorkspaceFileSyncState): Promise<void>;
  setFileSyncStatusIfRevision?(
    projectId: string,
    fileId: string,
    expectedLocalRevision: number,
    status: WorkspaceFileSyncStatus,
    lastError?: string,
  ): Promise<void>;
  deleteFileSyncState(projectId: string, fileId: string): Promise<void>;
  listOutboxMetadata?(projectId: string): Promise<WorkspaceOutboxMetadata[]>;
  getOutboxRecord?(projectId: string, id: string): Promise<WorkspaceOutboxRecord | undefined>;
  listWorkspaceConflictMetadata?(projectId: string): Promise<WorkspaceConflictMetadata[]>;
  getWorkspaceConflict?(
    projectId: string,
    id: string,
  ): Promise<WorkspaceConflictRecord | undefined>;
  listOutboxRecords(projectId: string): Promise<WorkspaceOutboxRecord[]>;
  putOutboxRecord(projectId: string, record: WorkspaceOutboxRecord): Promise<void>;
  /** Enqueue only if local revisions still match and no queued revision already covers them. */
  putOutboxRecordIfCurrent?(projectId: string, record: WorkspaceOutboxRecord): Promise<boolean>;
  deleteOutboxRecord(projectId: string, operationId: string): Promise<void>;
  listWorkspaceConflicts(projectId: string): Promise<WorkspaceConflictRecord[]>;
  putWorkspaceConflict(projectId: string, conflict: WorkspaceConflictRecord): Promise<void>;
  deleteWorkspaceConflict(projectId: string, conflictId: string): Promise<void>;
  /**
   * Atomically archive an empty local alias after checking body, identity, queued operations
   * and other conflicts. Retains the raw conflict as a write guard for older clients.
   */
  archiveEmptyMetadataAlias?(
    projectId: string,
    request: WorkspaceMetadataAliasArchiveRequest,
  ): Promise<void>;
  getWorkspaceMeta<T>(projectId: string, key: string): Promise<T | undefined>;
  putWorkspaceMeta(projectId: string, record: WorkspaceMetaRecord): Promise<void>;
  dispose?(): void;
}

export function hasWorkspaceSyncPersistence(
  value: unknown,
): value is WorkspaceSyncPersistenceCapability {
  const candidate = value as Partial<WorkspaceSyncPersistenceCapability> | undefined;
  return Boolean(
    candidate &&
    typeof candidate.getWorkspaceSnapshot === 'function' &&
    typeof candidate.listOutboxRecords === 'function' &&
    typeof candidate.putOutboxRecord === 'function',
  );
}

export function outboxMetadata(record: WorkspaceOutboxRecord): WorkspaceOutboxMetadata {
  const { payload: _payload, ...metadata } = record;
  void _payload;
  return metadata;
}
export function conflictMetadata(record: WorkspaceConflictRecord): WorkspaceConflictMetadata {
  const { base: _base, local: _local, remote: _remote, ...metadata } = record;
  void _base;
  void _local;
  void _remote;
  return metadata;
}
export async function readOutboxMetadata(
  persistence: WorkspaceSyncPersistenceCapability,
  projectId: string,
): Promise<WorkspaceOutboxMetadata[]> {
  return persistence.listOutboxMetadata
    ? persistence.listOutboxMetadata(projectId)
    : (await persistence.listOutboxRecords(projectId)).map(outboxMetadata);
}
export async function readOutboxRecord(
  persistence: WorkspaceSyncPersistenceCapability,
  projectId: string,
  id: string,
): Promise<WorkspaceOutboxRecord | undefined> {
  return persistence.getOutboxRecord
    ? persistence.getOutboxRecord(projectId, id)
    : (await persistence.listOutboxRecords(projectId)).find((record) => record.id === id);
}
export async function readConflictMetadata(
  persistence: WorkspaceSyncPersistenceCapability,
  projectId: string,
): Promise<WorkspaceConflictMetadata[]> {
  return persistence.listWorkspaceConflictMetadata
    ? persistence.listWorkspaceConflictMetadata(projectId)
    : (await persistence.listWorkspaceConflicts(projectId)).map(conflictMetadata);
}
export async function readConflictRecord(
  persistence: WorkspaceSyncPersistenceCapability,
  projectId: string,
  id: string,
): Promise<WorkspaceConflictRecord | undefined> {
  return persistence.getWorkspaceConflict
    ? persistence.getWorkspaceConflict(projectId, id)
    : (await persistence.listWorkspaceConflicts(projectId)).find((record) => record.id === id);
}
