import { isMarkdownDocType } from '@shenbi/editor-core';
import { shellText, shellError } from './i18n';
import { metadataConflictFamily } from './workspace-sync-conflicts';
import {
  isProjectImportDesignReceipt,
  isUnchangedProjectVersionReceipt,
} from './project-version-receipt';
import {
  equivalentGatewayDocuments,
  equivalentJson,
  planEquivalentCopies,
} from './workspace-sync-equivalence';
import {
  gatewayDocumentToDraftFields,
  type LocodeGatewayDocument,
} from '@local/claude-code-agent-locode-bridge';
import {
  registerWorkspaceProtection,
  readWorkspaceProtection,
  assertWorkspaceWritable,
  withWorkspaceMaintenance,
  withWorkspaceWrite,
  isEditorUnsavedReason,
} from '@shenbi/editor-core';
import { matchFileReference, type FileReference, type FileIdentity } from '@shenbi/editor-core';
import {
  DOC_TYPE_EXTENSIONS,
  isDocType,
  isWorkspaceSyncedDocType,
  type WorkspaceSyncedDocType,
  IndexedDBFileSystemAdapter,
  createWorkspaceArtifactId,
  normalizeCopiedFileContent,
  hasWorkspaceSyncPersistence,
  isPageSchemaDocType,
  groupWorkspaceConflicts,
  readConflictMetadata,
  readConflictRecord,
  readOutboxMetadata,
  readOutboxRecord,
  workspaceArchivedAliasKey,
  type CopyNodeOptions,
  type CopyNodeResult,
  type CreateDirectoryOptions,
  type CreateFileOptions,
  type DeleteNodesResult,
  type FSNodeMetadata,
  type FileContent,
  type DocType,
  type RecycleFileMetadata,
  type RecycleFileTarget,
  type RemoteFileRecoveryPreview,
  type RemoteFileRecoveryRequest,
  type RemoteFileRecoveryResult,
  type SharedFileTreeDiffItem,
  type SharedFileTreeInspectionResult,
  type SharedFileTreeSyncMode,
  type SharedFileTreeSyncResult,
  type VersionedFileContent,
  type VirtualFileSystemAdapter,
  type WorkspaceAtomicWriteOptions,
  type WorkspaceArchivedAliasMarker,
  type WorkspaceChangeNotification,
  type WorkspaceConflictRecord,
  type WorkspaceFileSyncState,
  type WorkspaceOutboxRecord,
  type WorkspaceRemoteMetadataEntry,
  type WorkspaceSearchQuery,
  type WorkspaceSearchResult,
  type WorkspaceSyncDetails,
  type WorkspaceSyncFileIssue,
  type WorkspaceSyncPersistenceCapability,
  type WorkspaceSyncSummary,
  type WorkspaceSyncRecoveryOptions,
  type WorkspaceSyncRecoveryInspectionOptions,
  type WorkspaceSyncRecoveryPreview,
  type WorkspaceSyncRecoveryBackup,
  type WorkspaceRecoveryTransaction,
  type WorkspaceRebuildOptions,
} from '@shenbi/editor-core';
import type {
  PluginDebugCommandRequest,
  PluginDebugSessionStartOptions,
  PluginDebugSessionState,
} from '@shenbi/editor-plugin-api';
import {
  applyGatewayMetaToDocument,
  backendDraftToGatewayDocument,
  buildGatewayExtProps,
  buildGatewaySchemaProps,
  gatewayDocumentToBackendFlow,
  getGatewayDebugHttpMethod,
  getGatewayRouteUrl,
  type GatewayDocumentSchema,
} from '@shenbi/editor-plugin-gateway';
import {
  backendFormatToFlowDocument,
  extractFlowAttrs,
  flowDocumentToBackendFormat,
  type FlowDocumentSchema,
} from '@shenbi/editor-plugin-workflow';
import {
  assertWorkflowFlowSaveIntent,
  bindWorkflowFlowSaveIntent,
  buildGatewayRunPath,
  collectTableDesignStructureIssues,
  normalizeGatewayApiId,
  type PageSchema,
} from '@shenbi/schema';
import { applyEdits, modify } from 'jsonc-parser';
import { LocodeApiClient, LocodeApiError } from './client';
import { isLocodeDatabaseSnapshotFileName } from './database-draft-bindings';
import { draftDigest, draftDigestMigration, normalizeDraftDigest } from './draft-digest';
import {
  listLocodeDraftLinkMetadata,
  listLocodeDraftLinks,
  loadLocodeDraftLink,
  removeLocodeDraftLink,
  removeLocodeDraftLinks,
  saveLocodeDraftLink,
  saveLocodeDraftLinks,
  type LocodeDraftLink,
  type LocodeDraftLinkMetadata,
} from './draft-link-store';
import { splitPageSchemaForDraft } from './page-draft-payload';
import {
  REACT_PAGE_DOC_TYPE,
  buildReactPageDraftPageDefinition,
  extractReactPageProjectFromDraft,
  extractReactPageSourceFromDraft,
} from './react-page-draft';
import { mergeLocodePageDraftToSchema } from './runtime-api';
import { WorkspaceSyncOutbox } from './workspace-sync-outbox';
import {
  buildReactPageRecoveryPlan,
  collectReactPageRecoveryProject,
  getReactPageRecoveryNodes,
  readWorkspaceRecoveryBackupVersion,
  type ReactPageRecoveryProject,
} from './workspace-react-recovery';
import {
  LocodeWorkspaceSyncClient,
  fsNodeToWorkspaceManifestNode,
  isProjectCounter,
  requireProjectVersion,
  type WorkspaceProjectVersion,
  type WorkspaceSyncChange,
  type WorkspaceSyncCommitCommand,
  type WorkspaceSyncCommitResponse,
  type WorkspaceSyncManifestNode,
  type WorkspaceSyncOperation,
  type WorkspaceSyncSnapshotResponse,
  type WorkspaceReconciliationCommand,
  type WorkspaceReconciliationPreview,
  type WorkspaceReconciliationResult,
} from './workspace-sync-protocol';
interface LocodeSyncedVfsOptions {
  applicationId: string;
  baseVfs?: VirtualFileSystemAdapter | undefined;
  client?: LocodeApiClient | undefined;
  getTopUnit?: (() => string | undefined) | undefined;
  getUserCode?: (() => string | undefined) | undefined;
  /** Stable tenant/user isolation key for local IndexedDB caches. */
  scopeKey?: string | undefined;
  /** Internal retry delay override; production callers use the 5-second default. */
  workspaceSyncBootstrapRetryMs?: number | undefined;
}
interface PageDraftPayload {
  pageId?: string;
  pageName?: string;
  applicationId?: string;
  moduleId?: string;
  topUnit?: string;
  pageDefinition?: unknown;
  dataStructure?: Record<string, unknown>;
  lastUpdator?: string;
  lastUpdateTime?: string;
}
interface OptApiDraftPayload {
  optApiId?: string;
  optName?: string;
  applicationId?: string;
  moduleId?: string;
  topUnit?: string;
  dataOptDescJson?: unknown;
  extProps?: Record<string, unknown> | undefined;
  schemaProps?: Record<string, unknown> | undefined;
  routeUrl?: string;
  taskType?: string;
  taskCron?: string;
  requestBodyType?: string;
  optDesc?: string;
  exitWhenError?: boolean;
  logLevel?: number;
  apiTag?: string;
  fakeData?: string;
  creator?: string;
  createTime?: string;
  lastUpdator?: string;
  lastUpdateTime?: string;
}
interface FlowDraftPayload {
  flowCode?: string;
  flowName?: string;
  applicationId?: string;
  moduleId?: string;
  topUnit?: string;
  flowJsonDesc?: unknown;
  flowState?: string;
  flowClass?: string;
  flowVersion?: number;
  creator?: string;
  createTime?: string;
  lastUpdator?: string;
  lastUpdateTime?: string;
}
interface SharedFileTreeDirectoryNode {
  id: string;
  type: 'directory';
  name: string;
  parentId: string | null;
  sortOrder?: number | undefined;
  createdAt: number;
  updatedAt: number;
}
interface SharedFileTreeFileNode {
  remoteModuleId?: string | undefined;
  apiTaskType?: string | undefined;
  id: string;
  type: 'file';
  docType: WorkspaceSyncedDocType;

  name: string;
  parentId: string | null;
  sortOrder?: number | undefined;
  remoteId: string;
  createdAt: number;
  updatedAt: number;
  lastUpdateTime?: string | undefined;
  remoteUpdatedAt?: number | undefined;
}
type SharedFileTreeNode = SharedFileTreeDirectoryNode | SharedFileTreeFileNode;
interface SharedFileTreeTombstone {
  id: string;
  remoteId?: string | undefined;
  docType?: WorkspaceSyncedDocType | undefined;
  deletedAt: string;
  deletedBy?: string | undefined;
}
interface SharedFileTreeManifest {
  version: 1;
  applicationId: string;
  updatedAt: string;
  updatedBy?: string | undefined;
  nodes: SharedFileTreeNode[];
  tombstones: SharedFileTreeTombstone[];
}
interface RemoteDraftRef {
  id: string;
  name: string;
  docType: WorkspaceSyncedDocType;

  createdAt?: number | undefined;
  lastUpdateTime?: string | undefined;
  updatedAt?: number | undefined;
  raw: Record<string, unknown>;
}
export interface LocodeRemoteFileTreeRefreshResult {
  changed: boolean;
  changedFileIds: string[];
  /** Authoritative workspace revision observed after the pull. */
  workspaceRevision?: string | undefined;
}
interface LoadedSharedFileContent {
  docType: WorkspaceSyncedDocType;

  content: FileContent;
  lastUpdateTime?: string | undefined;
  remoteUpdatedAt?: number | undefined;
  reactPageProject?: ReactPageProjectFiles | undefined;
}
interface ReactPageProjectFiles {
  source: string;
  entry: string;
  modules: Record<string, string>;
}
interface SharedFileTreeModuleState {
  manifest: SharedFileTreeManifest;
  exists: boolean;
  source: 'workspaceSync' | 'workspace' | 'empty';
  workspaceRevision?: string | undefined;
}
type LocalSharedFileTreeInspectionNode = SharedFileTreeDiffItem & Pick<FSNodeMetadata, 'docType'>;
interface LocalSharedFileTreeInspectionNodes {
  nodes: LocalSharedFileTreeInspectionNode[];
  skippedLocal: SharedFileTreeDiffItem[];
  presentFileIds: Set<string>;
}
interface RemoteDraftVersion {
  lastUpdateTime?: string | undefined;
  remoteUpdatedAt?: number | undefined;
}
const LOCAL_CONTENT_MISSING_ERROR_CODE = 'LOCAL_CONTENT_MISSING';
function createLocalContentMissingError(fileId: string): Error & {
  code: string;
} {
  const error = shellError(() =>
    shellText('messages.localContentIsMissingTheLocalVersionCannotBeKeptParameter', {
      value1: fileId,
    }),
  ) as Error & {
    code: string;
  };
  error.code = LOCAL_CONTENT_MISSING_ERROR_CODE;
  return error;
}

/** Rebuilding a lost task must retain the baseline acknowledged for this local edit. */
function hasWorkspaceRecoveryBaseline(
  node: FSNodeMetadata,
  state?: WorkspaceFileSyncState,
): boolean {
  if (!state) return false;
  if (state.status === 'local-only' && !state.remoteNodeRevision && !state.remoteContentRevision)
    return true;
  return Boolean(
    state.remoteNodeRevision &&
    (node.type === 'directory' ||
      ((state.remoteId || node.remoteId) && state.remoteContentRevision)),
  );
}
const RECYCLE_PAGE_SIZE = 500;
// Native ownership joins the existing metadata-only snapshot; refresh cached indexes once.
const WORKSPACE_API_METADATA_VERSION = 3;
function hasOntologyModuleMetadata(
  nodes: readonly {
    type: string;
    docType?: string | undefined;
    remoteModuleId?: string | undefined;
  }[],
) {
  return nodes.every(
    (node) =>
      node.type !== 'file' ||
      node.docType !== 'ontology' ||
      typeof node.remoteModuleId === 'string',
  );
}
const SHARED_FILE_TREE_HYDRATE_TTL_MS = 1000;
const AGENT_RUNTIME_ROOT_PATH = '/.agent-runtime';
const SYNCED_VFS_DEBUG_STORAGE_KEY = 'locode.debug.syncedVfs';
const REACT_PAGE_MODULE_DOC_TYPE = 'react-page-module';
const REACT_PAGE_MODULE_ROOT_SUFFIX = '.modules';
const REACT_PAGE_MODULE_DIR_ID_PREFIX = 'react-page-module-dir';
const REACT_PAGE_MODULE_FILE_ID_PREFIX = 'react-page-module';
let syncedVfsAdapterDebugSeq = 0;
let syncedVfsDeleteBatchSeq = 0;
interface SharedRecycleRowsCacheEntry {
  value?: Record<string, unknown>[] | undefined;
  fetchedAt?: number | undefined;
  promise?: Promise<Record<string, unknown>[]> | undefined;
}
const sharedRecycleRowsCacheByApplicationIdAndPath = new Map<string, SharedRecycleRowsCacheEntry>();
const sharedFileTreeMutationQueueByApplicationId = new Map<string, Promise<void>>();
const sharedFileWriteTails = new Map<string, Promise<void>>();
const sharedFileTreeInitializationByProject = new Map<string, Promise<void>>();
const WORKSPACE_COMMIT_OPERATION_BATCH_SIZE = 50;
const WORKSPACE_RECOVERY_BATCH_SIZE = 100;
interface WorkspaceRecoveryJournal {
  signature: string;
  batches: Array<{
    command: WorkspaceReconciliationCommand;
    result?: WorkspaceReconciliationResult | undefined;
    skipped?: RemoteFileRecoveryResult['items'] | undefined;
  }>;
}
interface NavigatorWithLocks {
  locks?: {
    request<T>(name: string, callback: () => Promise<T>): Promise<T>;
  };
}
async function runSharedFileTreeExclusive<T>(
  applicationId: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previous = sharedFileTreeMutationQueueByApplicationId.get(applicationId);
  const execute = async (): Promise<T> => {
    const locks =
      typeof navigator === 'undefined'
        ? undefined
        : (navigator as unknown as NavigatorWithLocks).locks;
    if (locks) {
      return await locks.request(`locode:file-tree:${applicationId}`, operation);
    }
    return await operation();
  };
  const current = (previous ?? Promise.resolve()).catch(() => undefined).then(execute);
  const tail = current.then(
    () => undefined,
    () => undefined,
  );
  sharedFileTreeMutationQueueByApplicationId.set(applicationId, tail);
  try {
    return await current;
  } finally {
    if (sharedFileTreeMutationQueueByApplicationId.get(applicationId) === tail) {
      sharedFileTreeMutationQueueByApplicationId.delete(applicationId);
    }
  }
}
function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}
export function __resetLocodeSyncedVfsCachesForTests(): void {
  sharedRecycleRowsCacheByApplicationIdAndPath.clear();
  sharedFileTreeMutationQueueByApplicationId.clear();
  sharedFileTreeInitializationByProject.clear();
}
function isSyncedVfsDebugEnabled(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const searchParams = new URLSearchParams(window.location.search);
    return (
      searchParams.get('debugSyncedVfs') === '1' ||
      searchParams.get('debugFiles') === '1' ||
      window.localStorage.getItem(SYNCED_VFS_DEBUG_STORAGE_KEY) === '1'
    );
  } catch {
    return false;
  }
}
function getSyncedVfsDebugStack(): string | undefined {
  const stack = new Error().stack;
  if (!stack) {
    return undefined;
  }
  return stack.split('\n').slice(3, 12).join('\n');
}
function logSyncedVfsDebug(
  event: string,
  details: Record<string, unknown>,
  options?: {
    stack?: boolean;
  },
): void {
  if (!isSyncedVfsDebugEnabled()) {
    return;
  }
  const payload = options?.stack ? { ...details, stack: getSyncedVfsDebugStack() } : details;
  console.info(`[LocodeSyncedVfs] ${event}`, payload);
}
function normalizeNodePath(path: string | undefined): string {
  if (!path) {
    return '';
  }
  const normalizedPath = path.replace(/\\/g, '/');
  return normalizedPath.startsWith('/') ? normalizedPath : `/${normalizedPath}`;
}
function nodeDirectoryPath(path: string | undefined): string {
  const normalizedPath = normalizeNodePath(path);
  const index = normalizedPath.lastIndexOf('/');
  return index > 0 ? normalizedPath.slice(0, index) : '';
}
function nodeBaseName(path: string | undefined, fallback: string): string {
  const normalizedPath = normalizeNodePath(path);
  return normalizedPath.split('/').filter(Boolean).pop() ?? fallback;
}
function relativeReactPageModulePath(
  pageDirectory: string,
  modulePath: string,
): string | undefined {
  const normalizedModulePath = normalizeNodePath(modulePath);
  if (pageDirectory && !normalizedModulePath.startsWith(`${pageDirectory}/`)) {
    return undefined;
  }
  const relativePath = pageDirectory
    ? normalizedModulePath.slice(pageDirectory.length + 1)
    : normalizedModulePath.replace(/^\/+/, '');
  return relativePath ? `./${relativePath}` : undefined;
}
function normalizeReactPageProjectModuleKey(value: string): string | undefined {
  const raw = value.replace(/\\/g, '/').trim();
  if (!raw) {
    return undefined;
  }
  const segments: string[] = [];
  for (const segment of raw.split('/')) {
    if (!segment || segment === '.') {
      continue;
    }
    if (segment === '..') {
      return undefined;
    }
    segments.push(segment);
  }
  if (segments.length === 0) {
    return undefined;
  }
  return `./${segments.join('/')}`;
}
function reactPageModuleKeyToDisplaySegments(moduleKey: string): string[] | undefined {
  const normalizedKey = normalizeReactPageProjectModuleKey(moduleKey);
  if (!normalizedKey) {
    return undefined;
  }
  const segments = normalizedKey.replace(/^\.\//, '').split('/').filter(Boolean);
  const last = segments[segments.length - 1];
  if (!last) {
    return undefined;
  }
  segments[segments.length - 1] = last.replace(/\.[cm]?[jt]sx?$/i, '');
  return segments.every(Boolean) ? segments : undefined;
}
function encodeReactPageModuleIdSegment(value: string): string {
  return encodeURIComponent(value);
}
function decodeReactPageModuleIdSegment(value: string): string | undefined {
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}
function reactPageModuleRootDirName(pageNode: FSNodeMetadata): string {
  const baseName = nodeBaseName(pageNode.path, pageNode.name).replace(/\.page\.tsx$/i, '');
  return `${baseName}${REACT_PAGE_MODULE_ROOT_SUFFIX}`;
}
function reactPageModuleRootPath(pageNode: FSNodeMetadata): string {
  const pageDirectory = nodeDirectoryPath(pageNode.path);
  return `${pageDirectory}/${reactPageModuleRootDirName(pageNode)}`;
}
function reactPageModuleRootDirId(pageId: string): string {
  return `${REACT_PAGE_MODULE_DIR_ID_PREFIX}:${pageId}:root`;
}
function reactPageModuleDirId(pageId: string, relativeDirPath: string): string {
  return `${REACT_PAGE_MODULE_DIR_ID_PREFIX}:${pageId}:${encodeReactPageModuleIdSegment(relativeDirPath)}`;
}
function reactPageModuleFileId(pageId: string, moduleKey: string): string {
  return `${REACT_PAGE_MODULE_FILE_ID_PREFIX}:${pageId}:${encodeReactPageModuleIdSegment(moduleKey)}`;
}
function reactPageModuleKeyFromFileId(pageId: string, fileId: string): string | undefined {
  const prefix = `${REACT_PAGE_MODULE_FILE_ID_PREFIX}:${pageId}:`;
  if (!fileId.startsWith(prefix)) {
    return undefined;
  }
  const decoded = decodeReactPageModuleIdSegment(fileId.slice(prefix.length));
  return decoded ? normalizeReactPageProjectModuleKey(decoded) : undefined;
}
function reactPageOwnerIdFromModuleFileId(fileId: string): string | undefined {
  const prefix = `${REACT_PAGE_MODULE_FILE_ID_PREFIX}:`;
  if (!fileId.startsWith(prefix)) {
    return undefined;
  }
  const rest = fileId.slice(prefix.length);
  const separatorIndex = rest.indexOf(':');
  return separatorIndex > 0 ? rest.slice(0, separatorIndex) : undefined;
}
function relativeOwnedReactPageModulePath(
  pageNode: FSNodeMetadata,
  moduleNode: FSNodeMetadata,
): string | undefined {
  const moduleKey = reactPageModuleKeyFromFileId(pageNode.id, moduleNode.id);
  if (moduleKey) {
    return moduleKey;
  }
  const sidecarRootPath = reactPageModuleRootPath(pageNode);
  const normalizedModulePath = normalizeNodePath(moduleNode.path);
  if (normalizedModulePath.startsWith(`${sidecarRootPath}/`)) {
    const relativePath = normalizedModulePath.slice(sidecarRootPath.length + 1);
    return relativePath ? `./${relativePath}` : undefined;
  }
  return relativeReactPageModulePath(nodeDirectoryPath(pageNode.path), moduleNode.path);
}
function isAgentRuntimePath(path: string | undefined): boolean {
  const normalizedPath = normalizeNodePath(path);
  return (
    normalizedPath === AGENT_RUNTIME_ROOT_PATH ||
    normalizedPath.startsWith(`${AGENT_RUNTIME_ROOT_PATH}/`)
  );
}
function isLocalOnlyNode(
  node: Pick<FSNodeMetadata, 'name' | 'path' | 'docType'> | undefined,
): boolean {
  return Boolean(
    node &&
    (node.name === '.agent-runtime' ||
      isAgentRuntimePath(node.path) ||
      (node.docType === 'tableDesign' && isLocodeDatabaseSnapshotFileName(node.name))),
  );
}
function areOnlyLocalNodes(nodes: FSNodeMetadata[]): boolean {
  return nodes.length > 0 && nodes.every(isLocalOnlyNode);
}
function getDraftDigest(node: FSNodeMetadata, content: FileContent): string {
  return draftDigest(
    JSON.stringify({
      docType: node.docType,
      name: getNodeName(node, content),
      content:
        node.docType === 'api' && isGatewayDocument(content)
          ? applyGatewayMetaToDocument(content)
          : content,
    }),
  );
}
function normalizeRecoveredFileContent(node: FSNodeMetadata, content: FileContent): FileContent {
  if (
    (node.docType === 'api' && isGatewayDocument(content)) ||
    (node.docType === 'flow' && isRecord(content) && content.type === 'workflow-flow')
  )
    return normalizeCopiedFileContent(content, node)!;
  return content;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
function stripUndefined<T extends Record<string, unknown>>(value: T): Partial<T> {
  const result: Partial<T> = {};
  for (const key of Object.keys(value) as (keyof T)[]) {
    if (value[key] !== undefined) {
      result[key] = value[key];
    }
  }
  return result;
}
function normalizePageSchemaForDraft(
  docType: DocType | undefined,
  content: FileContent,
): PageSchema {
  const pageSchema = content as PageSchema;
  if (docType !== 'mobile' || pageSchema.surface === 'mobile') {
    return pageSchema;
  }
  return { ...pageSchema, surface: 'mobile' };
}
function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}
function firstNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
      const timestamp = Date.parse(value);
      if (Number.isFinite(timestamp)) {
        return timestamp;
      }
    }
  }
  return undefined;
}
function extractRows(payload: unknown): unknown[] {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (!isRecord(payload)) {
    return [];
  }
  if (Array.isArray(payload.data)) {
    return payload.data;
  }
  for (const key of ['objList', 'list', 'records', 'rows']) {
    const value = payload[key];
    if (Array.isArray(value)) {
      return value;
    }
  }
  return [];
}
function extractTotalRows(payload: unknown): number | undefined {
  if (!isRecord(payload)) {
    return undefined;
  }
  const pageDesc = isRecord(payload.pageDesc) ? payload.pageDesc : undefined;
  const directTotal = firstNumber(payload, ['totalRows', 'total', 'count']);
  return (
    directTotal ?? (pageDesc ? firstNumber(pageDesc, ['totalRows', 'total', 'count']) : undefined)
  );
}
function hasOwnKey(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}
function requireStoredDocumentDocType(
  value: unknown,
): 'requirement' | 'plan' | 'tableDesign' | 'ontology' | 'ontoCandidate' {
  if (
    value === 'requirement' ||
    value === 'plan' ||
    value === 'tableDesign' ||
    value === 'ontology' ||
    value === 'ontoCandidate'
  )
    return value;
  throw shellError(() => shellText('messages.theDocumentHasNoDoctypeAndCannotBeSaved'));
}
function isDocumentDocType(docType: DocType | undefined): boolean {
  return (
    isMarkdownDocType(docType) ||
    docType === 'tableDesign' ||
    docType === 'ontology' ||
    docType === 'ontoCandidate'
  );
}
function normalizeParentId(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
function normalizeTimestamp(value: unknown, fallback = Date.now()): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
    const timestamp = Date.parse(value);
    if (Number.isFinite(timestamp)) {
      return timestamp;
    }
  }
  return fallback;
}
function extractDraftRemoteUpdatedAt(
  value: unknown,
  fallback?: number | string | undefined,
): number | undefined {
  const remoteUpdatedAt = isRecord(value)
    ? firstNumber(value, ['lastUpdateTime', 'updateTime', 'updatedAt'])
    : undefined;
  if (remoteUpdatedAt !== undefined) {
    return remoteUpdatedAt;
  }
  if (fallback === undefined) {
    return undefined;
  }
  return normalizeTimestamp(fallback);
}
function extractDraftLastUpdateTime(
  value: unknown,
  fallback?: string | undefined,
): string | undefined {
  const lastUpdateTime = isRecord(value)
    ? firstString(value, ['lastUpdateTime', 'updateTime', 'updatedAt'])
    : undefined;
  return lastUpdateTime ?? fallback;
}
function extractDraftRemoteVersion(
  value: unknown,
  fallback: RemoteDraftVersion = {},
): RemoteDraftVersion {
  const lastUpdateTime = extractDraftLastUpdateTime(value, fallback.lastUpdateTime);
  const remoteUpdatedAt = extractDraftRemoteUpdatedAt(
    value,
    fallback.remoteUpdatedAt ?? fallback.lastUpdateTime,
  );
  return {
    ...(lastUpdateTime ? { lastUpdateTime } : {}),
    ...(remoteUpdatedAt !== undefined ? { remoteUpdatedAt } : {}),
  };
}
function getSharedFileRemoteVersion(
  node: SharedFileTreeFileNode,
  remote?: RemoteDraftRef | undefined,
): RemoteDraftVersion {
  const lastUpdateTime = remote?.lastUpdateTime ?? node.lastUpdateTime;
  const remoteUpdatedAt = remote?.updatedAt ?? node.remoteUpdatedAt;
  return {
    ...(lastUpdateTime ? { lastUpdateTime } : {}),
    ...(remoteUpdatedAt !== undefined ? { remoteUpdatedAt } : {}),
  };
}
function hasRemoteDraft(link: LocodeDraftLink | undefined): boolean {
  return Boolean(
    link &&
    (link.syncStatus === 'synced' ||
      link.remoteExists === true ||
      link.lastRemoteUpdateTime ||
      link.lastRemoteUpdatedAt !== undefined),
  );
}
function createEmptySharedFileTreeManifest(
  applicationId: string,
  updatedBy?: string,
): SharedFileTreeManifest {
  return {
    version: 1,
    applicationId,
    updatedAt: new Date().toISOString(),
    ...(updatedBy ? { updatedBy } : {}),
    nodes: [],
    tombstones: [],
  };
}
function hasSharedFileTreeManifestValue(value: unknown): boolean {
  return !(
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim().length === 0)
  );
}
function parseSharedFileTreeManifestRecord(value: unknown): Record<string, unknown> | undefined {
  if (!hasSharedFileTreeManifestValue(value)) {
    return undefined;
  }
  if (isRecord(value)) {
    return value;
  }
  if (typeof value === 'string') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch (error) {
      throw shellError(
        () =>
          shellText('messages.sharedFileTreeManifestIsNotValidJsonParameter', {
            value1: errorMessage(error),
          }),
        {
          cause: error,
        },
      );
    }
    if (isRecord(parsed)) {
      return parsed;
    }
  }
  throw shellError(() => shellText('messages.sharedFileTreeManifestMustBeAnObject'));
}
function normalizeSharedFileTreeManifest(
  value: unknown,
  applicationId: string,
  updatedBy?: string,
): SharedFileTreeManifest {
  const raw = parseSharedFileTreeManifestRecord(value);
  if (!raw) {
    return createEmptySharedFileTreeManifest(applicationId, updatedBy);
  }
  if (hasOwnKey(raw, 'version') && raw.version !== 1) {
    throw shellError(() =>
      shellText('messages.unsupportedSharedFileTreeManifestVersionParameter', {
        value1: String(raw.version),
      }),
    );
  }
  const manifestApplicationId = firstString(raw, ['applicationId']);
  if (manifestApplicationId && manifestApplicationId !== applicationId) {
    throw shellError(() =>
      shellText('messages.sharedFileTreeManifestApplicationMismatchParameterParameter', {
        value1: manifestApplicationId,
        value2: applicationId,
      }),
    );
  }
  if (hasOwnKey(raw, 'nodes') && !Array.isArray(raw.nodes)) {
    throw shellError(() => shellText('messages.sharedFileTreeManifestNodesMustBeAnArray'));
  }
  if (hasOwnKey(raw, 'tombstones') && !Array.isArray(raw.tombstones)) {
    throw shellError(() => shellText('messages.sharedFileTreeManifestTombstonesMustBeAnArray'));
  }
  const nodes = Array.isArray(raw.nodes)
    ? raw.nodes.flatMap((item, index): SharedFileTreeNode[] => {
        if (!isRecord(item)) {
          throw shellError(() =>
            shellText('messages.sharedFileTreeNodeParameterMustBeAnObject', { value1: index }),
          );
        }
        const id = firstString(item, ['id']);
        const name = firstString(item, ['name']);
        if (!id || !name) {
          throw shellError(() =>
            shellText('messages.sharedFileTreeNodeParameterIsMissingIdOrName', { value1: index }),
          );
        }
        const now = Date.now();
        const parentId = normalizeParentId(item.parentId);
        const sortOrder = firstNumber(item, ['sortOrder']);
        const createdAt = normalizeTimestamp(item.createdAt, now);
        const updatedAt = normalizeTimestamp(item.updatedAt, createdAt);
        if (item.type === 'directory') {
          return [
            {
              id,
              type: 'directory',
              name,
              parentId,
              ...(sortOrder !== undefined ? { sortOrder } : {}),
              createdAt,
              updatedAt,
            },
          ];
        }
        const docType = firstString(item, ['docType']);
        if (item.type !== 'file' || !isWorkspaceSyncedDocType(docType)) {
          throw shellError(() =>
            shellText('messages.sharedFileTreeNodeParameterHasAnInvalidTypeOrFiletype', {
              value1: index,
            }),
          );
        }
        const remoteId = firstString(item, ['remoteId']) ?? id;
        const remoteUpdatedAt = firstNumber(item, [
          'remoteUpdatedAt',
          'lastRemoteUpdatedAt',
          'lastUpdateTime',
        ]);
        const lastUpdateTime = firstString(item, ['lastUpdateTime']);
        return [
          {
            id,
            type: 'file',
            docType,
            ...(docType === 'api'
              ? { apiTaskType: firstString(item, ['apiTaskType', 'taskType']) }
              : {}),
            name,
            parentId,
            ...(sortOrder !== undefined ? { sortOrder } : {}),
            remoteId,
            ...(typeof item.remoteModuleId === 'string'
              ? { remoteModuleId: item.remoteModuleId.trim() }
              : {}),
            createdAt,
            updatedAt,
            ...(lastUpdateTime ? { lastUpdateTime } : {}),
            ...(remoteUpdatedAt !== undefined ? { remoteUpdatedAt } : {}),
          },
        ];
      })
    : [];
  const tombstones = Array.isArray(raw.tombstones)
    ? raw.tombstones.flatMap((item, index): SharedFileTreeTombstone[] => {
        if (!isRecord(item)) {
          throw shellError(() =>
            shellText('messages.sharedFileTreeTombstoneParameterMustBeAnObject', { value1: index }),
          );
        }
        const id = firstString(item, ['id']);
        const deletedAt = firstString(item, ['deletedAt']);
        if (!id || !deletedAt) {
          throw shellError(() =>
            shellText('messages.sharedFileTreeTombstoneParameterIsMissingIdOrDeletedat', {
              value1: index,
            }),
          );
        }
        const docType = firstString(item, ['docType']);
        const remoteId = firstString(item, ['remoteId']);
        const deletedBy = firstString(item, ['deletedBy']);
        return [
          {
            id,
            ...(remoteId ? { remoteId } : {}),
            ...(isWorkspaceSyncedDocType(docType) ? { docType } : {}),
            deletedAt,
            ...(deletedBy ? { deletedBy } : {}),
          },
        ];
      })
    : [];
  const resolvedUpdatedBy = firstString(raw, ['updatedBy']) ?? updatedBy;
  const manifest: SharedFileTreeManifest = {
    version: 1,
    applicationId: manifestApplicationId ?? applicationId,
    updatedAt: firstString(raw, ['updatedAt']) ?? new Date().toISOString(),
    ...(resolvedUpdatedBy ? { updatedBy: resolvedUpdatedBy } : {}),
    nodes: excludeAgentRuntimeManifestNodes(nodes),
    tombstones,
  };
  validateSharedFileTreeManifest(manifest);
  return manifest;
}
function validateSharedFileTreeManifest(manifest: SharedFileTreeManifest): void {
  const nodeById = new Map<string, SharedFileTreeNode>();
  const remoteIds = new Set<string>();
  for (const node of manifest.nodes) {
    if (nodeById.has(node.id)) {
      throw shellError(() =>
        shellText('messages.sharedFileTreeManifestContainsDuplicateNodeIdParameter', {
          value1: node.id,
        }),
      );
    }
    if (/[\\/]/.test(node.name)) {
      throw shellError(() =>
        shellText('messages.sharedFileTreeNodeNameContainsAPathSeparatorParameter', {
          value1: node.id,
        }),
      );
    }
    if (node.type === 'file') {
      if (remoteIds.has(node.remoteId)) {
        throw shellError(() =>
          shellText('messages.sharedFileTreeManifestContainsDuplicateRemoteIdParameter', {
            value1: node.remoteId,
          }),
        );
      }
      remoteIds.add(node.remoteId);
    }
    nodeById.set(node.id, node);
  }
  const pathById = buildSharedFileTreeManifestPathMap(manifest, nodeById);
  const ownerByPath = new Map<string, string>();
  for (const node of manifest.nodes) {
    const path = pathById.get(node.id)?.toLocaleLowerCase();
    if (!path) {
      throw shellError(() =>
        shellText('messages.sharedFileTreeNodePathCouldNotBeResolvedParameter', {
          value1: node.id,
        }),
      );
    }
    const ownerId = ownerByPath.get(path);
    if (ownerId) {
      throw shellError(() =>
        shellText(
          'messages.sharedFileTreeManifestContainsDuplicatePathParameterParameterParameter',
          { value1: path, value2: ownerId, value3: node.id },
        ),
      );
    }
    ownerByPath.set(path, node.id);
  }
}
function buildSharedFileTreeManifestPathMap(
  manifest: SharedFileTreeManifest,
  knownNodeById?: Map<string, SharedFileTreeNode>,
): Map<string, string> {
  const nodeById = knownNodeById ?? new Map(manifest.nodes.map((node) => [node.id, node]));
  const pathById = new Map<string, string>();
  const resolving = new Set<string>();
  const resolvePath = (node: SharedFileTreeNode): string => {
    const cached = pathById.get(node.id);
    if (cached) {
      return cached;
    }
    if (resolving.has(node.id)) {
      throw shellError(() =>
        shellText('messages.sharedFileTreeManifestContainsAParentCycleAtParameter', {
          value1: node.id,
        }),
      );
    }
    resolving.add(node.id);
    let parentPath = '';
    if (node.parentId) {
      const parent = nodeById.get(node.parentId);
      if (!parent) {
        throw shellError(() =>
          shellText('messages.sharedFileTreeNodeHasAMissingParentParameter', { value1: node.id }),
        );
      }
      if (parent.type !== 'directory') {
        throw shellError(() =>
          shellText('messages.sharedFileTreeNodeParentIsNotADirectoryParameter', {
            value1: node.id,
          }),
        );
      }
      parentPath = resolvePath(parent);
    }
    const extension = node.type === 'file' ? DOC_TYPE_EXTENSIONS[node.docType] : '';
    const path = `${parentPath}/${node.name}${extension}`;
    pathById.set(node.id, path);
    resolving.delete(node.id);
    return path;
  };
  for (const node of manifest.nodes) {
    resolvePath(node);
  }
  return pathById;
}
const sharedTombstoneIndexCache = new WeakMap<
  SharedFileTreeManifest,
  {
    ids: Set<string>;
    remoteIds: Set<string>;
  }
>();
function hasSharedTombstone(
  manifest: SharedFileTreeManifest,
  input: {
    id?: string | undefined;
    remoteId?: string | undefined;
  },
): boolean {
  let index = sharedTombstoneIndexCache.get(manifest);
  if (!index) {
    index = {
      ids: new Set(manifest.tombstones.map((item) => item.id)),
      remoteIds: new Set(
        manifest.tombstones.flatMap((item) => (item.remoteId ? [item.remoteId] : [])),
      ),
    };
    sharedTombstoneIndexCache.set(manifest, index);
  }
  return Boolean(
    (input.id && index.ids.has(input.id)) ||
    (input.remoteId && index.remoteIds.has(input.remoteId)),
  );
}
function sharedManifestNodeToDiffItem(
  node: SharedFileTreeNode,
  reason: SharedFileTreeDiffItem['reason'],
  detail?: string | undefined,
): SharedFileTreeDiffItem {
  return {
    id: node.id,
    name: node.name,
    type: node.type,
    source: reason === 'metadataDifferent' ? 'both' : 'manifest',
    reason,
    ...(node.type === 'file'
      ? {
          docType: node.docType,
          ...(node.docType ? { docType: node.docType } : {}),
          ...(node.docType === 'api' ? { apiTaskType: node.apiTaskType } : {}),
        }
      : {}),
    parentId: node.parentId,
    ...(detail ? { detail } : {}),
  };
}
function sharedTombstoneToDiffItem(tombstone: SharedFileTreeTombstone): SharedFileTreeDiffItem {
  return {
    id: tombstone.id,
    name: tombstone.docType ? `${tombstone.docType}:${tombstone.id}` : tombstone.id,
    type: 'unknown',
    source: 'manifest',
    reason: 'manifestTombstone',
    ...(tombstone.docType ? { docType: tombstone.docType } : {}),
    detail: tombstone.deletedAt,
  };
}
function localSharedNodeToDiffItem(
  node: FSNodeMetadata,
  reason: SharedFileTreeDiffItem['reason'],
  detail?: string | undefined,
): LocalSharedFileTreeInspectionNode {
  return {
    id: node.id,
    name: node.name,
    type: node.type === 'directory' ? 'directory' : 'file',
    source: reason === 'metadataDifferent' ? 'both' : 'local',
    reason,
    ...(node.type === 'file' && node.docType ? { docType: node.docType } : {}),
    parentId: node.parentId,
    ...(detail ? { detail } : {}),
  };
}
function getSharedFileTreeMetadataDifferenceDetail(
  localNode: LocalSharedFileTreeInspectionNode,
  manifestNode: SharedFileTreeNode,
): string | undefined {
  const details: string[] = [];
  if (localNode.type !== manifestNode.type) {
    details.push(`类型: VFS ${localNode.type} / Manifest ${manifestNode.type}`);
  }
  if (localNode.name !== manifestNode.name) {
    details.push(`名称: VFS ${localNode.name} / Manifest ${manifestNode.name}`);
  }
  if ((localNode.parentId ?? null) !== manifestNode.parentId) {
    details.push(
      `父级: VFS ${localNode.parentId ?? 'root'} / Manifest ${manifestNode.parentId ?? 'root'}`,
    );
  }
  if (
    localNode.type === 'file' &&
    manifestNode.type === 'file' &&
    (localNode.docType ?? null) !== (manifestNode.docType ?? null)
  ) {
    details.push(
      `文档类型: VFS ${localNode.docType ?? 'unknown'} / Manifest ${manifestNode.docType ?? 'unknown'}`,
    );
  }
  return details.length > 0 ? details.join('；') : undefined;
}
function excludeAgentRuntimeManifestNodes(nodes: SharedFileTreeNode[]): SharedFileTreeNode[] {
  const childIdsByParentId = new Map<string | null, string[]>();
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  for (const node of nodes) {
    const childIds = childIdsByParentId.get(node.parentId) ?? [];
    childIds.push(node.id);
    childIdsByParentId.set(node.parentId, childIds);
  }
  const excludedIds = new Set<string>();
  const visit = (nodeId: string) => {
    if (excludedIds.has(nodeId)) {
      return;
    }
    excludedIds.add(nodeId);
    for (const childId of childIdsByParentId.get(nodeId) ?? []) {
      visit(childId);
    }
  };
  for (const node of nodes) {
    if (node.name === '.agent-runtime') {
      visit(node.id);
    }
  }
  if (excludedIds.size === 0) {
    return nodes;
  }
  return nodes.filter((node) => nodeById.has(node.id) && !excludedIds.has(node.id));
}
function collectDescendantNodes(nodes: FSNodeMetadata[], rootId: string): FSNodeMetadata[] {
  const result: FSNodeMetadata[] = [];
  const collect = (nodeId: string) => {
    const node = nodes.find((item) => item.id === nodeId);
    if (node) {
      result.push(node);
    }
    for (const child of nodes) {
      if (child.parentId === nodeId) {
        collect(child.id);
      }
    }
  };
  collect(rootId);
  return result;
}
function getLocalNodeDepth(node: FSNodeMetadata, nodeById: Map<string, FSNodeMetadata>): number {
  let depth = 0;
  let parentId = node.parentId;
  const visited = new Set<string>();
  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    depth += 1;
    parentId = nodeById.get(parentId)?.parentId ?? null;
  }
  return depth;
}
function buildRecycleFile(
  row: Record<string, unknown>,
  config: {
    idKey: string;
    nameKey: string;
    docType: RecycleFileMetadata['docType'];
    extension: string;
  },
): RecycleFileMetadata | undefined {
  const id = firstString(row, [config.idKey]);
  if (!id) {
    return undefined;
  }
  const name = firstString(row, [config.nameKey, 'name']) ?? id;
  const moduleId = firstString(row, ['moduleId']);
  const createdAt = firstNumber(row, ['createTime', 'createdAt']);
  const updatedAt = firstNumber(row, ['lastUpdateTime', 'updateTime', 'updatedAt']);
  return {
    id,
    name,
    docType: config.docType,
    path: `/回收站/${name}.${config.extension}`,
    ...(moduleId ? { moduleId } : {}),
    ...(createdAt !== undefined ? { createdAt } : {}),
    ...(updatedAt !== undefined ? { updatedAt } : {}),
  };
}
function isGatewayDocument(content: unknown): content is GatewayDocumentSchema {
  return isRecord(content) && content.type === 'api-gateway' && Array.isArray(content.nodes);
}
function getNodeName(node: FSNodeMetadata, content: FileContent): string {
  if (isRecord(content) && content.type === 'database-er-module-table-design') return node.name;
  if (
    node.docType === 'tableDesign' &&
    isRecord(content) &&
    typeof content.name === 'string' &&
    content.name.trim()
  ) {
    return content.name.trim();
  }
  if (
    node.docType === 'tableDesign' &&
    isRecord(content) &&
    typeof content.resourceName === 'string' &&
    content.resourceName.trim()
  ) {
    return content.resourceName.trim();
  }
  return node.name;
}
async function decorateDbNodeDisplayName(
  _projectId: string,
  _baseVfs: VirtualFileSystemAdapter,
  node: FSNodeMetadata,
): Promise<FSNodeMetadata> {
  return node.docType === 'tableDesign' && node.displayName
    ? { ...node, name: node.displayName }
    : node;
}
export class LocodeSyncedVfsAdapter implements VirtualFileSystemAdapter {
  private readonly debugId = ++syncedVfsAdapterDebugSeq;
  private readonly baseVfs: VirtualFileSystemAdapter;
  private readonly client: LocodeApiClient;
  private readonly syncPersistence: WorkspaceSyncPersistenceCapability;
  private readonly workspaceSyncClient: LocodeWorkspaceSyncClient;
  private readonly workspaceSyncOutboxByProject = new Map<string, WorkspaceSyncOutbox>();
  private readonly workspaceSyncBootstrapByProject = new Map<
    string,
    { promise: Promise<void>; controller: AbortController }
  >();
  private readonly workspaceSyncInitializedProjects = new Set<string>();
  private readonly workspaceSyncReadyProjects = new Set<string>();
  private readonly workspaceGenerationSnapshotRequiredProjects = new Set<string>();
  private readonly workspaceStoredGenerationByProject = new Map<string, string | undefined>();
  private readonly workspaceSyncRetryAfterByProject = new Map<string, number>();
  private readonly workspaceSyncBootstrapRetryTimerByProject = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();
  private readonly workspaceSyncBootstrapErrorByProject = new Map<string, string>();
  private readonly workspacePullByProject = new Map<string, Promise<WorkspaceSyncSummary>>();
  private readonly workspacePullGenerationByProject = new Map<string, number>();
  private readonly workspacePullAbortByProject = new Map<string, AbortController>();
  private readonly recoveryControllers = new Set<AbortController>();
  private readonly recoveryRequests = new Map<
    string,
    { signature: string; promise: Promise<RemoteFileRecoveryResult> }
  >();
  private readonly workspaceContentLoads = new Map<
    string,
    {
      promise: Promise<FileContent>;
      controller: AbortController;
    }
  >();
  private readonly workspaceListenersByProject = new Map<
    string,
    Set<(notification?: WorkspaceChangeNotification) => void>
  >();
  private readonly workspaceBroadcastChannel: BroadcastChannel | undefined;
  private disposed = false;
  private lastWorkspaceOperationCreatedAt = 0;
  private readonly initializePromisesByProject = new Map<string, Promise<void>>();
  private readonly initializedProjectIds = new Set<string>();
  private readonly apiSwaggerDocCache = new Map<
    string,
    {
      lastUpdateTime?: string | undefined;
      hasSwaggerDoc: boolean;
    }
  >();
  constructor(private readonly options: LocodeSyncedVfsOptions) {
    this.baseVfs =
      options.baseVfs ??
      new IndexedDBFileSystemAdapter({ syncDigestMigration: draftDigestMigration });
    this.client = options.client ?? new LocodeApiClient();
    if (!hasWorkspaceSyncPersistence(this.baseVfs))
      throw shellError(() =>
        shellText('messages.workspaceStorageMustSupportSynchronizationTransactions'),
      );
    this.syncPersistence = this.baseVfs;
    this.workspaceSyncClient = new LocodeWorkspaceSyncClient(options.applicationId, this.client);
    this.workspaceBroadcastChannel =
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(
            `locode-workspace-sync:${options.applicationId}:${options.scopeKey ?? 'unscoped'}`,
          )
        : undefined;
    if (this.workspaceBroadcastChannel) {
      this.workspaceBroadcastChannel.onmessage = (event: MessageEvent<unknown>) => {
        if (!isRecord(event.data)) return;
        const projectId = firstString(event.data, ['projectId']);
        if (!projectId) return;
        const changedFileIds = Array.isArray(event.data.changedFileIds)
          ? event.data.changedFileIds.filter((id): id is string => typeof id === 'string')
          : [];
        this.notifyWorkspace(projectId, {
          ...(event.data.recycleChanged === true ? { recycleChanged: true } : {}),
          ...(changedFileIds.length ? { changedFileIds } : {}),
        });
        if (
          event.data.kind === 'committed' &&
          this.workspaceSyncInitializedProjects.has(projectId)
        ) {
          void this.requestRemotePull(projectId).catch(() => undefined);
        }
      };
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this.handleWorkspaceResume);
      window.addEventListener('online', this.handleWorkspaceResume);
    }
  }
  get capabilities(): NonNullable<VirtualFileSystemAdapter['capabilities']> {
    return { ...this.baseVfs.capabilities, localRuntimeIdentity: false };
  }
  private debug(
    event: string,
    details: Record<string, unknown> = {},
    options?: {
      stack?: boolean;
    },
  ): void {
    logSyncedVfsDebug(
      event,
      {
        adapterId: this.debugId,
        applicationId: this.options.applicationId,
        ...details,
      },
      options,
    );
  }
  private nextWorkspaceOperationTimestamp(): number {
    this.lastWorkspaceOperationCreatedAt = Math.max(
      Date.now(),
      this.lastWorkspaceOperationCreatedAt + 1,
    );
    return this.lastWorkspaceOperationCreatedAt;
  }
  private listDraftLinks(projectId: string): Promise<LocodeDraftLink[]> {
    const scopeKey = this.options.scopeKey?.trim();
    return scopeKey ? listLocodeDraftLinks(projectId, scopeKey) : listLocodeDraftLinks(projectId);
  }
  private loadDraftLink(projectId: string, fileId: string): Promise<LocodeDraftLink | undefined> {
    const scopeKey = this.options.scopeKey?.trim();
    return scopeKey
      ? loadLocodeDraftLink(projectId, fileId, scopeKey)
      : loadLocodeDraftLink(projectId, fileId);
  }
  private saveDraftLink(link: LocodeDraftLink): Promise<void> {
    const scopeKey = this.options.scopeKey?.trim();
    return scopeKey ? saveLocodeDraftLink(link, scopeKey) : saveLocodeDraftLink(link);
  }
  private saveDraftLinks(links: LocodeDraftLink[]): Promise<void> {
    const scopeKey = this.options.scopeKey?.trim();
    return scopeKey ? saveLocodeDraftLinks(links, scopeKey) : saveLocodeDraftLinks(links);
  }
  private removeDraftLink(projectId: string, fileId: string): Promise<void> {
    const scopeKey = this.options.scopeKey?.trim();
    return scopeKey
      ? removeLocodeDraftLink(projectId, fileId, scopeKey)
      : removeLocodeDraftLink(projectId, fileId);
  }
  private removeDraftLinks(projectId: string, fileIds: string[]): Promise<void> {
    const scopeKey = this.options.scopeKey?.trim();
    return scopeKey
      ? removeLocodeDraftLinks(projectId, fileIds, scopeKey)
      : removeLocodeDraftLinks(projectId, fileIds);
  }
  private async decorateVisibleWorkspaceNodes(
    projectId: string,
    nodes: FSNodeMetadata[],
    includeHiddenNodes = false,
  ): Promise<FSNodeMetadata[]> {
    const links = await listLocodeDraftLinkMetadata(projectId, this.options.scopeKey).catch(
      () => [],
    );
    const linkByFileId = new Map(links.map((link) => [link.fileId, link]));
    const recoveryFileIds = new Set(
      links.filter((link) => link.visibility === 'recovery').map((link) => link.fileId),
    );
    const visibleNodes = nodes.filter(
      (node) =>
        !recoveryFileIds.has(node.id) &&
        (includeHiddenNodes ||
          node.type !== 'file' ||
          node.docType !== 'tableDesign' ||
          !isLocodeDatabaseSnapshotFileName(node.name)),
    );
    const dbDecoratedNodes = await Promise.all(
      visibleNodes.map((node) => decorateDbNodeDisplayName(projectId, this.baseVfs, node)),
    );
    const syncDecoratedNodes = dbDecoratedNodes.map((node) => {
      if (node.type !== 'file') return node;
      const link = linkByFileId.get(node.id);
      if (!link) return node;
      return {
        ...node,
        remoteId:
          link.remoteExists !== false &&
          (link.remoteExists === true || link.syncStatus === 'synced' || node.remoteNodeRevision)
            ? link.remoteId
            : undefined,
        syncStatus:
          node.syncStatus ??
          (link.syncStatus === 'synced' ? ('clean' as const) : ('pending' as const)),
      };
    });
    return await this.decorateCachedApiSwaggerNodes(syncDecoratedNodes, linkByFileId);
  }
  private async filterVisibleSearchResult(
    projectId: string,
    result: WorkspaceSearchResult,
  ): Promise<WorkspaceSearchResult> {
    const visibleFileIds = new Set(
      (await this.getSnapshot(projectId)).nodes
        .filter((node) => node.type === 'file')
        .map((node) => node.id),
    );
    return {
      ...result,
      matches: result.matches.filter((match) => visibleFileIds.has(match.fileId)),
      ...(result.unavailableFileIds
        ? { unavailableFileIds: result.unavailableFileIds.filter((id) => visibleFileIds.has(id)) }
        : {}),
    };
  }
  async initialize(projectId: string): Promise<void> {
    if (this.initializedProjectIds.has(projectId)) {
      return;
    }
    const inflight = this.initializePromisesByProject.get(projectId);
    if (inflight) {
      return await inflight;
    }
    const initializationKey = `${this.options.applicationId}:${projectId}:${this.options.scopeKey ?? 'unscoped'}:${'v2'}`;
    let sharedInitialization = sharedFileTreeInitializationByProject.get(initializationKey);
    if (!sharedInitialization) {
      sharedInitialization = (async () => {
        this.debug('initialize:start', { projectId }, { stack: true });
        await this.baseVfs.initialize(projectId);
        this.debug('initialize:done', { projectId });
      })().finally(() => {
        if (sharedFileTreeInitializationByProject.get(initializationKey) === sharedInitialization) {
          sharedFileTreeInitializationByProject.delete(initializationKey);
        }
      });
      sharedFileTreeInitializationByProject.set(initializationKey, sharedInitialization);
    }
    const initialization = sharedInitialization
      .then(() => {
        this.initializedProjectIds.add(projectId);
      })
      .finally(() => {
        if (this.initializePromisesByProject.get(projectId) === initialization) {
          this.initializePromisesByProject.delete(projectId);
        }
      });
    this.initializePromisesByProject.set(projectId, initialization);
    await initialization;
    {
      void this.ensureWorkspaceSyncReady(projectId).catch((error) => {
        this.debug('workspace-sync:background-bootstrap-failed', {
          projectId,
          message: errorMessage(error),
        });
      });
    }
  }
  private async observeWorkspaceProjectVersion(
    projectId: string,
    version: WorkspaceProjectVersion,
  ): Promise<boolean> {
    requireProjectVersion(version);
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    const established = outbox.getEstablishedGeneration();
    if (established !== undefined) {
      outbox.configureGeneration(version.generation);
      outbox.getGeneration(); // Different generations freeze this editor, including newly created jobs.
    } else {
      const [stored, records, states, conflicts] = await Promise.all([
        this.syncPersistence.getWorkspaceMeta<string>(projectId, 'workspace-sync:generation'),
        readOutboxMetadata(this.syncPersistence, projectId),
        this.syncPersistence.listFileSyncStates(projectId),
        readConflictMetadata(this.syncPersistence, projectId),
      ]);
      const pending =
        records.length > 0 ||
        conflicts.length > 0 ||
        states.some((state) =>
          ['local-only', 'pending', 'syncing', 'conflict', 'error', 'recovery'].includes(
            state.status,
          ),
        );
      if (pending) {
        if (!isProjectCounter(stored)) outbox.rejectGeneration('PROJECT_GENERATION_REQUIRED');
        if (stored !== version.generation) outbox.rejectGeneration('PROJECT_GENERATION_CHANGED');
        if (records.some((record) => !isProjectCounter(record.expectedGeneration)))
          outbox.rejectGeneration('PROJECT_GENERATION_REQUIRED');
        if (records.some((record) => record.expectedGeneration !== version.generation))
          outbox.rejectGeneration('PROJECT_GENERATION_CHANGED');
      }
      outbox.configureGeneration(version.generation);
      if (stored !== version.generation) {
        this.workspaceGenerationSnapshotRequiredProjects.add(projectId);
        this.workspaceStoredGenerationByProject.set(projectId, stored);
      }
      await this.syncPersistence.putWorkspaceMeta(projectId, {
        key: 'workspace-sync:project-revision',
        value: version.projectRevision,
        updatedAt: Date.now(),
      });
      return stored !== version.generation; // A clean new editor requires a full snapshot of the new epoch.
    }
    await this.syncPersistence.putWorkspaceMeta(projectId, {
      key: 'workspace-sync:project-revision',
      value: version.projectRevision,
      updatedAt: Date.now(),
    });
    return this.workspaceGenerationSnapshotRequiredProjects.has(projectId);
  }

  private async getWorkspaceSyncSnapshot(
    projectId: string,
    signal?: AbortSignal,
  ): Promise<WorkspaceSyncSnapshotResponse> {
    const snapshot = await this.workspaceSyncClient.getSnapshot(signal);
    signal?.throwIfAborted();
    await this.observeWorkspaceProjectVersion(projectId, snapshot);
    return snapshot;
  }

  /** Recovery inspection never adopts the remote epoch or changes the local write barrier. */
  private async readWorkspaceSyncSnapshotForInspection(
    signal?: AbortSignal,
  ): Promise<WorkspaceSyncSnapshotResponse> {
    const snapshot = await this.workspaceSyncClient.getSnapshot(signal);
    requireProjectVersion(snapshot);
    if (
      snapshot.mode !== 'v2' ||
      !isProjectCounter(snapshot.revision) ||
      snapshot.applicationId !== this.options.applicationId ||
      !isRecord(snapshot.fileTree) ||
      snapshot.fileTree.applicationId !== this.options.applicationId ||
      !Array.isArray(snapshot.fileTree.nodes) ||
      !Array.isArray(snapshot.fileTree.tombstones)
    )
      throw shellError(() =>
        shellText('messages.theCompleteRemoteTreeCouldNotBeVerifiedLocalRecordsWereKept'),
      );
    return snapshot;
  }

  private async getWorkspaceSyncChanges(
    projectId: string,
    sinceRevision: string,
    signal?: AbortSignal,
  ) {
    const changes = await this.workspaceSyncClient.getChanges(sinceRevision, signal);
    signal?.throwIfAborted();
    const fullSnapshotRequired = await this.observeWorkspaceProjectVersion(projectId, changes);
    return fullSnapshotRequired ? { ...changes, resetRequired: true } : changes;
  }

  private async ensureWorkspaceSyncReady(projectId: string): Promise<void> {
    if (this.workspaceSyncReadyProjects.has(projectId)) return;
    const inflight = this.workspaceSyncBootstrapByProject.get(projectId);
    if (inflight) {
      return await inflight.promise;
    }
    if ((this.workspaceSyncRetryAfterByProject.get(projectId) ?? 0) > Date.now()) return;
    const controller = new AbortController();
    const bootstrap = this.bootstrapWorkspaceSync(projectId, controller.signal)
      .then(() => {
        controller.signal.throwIfAborted();
        this.workspaceSyncReadyProjects.add(projectId);
        this.workspaceSyncRetryAfterByProject.delete(projectId);
        this.clearWorkspaceSyncBootstrapRetry(projectId);
        this.workspaceSyncBootstrapErrorByProject.delete(projectId);
      })
      .catch(async (error) => {
        if (controller.signal.aborted) return;
        const storedGeneration = await this.syncPersistence.getWorkspaceMeta<string>(
          projectId,
          'workspace-sync:generation',
        );
        if (controller.signal.aborted) return;
        if (
          isProjectCounter(storedGeneration) &&
          !(await this.ensureWorkspaceSyncOutbox(projectId)).getEstablishedGeneration()
        ) {
          (await this.ensureWorkspaceSyncOutbox(projectId)).configureGeneration(storedGeneration);
        }
        this.workspaceSyncBootstrapErrorByProject.set(projectId, errorMessage(error));
        const storedRevision =
          (await this.syncPersistence!.getWorkspaceMeta<string>(
            projectId,
            'workspace-sync:revision',
          )) ?? '0';
        if (controller.signal.aborted) return;
        this.workspaceSyncInitializedProjects.add(projectId);
        (await this.ensureWorkspaceSyncOutbox(projectId)).configure(
          storedRevision,
          Date.now(),
          true,
        );
        const retryAt =
          Date.now() + Math.max(1, this.options.workspaceSyncBootstrapRetryMs ?? 5000);
        this.workspaceSyncRetryAfterByProject.set(projectId, retryAt);
        this.scheduleWorkspaceSyncBootstrapRetry(projectId, retryAt);
        this.debug('workspace-sync:offline-local-mode', {
          projectId,
          message: errorMessage(error),
        });
        await this.syncPersistence!.putWorkspaceMeta(projectId, {
          key: 'workspace-sync:last-error',
          value: errorMessage(error),
          updatedAt: Date.now(),
        });
        this.notifyWorkspace(projectId);
      })
      .finally(() => {
        if (this.workspaceSyncBootstrapByProject.get(projectId)?.promise === bootstrap) {
          this.workspaceSyncBootstrapByProject.delete(projectId);
        }
      });
    this.workspaceSyncBootstrapByProject.set(projectId, { promise: bootstrap, controller });
    return await bootstrap;
  }
  private scheduleWorkspaceSyncBootstrapRetry(projectId: string, retryAt: number): void {
    this.clearWorkspaceSyncBootstrapRetry(projectId);
    const retry = () => {
      const remaining = retryAt - Date.now();
      if (remaining > 0) {
        this.workspaceSyncBootstrapRetryTimerByProject.set(
          projectId,
          setTimeout(retry, remaining + 1),
        );
        return;
      }
      this.workspaceSyncBootstrapRetryTimerByProject.delete(projectId);
      if (this.disposed) return;
      void this.ensureWorkspaceSyncReady(projectId).catch(() => undefined);
    };
    this.workspaceSyncBootstrapRetryTimerByProject.set(
      projectId,
      setTimeout(retry, Math.max(0, retryAt - Date.now()) + 1),
    );
  }
  private clearWorkspaceSyncBootstrapRetry(projectId: string): void {
    const timer = this.workspaceSyncBootstrapRetryTimerByProject.get(projectId);
    if (timer !== undefined) clearTimeout(timer);
    this.workspaceSyncBootstrapRetryTimerByProject.delete(projectId);
  }
  private async bootstrapWorkspaceSync(projectId: string, signal: AbortSignal): Promise<void> {
    const persistence = this.syncPersistence!;
    await this.repairGenerationRecoveryLinks(projectId, signal);
    signal.throwIfAborted();
    const [storedMode, storedRevision, cacheVersion, apiMetadataVersion] = await Promise.all([
      persistence.getWorkspaceMeta<'v2'>(projectId, 'workspace-sync:mode'),
      persistence.getWorkspaceMeta<string>(projectId, 'workspace-sync:revision'),
      persistence.getWorkspaceMeta<number>(projectId, 'workspace-sync:cache-version'),
      persistence.getWorkspaceMeta<number>(projectId, 'workspace-sync:api-metadata-version'),
    ]);
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    if (storedMode === 'v2') {
      this.workspaceSyncInitializedProjects.add(projectId);
      outbox.configure(storedRevision ?? '0', Date.now(), true);
    }
    if (
      storedMode === 'v2' &&
      cacheVersion === 3 &&
      apiMetadataVersion === WORKSPACE_API_METADATA_VERSION &&
      (await this.hasCachedOntologyModuleMetadata(projectId)) &&
      storedRevision !== undefined &&
      (await this.bootstrapWorkspaceSyncFromChanges(projectId, outbox, signal))
    ) {
      await this.recoverUnqueuedLocalWorkspaceChanges(projectId);
      void outbox.flush();
      return;
    }
    const snapshot = await this.getWorkspaceSyncSnapshot(projectId, signal);
    if (snapshot.mode !== 'v2')
      throw shellError(() =>
        shellText(
          'messages.theWorkspaceSupportsOnlyTheCurrentSynchronizationProtocolRepairTheDevelopmentDatabase',
        ),
      );
    await this.recoverPreparingWorkspaceOperations(projectId, outbox, signal);
    signal.throwIfAborted();
    this.workspaceSyncInitializedProjects.add(projectId);
    await this.applyWorkspaceSyncSnapshot(projectId, snapshot, { signal });
    signal.throwIfAborted();
    outbox.configure(snapshot.revision, Date.now());
    if (snapshot.mode === 'v2') {
      await this.recoverUnqueuedLocalWorkspaceChanges(projectId);
      void outbox.flush();
    }
  }
  private async repairGenerationRecoveryLinks(
    projectId: string,
    signal: AbortSignal,
  ): Promise<void> {
    const key = 'workspace-sync:generation-recovery-links';
    const marker = await this.syncPersistence.getWorkspaceMeta<{ generation: string } | null>(
      projectId,
      key,
    );
    if (!marker) return;
    await withWorkspaceMaintenance(this.maintenanceScope(projectId), ['*'], async () => {
      signal.throwIfAborted();
      const [current, storedGeneration, snapshot] = await Promise.all([
        this.syncPersistence.getWorkspaceMeta<{ generation: string } | null>(projectId, key),
        this.syncPersistence.getWorkspaceMeta<string>(projectId, 'workspace-sync:generation'),
        this.syncPersistence.getWorkspaceSnapshot(projectId),
      ]);
      if (!current) return;
      if (current.generation !== storedGeneration)
        throw shellError(() => shellText('messages.generationRecoveryRemoteChanged'));
      await this.saveDraftLinks(
        snapshot.nodes.flatMap((node): LocodeDraftLink[] =>
          node.type === 'file' && node.remoteId
            ? [
                {
                  projectId,
                  fileId: node.id,
                  docType: node.docType!,
                  remoteId: node.remoteId,
                  remoteExists: true,
                  syncStatus: 'synced',
                  visibility: 'workspace',
                  updatedAt: new Date().toISOString(),
                },
              ]
            : [],
        ),
      );
      await this.syncPersistence.putWorkspaceMeta(projectId, {
        key,
        value: null,
        updatedAt: Date.now(),
      });
    });
  }
  private async hasCachedOntologyModuleMetadata(projectId: string): Promise<boolean> {
    const nodes = await this.baseVfs.listTree(projectId);
    return hasOntologyModuleMetadata(
      nodes.filter(
        (node) =>
          node.remoteNodeRevision !== undefined ||
          node.remoteContentRevision !== undefined ||
          node.syncStatus === 'clean' ||
          node.syncStatus === 'metadata-only',
      ),
    );
  }
  private async bootstrapWorkspaceSyncFromChanges(
    projectId: string,
    outbox: WorkspaceSyncOutbox,
    signal: AbortSignal,
  ): Promise<boolean> {
    const persistence = this.syncPersistence!;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const sinceRevision =
        (await persistence.getWorkspaceMeta<string>(projectId, 'workspace-sync:revision')) ??
        outbox.getRevision();
      const changes = await this.getWorkspaceSyncChanges(projectId, sinceRevision, signal);
      if (changes.mode !== 'v2' || changes.resetRequired) return false;
      await this.recoverPreparingWorkspaceOperations(projectId, outbox, signal);
      signal.throwIfAborted();
      if (
        changes.changes.some(
          (change) =>
            change.requiresSnapshot === true ||
            change.nodes === undefined ||
            change.deletedNodeIds === undefined,
        )
      ) {
        return false;
      }
      const applied =
        changes.changes.length > 0
          ? await this.applyWorkspaceSyncChanges(
              projectId,
              changes.changes,
              sinceRevision,
              changes.revision,
              signal,
            )
          : (await this.advanceWorkspaceRevision(projectId, changes.revision, signal)) ===
            changes.revision;
      if (applied) {
        this.workspaceSyncInitializedProjects.add(projectId);
        outbox.configure(changes.revision, Date.now());
        return true;
      }
    }
    return false;
  }
  private async ensureWorkspaceSyncOutbox(projectId: string): Promise<WorkspaceSyncOutbox> {
    const existing = this.workspaceSyncOutboxByProject.get(projectId);
    if (existing) return existing;
    const outbox = new WorkspaceSyncOutbox(
      projectId,
      this.syncPersistence!,
      this.workspaceSyncClient,
      {
        canSend: async (record) => {
          const conflicts = await readConflictMetadata(this.syncPersistence, projectId);
          if (
            conflicts.some(
              (conflict) =>
                conflict.id.startsWith('metadata-alias:') &&
                record.aggregateIds.includes(conflict.fileId),
            )
          )
            return false;
          const archived = await Promise.all(
            record.aggregateIds.map((fileId) => this.getArchivedMetadataAlias(projectId, fileId)),
          );
          return archived.every((marker) => !marker);
        },
        onCommitted: async (record, response) => {
          await this.handleWorkspaceCommit(projectId, record, response);
        },
        onChanged: () => this.notifyWorkspace(projectId),
      },
    );
    this.workspaceSyncOutboxByProject.set(projectId, outbox);
    return outbox;
  }
  private async applyWorkspaceSyncSnapshot(
    projectId: string,
    snapshot: WorkspaceSyncSnapshotResponse,
    options: {
      expectedRevision?: string | undefined;
      replaceGeneration?: { expectedGeneration: string } | undefined;
      notify?: boolean | undefined;
      signal?: AbortSignal;
    } = {},
  ): Promise<boolean> {
    return await runSharedFileTreeExclusive(this.options.applicationId, () =>
      this.applyWorkspaceSyncSnapshotUnlocked(projectId, snapshot, options),
    );
  }
  private async applyWorkspaceSyncSnapshotUnlocked(
    projectId: string,
    snapshot: WorkspaceSyncSnapshotResponse,
    options: {
      expectedRevision?: string | undefined;
      replaceGeneration?: { expectedGeneration: string } | undefined;
      notify?: boolean | undefined;
      signal?: AbortSignal;
    },
  ): Promise<boolean> {
    if (this.disposed) throw new DOMException('Workspace adapter disposed', 'AbortError');
    options.signal?.throwIfAborted();
    const persistence = this.syncPersistence!;
    if (
      options.expectedRevision !== undefined &&
      (await persistence.getWorkspaceMeta<string>(projectId, 'workspace-sync:revision')) !==
        options.expectedRevision
    )
      return false;
    const manifest = normalizeSharedFileTreeManifest(
      snapshot.fileTree,
      this.options.applicationId,
      this.options.getUserCode?.(),
    );
    const cacheVersion = await persistence.getWorkspaceMeta<number>(
      projectId,
      'workspace-sync:cache-version',
    );
    const firstV2Bootstrap = cacheVersion !== 2 && cacheVersion !== 3;
    // A committed project replacement owns the complete clean cache. Let the
    // atomic generation/dirty checks remove obsolete mirrors; quarantining them
    // first would manufacture recovery work and block that same replacement.
    const migratedFileIds = options.replaceGeneration
      ? []
      : await this.quarantineManifestExternalLocalFiles(projectId, manifest);
    if (migratedFileIds.length > 0) {
      const migratedLinks = new Map(
        (await this.listDraftLinks(projectId)).map((link) => [link.fileId, link]),
      );
      await Promise.all(
        migratedFileIds.map(async (fileId) => {
          const [node, currentState] = await Promise.all([
            this.baseVfs.getNode(projectId, fileId),
            this.syncPersistence!.getFileSyncState(projectId, fileId),
          ]);
          const link = migratedLinks.get(fileId);
          if (link?.visibility === 'recovery' && node?.type === 'file') {
            if (
              currentState &&
              ['local-only', 'pending', 'syncing', 'conflict', 'error'].includes(
                currentState.status,
              )
            )
              return;
            await this.syncPersistence!.putFileSyncState(projectId, {
              ...(currentState ?? {}),
              fileId,
              docType: node.docType,
              remoteId: link.remoteId,
              status: 'recovery',
              localRevision: currentState?.localRevision ?? 0,
              updatedAt: Date.now(),
            });
          } else if (currentState?.status === 'recovery') {
            await this.syncPersistence!.putFileSyncState(projectId, {
              ...currentState,
              status: link?.syncStatus === 'synced' ? 'clean' : 'conflict',
              updatedAt: Date.now(),
            });
          }
        }),
      );
    }
    const pathById = buildSharedFileTreeManifestPathMap(manifest);
    const rawNodeById = new Map(
      snapshot.fileTree.nodes
        .filter((node) => typeof node.id === 'string')
        .map((node) => [node.id, node]),
    );
    const entries: WorkspaceRemoteMetadataEntry[] = manifest.nodes.map((node) => {
      const raw = rawNodeById.get(node.id);
      const remoteNodeRevision = raw?.nodeRevision;
      const remoteContentRevision = raw?.contentRevision;
      const metadata: FSNodeMetadata = {
        id: node.id,
        name: node.name,
        type: node.type,
        ...(node.type === 'file'
          ? {
              docType: node.docType,
              ...(node.docType ? { docType: node.docType } : {}),
              ...(typeof node.remoteModuleId === 'string'
                ? { remoteModuleId: node.remoteModuleId }
                : {}),
              ...(node.docType === 'api' ? { apiTaskType: node.apiTaskType } : {}),
            }
          : {}),
        parentId: node.parentId,
        path: pathById.get(node.id)!,
        createdAt: node.createdAt,
        updatedAt: node.updatedAt,
        ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
        ...(remoteNodeRevision ? { remoteNodeRevision } : {}),
        ...(remoteContentRevision ? { remoteContentRevision } : {}),
      };
      const state: WorkspaceFileSyncState = {
        fileId: node.id,
        ...(node.type === 'file' ? { docType: node.docType, remoteId: node.remoteId } : {}),
        status: 'clean',
        localRevision: 0,
        ...(remoteNodeRevision ? { remoteNodeRevision } : {}),
        ...(remoteContentRevision ? { remoteContentRevision } : {}),
        updatedAt: Date.now(),
      };
      return { node: metadata, state };
    });
    const result = await persistence.applyRemoteMetadataSnapshot(
      projectId,
      entries,
      manifest.tombstones.map((tombstone) => tombstone.id),
      {
        mode: 'replace',
        recordConflicts: true,
        revision: snapshot.revision,
        projectVersion: {
          generation: snapshot.generation,
          projectRevision: snapshot.projectRevision,
        },
        ...(options.replaceGeneration
          ? { replaceGeneration: options.replaceGeneration }
          : this.workspaceGenerationSnapshotRequiredProjects.has(projectId)
            ? {
                replaceGeneration: {
                  expectedGeneration: this.workspaceStoredGenerationByProject.get(projectId),
                },
              }
            : {}),
        ...(options.expectedRevision !== undefined
          ? { expectedRevision: options.expectedRevision }
          : {}),
        invalidateUntrackedContent:
          firstV2Bootstrap ||
          Boolean(options.replaceGeneration) ||
          this.workspaceGenerationSnapshotRequiredProjects.has(projectId),
      },
    );
    if (!result.applied) return false;
    this.workspaceGenerationSnapshotRequiredProjects.delete(projectId);
    this.workspaceStoredGenerationByProject.delete(projectId);
    await this.releaseRestoredFiles(
      projectId,
      entries.map((entry) => entry.node.id),
      snapshot.revision,
    );

    const [existingLinks, appliedStates] = await Promise.all([
      this.listDraftLinks(projectId).catch(() => []),
      persistence.listFileSyncStates(projectId),
    ]);
    const existingLinkById = new Map(existingLinks.map((link) => [link.fileId, link]));
    const appliedStateById = new Map(appliedStates.map((state) => [state.fileId, state]));
    const links = manifest.nodes.flatMap((node): LocodeDraftLink[] => {
      if (node.type !== 'file') return [];
      const existingLink = existingLinkById.get(node.id);
      const state = appliedStateById.get(node.id);
      const localPending = Boolean(
        state &&
        ['local-only', 'pending', 'syncing', 'conflict', 'error', 'recovery'].includes(
          state.status,
        ),
      );
      return [
        {
          projectId,
          fileId: node.id,
          docType: node.docType,
          remoteId: node.remoteId,
          syncStatus: localPending ? 'pending' : 'synced',
          visibility:
            localPending && existingLink?.visibility === 'recovery' ? 'recovery' : 'workspace',
          ...(localPending && existingLink?.orphanReason
            ? { orphanReason: existingLink.orphanReason }
            : {}),
          ...(existingLink?.lastSyncedDigest
            ? { lastSyncedDigest: existingLink.lastSyncedDigest }
            : {}),
          ...(existingLink?.lastPublishedDigest
            ? { lastPublishedDigest: existingLink.lastPublishedDigest }
            : {}),
          ...(node.lastUpdateTime ? { lastRemoteUpdateTime: node.lastUpdateTime } : {}),
          ...(node.remoteUpdatedAt !== undefined
            ? { lastRemoteUpdatedAt: node.remoteUpdatedAt }
            : {}),
          createdAt: new Date(node.createdAt).toISOString(),
          updatedAt: new Date(node.updatedAt).toISOString(),
        },
      ];
    });
    await this.saveDraftLinks(links);
    const removedLinkIds = new Set([
      ...result.removedFileIds,
      // Protected local copies survive a tombstone. Keep their recovery link so
      // a metadata refresh cannot accidentally make them visible again.
      ...manifest.tombstones
        .map((tombstone) => tombstone.id)
        .filter((fileId) => !appliedStateById.has(fileId)),
    ]);
    await this.removeDraftLinks(projectId, [...removedLinkIds]).catch(() => undefined);
    await Promise.all([
      persistence.putWorkspaceMeta(projectId, {
        key: 'workspace-sync:mode',
        value: snapshot.mode,
        updatedAt: Date.now(),
      }),
      persistence.putWorkspaceMeta(projectId, {
        key: 'workspace-sync:cache-version',
        value: 3,
        updatedAt: Date.now(),
      }),
      persistence.putWorkspaceMeta(projectId, {
        key: 'workspace-sync:api-metadata-version',
        // A snapshot received before the native metadata is available must not
        // disable its refresh after the backend is upgraded at the same revision.
        value: hasOntologyModuleMetadata(manifest.nodes) ? WORKSPACE_API_METADATA_VERSION : 2,
        updatedAt: Date.now(),
      }),
    ]);
    const changedFileIds = Array.from(
      new Set([...manifest.nodes.map((node) => node.id), ...result.removedFileIds]),
    );
    if (options.notify !== false)
      this.notifyWorkspace(projectId, {
        ...(result.removedFileIds.length > 0 || manifest.tombstones.length > 0
          ? { recycleChanged: true }
          : {}),
        ...(changedFileIds.length > 0 ? { changedFileIds } : {}),
      });
    return true;
  }
  private async handleWorkspaceCommit(
    projectId: string,
    record: WorkspaceOutboxRecord,
    response: WorkspaceSyncCommitResponse,
  ): Promise<void> {
    await runSharedFileTreeExclusive(this.options.applicationId, () =>
      this.handleWorkspaceCommitUnlocked(projectId, record, response),
    );
  }
  private async handleWorkspaceCommitUnlocked(
    projectId: string,
    record: WorkspaceOutboxRecord,
    response: WorkspaceSyncCommitResponse,
  ): Promise<void> {
    const persistence = this.syncPersistence!;
    const responseNodeById = new Map((response.nodes ?? []).map((node) => [node.id, node]));
    const command = record.payload as WorkspaceSyncCommitCommand;
    requireProjectVersion(response);
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    if (
      !isProjectCounter(record.expectedGeneration) ||
      !isProjectCounter(command.expectedGeneration)
    )
      outbox.rejectGeneration('PROJECT_GENERATION_REQUIRED');
    if (
      record.expectedGeneration !== command.expectedGeneration ||
      response.generation !== command.expectedGeneration ||
      response.generation !== outbox.getGeneration()
    )
      outbox.rejectGeneration('PROJECT_GENERATION_CHANGED');
    const acknowledgedBases: Record<string, FileContent> = {};
    const committedContents: Record<
      string,
      { content: FileContent; submittedContent: FileContent; lastSyncedDigest: string }
    > = {};
    for (const operation of command.operations) {
      if (operation.kind !== 'upsert' || !operation.draft || !operation.docType) continue;
      const localNode = await this.baseVfs.getNode(projectId, operation.nodeId);
      if (localNode?.type !== 'file' || !isWorkspaceSyncedDocType(localNode.docType)) continue;
      const artifact = response.artifacts?.find((item) => item.nodeId === operation.nodeId);
      const savedDraft = artifact?.draft;
      const remoteId = operation.remoteId ?? localNode.id;
      const receivedNode = responseNodeById.get(operation.nodeId);
      if (
        savedDraft &&
        (response.status !== 'committed' ||
          response.applicationId !== this.options.applicationId ||
          response.operationId !== record.id ||
          response.transactionId !== record.transactionId ||
          operation.docType !== 'tableDesign' ||
          localNode.docType !== operation.docType ||
          artifact.docType !== operation.docType ||
          artifact.remoteId !== remoteId ||
          response.artifacts!.filter((item) => item.nodeId === operation.nodeId).length !== 1 ||
          response.nodes?.filter((item) => item.id === operation.nodeId).length !== 1 ||
          receivedNode?.remoteId !== remoteId ||
          receivedNode.docType !== operation.docType ||
          !isProjectCounter(receivedNode.nodeRevision) ||
          !isProjectCounter(receivedNode.contentRevision) ||
          savedDraft.docId !== remoteId ||
          savedDraft.applicationId !== this.options.applicationId ||
          savedDraft.docType !== operation.docType ||
          typeof savedDraft.docContent !== 'string' ||
          !persistence.acknowledgeWorkspaceCommit)
      )
        throw shellError(() => shellText('messages.committedContentMismatch'));
      const decoded = this.decodeSharedFileContent(
        {
          ...localNode,
          type: 'file',
          docType: localNode.docType,
          remoteId,
        },
        {
          ...(savedDraft ?? operation.draft),
          ...(artifact?.moduleId !== undefined ? { moduleId: artifact.moduleId } : {}),
        },
      );
      if (savedDraft && (!decoded || collectTableDesignStructureIssues(decoded.content).length))
        throw shellError(() => shellText('messages.committedContentMismatch'));
      if (decoded)
        acknowledgedBases[operation.nodeId] = (decoded.reactPageProject ??
          decoded.content) as FileContent;
      if (savedDraft && decoded) {
        committedContents[operation.nodeId] = {
          content: decoded.content,
          submittedContent: this.decodeSharedFileContent(
            { ...localNode, type: 'file', docType: localNode.docType, remoteId },
            operation.draft,
          )!.content,
          lastSyncedDigest: getDraftDigest(localNode, decoded.content),
        };
      }
    }
    const deleteOperationIds = new Set(
      command.operations
        .filter((operation) => operation.kind === 'delete')
        .map((operation) => operation.nodeId),
    );
    const deletedFileIds = new Set([
      ...(response.deletedNodeIds ?? []),
      ...record.aggregateIds.filter((fileId) => deleteOperationIds.has(fileId)),
    ]);
    await persistence.acknowledgeWorkspaceCommit?.(
      projectId,
      record,
      (response.nodes ?? []).map((node) => ({
        fileId: node.id,
        ...(node.nodeRevision ? { nodeRevision: node.nodeRevision } : {}),
        ...(node.contentRevision ? { contentRevision: node.contentRevision } : {}),
      })),
      acknowledgedBases,
      response.revision,
      {
        deletedFileIds: [...deletedFileIds],
        modules: Object.fromEntries(
          (response.artifacts ?? [])
            .filter((artifact) => typeof artifact.moduleId === 'string')
            .map((artifact) => [artifact.nodeId, artifact.moduleId!]),
        ),
        committedContents,
      },
    );
    const links = await this.listDraftLinks(projectId).catch(() => []);
    const linkByFileId = new Map(links.map((link) => [link.fileId, link]));
    for (const fileId of record.aggregateIds) {
      const state = await persistence.getFileSyncState(projectId, fileId);
      if (!state || state.localRevision !== record.localRevisions[fileId]) continue;
      const responseNode = responseNodeById.get(fileId);
      if (
        (isProjectCounter(state.remoteNodeRevision) &&
          isProjectCounter(responseNode?.nodeRevision) &&
          BigInt(state.remoteNodeRevision) > BigInt(responseNode.nodeRevision)) ||
        (isProjectCounter(state.remoteContentRevision) &&
          isProjectCounter(responseNode?.contentRevision) &&
          BigInt(state.remoteContentRevision) > BigInt(responseNode.contentRevision))
      )
        continue;
      const node = await this.baseVfs.getNode(projectId, fileId);
      if (deletedFileIds.has(fileId) || (!node && deleteOperationIds.size > 0)) {
        await Promise.all([
          ...(persistence.acknowledgeWorkspaceCommit
            ? []
            : [persistence.deleteFileSyncState(projectId, fileId)]),
          this.removeDraftLink(projectId, fileId).catch(() => undefined),
        ]);
        continue;
      }
      const nextState: WorkspaceFileSyncState = {
        ...state,
        status: 'clean',
        pendingChange: undefined,
        ...(responseNode?.nodeRevision ? { remoteNodeRevision: responseNode.nodeRevision } : {}),
        ...(responseNode?.contentRevision
          ? { remoteContentRevision: responseNode.contentRevision }
          : {}),
        updatedAt: Date.now(),
      };
      if (!persistence.acknowledgeWorkspaceCommit)
        await persistence.putFileSyncState(projectId, nextState);
      if (node?.type === 'file' && isWorkspaceSyncedDocType(node.docType)) {
        const operation = command.operations.find((item) => item.nodeId === fileId);
        const reactProject =
          node.docType === REACT_PAGE_DOC_TYPE
            ? extractReactPageProjectFromDraft(operation?.draft ?? {})
            : undefined;
        const content = reactProject
          ? ({
              source: reactProject.source,
              entry: reactProject.entryFileName,
              modules: reactProject.modules,
            } as unknown as FileContent)
          : operation?.kind === 'upsert'
            ? await this.baseVfs.readFile(projectId, fileId).catch(() => undefined)
            : undefined;
        const existingLink = linkByFileId.get(fileId);
        await this.saveDraftLink({
          ...existingLink,
          projectId,
          fileId,
          docType: node.docType,
          remoteId:
            responseNode?.remoteId ??
            node.remoteId ??
            state.remoteId ??
            existingLink?.remoteId ??
            fileId,
          visibility: 'workspace',
          syncStatus: 'synced',
          remoteExists: true,
          ...(content !== undefined
            ? {
                lastSyncedDigest: getDraftDigest(node, content),
              }
            : {}),
          ...(existingLink?.createdAt ? { createdAt: existingLink.createdAt } : {}),
          updatedAt: new Date().toISOString(),
        });
      }
    }

    await this.removeDraftLinks(projectId, [...deletedFileIds]).catch(() => undefined);
    await persistence.advanceWorkspaceRevision(projectId, response.revision);
    const recycleChanged = deleteOperationIds.size > 0;
    this.broadcastWorkspaceChange(projectId, 'committed', response.revision, recycleChanged, [
      ...new Set([...record.aggregateIds, ...deletedFileIds]),
    ]);
    this.notifyWorkspace(projectId, {
      ...(recycleChanged ? { recycleChanged: true } : {}),
      changedFileIds: [...new Set([...record.aggregateIds, ...deletedFileIds])],
    });
  }
  private notifyWorkspace(projectId: string, notification?: WorkspaceChangeNotification): void {
    for (const listener of this.workspaceListenersByProject.get(projectId) ?? []) {
      try {
        listener(notification);
      } catch (error) {
        this.debug('workspace-sync:listener-failed', {
          projectId,
          message: errorMessage(error),
        });
      }
    }
  }
  private readonly handleWorkspaceResume = (): void => {
    for (const projectId of this.workspaceSyncInitializedProjects) {
      void this.requestRemotePull(projectId).catch(() => undefined);
    }
  };
  private broadcastWorkspaceChange(
    projectId: string,
    kind: 'local' | 'committed',
    revision?: string,
    recycleChanged = false,
    changedFileIds?: string[],
  ): void {
    this.workspaceBroadcastChannel?.postMessage({
      projectId,
      kind,
      revision,
      ...(recycleChanged ? { recycleChanged: true } : {}),
      ...(changedFileIds?.length ? { changedFileIds } : {}),
    });
  }
  async listTree(projectId: string): Promise<FSNodeMetadata[]> {
    return this.decorateVisibleWorkspaceNodes(projectId, await this.baseVfs.listTree(projectId));
  }
  async getSnapshot(projectId: string) {
    const snapshot = this.baseVfs.getSnapshot
      ? await this.baseVfs.getSnapshot(projectId)
      : { projectId, version: Date.now(), createdAt: Date.now() };
    return { ...snapshot, nodes: await this.listTree(projectId) };
  }
  async searchWorkspace(
    projectId: string,
    query: WorkspaceSearchQuery,
    signal?: AbortSignal,
  ): Promise<WorkspaceSearchResult> {
    if (!this.baseVfs.searchWorkspace) {
      return { matches: [], complete: false };
    }
    if (signal?.aborted) throw signal.reason;
    const visibleNodes = (await this.getSnapshot(projectId)).nodes.filter(
      (node) => node.type === 'file',
    );
    const requestedIds = query.fileIds ? new Set(query.fileIds) : undefined;
    query = {
      ...query,
      fileIds: visibleNodes
        .filter((node) => !requestedIds || requestedIds.has(node.id))
        .map((node) => node.id),
    };
    const local = await this.baseVfs.searchWorkspace(projectId, query, signal);
    if (local.complete || query.kind === 'path') {
      return await this.filterVisibleSearchResult(projectId, local);
    }
    const expectedGeneration = await this.syncPersistence.getWorkspaceMeta<string>(
      projectId,
      'workspace-sync:generation',
    );
    if (!expectedGeneration || !/^(0|[1-9]\d*)$/.test(expectedGeneration)) return local;
    const [snapshot, states] = await Promise.all([
      this.getSnapshot(projectId),
      this.syncPersistence!.listFileSyncStates(projectId),
    ]);
    const stateById = new Map(states.map((state) => [state.fileId, state]));
    const allowedTypes = query.docTypes ? new Set(query.docTypes) : undefined;
    const allowedIds = new Set(query.fileIds);
    const missing = snapshot.nodes
      .flatMap((node) => {
        const state = stateById.get(node.id);
        if (
          node.type !== 'file' ||
          !allowedIds.has(node.id) ||
          Object.prototype.hasOwnProperty.call(query.workingContents ?? {}, node.id) ||
          !isWorkspaceSyncedDocType(node.docType) ||
          (allowedTypes && !allowedTypes.has(node.docType)) ||
          state?.status !== 'metadata-only' ||
          !state.remoteId
        ) {
          return [];
        }
        return [{ node, state }];
      })
      .sort((left, right) => left.node.path.localeCompare(right.node.path));
    const batches: (typeof missing)[] = [];
    for (let index = 0; index < missing.length; index += 50) {
      batches.push(missing.slice(index, index + 50));
    }
    const loadBatch = async (batch: (typeof missing)[number][]): Promise<void> => {
      if (signal?.aborted) throw signal.reason;
      const response = await this.workspaceSyncClient.getContents(
        batch.map(({ node, state }) => ({
          remoteId: state.remoteId!,
          docType: node.docType as WorkspaceSyncedDocType,
          ...(state.remoteContentRevision ? { contentRevision: state.remoteContentRevision } : {}),
        })),
        signal,
      );
      if (signal?.aborted) throw signal.reason;
      const resultByRemoteId = new Map(response.items.map((item) => [item.remoteId, item]));
      for (const { node, state } of batch) {
        if (signal?.aborted) throw signal.reason;
        const item = resultByRemoteId.get(state.remoteId!);
        if (item?.status !== 'ok' || !item.draft) continue;
        const sharedNode: SharedFileTreeFileNode = {
          id: node.id,
          type: 'file',
          docType: node.docType as WorkspaceSyncedDocType,
          name: node.name,
          parentId: node.parentId,
          ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
          remoteId: state.remoteId!,
          createdAt: node.createdAt,
          updatedAt: node.updatedAt,
        };
        const loaded = this.decodeSharedFileContent(sharedNode, item.draft);
        if (loaded) {
          try {
            await this.syncPersistence!.writeRemoteFileAtomic(
              projectId,
              node.id,
              loaded.content,
              state,
              expectedGeneration,
            );
          } catch (error) {
            const current = await this.syncPersistence!.getFileSyncState(projectId, node.id);
            if (
              current &&
              ['local-only', 'pending', 'syncing', 'conflict', 'error', 'recovery'].includes(
                current.status,
              )
            ) {
              continue;
            }
            throw error;
          }
        }
      }
    };
    const requestedLimit = Math.min(1000, Math.max(1, query.limit ?? 100));
    const cursorOffset = Math.max(0, Number.parseInt(query.cursor ?? '0', 10) || 0);
    for (let index = 0; index < batches.length; index += 4) {
      await Promise.all(batches.slice(index, index + 4).map(loadBatch));
      const partial = await this.filterVisibleSearchResult(
        projectId,
        await this.baseVfs.searchWorkspace(projectId, query, signal),
      );
      if (partial.matches.length >= requestedLimit && index + 4 < batches.length) {
        return {
          ...partial,
          nextCursor: partial.nextCursor ?? String(cursorOffset + partial.matches.length),
          complete: false,
        };
      }
    }
    return await this.filterVisibleSearchResult(
      projectId,
      await this.baseVfs.searchWorkspace(projectId, query, signal),
    );
  }
  /** Inspect file states as well as jobs; a lost job must not make its draft disappear. */
  private async collectWorkspaceFileIssues(
    projectId: string,
    coveredFileIds: ReadonlySet<string>,
  ): Promise<WorkspaceSyncFileIssue[]> {
    const [nodes, states, links] = await Promise.all([
      this.baseVfs.getSnapshot
        ? this.baseVfs.getSnapshot(projectId).then((snapshot) => snapshot.nodes)
        : this.baseVfs.listTree(projectId),
      this.syncPersistence.listFileSyncStates(projectId),
      listLocodeDraftLinkMetadata(projectId, this.options.scopeKey),
    ]);
    const stateById = new Map(states.map((state) => [state.fileId, state]));
    const linkById = new Map(links.map((link) => [link.fileId, link]));
    const issues: WorkspaceSyncFileIssue[] = [];
    for (const node of nodes) {
      if (isLocalOnlyNode(node)) continue;
      const state = stateById.get(node.id);
      const link = linkById.get(node.id);
      if (node.type === 'file' && !isDocType(node.docType)) {
        issues.push({
          fileId: node.id,
          fileName: node.displayName || node.name,
          code: 'WORKSPACE_FILE_RECOVERY_REQUIRED',
          get message() {
            return shellText('messages.localDocumentTypeMetadataDamaged', {
              value1: node.displayName || node.name,
            });
          },
          localContentAvailable:
            node.contentCached ??
            (await this.readRecoveryLocalContent(projectId, node.id)) !== undefined,
          remoteIdentityKnown: Boolean(
            state?.remoteId ||
            node.remoteId ||
            (link?.syncStatus === 'synced' ? link.remoteId : undefined),
          ),
        });
        continue;
      }
      if (
        coveredFileIds.has(node.id) ||
        (node.type === 'file' &&
          !isWorkspaceSyncedDocType(node.docType) &&
          node.docType !== REACT_PAGE_MODULE_DOC_TYPE)
      )
        continue;
      // A legacy mirror is never evidence of a newer edit than the durable state.
      const status =
        state?.status ??
        node.syncStatus ??
        (link?.syncStatus === 'pending' ? 'pending' : undefined);
      if (!status || ['clean', 'metadata-only'].includes(status)) continue;
      const localContentAvailable =
        node.type === 'file' &&
        (node.contentCached ??
          (await this.readRecoveryLocalContent(projectId, node.id)) !== undefined);
      if (
        status === 'recovery' &&
        !localContentAvailable &&
        (await this.getArchivedMetadataAlias(projectId, node.id))
      )
        continue;
      const remoteIdentityKnown = Boolean(
        state?.remoteId ||
        node.remoteId ||
        (link?.syncStatus === 'synced' ? link.remoteId : undefined),
      );
      const label = node.displayName || node.name;
      let code = 'WORKSPACE_SYNC_TASK_MISSING';
      let message = () =>
        shellText(
          'messages.parameterHasPendingChangesWithoutASynchronizationTaskRetrySynchronizationOrCompare',
          { value1: label },
        );
      if (!state) {
        code = 'WORKSPACE_SYNC_STATE_MISSING';
        message = () =>
          shellText(
            'messages.theLocalSynchronizationBaselineForParameterIsMissingCompareLocalAndRemote',
            { value1: label },
          );
      } else if (
        node.type === 'file' &&
        state.pendingChange !== 'metadata' &&
        !localContentAvailable
      ) {
        code = 'WORKSPACE_LOCAL_CONTENT_MISSING';
        message = () =>
          shellText(
            'messages.parameterIsStillPendingSynchronizationButLocalContentIsUnavailableCheckThe',
            { value1: label },
          );
      } else if (['conflict', 'recovery', 'error'].includes(status)) {
        code = 'WORKSPACE_FILE_RECOVERY_REQUIRED';
        message = () =>
          state.lastError ||
          shellText(
            'messages.theSynchronizationStateForParameterNeedsRecoveryCompareAndChooseAVersion',
            { value1: label },
          );
      } else if (!hasWorkspaceRecoveryBaseline(node, state)) {
        code = 'WORKSPACE_SYNC_BASELINE_MISSING';
        message = () =>
          shellText(
            'messages.parameterHasNoVerifiedRemoteIdentityOrVersionBaselineCompareBeforeChoosing',
            { value1: label },
          );
      }
      issues.push({
        fileId: node.id,
        fileName: label,
        code,
        get message() {
          return message();
        },
        localContentAvailable,
        remoteIdentityKnown,
      });
    }
    const nodeIds = new Set(nodes.map((node) => node.id));
    for (const state of states) {
      if (
        nodeIds.has(state.fileId) ||
        coveredFileIds.has(state.fileId) ||
        ['clean', 'metadata-only'].includes(state.status)
      )
        continue;
      if (
        state.status === 'recovery' &&
        (await this.getArchivedMetadataAlias(projectId, state.fileId))
      )
        continue;
      issues.push({
        fileId: state.fileId,
        code: 'WORKSPACE_LOCAL_NODE_MISSING',
        get message() {
          return shellText(
            'messages.theLocalTreeEntryForParameterIsMissingButSynchronizationIsUnfinished',
            { value1: state.fileId },
          );
        },
        localContentAvailable: false,
        remoteIdentityKnown: Boolean(state.remoteId),
      });
    }
    return issues;
  }

  async getSyncSummary(projectId: string): Promise<WorkspaceSyncSummary> {
    return (await this.getSyncDetails(projectId)).summary;
  }
  async getSyncDetails(projectId: string): Promise<WorkspaceSyncDetails> {
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    const [records, rawConflicts] = await Promise.all([
      readOutboxMetadata(this.syncPersistence, projectId),
      readConflictMetadata(this.syncPersistence, projectId),
    ]);
    const outboxSummary = await outbox.getSummary(records);
    const conflicts = await this.decorateWorkspaceConflicts(projectId, rawConflicts);
    const fileIssues = await this.collectWorkspaceFileIssues(
      projectId,
      new Set([
        ...records.flatMap((record) => record.aggregateIds),
        ...rawConflicts.map((conflict) => conflict.fileId),
      ]),
    );
    const bootstrapError = this.workspaceSyncBootstrapErrorByProject.get(projectId);
    const reconciledSummary = {
      ...outboxSummary,
      conflicts: new Set(conflicts.map((conflict) => conflict.fileId)).size,
      recoveryRequired: fileIssues.length,
      ...(!outboxSummary.blocked && conflicts[0]
        ? {
            blocked: {
              code: 'WORKSPACE_CONFLICT',
              get message() {
                return conflicts[0]?.reason ?? '';
              },
              fileIds: [conflicts[0].fileId],
            },
          }
        : !outboxSummary.blocked && fileIssues[0]
          ? {
              blocked: {
                code: fileIssues[0].code,
                get message() {
                  return fileIssues[0]?.message ?? '';
                },
                fileIds: [fileIssues[0].fileId],
              },
            }
          : {}),
    };
    const summary =
      bootstrapError && !outboxSummary.blocked?.code.startsWith('PROJECT_')
        ? {
            ...reconciledSummary,
            lastError: bootstrapError,
            blocked: { code: 'WORKSPACE_BOOTSTRAP_FAILED', message: bootstrapError },
          }
        : reconciledSummary;
    return {
      summary,
      copyConfirmation: await this.syncPersistence.getWorkspaceMeta<
        NonNullable<WorkspaceSyncDetails['copyConfirmation']>
      >(projectId, 'workspace-sync:copy-confirmation'),
      operations: records
        .map((record) => ({
          id: record.id,
          aggregateIds: [...record.aggregateIds],
          state: record.state,
          attempts: record.attempts,
          nextAttemptAt: record.nextAttemptAt,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
          ...(record.lastError ? { lastError: record.lastError } : {}),
        }))
        .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id)),
      conflicts,
      fileIssues,
    };
  }
  async retrySyncOperation(projectId: string, operationId: string): Promise<void> {
    await this.ensureWorkspaceSyncReady(projectId);
    await (await this.ensureWorkspaceSyncOutbox(projectId)).retry(operationId);
  }
  async discardSyncOperation(projectId: string, operationId: string): Promise<void> {
    await this.ensureWorkspaceSyncReady(projectId);
    await (await this.ensureWorkspaceSyncOutbox(projectId)).discard(operationId);
  }
  async flushPendingChanges(projectId: string): Promise<WorkspaceSyncSummary> {
    await this.ensureWorkspaceSyncReady(projectId);
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    if (!this.workspaceSyncBootstrapErrorByProject.has(projectId)) {
      // A preceding acknowledged task may expose a newer local revision without a job.
      // Bound the passes so continuous editing cannot hold publication indefinitely.
      for (let pass = 0; pass < 2; pass++) {
        await this.recoverUnqueuedLocalWorkspaceChanges(projectId);
        await outbox.flush();
      }
    }
    const summary = await this.getSyncSummary(projectId);
    if (
      summary.blocked ||
      summary.pending ||
      summary.syncing ||
      summary.failed ||
      summary.conflicts ||
      summary.recoveryRequired
    ) {
      throw Object.assign(
        shellError(
          () =>
            summary.blocked?.message ||
            summary.lastError ||
            (!summary.online
              ? shellText('messages.theDraftIsNotSynchronizedWhileOfflineReconnectBeforeRetrying')
              : shellText(
                  'messages.draftSynchronizationIsIncompleteCheckTheRemainingTasksAndRetry',
                )),
        ),
        {
          code: 'WORKSPACE_SYNC_INCOMPLETE',
          summary,
        },
      );
    }
    return summary;
  }
  async retryWorkspaceSync(projectId: string): Promise<WorkspaceSyncSummary> {
    this.workspaceSyncRetryAfterByProject.delete(projectId);
    this.clearWorkspaceSyncBootstrapRetry(projectId);
    await this.ensureWorkspaceSyncReady(projectId);
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    for (const record of await readOutboxMetadata(this.syncPersistence, projectId)) {
      if (['failed', 'retry'].includes(record.state)) await outbox.retry(record.id);
    }
    return await this.flushPendingChanges(projectId);
  }
  /**
   * Expose the persisted workspace sync state for a file node. The workspace
   * host uses `remoteId` to route synced db tree nodes to their backend
   * tableDesign document — server-created documents carry a backend docId
   * that differs from the local fileId.
   */
  async getFileSyncState(
    projectId: string,
    fileId: string,
  ): Promise<WorkspaceFileSyncState | undefined> {
    return (await this.syncPersistence.getFileSyncState(projectId, fileId)) ?? undefined;
  }
  private beginRecoveryRequest(externalSignal?: AbortSignal): {
    signal: AbortSignal;
    check: () => void;
    cleanup: () => void;
  } {
    const controller = new AbortController();
    const abort = () => controller.abort(externalSignal?.reason);
    if (externalSignal?.aborted) abort();
    else externalSignal?.addEventListener('abort', abort, { once: true });
    this.recoveryControllers.add(controller);
    return {
      signal: controller.signal,
      check: () => {
        if (this.disposed || controller.signal.aborted) {
          throw (
            controller.signal.reason ?? new DOMException('Workspace adapter disposed', 'AbortError')
          );
        }
      },
      cleanup: () => {
        externalSignal?.removeEventListener('abort', abort);
        this.recoveryControllers.delete(controller);
      },
    };
  }
  private async releaseRestoredFiles(
    projectId: string,
    nodeIds: string[],
    revision: string,
  ): Promise<void> {
    const unavailable = await this.syncPersistence.getWorkspaceMeta<Record<string, string>>(
      projectId,
      'workspace-reconciliation:unavailable',
    );
    if (!unavailable) return;
    let changed = false;
    for (const id of nodeIds) {
      const removedAt = unavailable[id];
      if (
        removedAt !== undefined &&
        /^\d+$/.test(revision) &&
        /^\d+$/.test(removedAt) &&
        BigInt(revision) > BigInt(removedAt)
      ) {
        delete unavailable[id];
        changed = true;
      }
    }
    if (changed)
      await this.syncPersistence.putWorkspaceMeta(projectId, {
        key: 'workspace-reconciliation:unavailable',
        value: unavailable,
        updatedAt: Date.now(),
      });
  }
  private maintenanceScope(projectId: string): string {
    return `${this.options.scopeKey ?? this.options.getTopUnit?.() ?? ''}:${this.options.getUserCode?.() ?? ''}:${projectId}`;
  }
  databaseDesignProtectionScope(projectId: string): string {
    return this.maintenanceScope(projectId);
  }

  async withDatabaseDesignProtection<T>(
    projectId: string,
    targets: Array<{ resourceId: string; tableName: string }>,
    work: (blocked: Record<string, string>) => Promise<T>,
  ): Promise<T> {
    if (this.disposed) throw shellError(() => shellText('messages.theWorkspaceIsClosed'));
    const tree = await this.baseVfs.listTree(projectId);
    const files: FSNodeMetadata[] = [];
    const visit = (nodes: typeof tree) => {
      for (const node of nodes) {
        if (node.type === 'file' && node.docType === 'tableDesign') files.push(node);
        if ('children' in node && Array.isArray(node.children)) visit(node.children);
      }
    };
    visit(tree);
    return withWorkspaceMaintenance(
      this.maintenanceScope(projectId),
      [
        ...files.map((file) => file.id),
        ...targets.map(
          (target) =>
            `dbtable:${JSON.stringify([target.resourceId.trim(), target.tableName.trim().toUpperCase()])}`,
        ),
      ],
      async () => {
        const protectedFiles = await this.reconciliationProtection(projectId);
        // 发布/同步读取的是服务器已保存草稿，不触碰本地编辑器会话内容，
        // 「编辑器有未保存修改」类保护（服务于对账防覆盖）在此只会制造无解除
        // 入口的死锁——一个不可见的脏会话就能让整批发布永远跳过，故剔除。
        // 其余保护（未同步操作、同步冲突、草稿不稳定、正在保存租约等）仍然生效。
        for (const [id, reason] of Object.entries(protectedFiles))
          if (isEditorUnsavedReason(reason)) delete protectedFiles[id];
        const blocked: Record<string, string> = {};
        const key = (target: { resourceId: string; tableName: string }) =>
          JSON.stringify([target.resourceId.trim(), target.tableName.trim().toUpperCase()]);
        for (const target of targets) {
          const reason =
            protectedFiles['*'] ??
            protectedFiles[`dbresource:${target.resourceId}`] ??
            protectedFiles[`dbtable:${key(target)}`];
          if (reason) blocked[key(target)] = reason;
        }
        // Read only protected local design files. Ordinary checks never load all design bodies.
        for (const file of files) {
          const reason = protectedFiles[file.id];
          if (!reason) continue;
          const content = await this.baseVfs.readFile(projectId, file.id).catch(() => undefined);
          const record =
            content && typeof content === 'object' && !Array.isArray(content)
              ? (content as Record<string, unknown>)
              : undefined;
          const refs =
            record && Array.isArray(record.resources)
              ? (record.resources as Array<{ resourceId?: string }>)
              : undefined;
          const resourceId = typeof record?.resourceId === 'string' ? record.resourceId : undefined;
          for (const target of targets) {
            if (
              (!refs && !resourceId) ||
              refs?.some((ref) => ref.resourceId === target.resourceId) ||
              resourceId === target.resourceId
            )
              blocked[key(target)] = reason;
          }
        }
        if (this.disposed) throw shellError(() => shellText('messages.theWorkspaceIsClosed'));
        return work(blocked);
      },
    );
  }

  registerReconciliationProtection(projectId: string, read: () => Record<string, string>) {
    return registerWorkspaceProtection(this.maintenanceScope(projectId), read);
  }
  private async reconciliationProtection(projectId: string): Promise<Record<string, string>> {
    const protectedFiles = await readWorkspaceProtection(this.maintenanceScope(projectId));
    for (const record of await readOutboxMetadata(this.syncPersistence, projectId))
      for (const id of record.aggregateIds)
        protectedFiles[id] = shellText(
          'messages.skippedBecauseSynchronizationConflictsOrUnconfirmedOperationsRemain',
        );
    for (const conflict of await readConflictMetadata(this.syncPersistence, projectId))
      protectedFiles[conflict.fileId] = shellText(
        'messages.skippedBecauseTheFileHasASynchronizationConflict',
      );
    for (const state of await this.syncPersistence.listFileSyncStates(projectId))
      if (!['clean', 'metadata-only'].includes(state.status))
        protectedFiles[state.fileId] = shellText(
          'messages.skippedBecauseTheLocalDraftIsNotFullySynchronized',
        );
    // A resource-bound editor may use the artifact ID rather than the tree node ID.
    for (const link of await listLocodeDraftLinkMetadata(projectId, this.options.scopeKey)) {
      const reason = protectedFiles[link.fileId] ?? protectedFiles[link.remoteId];
      if (reason) {
        protectedFiles[link.fileId] = reason;
        protectedFiles[link.remoteId] = reason;
      }
    }
    return protectedFiles;
  }
  private async getWorkspaceReconciliationPreview(
    projectId: string,
    parentId: string | null,
    signal?: AbortSignal,
    scope?: 'consistency',
  ): Promise<WorkspaceReconciliationPreview> {
    const preview = await this.workspaceSyncClient.inspectReconciliation(parentId, signal, scope);
    await this.observeWorkspaceProjectVersion(projectId, preview);
    return preview;
  }
  async inspectRemoteFileRecovery(
    projectId: string,
    options?: { parentId?: string | null; signal?: AbortSignal; scope?: 'consistency' },
  ): Promise<RemoteFileRecoveryPreview> {
    const request = this.beginRecoveryRequest(options?.signal);
    try {
      request.check();
      const preview = await this.getWorkspaceReconciliationPreview(
        projectId,
        options?.parentId ?? null,
        request.signal,
        options?.scope,
      );
      request.check();
      if (preview.applicationId !== this.options.applicationId)
        throw shellError(() =>
          shellText('messages.theServerReturnedAnotherApplicationSFilesTheCheckWasStopped'),
        );
      const visibleIds = new Set((await this.listTree(projectId)).map((node) => node.id));
      const protectedFiles = options?.scope ? await this.reconciliationProtection(projectId) : {};
      request.check();
      return {
        ...preview,
        items: preview.items.map((item) => ({
          ...item,
          ...(protectedFiles['*'] ||
          protectedFiles[item.nodeId ?? ''] ||
          protectedFiles[item.remoteId]
            ? {
                reasonCode: 'protected',
                reason:
                  protectedFiles['*'] ??
                  protectedFiles[item.nodeId ?? ''] ??
                  protectedFiles[item.remoteId],
              }
            : {}),
          status:
            protectedFiles['*'] ||
            protectedFiles[item.nodeId ?? ''] ||
            protectedFiles[item.remoteId]
              ? 'blocked'
              : item.status === 'registered' &&
                  !item.recycled &&
                  (!item.nodeId || !visibleIds.has(item.nodeId))
                ? 'local-missing'
                : item.status,
        })),
      };
    } finally {
      request.cleanup();
    }
  }
  async recoverRemoteFiles(
    projectId: string,
    request: RemoteFileRecoveryRequest,
    options?: { signal?: AbortSignal },
  ): Promise<RemoteFileRecoveryResult> {
    if (this.disposed) throw new DOMException('Workspace adapter disposed', 'AbortError');
    if (!request.idempotencyKey.trim())
      throw shellError(() =>
        shellText('messages.theFileRecoveryRequestHasNoIdempotencyIdCheckItAgain'),
      );
    const signature = JSON.stringify({
      scope: request.scope,
      previewRevision: request.previewRevision,
      expectedGeneration: request.expectedGeneration,
      parentId: request.parentId,
      targets: request.targets,
    });
    const key = `${projectId}:${request.idempotencyKey}`;
    const existing = this.recoveryRequests.get(key);
    if (existing) {
      if (existing.signature !== signature)
        throw shellError(() =>
          shellText('messages.aRetryMustUseTheOriginalFolderAndFileScopeCheckIt'),
        );
      return await existing.promise;
    }
    const run = async () => {
      await this.ensureWorkspaceSyncReady(projectId);
      const generationOutbox = await this.ensureWorkspaceSyncOutbox(projectId);
      if (!isProjectCounter(request.expectedGeneration))
        generationOutbox.rejectGeneration('PROJECT_GENERATION_REQUIRED');
      if (request.expectedGeneration !== generationOutbox.getGeneration())
        generationOutbox.rejectGeneration('PROJECT_GENERATION_CHANGED');
      if (!request.scope)
        return this.runRemoteFileRecovery(projectId, request, signature, options?.signal);
      // Bootstrap repairs orphan tasks under the outbox lock too. Complete it
      // before scoped recovery acquires that lock and refreshes the workspace.
      await this.ensureWorkspaceSyncReady(projectId);
      const bootstrapError = this.workspaceSyncBootstrapErrorByProject.get(projectId);
      if (bootstrapError)
        throw Object.assign(new Error(bootstrapError), { code: 'WORKSPACE_BOOTSTRAP_FAILED' });
      const preview = await this.getWorkspaceReconciliationPreview(
        projectId,
        request.parentId,
        options?.signal,
        request.scope,
      );
      const ids = preview.items
        .filter((item) => request.targets.some((target) => target.identity === item.identity))
        .flatMap((item) => [item.nodeId ?? '', item.remoteId]);
      const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
      return outbox.recover(
        () =>
          withWorkspaceMaintenance(this.maintenanceScope(projectId), ids, () =>
            this.runRemoteFileRecovery(projectId, request, signature, options?.signal),
          ),
        { resumeSchedule: false },
      );
    };
    const promise = run().finally(() => {
      if (this.recoveryRequests.get(key)?.promise === promise) this.recoveryRequests.delete(key);
    });
    this.recoveryRequests.set(key, { signature, promise });
    return await promise;
  }
  private async runRemoteFileRecovery(
    projectId: string,
    input: RemoteFileRecoveryRequest,
    signature: string,
    externalSignal?: AbortSignal,
  ): Promise<RemoteFileRecoveryResult> {
    const request = this.beginRecoveryRequest(externalSignal);
    const journalKey = `workspace-recovery:${input.idempotencyKey}`;
    try {
      request.check();
      await this.baseVfs.initialize(projectId);
      const previous = await this.syncPersistence.getWorkspaceMeta<WorkspaceRecoveryJournal>(
        projectId,
        journalKey,
      );
      if (previous && previous.signature !== signature)
        throw shellError(() =>
          shellText('messages.aRetryMustUseTheOriginalFolderAndFileScopeCheckIt'),
        );
      const journal: WorkspaceRecoveryJournal = previous ?? { signature, batches: [] };
      const targets = [
        ...new Map(input.targets.map((target) => [target.identity, target])).values(),
      ];
      const clientId = await this.getWorkspaceSyncClientId(projectId);
      const items: RemoteFileRecoveryResult['items'] = [];
      let revision = input.previewRevision;
      for (let offset = 0; offset < targets.length; offset += WORKSPACE_RECOVERY_BATCH_SIZE) {
        request.check();
        const index = offset / WORKSPACE_RECOVERY_BATCH_SIZE;
        const batchTargets = targets.slice(offset, offset + WORKSPACE_RECOVERY_BATCH_SIZE);
        let batch = journal.batches[index];
        const retrying = Boolean(batch);
        if (batch?.skipped) items.push(...batch.skipped);
        if (!batch) {
          const skipped: RemoteFileRecoveryResult['items'] = [];
          let safeTargets = batchTargets;
          if (input.scope) {
            const preview = await this.getWorkspaceReconciliationPreview(
              projectId,
              input.parentId,
              request.signal,
              input.scope,
            );
            const protectedFiles = await this.reconciliationProtection(projectId);
            safeTargets = batchTargets.filter((target) => {
              const item = preview.items.find(
                (candidate) => candidate.identity === target.identity,
              );
              const reason =
                protectedFiles['*'] ??
                (item && (protectedFiles[item.nodeId ?? ''] ?? protectedFiles[item.remoteId]));
              if (reason)
                skipped.push({ identity: target.identity, status: 'skipped', message: reason });
              return !reason;
            });
          }
          items.push(...skipped);
          if (!safeTargets.length) continue;
          batch = {
            skipped,
            command: {
              operationId: `${input.idempotencyKey}:${index}`,
              clientId,
              baseRevision: revision,
              expectedGeneration: input.expectedGeneration!,
              parentId: input.parentId,
              ...(input.scope ? { scope: input.scope } : {}),
              items: safeTargets,
            },
          };
          journal.batches[index] = batch;
          // This is a receipt journal, never an offline retry queue. Persist the exact
          // command before sending so an uncertain result can safely reuse its identity.
          await this.syncPersistence.putWorkspaceMeta(projectId, {
            key: journalKey,
            value: journal,
            updatedAt: Date.now(),
          });
        }
        try {
          const generationOutbox = await this.ensureWorkspaceSyncOutbox(projectId);
          if (!isProjectCounter(batch.command.expectedGeneration))
            generationOutbox.rejectGeneration('PROJECT_GENERATION_REQUIRED');
          if (batch.command.expectedGeneration !== generationOutbox.getGeneration())
            generationOutbox.rejectGeneration('PROJECT_GENERATION_CHANGED');
          if (!batch.result) {
            request.check();
            let response: WorkspaceReconciliationResult | undefined;
            if (input.scope && retrying) {
              const receipt = await this.workspaceSyncClient.getReconciliationReceipt(
                batch.command.operationId,
              );
              request.check();
              if (receipt.status === 'committed') response = receipt.result;
              if (!response) {
                const preview = await this.getWorkspaceReconciliationPreview(
                  projectId,
                  input.parentId,
                  request.signal,
                  input.scope,
                );
                const protectedFiles = await this.reconciliationProtection(projectId);
                const unsafe = batch.command.items.some((target) => {
                  const item = preview.items.find(
                    (candidate) => candidate.identity === target.identity,
                  );
                  return (
                    protectedFiles['*'] ||
                    (item && (protectedFiles[item.nodeId ?? ''] || protectedFiles[item.remoteId]))
                  );
                });
                if (unsafe) {
                  items.push(
                    ...batch.command.items.map(({ identity }) => ({
                      identity,
                      status: 'unknown' as const,
                      get message() {
                        return shellText(
                          'messages.theOriginalBatchIsUnconfirmedAndContainsProtectedFilesResendingStoppedKeep',
                        );
                      },
                    })),
                  );
                  items.push(
                    ...targets
                      .slice(offset + WORKSPACE_RECOVERY_BATCH_SIZE)
                      .map(({ identity }) => ({
                        identity,
                        status: 'skipped' as const,
                        get message() {
                          return shellText(
                            'messages.thePreviousBatchIsUnconfirmedLaterBatchesWereNotRun',
                          );
                        },
                      })),
                  );
                  break;
                }
              }
            }
            response ??= await this.workspaceSyncClient.reconcile(batch.command, request.signal);
            request.check();
            if (
              response.applicationId !== this.options.applicationId ||
              response.operationId !== batch.command.operationId
            ) {
              throw shellError(() =>
                shellText('messages.theRecoveryResultDoesNotMatchThisRequestRetryWithTheOriginal'),
              );
            }
            requireProjectVersion(response);
            if (response.generation !== batch.command.expectedGeneration)
              generationOutbox.rejectGeneration('PROJECT_GENERATION_CHANGED');
            batch.result = response;
            await this.syncPersistence.putWorkspaceMeta(projectId, {
              key: journalKey,
              value: journal,
              updatedAt: Date.now(),
            });
          }
          requireProjectVersion(batch.result);
          if (batch.result.generation !== batch.command.expectedGeneration)
            generationOutbox.rejectGeneration('PROJECT_GENERATION_CHANGED');
          revision = batch.result.revision;
          items.push(
            ...batch.result.items.map(({ identity, status, nodeId, action }) => ({
              action,
              identity,
              status,
              nodeId,
            })),
          );
        } catch (error) {
          request.check();
          const definitive =
            error instanceof LocodeApiError &&
            error.status >= 400 &&
            error.status < 500 &&
            error.status !== 408 &&
            error.status !== 425 &&
            error.status !== 429;
          items.push(
            ...batch.command.items.map(({ identity }) => ({
              identity,
              status: definitive ? ('failed' as const) : ('unknown' as const),
              message: errorMessage(error),
            })),
          );
          items.push(
            ...targets.slice(offset + WORKSPACE_RECOVERY_BATCH_SIZE).map(({ identity }) => ({
              identity,
              status: 'skipped' as const,
              get message() {
                return shellText('messages.thePreviousBatchIsIncompleteRetryOrCheckItAgain');
              },
            })),
          );
          break;
        }
      }
      request.check();
      if (input.scope) {
        const unavailable =
          (await this.syncPersistence.getWorkspaceMeta<Record<string, string>>(
            projectId,
            'workspace-reconciliation:unavailable',
          )) ?? {};
        for (const item of items) {
          if (!item.nodeId || !['recovered', 'existing'].includes(item.status)) continue;
          if (item.action === 'remove-stale' || item.action === 'recycle')
            unavailable[item.nodeId] = revision;
          else if (item.action === 'register' || item.action === 'activate')
            delete unavailable[item.nodeId];
        }
        await this.syncPersistence.putWorkspaceMeta(projectId, {
          key: 'workspace-reconciliation:unavailable',
          value: unavailable,
          updatedAt: Date.now(),
        });
      }
      request.check();
      let refreshError: string | undefined;
      try {
        const summary = await this.requestRemotePull(projectId, {
          fresh: true,
          fullSnapshot: true,
        });
        request.check();
        revision = summary.revision;
        this.broadcastWorkspaceChange(projectId, 'committed', revision, Boolean(input.scope));
        if (input.scope) this.notifyWorkspace(projectId, { recycleChanged: true });
      } catch (error) {
        request.check();
        refreshError = shellText(
          'messages.failedToRefreshTheLocalFileTreeRefreshAndRetryParameter',
          { value1: errorMessage(error) },
        );
      }
      return {
        revision,
        items,
        changedFileIds: items.flatMap((item) => (item.nodeId ? [item.nodeId] : [])),
        ...(refreshError ? { refreshError } : {}),
      };
    } finally {
      request.cleanup();
    }
  }
  async requestRemotePull(
    projectId: string,
    options?: { fresh?: boolean; fullSnapshot?: boolean; readOnly?: boolean },
  ): Promise<WorkspaceSyncSummary> {
    if (this.disposed) throw new DOMException('Workspace adapter disposed', 'AbortError');
    const existing = this.workspacePullByProject.get(projectId);
    if (existing && (options?.fresh || options?.fullSnapshot)) {
      // A commit may complete while an older request is still returning its snapshot.
      // Only a pull started after that request can acknowledge the new write.
      await existing.catch(() => undefined);
      return await this.requestRemotePull(projectId, {
        fullSnapshot: options.fullSnapshot === true,
        readOnly: options.readOnly === true,
      });
    }
    if (existing) return await existing;
    const generation = (this.workspacePullGenerationByProject.get(projectId) ?? 0) + 1;
    this.workspacePullGenerationByProject.set(projectId, generation);
    this.workspacePullAbortByProject.get(projectId)?.abort();
    const controller = new AbortController();
    this.workspacePullAbortByProject.set(projectId, controller);
    const pull = this.runRemotePull(
      projectId,
      generation,
      controller.signal,
      options?.fullSnapshot,
      options?.readOnly,
    ).finally(() => {
      if (this.workspacePullByProject.get(projectId) === pull) {
        this.workspacePullByProject.delete(projectId);
      }
      if (this.workspacePullAbortByProject.get(projectId) === controller) {
        this.workspacePullAbortByProject.delete(projectId);
      }
    });
    this.workspacePullByProject.set(projectId, pull);
    return await pull;
  }
  private async runRemotePull(
    projectId: string,
    generation: number,
    signal: AbortSignal,
    fullSnapshot = false,
    readOnly = false,
  ): Promise<WorkspaceSyncSummary> {
    if (readOnly) {
      if (!this.workspaceSyncReadyProjects.has(projectId))
        throw Object.assign(
          new Error(
            'Workspace synchronization is not initialized; preserve pending drafts and inspect their original operations before staging.',
          ),
          { code: 'WORKSPACE_SYNC_NOT_READY' },
        );
    } else await this.ensureWorkspaceSyncReady(projectId);
    if (this.workspaceSyncInitializedProjects.has(projectId) === false) {
      await this.refreshRemoteFileTree(projectId);
      return await this.getSyncSummary(projectId);
    }
    const persistence = this.syncPersistence!;
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    let snapshotApplied = !fullSnapshot;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (signal.aborted || this.workspacePullGenerationByProject.get(projectId) !== generation) {
        throw signal.reason ?? new DOMException('Workspace pull superseded', 'AbortError');
      }
      const sinceRevision =
        (await persistence.getWorkspaceMeta<string>(projectId, 'workspace-sync:revision')) ??
        outbox.getRevision();
      outbox.configure(sinceRevision, Date.now(), false, !fullSnapshot && !readOnly);
      if (fullSnapshot) {
        const snapshot = await this.getWorkspaceSyncSnapshot(projectId, signal);
        if (
          this.disposed ||
          signal.aborted ||
          this.workspacePullGenerationByProject.get(projectId) !== generation
        ) {
          throw signal.reason ?? new DOMException('Workspace pull superseded', 'AbortError');
        }
        const applied = await this.applyWorkspaceSyncSnapshot(projectId, snapshot, {
          expectedRevision: sinceRevision,
          signal,
        });
        if (!applied) continue;
        outbox.configure(snapshot.revision, Date.now(), false, false);
        snapshotApplied = true;
        break;
      }
      const changes = await this.getWorkspaceSyncChanges(projectId, sinceRevision, signal);
      if (
        this.disposed ||
        signal.aborted ||
        this.workspacePullGenerationByProject.get(projectId) !== generation
      ) {
        throw signal.reason ?? new DOMException('Workspace pull superseded', 'AbortError');
      }
      const requiresSnapshot =
        (await persistence.getWorkspaceMeta<number>(
          projectId,
          'workspace-sync:api-metadata-version',
        )) !== WORKSPACE_API_METADATA_VERSION ||
        !(await this.hasCachedOntologyModuleMetadata(projectId)) ||
        changes.resetRequired ||
        changes.changes.some(
          (change) =>
            change.requiresSnapshot === true ||
            change.nodes === undefined ||
            change.deletedNodeIds === undefined,
        );
      let applied = true;
      if (requiresSnapshot) {
        const snapshot = await this.getWorkspaceSyncSnapshot(projectId, signal);
        applied = await this.applyWorkspaceSyncSnapshot(projectId, snapshot, {
          expectedRevision: sinceRevision,
          signal,
        });
        if (applied) outbox.configure(snapshot.revision, Date.now(), false, !readOnly);
      } else if (changes.changes.length > 0) {
        applied = await this.applyWorkspaceSyncChanges(
          projectId,
          changes.changes,
          sinceRevision,
          changes.revision,
          signal,
        );
        if (applied) {
          outbox.configure(changes.revision, Date.now(), false, !readOnly);
        } else {
          const snapshot = await this.getWorkspaceSyncSnapshot(projectId, signal);
          applied = await this.applyWorkspaceSyncSnapshot(projectId, snapshot, {
            expectedRevision: sinceRevision,
            signal,
          });
          if (applied) outbox.configure(snapshot.revision, Date.now(), false, !readOnly);
        }
      } else {
        const revision = await this.advanceWorkspaceRevision(projectId, changes.revision, signal);
        outbox.configure(revision, Date.now(), false, !readOnly);
      }
      if (applied) break;
    }
    if (!snapshotApplied)
      throw shellError(() =>
        shellText('messages.theWorkspaceTreeKeepsChangingTheCompleteTreeWasNotAppliedRefresh'),
      );
    this.workspaceSyncReadyProjects.add(projectId);
    this.workspaceSyncRetryAfterByProject.delete(projectId);
    this.workspaceSyncBootstrapErrorByProject.delete(projectId);
    return await this.getSyncSummary(projectId);
  }
  private async advanceWorkspaceRevision(
    projectId: string,
    revision: string,
    signal: AbortSignal,
  ): Promise<string> {
    return runSharedFileTreeExclusive(this.options.applicationId, () => {
      signal.throwIfAborted();
      return this.syncPersistence.advanceWorkspaceRevision(projectId, revision);
    });
  }

  private async applyWorkspaceSyncChanges(
    projectId: string,
    changes: WorkspaceSyncChange[],
    expectedRevision: string,
    revision: string,
    signal?: AbortSignal,
  ): Promise<boolean> {
    return await runSharedFileTreeExclusive(this.options.applicationId, () => {
      signal?.throwIfAborted();
      return this.applyWorkspaceSyncChangesUnlocked(projectId, changes, expectedRevision, revision);
    });
  }
  private async applyWorkspaceSyncChangesUnlocked(
    projectId: string,
    changes: WorkspaceSyncChange[],
    expectedRevision: string,
    revision: string,
  ): Promise<boolean> {
    const persistence = this.syncPersistence!;
    const [localSnapshot, states, links] = await Promise.all([
      persistence.getWorkspaceSnapshot(projectId),
      persistence.listFileSyncStates(projectId),
      this.listDraftLinks(projectId).catch(() => []),
    ]);
    const stateById = new Map(states.map((state) => [state.fileId, state]));
    const linkById = new Map(links.map((link) => [link.fileId, link]));
    const rawNodeById = new Map<string, WorkspaceSyncManifestNode>();
    for (const node of localSnapshot.nodes) {
      const state = stateById.get(node.id);
      if (!state) continue;
      if (node.type === 'file' && (!isWorkspaceSyncedDocType(node.docType) || !state.remoteId))
        continue;
      rawNodeById.set(
        node.id,
        fsNodeToWorkspaceManifestNode(node, {
          ...(state.remoteId ? { remoteId: state.remoteId } : {}),
          ...(state.remoteNodeRevision ? { nodeRevision: state.remoteNodeRevision } : {}),
          ...(state.remoteContentRevision ? { contentRevision: state.remoteContentRevision } : {}),
        }),
      );
    }
    const changedIds = new Set<string>();
    const deletedIds = new Set<string>();
    const tombstones: Array<Record<string, unknown>> = [];
    for (const change of changes) {
      for (const fileId of change.deletedNodeIds ?? []) {
        rawNodeById.delete(fileId);
        changedIds.delete(fileId);
        deletedIds.add(fileId);
      }
      for (const node of change.nodes ?? []) {
        // A module move cannot reuse an older ownership value. Request the
        // existing metadata snapshot rather than guessing from body or folder.
        if (!hasOntologyModuleMetadata([node])) return false;
        const previous = rawNodeById.get(node.id);
        const missingApiType =
          node.docType === 'api' && !firstString(node, ['apiTaskType', 'taskType']);
        if (missingApiType && (!previous || previous.contentRevision !== node.contentRevision)) {
          // The caller coalesces this delta into one metadata snapshot. Never read
          // API bodies to decorate the tree, or reuse a method from another revision.
          return false;
        }
        rawNodeById.set(
          node.id,
          missingApiType && previous?.apiTaskType
            ? { ...node, apiTaskType: previous.apiTaskType }
            : node,
        );
        deletedIds.delete(node.id);
        changedIds.add(node.id);
      }
      tombstones.push(...(change.tombstones ?? []));
    }
    let manifest: SharedFileTreeManifest;
    try {
      manifest = normalizeSharedFileTreeManifest(
        {
          version: 1,
          applicationId: this.options.applicationId,
          updatedAt: new Date().toISOString(),
          nodes: Array.from(rawNodeById.values()),
          tombstones,
        },
        this.options.applicationId,
        this.options.getUserCode?.(),
      );
    } catch {
      // A protected local path may temporarily differ from the server. A server snapshot
      // is authoritative for metadata and lets the persistence layer quarantine conflicts.
      return false;
    }
    const pathById = buildSharedFileTreeManifestPathMap(manifest);
    const normalizedById = new Map(manifest.nodes.map((node) => [node.id, node]));
    if (
      manifest.nodes.some(
        (node) =>
          node.type === 'file' &&
          changedIds.has(node.id) &&
          links.some(
            (link) =>
              link.docType === node.docType &&
              link.remoteId === node.remoteId &&
              (link.fileId !== node.id ||
                (link.visibility === 'recovery' && link.orphanReason === 'manifest_external')),
          ),
      )
    ) {
      // Reconciliation needs the complete authoritative identity set, not local
      // aliases reconstructed while composing an incremental manifest.
      return false;
    }
    const localNodeById = new Map(localSnapshot.nodes.map((node) => [node.id, node]));
    for (const node of manifest.nodes) {
      if (localNodeById.get(node.id)?.path !== pathById.get(node.id)) changedIds.add(node.id);
    }
    const entries: WorkspaceRemoteMetadataEntry[] = Array.from(changedIds).flatMap((fileId) => {
      const node = normalizedById.get(fileId);
      const raw = rawNodeById.get(fileId);
      if (!node || !raw) return [];
      return [
        {
          node: {
            id: node.id,
            name: node.name,
            type: node.type,
            ...(node.type === 'file'
              ? {
                  docType: node.docType,
                  ...(node.docType ? { docType: node.docType } : {}),
                  ...(typeof node.remoteModuleId === 'string'
                    ? { remoteModuleId: node.remoteModuleId }
                    : {}),
                  ...(node.docType === 'api' ? { apiTaskType: node.apiTaskType } : {}),
                }
              : {}),
            parentId: node.parentId,
            path: pathById.get(node.id)!,
            createdAt: node.createdAt,
            updatedAt: node.updatedAt,
            ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
            ...(raw.nodeRevision ? { remoteNodeRevision: raw.nodeRevision } : {}),
            ...(raw.contentRevision ? { remoteContentRevision: raw.contentRevision } : {}),
          },
          state: {
            fileId: node.id,
            ...(node.type === 'file' ? { docType: node.docType, remoteId: node.remoteId } : {}),
            status: 'clean',
            localRevision: 0,
            ...(raw.nodeRevision ? { remoteNodeRevision: raw.nodeRevision } : {}),
            ...(raw.contentRevision ? { remoteContentRevision: raw.contentRevision } : {}),
            updatedAt: Date.now(),
          },
        },
      ];
    });
    const result = await persistence.applyRemoteMetadataSnapshot(
      projectId,
      entries,
      Array.from(deletedIds),
      { mode: 'merge', expectedRevision, revision, recordConflicts: true },
    );
    if (!result.applied) return false;
    await this.releaseRestoredFiles(
      projectId,
      entries.map((entry) => entry.node.id),
      revision,
    );
    const appliedStates = new Map(
      (await persistence.listFileSyncStates(projectId)).map((state) => [state.fileId, state]),
    );
    const changedLinks = manifest.nodes.flatMap((node): LocodeDraftLink[] => {
      if (node.type !== 'file' || !changedIds.has(node.id)) return [];
      const existing = linkById.get(node.id);
      const state = appliedStates.get(node.id);
      const localPending = Boolean(
        state &&
        ['local-only', 'pending', 'syncing', 'conflict', 'error', 'recovery'].includes(
          state.status,
        ),
      );
      return [
        {
          projectId,
          fileId: node.id,
          docType: node.docType,
          remoteId: node.remoteId,
          syncStatus: localPending ? 'pending' : 'synced',
          visibility: existing?.visibility === 'recovery' ? 'recovery' : 'workspace',
          ...(existing?.lastSyncedDigest ? { lastSyncedDigest: existing.lastSyncedDigest } : {}),
          ...(existing?.lastPublishedDigest
            ? { lastPublishedDigest: existing.lastPublishedDigest }
            : {}),
          ...(node.lastUpdateTime ? { lastRemoteUpdateTime: node.lastUpdateTime } : {}),
          ...(node.remoteUpdatedAt !== undefined
            ? { lastRemoteUpdatedAt: node.remoteUpdatedAt }
            : {}),
          ...(existing?.createdAt ? { createdAt: existing.createdAt } : {}),
          updatedAt: new Date(node.updatedAt).toISOString(),
        },
      ];
    });
    await Promise.all([
      this.saveDraftLinks(changedLinks),
      this.removeDraftLinks(projectId, result.removedFileIds).catch(() => undefined),
    ]);

    const changedFileIds = Array.from(new Set([...changedIds, ...deletedIds]));
    this.notifyWorkspace(projectId, {
      ...(deletedIds.size > 0 ? { recycleChanged: true } : {}),
      ...(changedFileIds.length > 0 ? { changedFileIds } : {}),
    });
    return true;
  }
  async listConflicts(projectId: string): Promise<WorkspaceConflictRecord[]> {
    return await this.decorateWorkspaceConflicts(
      projectId,
      await this.syncPersistence.listWorkspaceConflicts(projectId),
    );
  }
  private async getArchivedMetadataAlias(
    projectId: string,
    fileId: string,
  ): Promise<WorkspaceArchivedAliasMarker | undefined> {
    return this.syncPersistence.getWorkspaceMeta<WorkspaceArchivedAliasMarker>(
      projectId,
      workspaceArchivedAliasKey(fileId),
    );
  }
  private async assertMetadataAliasWritable(projectId: string, fileId: string): Promise<void> {
    if (await this.getArchivedMetadataAlias(projectId, fileId)) {
      throw shellError(() =>
        shellText('messages.thisOldFileIdWasArchivedReopenTheServerFileFromThe'),
      );
    }
  }
  private async assertMetadataAliasRemoteReadable(
    projectId: string,
    fileId: string,
  ): Promise<void> {
    const conflicts = await readConflictMetadata(this.syncPersistence, projectId);
    if (
      (await this.getArchivedMetadataAlias(projectId, fileId)) ||
      conflicts.some(
        (conflict) => conflict.fileId === fileId && conflict.id.startsWith('metadata-alias:'),
      )
    ) {
      throw createLocalContentMissingError(fileId);
    }
  }
  private async archiveEmptyMetadataAlias(
    projectId: string,
    conflict: WorkspaceConflictRecord,
  ): Promise<void> {
    await this.withFileWriteLock(projectId, conflict.fileId, async () => {
      if (!this.syncPersistence.archiveEmptyMetadataAlias) {
        throw shellError(() =>
          shellText('messages.theCurrentCacheCannotSafelyClearOldFileNoticesRefreshTheEditor'),
        );
      }
      const snapshot = await this.getWorkspaceSyncSnapshot(projectId);
      if (this.disposed) throw new DOMException('Workspace adapter disposed', 'AbortError');
      const manifest = normalizeSharedFileTreeManifest(
        snapshot.fileTree,
        this.options.applicationId,
        this.options.getUserCode?.(),
      );
      const [localNode, link] = await Promise.all([
        this.baseVfs.getNode(projectId, conflict.fileId),
        this.loadDraftLink(projectId, conflict.fileId),
      ]);
      const canonical = manifest.nodes.find((node) => node.id === conflict.remoteFileId);
      if (
        snapshot.mode !== 'v2' ||
        !localNode ||
        localNode.type !== 'file' ||
        !link ||
        canonical?.type !== 'file' ||
        canonical.id === conflict.fileId ||
        canonical.docType !== localNode.docType ||
        canonical.docType !== link.docType ||
        canonical.remoteId !== link.remoteId ||
        manifest.nodes.filter(
          (node) =>
            node.type === 'file' &&
            node.docType === canonical.docType &&
            node.remoteId === canonical.remoteId,
        ).length !== 1 ||
        hasSharedTombstone(manifest, { id: canonical.id, remoteId: canonical.remoteId }) ||
        hasSharedTombstone(manifest, { id: conflict.fileId, remoteId: link.remoteId })
      ) {
        throw shellError(() =>
          shellText('messages.theServerFileIdentityChangedOrIsInvalidRefreshTheTreeAnd'),
        );
      }
      // Refresh canonical metadata first; the raw alias guard is retained even after
      // archival so an older browser tab cannot send a late save through its outbox.
      await this.applyWorkspaceSyncSnapshot(projectId, snapshot);
      const state = await this.syncPersistence.getFileSyncState(projectId, conflict.fileId);
      const canonicalState = await this.syncPersistence.getFileSyncState(projectId, canonical.id);
      await this.syncPersistence.archiveEmptyMetadataAlias(projectId, {
        conflictId: conflict.id,
        fileId: conflict.fileId,
        remoteFileId: canonical.id,
        remoteId: canonical.remoteId,
        docType: canonical.docType,
        ...(state ? { expectedLocalRevision: state.localRevision } : {}),
        ...(canonicalState?.remoteNodeRevision
          ? { expectedCanonicalNodeRevision: canonicalState.remoteNodeRevision }
          : {}),
      });
      // The independent atomic marker remains authoritative if updating this legacy
      // lookup fails or an old tab subsequently rewrites the draft link.
      await this.saveDraftLink({
        ...link,
        visibility: 'recovery',
        orphanReason: 'metadata_alias_archived',
        updatedAt: new Date().toISOString(),
      });
      this.broadcastWorkspaceChange(projectId, 'local', undefined, false, [
        conflict.fileId,
        canonical.id,
      ]);
      this.notifyWorkspace(projectId, { changedFileIds: [conflict.fileId, canonical.id] });
    });
  }
  async inspectSyncRecovery(
    projectId: string,
    fileId: string,
    options?: WorkspaceSyncRecoveryInspectionOptions,
  ): Promise<WorkspaceSyncRecoveryPreview> {
    return (await this.inspectSyncRecoveries(projectId, [fileId], options))[0]!;
  }

  /** One local read set and one remote batch per inspection, independent of write readiness. */
  async inspectSyncRecoveries(
    projectId: string,
    fileIds: string[],
    options: WorkspaceSyncRecoveryInspectionOptions = {},
  ): Promise<WorkspaceSyncRecoveryPreview[]> {
    const [conflicts, records, nodes, states] = await Promise.all([
      this.syncPersistence.listWorkspaceConflicts(projectId),
      this.syncPersistence.listOutboxRecords(projectId),
      this.baseVfs.listTree(projectId),
      this.syncPersistence.listFileSyncStates(projectId),
    ]);
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const stateById = new Map(states.map((state) => [state.fileId, state]));
    const owners = nodes.filter(
      (node) => node.type === 'file' && node.docType === REACT_PAGE_DOC_TYPE,
    );
    const bundles = new Map(
      owners.map((owner) => [owner.id, getReactPageRecoveryNodes(nodes, owner)]),
    );
    const ownerById = new Map(
      [...bundles].flatMap(([id, bundle]) => bundle.map((node) => [node.id, id] as const)),
    );
    const reads = new Map<string, Promise<FileContent | undefined>>();
    const readLocal = (id: string) => {
      let read = reads.get(id);
      if (!read) {
        read = this.readRecoveryLocalContent(projectId, id);
        reads.set(id, read);
      }
      return read;
    };
    const byteSize = (content: FileContent) =>
      new TextEncoder().encode(
        typeof content === 'string' ? content : JSON.stringify(content, null, 2),
      ).byteLength;
    const previews = await Promise.all(
      [...new Set(fileIds)].map(async (fileId): Promise<WorkspaceSyncRecoveryPreview> => {
        const affected = new Set([fileId]);
        let expanded = true;
        while (expanded) {
          expanded = false;
          const add = (id: string) => {
            if (!affected.has(id)) {
              affected.add(id);
              expanded = true;
            }
          };
          for (const id of affected) {
            const owner = ownerById.get(id);
            if (owner) for (const node of bundles.get(owner)!) add(node.id);
          }
          for (const conflict of conflicts)
            if (affected.has(conflict.fileId) && conflict.remoteFileId) add(conflict.remoteFileId);
          for (const record of records)
            if (record.aggregateIds.some((id) => affected.has(id)))
              for (const id of record.aggregateIds) add(id);
        }
        const ownerFileId = ownerById.get(fileId);
        const localId = ownerFileId ?? fileId;
        const owner = byId.get(localId);
        const members = bundles.get(localId) ?? (owner ? [owner] : []);
        const localContents: Record<string, FileContent> = {};
        let localContent: FileContent | undefined;
        let reason: string | undefined;
        for (const member of members) {
          if (member.type !== 'file') continue;
          try {
            const content = await readLocal(member.id);
            if (content !== undefined) localContents[member.id] = content;
          } catch (cause) {
            reason ??= String(cause instanceof Error ? cause.message : cause);
          }
        }
        try {
          localContent =
            ownerFileId && owner
              ? { ...collectReactPageRecoveryProject({ nodes, owner, contents: localContents }) }
              : localContents[localId];
          if (localContent === undefined) reason ??= shellText('messages.recoveryLocalUnavailable');
        } catch (cause) {
          reason ??= String(cause instanceof Error ? cause.message : cause);
        }
        return {
          fileId,
          ...(ownerFileId ? { ownerFileId } : {}),
          affectedFileIds: [...affected],
          expectedLocalRevisions: Object.fromEntries(
            [...affected].map((id) => [id, stateById.get(id)?.localRevision ?? -1]),
          ),
          fileNames: Object.fromEntries(
            nodes
              .filter((node) => affected.has(node.id))
              .map((node) => [node.id, node.displayName || node.name]),
          ),
          localContents,
          ...(localContent !== undefined ? { localContent } : {}),
          localVersion: {
            available: localContent !== undefined,
            ...(localContent !== undefined ? { byteSize: byteSize(localContent) } : {}),
            ...(members.length
              ? { updatedAt: Math.max(...members.map((node) => node.updatedAt)) }
              : {}),
            ...(reason ? { reason } : {}),
          },
          conflicts: conflicts.filter((conflict) => affected.has(conflict.fileId)),
          unknownOperationIds: records
            .filter(
              (record) =>
                record.aggregateIds.some((id) => affected.has(id)) &&
                (record.state === 'sending' || (record.state === 'retry' && record.attempts > 0)),
            )
            .map((record) => record.id),
        };
      }),
    );
    if (options.localOnly || !previews.length) return previews;
    try {
      const snapshot = await this.readWorkspaceSyncSnapshotForInspection();
      const remoteNodes = new Map(snapshot.fileTree.nodes.map((node) => [node.id, node]));
      const remoteId = (preview: WorkspaceSyncRecoveryPreview, id: string) => {
        const owner = ownerById.get(id) ?? id;
        return (
          preview.conflicts.find((conflict) => conflict.fileId === owner && conflict.remoteFileId)
            ?.remoteFileId ?? owner
        );
      };
      const targets = new Map(
        previews.map((preview) => [
          preview.fileId,
          [
            ...new Set(
              preview.affectedFileIds
                .filter((id) => byId.get(id)?.type !== 'directory' || ownerById.has(id))
                .map((id) => remoteId(preview, id)),
            ),
          ],
        ]),
      );
      const contents = await this.readRecoveryRemoteContents(snapshot, [
        ...new Set([...targets.values()].flat()),
      ]);
      for (const preview of previews) {
        const ids = targets.get(preview.fileId)!;
        preview.remoteRevisions = Object.fromEntries(
          [...new Set([...preview.affectedFileIds, ...ids])].map((id) => {
            const node = remoteNodes.get(id);
            return [
              id,
              {
                exists: Boolean(node),
                ...(node?.nodeRevision ? { nodeRevision: node.nodeRevision } : {}),
                ...(node?.contentRevision ? { contentRevision: node.contentRevision } : {}),
              },
            ];
          }),
        );
        try {
          preview.deletion = await this.inspectRecoveryDeletion(
            projectId,
            preview.affectedFileIds,
            snapshot,
            nodes,
          );
        } catch (cause) {
          preview.deletion = {
            allowed: false,
            reason: String(cause instanceof Error ? cause.message : cause),
          };
        }
        const selectedId = remoteId(preview, preview.ownerFileId ?? preview.fileId);
        const selected = contents.get(selectedId);
        const content = selected?.content;
        const updatedAt = remoteNodes.get(selectedId)?.updatedAt;
        if (content !== undefined) preview.remoteContent = content;
        preview.remoteVersion = {
          available: content !== undefined,
          ...(content !== undefined ? { byteSize: byteSize(content) } : {}),
          ...(typeof updatedAt === 'number' ? { updatedAt } : {}),
          ...(selected?.reason ? { reason: selected.reason } : {}),
        };
        const unavailable = ids
          .map((id) => contents.get(id))
          .find((item) => item?.content === undefined);
        preview.restore = {
          allowed: ids.length > 0 && !unavailable,
          reason: unavailable?.reason ?? shellText('messages.recoveryRemoteReady'),
        };
      }
    } catch (cause) {
      const reason = String(cause instanceof Error ? cause.message : cause);
      for (const preview of previews) {
        preview.remoteVersion ??= { available: false, reason };
        preview.restore = { allowed: false, reason };
        preview.deletion ??= { allowed: false, reason };
      }
    }
    return previews;
  }

  private async readRecoveryRemoteContents(
    snapshot: WorkspaceSyncSnapshotResponse,
    fileIds: string[],
    signal?: AbortSignal,
  ): Promise<Map<string, { content?: FileContent; reason?: string }>> {
    const results = new Map<string, { content?: FileContent; reason?: string }>();
    const nodes = fileIds.flatMap((id) => {
      const node = snapshot.fileTree.nodes.find((node) => node.id === id);
      if (
        node?.type === 'file' &&
        isWorkspaceSyncedDocType(node.docType) &&
        node.remoteId &&
        node.nodeRevision &&
        node.contentRevision
      )
        return [node];
      results.set(id, {
        reason: shellText(
          node ? 'messages.recoveryRemoteUnavailable' : 'messages.recoveryRemoteAbsent',
        ),
      });
      return [];
    });
    for (let offset = 0; offset < nodes.length; offset += WORKSPACE_RECOVERY_BATCH_SIZE) {
      const batch = nodes.slice(offset, offset + WORKSPACE_RECOVERY_BATCH_SIZE);
      try {
        const response = await this.workspaceSyncClient.getContents(
          batch.map((node) => ({
            remoteId: node.remoteId!,
            docType: node.docType!,
            contentRevision: node.contentRevision,
          })),
          signal,
        );
        for (const node of batch) {
          const item = response.items.find(
            (item) => item.remoteId === node.remoteId && item.docType === node.docType,
          );
          if (
            response.applicationId !== this.options.applicationId ||
            item?.status !== 'ok' ||
            !item.draft ||
            item.nodeId !== node.id ||
            item.nodeRevision !== node.nodeRevision ||
            item.contentRevision !== node.contentRevision
          ) {
            results.set(node.id, {
              reason: shellText('messages.theRemoteVersionChangedRefreshAndCompareBeforeChoosing'),
            });
            continue;
          }
          try {
            const loaded = this.decodeSharedFileContent(
              {
                ...node,
                type: 'file',
                docType: node.docType as SharedFileTreeFileNode['docType'],
                remoteId: node.remoteId!,
                createdAt: Number(node.createdAt) || 0,
                updatedAt: Number(node.updatedAt) || 0,
              },
              item.draft,
            );
            if (!loaded || (node.docType === REACT_PAGE_DOC_TYPE && !loaded.reactPageProject))
              throw shellError(() => shellText('messages.unableToLoadRemoteContent') + node.name);
            results.set(node.id, {
              content: (loaded.reactPageProject ?? loaded.content) as FileContent,
            });
          } catch (cause) {
            results.set(node.id, {
              reason: String(cause instanceof Error ? cause.message : cause),
            });
          }
        }
      } catch (cause) {
        const reason = String(cause instanceof Error ? cause.message : cause);
        for (const node of batch) results.set(node.id, { reason });
      }
    }
    return results;
  }

  /** Absence in the full workspace snapshot permits explicit local cleanup, never a remote delete. */
  private async inspectRecoveryDeletion(
    projectId: string,
    fileIds: string[],
    snapshot: WorkspaceSyncSnapshotResponse,
    localNodes?: FSNodeMetadata[],
  ): Promise<{ allowed: boolean; reason: string }> {
    if (
      snapshot.mode !== 'v2' ||
      snapshot.applicationId !== this.options.applicationId ||
      snapshot.fileTree.applicationId !== this.options.applicationId
    )
      return {
        allowed: false,
        get reason() {
          return shellText('messages.theCompleteRemoteTreeCouldNotBeVerifiedLocalRecordsWereKept');
        },
      };
    const nodes = localNodes ?? (await this.baseVfs.listTree(projectId));
    const derivedIds = new Set(
      nodes.flatMap((owner) =>
        owner.docType === REACT_PAGE_DOC_TYPE && fileIds.includes(owner.id)
          ? getReactPageRecoveryNodes(nodes, owner)
              .filter((node) => node.id !== owner.id)
              .map((node) => node.id)
          : [],
      ),
    );
    for (const id of fileIds) {
      if (derivedIds.has(id)) continue;
      if (snapshot.fileTree.nodes.some((node) => node.id === id))
        return {
          allowed: false,
          get reason() {
            return shellText('messages.theseFilesAreStillInTheRemoteTreeUseVersionRecoveryInstead');
          },
        };
      const [node, state, link] = await Promise.all([
        this.baseVfs.getNode(projectId, id),
        this.syncPersistence.getFileSyncState(projectId, id),
        this.loadDraftLink(projectId, id),
      ]);
      const docType = node?.docType ?? state?.docType ?? link?.docType;
      const docTypes = new Set([node?.docType, state?.docType, link?.docType].filter(Boolean));
      const identities = new Set([node?.remoteId, state?.remoteId, link?.remoteId].filter(Boolean));
      if (
        node?.type === 'directory' ||
        !isWorkspaceSyncedDocType(docType) ||
        docTypes.size !== 1 ||
        identities.size !== 1
      )
        return {
          allowed: false,
          get reason() {
            return shellText(
              'messages.theFileIdentityCannotBeUniquelyVerifiedCheckTreeAndServerConsistency',
            );
          },
        };
      const remoteId = [...identities][0];
      if (
        snapshot.fileTree.nodes.some(
          (item) => item.docType === docType && item.remoteId === remoteId,
        )
      )
        return {
          allowed: false,
          get reason() {
            return shellText('messages.theServerObjectStillHasAValidTreeEntryUseOldCopy');
          },
        };
      if (
        link?.remoteExists === false &&
        !state?.remoteNodeRevision &&
        !state?.remoteContentRevision
      )
        return {
          allowed: false,
          get reason() {
            return shellText('messages.thisNewFileHasNotBeenSynchronizedHandleItInTheFile');
          },
        };
    }
    return {
      allowed: true,
      get reason() {
        return shellText('messages.theseFilesAreNoLongerInTheRemoteTreeBackUpTheir');
      },
    };
  }

  private async readRecoveryLocalContent(
    projectId: string,
    fileId: string,
  ): Promise<FileContent | undefined> {
    const node = await this.baseVfs.getNode(projectId, fileId);
    if (node?.type !== 'file') return undefined;
    try {
      return await this.baseVfs.readFile(projectId, fileId);
    } catch (error) {
      if (
        error instanceof Error &&
        ((error as Error & { code?: string }).code === 'FILE_CONTENT_MISSING' ||
          error.message === 'File content not found: ' + fileId)
      )
        return undefined;
      throw error;
    }
  }

  async listSyncRecoveryBackups(projectId: string): Promise<WorkspaceSyncRecoveryBackup[]> {
    return (await this.syncPersistence.listSyncRecoveryBackups?.(projectId)) ?? [];
  }

  async recoverWorkspace(
    projectId: string,
    options: WorkspaceRebuildOptions,
  ): Promise<WorkspaceSyncRecoveryBackup> {
    if (projectId !== this.options.applicationId)
      throw shellError(() => shellText('messages.theCurrentProjectHasChanged'));
    if (this.disposed) throw new DOMException('Workspace adapter disposed', 'AbortError');
    if (!this.syncPersistence.applyWorkspaceRecovery)
      throw shellError(() => shellText('messages.theCurrentCacheDoesNotSupportSafeRecovery'));
    await this.baseVfs.initialize(projectId);
    const bootstrap = this.workspaceSyncBootstrapByProject.get(projectId);
    bootstrap?.controller.abort();
    this.workspaceSyncBootstrapByProject.delete(projectId);
    this.workspacePullAbortByProject.get(projectId)?.abort();
    for (const load of this.workspaceContentLoads.values()) load.controller.abort();
    this.clearWorkspaceSyncBootstrapRetry(projectId);
    this.workspaceSyncRetryAfterByProject.set(projectId, Number.POSITIVE_INFINITY);
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    let applied = false;
    let appliedBackupId: string | undefined;
    try {
      return await outbox.recover(
        async () => {
          const remote = await this.readWorkspaceSyncSnapshotForInspection(options.signal);
          return withWorkspaceMaintenance(this.maintenanceScope(projectId), ['*'], () =>
            runSharedFileTreeExclusive(this.options.applicationId, async () => {
              const check = () => {
                if (this.disposed)
                  throw new DOMException('Workspace adapter disposed', 'AbortError');
                options.signal?.throwIfAborted();
                options.beforeApply?.();
              };
              check();
              const assertRecoverableProtection = async () => {
                const scope = this.maintenanceScope(projectId);
                const [protection, external] = await Promise.all([
                  readWorkspaceProtection(scope),
                  readWorkspaceProtection(scope, { excludeLocalUnsaved: true }),
                ]);
                const blocked = new Map<
                  string,
                  { reason: string; source: 'current' | 'other' | 'unknown' }
                >();
                for (const [id, reason] of Object.entries(protection)) {
                  if (!isEditorUnsavedReason(reason) || options.localContents?.[id] === undefined)
                    blocked.set(id, {
                      reason,
                      source:
                        id === '*' || !isEditorUnsavedReason(reason)
                          ? 'unknown'
                          : external[id]
                            ? 'other'
                            : 'current',
                    });
                }
                for (const [id, reason] of Object.entries(external))
                  blocked.set(id, {
                    reason,
                    source: id !== '*' && isEditorUnsavedReason(reason) ? 'other' : 'unknown',
                  });
                if (!blocked.size) return;
                const blockers = [...blocked].map(([fileId, item]) => {
                  const node = nodes.get(fileId);
                  return {
                    fileId,
                    ...(node ? { fileName: node.name, path: node.path } : {}),
                    ...item,
                  };
                });
                throw Object.assign(
                  shellError(() =>
                    shellText('messages.workspaceRecoveryBlocked', {
                      files: blockers
                        .map((item) => {
                          const reason =
                            item.source === 'current'
                              ? shellText('messages.workspaceRecoveryWorkingNotArchived')
                              : item.source === 'other'
                                ? shellText('messages.workspaceRecoveryOtherWorking')
                                : item.fileId === '*'
                                  ? shellText('messages.workspaceRecoverySourceUnknown')
                                  : shellText('messages.workspaceRecoveryProtectedFile', {
                                      reason: item.reason,
                                    });
                          const file =
                            item.fileId === '*'
                              ? shellText('messages.workspaceRecoveryUnknownFile')
                              : item.path || item.fileName || item.fileId;
                          return `${file}: ${reason}`;
                        })
                        .join('\n'),
                    }),
                  ),
                  {
                    code: 'WORKSPACE_RECOVERY_BLOCKED',
                    applied: false,
                    fileIds: blockers.map((item) => item.fileId),
                    blockers,
                  },
                );
              };
              const [local, states, records, conflicts, storedGeneration, revision, draftLinks] =
                await Promise.all([
                  this.syncPersistence.getWorkspaceSnapshot(projectId),
                  this.syncPersistence.listFileSyncStates(projectId),
                  this.syncPersistence.listOutboxRecords(projectId),
                  this.syncPersistence.listWorkspaceConflicts(projectId),
                  this.syncPersistence.getWorkspaceMeta<string>(
                    projectId,
                    'workspace-sync:generation',
                  ),
                  this.syncPersistence.getWorkspaceMeta<string>(
                    projectId,
                    'workspace-sync:revision',
                  ),
                  this.listDraftLinks(projectId).catch(() => []),
                ]);
              check();
              const manifest = normalizeSharedFileTreeManifest(
                remote.fileTree,
                this.options.applicationId,
                this.options.getUserCode?.(),
              );
              const paths = buildSharedFileTreeManifestPathMap(manifest);
              const rawNodes = new Map(remote.fileTree.nodes.map((node) => [node.id, node]));
              const ids = new Set([
                ...local.nodes.map((node) => node.id),
                ...states.map((state) => state.fileId),
                ...records.flatMap((record) =>
                  Array.isArray(record.aggregateIds) ? record.aggregateIds : [],
                ),
                ...conflicts.flatMap((conflict) => [
                  conflict.fileId,
                  ...(conflict.remoteFileId ? [conflict.remoteFileId] : []),
                ]),
                ...Object.keys(options.localContents ?? {}),
              ]);
              const nodes = new Map(local.nodes.map((node) => [node.id, node]));
              const stateById = new Map(states.map((state) => [state.fileId, state]));
              const backup: WorkspaceSyncRecoveryBackup = {
                id: this.createWorkspaceOperationId(),
                createdAt: Date.now(),
                resolution: options.source === 'local' ? 'keep-local' : 'accept-remote',
                reason: 'generation-recovery',
                ...(storedGeneration !== undefined ? { generation: storedGeneration } : {}),
                outbox: records,
                conflicts,
                draftLinks,
                files: await Promise.all(
                  [...ids].map(async (fileId) => {
                    const [content, base] = await Promise.all([
                      this.readRecoveryLocalContent(projectId, fileId),
                      this.syncPersistence.getWorkspaceMeta<FileContent>(
                        projectId,
                        `workspace-sync:base:${fileId}`,
                      ),
                    ]);
                    return {
                      fileId,
                      ...(nodes.has(fileId) ? { node: nodes.get(fileId)! } : {}),
                      ...(stateById.has(fileId) ? { state: stateById.get(fileId)! } : {}),
                      ...(content !== undefined ? { local: content } : {}),
                      ...(base !== undefined ? { base } : {}),
                      ...(options.localContents?.[fileId] !== undefined
                        ? { working: structuredClone(options.localContents[fileId]) }
                        : {}),
                    };
                  }),
                ),
              };
              const files: WorkspaceRecoveryTransaction['files'] = manifest.nodes.map((node) => {
                const raw = rawNodes.get(node.id);
                return {
                  fileId: node.id,
                  node: {
                    id: node.id,
                    name: node.name,
                    type: node.type,
                    parentId: node.parentId,
                    path: paths.get(node.id)!,
                    createdAt: node.createdAt,
                    updatedAt: node.updatedAt,
                    ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
                    ...(node.type === 'file'
                      ? {
                          docType: node.docType,
                          remoteId: node.remoteId,
                          contentCached: false,
                          ...(node.docType ? { docType: node.docType } : {}),
                          ...(node.remoteModuleId ? { remoteModuleId: node.remoteModuleId } : {}),
                          ...(node.docType === 'api' ? { apiTaskType: node.apiTaskType } : {}),
                        }
                      : {}),
                    ...(raw?.nodeRevision ? { remoteNodeRevision: raw.nodeRevision } : {}),
                    ...(raw?.contentRevision ? { remoteContentRevision: raw.contentRevision } : {}),
                  },
                  state: {
                    fileId: node.id,
                    localRevision: 0,
                    updatedAt: Date.now(),
                    status: node.type === 'file' ? 'metadata-only' : 'clean',
                    ...(node.type === 'file'
                      ? { docType: node.docType, remoteId: node.remoteId }
                      : {}),
                    ...(raw?.nodeRevision ? { remoteNodeRevision: raw.nodeRevision } : {}),
                    ...(raw?.contentRevision ? { remoteContentRevision: raw.contentRevision } : {}),
                  },
                };
              });
              if (options.source === 'local') {
                const requested = new Set(options.fileIds ?? []);
                const ontologySelections = new Map<string, { fileId: string; path: string }>();
                const owners = local.nodes.filter(
                  (node) => node.type === 'file' && node.docType === REACT_PAGE_DOC_TYPE,
                );
                for (const owner of owners) {
                  if (
                    getReactPageRecoveryNodes(local.nodes, owner).some((node) =>
                      requested.has(node.id),
                    )
                  ) {
                    for (const member of getReactPageRecoveryNodes(local.nodes, owner))
                      requested.delete(member.id);
                    requested.add(owner.id);
                  }
                }
                if (!requested.size) throw createLocalContentMissingError('selection');
                const contents = Object.fromEntries(
                  backup.files.flatMap((file) => {
                    const content = file.working ?? file.local;
                    return content === undefined ? [] : [[file.fileId, content]];
                  }),
                );
                for (const fileId of requested) {
                  const original = nodes.get(fileId);
                  const content = contents[fileId];
                  if (
                    !original ||
                    original.type !== 'file' ||
                    !isWorkspaceSyncedDocType(original.docType) ||
                    content === undefined
                  )
                    throw createLocalContentMissingError(fileId);
                  const ontologyScope =
                    original.docType === 'ontology'
                      ? await this.checkOntologyBackupRestore(
                          projectId,
                          { fileId, node: original },
                          content,
                          remote,
                          options.signal,
                        )
                      : undefined;
                  if (ontologyScope) {
                    const key = JSON.stringify([ontologyScope.moduleId, ontologyScope.group]);
                    const previous = ontologySelections.get(key);
                    if (previous)
                      throw Object.assign(
                        shellError(() =>
                          shellText('messages.ontologyBackupSelectionDuplicate', {
                            file: original.path || original.name,
                            previous: previous.path,
                            module: ontologyScope.moduleId,
                            group:
                              ontologyScope.group || shellText('messages.ontologyBackupRootGroup'),
                          }),
                        ),
                        {
                          code: 'ONTOLOGY_RESTORE_SCOPE_OCCUPIED',
                          applied: false,
                          fileId,
                          fileIds: [previous.fileId, fileId],
                          ...ontologyScope,
                        },
                      );
                    ontologySelections.set(key, { fileId, path: original.path || original.name });
                  }
                  const now = Date.now();
                  const id = createWorkspaceArtifactId();
                  const name = `${original.name} (恢复副本-${id.slice(0, 8)})`;
                  const copy: FSNodeMetadata = {
                    id,
                    name,
                    type: 'file',
                    docType: original.docType,
                    ...(original.docType ? { docType: original.docType } : {}),
                    ...(ontologyScope ? { remoteModuleId: ontologyScope.moduleId } : {}),
                    parentId: null,
                    path: '/' + name + (DOC_TYPE_EXTENSIONS[original.docType] ?? ''),
                    createdAt: now,
                    updatedAt: now,
                    contentCached: true,
                  };
                  const entries =
                    original.docType === REACT_PAGE_DOC_TYPE
                      ? buildReactPageRecoveryPlan({
                          nodes: files.map((file) => file.node!),
                          owner: copy,
                          project: collectReactPageRecoveryProject({
                            nodes: local.nodes,
                            owner: original,
                            contents,
                          }),
                        }).upserts
                      : [{ node: copy, content: normalizeRecoveredFileContent(copy, content) }];
                  for (const entry of entries)
                    files.push({
                      fileId: entry.node.id,
                      node: entry.node,
                      localCopy: true,
                      ...(entry.content !== undefined ? { content: entry.content } : {}),
                      ...(entry.node.id !== id
                        ? { derivedFrom: id }
                        : {
                            state: {
                              fileId: id,
                              docType: original.docType,
                              // Only the owner queues a new draft; sidecars remain derived local files.
                              status: 'local-only' as const,
                              localRevision: 1,
                              updatedAt: now,
                            },
                          }),
                    });
                }
              }
              await assertRecoverableProtection();
              check();
              await this.syncPersistence.applyWorkspaceRecovery!(projectId, {
                expectedNodes: local.nodes,
                expectedLocalRevisions: {}, // Whole-workspace CAS uses the complete expectedFileStates.
                expectedFileStates: states,
                expectedOutbox: records,
                expectedConflicts: conflicts,
                expectedWorkspaceRevision: revision ?? '0',
                workspaceRevision: remote.revision,
                generationRecovery: {
                  expectedGeneration: storedGeneration,
                  generation: remote.generation,
                  projectRevision: remote.projectRevision,
                },
                backup,
                files,
                replacementOutbox: [],
                beforeApply: check,
              });
              applied = true;
              appliedBackupId = backup.id;
              // This editor remains frozen. A cold reload creates sessions for the new baseline.
              this.workspaceGenerationSnapshotRequiredProjects.add(projectId);
              this.clearWorkspaceSyncBootstrapRetry(projectId);
              this.workspaceSyncRetryAfterByProject.set(projectId, Number.POSITIVE_INFINITY);
              this.broadcastWorkspaceChange(projectId, 'local', undefined, false, [...ids]);
              return (await this.listSyncRecoveryBackups(projectId)).find(
                (item) => item.id === backup.id,
              )!;
            }),
          );
        },
        {
          resumeSchedule: false,
          interrupt: true,
          ...(options.signal ? { signal: options.signal } : {}),
        },
      );
    } catch (cause) {
      throw Object.assign(
        cause instanceof Error ? cause : shellError(() => errorMessage(cause), { cause }),
        { applied, ...(appliedBackupId ? { backupId: appliedBackupId } : {}) },
      );
    } finally {
      if (!applied) {
        this.workspaceSyncRetryAfterByProject.delete(projectId);
        void this.ensureWorkspaceSyncReady(projectId)
          .then(async () => {
            // A ready editor does not bootstrap again, so resume its interrupted
            // durable request explicitly after a failed rebuild.
            if (this.workspaceSyncReadyProjects.has(projectId)) await outbox.flush();
          })
          .catch(() => undefined);
      }
    }
  }

  async restoreSyncRecoveryBackup(
    projectId: string,
    backupId: string,
    fileId: string,
    version: 'local' | 'remote' | 'base' | 'working',
  ): Promise<void> {
    const backup = (await this.listSyncRecoveryBackups(projectId)).find(
      (item) => item.id === backupId,
    );
    const selected = backup && readWorkspaceRecoveryBackupVersion(backup, fileId, version);
    const file = selected?.file;
    const content = selected?.content;
    if (content === undefined || !file?.node?.docType)
      throw shellError(() => shellText('messages.theBackupHasNoRecoverableFileContent'));
    const ontologyScope =
      file.node.docType === 'ontology'
        ? await this.checkOntologyBackupRestore(projectId, file, content)
        : undefined;
    const nodes = await this.baseVfs.listTree(projectId);
    const parentId =
      file.node.parentId && nodes.some((node) => node.id === file.node!.parentId)
        ? file.node.parentId
        : null;
    const names = new Set(
      nodes.filter((node) => node.parentId === parentId).map((node) => node.name),
    );
    let name = file.node.name + ' (恢复副本)';
    for (let i = 2; names.has(name); i++) name = file.node.name + ' (恢复副本 ' + i + ')';
    if (!this.syncPersistence.applyWorkspaceRecovery)
      throw shellError(() => shellText('messages.theCurrentCacheDoesNotSupportSafeRecovery'));
    await this.ensureWorkspaceSyncReady(projectId);
    const id = createWorkspaceArtifactId();
    const now = Date.now();
    const node: FSNodeMetadata = {
      id,
      name,
      type: 'file',
      docType: file.node.docType,
      ...(file.node.docType ? { docType: file.node.docType } : {}),
      ...(ontologyScope ? { remoteModuleId: ontologyScope.moduleId } : {}),
      parentId,
      path:
        (parentId ? (nodes.find((node) => node.id === parentId)?.path ?? '') : '') +
        '/' +
        name +
        (DOC_TYPE_EXTENSIONS[file.node.docType] ?? ''),
      createdAt: now,
      updatedAt: now,
    };
    const project =
      node.docType === REACT_PAGE_DOC_TYPE &&
      isRecord(content) &&
      typeof content.source === 'string' &&
      typeof content.entry === 'string' &&
      isRecord(content.modules)
        ? (content as unknown as ReactPageRecoveryProject)
        : undefined;
    const restoredContent = normalizeRecoveredFileContent(node, project?.source ?? content);
    const plan = project
      ? buildReactPageRecoveryPlan({ nodes, owner: node, project })
      : { upserts: [{ node, content: restoredContent }], affectedFileIds: [id] };
    const operation = await this.buildWorkspaceUpsertOperation(
      projectId,
      node,
      restoredContent,
      undefined,
      project,
    );
    const localRevisions = { [id]: 1 };
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    const operationId = this.createWorkspaceOperationId();
    const transactionId = this.createWorkspaceOperationId();
    const record: WorkspaceOutboxRecord = {
      id: operationId,
      projectId,
      transactionId,
      aggregateIds: [id],
      state: 'pending',
      expectedGeneration: this.writableWorkspaceGeneration(projectId, outbox),
      payload: {
        operationId,
        transactionId,
        clientId: await this.getWorkspaceSyncClientId(projectId),
        baseRevision: outbox.getRevision(),
        expectedGeneration: this.writableWorkspaceGeneration(projectId, outbox),
        operations: [operation],
      } satisfies WorkspaceSyncCommitCommand,
      localRevisions,
      attempts: 0,
      nextAttemptAt: now,
      createdAt: this.nextWorkspaceOperationTimestamp(),
      updatedAt: now,
    };
    await this.syncPersistence.applyWorkspaceRecovery(projectId, {
      expectedLocalRevisions: Object.fromEntries(plan.affectedFileIds.map((id) => [id, -1])),
      expectedOutbox: [],
      backup: {
        id: this.createWorkspaceOperationId(),
        createdAt: now,
        resolution: 'keep-local',
        files: [{ fileId: id, node, local: content }],
      },
      files: plan.upserts.map((entry) => ({
        fileId: entry.node.id,
        node: entry.node,
        ...(entry.content !== undefined ? { content: entry.content } : {}),
        ...(entry.node.id === id
          ? {
              state: {
                fileId: id,
                ...(entry.node.docType ? { docType: entry.node.docType } : {}),
                remoteId: operation.remoteId,
                status: 'pending' as const,
                localRevision: 1,
                updatedAt: now,
              },
            }
          : {}),
      })),
      replacementOutbox: [record],
    });
    this.broadcastWorkspaceChange(projectId, 'local', undefined, false, plan.affectedFileIds);
    this.notifyWorkspace(projectId, { changedFileIds: plan.affectedFileIds });
    await outbox.flush();
    if ((await this.syncPersistence.getFileSyncState(projectId, id))?.status !== 'clean')
      throw Object.assign(
        shellError(() =>
          shellText('messages.theRecoveryCopyWasSavedButTheServerDraftStillNeedsSynchronization'),
        ),
        {
          code: 'WORKSPACE_RECOVERY_PENDING',
          applied: true,
          fileIds: plan.affectedFileIds,
        },
      );
  }

  /** Inspect only when restoring, before creating a second document or enqueueing its draft. */
  private async checkOntologyBackupRestore(
    projectId: string,
    file: WorkspaceSyncRecoveryBackup['files'][number],
    content: FileContent,
    inspectedRemote?: WorkspaceSyncSnapshotResponse,
    signal?: AbortSignal,
  ): Promise<{ moduleId: string; group: string }> {
    const node = file.node!;
    const fail = (reason: () => string, cause?: unknown) =>
      Object.assign(
        shellError(
          () =>
            shellText('messages.ontologyBackupRestoreUnverified', {
              file: node.path || node.name || file.fileId,
              reason: reason(),
            }),
          cause === undefined ? undefined : { cause },
        ),
        { code: 'ONTOLOGY_RESTORE_SCOPE_UNVERIFIED', applied: false, fileId: file.fileId },
      );
    let definition: unknown = content;
    try {
      if (typeof definition === 'string') definition = JSON.parse(definition);
    } catch (cause) {
      throw fail(() => shellText('messages.ontologyBackupIdentityInvalid'), cause);
    }
    if (
      !isRecord(definition) ||
      (definition.scope !== undefined && !isRecord(definition.scope)) ||
      (isRecord(definition.scope) &&
        definition.scope.moduleId !== undefined &&
        typeof definition.scope.moduleId !== 'string') ||
      (definition['x-ontology-group'] !== undefined &&
        typeof definition['x-ontology-group'] !== 'string')
    )
      throw fail(() => shellText('messages.ontologyBackupIdentityInvalid'));
    const scope = isRecord(definition.scope) ? definition.scope : undefined;
    if (scope?.topUnit !== undefined && !this.options.getTopUnit?.())
      throw fail(() => shellText('messages.ontologyBackupTenantUnknown'));
    if (
      projectId !== this.options.applicationId ||
      (scope?.applicationId !== undefined && scope.applicationId !== projectId) ||
      (scope?.topUnit !== undefined &&
        this.options.getTopUnit?.() !== undefined &&
        scope.topUnit !== this.options.getTopUnit?.())
    )
      throw fail(() => shellText('messages.ontologyBackupScopeMismatch'));
    let remote: WorkspaceSyncSnapshotResponse;
    try {
      remote = inspectedRemote ?? (await this.readWorkspaceSyncSnapshotForInspection(signal));
    } catch (cause) {
      throw fail(() => errorMessage(cause), cause);
    }
    const originalId = node.remoteId ?? file.fileId;
    const originals = remote.fileTree.nodes.filter(
      (item) =>
        item.type === 'file' &&
        item.docType === 'ontology' &&
        (item.id === file.fileId || item.remoteId === originalId),
    );
    const nativeModules = new Set(
      originals.flatMap((item) =>
        typeof item.remoteModuleId === 'string' ? [item.remoteModuleId] : [],
      ),
    );
    if (typeof node.remoteModuleId === 'string') nativeModules.add(node.remoteModuleId);
    if (nativeModules.size > 1) throw fail(() => shellText('messages.ontologyBackupScopeMismatch'));
    const nativeModule = [...nativeModules][0];
    const declaredModule = typeof scope?.moduleId === 'string' ? scope.moduleId : undefined;
    if (
      nativeModule !== undefined &&
      declaredModule !== undefined &&
      nativeModule !== declaredModule
    )
      throw fail(() => shellText('messages.ontologyBackupScopeMismatch'));
    const moduleId = nativeModule ?? declaredModule;
    if (typeof moduleId !== 'string' || !moduleId.trim())
      throw fail(() => shellText('messages.ontologyBackupModuleUnknown'));
    const group =
      typeof definition['x-ontology-group'] === 'string' ? definition['x-ontology-group'] : '';
    let revisions: unknown;
    try {
      revisions = await this.client.request<unknown>(
        `/app/ontology/draft/revisions/${encodeURIComponent(projectId)}/${encodeURIComponent(moduleId)}`,
        signal ? { signal } : undefined,
      );
    } catch (cause) {
      throw fail(() => errorMessage(cause), cause);
    }
    if (
      !isRecord(revisions) ||
      Object.values(revisions).some(
        (revision) => typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0,
      )
    )
      throw fail(() => shellText('messages.ontologyBackupRevisionInvalid'));
    if (!Object.hasOwn(revisions, group)) return { moduleId, group };
    // A document cannot change its group through ordinary writes. An unambiguous
    // original native identity therefore provides a safe opening target without loading bodies.
    const originalCandidates = originals.filter((item) => item.remoteModuleId === moduleId);
    const existingFileId = originalCandidates.length === 1 ? originalCandidates[0]!.id : undefined;
    throw Object.assign(
      shellError(() =>
        shellText('messages.ontologyBackupScopeOccupied', {
          file: node.path || node.name || file.fileId,
          module: moduleId,
          group: group || shellText('messages.ontologyBackupRootGroup'),
        }),
      ),
      {
        code: 'ONTOLOGY_RESTORE_SCOPE_OCCUPIED',
        applied: false,
        fileId: file.fileId,
        moduleId,
        group,
        ...(existingFileId ? { existingFileId } : {}),
      },
    );
  }

  async reconcileRemoteCopies(projectId: string, fileIds?: readonly string[]): Promise<string[]> {
    await this.ensureWorkspaceSyncReady(projectId);
    const requestedIds = fileIds ? new Set(fileIds.filter((fileId) => fileId.trim())) : undefined;
    if (requestedIds && requestedIds.size === 0) return [];
    const persistence = this.syncPersistence;
    if (!persistence.applyWorkspaceRecovery) return [];
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    // The cross-tab send lock prevents a retired old job from being sent during comparison.
    return outbox.recover(
      async () => {
        const request = this.beginRecoveryRequest();
        try {
          const [local, states, records, conflicts, snapshot] = await Promise.all([
            this.baseVfs.listTree(projectId),
            persistence.listFileSyncStates(projectId),
            persistence.listOutboxRecords(projectId),
            persistence.listWorkspaceConflicts(projectId),
            this.getWorkspaceSyncSnapshot(projectId, request.signal),
          ]);
          const manifest = normalizeSharedFileTreeManifest(
            snapshot.fileTree,
            this.options.applicationId,
            this.options.getUserCode?.(),
          );
          const paths = buildSharedFileTreeManifestPathMap(manifest);
          const raw = new Map(snapshot.fileTree.nodes.map((node) => [node.id, node]));
          const remote: FSNodeMetadata[] = manifest.nodes.map(
            (node) => ({ ...node, path: paths.get(node.id)! }) as FSNodeMetadata,
          );
          const localById = new Map(local.map((node) => [node.id, node]));
          const stateById = new Map(states.map((state) => [state.fileId, state]));
          const scopedLocalIds = requestedIds
            ? (() => {
                const ids = new Set<string>();
                for (const fileId of requestedIds) {
                  let node = localById.get(fileId);
                  while (node && !ids.has(node.id)) {
                    ids.add(node.id);
                    node = node.parentId ? localById.get(node.parentId) : undefined;
                  }
                }
                return ids;
              })()
            : undefined;
          const candidates = manifest.nodes.filter(
            (node) =>
              node.type === 'file' &&
              node.docType !== REACT_PAGE_DOC_TYPE &&
              (!scopedLocalIds || scopedLocalIds.has(node.id)) &&
              localById.has(node.id) &&
              (stateById.get(node.id)?.status !== 'clean' ||
                records.some((r) => r.aggregateIds.includes(node.id)) ||
                conflicts.some((c) => c.fileId === node.id) ||
                localById.get(node.id)?.parentId !== node.parentId),
          );
          const equalContents = new Map<string, { local: FileContent; remote: FileContent }>();
          // Bound response sizes; each body is requested at its snapshot revision.
          for (let offset = 0; offset < candidates.length; offset += 20) {
            const batch = candidates
              .slice(offset, offset + 20)
              .filter((node) => node.type === 'file');
            const response = await this.workspaceSyncClient.getContents(
              batch.map((node) => ({
                remoteId: node.remoteId,
                docType: node.docType,
                contentRevision: raw.get(node.id)?.contentRevision,
              })),
              request.signal,
            );
            for (const node of batch) {
              const item = response.items.find(
                (item) => item.remoteId === node.remoteId && item.docType === node.docType,
              );
              if (
                item?.status !== 'ok' ||
                !item.draft ||
                !item.contentRevision ||
                item.contentRevision !== raw.get(node.id)?.contentRevision ||
                (item.nodeId && item.nodeId !== node.id)
              )
                continue;
              const content = await this.readRecoveryLocalContent(projectId, node.id);
              const decoded = this.decodeSharedFileContent(node, item.draft);
              if (content === undefined || !decoded) continue;
              let equal =
                node.docType === 'api'
                  ? equivalentGatewayDocuments(content, decoded.content)
                  : equivalentJson(content, decoded.content);
              if (!equal && node.docType === 'api') {
                // Compare all fields this adapter writes, using the established codec.
                // Keep the original local representation, including editor-only data.
                const operation = await this.buildWorkspaceUpsertOperation(
                  projectId,
                  localById.get(node.id)!,
                  content,
                  {
                    projectId,
                    fileId: node.id,
                    docType: node.docType,
                    remoteId: node.remoteId,
                    remoteExists: true,
                    syncStatus: 'synced',
                    updatedAt: new Date().toISOString(),
                  },
                );
                const audit = new Set([
                  'creator',
                  'createTime',
                  'lastUpdator',
                  'lastUpdateTime',
                  'topUnit',
                ]);
                equal = Object.entries(operation.draft ?? {}).every(
                  ([key, value]) => audit.has(key) || equivalentJson(value, item.draft![key]),
                );
                if (!equal && isGatewayDocument(content)) {
                  // MCP and the visual editor have different wire defaults. Verify against
                  // the actual MCP encoder as well, including its complete stored document.
                  const mcpFields = {
                    optApiId: node.remoteId,
                    optName: getNodeName(localById.get(node.id)!, content),
                    applicationId: this.options.applicationId,
                    ...(content.meta?.moduleId ? { moduleId: content.meta.moduleId } : {}),
                    ...gatewayDocumentToDraftFields(
                      content as unknown as LocodeGatewayDocument,
                      item.draft.dataOptDescJson,
                    ),
                  };
                  equal = Object.entries(mcpFields).every(([key, value]) =>
                    equivalentJson(value, item.draft![key]),
                  );
                }
              }
              if (equal) equalContents.set(node.id, { local: content, remote: decoded.content });
            }
          }
          const protection = await readWorkspaceProtection(this.maintenanceScope(projectId));
          const { eligible, aliases, reasons } = planEquivalentCopies({
            local: scopedLocalIds ? local.filter((node) => scopedLocalIds.has(node.id)) : local,
            remote: scopedLocalIds ? remote.filter((node) => scopedLocalIds.has(node.id)) : remote,
            states: scopedLocalIds
              ? states.filter((state) => scopedLocalIds.has(state.fileId))
              : states,
            records,
            conflicts: scopedLocalIds
              ? conflicts.filter((conflict) => scopedLocalIds.has(conflict.fileId))
              : conflicts,
            equalContents,
            protectedIds: local
              .filter((node) => !scopedLocalIds || scopedLocalIds.has(node.id))
              .filter(
                (node) => protection['*'] || protection[node.id] || protection[node.remoteId ?? ''],
              )
              .map((node) => node.id),
          });
          const confirmation = {
            checkedAt: Date.now(),
            applied: false,
            items: local
              .filter(
                (node) =>
                  (!scopedLocalIds || scopedLocalIds.has(node.id)) &&
                  (node.type === 'directory' || candidates.some((c) => c.id === node.id)),
              )
              .map((node) => ({
                fileId: node.id,
                path: node.path,
                reason:
                  protection['*'] ??
                  (eligible.has(node.id)
                    ? '已匹配，等待确认事务'
                    : (reasons.get(node.id) ?? '无需更新')),
              })),
          };
          const saveConfirmation = () =>
            persistence.putWorkspaceMeta(projectId, {
              key: 'workspace-sync:copy-confirmation',
              value: confirmation,
              updatedAt: Date.now(),
            });
          await saveConfirmation();
          if (!eligible.size) return [];
          const remoteById = new Map(remote.map((node) => [node.id, node]));
          const expectedLocalRevisions: Record<string, number> = {};
          const files: WorkspaceRecoveryTransaction['files'] = [];
          const backup: WorkspaceSyncRecoveryBackup = {
            id: this.createWorkspaceOperationId(),
            createdAt: Date.now(),
            resolution: 'merged',
            reason: 'matching-remote',
            files: [],
            outbox: records.filter((r) => r.aggregateIds.some((id) => eligible.has(id))),
          };
          const acknowledgedBases: Record<string, FileContent> = {};
          for (const id of eligible) {
            const original = localById.get(id)!;
            const targetId = aliases.get(id) ?? id;
            const target = remoteById.get(targetId)!;
            const revision = raw.get(targetId)!;
            expectedLocalRevisions[id] = stateById.get(id)?.localRevision ?? -1;
            const content = equalContents.get(id);
            const base = await persistence.getWorkspaceMeta<FileContent>(
              projectId,
              'workspace-sync:base:' + id,
            );
            backup.files.push({
              fileId: id,
              node: original,
              ...(content ? { local: content.local, remote: content.remote } : {}),
              ...(base !== undefined ? { base } : {}),
            });
            if (targetId !== id) {
              expectedLocalRevisions[targetId] = stateById.get(targetId)?.localRevision ?? -1;
              files.push({ fileId: id, remove: true });
            }
            if (content) acknowledgedBases[targetId] = content.local;
            files.push({
              fileId: targetId,
              node: {
                ...original,
                ...target,
                contentCached: original.contentCached,
                remoteNodeRevision: revision.nodeRevision,
                remoteContentRevision: revision.contentRevision,
              },
              ...(content ? { content: content.local } : {}),
              state: {
                fileId: targetId,
                ...(target.type === 'file'
                  ? { docType: target.docType, remoteId: target.remoteId }
                  : {}),
                status: 'clean',
                localRevision:
                  Math.max(
                    stateById.get(id)?.localRevision ?? 0,
                    stateById.get(targetId)?.localRevision ?? 0,
                  ) + 1,
                remoteNodeRevision: revision.nodeRevision,
                remoteContentRevision: revision.contentRevision,
                ...(content ? { lastSyncedDigest: getDraftDigest(target, content.local) } : {}),
                updatedAt: Date.now(),
              },
            });
          }
          // An existing canonical directory and its historical alias may both be eligible.
          // Write the target only once, with a revision newer than both identities.
          const uniqueFiles = new Map<string, WorkspaceRecoveryTransaction['files'][number]>();
          for (const file of files) {
            const previous = uniqueFiles.get(file.fileId);
            if (file.state && previous?.state)
              file.state.localRevision = Math.max(
                file.state.localRevision,
                previous.state.localRevision,
              );
            uniqueFiles.set(file.fileId, file);
          }
          files.splice(0, files.length, ...uniqueFiles.values());
          // Reject remote changes during the readback, and local/queue changes in the atomic transaction.
          const latest = await this.getWorkspaceSyncSnapshot(projectId, request.signal);
          if (
            files.some(
              (file) =>
                !file.remove &&
                !equivalentJson(
                  raw.get(file.fileId),
                  latest.fileTree.nodes.find((n) => n.id === file.fileId),
                ),
            )
          )
            throw shellError(() =>
              shellText(
                'messages.theRemoteVersionChangedDuringVerificationLocalContentAndTheQueueWere',
              ),
            );
          request.check();
          const applied = await withWorkspaceMaintenance(
            this.maintenanceScope(projectId),
            files.map((file) => file.fileId),
            async () => {
              const protectedFiles = await readWorkspaceProtection(
                this.maintenanceScope(projectId),
              );
              if (
                protectedFiles['*'] ||
                files.some(
                  (file) =>
                    protectedFiles[file.fileId] || protectedFiles[file.node?.remoteId ?? ''],
                )
              )
                return false;
              await persistence.applyWorkspaceRecovery!(projectId, {
                expectedLocalRevisions,
                expectedNodes: local,
                expectedOutbox: backup.outbox!,
                backup,
                files,
                replacementOutbox: [],
                acknowledgedBases,
                removedAtRevision: snapshot.revision,
                beforeApply: request.check,
              });
              return true;
            },
          );
          if (!applied) return [];
          confirmation.applied = true;
          for (const item of confirmation.items)
            if (eligible.has(item.fileId)) item.reason = '已确认一致并保存恢复副本';
          await saveConfirmation();
          for (const file of files) {
            if (file.remove)
              await this.removeDraftLink(projectId, file.fileId).catch(() => undefined);
            else if (file.node?.type === 'file' && isWorkspaceSyncedDocType(file.node.docType))
              await this.saveDraftLink({
                projectId,
                fileId: file.fileId,
                docType: file.node.docType,
                remoteId: file.node.remoteId ?? file.fileId,
                remoteExists: true,
                syncStatus: 'synced',
                visibility: 'workspace',
                lastSyncedDigest: file.state?.lastSyncedDigest,
                updatedAt: new Date().toISOString(),
              });
          }
          const changedFileIds = files.map((file) => file.fileId);
          this.broadcastWorkspaceChange(projectId, 'local', undefined, false, changedFileIds);
          this.notifyWorkspace(projectId, { changedFileIds });
          return changedFileIds;
        } finally {
          request.cleanup();
        }
      },
      { resumeSchedule: false },
    );
  }

  async resolveConflict(
    projectId: string,
    conflictId: string,
    resolution: 'keep-local' | 'accept-remote' | 'merged',
    mergedContent?: FileContent,
  ): Promise<void> {
    const conflict = await readConflictRecord(this.syncPersistence, projectId, conflictId);
    if (!conflict) return;
    if (conflict.id.startsWith('metadata-alias:') && resolution === 'accept-remote') {
      const node = await this.baseVfs.getNode(projectId, conflict.fileId);
      if (node?.contentCached === false) {
        await this.archiveEmptyMetadataAlias(projectId, conflict);
        return;
      }
    }
    await this.resolveFileConflict(
      projectId,
      conflict.fileId,
      resolution,
      mergedContent !== undefined ? { localContent: mergedContent } : {},
    );
  }

  async resolveFileConflict(
    projectId: string,
    fileId: string,
    resolution: 'keep-local' | 'accept-remote' | 'accept-deletion' | 'merged',
    options: WorkspaceSyncRecoveryOptions = {},
  ): Promise<void> {
    const acceptRemote = resolution === 'accept-remote' || resolution === 'accept-deletion';
    if (!this.syncPersistence.applyWorkspaceRecovery)
      throw shellError(() =>
        shellText('messages.theCurrentCacheDoesNotSupportSafeRecoveryUpgradeTheEditor'),
      );
    const initial = await this.inspectSyncRecovery(projectId, fileId, { localOnly: true });
    if (resolution === 'accept-deletion' && initial.unknownOperationIds.length)
      throw shellError(() =>
        shellText(
          'messages.aCommitResultIsUnconfirmedRetrySynchronizationToCheckTheOriginalRequest',
        ),
      );
    const expected = { ...(options.expectedLocalRevisions ?? initial.expectedLocalRevisions) };
    if (options.expectedLocalRevision !== undefined)
      expected[fileId] = options.expectedLocalRevision;
    await this.ensureWorkspaceSyncReady(projectId);
    if (this.workspaceSyncBootstrapErrorByProject.has(projectId))
      throw new Error(this.workspaceSyncBootstrapErrorByProject.get(projectId));
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    let appliedBackupId: string | undefined;
    let appliedFileIds: string[] = [];
    await outbox.recover(
      async () => {
        options.signal?.throwIfAborted();
        if (resolution !== 'accept-deletion') await outbox.settleUncertain(initial.affectedFileIds);
        const preview = await this.inspectSyncRecovery(projectId, fileId, { localOnly: true });
        if (resolution === 'accept-deletion' && preview.unknownOperationIds.length)
          throw shellError(() =>
            shellText(
              'messages.aCommitResultIsUnconfirmedRetrySynchronizationToCheckTheOriginalRequest',
            ),
          );
        if (
          preview.affectedFileIds.some(
            (id) =>
              expected[id] === undefined || preview.expectedLocalRevisions[id] !== expected[id],
          )
        )
          throw Object.assign(
            shellError(() =>
              shellText('messages.theLocalVersionOrAffectedScopeChangedDuringRecoveryCheckItAgain'),
            ),
            {
              code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
            },
          );
        const records = (await this.syncPersistence.listOutboxRecords(projectId)).filter((record) =>
          record.aggregateIds.some((id) => preview.affectedFileIds.includes(id)),
        );
        if (!acceptRemote) {
          const localNode = await this.baseVfs.getNode(projectId, fileId);
          if (
            localNode?.type === 'file' &&
            options.localContent === undefined &&
            options.localContents?.[fileId] === undefined &&
            (await this.readRecoveryLocalContent(projectId, fileId)) === undefined
          )
            throw createLocalContentMissingError(fileId);
        }
        const expectedWorkspaceRevision =
          (await this.syncPersistence.getWorkspaceMeta<string>(
            projectId,
            'workspace-sync:revision',
          )) ?? '0';
        const snapshot = await this.getWorkspaceSyncSnapshot(projectId, options.signal);
        if (resolution === 'accept-deletion') {
          const deletion = await this.inspectRecoveryDeletion(
            projectId,
            preview.affectedFileIds,
            snapshot,
          );
          if (!deletion.allowed)
            throw Object.assign(new Error(deletion.reason), {
              code: 'WORKSPACE_RECOVERY_REMOTE_CHANGED',
            });
        }
        const expectedRemote = options.expectedRemoteRevisions;
        if (
          expectedRemote &&
          Object.entries(expectedRemote).some(([id, version]) => {
            const node = snapshot.fileTree.nodes.find((node) => node.id === id);
            return (
              Boolean(node) !== version.exists ||
              node?.nodeRevision !== version.nodeRevision ||
              node?.contentRevision !== version.contentRevision
            );
          })
        )
          throw Object.assign(
            shellError(() =>
              shellText('messages.theRemoteVersionChangedCompareTheVersionsAgainBeforeChoosing'),
            ),
            {
              code: 'WORKSPACE_RECOVERY_REMOTE_CHANGED',
            },
          );
        const manifest = normalizeSharedFileTreeManifest(
          snapshot.fileTree,
          this.options.applicationId,
          this.options.getUserCode?.(),
        );
        const paths = buildSharedFileTreeManifestPathMap(manifest);
        const remoteNodes = new Map(snapshot.fileTree.nodes.map((node) => [node.id, node]));
        const manifestNodes = new Map(manifest.nodes.map((node) => [node.id, node]));
        const treeNodes = await this.baseVfs.listTree(projectId);
        if (resolution === 'accept-remote') {
          const derivedIds = new Set(
            treeNodes.flatMap((owner) =>
              owner.docType === REACT_PAGE_DOC_TYPE && preview.affectedFileIds.includes(owner.id)
                ? getReactPageRecoveryNodes(treeNodes, owner)
                    .filter((node) => node.id !== owner.id)
                    .map((node) => node.id)
                : [],
            ),
          );
          for (const id of preview.affectedFileIds) {
            if (derivedIds.has(id)) continue;
            const canonicalId =
              preview.conflicts.find((conflict) => conflict.fileId === id && conflict.remoteFileId)
                ?.remoteFileId ?? id;
            if (!manifestNodes.has(canonicalId))
              throw Object.assign(
                shellError(() => shellText('messages.recoveryRemoteAbsent')),
                { code: 'WORKSPACE_RECOVERY_REMOTE_CHANGED' },
              );
          }
        }
        const remoteFileIds = preview.affectedFileIds.filter(
          (id) => manifestNodes.get(id)?.type === 'file',
        );
        const contents = await this.readRecoveryRemoteContents(
          snapshot,
          remoteFileIds,
          options.signal,
        );
        const remoteContent = new Map<string, FileContent>();
        const remoteReactProjects = new Map<string, ReactPageRecoveryProject>();
        for (const id of remoteFileIds) {
          const result = contents.get(id);
          if (result?.content === undefined)
            throw Object.assign(
              new Error(result?.reason ?? shellText('messages.recoveryRemoteUnavailable')),
              { code: 'WORKSPACE_RECOVERY_REMOTE_CHANGED' },
            );
          const remoteNode = manifestNodes.get(id);
          if (
            remoteNode?.type === 'file' &&
            remoteNode.docType === REACT_PAGE_DOC_TYPE &&
            typeof result.content === 'object'
          ) {
            const project = result.content as unknown as ReactPageRecoveryProject;
            remoteReactProjects.set(id, project);
            remoteContent.set(id, project.source);
          } else remoteContent.set(id, result.content);
        }
        const backup: WorkspaceSyncRecoveryBackup = {
          id: this.createWorkspaceOperationId(),
          createdAt: Date.now(),
          resolution,
          files: [],
        };
        const files: WorkspaceRecoveryTransaction['files'] = [];
        const operations: WorkspaceSyncOperation[] = [];
        const localRevisions: Record<string, number> = {};
        const aliases =
          resolution === 'accept-deletion'
            ? []
            : preview.conflicts.filter((conflict) => conflict.id.startsWith('metadata-alias:'));
        if (
          !acceptRemote &&
          new Set(aliases.map((alias) => alias.remoteFileId)).size !== aliases.length
        )
          throw shellError(() =>
            shellText('messages.severalLocalCopiesReferToTheSameServerFileCompareEachAnd'),
          );
        const aliasById = new Map(aliases.map((conflict) => [conflict.fileId, conflict]));
        const contentById = new Map<string, FileContent>();
        const localNodes = new Map<string, FSNodeMetadata>();
        for (const id of preview.affectedFileIds) {
          const node = await this.baseVfs.getNode(projectId, id);
          if (node) localNodes.set(id, node);
          const content =
            options.localContents?.[id] ??
            (id === fileId ? options.localContent : undefined) ??
            (await this.readRecoveryLocalContent(projectId, id));
          if (content !== undefined) contentById.set(id, content);
          const base = await this.syncPersistence.getWorkspaceMeta<FileContent>(
            projectId,
            'workspace-sync:base:' + id,
          );
          const remoteNode = manifestNodes.get(id);
          const backupNode =
            node ??
            (remoteNode ? ({ ...remoteNode, path: paths.get(id)! } as FSNodeMetadata) : undefined);
          backup.files.push({
            fileId: id,
            ...(backupNode ? { node: backupNode } : {}),
            ...(content !== undefined ? { local: content } : {}),
            ...(remoteContent.has(id) ? { remote: remoteContent.get(id)! } : {}),
            ...(base !== undefined ? { base } : {}),
          });
        }
        const reactOwners = [...localNodes.values()].filter(
          (node) => node.type === 'file' && node.docType === REACT_PAGE_DOC_TYPE,
        );
        const localReactProjects = new Map<string, ReactPageRecoveryProject>();
        const reactSidecarIds = new Set<string>();
        for (const owner of reactOwners) {
          const bundle = getReactPageRecoveryNodes(treeNodes, owner);
          for (const node of bundle) if (node.id !== owner.id) reactSidecarIds.add(node.id);
          if (
            bundle
              .filter((node) => node.type === 'file')
              .every((node) => typeof contentById.get(node.id) === 'string')
          ) {
            const project = collectReactPageRecoveryProject({
              nodes: treeNodes,
              owner,
              contents: Object.fromEntries(contentById),
            });
            localReactProjects.set(owner.id, project);
            const entry = backup.files.find((file) => file.fileId === owner.id);
            if (entry) entry.local = project as unknown as FileContent;
          } else if (!acceptRemote) throw createLocalContentMissingError(owner.id);
        }
        for (const [id, project] of remoteReactProjects) {
          const entry = backup.files.find((file) => file.fileId === id);
          if (entry) entry.remote = project as unknown as FileContent;
        }
        const reactBundleMutations: Array<{
          owner: FSNodeMetadata;
          previousOwner?: FSNodeMetadata;
          project: ReactPageRecoveryProject;
        }> = [];
        let renamedConflictPath = false;
        const archiveAliases: WorkspaceArchivedAliasMarker[] = [];
        for (const alias of aliases) {
          const canonical = manifestNodes.get(alias.remoteFileId!);
          const state = await this.syncPersistence.getFileSyncState(projectId, alias.fileId);
          const local = localNodes.get(alias.fileId);
          const link = await this.loadDraftLink(projectId, alias.fileId);
          if (
            canonical?.type !== 'file' ||
            local?.type !== 'file' ||
            canonical.docType !== local.docType ||
            (state?.docType !== undefined && canonical.docType !== state.docType) ||
            (link !== undefined &&
              (canonical.docType !== link.docType || canonical.remoteId !== link.remoteId)) ||
            canonical.remoteId !== state?.remoteId ||
            manifest.nodes.filter(
              (node) =>
                node.type === 'file' &&
                node.docType === canonical.docType &&
                node.remoteId === canonical.remoteId,
            ).length !== 1
          )
            throw shellError(() =>
              shellText('messages.theServerFileIdentityIsAmbiguousOrChangedLocalCopiesWereKept'),
            );
          if (!acceptRemote) {
            const content = contentById.get(alias.fileId);
            if (content === undefined) throw createLocalContentMissingError(alias.fileId);
            contentById.set(canonical.id, content);
            const project = localReactProjects.get(alias.fileId);
            if (project) localReactProjects.set(canonical.id, project);
          }
          archiveAliases.push({
            conflictId: alias.id,
            fileId: alias.fileId,
            remoteFileId: canonical.id,
            remoteId: canonical.remoteId,
            docType: canonical.docType,
            archivedAt: Date.now(),
          });
        }
        for (const id of preview.affectedFileIds) {
          if (reactSidecarIds.has(id)) continue;
          if (aliasById.has(id)) {
            files.push({ fileId: id, remove: true });
            const owner = localNodes.get(id);
            if (owner?.docType === REACT_PAGE_DOC_TYPE)
              for (const nodeId of buildReactPageRecoveryPlan({
                nodes: treeNodes,
                owner,
                project: { source: '', entry: '', modules: {} },
              }).removeFileIds)
                files.push({ fileId: nodeId, remove: true });
            continue;
          }
          let local = localNodes.get(id);
          const remote = manifestNodes.get(id);
          const raw = remoteNodes.get(id);
          const currentState = await this.syncPersistence.getFileSyncState(projectId, id);
          const remoteMetadata = remote
            ? ({
                ...remote,
                path: paths.get(id)!,
                ...(raw?.nodeRevision ? { remoteNodeRevision: raw.nodeRevision } : {}),
                ...(raw?.contentRevision ? { remoteContentRevision: raw.contentRevision } : {}),
              } as FSNodeMetadata)
            : undefined;
          if (
            !local &&
            remoteMetadata &&
            preview.conflicts.some((conflict) => conflict.remoteFileId === id)
          ) {
            local = remoteMetadata;
            if (!contentById.has(id) && remoteContent.has(id))
              contentById.set(id, remoteContent.get(id)!);
          }
          if (acceptRemote) {
            if (!remoteMetadata) {
              files.push({ fileId: id, remove: true });
              if (local?.docType === REACT_PAGE_DOC_TYPE)
                for (const nodeId of buildReactPageRecoveryPlan({
                  nodes: treeNodes,
                  owner: local,
                  project: { source: '', entry: '', modules: {} },
                }).removeFileIds)
                  files.push({ fileId: nodeId, remove: true });
              continue;
            }
            files.push({
              fileId: id,
              node: remoteMetadata,
              ...(remoteContent.has(id) ? { content: remoteContent.get(id)! } : {}),
              state: {
                fileId: id,
                ...(remote?.type === 'file'
                  ? { docType: remote.docType, remoteId: remote.remoteId }
                  : {}),
                status: 'clean',
                localRevision: (currentState?.localRevision ?? 0) + 1,
                ...(raw?.nodeRevision ? { remoteNodeRevision: raw.nodeRevision } : {}),
                ...(raw?.contentRevision ? { remoteContentRevision: raw.contentRevision } : {}),
                updatedAt: Date.now(),
              },
            });
            const remoteProject = remoteReactProjects.get(id);
            if (remoteProject)
              reactBundleMutations.push({
                owner: remoteMetadata,
                ...(local ? { previousOwner: local } : {}),
                project: remoteProject,
              });
            continue;
          }
          const localRevision = (currentState?.localRevision ?? 0) + 1;
          localRevisions[id] = localRevision;
          if (!local) {
            const deletion = records
              .flatMap((record) => (record.payload as WorkspaceSyncCommitCommand).operations)
              .find((operation) => operation.nodeId === id && operation.kind === 'delete');
            if (!deletion)
              throw shellError(
                () =>
                  shellText('messages.theLocalFileDoesNotExistItsLocalVersionCannotBeKept') + id,
              );
            operations.push({
              ...deletion,
              expectedNodeRevision: raw?.nodeRevision,
              expectedContentRevision: raw?.contentRevision,
            });
            files.push({
              fileId: id,
              state: {
                ...currentState,
                fileId: id,
                status: 'pending',
                localRevision,
                updatedAt: Date.now(),
              },
            });
            continue;
          }
          let node = local;
          const knownRemoteDeleted =
            !raw &&
            local.type === 'file' &&
            isWorkspaceSyncedDocType(local.docType) &&
            Boolean(
              currentState?.remoteNodeRevision ||
              currentState?.remoteContentRevision ||
              manifest.tombstones.some((tombstone) => tombstone.id === id),
            );
          let operationFileId = id;
          if (knownRemoteDeleted) {
            operationFileId = createWorkspaceArtifactId();
            const name = local.name + ' (恢复副本-' + operationFileId.slice(0, 8) + ')';
            const parentId =
              local.parentId && manifestNodes.get(local.parentId)?.type === 'directory'
                ? local.parentId
                : null;
            node = {
              ...local,
              id: operationFileId,
              name,
              parentId,
              path:
                (parentId ? (paths.get(parentId) ?? '') : '') +
                '/' +
                name +
                (DOC_TYPE_EXTENSIONS[local.docType!] ?? ''),
              remoteId: undefined,
              remoteNodeRevision: undefined,
              remoteContentRevision: undefined,
            };
            expected[operationFileId] = -1;
            delete localRevisions[id];
            localRevisions[operationFileId] = 1;
            files.push({ fileId: id, remove: true });
          }
          const pathConflict = preview.conflicts.find(
            (conflict) =>
              conflict.fileId === id &&
              conflict.remoteFileId &&
              conflict.remoteFileId !== id &&
              !conflict.id.startsWith('metadata-alias:') &&
              paths.get(conflict.remoteFileId)?.toLocaleLowerCase() ===
                local.path.toLocaleLowerCase(),
          );
          if (pathConflict && !knownRemoteDeleted) {
            renamedConflictPath = true;
            // A historical observation is not a new collision. Only a still-occupied
            // path needs a distinct name; retrying recovery must not grow suffix chains.
            const suffix = local.type === 'file' ? (DOC_TYPE_EXTENSIONS[local.docType!] ?? '') : '';
            const parentPath = local.path.slice(0, local.path.lastIndexOf('/') + 1);
            const occupiedPaths = new Set(
              [
                ...treeNodes.filter((entry) => entry.id !== id).map((entry) => entry.path),
                ...[...paths].filter(([remoteId]) => remoteId !== id).map(([, path]) => path),
                ...files.flatMap((entry) =>
                  entry.node && entry.fileId !== id && !entry.remove ? [entry.node.path] : [],
                ),
              ].map((path) => path.toLocaleLowerCase()),
            );
            const originalName =
              local.name.replace(/(?: \(本地冲突(?:-[\w-]{8})?\)(?: \d+)?)+$/, '') || local.name;
            const baseName = originalName + ' (本地冲突)';
            let name = baseName;
            for (
              let index = 2;
              occupiedPaths.has((parentPath + name + suffix).toLocaleLowerCase());
              index++
            )
              name = baseName + ' ' + index;
            node = {
              ...local,
              name,
              path: parentPath + name + suffix,
            };
          }
          const sourceContent = contentById.get(id);
          const content =
            knownRemoteDeleted && sourceContent !== undefined
              ? normalizeRecoveredFileContent(node, sourceContent)
              : sourceContent;
          const state: WorkspaceFileSyncState = {
            ...currentState,
            fileId: operationFileId,
            status: 'pending',
            localRevision: knownRemoteDeleted ? 1 : localRevision,
            remoteNodeRevision: raw?.nodeRevision,
            remoteContentRevision: raw?.contentRevision,
            updatedAt: Date.now(),
          };
          if (node.type === 'file' && isWorkspaceSyncedDocType(node.docType)) {
            if (content === undefined) throw createLocalContentMissingError(id);
            const link = knownRemoteDeleted ? undefined : await this.loadDraftLink(projectId, id);
            const operation = await this.buildWorkspaceUpsertOperation(
              projectId,
              node,
              content,
              link,
              localReactProjects.get(id),
            );
            operations.push({
              ...operation,
              expectedNodeRevision: raw?.nodeRevision,
              expectedContentRevision: raw?.contentRevision,
            });
            state.docType = node.docType;
            state.remoteId = operation.remoteId;
            const project = localReactProjects.get(id);
            if (project) reactBundleMutations.push({ owner: node, previousOwner: local, project });
          } else if (node.type === 'directory')
            operations.push({
              kind: 'metadata',
              nodeId: id,
              expectedNodeRevision: raw?.nodeRevision,
              node: fsNodeToWorkspaceManifestNode(node),
            });
          files.push({
            fileId: operationFileId,
            node,
            ...(content !== undefined ? { content } : {}),
            state,
          });
        }
        for (const mutation of reactBundleMutations) {
          const plan = buildReactPageRecoveryPlan({ nodes: treeNodes, ...mutation });
          for (const id of plan.affectedFileIds) {
            if (expected[id] === undefined) {
              if (treeNodes.some((node) => node.id === id))
                throw Object.assign(
                  shellError(() => shellText('messages.theReactModuleScopeChangedCompareItAgain')),
                  {
                    code: 'WORKSPACE_RECOVERY_LOCAL_CHANGED',
                  },
                );
              expected[id] = -1;
            }
          }
          for (const id of plan.removeFileIds) files.push({ fileId: id, remove: true });
          for (const entry of plan.upserts) {
            if (entry.node.id === mutation.owner.id) continue;
            const revision = Math.max(0, expected[entry.node.id] ?? -1) + 1;
            files.push({
              fileId: entry.node.id,
              node: entry.node,
              ...(entry.content !== undefined ? { content: entry.content } : {}),
              state: {
                fileId: entry.node.id,
                ...(entry.node.docType ? { docType: entry.node.docType } : {}),
                localRevision: revision,
                status: acceptRemote ? 'clean' : 'pending',
                updatedAt: Date.now(),
              },
            });
            if (!acceptRemote) localRevisions[entry.node.id] = revision;
          }
        }
        const replacementOutbox: WorkspaceOutboxRecord[] = [];
        const adoptRestoredRevision = records.some(
          (record) => record.blockedCode === 'WORKSPACE_REVISION_AHEAD',
        );
        if (operations.length) {
          const operationId = this.createWorkspaceOperationId(),
            transactionId = this.createWorkspaceOperationId();
          const timestamp = records.length
            ? Math.min(...records.map((record) => record.createdAt))
            : this.nextWorkspaceOperationTimestamp();
          replacementOutbox.push({
            id: operationId,
            projectId,
            transactionId,
            aggregateIds: Object.keys(localRevisions),
            state: 'pending',
            expectedGeneration: snapshot.generation,
            payload: {
              operationId,
              transactionId,
              clientId: await this.getWorkspaceSyncClientId(projectId),
              baseRevision: snapshot.revision,
              expectedGeneration: snapshot.generation,
              operations,
            } satisfies WorkspaceSyncCommitCommand,
            localRevisions,
            attempts: 0,
            nextAttemptAt: Date.now(),
            createdAt: timestamp,
            updatedAt: Date.now(),
          });
        }
        let removedAtRevision: string | undefined;
        if (resolution === 'accept-deletion') {
          // A remote restore during comparison/backup must not be treated as the old deletion.
          const latest = await this.getWorkspaceSyncSnapshot(projectId, options.signal);
          const deletion = await this.inspectRecoveryDeletion(
            projectId,
            preview.affectedFileIds,
            latest,
          );
          if (!deletion.allowed)
            throw Object.assign(new Error(deletion.reason), {
              code: 'WORKSPACE_RECOVERY_REMOTE_CHANGED',
            });
          removedAtRevision = latest.revision;
        }
        await this.syncPersistence.applyWorkspaceRecovery!(projectId, {
          expectedLocalRevisions: expected,
          ...(adoptRestoredRevision
            ? { expectedWorkspaceRevision, workspaceRevision: snapshot.revision }
            : {}),
          ...(renamedConflictPath ? { expectedNodes: treeNodes } : {}),
          expectedOutbox: records,
          backup,
          files,
          replacementOutbox,
          archiveAliases,
          ...(removedAtRevision !== undefined ? { removedAtRevision } : {}),
          beforeApply: () => {
            options.signal?.throwIfAborted();
            options.beforeApply?.();
          },
        });
        appliedBackupId = backup.id;
        appliedFileIds = files.map((file) => file.fileId);
        if (adoptRestoredRevision) outbox.adoptRecoveryRevision(snapshot.revision);
        // Draft links are a rebuildable mirror of the committed sync-state transaction.
        for (const file of files) {
          if (file.remove) {
            await this.removeDraftLink(projectId, file.fileId).catch(() => undefined);
            continue;
          }
          if (
            file.node?.type !== 'file' ||
            !isWorkspaceSyncedDocType(file.node.docType) ||
            !file.state
          )
            continue;
          await this.saveDraftLink({
            projectId,
            fileId: file.fileId,
            docType: file.node.docType,
            remoteId: file.state.remoteId ?? file.fileId,
            remoteExists: remoteNodes.has(file.fileId),
            syncStatus: acceptRemote ? 'synced' : 'pending',
            visibility: 'workspace',
            ...(acceptRemote && file.content !== undefined
              ? { lastSyncedDigest: getDraftDigest(file.node, file.content) }
              : {}),
            updatedAt: new Date().toISOString(),
          }).catch(() => undefined);
        }
        outbox.configure(snapshot.revision, Date.now(), true, false);
        this.broadcastWorkspaceChange(projectId, 'local', undefined, false, appliedFileIds);
        this.notifyWorkspace(projectId, { changedFileIds: appliedFileIds });
      },
      { resumeSchedule: resolution !== 'accept-deletion' },
    );
    if (!acceptRemote) {
      let failure: unknown;
      try {
        await outbox.flush();
      } catch (error) {
        failure = error;
      }
      const states = await Promise.all(
        appliedFileIds.map((id) => this.syncPersistence.getFileSyncState(projectId, id)),
      );
      if (
        failure ||
        states.some((state) => state && !['clean', 'metadata-only'].includes(state.status))
      ) {
        const summary = await this.getSyncSummary(projectId);
        throw Object.assign(
          shellError(
            () =>
              summary.blocked?.message ??
              summary.lastError ??
              (failure instanceof Error
                ? failure.message
                : shellText(
                    'messages.localRecoveryAndBothVersionBackupsWereSavedButTheServerDraft',
                  )),
          ),
          {
            code: 'WORKSPACE_RECOVERY_PENDING',
            applied: true,
            backupId: appliedBackupId,
            fileIds: appliedFileIds,
          },
        );
      }
    }
  }
  subscribeWorkspace(
    projectId: string,
    listener: (notification?: WorkspaceChangeNotification) => void,
  ): () => void {
    const listeners =
      this.workspaceListenersByProject.get(projectId) ??
      new Set<(notification?: WorkspaceChangeNotification) => void>();
    listeners.add(listener);
    this.workspaceListenersByProject.set(projectId, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.workspaceListenersByProject.delete(projectId);
    };
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const controller of this.recoveryControllers) controller.abort();
    this.recoveryControllers.clear();
    for (const outbox of this.workspaceSyncOutboxByProject.values()) outbox.dispose();
    for (const controller of this.workspacePullAbortByProject.values()) controller.abort();
    for (const load of this.workspaceContentLoads.values()) load.controller.abort();
    for (const timer of this.workspaceSyncBootstrapRetryTimerByProject.values()) {
      clearTimeout(timer);
    }
    this.workspaceSyncOutboxByProject.clear();
    this.workspacePullAbortByProject.clear();
    this.workspacePullByProject.clear();
    this.workspaceContentLoads.clear();
    this.workspaceSyncBootstrapRetryTimerByProject.clear();
    this.workspaceListenersByProject.clear();
    this.workspaceBroadcastChannel?.close();
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.handleWorkspaceResume);
      window.removeEventListener('online', this.handleWorkspaceResume);
    }
    this.baseVfs.dispose?.();
  }
  private async decorateCachedApiSwaggerNodes(
    nodes: FSNodeMetadata[],
    linkByFileId: ReadonlyMap<string, LocodeDraftLinkMetadata>,
  ): Promise<FSNodeMetadata[]> {
    const apiNodes = nodes.filter((node) => node.type === 'file' && node.docType === 'api');
    if (apiNodes.length === 0) {
      return nodes;
    }
    return nodes.map((node): FSNodeMetadata => {
      if (node.type !== 'file' || node.docType !== 'api') {
        return node;
      }
      const link = linkByFileId.get(node.id);
      const remoteId = link?.remoteId ?? node.id;
      const cached = this.apiSwaggerDocCache.get(remoteId);
      return cached?.hasSwaggerDoc ? { ...node, hasSwaggerDoc: true } : node;
    });
  }
  async refreshRemoteFileTree(projectId: string): Promise<LocodeRemoteFileTreeRefreshResult> {
    if (!this.workspaceSyncInitializedProjects.has(projectId))
      await this.ensureWorkspaceSyncReady(projectId);
    {
      const before = await this.getSnapshot(projectId);
      const summary = await this.requestRemotePull(projectId);
      const after = await this.getSnapshot(projectId);
      const beforeById = new Map(before.nodes.map((node) => [node.id, node]));
      const afterIds = new Set(after.nodes.map((node) => node.id));
      const changedFileIds = after.nodes
        .filter((node) => {
          const previous = beforeById.get(node.id);
          return (
            !previous ||
            previous.updatedAt !== node.updatedAt ||
            previous.path !== node.path ||
            previous.docType !== node.docType ||
            previous.remoteNodeRevision !== node.remoteNodeRevision ||
            previous.remoteContentRevision !== node.remoteContentRevision ||
            previous.contentCached !== node.contentCached
          );
        })
        .map((node) => node.id);
      for (const node of before.nodes) {
        if (!afterIds.has(node.id)) {
          changedFileIds.push(node.id);
        }
      }
      return {
        changed: before.version !== after.version,
        changedFileIds,
        workspaceRevision: summary.revision,
      };
    }
  }
  async syncSharedFileTree(
    projectId: string,
    mode: SharedFileTreeSyncMode,
  ): Promise<SharedFileTreeSyncResult> {
    if (!this.workspaceSyncInitializedProjects.has(projectId))
      await this.ensureWorkspaceSyncReady(projectId);
    {
      const before = await this.getSnapshot(projectId);
      const beforeSummary = await this.getSyncSummary(projectId);
      await this.reconcileRemoteCopies(projectId);
      if (mode === 'pushLocal' || mode === 'merge') {
        await this.flushPendingChanges(projectId);
      }
      if (mode === 'pullManifest' || mode === 'merge') {
        // An explicit directory refresh also repairs local metadata when the remote revision is unchanged.
        await this.requestRemotePull(
          projectId,
          mode === 'pullManifest' ? { fresh: true, fullSnapshot: true } : undefined,
        );
      }
      const after = await this.getSnapshot(projectId);
      const beforeById = new Map(before.nodes.map((node) => [node.id, node]));
      const afterIds = new Set(after.nodes.map((node) => node.id));
      const changedFileIds = after.nodes
        .filter((node) => {
          const previous = beforeById.get(node.id);
          return (
            !previous ||
            previous.updatedAt !== node.updatedAt ||
            previous.path !== node.path ||
            previous.docType !== node.docType ||
            previous.remoteNodeRevision !== node.remoteNodeRevision ||
            previous.remoteContentRevision !== node.remoteContentRevision ||
            previous.contentCached !== node.contentCached
          );
        })
        .map((node) => node.id);
      for (const node of before.nodes) {
        if (!afterIds.has(node.id)) changedFileIds.push(node.id);
      }
      const remaining = await this.getSyncSummary(projectId);
      return {
        localChanged: before.version !== after.version,
        manifestChanged: mode !== 'pullManifest' && beforeSummary.revision !== remaining.revision,
        changedFileIds,
        skippedFileIds: [],
        remaining: {
          ...remaining,
          ...(remaining.blocked?.message || remaining.lastError
            ? { reason: remaining.blocked?.message ?? remaining.lastError }
            : {}),
        },
      };
    }
  }
  async inspectSharedFileTree(projectId: string): Promise<SharedFileTreeInspectionResult> {
    const storageState = await this.readSharedFileTreeManifestStorage(
      projectId,
      'inspectSharedFileTree',
    );
    const manifest = storageState.manifest;
    const manifestNodes = excludeAgentRuntimeManifestNodes(manifest.nodes).filter(
      (node) =>
        !hasSharedTombstone(manifest, {
          id: node.id,
          remoteId: node.type === 'file' ? node.remoteId : undefined,
        }),
    );
    const manifestById = new Map(manifestNodes.map((node) => [node.id, node]));
    const local = await this.collectLocalSharedFileTreeInspectionNodes(projectId);
    const localOnly: SharedFileTreeDiffItem[] = [];
    const manifestOnly: SharedFileTreeDiffItem[] = [];
    const metadataDifferent: SharedFileTreeDiffItem[] = [];
    for (const localNode of local.nodes) {
      const manifestNode = manifestById.get(localNode.id);
      if (!manifestNode) {
        localOnly.push({
          ...localNode,
          source: 'local',
          reason: 'localOnly',
        });
        continue;
      }
      const detail = getSharedFileTreeMetadataDifferenceDetail(localNode, manifestNode);
      if (detail) {
        metadataDifferent.push({
          ...localNode,
          source: 'both',
          reason: 'metadataDifferent',
          detail,
        });
      }
    }
    for (const manifestNode of manifestNodes) {
      if (!local.presentFileIds.has(manifestNode.id)) {
        manifestOnly.push(sharedManifestNodeToDiffItem(manifestNode, 'manifestOnly'));
      }
    }
    return {
      localNodeCount: local.presentFileIds.size,
      manifestNodeCount: manifestNodes.length,
      localOnly,
      manifestOnly,
      metadataDifferent,
      skippedLocal: local.skippedLocal,
      tombstones: manifest.tombstones.map(sharedTombstoneToDiffItem),
      inspectedAt: new Date().toISOString(),
      manifestUpdatedAt: manifest.updatedAt,
    };
  }
  async createFile(
    projectId: string,
    parentId: string | null,
    name: string,
    docType: DocType,
    content: FileContent,
    options?: CreateFileOptions,
  ): Promise<FSNodeMetadata> {
    return this.withPreparedWorkspaceWrite(projectId, () =>
      this.createFileUnlocked(projectId, parentId, name, docType, content, options),
    );
  }
  private async createFileUnlocked(
    projectId: string,
    parentId: string | null,
    name: string,
    docType: DocType,
    content: FileContent,
    options?: CreateFileOptions,
  ): Promise<FSNodeMetadata> {
    if (docType === 'ontology') {
      const model = isRecord(content) ? content : {};
      const scope = isRecord(model.scope) ? model.scope : {};
      let moduleId = scope.moduleId;
      if (!moduleId) {
        moduleId = await this.resolveCommonModuleId();
      }
      content = {
        $schema: 'locode.business-ontology/v1',
        ontologyId: 'model',
        objects: [],
        links: [],
        actions: [],
        groups: [],
        ...model,
        displayName: name,
        version: { number: 1, baseVersion: 0, state: 'draft' },
        scope: {
          topUnit: this.options.getTopUnit?.(),
          applicationId: this.options.applicationId,
          moduleId,
        },
        'x-ontology-group': '',
      };
    }
    if (docType === 'flow') {
      const flow = assertWorkflowFlowSaveIntent(content);
      const attrs = flow.attrs as Record<string, unknown>;
      const id = options?.id ?? (flow.id as string);
      const moduleId =
        typeof attrs.moduleId === 'string' && attrs.moduleId.trim()
          ? attrs.moduleId
          : await this.resolveCommonModuleId();
      content = bindWorkflowFlowSaveIntent(flow, { id, moduleId });
      options = { ...options, id };
    }
    if (docType === 'api' && isGatewayDocument(content)) {
      const id =
        normalizeGatewayApiId(options?.id ?? content.id ?? '') || createWorkspaceArtifactId();
      content = { ...applyGatewayMetaToDocument(content), id };
      options = { ...options, id };
    }
    const node = await this.baseVfs.createFile(projectId, parentId, name, docType, content, {
      ...options,
      ...(isDocumentDocType(docType)
        ? {
            id: options?.id ?? createWorkspaceArtifactId(),
          }
        : {}),
    });
    if (isLocalOnlyNode(node)) {
      return node;
    }
    if (isWorkspaceSyncedDocType(docType)) {
      const lastSyncedDigest = getDraftDigest(node, content);
      const pendingLink: LocodeDraftLink = {
        projectId,
        fileId: node.id,
        docType,
        remoteId: node.id,
        remoteExists: false,
        syncStatus: 'pending',
        lastSyncedDigest,
      };
      await this.saveDraftLink(pendingLink);
      {
        await this.syncPersistence.putFileSyncState(projectId, {
          fileId: node.id,
          docType,
          remoteId: node.id,
          status: 'local-only',
          localRevision: 1,
          updatedAt: Date.now(),
        });
        const operation = await this.buildWorkspaceUpsertOperation(
          projectId,
          node,
          content,
          pendingLink,
        );
        await this.queueWorkspaceOperations(projectId, [operation], { [node.id]: 1 });
        this.notifyWorkspace(projectId);
        return node;
      }
    }
    return node;
  }
  private async resolveCommonModuleId(): Promise<string> {
    const modules = await this.client.request<unknown>(
      `/app/module/list/${encodeURIComponent(this.options.applicationId)}`,
    );
    if (!Array.isArray(modules))
      throw shellError(() => shellText('messages.theApplicationModuleListHasAnInvalidFormat'));
    const common = modules.filter(
      (module): module is Record<string, unknown> & { moduleId: string } =>
        isRecord(module) &&
        module.applicationId === this.options.applicationId &&
        module.moduleType === 'C' &&
        typeof module.moduleId === 'string' &&
        Boolean(module.moduleId.trim()),
    );
    if (common.length !== 1)
      throw shellError(() =>
        shellText('messages.unableToIdentifyAUniqueGeneralModuleInThisApplication'),
      );
    return common[0]!.moduleId;
  }
  private loadRemoteWorkspaceFile(
    projectId: string,
    fileId: string,
    options: {
      force?: boolean;
      localError?: unknown;
    } = {},
  ): Promise<FileContent> {
    const key = `${projectId}:${fileId}:${options.force ? 'force' : 'normal'}`;
    const existing = this.workspaceContentLoads.get(key);
    if (existing) return existing.promise;
    const controller = new AbortController();
    const promise = this.fetchRemoteWorkspaceFile(
      projectId,
      fileId,
      controller.signal,
      options,
    ).finally(() => {
      if (this.workspaceContentLoads.get(key)?.promise === promise) {
        this.workspaceContentLoads.delete(key);
      }
    });
    this.workspaceContentLoads.set(key, { promise, controller });
    return promise;
  }
  private async fetchRemoteWorkspaceFile(
    projectId: string,
    fileId: string,
    signal: AbortSignal,
    options: {
      force?: boolean;
      localError?: unknown;
      versionRetry?: number;
    },
  ): Promise<FileContent> {
    if (this.disposed) throw new DOMException('Workspace adapter disposed', 'AbortError');
    await this.assertMetadataAliasRemoteReadable(projectId, fileId);
    await this.ensureWorkspaceSyncReady(projectId);
    if (this.workspaceSyncInitializedProjects.has(projectId) === false) {
      throw (
        options.localError ??
        shellError(() =>
          shellText('messages.remoteV2ContentLoadingIsNotEnabledParameter', { value1: fileId }),
        )
      );
    }
    const [node, state, link] = await Promise.all([
      this.baseVfs.getNode(projectId, fileId),
      this.syncPersistence!.getFileSyncState(projectId, fileId),
      this.loadDraftLink(projectId, fileId).catch(() => undefined),
    ]);
    // Freeze the durable epoch before issuing HTTP. A later recovery must reject this response.
    const expectedGeneration = await this.readDurableProjectGeneration(projectId);
    const pendingMetadata =
      state?.pendingChange === 'metadata' && ['pending', 'syncing', 'error'].includes(state.status);
    const canReadRemote =
      state?.status === 'metadata-only' ||
      state?.status === 'clean' ||
      pendingMetadata ||
      options.force === true;
    if (
      !node ||
      node.type !== 'file' ||
      isLocalOnlyNode(node) ||
      !isWorkspaceSyncedDocType(node.docType) ||
      !state?.remoteId ||
      !canReadRemote
    ) {
      throw (
        options.localError ??
        shellError(() =>
          shellText('messages.theFileCannotBeSafelyLoadedFromTheServerParameter', {
            value1: fileId,
          }),
        )
      );
    }
    const response = await this.workspaceSyncClient.getContents(
      [
        {
          remoteId: state.remoteId,
          docType: node.docType,
          ...(state.remoteContentRevision ? { contentRevision: state.remoteContentRevision } : {}),
        },
      ],
      signal,
    );
    const item = response.items[0];
    if (
      item?.status === 'version_changed' ||
      (item?.status === 'ok' &&
        ((item.contentRevision && item.contentRevision !== state.remoteContentRevision) ||
          (!pendingMetadata &&
            item.nodeRevision &&
            item.nodeRevision !== state.remoteNodeRevision)))
    ) {
      if ((options.versionRetry ?? 0) >= 2)
        throw shellError(() =>
          shellText('messages.theRemoteFileKeepsChangingRefreshAndRetryLocalChangesWereKept'),
        );
      await this.requestRemotePull(projectId, { fresh: true });
      return await this.fetchRemoteWorkspaceFile(projectId, fileId, signal, {
        ...options,
        versionRetry: (options.versionRetry ?? 0) + 1,
      });
    }
    if (item?.status !== 'ok' || !item.draft) {
      throw shellError(() =>
        shellText('messages.theRemoteFileHasNoContentParameter', { value1: node.path }),
      );
    }
    const sharedNode: SharedFileTreeFileNode = {
      id: node.id,
      type: 'file',
      docType: node.docType,
      ...(node.docType ? { docType: node.docType } : {}),
      name: node.name,
      parentId: node.parentId,
      ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
      remoteId: state.remoteId,
      createdAt: node.createdAt,
      updatedAt: node.updatedAt,
    };
    const loaded = this.decodeSharedFileContent(sharedNode, item.draft);
    if (!loaded)
      throw shellError(() =>
        shellText('messages.unsupportedRemoteFileTypeParameter', { value1: node.docType }),
      );
    if (signal.aborted || this.disposed) {
      throw signal.reason ?? new DOMException('Workspace adapter disposed', 'AbortError');
    }
    try {
      await this.syncPersistence!.writeRemoteFileAtomic(
        projectId,
        fileId,
        loaded.content,
        {
          ...state,
          status: pendingMetadata ? state.status : 'clean',
          updatedAt: Date.now(),
        },
        expectedGeneration,
        (loaded.reactPageProject ?? loaded.content) as FileContent,
      );
    } catch (error) {
      if (options.force) throw error;
      const currentLocal = await this.baseVfs.readFile(projectId, fileId).catch(() => undefined);
      if (currentLocal !== undefined) return currentLocal;
      throw error;
    }
    await this.saveDraftLink({
      projectId,
      fileId,
      docType: loaded.docType,
      remoteId: state.remoteId,
      syncStatus: 'synced',
      visibility: 'workspace',
      lastSyncedDigest: getDraftDigest(
        node,
        loaded.reactPageProject
          ? ({
              source: loaded.reactPageProject.source,
              entry: loaded.reactPageProject.entry,
              modules: loaded.reactPageProject.modules,
            } as unknown as FileContent)
          : loaded.content,
      ),
      ...(link?.lastPublishedDigest ? { lastPublishedDigest: link.lastPublishedDigest } : {}),
      ...(loaded.lastUpdateTime ? { lastRemoteUpdateTime: loaded.lastUpdateTime } : {}),
      ...(loaded.remoteUpdatedAt !== undefined
        ? { lastRemoteUpdatedAt: loaded.remoteUpdatedAt }
        : {}),
      ...(link?.createdAt ? { createdAt: link.createdAt } : {}),
      updatedAt: new Date().toISOString(),
    });
    if (loaded.reactPageProject) {
      await this.ensureReactPageProjectModules(
        projectId,
        node,
        loaded.reactPageProject,
        expectedGeneration,
        state,
      );
    }
    this.notifyWorkspace(projectId);
    return loaded.content;
  }
  async readFile(projectId: string, fileId: string): Promise<FileContent> {
    try {
      const content = await this.baseVfs.readFile(projectId, fileId);
      await this.repairCachedReactPageModules(projectId, fileId).catch(() => undefined);
      return content;
    } catch (localError) {
      const node = await this.baseVfs.getNode(projectId, fileId);
      if (node?.docType === 'react-page-module') {
        await this.repairCachedReactPageModules(projectId, fileId);
        return this.baseVfs.readFile(projectId, fileId);
      }
      await this.assertMetadataAliasRemoteReadable(projectId, fileId);
      return await this.loadRemoteWorkspaceFile(projectId, fileId, { localError });
    }
  }
  async reloadRemoteFile(
    projectId: string,
    fileId: string,
    options?: { beforeApply?: () => void },
  ): Promise<FileContent> {
    if (
      this.disposed ||
      !this.workspaceSyncReadyProjects.has(projectId) ||
      !this.workspaceSyncInitializedProjects.has(projectId) ||
      !this.syncPersistence.replaceCleanRemoteFileAtomic
    )
      throw shellError(() => shellText('messages.nativeReloadUnavailable'));
    await this.assertMetadataAliasRemoteReadable(projectId, fileId);
    const initial = await this.syncPersistence.getFileSyncState(projectId, fileId);
    if (!initial?.remoteId) throw shellError(() => shellText('messages.nativeReloadUnavailable'));
    return withWorkspaceMaintenance(
      this.maintenanceScope(projectId),
      [fileId, initial.remoteId],
      async () => {
        const protection = await this.reconciliationProtection(projectId);
        const reason = protection['*'] ?? protection[fileId] ?? protection[initial.remoteId!];
        if (reason) throw shellError(() => shellText('messages.nativeReloadProtected', { reason }));
        options?.beforeApply?.();
        const [node, state, link] = await Promise.all([
          this.baseVfs.getNode(projectId, fileId),
          this.syncPersistence.getFileSyncState(projectId, fileId),
          this.loadDraftLink(projectId, fileId),
        ]);
        if (
          !node ||
          node.type !== 'file' ||
          !['api', 'page', 'mobile'].includes(node.docType ?? '') ||
          !state?.remoteId ||
          !['clean', 'metadata-only'].includes(state.status) ||
          state.pendingChange ||
          state.remoteId !== initial.remoteId
        )
          throw shellError(() => shellText('messages.nativeReloadProtected', { reason: fileId }));
        const docType = node.docType as 'api' | 'page' | 'mobile';
        const generation = (
          await this.ensureWorkspaceSyncOutbox(projectId)
        ).getEstablishedGeneration();
        if (!generation) throw shellError(() => shellText('messages.nativeReloadUnavailable'));
        const snapshot = await this.workspaceSyncClient.getSnapshot();
        const remote = snapshot.fileTree.nodes.find((entry) => entry.id === fileId);
        const assertSnapshot = (value: WorkspaceSyncSnapshotResponse) => {
          requireProjectVersion(value);
          const current = value.fileTree.nodes.find((entry) => entry.id === fileId);
          if (
            value.applicationId !== this.options.applicationId ||
            value.fileTree.applicationId !== this.options.applicationId ||
            value.generation !== generation ||
            !remote ||
            !current ||
            current.type !== 'file' ||
            current.remoteId !== state.remoteId ||
            current.docType !== node.docType ||
            current.name !== node.name ||
            current.parentId !== node.parentId ||
            current.sortOrder !== node.sortOrder ||
            current.docType !== node.docType ||
            !current.nodeRevision ||
            !current.contentRevision ||
            current.nodeRevision !== remote.nodeRevision ||
            current.contentRevision !== remote.contentRevision
          )
            throw shellError(() => shellText('messages.nativeReloadChanged'));
        };
        assertSnapshot(snapshot);
        const response = await this.workspaceSyncClient.getContents([
          {
            remoteId: state.remoteId,
            docType,
            contentRevision: remote!.contentRevision,
          },
        ]);
        const item = response.items[0];
        const nativeIdField = node.docType === 'api' ? 'optApiId' : 'pageId';
        if (
          response.applicationId !== this.options.applicationId ||
          response.items.length !== 1 ||
          item?.status !== 'ok' ||
          item.remoteId !== state.remoteId ||
          item.docType !== node.docType ||
          item.nodeId !== fileId ||
          item.nodeRevision !== remote!.nodeRevision ||
          item.contentRevision !== remote!.contentRevision ||
          !isRecord(item.draft) ||
          item.draft[nativeIdField] !== state.remoteId ||
          item.draft.applicationId !== this.options.applicationId
        )
          throw shellError(() => shellText('messages.nativeReloadIdentity'));
        const loaded = this.decodeSharedFileContent(
          {
            id: fileId,
            type: 'file',
            docType,
            name: node.name,
            parentId: node.parentId,
            remoteId: state.remoteId,
            createdAt: node.createdAt,
            updatedAt: node.updatedAt,
          },
          item.draft,
        );
        if (!loaded) throw shellError(() => shellText('messages.nativeReloadIdentity'));
        assertSnapshot(await this.workspaceSyncClient.getSnapshot());
        const lastSyncedDigest = getDraftDigest(node, loaded.content);
        const repairKey = `workspace-sync:reload-link:${fileId}`;
        const nextLink: LocodeDraftLink = {
          ...(link ?? {}),
          projectId,
          fileId,
          docType: loaded.docType,
          remoteId: state.remoteId,
          syncStatus: 'synced',
          visibility: 'workspace',
          lastSyncedDigest,
          ...(loaded.lastUpdateTime ? { lastRemoteUpdateTime: loaded.lastUpdateTime } : {}),
          ...(loaded.remoteUpdatedAt !== undefined
            ? { lastRemoteUpdatedAt: loaded.remoteUpdatedAt }
            : {}),
          createdAt: link?.createdAt ?? new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        await this.syncPersistence.replaceCleanRemoteFileAtomic!(
          projectId,
          fileId,
          loaded.content,
          {
            expectedState: state,
            expectedGeneration: generation,
            remoteNodeRevision: item.nodeRevision!,
            remoteContentRevision: item.contentRevision!,
            lastSyncedDigest,
            ...(options?.beforeApply ? { beforeApply: options.beforeApply } : {}),
            repairMarker: {
              key: repairKey,
              value: { status: 'pending', link: nextLink },
              updatedAt: Date.now(),
            },
          },
        );
        try {
          await this.saveDraftLink(nextLink);
          await this.syncPersistence.putWorkspaceMeta(projectId, {
            key: repairKey,
            value: null,
            updatedAt: Date.now(),
          });
        } catch (cause) {
          throw Object.assign(
            shellError(() => shellText('messages.nativeReloadLinkIncomplete')),
            { code: 'WORKSPACE_RELOAD_LINK_UPDATE_FAILED', bodyReloaded: true, fileId, cause },
          );
        }
        this.notifyWorkspace(projectId, { changedFileIds: [fileId] });
        return loaded.content;
      },
    );
  }
  async readRemoteFile(
    projectId: string,
    fileId: string,
    options?: {
      expectedNodeRevision?: string;
      expectedContentRevision?: string;
      includeProject?: boolean;
    },
  ): Promise<FileContent> {
    await this.assertMetadataAliasRemoteReadable(projectId, fileId);
    const snapshot = await this.readWorkspaceSyncSnapshotForInspection();
    const node = snapshot.fileTree.nodes.find((entry) => entry.id === fileId);
    if (
      (options?.expectedNodeRevision && node?.nodeRevision !== options.expectedNodeRevision) ||
      (options?.expectedContentRevision &&
        node?.contentRevision !== options.expectedContentRevision)
    )
      throw Object.assign(
        shellError(() =>
          shellText('messages.theRemoteVersionChangedRefreshAndCompareBeforeChoosing'),
        ),
        { code: 'WORKSPACE_RECOVERY_REMOTE_CHANGED' },
      );
    const result = (await this.readRecoveryRemoteContents(snapshot, [fileId])).get(fileId);
    if (result?.content === undefined)
      throw Object.assign(
        new Error(result?.reason ?? shellText('messages.recoveryRemoteUnavailable')),
        { code: 'WORKSPACE_RECOVERY_REMOTE_CHANGED' },
      );
    if (node?.docType === REACT_PAGE_DOC_TYPE && !options?.includeProject)
      return (result.content as unknown as ReactPageRecoveryProject).source;
    return result.content;
  }
  async acceptRemoteFile(projectId: string, fileId: string): Promise<FileContent> {
    await this.assertMetadataAliasRemoteReadable(projectId, fileId);
    await this.resolveFileConflict(projectId, fileId, 'accept-remote');
    return await this.baseVfs.readFile(projectId, fileId);
  }
  async readFileVersioned(projectId: string, fileId: string): Promise<VersionedFileContent> {
    if (this.baseVfs.readFileVersioned) {
      try {
        const versioned = await this.baseVfs.readFileVersioned(projectId, fileId);
        await this.repairCachedReactPageModules(projectId, fileId).catch(() => undefined);
        return versioned;
      } catch (localError) {
        const node = await this.baseVfs.getNode(projectId, fileId);
        if (node?.docType === 'react-page-module') {
          await this.repairCachedReactPageModules(projectId, fileId);
          return this.baseVfs.readFileVersioned(projectId, fileId);
        }
        await this.assertMetadataAliasRemoteReadable(projectId, fileId);
        await this.loadRemoteWorkspaceFile(projectId, fileId, { localError });
        return await this.baseVfs.readFileVersioned(projectId, fileId);
      }
    }
    const [node, content] = await Promise.all([
      this.baseVfs.getNode(projectId, fileId),
      this.readFile(projectId, fileId),
    ]);
    if (!node || node.type !== 'file')
      throw shellError(() => shellText('messages.fileNotFoundParameter', { value1: fileId }));
    return { node, content, localRevision: node.updatedAt };
  }
  async writeFileAtomic(
    projectId: string,
    fileId: string,
    content: FileContent,
    options?: WorkspaceAtomicWriteOptions,
  ): Promise<VersionedFileContent> {
    return await this.withPreparedWorkspaceWrite(projectId, () =>
      this.withFileWriteLock(projectId, fileId, async () => {
        await this.writeFileUnlocked(projectId, fileId, content, options);
        return await this.syncPersistence.readFileVersioned(projectId, fileId);
      }),
    );
  }
  async writeFile(projectId: string, fileId: string, content: FileContent): Promise<void> {
    await this.withPreparedWorkspaceWrite(projectId, () =>
      this.withFileWriteLock(projectId, fileId, async () => {
        await this.writeFileUnlocked(projectId, fileId, content);
      }),
    );
  }
  private async writeFileUnlocked(
    projectId: string,
    fileId: string,
    content: FileContent,
    atomicOptions?: WorkspaceAtomicWriteOptions,
  ): Promise<void> {
    assertWorkspaceWritable(this.maintenanceScope(projectId), fileId);
    const reloadRepair = await this.syncPersistence.getWorkspaceMeta<{ status: string }>(
      projectId,
      `workspace-sync:reload-link:${fileId}`,
    );
    if (reloadRepair?.status === 'pending')
      throw Object.assign(
        shellError(() => shellText('messages.nativeReloadLinkIncomplete')),
        {
          code: 'WORKSPACE_RELOAD_LINK_UPDATE_FAILED',
          bodyReloaded: true,
          fileId,
        },
      );
    const unavailable = await this.syncPersistence.getWorkspaceMeta<Record<string, string>>(
      projectId,
      'workspace-reconciliation:unavailable',
    );
    if (unavailable?.[fileId] !== undefined)
      throw shellError(() =>
        shellText('messages.theResourceIsMissingOrRecycledAndCannotBeSavedLocalContent'),
      );
    const node = await this.baseVfs.getNode(projectId, fileId);
    if (node?.type === 'file' && node.docType === 'api' && isGatewayDocument(content)) {
      content = { ...applyGatewayMetaToDocument(content), id: node.remoteId ?? node.id };
    }
    await this.assertMetadataAliasWritable(projectId, fileId);
    const shouldTrackLocalRevision =
      node?.type === 'file' &&
      !isLocalOnlyNode(node) &&
      (isWorkspaceSyncedDocType(node.docType) || node.docType === REACT_PAGE_MODULE_DOC_TYPE);
    const beforeWriteState = shouldTrackLocalRevision
      ? await this.syncPersistence.getFileSyncState(projectId, fileId)
      : undefined;
    const versionedWrite = shouldTrackLocalRevision
      ? await this.syncPersistence!.writeFileAtomic(projectId, fileId, content, atomicOptions)
      : undefined;
    if (!versionedWrite && atomicOptions && this.baseVfs.writeFileAtomic) {
      await this.baseVfs.writeFileAtomic(projectId, fileId, content, {
        ...atomicOptions,
        trackSync: false,
      });
    } else if (!versionedWrite) {
      await this.baseVfs.writeFile(projectId, fileId, content);
    }
    const persistedNode = versionedWrite?.node ?? node;
    if (isLocalOnlyNode(persistedNode)) {
      return;
    }
    if (!versionedWrite) return;
    if (persistedNode?.type === 'file' && persistedNode.docType === REACT_PAGE_MODULE_DOC_TYPE) {
      const owner = await this.findReactPageOwnerForModule(projectId, persistedNode);
      if (!owner) {
        return;
      }
      return this.withFileWriteLock(projectId, owner.id, async () => {
        const ownerVersion = await this.syncPersistence.readFileVersioned(projectId, owner.id);
        const ownerContent = ownerVersion.content;
        const ownerLink = await this.loadDraftLink(projectId, owner.id);
        const projectFiles = await this.collectReactPageProjectFiles(
          projectId,
          owner,
          ownerContent,
        );
        const nextDigest = getDraftDigest(owner, projectFiles as unknown as FileContent);
        if (
          ownerLink?.syncStatus === 'synced' &&
          this.syncPersistence.setFileSyncStatusIfRevision &&
          beforeWriteState &&
          ['clean', 'metadata-only'].includes(beforeWriteState.status) &&
          versionedWrite.localRevision === beforeWriteState.localRevision + 1 &&
          ['clean', 'metadata-only'].includes(
            (await this.syncPersistence.getFileSyncState(projectId, owner.id))?.status ?? '',
          ) &&
          normalizeDraftDigest(ownerLink.lastSyncedDigest) === nextDigest
        ) {
          await this.syncPersistence.setFileSyncStatusIfRevision?.(
            projectId,
            persistedNode.id,
            versionedWrite.localRevision,
            'clean',
          );
          return;
        }
        {
          const ownerWrite = await this.syncPersistence.writeFileAtomic(
            projectId,
            owner.id,
            ownerContent,
            {
              expectedLocalRevision: ownerVersion.localRevision,
            },
          );
          const operation = await this.buildWorkspaceUpsertOperation(
            projectId,
            ownerWrite.node,
            ownerContent,
            ownerLink,
          );
          await this.queueWorkspaceOperations(projectId, [operation], {
            [owner.id]: ownerWrite.localRevision,
            [persistedNode.id]: versionedWrite.localRevision,
          });
          this.notifyWorkspace(projectId);
          return;
        }
      });
    }
    if (
      !persistedNode ||
      persistedNode.type !== 'file' ||
      !isWorkspaceSyncedDocType(persistedNode.docType)
    ) {
      return;
    }
    const existingLink = await this.loadDraftLink(projectId, fileId);
    const reactPageProject =
      persistedNode.docType === REACT_PAGE_DOC_TYPE
        ? await this.collectReactPageProjectFiles(projectId, persistedNode, content)
        : undefined;
    const nextDigest =
      reactPageProject !== undefined
        ? getDraftDigest(persistedNode, reactPageProject as unknown as FileContent)
        : getDraftDigest(persistedNode, content);
    if (
      existingLink?.syncStatus === 'synced' &&
      this.syncPersistence.setFileSyncStatusIfRevision &&
      beforeWriteState &&
      ['clean', 'metadata-only'].includes(beforeWriteState.status) &&
      versionedWrite.localRevision === beforeWriteState.localRevision + 1 &&
      normalizeDraftDigest(existingLink.lastSyncedDigest) === nextDigest
    ) {
      await this.syncPersistence.setFileSyncStatusIfRevision?.(
        projectId,
        fileId,
        versionedWrite.localRevision,
        'clean',
      );
      return;
    }
    {
      await this.saveDraftLink({
        ...(existingLink ?? {
          projectId,
          fileId,
          docType: persistedNode.docType,
          remoteId: persistedNode.id,
        }),
        projectId,
        fileId,
        docType: persistedNode.docType,
        remoteId:
          persistedNode.remoteId ??
          beforeWriteState?.remoteId ??
          existingLink?.remoteId ??
          persistedNode.id,
        syncStatus: 'pending',
        lastSyncedDigest: nextDigest,
        updatedAt: new Date().toISOString(),
      });
      const operation = await this.buildWorkspaceUpsertOperation(
        projectId,
        persistedNode,
        content,
        existingLink,
      );
      await this.queueWorkspaceOperations(projectId, [operation], {
        [persistedNode.id]: versionedWrite.localRevision,
      });
      this.notifyWorkspace(projectId);
      return;
    }
  }
  /** Bootstrap and hydration may need exclusive maintenance; never wait for them under a write lock. */
  private async withPreparedWorkspaceWrite<T>(
    projectId: string,
    operation: () => Promise<T>,
    options: {
      prepare?: () => Promise<void>;
      requiresSync?: () => Promise<boolean>;
    } = {},
  ): Promise<T> {
    const scope = this.maintenanceScope(projectId);
    assertWorkspaceWritable(scope, '*');
    let generation = this.workspaceSyncOutboxByProject.get(projectId)?.getEstablishedGeneration();
    const assertGeneration = () => {
      if (
        generation !== undefined &&
        this.workspaceSyncOutboxByProject.get(projectId)?.getEstablishedGeneration() !== generation
      )
        throw Object.assign(
          shellError(() =>
            shellText('messages.theProjectChangedAgainAfterTheOperationReloadTheWorkspace'),
          ),
          { code: 'PROJECT_GENERATION_CHANGED' },
        );
    };
    if (
      !this.workspaceSyncInitializedProjects.has(projectId) &&
      (options.requiresSync ? await options.requiresSync() : true)
    )
      await this.ensureWorkspaceSyncReady(projectId);
    assertGeneration();
    generation ??= this.workspaceSyncOutboxByProject.get(projectId)?.getEstablishedGeneration();
    this.assertWorkspaceSnapshotReady(projectId);
    await options.prepare?.();
    return withWorkspaceWrite(scope, () => {
      assertGeneration();
      this.assertWorkspaceSnapshotReady(projectId);
      return operation();
    });
  }

  private async withFileWriteLock<T>(
    projectId: string,
    fileId: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const key = `${this.options.applicationId}\u0000${this.options.scopeKey ?? ''}\u0000${projectId}\u0000${fileId}`;
    const previous = sharedFileWriteTails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.catch(() => undefined).then(() => gate);
    sharedFileWriteTails.set(key, tail);
    await previous.catch(() => undefined);
    try {
      const locks =
        typeof navigator === 'undefined' ? undefined : (navigator as NavigatorWithLocks).locks;
      return locks ? await locks.request(`locode:file-write:${key}`, operation) : await operation();
    } finally {
      release();
      if (sharedFileWriteTails.get(key) === tail) sharedFileWriteTails.delete(key);
    }
  }
  async deleteNodes(projectId: string, nodeIds: string[]): Promise<DeleteNodesResult> {
    return this.withPreparedWorkspaceWrite(
      projectId,
      () => this.deleteNodesUnlocked(projectId, nodeIds),
      {
        requiresSync: async () => {
          const nodes = await Promise.all(
            [...new Set(nodeIds.map((id) => id.trim()).filter(Boolean))].map((id) =>
              this.baseVfs.getNode(projectId, id),
            ),
          );
          return nodes.some(
            (node) =>
              node &&
              !isLocalOnlyNode(node) &&
              (node.type === 'directory' || isWorkspaceSyncedDocType(node.docType)),
          );
        },
      },
    );
  }
  private async deleteNodesUnlocked(
    projectId: string,
    nodeIds: string[],
  ): Promise<DeleteNodesResult> {
    const batchId = `${this.debugId}-${++syncedVfsDeleteBatchSeq}`;
    const requestedNodeIds = [...new Set(nodeIds.map((nodeId) => nodeId.trim()).filter(Boolean))];
    if (requestedNodeIds.length === 0) {
      return { deletedNodeIds: [], failures: [] };
    }
    const allNodes = await this.baseVfs.listTree(projectId);
    for (const requestedNodeId of requestedNodeIds) {
      if (allNodes.some((node) => node.id === requestedNodeId)) {
        continue;
      }
      const requestedNode = await this.baseVfs.getNode(projectId, requestedNodeId);
      if (requestedNode) {
        allNodes.push(requestedNode);
      }
    }
    const nodeById = new Map(allNodes.map((node) => [node.id, node]));
    const requestedSet = new Set(requestedNodeIds);
    const failures: DeleteNodesResult['failures'] = requestedNodeIds
      .filter((nodeId) => !nodeById.has(nodeId))
      .map((nodeId) => ({ nodeId, message: `Node not found: ${nodeId}` }));
    const rootNodeIds = requestedNodeIds.filter((nodeId) => {
      const node = nodeById.get(nodeId);
      if (!node) {
        return false;
      }
      let parentId = node.parentId;
      const visited = new Set<string>();
      while (parentId && !visited.has(parentId)) {
        if (requestedSet.has(parentId)) {
          return false;
        }
        visited.add(parentId);
        parentId = nodeById.get(parentId)?.parentId ?? null;
      }
      return true;
    });
    const affectedNodeById = new Map<string, FSNodeMetadata>();
    for (const rootNodeId of rootNodeIds) {
      for (const node of collectDescendantNodes(allNodes, rootNodeId)) {
        affectedNodeById.set(node.id, node);
      }
    }
    const affectedNodes = Array.from(affectedNodeById.values());
    if (affectedNodes.length === 0) {
      return { deletedNodeIds: [], failures };
    }
    const linkByFileId = new Map<string, LocodeDraftLink>();
    const affectedNodeIds = new Set(affectedNodes.map((node) => node.id));
    for (const link of await this.listDraftLinks(projectId).catch(() => [])) {
      if (affectedNodeIds.has(link.fileId)) linkByFileId.set(link.fileId, link);
    }
    const requiresSharedManifest = affectedNodes.some(
      (node) =>
        !isLocalOnlyNode(node) &&
        (node.type === 'directory' || isWorkspaceSyncedDocType(node.docType)),
    );
    this.debug('delete-batch:start', {
      batchId,
      projectId,
      requestedNodes: requestedNodeIds.length,
      affectedNodes: affectedNodes.length,
    });
    if (!requiresSharedManifest) {
      const deletedNodeIds = await this.deleteLocalBatchNodes(projectId, affectedNodes, failures);
      this.debug('delete-batch:done', {
        batchId,
        projectId,
        deletedNodes: deletedNodeIds.length,
        failures: failures.length,
        tombstones: 0,
      });
      return { deletedNodeIds, failures };
    }
    {
      const now = new Date().toISOString();
      const operations: WorkspaceSyncOperation[] = [];
      const stateById = new Map(
        (await this.syncPersistence!.listFileSyncStates(projectId)).map((state) => [
          state.fileId,
          state,
        ]),
      );
      const depthById = new Map<string, number>();
      const depthOf = (node: FSNodeMetadata): number => {
        const cached = depthById.get(node.id);
        if (cached !== undefined) return cached;
        let depth = 0;
        let parentId = node.parentId;
        const visited = new Set<string>();
        while (parentId && !visited.has(parentId)) {
          visited.add(parentId);
          depth += 1;
          parentId = nodeById.get(parentId)?.parentId ?? null;
        }
        depthById.set(node.id, depth);
        return depth;
      };
      const orderedFiles = affectedNodes
        .filter(
          (
            node,
          ): node is FSNodeMetadata & {
            type: 'file';
            docType: WorkspaceSyncedDocType;
          } => node.type === 'file' && isWorkspaceSyncedDocType(node.docType),
        )
        .sort((left, right) => depthOf(right) - depthOf(left));
      for (const node of orderedFiles) {
        const link = linkByFileId.get(node.id);
        const state = stateById.get(node.id);
        operations.push({
          kind: 'delete',
          nodeId: node.id,
          remoteId: link?.remoteId ?? node.id,
          docType: node.docType,
          ...(state?.remoteNodeRevision ? { expectedNodeRevision: state.remoteNodeRevision } : {}),
          ...(state?.remoteContentRevision
            ? { expectedContentRevision: state.remoteContentRevision }
            : {}),
          tombstone: {
            id: node.id,
            remoteId: link?.remoteId ?? node.id,
            docType: node.docType,
            deletedAt: now,
            ...(this.options.getUserCode?.() ? { deletedBy: this.options.getUserCode?.() } : {}),
          },
        });
      }
      for (const rootId of rootNodeIds) {
        const root = nodeById.get(rootId);
        if (root?.type !== 'directory') continue;
        const state = stateById.get(root.id);
        operations.push({
          kind: 'delete',
          nodeId: root.id,
          ...(state?.remoteNodeRevision ? { expectedNodeRevision: state.remoteNodeRevision } : {}),
          tombstone: {
            id: root.id,
            deletedAt: now,
            ...(this.options.getUserCode?.() ? { deletedBy: this.options.getUserCode?.() } : {}),
          },
        });
      }
      const localRevisions: Record<string, number> = {};
      for (const node of affectedNodes) {
        const state = stateById.get(node.id);
        localRevisions[node.id] = state?.localRevision ?? 0;
      }
      const operationNodeIds = new Set(operations.map((operation) => operation.nodeId));
      const unownedRevisionEntries = Object.entries(localRevisions).filter(
        ([fileId]) => !operationNodeIds.has(fileId),
      );
      const preparedBatches: WorkspaceOutboxRecord[] = [];
      try {
        for (
          let index = 0;
          index < operations.length;
          index += WORKSPACE_COMMIT_OPERATION_BATCH_SIZE
        ) {
          const batch = operations.slice(index, index + WORKSPACE_COMMIT_OPERATION_BATCH_SIZE);
          const batchRevisions = Object.fromEntries(
            batch.map((operation) => [operation.nodeId, localRevisions[operation.nodeId] ?? 0]),
          );
          if (index === 0) {
            for (const [fileId, revision] of unownedRevisionEntries) {
              batchRevisions[fileId] = revision;
            }
          }
          preparedBatches.push(
            await this.prepareWorkspaceOperations(projectId, batch, batchRevisions),
          );
        }
      } catch (error) {
        await Promise.all(
          preparedBatches.map((record) =>
            this.syncPersistence!.deleteOutboxRecord(projectId, record.id),
          ),
        );
        throw error;
      }
      const deletedNodeIds = await this.deleteLocalBatchNodes(projectId, affectedNodes, failures);
      const deletedSet = new Set(deletedNodeIds);
      let successfulOperationCount = 0;
      for (const prepared of preparedBatches) {
        const command = prepared.payload as WorkspaceSyncCommitCommand;
        const successfulOperations = command.operations.filter((operation) =>
          deletedSet.has(operation.nodeId),
        );
        successfulOperationCount += successfulOperations.length;
        if (successfulOperations.length === 0) {
          await this.syncPersistence!.deleteOutboxRecord(projectId, prepared.id);
          continue;
        }
        await this.activatePreparedWorkspaceOperation(projectId, {
          ...prepared,
          aggregateIds: Object.keys(prepared.localRevisions).filter((fileId) =>
            deletedSet.has(fileId),
          ),
          payload: { ...command, operations: successfulOperations },
        });
      }
      this.invalidateSharedRecycleRemoteIdsCache();
      this.notifyWorkspace(projectId);
      this.debug('delete-batch:v2-queued', {
        batchId,
        projectId,
        deletedNodes: deletedNodeIds.length,
        operations: successfulOperationCount,
        operationBatches: preparedBatches.length,
        failures: failures.length,
      });
      return {
        deletedNodeIds,
        failures,
        ...(successfulOperationCount > 0 ? { recycleRefreshDeferred: true } : {}),
      };
    }
  }
  async deleteFile(projectId: string, fileId: string): Promise<void> {
    const result = await this.deleteNodes(projectId, [fileId]);
    if (result.failures.length > 0) {
      throw new Error(result.failures.map((failure) => failure.message).join('; '));
    }
  }
  async createDirectory(
    projectId: string,
    parentId: string | null,
    name: string,
    options?: CreateDirectoryOptions,
  ): Promise<FSNodeMetadata> {
    return this.withPreparedWorkspaceWrite(projectId, () =>
      this.createDirectoryUnlocked(projectId, parentId, name, options),
    );
  }
  private async createDirectoryUnlocked(
    projectId: string,
    parentId: string | null,
    name: string,
    options?: CreateDirectoryOptions,
  ): Promise<FSNodeMetadata> {
    const node = await this.baseVfs.createDirectory(projectId, parentId, name, options);
    if (isLocalOnlyNode(node)) {
      return node;
    }
    {
      await this.syncPersistence.putFileSyncState(projectId, {
        fileId: node.id,
        status: 'local-only',
        pendingChange: 'metadata',
        localRevision: 1,
        updatedAt: Date.now(),
      });
      await this.queueWorkspaceOperations(
        projectId,
        [
          {
            kind: 'metadata',
            nodeId: node.id,
            node: fsNodeToWorkspaceManifestNode(node),
          },
        ],
        { [node.id]: 1 },
      );
      this.notifyWorkspace(projectId);
      return node;
    }
  }
  async deleteDirectory(projectId: string, dirId: string, recursive?: boolean): Promise<void> {
    void recursive;
    const result = await this.deleteNodes(projectId, [dirId]);
    if (result.failures.length > 0) {
      throw new Error(result.failures.map((failure) => failure.message).join('; '));
    }
  }
  async rename(projectId: string, nodeId: string, newName: string): Promise<FSNodeMetadata> {
    return this.withPreparedWorkspaceWrite(
      projectId,
      () =>
        this.withFileWriteLock(projectId, nodeId, () =>
          this.renameUnlocked(projectId, nodeId, newName),
        ),
      {
        prepare: async () => {
          await this.assertMetadataAliasWritable(projectId, nodeId);
          const node = await this.baseVfs.getNode(projectId, nodeId);
          if (
            node?.type === 'file' &&
            node.name !== newName &&
            isWorkspaceSyncedDocType(node.docType) &&
            !isLocalOnlyNode(node)
          )
            await this.readFile(projectId, nodeId);
        },
      },
    );
  }
  private async renameUnlocked(
    projectId: string,
    nodeId: string,
    newName: string,
  ): Promise<FSNodeMetadata> {
    await this.assertMetadataAliasWritable(projectId, nodeId);
    const original = await this.baseVfs.getNode(projectId, nodeId);
    if (original?.name === newName) return original;
    if (original?.type === 'file' && original.docType === 'flow') {
      const source = assertWorkflowFlowSaveIntent(await this.baseVfs.readFile(projectId, nodeId));
      const moduleId = (source.attrs as Record<string, unknown>).moduleId;
      if (typeof moduleId !== 'string' || !moduleId.trim())
        throw shellError(() =>
          shellText(
            'messages.flowModuleRequiredAttrsModuleidAutosaveRequiresTheActualBusinessOwnerBefore',
          ),
        );
    }
    const renamedNode = await this.baseVfs.rename(projectId, nodeId, newName, { trackSync: true });
    if (isLocalOnlyNode(renamedNode)) {
      return renamedNode;
    }
    {
      const currentState = await this.syncPersistence.getFileSyncState(projectId, nodeId);
      if (currentState?.status === 'conflict' || currentState?.status === 'recovery') {
        this.notifyWorkspace(projectId);
        return renamedNode;
      }
      const localRevision = currentState?.localRevision ?? 1;
      await this.syncPersistence.putFileSyncState(projectId, {
        ...(currentState ?? {}),
        fileId: nodeId,
        ...(renamedNode.type === 'file' && renamedNode.docType
          ? { docType: renamedNode.docType }
          : {}),
        status: 'pending',
        localRevision,
        updatedAt: Date.now(),
      });
      let operation: WorkspaceSyncOperation = {
        kind: 'metadata',
        nodeId,
        ...(currentState?.remoteNodeRevision
          ? { expectedNodeRevision: currentState.remoteNodeRevision }
          : {}),
        ...(currentState?.remoteContentRevision
          ? { expectedContentRevision: currentState.remoteContentRevision }
          : {}),
        node: fsNodeToWorkspaceManifestNode(renamedNode, {
          ...(currentState?.remoteId ? { remoteId: currentState.remoteId } : {}),
          ...(currentState?.remoteNodeRevision
            ? { nodeRevision: currentState.remoteNodeRevision }
            : {}),
          ...(currentState?.remoteContentRevision
            ? { contentRevision: currentState.remoteContentRevision }
            : {}),
        }),
      };
      if (renamedNode.type === 'file' && isWorkspaceSyncedDocType(renamedNode.docType)) {
        const content = await this.baseVfs.readFile(projectId, nodeId);
        operation = await this.buildWorkspaceUpsertOperation(
          projectId,
          renamedNode,
          content,
          await this.loadDraftLink(projectId, nodeId),
        );
      }
      await this.queueWorkspaceOperations(projectId, [operation], { [nodeId]: localRevision });
      this.notifyWorkspace(projectId);
      return renamedNode;
    }
  }
  async move(
    projectId: string,
    nodeId: string,
    newParentId: string | null,
    afterNodeId?: string | null,
  ): Promise<FSNodeMetadata> {
    const node = await this.withPreparedWorkspaceWrite(projectId, () =>
      this.moveUnlocked(projectId, nodeId, newParentId, afterNodeId),
    );
    if (!isLocalOnlyNode(node)) {
      // Recover the durable move intent after releasing the maintenance write lock.
      await this.recoverUnqueuedLocalWorkspaceChanges(projectId, true);
      this.notifyWorkspace(projectId);
    }
    return node;
  }
  private async moveUnlocked(
    projectId: string,
    nodeId: string,
    newParentId: string | null,
    afterNodeId?: string | null,
  ): Promise<FSNodeMetadata> {
    await this.assertMetadataAliasWritable(projectId, nodeId);
    const node = await this.baseVfs.move(projectId, nodeId, newParentId, afterNodeId, {
      trackSync: true,
    });
    return node;
  }
  async copy(
    projectId: string,
    nodeId: string,
    targetParentId: string | null,
    options?: CopyNodeOptions,
  ): Promise<CopyNodeResult> {
    return this.withPreparedWorkspaceWrite(projectId, () =>
      this.copyUnlocked(projectId, nodeId, targetParentId, options),
    );
  }
  private async copyUnlocked(
    projectId: string,
    nodeId: string,
    targetParentId: string | null,
    options?: CopyNodeOptions,
  ): Promise<CopyNodeResult> {
    await this.assertMetadataAliasWritable(projectId, nodeId);
    if (!this.baseVfs.copy) {
      throw shellError(() => shellText('messages.vfsCopyIsNotSupported'));
    }
    const result = await this.baseVfs.copy(projectId, nodeId, targetParentId, options);
    if (areOnlyLocalNodes(result.nodes)) {
      return result;
    }
    {
      const operations: WorkspaceSyncOperation[] = [];
      const localRevisions: Record<string, number> = {};
      for (const copiedNode of result.nodes) {
        if (isLocalOnlyNode(copiedNode)) continue;
        if (copiedNode.type === 'directory') {
          operations.push({
            kind: 'metadata',
            nodeId: copiedNode.id,
            node: fsNodeToWorkspaceManifestNode(copiedNode),
          });
          localRevisions[copiedNode.id] = 1;
          await this.syncPersistence.putFileSyncState(projectId, {
            fileId: copiedNode.id,
            status: 'local-only',
            pendingChange: 'metadata',
            localRevision: 1,
            updatedAt: Date.now(),
          });
          continue;
        }
        if (!isWorkspaceSyncedDocType(copiedNode.docType)) continue;
        const content = await this.baseVfs.readFile(projectId, copiedNode.id);
        const pendingLink: LocodeDraftLink = {
          projectId,
          fileId: copiedNode.id,
          docType: copiedNode.docType,
          remoteId: copiedNode.id,
          remoteExists: false,
          syncStatus: 'pending',
          lastSyncedDigest: getDraftDigest(copiedNode, content),
        };
        await Promise.all([
          this.saveDraftLink(pendingLink),
          this.syncPersistence.putFileSyncState(projectId, {
            fileId: copiedNode.id,
            docType: copiedNode.docType,
            remoteId: copiedNode.id,
            status: 'local-only',
            pendingChange: 'content',
            localRevision: 1,
            updatedAt: Date.now(),
          }),
        ]);
        operations.push(
          await this.buildWorkspaceUpsertOperation(projectId, copiedNode, content, pendingLink),
        );
        localRevisions[copiedNode.id] = 1;
      }
      for (let index = 0; index < operations.length; index += 20) {
        const batch = operations.slice(index, index + 20);
        const batchRevisions = Object.fromEntries(
          batch.map((operation) => [operation.nodeId, localRevisions[operation.nodeId] ?? 0]),
        );
        await this.queueWorkspaceOperations(projectId, batch, batchRevisions);
      }
      this.notifyWorkspace(projectId);
      return result;
    }
  }
  async resolveFileIdentity(projectId: string, reference: FileReference): Promise<FileIdentity> {
    if (this.disposed) throw new DOMException('Workspace adapter disposed', 'AbortError');
    if (reference.kind !== 'resource' && !reference.requireRemote) {
      const localNode = await this.baseVfs.getNode(projectId, reference.id);
      if (
        localNode?.type === 'file' &&
        localNode.docType === 'tableDesign' &&
        isLocodeDatabaseSnapshotFileName(localNode.name)
      ) {
        // Internal DB snapshots are intentionally absent from listTree, but
        // editor reads by their local ID must not treat them as deleted files.
        await this.assertMetadataAliasRemoteReadable(projectId, localNode.id);
        if (await this.isRecoveryFile(projectId, localNode)) {
          throw shellError(() =>
            shellText(
              'messages.theResourceIsMissingOrNotSynchronizedCompleteSynchronizationAndRetry',
            ),
          );
        }
        if (this.disposed) throw new DOMException('Workspace adapter disposed', 'AbortError');
        matchFileReference([localNode], reference);
        return { nodeId: localNode.id, docType: 'tableDesign' };
      }
    }
    const find = async () => matchFileReference(await this.listTree(projectId), reference);
    let node = await find();
    if (!node || (reference.requireRemote && !node.remoteId)) {
      await this.requestRemotePull(projectId, { fresh: true });
      node = await find();
    }
    if (this.disposed) throw new DOMException('Workspace adapter disposed', 'AbortError');
    if (!node?.docType || (reference.requireRemote && !node.remoteId))
      throw shellError(() =>
        shellText('messages.theResourceIsMissingOrNotSynchronizedCompleteSynchronizationAndRetry'),
      );
    return {
      nodeId: node.id,
      remoteId: node.remoteId,
      runtimeId: node.remoteId,
      docType: node.docType,
    };
  }
  async getNode(projectId: string, nodeId: string): Promise<FSNodeMetadata | undefined> {
    const node = await this.baseVfs.getNode(projectId, nodeId);
    if (!node) return undefined;
    if (await this.isRecoveryFile(projectId, node)) {
      return undefined;
    }
    return (await this.decorateVisibleWorkspaceNodes(projectId, [node], true))[0];
  }
  async getNodeByPath(projectId: string, path: string): Promise<FSNodeMetadata | undefined> {
    const node = await this.baseVfs.getNodeByPath(projectId, path);
    if (!node) return undefined;
    if (await this.isRecoveryFile(projectId, node)) {
      return undefined;
    }
    return (await this.decorateVisibleWorkspaceNodes(projectId, [node], true))[0];
  }
  private async isRecoveryFile(projectId: string, node: FSNodeMetadata): Promise<boolean> {
    if (node.type !== 'file' || !isWorkspaceSyncedDocType(node.docType)) {
      return false;
    }
    const link = await this.loadDraftLink(projectId, node.id).catch(() => undefined);
    return link?.visibility === 'recovery';
  }
  async listRecycleFiles(projectId: string): Promise<RecycleFileMetadata[]> {
    void projectId;
    const [pageRows, apiRows, flowRows, documentRows] = await Promise.all([
      this.fetchRecycleRows('/page/info/recycle'),
      this.fetchRecycleRows('/dde/info/recycle'),
      this.fetchRecycleRows('/flow/define/recycle'),
      this.fetchDocumentRows(true),
    ]);
    return [
      ...pageRows
        .map((row) =>
          buildRecycleFile(row, {
            idKey: 'pageId',
            nameKey: 'pageName',
            docType: 'page',
            extension: 'page.json',
          }),
        )
        .filter((file): file is RecycleFileMetadata => Boolean(file)),
      ...apiRows
        .map((row) =>
          buildRecycleFile(row, {
            idKey: 'optApiId',
            nameKey: 'optName',
            docType: 'api',
            extension: 'api.json',
          }),
        )
        .filter((file): file is RecycleFileMetadata => Boolean(file)),
      ...flowRows
        .map((row) =>
          buildRecycleFile(row, {
            idKey: 'flowCode',
            nameKey: 'flowName',
            docType: 'flow',
            extension: 'flow.json',
          }),
        )
        .filter((file): file is RecycleFileMetadata => Boolean(file)),
      ...documentRows
        .map((row) =>
          buildRecycleFile(row, {
            idKey: 'docId',
            nameKey: 'docName',
            docType: requireStoredDocumentDocType(row.docType),
            extension: DOC_TYPE_EXTENSIONS[requireStoredDocumentDocType(row.docType)].slice(1),
          }),
        )
        .filter((file): file is RecycleFileMetadata => Boolean(file)),
    ].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0) || a.name.localeCompare(b.name));
  }
  async restoreRecycleFiles(projectId: string, targets: RecycleFileTarget[]): Promise<void> {
    if (!targets.length) return;
    await this.ensureWorkspaceSyncReady(projectId);
    const snapshot = await this.getWorkspaceSyncSnapshot(projectId);
    const directoryIds = new Set(
      snapshot.fileTree.nodes.filter((node) => node.type === 'directory').map((node) => node.id),
    );
    const operations: WorkspaceSyncOperation[] = targets.map((target) => {
      const tombstone = snapshot.fileTree.tombstones.find(
        (node) =>
          node.remoteId === target.id &&
          (node.docType === target.docType ||
            (target.docType === 'page' && ['mobile', 'react-page'].includes(String(node.docType)))),
      );
      if (!tombstone || typeof tombstone.id !== 'string' || typeof tombstone.name !== 'string') {
        throw shellError(
          () =>
            shellText('messages.theRecycledFileHasNoWorkspaceDeletionRecordRepairTheDataFirst') +
            target.id,
        );
      }
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- 解构用于剔除墓碑字段
      const { deletedAt, deletedBy, nodeRevision, contentRevision, ...node } = tombstone;
      return {
        kind: 'restore',
        nodeId: tombstone.id,
        remoteId: target.id,
        docType: tombstone.docType as DocType,
        node: {
          ...node,
          parentId:
            typeof node.parentId === 'string' && directoryIds.has(node.parentId)
              ? node.parentId
              : null,
        },
      };
    });
    const response = await this.workspaceSyncClient.commit({
      operationId: this.createWorkspaceOperationId(),
      transactionId: this.createWorkspaceOperationId(),
      clientId: await this.getWorkspaceSyncClientId(projectId),
      baseRevision: snapshot.revision,
      expectedGeneration: snapshot.generation,
      operations,
    });
    if (response.status !== 'committed')
      throw shellError(
        () => response.message ?? shellText('messages.recoveryFailedRefreshAndRetry'),
      );
    this.invalidateSharedRecycleRemoteIdsCache();
    await this.refreshRemoteFileTree(projectId);
    this.broadcastWorkspaceChange(projectId, 'committed', response.revision, true);
    this.notifyWorkspace(projectId, { recycleChanged: true });
  }
  async deleteRecycleFiles(_projectId: string, targets: RecycleFileTarget[]): Promise<void> {
    const headers = { 'X-Project-Generation': this.captureProjectGeneration(_projectId) };
    const pageIds = targets
      .filter((target) => target.docType === 'page')
      .map((target) => target.id);
    const apiIds = targets.filter((target) => target.docType === 'api').map((target) => target.id);
    const flowCodes = targets
      .filter((target) => target.docType === 'flow')
      .map((target) => target.id);
    await Promise.all([
      ...targets
        .filter((target) => isDocumentDocType(target.docType))
        .map((target) =>
          this.client.request(`/app/document/recycle/${encodeURIComponent(target.id)}`, {
            method: 'DELETE',
            headers,
          }),
        ),
      pageIds.length
        ? this.client.request('/page/info/clearRecycle', { method: 'POST', body: pageIds, headers })
        : Promise.resolve(),
      apiIds.length
        ? this.client.request('/dde/info/clearRecycle', { method: 'POST', body: apiIds, headers })
        : Promise.resolve(),
      flowCodes.length
        ? this.client.request('/flow/define/clearRecycle', {
            method: 'POST',
            body: flowCodes,
            headers,
          })
        : Promise.resolve(),
    ]);
    this.invalidateSharedRecycleRemoteIdsCache();
  }
  async clearRecycleBin(projectId: string): Promise<void> {
    const targets = (await this.listRecycleFiles(projectId)).map(({ id, docType }) => ({
      id,
      docType,
    }));
    await this.deleteRecycleFiles(projectId, targets);
  }
  async executeFile(
    projectId: string,
    fileId: string,
    request: Record<string, unknown>,
    options?: PluginDebugSessionStartOptions,
  ): Promise<{
    status: number;
    data: unknown;
    logs: unknown[];
    duration: number;
    error?: unknown;
    nativeExecution?: {
      applicationId: string;
      fileId: string;
      executor: 'gateway-draft' | 'gateway-published';
      outcome: 'completed' | 'unknown';
    };
  }> {
    const startedAt = Date.now();
    const identity = await this.resolveFileIdentity(projectId, {
      kind: 'legacy',
      id: fileId,
      docType: 'api',
      requireRemote: true,
    });
    fileId = identity.nodeId;
    const remoteId = identity.remoteId!;
    const method = (
      options?.method ??
      getGatewayDebugHttpMethod(await this.readGatewayDocument(projectId, fileId)) ??
      'GET'
    ).toUpperCase();
    const isRunMode = options?.mode === 'run';
    const path = buildGatewayRunPath(remoteId, !isRunMode);
    const query = this.withDebugTargetNode(
      options?.query ?? options?.params ?? this.extractQuery(request),
      isRunMode ? undefined : options?.runTargetNodeId,
    );
    const body = this.extractBody(request);
    try {
      const data = await this.client.request(path, {
        method,
        ...(method === 'GET' || method === 'DELETE' ? { query } : { query, body }),
      });
      return {
        status: 200,
        data,
        logs: [],
        duration: Date.now() - startedAt,
        nativeExecution: {
          applicationId: projectId,
          fileId: remoteId,
          executor: isRunMode ? 'gateway-published' : 'gateway-draft',
          outcome: 'completed',
        },
      };
    } catch (error) {
      return {
        status: isRecord(error) && typeof error.status === 'number' ? error.status : 500,
        data: { error: error instanceof Error ? error.message : String(error) },
        logs: [],
        duration: Date.now() - startedAt,
        error,
        nativeExecution: {
          applicationId: projectId,
          fileId: remoteId,
          executor: isRunMode ? 'gateway-published' : 'gateway-draft',
          outcome:
            isRecord(error) &&
            typeof error.status === 'number' &&
            error.status >= 100 &&
            error.status <= 599
              ? 'completed'
              : 'unknown',
        },
      };
    }
  }
  async startDebugSession(
    projectId: string,
    fileId: string,
    request: Record<string, unknown>,
    options?: PluginDebugSessionStartOptions,
  ): Promise<PluginDebugSessionState> {
    const identity = await this.resolveFileIdentity(projectId, {
      kind: 'legacy',
      id: fileId,
      docType: 'api',
      requireRemote: true,
    });
    fileId = identity.nodeId;
    const remoteId = identity.remoteId!;
    const method = (
      options?.method ??
      getGatewayDebugHttpMethod(await this.readGatewayDocument(projectId, fileId)) ??
      'GET'
    ).toUpperCase();
    const queryParams = options?.query ?? options?.params ?? this.extractQuery(request);
    const body = this.extractBody(request);
    return await this.client.request('/dde/debug/start', {
      method: 'POST',
      body: {
        optApiId: remoteId,
        method,
        queryParams,
        ...(body !== undefined ? { body } : {}),
        ...(options?.headers ? { headers: options.headers } : {}),
        ...(options?.cookies ? { cookies: options.cookies } : {}),
        ...(options?.runTargetNodeId ? { runTargetNodeId: options.runTargetNodeId } : {}),
        ...(options?.debugId ? { debugId: options.debugId } : {}),
        ...(typeof options?.breakStepNo === 'number' ? { breakStepNo: options.breakStepNo } : {}),
        ...(options?.breakpoints ? { breakpoints: options.breakpoints } : {}),
      },
    });
  }
  async sendDebugCommand(
    _projectId: string,
    sessionId: string,
    command: PluginDebugCommandRequest,
  ): Promise<PluginDebugSessionState> {
    return await this.client.request(`/dde/debug/${sessionId}/command`, {
      method: 'POST',
      body: command,
    });
  }
  async stopDebugSession(_projectId: string, sessionId: string): Promise<PluginDebugSessionState> {
    return await this.client.request(`/dde/debug/${sessionId}`, {
      method: 'DELETE',
    });
  }
  private async readSharedFileTreeManifestStorage(
    projectId: string,
    reason: string,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- 预留参数，当前实现未消费
    options: {
      force?: boolean;
    } = {},
  ): Promise<SharedFileTreeModuleState> {
    if (!this.workspaceSyncInitializedProjects.has(projectId))
      await this.ensureWorkspaceSyncReady(projectId);
    {
      const snapshot = await this.getWorkspaceSyncSnapshot(projectId);
      if (snapshot.mode !== 'v2') {
        throw shellError(() =>
          shellText('messages.theWorkspaceSynchronizationModeChangedRefreshAndRetry'),
        );
      }
      return {
        manifest: normalizeSharedFileTreeManifest(
          snapshot.fileTree,
          this.options.applicationId,
          this.options.getUserCode?.(),
        ),
        exists: true,
        source: 'workspaceSync',
        workspaceRevision: snapshot.revision,
      };
    }
  }
  private async collectLocalSharedFileTreeInspectionNodes(
    projectId: string,
  ): Promise<LocalSharedFileTreeInspectionNodes> {
    const nodes = await this.baseVfs.listTree(projectId);
    const sharedNodes: LocalSharedFileTreeInspectionNode[] = [];
    const skippedLocal: SharedFileTreeDiffItem[] = [];
    const presentFileIds = new Set<string>();
    const stateById = new Map(
      (await this.syncPersistence.listFileSyncStates(projectId)).map((state) => [
        state.fileId,
        state,
      ]),
    );
    for (const node of nodes) {
      if (isLocalOnlyNode(node)) {
        continue;
      }
      if (node.type === 'directory') {
        presentFileIds.add(node.id);
        sharedNodes.push(localSharedNodeToDiffItem(node, 'localOnly'));
        continue;
      }
      if (!isWorkspaceSyncedDocType(node.docType)) {
        continue;
      }
      presentFileIds.add(node.id);
      const link = await this.loadDraftLink(projectId, node.id);
      const state = stateById.get(node.id);
      const clean = state
        ? ['clean', 'metadata-only'].includes(state.status)
        : link?.syncStatus === 'synced';
      if (clean && link?.visibility !== 'recovery') {
        sharedNodes.push(localSharedNodeToDiffItem(node, 'localOnly'));
        continue;
      }
      skippedLocal.push(
        localSharedNodeToDiffItem(
          node,
          'skippedLocal',
          link?.visibility === 'recovery'
            ? shellText('messages.recoveryDraftParameter', { value1: link.remoteId })
            : state || link
              ? shellText('messages.draftStatusParameter', {
                  value1: state?.status ?? link?.syncStatus,
                })
              : shellText('messages.missingRemoteDraftMapping'),
        ),
      );
    }
    return { nodes: sharedNodes, skippedLocal, presentFileIds };
  }
  private async deleteLocalBatchNodes(
    projectId: string,
    nodes: FSNodeMetadata[],
    failures: DeleteNodesResult['failures'],
  ): Promise<string[]> {
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    if (this.baseVfs.deleteNodes) {
      try {
        const result = await this.baseVfs.deleteNodes(projectId, [...nodeById.keys()]);
        failures.push(...result.failures);
        const deletedFileIds = result.deletedNodeIds.filter(
          (nodeId) => nodeById.get(nodeId)?.type === 'file',
        );
        await this.removeDraftLinks(projectId, deletedFileIds).catch((error) => {
          this.debug('delete-batch:link-cleanup:error', {
            projectId,
            deletedFiles: deletedFileIds.length,
            message: errorMessage(error),
          });
        });
        return result.deletedNodeIds;
      } catch (error) {
        const message = errorMessage(error);
        failures.push(...[...nodeById.keys()].map((nodeId) => ({ nodeId, message })));
        return [];
      }
    }
    const deletedNodeIds = new Set<string>();
    const files = nodes.filter((node) => node.type === 'file');
    for (const file of files) {
      try {
        await this.baseVfs.deleteFile(projectId, file.id);
        deletedNodeIds.add(file.id);
        await this.removeDraftLink(projectId, file.id).catch((error) => {
          this.debug('delete-batch:link-cleanup:error', {
            projectId,
            fileId: file.id,
            message: errorMessage(error),
          });
        });
      } catch (error) {
        failures.push({ nodeId: file.id, message: errorMessage(error) });
      }
    }
    const directories = nodes
      .filter(
        (
          node,
        ): node is FSNodeMetadata & {
          type: 'directory';
        } => node.type === 'directory',
      )
      .sort(
        (left, right) => getLocalNodeDepth(right, nodeById) - getLocalNodeDepth(left, nodeById),
      );
    for (const directory of directories) {
      const undeletedDescendant = collectDescendantNodes(nodes, directory.id).find(
        (node) => node.id !== directory.id && !deletedNodeIds.has(node.id),
      );
      if (undeletedDescendant) {
        failures.push({
          nodeId: directory.id,
          message: `Directory contains an item that could not be deleted: ${undeletedDescendant.id}`,
        });
        continue;
      }
      try {
        await this.baseVfs.deleteDirectory(projectId, directory.id, true);
        deletedNodeIds.add(directory.id);
      } catch (error) {
        failures.push({ nodeId: directory.id, message: errorMessage(error) });
      }
    }
    return Array.from(deletedNodeIds);
  }
  private invalidateSharedRecycleRemoteIdsCache(): void {
    const cacheKeyPrefix = `${this.options.applicationId}:`;
    for (const cacheKey of sharedRecycleRowsCacheByApplicationIdAndPath.keys()) {
      if (cacheKey.startsWith(cacheKeyPrefix)) {
        sharedRecycleRowsCacheByApplicationIdAndPath.delete(cacheKey);
      }
    }
  }
  private async fetchDocumentRows(deleted = false): Promise<Record<string, unknown>[]> {
    const payload = await this.client.request<unknown>(
      `/app/document/${deleted ? 'recycle' : 'list'}/${encodeURIComponent(this.options.applicationId)}`,
    );
    return extractRows(payload).filter(isRecord);
  }
  private async decorateWorkspaceConflicts(
    projectId: string,
    conflicts: WorkspaceConflictRecord[],
  ): Promise<WorkspaceConflictRecord[]> {
    if (conflicts.length === 0) return conflicts;
    const snapshot = await this.syncPersistence.getWorkspaceSnapshot(projectId);
    const nodeById = new Map(snapshot.nodes.map((node) => [node.id, node]));
    const outbox = await readOutboxMetadata(this.syncPersistence, projectId);
    const archivedByFileId = new Map(
      await Promise.all(
        conflicts
          .filter((item) => item.id.startsWith('metadata-alias:'))
          .map(
            async (item) =>
              [item.fileId, await this.getArchivedMetadataAlias(projectId, item.fileId)] as const,
          ),
      ),
    );
    const archivedGuards = new Map(
      await Promise.all(
        conflicts
          .filter(
            (item) =>
              archivedByFileId.has(item.fileId) &&
              archivedByFileId.get(item.fileId) &&
              nodeById.get(item.fileId)?.contentCached === false,
          )
          .map(
            async (item) =>
              [
                item.id,
                await readConflictRecord(this.syncPersistence, projectId, item.id),
              ] as const,
          ),
      ),
    );
    return groupWorkspaceConflicts(
      conflicts.flatMap((conflict): WorkspaceConflictRecord[] => {
        const node = nodeById.get(conflict.fileId);
        const localContentMissing = node?.type === 'file' && node.contentCached === false;
        const isAlias = conflict.id.startsWith('metadata-alias:');
        const archived = archivedByFileId.get(conflict.fileId);
        const archivedGuard = archivedGuards.get(conflict.id);
        // Keep the raw guard for old browser versions. Only suppress an acknowledged,
        // still-empty copy; a late save from an old tab must become visible again.
        if (
          isAlias &&
          archived?.conflictId === conflict.id &&
          localContentMissing &&
          archivedGuard &&
          archivedGuard.local === undefined &&
          !outbox.some(
            (record) =>
              record.aggregateIds.includes(conflict.fileId) ||
              Object.prototype.hasOwnProperty.call(record.localRevisions, conflict.fileId),
          ) &&
          !conflicts.some(
            (other) =>
              other.id !== conflict.id &&
              (other.fileId === conflict.fileId || other.remoteFileId === conflict.fileId),
          )
        )
          return [];
        return [
          {
            ...conflict,
            ...(node ? { fileName: node.name, filePath: node.path, docType: node.docType } : {}),
            ...(conflict.remoteFileId && nodeById.get(conflict.remoteFileId)
              ? { remoteFilePath: nodeById.get(conflict.remoteFileId)!.path }
              : {}),
            get reason() {
              if (isAlias && localContentMissing)
                return shellText(
                  'messages.theOldLocalRecordForParameterHasNoContentCheckTheServer',
                  { value1: node.name },
                );
              const detail =
                conflict.observation || metadataConflictFamily(conflict)
                  ? ' [' +
                    conflict.fileId +
                    (conflict.remoteFileId ? ' → ' + conflict.remoteFileId : '') +
                    '；' +
                    shellText('messages.remoteNodeRevisionParameterContentRevisionParameter', {
                      value1: conflict.remoteNodeRevision ?? shellText('messages.unknown'),
                      value2: conflict.remoteContentRevision ?? shellText('messages.unknown'),
                    }) +
                    ']'
                  : '';
              return (
                (node?.path ?? node?.name ?? conflict.fileId) + '：' + conflict.reason + detail
              );
            },
            ...(localContentMissing ? { localContentMissing: true } : {}),
          },
        ];
      }),
    );
  }
  private async quarantineManifestExternalLocalFiles(
    projectId: string,
    manifest: SharedFileTreeManifest,
  ): Promise<string[]> {
    const localNodes = await this.baseVfs.listTree(projectId);
    const canonicalByIdentity = new Map<string, SharedFileTreeFileNode>(
      manifest.nodes.flatMap((node) =>
        node.type === 'file' ? [[`${node.docType}:${node.remoteId}`, node] as const] : [],
      ),
    );
    const manifestById = new Map(manifest.nodes.map((node) => [node.id, node]));
    const identityCounts = new Map<string, number>();
    for (const node of manifest.nodes) {
      if (node.type !== 'file') continue;
      const identity = `${node.docType}:${node.remoteId}`;
      identityCounts.set(identity, (identityCounts.get(identity) ?? 0) + 1);
    }
    const links = await this.listDraftLinks(projectId).catch(() => []);
    const linkByFileId = new Map(links.map((link) => [link.fileId, link]));
    const [states, records, conflicts, protection] = await Promise.all([
      this.syncPersistence.listFileSyncStates(projectId),
      readOutboxMetadata(this.syncPersistence, projectId),
      readConflictMetadata(this.syncPersistence, projectId),
      readWorkspaceProtection(this.maintenanceScope(projectId)),
    ]);
    const stateById = new Map(states.map((state) => [state.fileId, state]));
    const changedLinks: LocodeDraftLink[] = [];
    for (const node of localNodes) {
      if (node.type !== 'file' || !isWorkspaceSyncedDocType(node.docType)) continue;
      const link = linkByFileId.get(node.id);
      if (!link) continue;
      // A directory entry never hydrated locally is a mirror, not a local copy.
      // Let the full-snapshot transaction remove it if it is no longer authoritative.
      const state = stateById.get(node.id);
      if (
        state?.localRevision === 0 &&
        ['metadata-only', 'clean'].includes(state.status) &&
        link.visibility !== 'recovery' &&
        !records.some((record) => record.aggregateIds.includes(node.id)) &&
        !conflicts.some(
          (conflict) => conflict.fileId === node.id || conflict.remoteFileId === node.id,
        ) &&
        !protection['*'] &&
        !protection[node.id] &&
        node.contentCached === false
      )
        continue;
      if (await this.getArchivedMetadataAlias(projectId, node.id)) {
        if (link.visibility !== 'recovery' || link.orphanReason !== 'metadata_alias_archived') {
          changedLinks.push({
            ...link,
            visibility: 'recovery',
            orphanReason: 'metadata_alias_archived',
          });
        }
        continue;
      }
      // Other recovery reasons are deliberately not part of directory reconciliation.
      if (link.visibility === 'recovery' && link.orphanReason !== 'manifest_external') continue;
      const tombstoned = hasSharedTombstone(manifest, {
        id: node.id,
        remoteId: link.remoteId,
      });
      if (tombstoned) continue;
      const identity = `${node.docType}:${link.remoteId}`;
      const registered = manifestById.get(node.id);
      const canonical =
        registered?.type === 'file' &&
        registered.docType === node.docType &&
        registered.remoteId === link.remoteId
          ? registered
          : identityCounts.get(identity) === 1
            ? canonicalByIdentity.get(identity)
            : undefined;
      // A pre-existing ambiguous server identity is not permission to pick one
      // arbitrary alias and reorganize other local copies.
      if (!canonical && (identityCounts.get(identity) ?? 0) > 1) continue;
      if (canonical && canonical.id !== node.id) {
        // Never migrate an alias's content or outbox to the server id. Reserve a
        // deterministic local backup path so it cannot hide the canonical node.
        const suffix = ` (本地副本-${node.id})`;
        if (!node.name.endsWith(suffix)) {
          const siblings = new Set(
            localNodes
              .filter((item) => item.parentId === node.parentId && item.id !== node.id)
              .map((item) => item.name.toLocaleLowerCase()),
          );
          const baseName = `${node.name}${suffix}`;
          let backupName = baseName;
          for (let index = 2; siblings.has(backupName.toLocaleLowerCase()); index += 1)
            backupName = `${node.name} ${index}${suffix}`;
          await this.baseVfs.rename(projectId, node.id, backupName);
        }
        const state = await this.syncPersistence.getFileSyncState(projectId, node.id);
        await this.syncPersistence.putFileSyncState(projectId, {
          ...(state ?? {}),
          fileId: node.id,
          docType: node.docType,
          remoteId: link.remoteId,
          status: 'conflict',
          localRevision: state?.localRevision ?? 0,
          updatedAt: Date.now(),
        });
        const aliasConflictId = `metadata-alias:${canonical.id}:${node.id}`;
        const previousConflict = await readConflictRecord(
          this.syncPersistence,
          projectId,
          aliasConflictId,
        );
        await this.syncPersistence.putWorkspaceConflict(projectId, {
          ...previousConflict,
          id: aliasConflictId,
          projectId,
          fileId: node.id,
          remoteFileId: canonical.id,
          operationId: `reconciliation:${canonical.id}`,
          reason: `“${node.name}”存在同一后台资源的本地副本，修改和同步任务已保留；请查看本地副本后手动合并`,
          createdAt: previousConflict?.createdAt ?? Date.now(),
        });
        changedLinks.push({
          ...link,
          visibility: 'recovery',
          orphanReason: 'manifest_external',
          updatedAt: new Date().toISOString(),
        });
        continue;
      }
      if (canonical?.id === node.id) {
        if (link.visibility !== 'recovery' || link.orphanReason !== 'manifest_external') continue;
        const workspaceLink = { ...link };
        delete workspaceLink.orphanReason;
        changedLinks.push({
          ...workspaceLink,
          visibility: 'workspace',
          updatedAt: new Date().toISOString(),
        });
        const state = await this.syncPersistence.getFileSyncState(projectId, node.id);
        if (state?.status === 'recovery') {
          const status = link.syncStatus === 'synced' ? 'clean' : 'conflict';
          await this.syncPersistence.putFileSyncState(projectId, {
            ...state,
            status,
            updatedAt: Date.now(),
          });
          if (status === 'conflict') {
            await this.syncPersistence.putWorkspaceConflict(projectId, {
              id: `metadata-recovery:${node.id}`,
              projectId,
              fileId: node.id,
              operationId: `reconciliation:${node.id}`,
              reason: `“${node.name}”已重新加入共享目录，本地未同步内容已保留，请核对版本后处理`,
              createdAt: Date.now(),
            });
          }
        }
        continue;
      }
      if (link.syncStatus === 'synced' && link.visibility !== 'recovery') {
        changedLinks.push({
          ...link,
          visibility: 'recovery',
          orphanReason: 'manifest_external',
          updatedAt: new Date().toISOString(),
        });
      }
    }
    await this.saveDraftLinks(changedLinks);
    return changedLinks.map((link) => link.fileId);
  }
  private async loadSharedFileContent(
    node: SharedFileTreeFileNode,
    remote?: RemoteDraftRef,
  ): Promise<LoadedSharedFileContent | undefined> {
    if (isDocumentDocType(node.docType)) {
      const response = await this.workspaceSyncClient.getContents([
        { remoteId: node.remoteId, docType: node.docType },
      ]);
      const item = response.items[0];
      return item?.status === 'ok'
        ? this.decodeSharedFileContent(node, item.draft, remote)
        : undefined;
    }
    const path =
      node.docType === 'api'
        ? `/dde/info/draft/${node.remoteId}`
        : node.docType === 'flow'
          ? `/flow/define/draft/${node.remoteId}`
          : `/page/info/draft/${node.remoteId}`;
    const draft = await this.client.request<unknown>(path);
    return this.decodeSharedFileContent(node, draft, remote);
  }
  private decodeSharedFileContent(
    node: SharedFileTreeFileNode,
    draft: unknown,
    remote?: RemoteDraftRef,
  ): LoadedSharedFileContent | undefined {
    const raw = isRecord(draft) ? draft : (remote?.raw ?? {});
    if (isDocumentDocType(node.docType)) {
      const content = raw.docContent;
      return {
        docType: node.docType,
        content: isMarkdownDocType(node.docType)
          ? String(content ?? '')
          : typeof content === 'string'
            ? JSON.parse(content)
            : (content ?? {}),
        ...extractDraftRemoteVersion(raw, getSharedFileRemoteVersion(node, remote)),
      };
    }
    if (node.docType === REACT_PAGE_DOC_TYPE) {
      const projectDraft = extractReactPageProjectFromDraft(raw);
      const project = projectDraft
        ? {
            source: projectDraft.source,
            entry: projectDraft.entryFileName,
            modules: projectDraft.modules,
          }
        : undefined;
      const source = project?.source ?? extractReactPageSourceFromDraft(raw);
      const remoteVersion = extractDraftRemoteVersion(
        raw,
        getSharedFileRemoteVersion(node, remote),
      );
      return {
        docType: REACT_PAGE_DOC_TYPE,
        content: source ?? '',
        ...(project ? { reactPageProject: project } : {}),
        ...(remoteVersion.lastUpdateTime ? { lastUpdateTime: remoteVersion.lastUpdateTime } : {}),
        ...(remoteVersion.remoteUpdatedAt !== undefined
          ? { remoteUpdatedAt: remoteVersion.remoteUpdatedAt }
          : {}),
      };
    }
    if (node.docType === 'page' || node.docType === 'mobile') {
      const schema = mergeLocodePageDraftToSchema(raw);
      const remoteVersion = extractDraftRemoteVersion(
        raw,
        getSharedFileRemoteVersion(node, remote),
      );
      return {
        docType: schema.surface === 'mobile' || node.docType === 'mobile' ? 'mobile' : 'page',
        content: schema,
        ...(remoteVersion.lastUpdateTime ? { lastUpdateTime: remoteVersion.lastUpdateTime } : {}),
        ...(remoteVersion.remoteUpdatedAt !== undefined
          ? { remoteUpdatedAt: remoteVersion.remoteUpdatedAt }
          : {}),
      };
    }
    if (node.docType === 'api') {
      const remoteVersion = extractDraftRemoteVersion(
        raw,
        getSharedFileRemoteVersion(node, remote),
      );
      return {
        docType: 'api',
        content: backendDraftToGatewayDocument(raw, {
          id: node.remoteId,
          name: node.name,
        }) as unknown as FileContent,
        ...(remoteVersion.lastUpdateTime ? { lastUpdateTime: remoteVersion.lastUpdateTime } : {}),
        ...(remoteVersion.remoteUpdatedAt !== undefined
          ? { remoteUpdatedAt: remoteVersion.remoteUpdatedAt }
          : {}),
      };
    }
    if (node.docType === 'flow') {
      const flowJsonDesc = isRecord(raw.flowJsonDesc) ? raw.flowJsonDesc : {};
      const remoteVersion = extractDraftRemoteVersion(
        raw,
        getSharedFileRemoteVersion(node, remote),
      );
      return {
        docType: 'flow',
        content: backendFormatToFlowDocument(
          { ...flowJsonDesc, moduleId: raw.moduleId },
          firstString(raw, ['flowCode']) ?? node.remoteId,
          firstString(raw, ['flowName']) ?? node.name,
        ) as unknown as FileContent,
        ...(remoteVersion.lastUpdateTime ? { lastUpdateTime: remoteVersion.lastUpdateTime } : {}),
        ...(remoteVersion.remoteUpdatedAt !== undefined
          ? { remoteUpdatedAt: remoteVersion.remoteUpdatedAt }
          : {}),
      };
    }
    return undefined;
  }
  private async fetchRecycleRows(path: string): Promise<Record<string, unknown>[]> {
    const applicationId = this.options.applicationId;
    const cacheKey = `${applicationId}:${path}`;
    const now = Date.now();
    const cached = sharedRecycleRowsCacheByApplicationIdAndPath.get(cacheKey);
    if (
      cached?.value &&
      cached.fetchedAt !== undefined &&
      now - cached.fetchedAt < SHARED_FILE_TREE_HYDRATE_TTL_MS
    ) {
      return cached.value;
    }
    if (cached?.promise) {
      return await cached.promise;
    }
    const requestPromise = this.fetchRecycleRowsOnce(path)
      .then((rows) => {
        if (
          sharedRecycleRowsCacheByApplicationIdAndPath.get(cacheKey)?.promise === requestPromise
        ) {
          sharedRecycleRowsCacheByApplicationIdAndPath.set(cacheKey, {
            value: rows,
            fetchedAt: Date.now(),
          });
        }
        return rows;
      })
      .catch((error) => {
        const cachedAfterFailure = sharedRecycleRowsCacheByApplicationIdAndPath.get(cacheKey);
        if (cachedAfterFailure?.promise === requestPromise) {
          sharedRecycleRowsCacheByApplicationIdAndPath.delete(cacheKey);
        }
        throw error;
      })
      .finally(() => {
        const latestCached = sharedRecycleRowsCacheByApplicationIdAndPath.get(cacheKey);
        if (latestCached?.promise === requestPromise) {
          sharedRecycleRowsCacheByApplicationIdAndPath.set(cacheKey, {
            ...latestCached,
            promise: undefined,
          });
        }
      });
    sharedRecycleRowsCacheByApplicationIdAndPath.set(cacheKey, {
      ...(cached?.value ? { value: cached.value, fetchedAt: cached.fetchedAt } : {}),
      promise: requestPromise,
    });
    return await requestPromise;
  }
  private async fetchRecycleRowsOnce(path: string): Promise<Record<string, unknown>[]> {
    const rows: Record<string, unknown>[] = [];
    const seenRowKeys = new Set<string>();
    for (let pageNo = 1; pageNo <= 1000; pageNo += 1) {
      const response = await this.client.request<unknown>(path, {
        method: 'GET',
        query: {
          applicationId: this.options.applicationId,
          pageNo,
          pageSize: RECYCLE_PAGE_SIZE,
        },
      });
      const pageRows = extractRows(response).filter(isRecord);
      let addedRows = 0;
      for (const row of pageRows) {
        const key =
          firstString(row, ['pageId', 'optApiId', 'flowCode', 'id']) ?? JSON.stringify(row);
        if (seenRowKeys.has(key)) {
          continue;
        }
        seenRowKeys.add(key);
        rows.push(row);
        addedRows += 1;
      }
      const totalRows = extractTotalRows(response);
      if (totalRows !== undefined && rows.length >= totalRows) {
        return rows;
      }
      if (pageRows.length < RECYCLE_PAGE_SIZE) {
        if (totalRows !== undefined && rows.length < totalRows) {
          throw shellError(() =>
            shellText('messages.recyclePaginationEndedEarlyParameterParameterParameter', {
              value1: path,
              value2: rows.length,
              value3: totalRows,
            }),
          );
        }
        return rows;
      }
      if (pageNo > 1 && addedRows === 0) {
        throw shellError(() =>
          shellText('messages.recyclePaginationMadeNoProgressParameterPageParameter', {
            value1: path,
            value2: pageNo,
          }),
        );
      }
    }
    throw shellError(() =>
      shellText('messages.recyclePaginationExceeded1000PagesParameter', { value1: path }),
    );
  }
  /** Validate saved page content and parse React sources without executing user code. */
  async validateResourcePublication(projectId: string, fileId: string): Promise<void> {
    await this.assertMetadataAliasWritable(projectId, fileId);
    const node = await this.baseVfs.getNode(projectId, fileId);
    if (
      !node ||
      (!isPageSchemaDocType(node.docType) &&
        node.docType !== REACT_PAGE_DOC_TYPE &&
        node.docType !== 'api')
    ) {
      throw shellError(() => shellText('messages.onlyPagesOrApisCanBePublished'));
    }
    const content = await this.readFile(projectId, fileId);
    if (node.docType === 'api' || isPageSchemaDocType(node.docType)) return;
    const project = await this.collectReactPageProjectFiles(projectId, node, content);
    if (!project.source.trim())
      throw shellError(() => shellText('messages.theReactPageHasNoEntrySource'));
    // Parse every saved source file without executing user code or loading external modules.
    const ts = await import('typescript');
    for (const [fileName, source] of Object.entries({
      ...project.modules,
      [project.entry]: project.source,
    })) {
      const compiled = ts.transpileModule(source, {
        fileName,
        reportDiagnostics: true,
        compilerOptions: {
          jsx: ts.JsxEmit.ReactJSX,
          target: ts.ScriptTarget.ESNext,
          module: ts.ModuleKind.ESNext,
        },
      });
      const errors =
        compiled.diagnostics?.filter(
          (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
        ) ?? [];
      if (errors.length)
        throw new Error(
          `${fileName}：${errors.map((error) => ts.flattenDiagnosticMessageText(error.messageText, '\n')).join('；')}`,
        );
    }
  }

  /** Read-only ownership lookup; publication saves source modules through the normal tab lifecycle. */
  async getResourcePublicationFileIds(projectId: string, fileId: string): Promise<string[]> {
    await this.assertMetadataAliasWritable(projectId, fileId);
    const node = await this.baseVfs.getNode(projectId, fileId);
    if (
      !node ||
      node.type !== 'file' ||
      !['page', 'mobile', REACT_PAGE_DOC_TYPE, 'api'].includes(node.docType ?? '')
    ) {
      throw shellError(() => shellText('messages.onlyPagesOrApisCanBePublished'));
    }
    if (node.docType !== REACT_PAGE_DOC_TYPE) return [fileId];
    const tree = await this.baseVfs.listTree(projectId);
    return [
      ...tree
        .filter(
          (candidate) =>
            candidate.docType === REACT_PAGE_MODULE_DOC_TYPE &&
            relativeOwnedReactPageModulePath(node, candidate),
        )
        .map((candidate) => candidate.id),
      fileId,
    ];
  }
  private async collectReactPageProjectFiles(
    projectId: string,
    node: FSNodeMetadata,
    content: FileContent,
  ): Promise<ReactPageProjectFiles> {
    const source = typeof content === 'string' ? content : '';
    const entry = nodeBaseName(node.path, `${node.name}.page.tsx`);
    const modules: Record<string, string> = {};
    const tree = await this.baseVfs.listTree(projectId);
    const moduleNodes = tree
      .filter(
        (candidate) =>
          candidate.type === 'file' && candidate.docType === REACT_PAGE_MODULE_DOC_TYPE,
      )
      .sort((left, right) => left.path.localeCompare(right.path));
    for (const moduleNode of moduleNodes) {
      const modulePath = relativeOwnedReactPageModulePath(node, moduleNode);
      if (!modulePath) {
        continue;
      }
      const moduleContent = await this.baseVfs.readFile(projectId, moduleNode.id);
      if (typeof moduleContent === 'string') {
        modules[modulePath] = moduleContent;
      }
    }
    return { source, entry, modules };
  }
  private async findReactPageOwnerForModule(
    projectId: string,
    moduleNode: FSNodeMetadata,
  ): Promise<FSNodeMetadata | undefined> {
    const ownerId = reactPageOwnerIdFromModuleFileId(moduleNode.id);
    if (ownerId) {
      const owner = await this.baseVfs.getNode(projectId, ownerId);
      if (owner?.type === 'file' && owner.docType === REACT_PAGE_DOC_TYPE) {
        return owner;
      }
    }
    const moduleDirectory = nodeDirectoryPath(moduleNode.path);
    const tree = await this.baseVfs.listTree(projectId);
    const nodeById = new Map(tree.map((node) => [node.id, node]));
    let cursor = moduleNode.parentId;
    while (cursor) {
      const directory = nodeById.get(cursor);
      if (!directory || directory.type !== 'directory') {
        break;
      }
      if (directory.name.endsWith(REACT_PAGE_MODULE_ROOT_SUFFIX)) {
        const pageBaseName = directory.name.slice(0, -REACT_PAGE_MODULE_ROOT_SUFFIX.length);
        const owner = tree.find(
          (candidate) =>
            candidate.type === 'file' &&
            candidate.docType === REACT_PAGE_DOC_TYPE &&
            candidate.parentId === directory.parentId &&
            nodeBaseName(candidate.path, candidate.name).replace(/\.page\.tsx$/i, '') ===
              pageBaseName,
        );
        if (owner) {
          return owner;
        }
      }
      cursor = directory.parentId;
    }
    return tree.find(
      (candidate) =>
        candidate.type === 'file' &&
        candidate.docType === REACT_PAGE_DOC_TYPE &&
        nodeDirectoryPath(candidate.path) === moduleDirectory,
    );
  }
  private readonly reactPageModuleRepairs = new Map<string, Promise<void>>();

  private async repairCachedReactPageModules(projectId: string, fileId: string): Promise<boolean> {
    const node = await this.baseVfs.getNode(projectId, fileId);
    if (node?.type !== 'file') return false;
    const isModule = node.docType === REACT_PAGE_MODULE_DOC_TYPE;
    if (node.docType !== REACT_PAGE_DOC_TYPE && !isModule) return false;
    if (isModule && (await this.readRecoveryLocalContent(projectId, fileId)) !== undefined)
      return true;
    const owner = isModule ? await this.findReactPageOwnerForModule(projectId, node) : node;
    if (!owner) return true;
    const tree = await this.baseVfs.listTree(projectId);
    const baseline = await this.syncPersistence.getWorkspaceMeta<Record<string, unknown>>(
      projectId,
      `workspace-sync:base:${owner.id}`,
    );
    const moduleIds = new Set(
      tree
        .filter(
          (item) =>
            item.type === 'file' &&
            item.docType === REACT_PAGE_MODULE_DOC_TYPE &&
            relativeOwnedReactPageModulePath(owner, item),
        )
        .map((item) => item.id),
    );
    if (isRecord(baseline?.modules))
      for (const key of Object.keys(baseline.modules)) {
        const normalized = normalizeReactPageProjectModuleKey(key);
        if (normalized) moduleIds.add(reactPageModuleFileId(owner.id, normalized));
      }
    if (isModule) moduleIds.add(fileId);
    const missing = await Promise.all(
      [...moduleIds].map(async (id) =>
        (await this.readRecoveryLocalContent(projectId, id)) === undefined ? id : undefined,
      ),
    );
    if (!missing.some(Boolean)) return true;
    const key = `${projectId}:${owner.id}`;
    let repair = this.reactPageModuleRepairs.get(key);
    if (!repair) {
      repair = (async () => {
        const expectedGeneration = await this.readDurableProjectGeneration(projectId);
        const state = await this.syncPersistence.getFileSyncState(projectId, owner.id);
        if (
          !state?.remoteId ||
          !['clean', 'metadata-only'].includes(state.status) ||
          state.pendingChange
        )
          throw createLocalContentMissingError(fileId);
        const snapshot = await this.readWorkspaceSyncSnapshotForInspection();
        const assertOwner = (value: WorkspaceSyncSnapshotResponse) => {
          const remote = value.fileTree.nodes.find((item) => item.id === owner.id);
          if (
            this.disposed ||
            value.generation !== expectedGeneration ||
            remote?.docType !== REACT_PAGE_DOC_TYPE ||
            remote.remoteId !== state.remoteId ||
            !state.remoteNodeRevision ||
            !state.remoteContentRevision ||
            remote.nodeRevision !== state.remoteNodeRevision ||
            remote.contentRevision !== state.remoteContentRevision
          )
            throw shellError(() => shellText('messages.theReactModuleScopeChangedCompareItAgain'));
        };
        assertOwner(snapshot);
        const response = await this.workspaceSyncClient.getContents([
          {
            remoteId: state.remoteId,
            docType: REACT_PAGE_DOC_TYPE,
            contentRevision: state.remoteContentRevision,
          },
        ]);
        const item = response.items[0];
        if (
          response.applicationId !== this.options.applicationId ||
          response.items.length !== 1 ||
          item?.status !== 'ok' ||
          item.nodeId !== owner.id ||
          item.remoteId !== state.remoteId ||
          item.docType !== REACT_PAGE_DOC_TYPE ||
          item.nodeRevision !== state.remoteNodeRevision ||
          item.contentRevision !== state.remoteContentRevision ||
          !isRecord(item.draft) ||
          item.draft.pageId !== state.remoteId ||
          item.draft.applicationId !== this.options.applicationId
        )
          throw shellError(() => shellText('messages.theReactModuleScopeChangedCompareItAgain'));
        const loaded = this.decodeSharedFileContent(
          { ...owner, type: 'file', docType: REACT_PAGE_DOC_TYPE, remoteId: state.remoteId },
          item.draft,
        );
        if (!loaded?.reactPageProject) throw createLocalContentMissingError(fileId);
        assertOwner(await this.readWorkspaceSyncSnapshotForInspection());
        await this.ensureReactPageProjectModules(
          projectId,
          owner,
          loaded.reactPageProject,
          expectedGeneration,
          state,
        );
      })().finally(() => {
        if (this.reactPageModuleRepairs.get(key) === repair)
          this.reactPageModuleRepairs.delete(key);
      });
      this.reactPageModuleRepairs.set(key, repair);
    }
    await repair;
    return true;
  }

  private async ensureReactPageProjectModules(
    projectId: string,
    pageNode: FSNodeMetadata,
    project: ReactPageProjectFiles,
    expectedGeneration: string,
    expectedOwnerState: WorkspaceFileSyncState,
  ): Promise<{
    changed: boolean;
    hydratedFileIds: string[];
  }> {
    const moduleEntries = Object.entries(project.modules)
      .map(([rawKey, source]) => {
        const key = normalizeReactPageProjectModuleKey(rawKey);
        const segments = key ? reactPageModuleKeyToDisplaySegments(key) : undefined;
        return key && segments ? { key, segments, source } : undefined;
      })
      .filter(
        (
          entry,
        ): entry is {
          key: string;
          segments: string[];
          source: string;
        } => entry !== undefined,
      );
    if (moduleEntries.length === 0) {
      return { changed: false, hydratedFileIds: [] };
    }
    const now = Date.now();
    const entries = new Map<string, { node: FSNodeMetadata; content?: FileContent }>();
    const rootId = reactPageModuleRootDirId(pageNode.id);
    const root: FSNodeMetadata = {
      id: rootId,
      name: reactPageModuleRootDirName(pageNode),
      type: 'directory',
      parentId: pageNode.parentId,
      path: reactPageModuleRootPath(pageNode),
      createdAt: now,
      updatedAt: now,
    };
    entries.set(root.id, { node: root });
    for (const entry of moduleEntries) {
      let parent = root;
      const directorySegments = entry.segments.slice(0, -1);
      const fileName = entry.segments[entry.segments.length - 1];
      if (!fileName) {
        continue;
      }
      const accumulated: string[] = [];
      for (const directoryName of directorySegments) {
        accumulated.push(directoryName);
        const dirId = reactPageModuleDirId(pageNode.id, accumulated.join('/'));
        const directory: FSNodeMetadata = {
          id: dirId,
          name: directoryName,
          type: 'directory',
          parentId: parent.id,
          path: `${parent.path}/${directoryName}`,
          createdAt: now,
          updatedAt: now,
        };
        entries.set(dirId, { node: directory });
        parent = directory;
      }
      const fileId = reactPageModuleFileId(pageNode.id, entry.key);
      entries.set(fileId, {
        node: {
          id: fileId,
          name: fileName,
          type: 'file',
          docType: REACT_PAGE_MODULE_DOC_TYPE,
          parentId: parent.id,
          path: `${parent.path}/${fileName}${DOC_TYPE_EXTENSIONS['react-page-module']}`,
          createdAt: now,
          updatedAt: now,
        },
        content: entry.source,
      });
    }
    const protection = await readWorkspaceProtection(this.maintenanceScope(projectId));
    if (protection['*'] || protection[pageNode.id])
      throw createLocalContentMissingError(pageNode.id);
    const cacheDerived = this.syncPersistence.cacheDerivedFilesAtomic;
    if (!cacheDerived)
      throw shellError(() => shellText('messages.theCurrentCacheDoesNotSupportSafeRecovery'));
    const result = await cacheDerived.call(this.syncPersistence, projectId, {
      expectedGeneration,
      ownerId: pageNode.id,
      expectedOwnerNode: pageNode,
      expectedOwnerState,
      entries: [...entries.values()].filter((entry) => !protection[entry.node.id]),
    });
    if (result.hydratedFileIds.length)
      this.notifyWorkspace(projectId, { changedFileIds: result.hydratedFileIds });
    return { changed: result.hydratedFileIds.length > 0, hydratedFileIds: result.hydratedFileIds };
  }
  private async buildWorkspaceUpsertOperation(
    projectId: string,
    node: FSNodeMetadata,
    content: FileContent,
    existingLink?: LocodeDraftLink,
    reactProjectOverride?: ReactPageProjectFiles,
  ): Promise<WorkspaceSyncOperation> {
    if (node.type !== 'file' || !isWorkspaceSyncedDocType(node.docType)) {
      throw shellError(() =>
        shellText('messages.workspaceSynchronizationDoesNotSupportThisFileTypeParameter', {
          value1: node.path,
        }),
      );
    }
    const now = new Date().toISOString();
    const state = await this.syncPersistence?.getFileSyncState(projectId, node.id);
    const remoteId = existingLink?.remoteId ?? state?.remoteId ?? node.remoteId ?? node.id;

    const topUnit = this.options.getTopUnit?.();
    const userCode = this.options.getUserCode?.();
    let draft: Record<string, unknown>;
    const publish = false;
    if (isDocumentDocType(node.docType)) {
      if (!node.docType)
        throw shellError(() => shellText('messages.theDocumentHasNoDoctypeAndCannotBeSaved'));
      const ontologyDocument = node.docType === 'ontology';
      if (ontologyDocument && typeof content === 'string') {
        try {
          const model: unknown = JSON.parse(content);
          if (
            isRecord(model) &&
            isRecord(model.version) &&
            Object.hasOwn(model.version, 'baseVersion')
          )
            content = applyEdits(
              content,
              modify(content, ['version', 'baseVersion'], undefined, {}),
            );
        } catch {
          // Keep incomplete raw edits for the existing save/synchronization error path.
        }
      } else if (ontologyDocument && isRecord(content)) {
        // 文件并发以 workspace contentRevision 为准；领域修订由服务端推进。
        content = {
          ...content,
          version: { ...(isRecord(content.version) ? content.version : {}) },
        };
        delete (content.version as Record<string, unknown>).baseVersion;
      }
      draft = {
        docId: remoteId,
        applicationId: this.options.applicationId,
        docType: node.docType,
        docName: node.name,
        docContent: typeof content === 'string' ? content : JSON.stringify(content),
        ...(node.docType === 'ontology' && node.remoteModuleId
          ? { moduleId: node.remoteModuleId }
          : {}),
      };
    } else if (node.docType === REACT_PAGE_DOC_TYPE) {
      const project =
        reactProjectOverride ?? (await this.collectReactPageProjectFiles(projectId, node, content));
      // Source files carry TSX, not the page's calling contract. Read the current
      // draft instead of replacing its metadata and data structure with empties.
      const hasRemoteDraft =
        existingLink?.remoteExists !== false &&
        (existingLink?.remoteExists === true ||
          existingLink?.syncStatus === 'synced' ||
          node.remoteNodeRevision);
      const previous = hasRemoteDraft
        ? await this.client.request<Record<string, unknown>>(`/page/info/draft/${remoteId}`)
        : {};
      const preserved = splitPageSchemaForDraft(mergeLocodePageDraftToSchema(previous));
      draft = {
        pageId: remoteId,
        pageName: getNodeName(node, project.source),
        applicationId: this.options.applicationId,
        ...(topUnit ? { topUnit } : {}),
        pageDefinition: buildReactPageDraftPageDefinition(project.source, {
          pageDefinition: preserved.pageDefinition,
          entry: project.entry,
          modules: project.modules,
        }),
        dataStructure: preserved.dataStructure,
        ...(userCode ? { lastUpdator: userCode } : {}),
        lastUpdateTime: now,
      } satisfies PageDraftPayload;
    } else if (isPageSchemaDocType(node.docType)) {
      const pageSchema = normalizePageSchemaForDraft(node.docType, content);
      const { pageDefinition, dataStructure } = splitPageSchemaForDraft(pageSchema);
      draft = {
        pageId: remoteId,
        pageName: getNodeName(node, content),
        applicationId: this.options.applicationId,
        ...(topUnit ? { topUnit } : {}),
        pageDefinition,
        dataStructure,
        ...(userCode ? { lastUpdator: userCode } : {}),
        lastUpdateTime: now,
      } satisfies PageDraftPayload;
    } else if (node.docType === 'api') {
      const gatewayDocument = isGatewayDocument(content)
        ? { ...applyGatewayMetaToDocument(content), id: remoteId }
        : undefined;
      let previousSchemaProps: Record<string, unknown> = {};
      const remoteExists =
        existingLink?.remoteExists !== false &&
        (hasRemoteDraft(existingLink) || Boolean(state?.remoteContentRevision));
      if (gatewayDocument && remoteExists) {
        const current = await this.client.request<Record<string, unknown>>(
          `/app/git/${encodeURIComponent(this.options.applicationId)}/object-current`,
          { query: { kind: 'api', sourceId: remoteId } },
        );
        const body = isRecord(current.body) ? current.body : undefined;
        if (
          current.kind !== 'api' ||
          current.sourceId !== remoteId ||
          body?.optApiId !== remoteId ||
          body.applicationId !== this.options.applicationId
        )
          throw shellError(() =>
            shellText('messages.theNativeApiIdentityDoesNotBelongToThisProject'),
          );
        if (body.schemaProps != null) {
          const props =
            typeof body.schemaProps === 'string' ? JSON.parse(body.schemaProps) : body.schemaProps;
          if (!isRecord(props))
            throw shellError(() => shellText('messages.invalidApiSchemapropsFormat'));
          previousSchemaProps = props;
        }
      }
      draft = {
        optApiId: remoteId,
        optName: getNodeName(node, content),
        applicationId: this.options.applicationId,
        ...(gatewayDocument?.meta?.moduleId ? { moduleId: gatewayDocument.meta.moduleId } : {}),
        ...(topUnit ? { topUnit } : {}),
        dataOptDescJson: gatewayDocument ? gatewayDocumentToBackendFlow(gatewayDocument) : content,
        ...(gatewayDocument
          ? {
              schemaProps: buildGatewaySchemaProps(gatewayDocument, previousSchemaProps),
              extProps: buildGatewayExtProps(gatewayDocument, {}),
            }
          : {}),
        routeUrl: gatewayDocument ? getGatewayRouteUrl(gatewayDocument) : '/',
        taskType: gatewayDocument?.meta?.taskType ?? 'G',
        ...(gatewayDocument?.meta?.taskCron ? { taskCron: gatewayDocument.meta.taskCron } : {}),
        ...(gatewayDocument?.meta?.requestBodyType
          ? { requestBodyType: gatewayDocument.meta.requestBodyType }
          : {}),
        ...(Object.prototype.hasOwnProperty.call(gatewayDocument?.meta ?? {}, 'optDesc') &&
        typeof gatewayDocument?.meta?.optDesc === 'string'
          ? { optDesc: gatewayDocument.meta.optDesc }
          : {}),
        ...(typeof gatewayDocument?.meta?.exitWhenError === 'boolean'
          ? { exitWhenError: gatewayDocument.meta.exitWhenError }
          : {}),
        ...(typeof gatewayDocument?.meta?.logLevel === 'number'
          ? { logLevel: gatewayDocument.meta.logLevel }
          : {}),
        ...(gatewayDocument?.meta?.apiTag ? { apiTag: gatewayDocument.meta.apiTag } : {}),
        ...(Object.prototype.hasOwnProperty.call(gatewayDocument?.meta ?? {}, 'fakeData') &&
        typeof gatewayDocument?.meta?.fakeData === 'string'
          ? { fakeData: gatewayDocument.meta.fakeData }
          : {}),
        ...(hasRemoteDraft(existingLink)
          ? {}
          : {
              ...(userCode ? { creator: userCode } : {}),
              createTime: existingLink?.createdAt ?? now,
            }),
        ...(userCode ? { lastUpdator: userCode } : {}),
        lastUpdateTime: now,
      } satisfies OptApiDraftPayload;
    } else {
      const flowDocument = bindWorkflowFlowSaveIntent(content, {
        id: remoteId,
      }) as unknown as FlowDocumentSchema;
      if (typeof flowDocument.attrs.moduleId !== 'string' || !flowDocument.attrs.moduleId.trim())
        throw shellError(() =>
          shellText(
            'messages.flowModuleRequiredAttrsModuleidAutosaveRequiresTheActualBusinessOwner',
          ),
        );
      draft = {
        ...stripUndefined(extractFlowAttrs(flowDocument) as Record<string, unknown>),
        flowCode: remoteId,
        flowName: flowDocument.name,
        applicationId: this.options.applicationId,
        moduleId: String(flowDocument?.attrs?.moduleId ?? ''),
        ...(topUnit ? { topUnit } : {}),
        flowJsonDesc: flowDocumentToBackendFormat(flowDocument),
        ...(hasRemoteDraft(existingLink)
          ? {}
          : {
              ...(userCode ? { creator: userCode } : {}),
              createTime: existingLink?.createdAt ?? now,
            }),
        ...(userCode ? { lastUpdator: userCode } : {}),
        lastUpdateTime: now,
      } satisfies FlowDraftPayload;
    }
    if (node.docType === 'api' || node.docType === 'flow') {
      const module = await this.syncPersistence.getWorkspaceMeta<{ from: string; to: string }>(
        projectId,
        `workspace-sync:module:${node.id}`,
      );
      if (module && String(draft.moduleId ?? '') === module.from) draft.moduleId = module.to;
    }
    return {
      kind: 'upsert',
      nodeId: node.id,
      remoteId,
      docType: node.docType,
      ...(state?.remoteNodeRevision ? { expectedNodeRevision: state.remoteNodeRevision } : {}),
      ...(state?.remoteContentRevision
        ? { expectedContentRevision: state.remoteContentRevision }
        : {}),
      node: fsNodeToWorkspaceManifestNode(node, {
        remoteId,
        ...(state?.remoteNodeRevision ? { nodeRevision: state.remoteNodeRevision } : {}),
        ...(state?.remoteContentRevision ? { contentRevision: state.remoteContentRevision } : {}),
      }),
      draft,
      publish,
    };
  }
  private assertWorkspaceSnapshotReady(projectId: string): void {
    if (this.workspaceGenerationSnapshotRequiredProjects.has(projectId))
      throw Object.assign(
        shellError(() =>
          shellText(
            'messages.theProjectTreeHasNotInitializedForTheCurrentGenerationCompleteRefreshing',
          ),
        ),
        {
          code: 'PROJECT_GENERATION_NOT_READY',
        },
      );
  }

  private writableWorkspaceGeneration(projectId: string, outbox: WorkspaceSyncOutbox): string {
    this.assertWorkspaceSnapshotReady(projectId);
    return outbox.getGeneration();
  }

  /** Read-side caching uses the durable epoch independently of pending write recovery. */
  private async readDurableProjectGeneration(projectId: string): Promise<string> {
    const generation = await this.syncPersistence.getWorkspaceMeta<unknown>(
      projectId,
      'workspace-sync:generation',
    );
    if (!isProjectCounter(generation))
      throw Object.assign(
        shellError(() => shellText('messages.recoveryGenerationRequired')),
        { code: 'PROJECT_GENERATION_REQUIRED' },
      );
    return generation;
  }

  async captureReadyProjectGeneration(projectId: string): Promise<string> {
    if (this.disposed) throw new DOMException('Workspace adapter disposed', 'AbortError');
    await this.initialize(projectId);
    if (this.disposed) throw new DOMException('Workspace adapter disposed', 'AbortError');
    await this.ensureWorkspaceSyncReady(projectId);
    if (this.disposed) throw new DOMException('Workspace adapter disposed', 'AbortError');
    const bootstrapError = this.workspaceSyncBootstrapErrorByProject.get(projectId);
    if (
      bootstrapError &&
      !(await this.ensureWorkspaceSyncOutbox(projectId)).getEstablishedGeneration()
    )
      throw new Error(bootstrapError);
    return this.captureProjectGeneration(projectId);
  }

  captureProjectGeneration(projectId: string): string {
    assertWorkspaceWritable(this.maintenanceScope(projectId), '*');
    const outbox = this.workspaceSyncOutboxByProject.get(projectId);
    if (!outbox)
      throw Object.assign(
        shellError(() =>
          shellText('messages.theProjectVersionContextIsNotLoadedReopenTheWorkspace'),
        ),
        {
          code: 'PROJECT_GENERATION_REQUIRED',
        },
      );
    return this.writableWorkspaceGeneration(projectId, outbox);
  }

  async withProjectReplacement<T>(
    projectId: string,
    expectedGeneration: string,
    action: () => Promise<T>,
    onReplaced: () => Promise<void>,
    options?: { signal?: AbortSignal | undefined },
  ): Promise<T> {
    if (this.captureProjectGeneration(projectId) !== expectedGeneration)
      throw shellError(() =>
        shellText('messages.theProjectGenerationDoesNotMatchTheFrozenPlanRunPreflightAgain'),
      );
    await this.workspacePullByProject.get(projectId)?.catch(() => undefined);
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    // Existing sends finish before taking the maintenance lock (the same lock
    // order as recovery); new saves and edits are frozen by the wildcard marker.
    return outbox.recover(() =>
      withWorkspaceMaintenance(
        this.maintenanceScope(projectId),
        ['*'],
        async () => {
          if (outbox.getGeneration() !== expectedGeneration)
            throw shellError(() =>
              shellText('messages.theProjectGenerationDoesNotMatchTheFrozenPlanRunPreflightAgain'),
            );
          const protectedFiles = await this.reconciliationProtection(projectId);
          const records = await readOutboxMetadata(this.syncPersistence, projectId);
          if (records.length || Object.keys(protectedFiles).length)
            throw shellError(() =>
              shellText('messages.theWorkspaceIsNotCleanParameter', {
                value1:
                  Object.values(protectedFiles)[0] ??
                  shellText('messages.aSynchronizationOperationIsUnfinished'),
              }),
            );
          const expectedRevision = await this.syncPersistence.getWorkspaceMeta<string>(
            projectId,
            'workspace-sync:project-revision',
          );
          let started = false;
          try {
            if (options?.signal?.aborted)
              throw new DOMException(
                'Workspace operation cancelled before acceptance',
                'AbortError',
              );
            started = true;
            const result = await action();
            if (!isRecord(result))
              throw shellError(() =>
                shellText('messages.theProjectOperationReceiptIsInvalidCheckTheOriginalOperation'),
              );
            if (result.dbApplied !== true) {
              if (result.state === 'FAILED' && result.dbApplied === false) return result;
              throw shellError(() =>
                shellText(
                  'messages.theProjectOperationDatabaseResultIsUnconfirmedCheckTheOriginalOperation',
                ),
              );
            }
            const generation = result.generation;
            if (result.changed === false) {
              if (!isUnchangedProjectVersionReceipt(result, expectedGeneration, expectedRevision))
                throw shellError(() =>
                  shellText(
                    'messages.theUnchangedProjectReceiptDoesNotMatchTheFrozenCountersCheckThe',
                  ),
                );
              // No native content or epoch changed. Preserve clean tabs and cache,
              // and release the real maintenance guard without adopting a new epoch.
              return result;
            }
            if (isProjectImportDesignReceipt(result, expectedGeneration, expectedRevision)) {
              const snapshot = await this.workspaceSyncClient.getSnapshot();
              if (
                snapshot.generation !== expectedGeneration ||
                snapshot.projectRevision !== result.appliedRevision
              )
                throw shellError(() =>
                  shellText('messages.theProjectChangedAgainAfterTheOperationReloadTheWorkspace'),
                );
              const applied = await this.applyWorkspaceSyncSnapshot(projectId, snapshot, {
                notify: false,
              });
              if (!applied)
                throw shellError(() =>
                  shellText('messages.projectTreeReplacementFailedReloadTheWorkspace'),
                );
              await onReplaced();
              outbox.adoptRecoveryRevision(snapshot.revision);
              this.notifyWorkspace(projectId, { recycleChanged: true });
              return result;
            }
            if (!isProjectCounter(generation) || BigInt(generation) <= BigInt(expectedGeneration))
              throw shellError(() =>
                shellText(
                  'messages.theProjectOperationHasNoCommittedGenerationCheckTheOriginalOperation',
                ),
              );
            // This read follows the original committed receipt. It never changes
            // the generation used by the POST or adopts an unrelated later epoch.
            const snapshot = await this.workspaceSyncClient.getSnapshot();
            if (snapshot.generation !== generation)
              throw shellError(() =>
                shellText('messages.theProjectChangedAgainAfterTheOperationReloadTheWorkspace'),
              );
            const applied = await this.applyWorkspaceSyncSnapshot(projectId, snapshot, {
              replaceGeneration: { expectedGeneration },
              notify: false,
            });
            if (!applied)
              throw shellError(() =>
                shellText('messages.projectTreeReplacementFailedReloadTheWorkspace'),
              );
            await onReplaced();
            outbox.adoptReplacementGeneration(expectedGeneration, generation, snapshot.revision);
            this.notifyWorkspace(projectId, { recycleChanged: true });
            return result;
          } catch (error) {
            if (started) {
              // A lost response can hide a committed import. Preserve the original
              // pending operation and freeze this editor until its receipt is checked.
              try {
                outbox.rejectGeneration('PROJECT_GENERATION_CHANGED');
              } catch {
                /* report original error */
              }
            }
            throw error;
          }
        },
        options,
      ),
    );
  }
  private async queueWorkspaceOperations(
    projectId: string,
    operations: WorkspaceSyncOperation[],
    localRevisions: Record<string, number>,
  ): Promise<boolean> {
    if (operations.length === 0) return true;
    await Promise.all(
      [...new Set([...Object.keys(localRevisions), ...operations.map((item) => item.nodeId)])].map(
        (fileId) => this.assertMetadataAliasWritable(projectId, fileId),
      ),
    );
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    const clientId = await this.getWorkspaceSyncClientId(projectId);
    const aggregateIds = [...new Set(Object.keys(localRevisions))];
    const operationId = this.createWorkspaceOperationId();
    const transactionId = this.createWorkspaceOperationId();
    const command: WorkspaceSyncCommitCommand = {
      operationId,
      transactionId,
      clientId,
      baseRevision: outbox.getRevision(),
      expectedGeneration: this.writableWorkspaceGeneration(projectId, outbox),
      operations,
    };
    const now = this.nextWorkspaceOperationTimestamp();
    const record: WorkspaceOutboxRecord = {
      id: operationId,
      projectId,
      transactionId,
      aggregateIds,
      state: 'pending',
      expectedGeneration: command.expectedGeneration,
      payload: command,
      localRevisions,
      attempts: 0,
      nextAttemptAt: now,
      createdAt: now,
      updatedAt: now,
    };
    const guarded = this.syncPersistence.putOutboxRecordIfCurrent;
    if (guarded && !(await guarded.call(this.syncPersistence, projectId, record))) return false;
    await outbox.enqueue(record, Boolean(guarded));
    this.broadcastWorkspaceChange(projectId, 'local', undefined, false, aggregateIds);
    return true;
  }
  private async prepareWorkspaceOperations(
    projectId: string,
    operations: WorkspaceSyncOperation[],
    localRevisions: Record<string, number>,
  ): Promise<WorkspaceOutboxRecord> {
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    const operationId = this.createWorkspaceOperationId();
    const transactionId = this.createWorkspaceOperationId();
    const command: WorkspaceSyncCommitCommand = {
      operationId,
      transactionId,
      clientId: await this.getWorkspaceSyncClientId(projectId),
      baseRevision: outbox.getRevision(),
      expectedGeneration: this.writableWorkspaceGeneration(projectId, outbox),
      operations,
    };
    const now = this.nextWorkspaceOperationTimestamp();
    const record: WorkspaceOutboxRecord = {
      id: operationId,
      projectId,
      transactionId,
      aggregateIds: [...new Set(Object.keys(localRevisions))],
      state: 'preparing',
      expectedGeneration: command.expectedGeneration,
      payload: command,
      localRevisions,
      attempts: 0,
      nextAttemptAt: now,
      createdAt: now,
      updatedAt: now,
    };
    await this.syncPersistence!.putOutboxRecord(projectId, record);
    return record;
  }
  private async activatePreparedWorkspaceOperation(
    projectId: string,
    record: WorkspaceOutboxRecord,
  ): Promise<void> {
    await (
      await this.ensureWorkspaceSyncOutbox(projectId)
    ).enqueue({
      ...record,
      state: 'pending',
      nextAttemptAt: Date.now(),
      updatedAt: Date.now(),
    });
    this.broadcastWorkspaceChange(projectId, 'local', undefined, false, record.aggregateIds);
  }
  private async recoverPreparingWorkspaceOperations(
    projectId: string,
    outbox: WorkspaceSyncOutbox,
    signal: AbortSignal,
  ): Promise<void> {
    await outbox.recover(
      async () => {
        signal.throwIfAborted();
        const records = await readOutboxMetadata(this.syncPersistence!, projectId);
        for (const metadata of records.filter((candidate) => candidate.state === 'preparing')) {
          const record = await readOutboxRecord(this.syncPersistence!, projectId, metadata.id);
          signal.throwIfAborted();
          if (!record || record.state !== 'preparing') continue;
          const command = record.payload as WorkspaceSyncCommitCommand;
          if (
            !isProjectCounter(record.expectedGeneration) ||
            !isProjectCounter(command.expectedGeneration)
          )
            outbox.rejectGeneration('PROJECT_GENERATION_REQUIRED');
          if (
            record.expectedGeneration !== command.expectedGeneration ||
            command.expectedGeneration !== outbox.getGeneration()
          )
            outbox.rejectGeneration('PROJECT_GENERATION_CHANGED');
          const deleteOnly = command.operations.every((operation) => operation.kind === 'delete');
          const localNodes = await Promise.all(
            (deleteOnly
              ? command.operations.map((operation) => operation.nodeId)
              : record.aggregateIds
            ).map((fileId) => this.baseVfs.getNode(projectId, fileId)),
          );
          const mutationCompleted = deleteOnly
            ? localNodes.every((node) => !node)
            : await this.hasPreparingLocalRevisions(projectId, record);
          signal.throwIfAborted();
          if (!mutationCompleted) {
            await this.syncPersistence!.deleteOutboxRecord(projectId, record.id);
            continue;
          }
          await outbox.enqueue({
            ...record,
            state: 'pending',
            nextAttemptAt: Date.now(),
            updatedAt: Date.now(),
          });
        }
      },
      { resumeSchedule: false },
    );
  }
  private async recoverUnqueuedLocalWorkspaceChanges(
    projectId: string,
    resumeSchedule = false,
  ): Promise<void> {
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    // Match the commit path's lock order: outbox before file tree. A pending
    // predecessor cannot start sending while we build a newer local operation.
    await outbox.recover(
      () =>
        runSharedFileTreeExclusive(this.options.applicationId, () =>
          this.recoverUnqueuedLocalWorkspaceChangesUnlocked(projectId),
        ),
      { resumeSchedule },
    );
  }
  private async recoverUnqueuedLocalWorkspaceChangesUnlocked(projectId: string): Promise<void> {
    const [snapshot, states, records, links, conflicts] = await Promise.all([
      this.getSnapshot(projectId),
      this.syncPersistence!.listFileSyncStates(projectId),
      readOutboxMetadata(this.syncPersistence!, projectId),
      this.listDraftLinks(projectId).catch(() => []),
      readConflictMetadata(this.syncPersistence, projectId),
    ]);
    // Even an older sending/retry task owns its original ID and payload until acknowledged.
    const queuedRevisionById = new Map<string, number>();
    for (const record of records) {
      for (const id of record.aggregateIds) {
        queuedRevisionById.set(
          id,
          Math.max(queuedRevisionById.get(id) ?? 0, record.localRevisions[id] ?? 0),
        );
      }
    }
    const blockedIds = new Set([
      ...records
        .filter((record) => record.attempts > 0 || record.state !== 'pending')
        .flatMap((record) => record.aggregateIds),
      ...conflicts.map((conflict) => conflict.fileId),
    ]);
    const stateById = new Map(states.map((state) => [state.fileId, state]));
    const linkById = new Map(links.map((link) => [link.fileId, link]));
    const candidates = snapshot.nodes
      .filter((node) => {
        if (isLocalOnlyNode(node)) return false;
        const state = stateById.get(node.id);
        if (blockedIds.has(node.id)) return false;
        if ((queuedRevisionById.get(node.id) ?? 0) >= (state?.localRevision ?? 1)) return false;
        if (state?.status === 'recovery' || state?.status === 'conflict') return false;
        if (state && !['local-only', 'pending', 'syncing'].includes(state.status)) return false;
        if (!hasWorkspaceRecoveryBaseline(node, state)) return false;
        if (node.type === 'directory') return true;
        return (
          isWorkspaceSyncedDocType(node.docType) && linkById.get(node.id)?.visibility !== 'recovery'
        );
      })
      .sort((left, right) => left.path.split('/').length - right.path.split('/').length);
    if (candidates.length === 0) return;
    const operations: WorkspaceSyncOperation[] = [];
    const localRevisions: Record<string, number> = {};
    for (let node of candidates) {
      const existingState = stateById.get(node.id);
      let localRevision = Math.max(1, existingState?.localRevision ?? 0);
      // Snapshot metadata and sync state must refer to the same local mutation.
      if (node.localRevision !== undefined && node.localRevision !== existingState?.localRevision)
        continue;
      if (node.type === 'directory' || existingState?.pendingChange === 'metadata') {
        if (!existingState)
          await this.syncPersistence!.putFileSyncState(projectId, {
            fileId: node.id,
            status: 'pending',
            pendingChange: 'metadata',
            localRevision,
            updatedAt: Date.now(),
          });
        operations.push({
          kind: 'metadata',
          nodeId: node.id,
          ...(existingState?.remoteNodeRevision
            ? { expectedNodeRevision: existingState.remoteNodeRevision }
            : {}),
          ...(existingState?.remoteContentRevision
            ? { expectedContentRevision: existingState.remoteContentRevision }
            : {}),
          node: fsNodeToWorkspaceManifestNode(node, {
            ...(existingState?.remoteId ? { remoteId: existingState.remoteId } : {}),
            ...(existingState?.remoteNodeRevision
              ? { nodeRevision: existingState.remoteNodeRevision }
              : {}),
            ...(existingState?.remoteContentRevision
              ? { contentRevision: existingState.remoteContentRevision }
              : {}),
          }),
        });
        localRevisions[node.id] = localRevision;
        continue;
      }
      if (!isWorkspaceSyncedDocType(node.docType)) continue;
      if (node.contentCached === false) continue;
      const versioned = await this.syncPersistence!.readFileVersioned(projectId, node.id).catch(
        (error: unknown) => {
          if (
            error instanceof Error &&
            ((error as Error & { code?: string }).code === 'FILE_CONTENT_MISSING' ||
              error.message === `File content not found: ${node.id}`)
          )
            return undefined;
          throw error;
        },
      );
      const content = versioned?.content;
      if (content === undefined) continue;
      if (versioned) {
        node = versioned.node;
        localRevision = versioned.localRevision;
      }
      if (!isWorkspaceSyncedDocType(node.docType)) continue;
      const currentState = await this.syncPersistence!.getFileSyncState(projectId, node.id);
      if (
        currentState &&
        (currentState.localRevision !== localRevision ||
          !['local-only', 'pending', 'syncing'].includes(currentState.status))
      )
        continue;
      const existingLink = linkById.get(node.id);
      const link: LocodeDraftLink = {
        ...(existingLink ?? {
          projectId,
          fileId: node.id,
          docType: node.docType,
          remoteId: node.remoteId ?? existingState?.remoteId ?? node.id,
        }),
        remoteId: existingState?.remoteId ?? node.remoteId ?? existingLink?.remoteId ?? node.id,
        syncStatus: 'pending',
        updatedAt: new Date().toISOString(),
      };
      await this.saveDraftLink(link);
      if (!currentState)
        await this.syncPersistence!.putFileSyncState(projectId, {
          fileId: node.id,
          docType: node.docType,
          remoteId: link.remoteId,
          status: 'pending',
          pendingChange: 'content',
          localRevision,
          updatedAt: Date.now(),
        });
      operations.push(await this.buildWorkspaceUpsertOperation(projectId, node, content, link));
      localRevisions[node.id] = localRevision;
    }
    for (let index = 0; index < operations.length; index += 20) {
      // A foreground save may have queued a newer version while recovery built
      // payloads. Never append an older write after it or acknowledge its revision.
      const latestRecords = await readOutboxMetadata(this.syncPersistence!, projectId);
      const batch: WorkspaceSyncOperation[] = [];
      for (const operation of operations.slice(index, index + 20)) {
        const id = operation.nodeId;
        const current = await this.syncPersistence!.getFileSyncState(projectId, id);
        if (
          !current ||
          current.localRevision !== localRevisions[id] ||
          !['local-only', 'pending', 'syncing'].includes(current.status) ||
          latestRecords.some(
            (record) =>
              record.aggregateIds.includes(id) &&
              (record.attempts > 0 ||
                record.state !== 'pending' ||
                (record.localRevisions[id] ?? 0) >= localRevisions[id]!),
          )
        )
          continue;
        batch.push(operation);
      }
      const queued = await this.queueWorkspaceOperations(
        projectId,
        batch,
        Object.fromEntries(
          batch.map((operation) => [operation.nodeId, localRevisions[operation.nodeId] ?? 1]),
        ),
      );
      if (!queued) {
        // One concurrently edited node must not strand the other normalized
        // siblings. Each fallback still has the same atomic revision guard.
        for (const operation of batch) {
          await this.queueWorkspaceOperations(projectId, [operation], {
            [operation.nodeId]: localRevisions[operation.nodeId]!,
          });
        }
      }
    }
  }
  private async hasPreparingLocalRevisions(
    projectId: string,
    record: WorkspaceOutboxRecord,
  ): Promise<boolean> {
    for (const [fileId, revision] of Object.entries(record.localRevisions)) {
      const state = await this.syncPersistence!.getFileSyncState(projectId, fileId);
      if (!state || state.localRevision < revision) return false;
    }
    return true;
  }
  private async getWorkspaceSyncClientId(projectId: string): Promise<string> {
    const existing = await this.syncPersistence!.getWorkspaceMeta<string>(
      projectId,
      'workspace-sync:client-id',
    );
    if (existing) return existing;
    const clientId = this.createWorkspaceOperationId();
    await this.syncPersistence!.putWorkspaceMeta(projectId, {
      key: 'workspace-sync:client-id',
      value: clientId,
      updatedAt: Date.now(),
    });
    return clientId;
  }
  private createWorkspaceOperationId(): string {
    return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
  private async readGatewayDocument(
    projectId: string,
    fileId: string,
  ): Promise<GatewayDocumentSchema> {
    const content = await this.baseVfs.readFile(projectId, fileId);
    if (isGatewayDocument(content)) {
      return content;
    }
    throw shellError(() =>
      shellText('messages.fileParameterIsNotAGatewayDocument', { value1: fileId }),
    );
  }
  private extractQuery(request: Record<string, unknown>): Record<string, unknown> {
    return isRecord(request.query) ? request.query : {};
  }
  private withDebugTargetNode(
    query: Record<string, unknown>,
    runTargetNodeId: string | undefined,
  ): Record<string, unknown> {
    if (!runTargetNodeId) {
      return query;
    }
    return {
      ...query,
      debugId: runTargetNodeId,
    };
  }
  private extractBody(request: Record<string, unknown>): unknown {
    if (Object.prototype.hasOwnProperty.call(request, 'body')) {
      return request.body;
    }
    return request;
  }
}
