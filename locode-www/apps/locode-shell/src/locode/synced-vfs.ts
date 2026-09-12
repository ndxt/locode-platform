import {
  UNCLASSIFIED_ROOT_ID,
  isUnclassifiedNode,
  projectUnclassifiedFiles,
} from './unclassified-files';
import {
  readOutboxMetadata,
  readOutboxRecord,
  readConflictMetadata,
  readConflictRecord,
} from '@shenbi/editor-core';
import { draftDigest, normalizeDraftDigest, draftDigestMigration } from './draft-digest';
import {
  FILE_TYPE_EXTENSIONS,
  IndexedDBFileSystemAdapter,
  hasWorkspaceSyncPersistence,
  isPageSchemaFileType,
  type CopyNodeOptions,
  type CopyNodeResult,
  type CreateDirectoryOptions,
  type CreateFileOptions,
  type DeleteNodesResult,
  type FileContent,
  type FileType,
  type PageSchemaFileType,
  type FSNodeMetadata,
  type RecycleFileMetadata,
  type RecycleFileTarget,
  type RemoteOrphanBatchFailure,
  type RemoteOrphanBatchResult,
  type RemoteOrphanDraftMetadata,
  type RemoteOrphanScanError,
  type RemoteOrphanScanResult,
  type SharedFileTreeDiffItem,
  type SharedFileTreeInspectionResult,
  type SharedFileTreeSyncMode,
  type SharedFileTreeSyncResult,
  type VirtualFileSystemAdapter,
  type VersionedFileContent,
  type WorkspaceAtomicWriteOptions,
  type WorkspaceChangeNotification,
  type WorkspaceConflictRecord,
  type WorkspaceFileSyncState,
  type WorkspaceOutboxRecord,
  type WorkspaceRemoteMetadataEntry,
  type WorkspaceSearchQuery,
  type WorkspaceSearchResult,
  type WorkspaceSyncDetails,
  type WorkspaceSyncPersistenceCapability,
  type WorkspaceSyncSummary,
} from '@shenbi/editor-core';
import {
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
  getFlowSaveBlockReason,
  type FlowDocumentSchema,
} from '@shenbi/editor-plugin-workflow';
import type {
  PluginDebugCommandRequest,
  PluginDebugSessionStartOptions,
  PluginDebugSessionState,
} from '@shenbi/editor-plugin-api';
import type { PageSchema } from '@shenbi/schema';
import { LocodeApiClient, LocodeApiError } from './client';
import { splitPageSchemaForDraft } from './page-draft-payload';
import {
  listLocodeDraftLinks,
  listLocodeDraftLinkMetadata,
  type LocodeDraftLinkMetadata,
  loadLocodeDraftLink,
  removeLocodeDraftLink,
  removeLocodeDraftLinks,
  saveLocodeDraftLink,
  saveLocodeDraftLinks,
  type LocodeDraftLink,
} from './draft-link-store';
import { isLocodeDatabaseSnapshotFileName } from './database-draft-bindings';
import { mergeLocodePageDraftToSchema } from './runtime-api';
import { WorkspaceSyncOutbox } from './workspace-sync-outbox';
import {
  LocodeWorkspaceSyncClient,
  fsNodeToWorkspaceManifestNode,
  type WorkspaceSyncCommitCommand,
  type WorkspaceSyncCommitResponse,
  type WorkspaceSyncChange,
  type WorkspaceSyncManifestNode,
  type WorkspaceSyncOperation,
  type WorkspaceSyncSnapshotResponse,
} from './workspace-sync-protocol';
import {
  buildReactPageDraftPageDefinition,
  extractReactPageProjectFromDraft,
  extractReactPageSourceFromDraft,
  isReactPageDraft,
  REACT_PAGE_FILE_TYPE,
} from './react-page-draft';

interface LocodeSyncedVfsOptions {
  applicationId: string;
  baseVfs?: VirtualFileSystemAdapter | undefined;
  client?: LocodeApiClient | undefined;
  getTopUnit?: (() => string | undefined) | undefined;
  getUserCode?: (() => string | undefined) | undefined;
  /** Stable tenant/user isolation key for local IndexedDB caches. */
  scopeKey?: string | undefined;
  /** Enable the local-first workspace protocol. Falls back to V1 when the server is older. */
  workspaceSyncV2?: boolean | undefined;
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

type SharedFileTreeFileType = Extract<
  FileType,
  'page' | 'mobile' | 'api' | 'flow' | 'react-page' | 'md' | 'db' | 'document'
>;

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
  id: string;
  type: 'file';
  fileType: SharedFileTreeFileType;
  docType?: string | undefined;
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
  fileType?: SharedFileTreeFileType | undefined;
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
  fileType: SharedFileTreeFileType;
  docType?: string | undefined;
  createdAt?: number | undefined;
  lastUpdateTime?: string | undefined;
  updatedAt?: number | undefined;
  raw: Record<string, unknown>;
}

interface RemoteOrphanScanCache {
  result: RemoteOrphanScanResult;
  refs: Map<string, RemoteDraftRef>;
}

interface HydrateResult {
  manifest: SharedFileTreeManifest;
  changed: boolean;
  localChanged: boolean;
  manifestChanged: boolean;
  hydratedFileIds: string[];
  skippedFileIds: string[];
}

export interface LocodeRemoteFileTreeRefreshResult {
  changed: boolean;
  changedFileIds: string[];
  /** Authoritative workspace revision observed after the pull. */
  workspaceRevision?: string | undefined;
}

interface LoadedSharedFileContent {
  fileType: SharedFileTreeFileType;
  docType?: string | undefined;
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

interface LocalSharedFileTreeInspectionNodes {
  nodes: SharedFileTreeDiffItem[];
  skippedLocal: SharedFileTreeDiffItem[];
}

interface RemoteDraftVersion {
  lastUpdateTime?: string | undefined;
  remoteUpdatedAt?: number | undefined;
}

type LocalSharedFileContentState = 'clean' | 'dirty' | 'missing';

const LOCAL_CONTENT_MISSING_ERROR_CODE = 'LOCAL_CONTENT_MISSING';
const AGENT_WRITE_CONFLICT_ERROR_CODE = 'AGENT_WRITE_CONFLICT';

function createLocalContentMissingError(fileId: string): Error & { code: string } {
  const error = new Error(`本地文件内容已丢失，无法保留本地版本: ${fileId}`) as Error & {
    code: string;
  };
  error.code = LOCAL_CONTENT_MISSING_ERROR_CODE;
  return error;
}

function workspaceRevisionConflict(
  fileId: string,
  expectedRevision: number,
  currentRevision: number,
): Error & { code: string } {
  const error = new Error(
    `文件已被其他操作修改，拒绝覆盖: ${fileId}（期望版本 ${expectedRevision}，当前版本 ${currentRevision}）`,
  ) as Error & { code: string };
  error.code = AGENT_WRITE_CONFLICT_ERROR_CODE;
  return error;
}

const RECYCLE_PAGE_SIZE = 500;
const REMOTE_DRAFT_PAGE_SIZE = 500;
const SHARED_FILE_TREE_HYDRATE_TTL_MS = 1000;
const AGENT_RUNTIME_ROOT_PATH = '/.agent-runtime';
const SYNCED_VFS_DEBUG_STORAGE_KEY = 'locode.debug.syncedVfs';
const REACT_PAGE_MODULE_FILE_TYPE = 'react-page-module';
const REACT_PAGE_MODULE_ROOT_SUFFIX = '.modules';
const REACT_PAGE_MODULE_DIR_ID_PREFIX = 'react-page-module-dir';
const REACT_PAGE_MODULE_FILE_ID_PREFIX = 'react-page-module';

let syncedVfsAdapterDebugSeq = 0;
let syncedVfsFileModuleReadSeq = 0;
let syncedVfsFileModuleWriteSeq = 0;
let syncedVfsDeleteBatchSeq = 0;

interface SharedFileTreeManifestCacheEntry {
  value?: unknown;
  fetchedAt?: number | undefined;
  promise?: Promise<unknown> | undefined;
}

interface SharedRecycleRemoteIdsCacheEntry {
  value?: Set<string> | undefined;
  fetchedAt?: number | undefined;
  promise?: Promise<Set<string>> | undefined;
}

interface SharedRecycleRowsCacheEntry {
  value?: Record<string, unknown>[] | undefined;
  fetchedAt?: number | undefined;
  promise?: Promise<Record<string, unknown>[]> | undefined;
}

const sharedFileTreeManifestCacheByApplicationId = new Map<
  string,
  SharedFileTreeManifestCacheEntry
>();
const sharedRecycleRemoteIdsCacheByApplicationId = new Map<
  string,
  SharedRecycleRemoteIdsCacheEntry
>();
const sharedRecycleRowsCacheByApplicationIdAndPath = new Map<string, SharedRecycleRowsCacheEntry>();
const sharedFileTreeMutationQueueByApplicationId = new Map<string, Promise<void>>();
const sharedFileTreeInitializationByProject = new Map<string, Promise<void>>();
const WORKSPACE_COMMIT_OPERATION_BATCH_SIZE = 50;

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

async function mapWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let nextIndex = 0;
  const workers = Array.from(
    { length: Math.min(Math.max(1, concurrency), items.length) },
    async () => {
      while (nextIndex < items.length) {
        const item = items[nextIndex];
        nextIndex += 1;
        if (item !== undefined) {
          await worker(item);
        }
      }
    },
  );
  await Promise.all(workers);
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}

export function __resetLocodeSyncedVfsCachesForTests(): void {
  sharedFileTreeManifestCacheByApplicationId.clear();
  sharedRecycleRemoteIdsCacheByApplicationId.clear();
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
  options?: { stack?: boolean },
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
  return `${REACT_PAGE_MODULE_DIR_ID_PREFIX}:${pageId}:${encodeReactPageModuleIdSegment(
    relativeDirPath,
  )}`;
}

function reactPageModuleFileId(pageId: string, moduleKey: string): string {
  return `${REACT_PAGE_MODULE_FILE_ID_PREFIX}:${pageId}:${encodeReactPageModuleIdSegment(
    moduleKey,
  )}`;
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

function isAgentRuntimeNode(node: Pick<FSNodeMetadata, 'name' | 'path'> | undefined): boolean {
  return Boolean(node && (node.name === '.agent-runtime' || isAgentRuntimePath(node.path)));
}

function areOnlyAgentRuntimeNodes(nodes: FSNodeMetadata[]): boolean {
  return nodes.length > 0 && nodes.every(isAgentRuntimeNode);
}

function getDraftDigest(node: FSNodeMetadata, content: FileContent): string {
  return draftDigest(
    JSON.stringify({
      fileType: node.fileType,
      name: getNodeName(node, content),
      content,
    }),
  );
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
  fileType: FileType | undefined,
  content: FileContent,
): PageSchema {
  const pageSchema = content as PageSchema;
  if (fileType !== 'mobile' || pageSchema.surface === 'mobile') {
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

function parseOptionalJsonRecord(value: unknown): Record<string, unknown> | undefined {
  if (isRecord(value)) {
    return value;
  }
  if (typeof value !== 'string' || !value.trim()) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function hasSwaggerDocument(extProps: unknown): boolean {
  const parsed = parseOptionalJsonRecord(extProps);
  const swagger = parseOptionalJsonRecord(parsed?.swagger);
  return swagger?.openapi === '3.0.3' || isRecord(swagger?.spec);
}

function hasOwnKey(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function extractPageDraftTests(draft: unknown): unknown[] | undefined {
  if (!isRecord(draft)) {
    return undefined;
  }
  const candidates = [
    parseOptionalJsonRecord(draft.dataStructure),
    parseOptionalJsonRecord(draft.structure),
    parseOptionalJsonRecord(parseOptionalJsonRecord(draft.dataStructure)?.structure),
    parseOptionalJsonRecord(parseOptionalJsonRecord(draft.structure)?.structure),
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate?.tests)) {
      return candidate.tests;
    }
  }
  return undefined;
}

function applyTestsToPageDataStructure(
  dataStructure: Record<string, unknown>,
  tests: unknown[] | undefined,
): Record<string, unknown> {
  if (!tests) {
    return dataStructure;
  }
  const nestedStructure = parseOptionalJsonRecord(dataStructure.structure);
  if (nestedStructure) {
    return {
      ...dataStructure,
      structure: {
        ...nestedStructure,
        tests,
      },
    };
  }
  return {
    ...dataStructure,
    tests,
  };
}

function extractApiDraftTests(draft: unknown): unknown[] | undefined {
  if (!isRecord(draft)) {
    return undefined;
  }
  const schemaProps = parseOptionalJsonRecord(draft.schemaProps);
  const document = parseOptionalJsonRecord(schemaProps?.gatewayEditorDocument);
  return Array.isArray(document?.tests) ? document.tests : undefined;
}

function applyTestsToGatewaySchemaProps(
  schemaProps: Record<string, unknown>,
  tests: unknown[] | undefined,
): Record<string, unknown> {
  if (!tests) {
    return schemaProps;
  }
  const document = parseOptionalJsonRecord(schemaProps.gatewayEditorDocument) ?? {};
  return {
    ...schemaProps,
    gatewayEditorDocument: {
      ...document,
      tests,
    },
  };
}

function isDocumentFileType(fileType: FileType | undefined): boolean {
  return fileType === 'md' || fileType === 'db' || fileType === 'document';
}
function documentTypeForFile(fileType: FileType | undefined): string | undefined {
  return fileType === 'md' ? 'requirement' : fileType === 'db' ? 'tableDesign' : undefined;
}

function isSharedFileType(
  fileType: FileType | string | undefined,
): fileType is SharedFileTreeFileType {
  return (
    fileType === 'page' ||
    fileType === 'mobile' ||
    fileType === 'api' ||
    fileType === 'flow' ||
    fileType === 'md' ||
    fileType === 'db' ||
    fileType === 'document' ||
    fileType === REACT_PAGE_FILE_TYPE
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

function isSameRemoteUpdatedAt(left: number | undefined, right: number | undefined): boolean {
  return left !== undefined && right !== undefined && left === right;
}

function isSameRemoteVersion(
  leftLastUpdateTime: string | undefined,
  leftRemoteUpdatedAt: number | undefined,
  rightLastUpdateTime: string | undefined,
  rightRemoteUpdatedAt: number | undefined,
): boolean {
  if (leftLastUpdateTime && rightLastUpdateTime) {
    return leftLastUpdateTime === rightLastUpdateTime;
  }
  return isSameRemoteUpdatedAt(leftRemoteUpdatedAt, rightRemoteUpdatedAt);
}

function hasRemoteVersion(version: RemoteDraftVersion): boolean {
  return Boolean(version.lastUpdateTime) || version.remoteUpdatedAt !== undefined;
}

function shouldBackfillRemoteVersion(
  lastUpdateTime: string | undefined,
  remoteUpdatedAt: number | undefined,
  version: RemoteDraftVersion,
): boolean {
  return (
    Boolean(version.lastUpdateTime && lastUpdateTime !== version.lastUpdateTime) ||
    Boolean(version.remoteUpdatedAt !== undefined && remoteUpdatedAt !== version.remoteUpdatedAt)
  );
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

function getLoadedRemoteVersion(
  loaded: LoadedSharedFileContent,
  fallback: RemoteDraftVersion,
): RemoteDraftVersion {
  const lastUpdateTime = loaded.lastUpdateTime ?? fallback.lastUpdateTime;
  const remoteUpdatedAt = loaded.remoteUpdatedAt ?? fallback.remoteUpdatedAt;
  return {
    ...(lastUpdateTime ? { lastUpdateTime } : {}),
    ...(remoteUpdatedAt !== undefined ? { remoteUpdatedAt } : {}),
  };
}

function draftLinkVersionFields(version: RemoteDraftVersion): Partial<LocodeDraftLink> {
  return {
    ...(version.lastUpdateTime ? { lastRemoteUpdateTime: version.lastUpdateTime } : {}),
    ...(version.remoteUpdatedAt !== undefined
      ? { lastRemoteUpdatedAt: version.remoteUpdatedAt }
      : {}),
  };
}

function hasRemoteDraft(link: LocodeDraftLink | undefined): boolean {
  return Boolean(
    link &&
    (link.syncStatus === 'synced' ||
      link.remoteExists === true ||
      link.lastPublishedDigest ||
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
      throw new Error(`Shared file tree manifest is not valid JSON: ${errorMessage(error)}`, {
        cause: error,
      });
    }
    if (isRecord(parsed)) {
      return parsed;
    }
  }
  throw new Error('Shared file tree manifest must be an object');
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
    throw new Error(`Unsupported shared file tree manifest version: ${String(raw.version)}`);
  }
  const manifestApplicationId = firstString(raw, ['applicationId']);
  if (manifestApplicationId && manifestApplicationId !== applicationId) {
    throw new Error(
      `Shared file tree manifest application mismatch: ${manifestApplicationId} !== ${applicationId}`,
    );
  }

  if (hasOwnKey(raw, 'nodes') && !Array.isArray(raw.nodes)) {
    throw new Error('Shared file tree manifest nodes must be an array');
  }
  if (hasOwnKey(raw, 'tombstones') && !Array.isArray(raw.tombstones)) {
    throw new Error('Shared file tree manifest tombstones must be an array');
  }

  const nodes = Array.isArray(raw.nodes)
    ? raw.nodes.flatMap((item, index): SharedFileTreeNode[] => {
        if (!isRecord(item)) {
          throw new Error(`Shared file tree node ${index} must be an object`);
        }
        const id = firstString(item, ['id']);
        const name = firstString(item, ['name']);
        if (!id || !name) {
          throw new Error(`Shared file tree node ${index} is missing id or name`);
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
        const fileType = firstString(item, ['fileType']);
        if (item.type !== 'file' || !isSharedFileType(fileType)) {
          throw new Error(`Shared file tree node ${index} has an invalid type or fileType`);
        }
        const docType = firstString(item, ['docType']) ?? documentTypeForFile(fileType);
        if (
          isDocumentFileType(fileType) &&
          (!docType || ['workspace', 'applicationMap', 'testStats'].includes(docType))
        ) {
          throw new Error(`Invalid ordinary document type for workspace node ${id}`);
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
            fileType,
            ...(docType ? { docType } : {}),
            name,
            parentId,
            ...(sortOrder !== undefined ? { sortOrder } : {}),
            remoteId,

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
          throw new Error(`Shared file tree tombstone ${index} must be an object`);
        }
        const id = firstString(item, ['id']);
        const deletedAt = firstString(item, ['deletedAt']);
        if (!id || !deletedAt) {
          throw new Error(`Shared file tree tombstone ${index} is missing id or deletedAt`);
        }
        const fileType = firstString(item, ['fileType']);
        const remoteId = firstString(item, ['remoteId']);
        const deletedBy = firstString(item, ['deletedBy']);
        return [
          {
            id,
            ...(remoteId ? { remoteId } : {}),
            ...(isSharedFileType(fileType) ? { fileType } : {}),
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
      throw new Error(`Shared file tree manifest contains duplicate node id: ${node.id}`);
    }
    if (/[\\/]/.test(node.name)) {
      throw new Error(`Shared file tree node name contains a path separator: ${node.id}`);
    }
    if (node.type === 'file') {
      if (remoteIds.has(node.remoteId)) {
        throw new Error(`Shared file tree manifest contains duplicate remote id: ${node.remoteId}`);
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
      throw new Error(`Shared file tree node path could not be resolved: ${node.id}`);
    }
    const ownerId = ownerByPath.get(path);
    if (ownerId) {
      throw new Error(
        `Shared file tree manifest contains duplicate path: ${path} (${ownerId}, ${node.id})`,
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
      throw new Error(`Shared file tree manifest contains a parent cycle at: ${node.id}`);
    }
    resolving.add(node.id);
    let parentPath = '';
    if (node.parentId) {
      const parent = nodeById.get(node.parentId);
      if (!parent) {
        throw new Error(`Shared file tree node has a missing parent: ${node.id}`);
      }
      if (parent.type !== 'directory') {
        throw new Error(`Shared file tree node parent is not a directory: ${node.id}`);
      }
      parentPath = resolvePath(parent);
    }
    const extension = node.type === 'file' ? FILE_TYPE_EXTENSIONS[node.fileType] : '';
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
  { ids: Set<string>; remoteIds: Set<string> }
>();

function hasSharedTombstone(
  manifest: SharedFileTreeManifest,
  input: { id?: string | undefined; remoteId?: string | undefined },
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

/**
 * Durable local queue for tombstones whose shared-manifest upload failed after
 * the local delete already happened. Without it, a failed upload loses the
 * tombstone and the next hydrate would pull the remote draft back as an
 * "orphan", resurrecting the deleted file. Replayed by the next successful
 * syncSharedFileTreeFromLocal call (also attempted at hydrate time).
 */
const PENDING_SHARED_TOMBSTONES_STORAGE_KEY_PREFIX = 'locode:pending-shared-tombstones:';

function getPendingSharedTombstonesStorageKey(applicationId: string, projectId: string): string {
  return `${PENDING_SHARED_TOMBSTONES_STORAGE_KEY_PREFIX}${applicationId}:${projectId}`;
}

function readPendingSharedTombstones(
  applicationId: string,
  projectId: string,
): SharedFileTreeTombstone[] {
  if (typeof localStorage === 'undefined') {
    return [];
  }
  try {
    const raw = localStorage.getItem(
      getPendingSharedTombstonesStorageKey(applicationId, projectId),
    );
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is SharedFileTreeTombstone => {
      return isRecord(item) && typeof item.id === 'string' && typeof item.deletedAt === 'string';
    });
  } catch {
    return [];
  }
}

function writePendingSharedTombstones(
  applicationId: string,
  projectId: string,
  tombstones: SharedFileTreeTombstone[],
): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  const key = getPendingSharedTombstonesStorageKey(applicationId, projectId);
  try {
    if (tombstones.length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(tombstones));
    }
  } catch {
    // Quota/serialization failures: pending tombstones are a best-effort net.
  }
}

function mergePendingSharedTombstones(
  ...groups: SharedFileTreeTombstone[][]
): SharedFileTreeTombstone[] {
  const byId = new Map<string, SharedFileTreeTombstone>();
  for (const group of groups) {
    for (const tombstone of group) {
      byId.set(tombstone.id, tombstone);
    }
  }
  return Array.from(byId.values());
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
      ? { fileType: node.fileType, ...(node.docType ? { docType: node.docType } : {}) }
      : {}),
    parentId: node.parentId,
    ...(detail ? { detail } : {}),
  };
}

function sharedTombstoneToDiffItem(tombstone: SharedFileTreeTombstone): SharedFileTreeDiffItem {
  return {
    id: tombstone.id,
    name: tombstone.fileType ? `${tombstone.fileType}:${tombstone.id}` : tombstone.id,
    type: 'unknown',
    source: 'manifest',
    reason: 'manifestTombstone',
    ...(tombstone.fileType ? { fileType: tombstone.fileType } : {}),
    detail: tombstone.deletedAt,
  };
}

function localSharedNodeToDiffItem(
  node: FSNodeMetadata,
  reason: SharedFileTreeDiffItem['reason'],
  detail?: string | undefined,
): SharedFileTreeDiffItem {
  return {
    id: node.id,
    name: node.name,
    type: node.type === 'directory' ? 'directory' : 'file',
    source: reason === 'metadataDifferent' ? 'both' : 'local',
    reason,
    ...(node.type === 'file' && node.fileType ? { fileType: node.fileType } : {}),
    parentId: node.parentId,
    ...(detail ? { detail } : {}),
  };
}

function getSharedFileTreeMetadataDifferenceDetail(
  localNode: SharedFileTreeDiffItem,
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
    localNode.fileType !== manifestNode.fileType
  ) {
    details.push(
      `文件类型: VFS ${localNode.fileType ?? 'unknown'} / Manifest ${manifestNode.fileType}`,
    );
  }
  return details.length > 0 ? details.join('；') : undefined;
}

function addSharedTombstones(
  manifest: SharedFileTreeManifest,
  tombstones: SharedFileTreeTombstone[],
): SharedFileTreeManifest {
  if (tombstones.length === 0) {
    return manifest;
  }
  const orderedTombstones = [...manifest.tombstones, ...tombstones]
    .map((tombstone, index) => ({ tombstone, index }))
    .sort((left, right) => {
      const leftTime = Date.parse(left.tombstone.deletedAt);
      const rightTime = Date.parse(right.tombstone.deletedAt);
      const timestampOrder =
        (Number.isFinite(leftTime) ? leftTime : 0) - (Number.isFinite(rightTime) ? rightTime : 0);
      return timestampOrder || left.index - right.index;
    });
  const mergedTombstones: SharedFileTreeTombstone[] = [];
  for (const { tombstone } of orderedTombstones) {
    const duplicateIndex = mergedTombstones.findIndex(
      (existing) =>
        existing.id === tombstone.id ||
        Boolean(
          existing.remoteId && tombstone.remoteId && existing.remoteId === tombstone.remoteId,
        ),
    );
    if (duplicateIndex >= 0) {
      mergedTombstones.splice(duplicateIndex, 1);
    }
    mergedTombstones.push(tombstone);
  }
  const removedIds = new Set(mergedTombstones.map((item) => item.id));
  const removedRemoteIds = new Set(
    mergedTombstones.map((item) => item.remoteId).filter((item): item is string => Boolean(item)),
  );
  return {
    ...manifest,
    nodes: manifest.nodes.filter(
      (node) =>
        !removedIds.has(node.id) && (node.type !== 'file' || !removedRemoteIds.has(node.remoteId)),
    ),
    tombstones: mergedTombstones,
  };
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

function setSharedFileRemoteVersion(
  manifest: SharedFileTreeManifest,
  fileId: string,
  version: RemoteDraftVersion,
): { manifest: SharedFileTreeManifest; changed: boolean } {
  if (!hasRemoteVersion(version)) {
    return { manifest, changed: false };
  }
  let changed = false;
  const nodes = manifest.nodes.map((node) => {
    if (node.type !== 'file' || node.id !== fileId) {
      return node;
    }
    const nextLastUpdateTime = version.lastUpdateTime ?? node.lastUpdateTime;
    const nextRemoteUpdatedAt = version.remoteUpdatedAt ?? node.remoteUpdatedAt;
    if (
      node.lastUpdateTime === nextLastUpdateTime &&
      node.remoteUpdatedAt === nextRemoteUpdatedAt
    ) {
      return node;
    }
    changed = true;
    return {
      ...node,
      ...(nextLastUpdateTime ? { lastUpdateTime: nextLastUpdateTime } : {}),
      ...(nextRemoteUpdatedAt !== undefined ? { remoteUpdatedAt: nextRemoteUpdatedAt } : {}),
    };
  });
  return changed ? { manifest: { ...manifest, nodes }, changed } : { manifest, changed };
}

function compareSharedFileTreeNodes(left: SharedFileTreeNode, right: SharedFileTreeNode): number {
  return (
    left.id.localeCompare(right.id) ||
    left.type.localeCompare(right.type) ||
    left.name.localeCompare(right.name)
  );
}

function compareSharedFileTreeTombstones(
  left: SharedFileTreeTombstone,
  right: SharedFileTreeTombstone,
): number {
  return (
    left.id.localeCompare(right.id) ||
    (left.remoteId ?? '').localeCompare(right.remoteId ?? '') ||
    (left.fileType ?? '').localeCompare(right.fileType ?? '')
  );
}

function canonicalizeSharedFileTreeNode(node: SharedFileTreeNode): Record<string, unknown> {
  if (node.type === 'directory') {
    return stripUndefined({
      id: node.id,
      type: node.type,
      name: node.name,
      parentId: node.parentId,
      sortOrder: node.sortOrder,
      createdAt: node.createdAt,
      updatedAt: node.updatedAt,
    });
  }
  return stripUndefined({
    id: node.id,
    type: node.type,
    fileType: node.fileType,
    ...(node.docType ? { docType: node.docType } : {}),
    name: node.name,
    parentId: node.parentId,
    sortOrder: node.sortOrder,
    remoteId: node.remoteId,

    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    lastUpdateTime: node.lastUpdateTime,
    remoteUpdatedAt: node.remoteUpdatedAt,
  });
}

function canonicalizeSharedFileTreeTombstone(
  tombstone: SharedFileTreeTombstone,
): Record<string, unknown> {
  return stripUndefined({
    id: tombstone.id,
    remoteId: tombstone.remoteId,
    fileType: tombstone.fileType,
    deletedAt: tombstone.deletedAt,
    deletedBy: tombstone.deletedBy,
  });
}

function getSharedFileTreeManifestContentDigest(manifest: SharedFileTreeManifest): string {
  return JSON.stringify({
    version: manifest.version,
    applicationId: manifest.applicationId,
    nodes: [...manifest.nodes].sort(compareSharedFileTreeNodes).map(canonicalizeSharedFileTreeNode),
    tombstones: [...manifest.tombstones]
      .sort(compareSharedFileTreeTombstones)
      .map(canonicalizeSharedFileTreeTombstone),
  });
}

function isSameSharedFileTreeManifestContent(
  left: SharedFileTreeManifest,
  right: SharedFileTreeManifest,
): boolean {
  return (
    getSharedFileTreeManifestContentDigest(left) === getSharedFileTreeManifestContentDigest(right)
  );
}

function expandSharedDirectoryTombstones(
  manifest: SharedFileTreeManifest,
  tombstones: SharedFileTreeTombstone[],
): SharedFileTreeTombstone[] {
  if (tombstones.length === 0) {
    return tombstones;
  }
  const deletedAt = tombstones[0]?.deletedAt ?? new Date().toISOString();
  const deletedBy = tombstones[0]?.deletedBy;
  const tombstoneById = new Map(tombstones.map((item) => [item.id, item]));
  const nodeById = new Map(manifest.nodes.map((node) => [node.id, node]));
  const isUnderDeletedDirectory = (node: SharedFileTreeNode): boolean => {
    let cursor = node.parentId;
    const visited = new Set<string>();
    while (cursor && !visited.has(cursor)) {
      if (tombstoneById.has(cursor)) {
        const parent = nodeById.get(cursor);
        return parent?.type === 'directory';
      }
      visited.add(cursor);
      cursor = nodeById.get(cursor)?.parentId ?? null;
    }
    return false;
  };
  for (const node of manifest.nodes) {
    if (tombstoneById.has(node.id) || !isUnderDeletedDirectory(node)) {
      continue;
    }
    tombstoneById.set(node.id, {
      id: node.id,
      ...(node.type === 'file' ? { remoteId: node.remoteId, fileType: node.fileType } : {}),
      deletedAt,
      ...(deletedBy ? { deletedBy } : {}),
    });
  }
  return Array.from(tombstoneById.values());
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

function getManifestNodeDepth(node: SharedFileTreeNode, manifest: SharedFileTreeManifest): number {
  const nodeById = new Map(manifest.nodes.map((item) => [item.id, item]));
  let depth = 0;
  let cursor = node.parentId;
  const visited = new Set<string>();
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const parent = nodeById.get(cursor);
    if (!parent) {
      break;
    }
    depth += 1;
    cursor = parent.parentId;
  }
  return depth;
}

function buildRecycleFile(
  row: Record<string, unknown>,
  config: {
    idKey: string;
    nameKey: string;
    fileType: RecycleFileMetadata['fileType'];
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
    fileType: config.fileType,
    path: `/回收站/${name}.${config.extension}`,
    ...(moduleId ? { moduleId } : {}),
    ...(createdAt !== undefined ? { createdAt } : {}),
    ...(updatedAt !== undefined ? { updatedAt } : {}),
  };
}

function addRecycleRemoteIds(
  target: Set<string>,
  rows: Record<string, unknown>[],
  idKey: string,
): void {
  for (const row of rows) {
    const id = firstString(row, [idKey]);
    if (id) {
      target.add(id);
    }
  }
}

function isGatewayDocument(content: unknown): content is GatewayDocumentSchema {
  return isRecord(content) && content.type === 'api-gateway' && Array.isArray(content.nodes);
}

function isFlowDocument(content: unknown): content is FlowDocumentSchema {
  return isRecord(content) && content.type === 'workflow-flow' && Array.isArray(content.nodes);
}

function getNodeName(node: FSNodeMetadata, content: FileContent): string {
  if (
    node.fileType === 'db' &&
    isRecord(content) &&
    typeof content.name === 'string' &&
    content.name.trim()
  ) {
    return content.name.trim();
  }
  if (
    node.fileType === 'db' &&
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
  return node.fileType === 'db' && node.displayName ? { ...node, name: node.displayName } : node;
}

function getRemoteId(payload: unknown, keys: string[]): string | undefined {
  if (typeof payload === 'string' && payload.trim()) {
    return payload.trim();
  }
  if (!isRecord(payload)) {
    return undefined;
  }
  return firstString(payload, keys);
}

function isFlowNotFoundError(error: unknown): boolean {
  return error instanceof Error && error.message.includes('流程不存在');
}

function sanitizeRemoteOrphanName(name: string, remoteId: string): string {
  const sanitized = name.trim().replace(/[\\/]/g, '／');
  return sanitized || remoteId;
}

function remoteOrphanPath(name: string, fileType: SharedFileTreeFileType): string {
  return `/${name}${FILE_TYPE_EXTENSIONS[fileType]}`;
}

function uniqueRemoteOrphanName(
  originalName: string,
  remoteId: string,
  fileType: SharedFileTreeFileType,
  occupiedPaths: Set<string>,
): { name: string; path: string; conflict: boolean } {
  const normalizedName = sanitizeRemoteOrphanName(originalName, remoteId);
  const originalPath = remoteOrphanPath(normalizedName, fileType);
  if (!occupiedPaths.has(originalPath.toLocaleLowerCase())) {
    occupiedPaths.add(originalPath.toLocaleLowerCase());
    return { name: normalizedName, path: originalPath, conflict: false };
  }
  const idSuffix = remoteId.slice(0, 8) || 'remote';
  let suffixIndex = 1;
  while (true) {
    const suffix = suffixIndex === 1 ? ` (${idSuffix})` : ` (${idSuffix}-${suffixIndex})`;
    const name = `${normalizedName}${suffix}`;
    const path = remoteOrphanPath(name, fileType);
    if (!occupiedPaths.has(path.toLocaleLowerCase())) {
      occupiedPaths.add(path.toLocaleLowerCase());
      return { name, path, conflict: true };
    }
    suffixIndex += 1;
  }
}

export class LocodeSyncedVfsAdapter implements VirtualFileSystemAdapter {
  private readonly debugId = ++syncedVfsAdapterDebugSeq;

  private readonly baseVfs: VirtualFileSystemAdapter;

  private readonly client: LocodeApiClient;

  private readonly syncPersistence: WorkspaceSyncPersistenceCapability | undefined;

  private readonly workspaceSyncClient: LocodeWorkspaceSyncClient;

  private readonly workspaceSyncOutboxByProject = new Map<string, WorkspaceSyncOutbox>();

  private readonly workspaceSyncBootstrapByProject = new Map<string, Promise<void>>();

  private readonly workspaceSyncModeByProject = new Map<string, 'v1' | 'v2'>();

  private readonly workspaceSyncReadyProjects = new Set<string>();

  private readonly workspaceSyncRetryAfterByProject = new Map<string, number>();

  private readonly workspaceSyncBootstrapRetryTimerByProject = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();

  private readonly workspaceSyncBootstrapErrorByProject = new Map<string, string>();

  private readonly workspacePullByProject = new Map<string, Promise<WorkspaceSyncSummary>>();

  private readonly workspacePullGenerationByProject = new Map<string, number>();

  private readonly workspacePullAbortByProject = new Map<string, AbortController>();

  private readonly workspaceContentLoads = new Map<
    string,
    { promise: Promise<FileContent>; controller: AbortController }
  >();

  private readonly workspaceListenersByProject = new Map<
    string,
    Set<(notification?: WorkspaceChangeNotification) => void>
  >();

  private readonly fileWriteTails = new Map<string, Promise<void>>();

  private readonly workspaceBroadcastChannel: BroadcastChannel | undefined;

  private disposed = false;

  private lastWorkspaceOperationCreatedAt = 0;

  private readonly hydratePromisesByProject = new Map<string, Promise<HydrateResult | undefined>>();

  private readonly initializePromisesByProject = new Map<string, Promise<void>>();

  private readonly initializedProjectIds = new Set<string>();

  private readonly hydratedManifestUpdatedAtByProject = new Map<string, string>();

  private readonly hydratedAtByProject = new Map<string, number>();

  private readonly unclassifiedScanTasks = new Map<string, Promise<void>>();
  private readonly unclassifiedMaterializeTasks = new Map<string, Promise<void>>();
  private readonly remoteOrphanScanCacheByProject = new Map<string, RemoteOrphanScanCache>();

  private readonly remoteOrphanScanGenerationByProject = new Map<string, number>();

  private readonly apiSwaggerDocCache = new Map<
    string,
    { lastUpdateTime?: string | undefined; hasSwaggerDoc: boolean }
  >();

  constructor(private readonly options: LocodeSyncedVfsOptions) {
    this.baseVfs =
      options.baseVfs ??
      new IndexedDBFileSystemAdapter({ syncDigestMigration: draftDigestMigration });
    this.client = options.client ?? new LocodeApiClient();
    this.syncPersistence = hasWorkspaceSyncPersistence(this.baseVfs) ? this.baseVfs : undefined;
    this.workspaceSyncClient = new LocodeWorkspaceSyncClient(options.applicationId, this.client);
    this.workspaceBroadcastChannel =
      options.workspaceSyncV2 && typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(
            `locode-workspace-sync:${options.applicationId}:${options.scopeKey ?? 'unscoped'}`,
          )
        : undefined;
    if (this.workspaceBroadcastChannel) {
      this.workspaceBroadcastChannel.onmessage = (event: MessageEvent<unknown>) => {
        if (!isRecord(event.data)) return;
        const projectId = firstString(event.data, ['projectId']);
        if (!projectId) return;
        this.notifyWorkspace(
          projectId,
          event.data.recycleChanged === true ? { recycleChanged: true } : undefined,
        );
        if (
          event.data.kind === 'committed' &&
          this.workspaceSyncModeByProject.get(projectId) === 'v2'
        ) {
          void this.requestRemotePull(projectId).catch(() => undefined);
        }
      };
    }
    if (options.workspaceSyncV2 && typeof window !== 'undefined') {
      window.addEventListener('focus', this.handleWorkspaceResume);
      window.addEventListener('online', this.handleWorkspaceResume);
    }
  }

  get capabilities(): NonNullable<VirtualFileSystemAdapter['capabilities']> {
    return this.baseVfs.capabilities ?? {};
  }

  private debug(
    event: string,
    details: Record<string, unknown> = {},
    options?: { stack?: boolean },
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

  private async markV1DraftPending(
    projectId: string,
    node: FSNodeMetadata,
    link: LocodeDraftLink | undefined,
  ): Promise<LocodeDraftLink | undefined> {
    if (node.type !== 'file' || !isSharedFileType(node.fileType) || !link) return link;
    const pendingLink: LocodeDraftLink = {
      ...link,
      projectId,
      fileId: node.id,
      fileType: node.fileType,
      remoteExists: hasRemoteDraft(link),
      syncStatus: 'pending',
      updatedAt: new Date().toISOString(),
    };
    await this.saveDraftLink(pendingLink);
    this.notifyWorkspace(projectId, { changedFileIds: [node.id] });
    return pendingLink;
  }

  private async restoreV1DraftSynced(
    projectId: string,
    link: LocodeDraftLink | undefined,
  ): Promise<void> {
    if (!link || !hasRemoteDraft(link)) return;
    await this.saveDraftLink({
      ...link,
      remoteExists: true,
      syncStatus: 'synced',
      updatedAt: new Date().toISOString(),
    });
    this.notifyWorkspace(projectId, { changedFileIds: [link.fileId] });
  }

  private async decorateVisibleWorkspaceNodes(
    projectId: string,
    nodes: FSNodeMetadata[],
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
        !isUnclassifiedNode(node) &&
        !recoveryFileIds.has(node.id) &&
        (node.type !== 'file' ||
          node.fileType !== 'db' ||
          !isLocodeDatabaseSnapshotFileName(node.name)),
    );
    const dbDecoratedNodes = await Promise.all(
      visibleNodes.map((node) => decorateDbNodeDisplayName(projectId, this.baseVfs, node)),
    );
    const syncDecoratedNodes = dbDecoratedNodes.map((node) => {
      if (node.type !== 'file' || node.syncStatus) return node;
      const link = linkByFileId.get(node.id);
      if (!link) return node;
      return {
        ...node,
        syncStatus: link.syncStatus === 'synced' ? ('clean' as const) : ('pending' as const),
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
    const useWorkspaceSyncV2 = Boolean(this.options.workspaceSyncV2 && this.syncPersistence);
    const initializationKey = `${this.options.applicationId}:${projectId}:${this.options.scopeKey ?? 'unscoped'}:${useWorkspaceSyncV2 ? 'v2' : 'v1'}`;
    let sharedInitialization = sharedFileTreeInitializationByProject.get(initializationKey);
    if (!sharedInitialization) {
      sharedInitialization = (async () => {
        this.debug('initialize:start', { projectId }, { stack: true });
        await this.baseVfs.initialize(projectId);
        if (!useWorkspaceSyncV2) {
          await this.hydrateSharedFileTree(projectId, { force: true });
        }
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
    if (useWorkspaceSyncV2) {
      void this.ensureWorkspaceSyncReady(projectId).catch((error) => {
        this.debug('workspace-sync:background-bootstrap-failed', {
          projectId,
          message: errorMessage(error),
        });
      });
    }
  }

  private async ensureWorkspaceSyncReady(projectId: string): Promise<void> {
    if (!this.options.workspaceSyncV2 || !this.syncPersistence) {
      this.workspaceSyncModeByProject.set(projectId, 'v1');
      return;
    }
    if (this.workspaceSyncReadyProjects.has(projectId)) return;
    const inflight = this.workspaceSyncBootstrapByProject.get(projectId);
    if (inflight) {
      return await inflight;
    }
    if ((this.workspaceSyncRetryAfterByProject.get(projectId) ?? 0) > Date.now()) return;
    const bootstrap = this.bootstrapWorkspaceSync(projectId)
      .then(() => {
        this.workspaceSyncReadyProjects.add(projectId);
        this.workspaceSyncRetryAfterByProject.delete(projectId);
        this.clearWorkspaceSyncBootstrapRetry(projectId);
        this.workspaceSyncBootstrapErrorByProject.delete(projectId);
      })
      .catch(async (error) => {
        const legacyOnly =
          error instanceof LocodeApiError && (error.status === 404 || error.status === 405);
        if (legacyOnly) {
          this.workspaceSyncModeByProject.set(projectId, 'v1');
          this.clearWorkspaceSyncBootstrapRetry(projectId);
          this.workspaceSyncBootstrapErrorByProject.delete(projectId);
          this.debug('workspace-sync:fallback-v1', {
            projectId,
            message: errorMessage(error),
          });
          await this.hydrateSharedFileTree(projectId, { force: true });
          this.workspaceSyncReadyProjects.add(projectId);
        } else {
          this.workspaceSyncBootstrapErrorByProject.set(projectId, errorMessage(error));
          const storedRevision =
            (await this.syncPersistence!.getWorkspaceMeta<string>(
              projectId,
              'workspace-sync:revision',
            )) ?? '0';
          this.workspaceSyncModeByProject.set(projectId, 'v2');
          (await this.ensureWorkspaceSyncOutbox(projectId)).configure(
            'v2',
            storedRevision,
            Date.now(),
            true,
          );
          const retryAt =
            Date.now() + Math.max(1, this.options.workspaceSyncBootstrapRetryMs ?? 5_000);
          this.workspaceSyncRetryAfterByProject.set(projectId, retryAt);
          this.scheduleWorkspaceSyncBootstrapRetry(projectId, retryAt);
          this.debug('workspace-sync:offline-local-mode', {
            projectId,
            message: errorMessage(error),
          });
        }
        await this.syncPersistence!.putWorkspaceMeta(projectId, {
          key: 'workspace-sync:last-error',
          value: errorMessage(error),
          updatedAt: Date.now(),
        });
        this.notifyWorkspace(projectId);
      })
      .finally(() => {
        if (this.workspaceSyncBootstrapByProject.get(projectId) === bootstrap) {
          this.workspaceSyncBootstrapByProject.delete(projectId);
        }
      });
    this.workspaceSyncBootstrapByProject.set(projectId, bootstrap);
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

  private async bootstrapWorkspaceSync(projectId: string): Promise<void> {
    const persistence = this.syncPersistence!;
    const [storedMode, storedRevision, cacheVersion] = await Promise.all([
      persistence.getWorkspaceMeta<'v1' | 'v2'>(projectId, 'workspace-sync:mode'),
      persistence.getWorkspaceMeta<string>(projectId, 'workspace-sync:revision'),
      persistence.getWorkspaceMeta<number>(projectId, 'workspace-sync:cache-version'),
    ]);
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    await this.recoverPreparingWorkspaceOperations(projectId, outbox);
    if (storedMode === 'v2') {
      this.workspaceSyncModeByProject.set(projectId, 'v2');
      outbox.configure('v2', storedRevision ?? '0', Date.now(), true);
    }

    if (
      storedMode === 'v2' &&
      cacheVersion === 2 &&
      storedRevision !== undefined &&
      (await this.bootstrapWorkspaceSyncFromChanges(projectId, outbox))
    ) {
      await this.recoverUnqueuedLocalWorkspaceChanges(projectId);
      void outbox.flush();
      return;
    }
    let snapshot = await this.workspaceSyncClient.getSnapshot();
    if (snapshot.mode !== 'v2') {
      snapshot = await this.workspaceSyncClient.setMode('v2');
    }
    this.workspaceSyncModeByProject.set(projectId, snapshot.mode);
    await this.applyWorkspaceSyncSnapshot(projectId, snapshot);
    outbox.configure(snapshot.mode, snapshot.revision, Date.now());
    if (snapshot.mode === 'v2') {
      await this.recoverUnqueuedLocalWorkspaceChanges(projectId);
      void outbox.flush();
    }
  }

  private async bootstrapWorkspaceSyncFromChanges(
    projectId: string,
    outbox: WorkspaceSyncOutbox,
  ): Promise<boolean> {
    const persistence = this.syncPersistence!;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const sinceRevision =
        (await persistence.getWorkspaceMeta<string>(projectId, 'workspace-sync:revision')) ??
        outbox.getRevision();
      const changes = await this.workspaceSyncClient.getChanges(sinceRevision);
      if (changes.mode !== 'v2' || changes.resetRequired) return false;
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
            )
          : (await persistence.advanceWorkspaceRevision(projectId, changes.revision)) ===
            changes.revision;
      if (applied) {
        this.workspaceSyncModeByProject.set(projectId, 'v2');
        outbox.configure('v2', changes.revision, Date.now());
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
    options: { expectedRevision?: string | undefined } = {},
  ): Promise<boolean> {
    return await runSharedFileTreeExclusive(this.options.applicationId, () =>
      this.applyWorkspaceSyncSnapshotUnlocked(projectId, snapshot, options),
    );
  }

  private async applyWorkspaceSyncSnapshotUnlocked(
    projectId: string,
    snapshot: WorkspaceSyncSnapshotResponse,
    options: { expectedRevision?: string | undefined },
  ): Promise<boolean> {
    const persistence = this.syncPersistence!;
    const manifest = normalizeSharedFileTreeManifest(
      snapshot.fileTree,
      this.options.applicationId,
      this.options.getUserCode?.(),
    );
    const cacheVersion = await persistence.getWorkspaceMeta<number>(
      projectId,
      'workspace-sync:cache-version',
    );
    const firstV2Bootstrap = cacheVersion !== 2;
    if (firstV2Bootstrap) {
      await this.prepareWorkspaceSyncV2CacheMigration(projectId, manifest);
    }
    const migratedFileIds = await this.quarantineManifestExternalLocalFiles(projectId, manifest);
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
            await this.syncPersistence!.putFileSyncState(projectId, {
              ...(currentState ?? {}),
              fileId,
              fileType: node.fileType,
              remoteId: link.remoteId,
              status: 'recovery',
              localRevision: currentState?.localRevision ?? 0,
              updatedAt: Date.now(),
            });
          } else if (currentState?.status === 'recovery') {
            await this.syncPersistence!.deleteFileSyncState(projectId, fileId);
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
          ? { fileType: node.fileType, ...(node.docType ? { docType: node.docType } : {}) }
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
        ...(node.type === 'file' ? { fileType: node.fileType, remoteId: node.remoteId } : {}),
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
        revision: snapshot.revision,
        ...(options.expectedRevision !== undefined
          ? { expectedRevision: options.expectedRevision }
          : {}),
        invalidateUntrackedContent: firstV2Bootstrap,
      },
    );
    if (!result.applied) return false;
    this.invalidateRemoteOrphanScan(projectId);
    for (const state of await persistence.listFileSyncStates(projectId)) {
      if (state.unclassified && state.status === 'clean') {
        await persistence.putFileSyncState(projectId, { ...state, unclassifiedContentStale: true });
      }
    }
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
          fileType: node.fileType,
          remoteId: node.remoteId,
          syncStatus: localPending ? 'pending' : 'synced',
          visibility: existingLink?.visibility === 'recovery' ? 'recovery' : 'workspace',
          ...(existingLink?.orphanReason ? { orphanReason: existingLink.orphanReason } : {}),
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
      ...manifest.tombstones.map((tombstone) => tombstone.id),
    ]);
    await this.removeDraftLinks(projectId, [...removedLinkIds]).catch(() => undefined);
    const pathConflictRemoteIds = new Set(
      result.pathConflicts.map((conflict) => conflict.remoteFileId),
    );
    for (const pathConflict of result.pathConflicts) {
      await persistence.putWorkspaceConflict(projectId, {
        id: `metadata-path:${snapshot.revision}:${pathConflict.remoteFileId}`,
        projectId,
        fileId: pathConflict.localFileId,
        remoteFileId: pathConflict.remoteFileId,
        operationId: `snapshot:${snapshot.revision}`,
        reason: '远端文件路径与本地未同步文件冲突；处理时会保留本地副本',
        createdAt: Date.now(),
      });
    }
    for (const fileId of result.conflictedFileIds) {
      if (pathConflictRemoteIds.has(fileId)) continue;
      if (!(await this.baseVfs.getNode(projectId, fileId))) continue;
      await persistence.putWorkspaceConflict(projectId, {
        id: `metadata-version:${snapshot.revision}:${fileId}`,
        projectId,
        fileId,
        operationId: `snapshot:${snapshot.revision}`,
        reason: '远端文件与本地未同步修改冲突，已保留本地版本',
        createdAt: Date.now(),
      });
    }
    await Promise.all([
      persistence.putWorkspaceMeta(projectId, {
        key: 'workspace-sync:mode',
        value: snapshot.mode,
        updatedAt: Date.now(),
      }),
      persistence.putWorkspaceMeta(projectId, {
        key: 'workspace-sync:cache-version',
        value: 2,
        updatedAt: Date.now(),
      }),
    ]);
    const changedFileIds = Array.from(
      new Set([...manifest.nodes.map((node) => node.id), ...result.removedFileIds]),
    );
    this.notifyWorkspace(projectId, {
      ...(result.removedFileIds.length > 0 || manifest.tombstones.length > 0
        ? { recycleChanged: true }
        : {}),
      ...(changedFileIds.length > 0 ? { changedFileIds } : {}),
    });
    return true;
  }

  private async prepareWorkspaceSyncV2CacheMigration(
    projectId: string,
    manifest: SharedFileTreeManifest,
  ): Promise<void> {
    const persistence = this.syncPersistence!;
    const [snapshot, states, links] = await Promise.all([
      persistence.getWorkspaceSnapshot(projectId),
      persistence.listFileSyncStates(projectId),
      this.listDraftLinks(projectId).catch(() => []),
    ]);
    const stateById = new Map(states.map((state) => [state.fileId, state]));
    const linkById = new Map(links.map((link) => [link.fileId, link]));
    const remoteById = new Map(manifest.nodes.map((node) => [node.id, node]));
    for (const node of snapshot.nodes) {
      const remote = remoteById.get(node.id);
      if (
        node.type !== 'file' ||
        remote?.type !== 'file' ||
        stateById.has(node.id) ||
        !node.contentCached
      ) {
        continue;
      }
      const link = linkById.get(node.id);
      if (!link) continue;
      const content = await this.baseVfs.readFile(projectId, node.id).catch(() => undefined);
      if (content === undefined) continue;
      const localDigest = getDraftDigest(node, content);
      const verifiedClean =
        link.syncStatus === 'synced' &&
        Boolean(link.lastSyncedDigest) &&
        normalizeDraftDigest(link.lastSyncedDigest) === localDigest;
      if (verifiedClean) continue;
      await persistence.putFileSyncState(projectId, {
        fileId: node.id,
        fileType: node.fileType,
        remoteId: link.remoteId || remote.remoteId,
        status: 'pending',
        localRevision: 1,
        ...(link.lastSyncedDigest ? { lastSyncedDigest: link.lastSyncedDigest } : {}),
        ...(link.lastPublishedDigest ? { lastPublishedDigest: link.lastPublishedDigest } : {}),
        updatedAt: Date.now(),
      });
    }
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
    const deleteOperationIds = new Set(
      command.operations
        .filter((operation) => operation.kind === 'delete')
        .map((operation) => operation.nodeId),
    );
    const deletedFileIds = new Set([
      ...(response.deletedNodeIds ?? []),
      ...record.aggregateIds.filter((fileId) => deleteOperationIds.has(fileId)),
    ]);
    const links = await this.listDraftLinks(projectId).catch(() => []);
    const linkByFileId = new Map(links.map((link) => [link.fileId, link]));
    for (const fileId of record.aggregateIds) {
      const state = await persistence.getFileSyncState(projectId, fileId);
      if (!state || state.localRevision !== record.localRevisions[fileId]) continue;
      const node = await this.baseVfs.getNode(projectId, fileId);
      if (deletedFileIds.has(fileId) || (!node && deleteOperationIds.size > 0)) {
        await Promise.all([
          persistence.deleteFileSyncState(projectId, fileId),
          this.removeDraftLink(projectId, fileId).catch(() => undefined),
        ]);
        continue;
      }
      const responseNode = responseNodeById.get(fileId);
      const nextState: WorkspaceFileSyncState = {
        ...state,
        unclassified: isUnclassifiedNode(node),
        unclassifiedContentStale: false,
        status: 'clean',
        ...(responseNode?.nodeRevision ? { remoteNodeRevision: responseNode.nodeRevision } : {}),
        ...(responseNode?.contentRevision
          ? { remoteContentRevision: responseNode.contentRevision }
          : {}),
        updatedAt: Date.now(),
      };
      await persistence.putFileSyncState(projectId, nextState);
      if (node?.type === 'file' && isSharedFileType(node.fileType)) {
        const content = await this.baseVfs.readFile(projectId, fileId).catch(() => undefined);
        const existingLink = linkByFileId.get(fileId);
        await this.saveDraftLink({
          projectId,
          fileId,
          fileType: node.fileType,
          remoteId: responseNode?.remoteId ?? existingLink?.remoteId ?? fileId,
          visibility: isUnclassifiedNode(node) ? 'unclassified' : 'workspace',
          syncStatus: 'synced',
          ...(content !== undefined
            ? {
                lastSyncedDigest: getDraftDigest(node, content),
                lastPublishedDigest: getDraftDigest(node, content),
              }
            : {}),
          ...(existingLink?.createdAt ? { createdAt: existingLink.createdAt } : {}),
          updatedAt: new Date().toISOString(),
        });
      }
    }
    await Promise.all(
      Array.from(deletedFileIds).map((fileId) =>
        persistence.deleteFileSyncState(projectId, fileId),
      ),
    );
    await this.removeDraftLinks(projectId, [...deletedFileIds]).catch(() => undefined);
    await persistence.advanceWorkspaceRevision(projectId, response.revision);
    this.invalidateRemoteOrphanScan(projectId);
    const recycleChanged = deleteOperationIds.size > 0;
    this.broadcastWorkspaceChange(projectId, 'committed', response.revision, recycleChanged);
    this.notifyWorkspace(projectId, recycleChanged ? { recycleChanged: true } : undefined);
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
    for (const [projectId, mode] of this.workspaceSyncModeByProject) {
      if (mode === 'v2') void this.requestRemotePull(projectId).catch(() => undefined);
    }
  };

  private broadcastWorkspaceChange(
    projectId: string,
    kind: 'local' | 'committed',
    revision?: string,
    recycleChanged = false,
  ): void {
    this.workspaceBroadcastChannel?.postMessage({
      projectId,
      kind,
      revision,
      ...(recycleChanged ? { recycleChanged: true } : {}),
    });
  }

  private async unclassifiedProjection(
    projectId: string,
    localNodes: FSNodeMetadata[],
  ): Promise<FSNodeMetadata[]> {
    if (!this.options.workspaceSyncV2) return [];
    if (!this.remoteOrphanScanCacheByProject.has(projectId)) {
      let task = this.unclassifiedScanTasks.get(projectId);
      if (!task) {
        task = this.scanRemoteOrphans(projectId)
          .then(() => undefined)
          .catch((error) => {
            this.remoteOrphanScanCacheByProject.set(projectId, {
              result: {
                status: 'error',
                items: [],
                errors: [{ source: 'document', message: errorMessage(error) }],
                scannedAt: new Date().toISOString(),
              },
              refs: new Map(),
            });
          })
          .finally(() => this.unclassifiedScanTasks.delete(projectId));
        this.unclassifiedScanTasks.set(projectId, task);
      }
      await task;
    }
    const cache = this.remoteOrphanScanCacheByProject.get(projectId);
    const localIds = new Set(localNodes.map((node) => node.id));
    const pendingDeletes = new Set(
      ((await this.syncPersistence?.listFileSyncStates(projectId)) ?? [])
        .filter(
          (state) =>
            !localIds.has(state.fileId) &&
            ['pending', 'syncing', 'error', 'conflict'].includes(state.status),
        )
        .map((state) => state.fileId),
    );
    const items = (cache?.result.items ?? [])
      .filter((item) => !pendingDeletes.has(item.remoteId))
      .map((item) => ({ ...item, docType: cache?.refs.get(item.remoteId)?.docType }));
    if (cache?.result.status !== 'complete') {
      const seen = new Set(items.map((item) => item.remoteId));
      for (const node of localNodes) {
        if (
          node.type !== 'file' ||
          node.parentId !== UNCLASSIFIED_ROOT_ID ||
          !isSharedFileType(node.fileType) ||
          seen.has(node.id)
        )
          continue;
        items.push({
          remoteId: node.id,
          name: node.name,
          fileType: node.fileType,
          docType: node.docType,
          proposedName: node.name,
          proposedPath: node.path,
          pathConflict: false,
          hasLocalSnapshot: true,
        });
      }
    }
    const projection = projectUnclassifiedFiles(items, localNodes);
    if (cache && cache.result.status !== 'complete')
      projection[0]!.loadError =
        cache.result.errors.map((error) => error.message).join('; ') || '清单未完整加载';
    return projection;
  }

  private async materializeUnclassifiedFile(projectId: string, fileId: string): Promise<void> {
    if (!this.options.workspaceSyncV2) return;
    if (await this.baseVfs.getNode(projectId, fileId)) {
      const state = await this.syncPersistence?.getFileSyncState(projectId, fileId);
      if (state?.unclassifiedContentStale && state.status === 'clean')
        await this.loadRemoteWorkspaceFile(projectId, fileId, { force: true });
      return;
    }
    const key = `${projectId}:${fileId}`;
    const active = this.unclassifiedMaterializeTasks.get(key);
    if (active) return await active;
    const task = (async () => {
      const projection = await this.unclassifiedProjection(
        projectId,
        await this.baseVfs.listTree(projectId),
      );
      const node = projection.find(
        (candidate) => candidate.id === fileId && candidate.type === 'file',
      );
      const remote = this.remoteOrphanScanCacheByProject.get(projectId)?.refs.get(fileId);
      if (!node || !remote) return;
      const loaded = await this.loadSharedFileContent(
        { ...node, type: 'file', fileType: remote.fileType, remoteId: remote.id, parentId: null },
        remote,
      );
      if (!loaded) throw new Error('未归类对象已不存在，请刷新');
      if (!(await this.baseVfs.getNode(projectId, UNCLASSIFIED_ROOT_ID))) {
        await this.baseVfs
          .createDirectory(projectId, null, '未归类', { id: UNCLASSIFIED_ROOT_ID })
          .catch(async (error) => {
            if (!(await this.baseVfs.getNode(projectId, UNCLASSIFIED_ROOT_ID))) throw error;
          });
      }
      await this.baseVfs.createFile(
        projectId,
        UNCLASSIFIED_ROOT_ID,
        node.name,
        loaded.fileType,
        loaded.content,
        { id: fileId, ...(remote.docType ? { docType: remote.docType } : {}) },
      );
      if (loaded.reactPageProject) {
        await this.ensureReactPageProjectModules(projectId, node, loaded.reactPageProject);
      }
      await this.saveDraftLink({
        projectId,
        fileId,
        fileType: loaded.fileType,
        remoteId: remote.id,
        visibility: 'unclassified',
        syncStatus: 'synced',
        lastSyncedDigest: getDraftDigest(node, loaded.content),
      });
      await this.syncPersistence?.putFileSyncState(projectId, {
        fileId,
        fileType: loaded.fileType,
        remoteId: remote.id,
        status: 'clean',
        localRevision: 0,
        unclassified: true,
        updatedAt: Date.now(),
      });
    })();
    this.unclassifiedMaterializeTasks.set(key, task);
    try {
      await task;
    } finally {
      this.unclassifiedMaterializeTasks.delete(key);
    }
  }

  async listTree(projectId: string): Promise<FSNodeMetadata[]> {
    const nodes = await this.baseVfs.listTree(projectId);
    const projection = await this.unclassifiedProjection(projectId, nodes);
    const visible = await this.decorateVisibleWorkspaceNodes(
      projectId,
      nodes.filter((node) => !isUnclassifiedNode(node)),
    );
    return [...visible, ...projection];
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
    const local = await this.baseVfs.searchWorkspace(projectId, query, signal);
    if (
      local.complete ||
      query.kind === 'path' ||
      !(await this.shouldUseWorkspaceSyncV2(projectId))
    ) {
      return await this.filterVisibleSearchResult(projectId, local);
    }
    const [snapshot, states] = await Promise.all([
      this.getSnapshot(projectId),
      this.syncPersistence!.listFileSyncStates(projectId),
    ]);
    const stateById = new Map(states.map((state) => [state.fileId, state]));
    const allowedTypes = query.fileTypes ? new Set(query.fileTypes) : undefined;
    const missing = snapshot.nodes
      .flatMap((node) => {
        const state = stateById.get(node.id);
        if (
          node.type !== 'file' ||
          !isSharedFileType(node.fileType) ||
          (allowedTypes && !allowedTypes.has(node.fileType)) ||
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
          fileType: node.fileType as SharedFileTreeFileType,
          ...(state.remoteContentRevision ? { contentRevision: state.remoteContentRevision } : {}),
        })),
        signal,
      );
      const resultByRemoteId = new Map(response.items.map((item) => [item.remoteId, item]));
      for (const { node, state } of batch) {
        const item = resultByRemoteId.get(state.remoteId!);
        if (item?.status !== 'ok' || !item.draft) continue;
        const sharedNode: SharedFileTreeFileNode = {
          id: node.id,
          type: 'file',
          fileType: node.fileType as SharedFileTreeFileType,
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
    const requestedLimit = Math.min(1_000, Math.max(1, query.limit ?? 100));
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

  async getSyncSummary(projectId: string): Promise<WorkspaceSyncSummary> {
    const persistence = this.syncPersistence;
    if (!this.options.workspaceSyncV2 || !persistence) {
      return {
        mode: 'v1',
        revision: '0',
        pending: 0,
        syncing: 0,
        conflicts: 0,
        failed: 0,
        online: typeof navigator === 'undefined' || navigator.onLine !== false,
      };
    }
    await this.ensureWorkspaceSyncReady(projectId);
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    const [outboxSummary, conflicts] = await Promise.all([
      outbox.getSummary(),
      readConflictMetadata(persistence, projectId),
    ]);
    const summary = { ...outboxSummary, conflicts: conflicts.length };
    const bootstrapError = this.workspaceSyncBootstrapErrorByProject.get(projectId);
    return bootstrapError && !summary.lastError
      ? { ...summary, lastError: bootstrapError }
      : summary;
  }

  async getSyncDetails(projectId: string): Promise<WorkspaceSyncDetails> {
    await this.ensureWorkspaceSyncReady(projectId);
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    const [records, rawConflicts] = await Promise.all([
      this.syncPersistence ? readOutboxMetadata(this.syncPersistence, projectId) : [],
      this.syncPersistence ? readConflictMetadata(this.syncPersistence, projectId) : [],
    ]);
    const outboxSummary = await outbox.getSummary(records);
    const conflicts = await this.decorateWorkspaceConflicts(projectId, rawConflicts);
    const bootstrapError = this.workspaceSyncBootstrapErrorByProject.get(projectId);
    const reconciledSummary = { ...outboxSummary, conflicts: conflicts.length };
    const summary =
      bootstrapError && !reconciledSummary.lastError
        ? { ...reconciledSummary, lastError: bootstrapError }
        : reconciledSummary;
    return {
      summary,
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
    await outbox.flush();
    return await this.getSyncSummary(projectId);
  }

  async requestRemotePull(projectId: string): Promise<WorkspaceSyncSummary> {
    const existing = this.workspacePullByProject.get(projectId);
    if (existing) return await existing;
    const generation = (this.workspacePullGenerationByProject.get(projectId) ?? 0) + 1;
    this.workspacePullGenerationByProject.set(projectId, generation);
    this.workspacePullAbortByProject.get(projectId)?.abort();
    const controller = new AbortController();
    this.workspacePullAbortByProject.set(projectId, controller);
    const pull = this.runRemotePull(projectId, generation, controller.signal).finally(() => {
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
  ): Promise<WorkspaceSyncSummary> {
    await this.ensureWorkspaceSyncReady(projectId);
    if (this.workspaceSyncModeByProject.get(projectId) !== 'v2') {
      await this.refreshRemoteFileTree(projectId);
      return await this.getSyncSummary(projectId);
    }
    const persistence = this.syncPersistence!;
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (signal.aborted || this.workspacePullGenerationByProject.get(projectId) !== generation) {
        throw signal.reason ?? new DOMException('Workspace pull superseded', 'AbortError');
      }
      const sinceRevision =
        (await persistence.getWorkspaceMeta<string>(projectId, 'workspace-sync:revision')) ??
        outbox.getRevision();
      outbox.configure('v2', sinceRevision, Date.now());
      const changes = await this.workspaceSyncClient.getChanges(sinceRevision, signal);
      const requiresSnapshot =
        changes.resetRequired ||
        changes.changes.some(
          (change) =>
            change.requiresSnapshot === true ||
            change.nodes === undefined ||
            change.deletedNodeIds === undefined,
        );
      let applied = true;
      if (requiresSnapshot) {
        const snapshot = await this.workspaceSyncClient.getSnapshot(signal);
        applied = await this.applyWorkspaceSyncSnapshot(projectId, snapshot, {
          expectedRevision: sinceRevision,
        });
        if (applied) outbox.configure(snapshot.mode, snapshot.revision, Date.now());
      } else if (changes.changes.length > 0) {
        applied = await this.applyWorkspaceSyncChanges(
          projectId,
          changes.changes,
          sinceRevision,
          changes.revision,
        );
        if (applied) {
          outbox.configure('v2', changes.revision, Date.now());
        } else {
          const snapshot = await this.workspaceSyncClient.getSnapshot(signal);
          applied = await this.applyWorkspaceSyncSnapshot(projectId, snapshot, {
            expectedRevision: sinceRevision,
          });
          if (applied) outbox.configure(snapshot.mode, snapshot.revision, Date.now());
        }
      } else {
        const revision = await persistence.advanceWorkspaceRevision(projectId, changes.revision);
        outbox.configure('v2', revision, Date.now());
      }
      if (applied) break;
    }
    this.workspaceSyncReadyProjects.add(projectId);
    this.workspaceSyncRetryAfterByProject.delete(projectId);
    this.workspaceSyncBootstrapErrorByProject.delete(projectId);
    return await this.getSyncSummary(projectId);
  }

  private async applyWorkspaceSyncChanges(
    projectId: string,
    changes: WorkspaceSyncChange[],
    expectedRevision: string,
    revision: string,
  ): Promise<boolean> {
    return await runSharedFileTreeExclusive(this.options.applicationId, () =>
      this.applyWorkspaceSyncChangesUnlocked(projectId, changes, expectedRevision, revision),
    );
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
      if (!state || state.unclassified || isUnclassifiedNode(node)) continue;
      if (node.type === 'file' && (!isSharedFileType(node.fileType) || !state.remoteId)) continue;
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
        rawNodeById.set(node.id, node);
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
              ? { fileType: node.fileType, ...(node.docType ? { docType: node.docType } : {}) }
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
            ...(node.type === 'file' ? { fileType: node.fileType, remoteId: node.remoteId } : {}),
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
      { mode: 'merge', expectedRevision, revision },
    );
    if (!result.applied) return false;
    this.invalidateRemoteOrphanScan(projectId);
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
          fileType: node.fileType,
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
    const pathConflictRemoteIds = new Set(
      result.pathConflicts.map((conflict) => conflict.remoteFileId),
    );
    for (const pathConflict of result.pathConflicts) {
      await persistence.putWorkspaceConflict(projectId, {
        id: `metadata-path:${revision}:${pathConflict.remoteFileId}`,
        projectId,
        fileId: pathConflict.localFileId,
        remoteFileId: pathConflict.remoteFileId,
        operationId: `changes:${revision}`,
        reason: '远端文件路径与本地未同步文件冲突；处理时会保留本地副本',
        createdAt: Date.now(),
      });
    }
    for (const fileId of result.conflictedFileIds) {
      if (pathConflictRemoteIds.has(fileId)) continue;
      if (!(await this.baseVfs.getNode(projectId, fileId))) continue;
      await persistence.putWorkspaceConflict(projectId, {
        id: `metadata-version:${revision}:${fileId}`,
        projectId,
        fileId,
        operationId: `changes:${revision}`,
        reason: '远端文件与本地未同步修改冲突，已保留本地版本',
        createdAt: Date.now(),
      });
    }
    for (const change of changes) {
      for (const operation of change.operations) {
        if (!operation.unclassified) continue;
        const state = await persistence.getFileSyncState(projectId, operation.nodeId);
        if (state?.unclassified && state.status === 'clean') {
          await persistence.putFileSyncState(projectId, {
            ...state,
            unclassifiedContentStale: true,
          });
          changedIds.add(operation.nodeId);
        }
      }
    }
    const changedFileIds = Array.from(new Set([...changedIds, ...deletedIds]));
    this.notifyWorkspace(projectId, {
      ...(deletedIds.size > 0 ? { recycleChanged: true } : {}),
      ...(changedFileIds.length > 0 ? { changedFileIds } : {}),
    });
    return true;
  }

  async listConflicts(projectId: string): Promise<WorkspaceConflictRecord[]> {
    if (!this.syncPersistence) return [];
    return await this.decorateWorkspaceConflicts(
      projectId,
      await this.syncPersistence.listWorkspaceConflicts(projectId),
    );
  }

  async resolveConflict(
    projectId: string,
    conflictId: string,
    resolution: 'keep-local' | 'accept-remote' | 'merged',
    mergedContent?: FileContent,
  ): Promise<void> {
    if (!this.syncPersistence) return;
    const conflict = await readConflictRecord(this.syncPersistence, projectId, conflictId);
    if (!conflict) return;
    const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
    const conflictedOperation = await readOutboxRecord(
      this.syncPersistence,
      projectId,
      conflict.operationId,
    );
    const conflictedOperations = conflictedOperation ? [conflictedOperation] : [];
    // Fetch first. The durable conflict and failed operation remain the recovery point
    // until either the remote value is applied or a replacement local operation exists.
    const snapshot = await this.workspaceSyncClient.getSnapshot();
    if (conflict.remoteFileId && conflict.remoteFileId !== conflict.fileId) {
      const localNode = await this.baseVfs.getNode(projectId, conflict.fileId);
      if (localNode) {
        const siblings = (await this.baseVfs.listTree(projectId)).filter(
          (node) => node.parentId === localNode.parentId && node.id !== localNode.id,
        );
        const occupiedNames = new Set(siblings.map((node) => node.name.toLocaleLowerCase()));
        const baseName = `${localNode.name} (本地冲突)`;
        let nextName = baseName;
        for (let index = 2; occupiedNames.has(nextName.toLocaleLowerCase()); index += 1) {
          nextName = `${baseName} ${index}`;
        }
        const previousState = await this.syncPersistence.getFileSyncState(projectId, localNode.id);
        const previousLink =
          localNode.type === 'file' && isSharedFileType(localNode.fileType)
            ? await this.loadDraftLink(projectId, localNode.id)
            : undefined;
        let renamed = false;
        try {
          const renamedNode = await this.baseVfs.rename(projectId, localNode.id, nextName);
          renamed = true;
          await this.syncPersistence.putFileSyncState(projectId, {
            ...(previousState ?? {}),
            fileId: renamedNode.id,
            ...(renamedNode.type === 'file' && renamedNode.fileType
              ? { fileType: renamedNode.fileType }
              : {}),
            ...(previousState?.remoteId ? { remoteId: previousState.remoteId } : {}),
            status: 'conflict',
            localRevision: Math.max(1, (previousState?.localRevision ?? 0) + 1),
            updatedAt: Date.now(),
          });
          const applied = await this.applyWorkspaceSyncSnapshot(projectId, snapshot);
          if (!applied) {
            throw new Error('远端版本在冲突处理期间再次变化，请重试');
          }
          outbox.configure(snapshot.mode, snapshot.revision, Date.now());
          await this.syncPersistence.putFileSyncState(projectId, {
            ...(previousState ?? {}),
            fileId: renamedNode.id,
            ...(renamedNode.type === 'file' && renamedNode.fileType
              ? { fileType: renamedNode.fileType }
              : {}),
            ...(previousState?.remoteId ? { remoteId: previousState.remoteId } : {}),
            status: 'pending',
            localRevision: Math.max(1, (previousState?.localRevision ?? 0) + 1),
            updatedAt: Date.now(),
          });
          if (renamedNode.type === 'file' && isSharedFileType(renamedNode.fileType)) {
            await this.saveDraftLink({
              ...(previousLink ?? {
                projectId,
                fileId: renamedNode.id,
                fileType: renamedNode.fileType,
                remoteId: previousState?.remoteId ?? renamedNode.id,
              }),
              projectId,
              fileId: renamedNode.id,
              fileType: renamedNode.fileType,
              syncStatus: 'pending',
              visibility: 'workspace',
              updatedAt: new Date().toISOString(),
            });
          }
          await this.recoverUnqueuedLocalWorkspaceChanges(projectId).catch((error) => {
            this.debug('workspace-sync:path-conflict-recovery-deferred', {
              projectId,
              conflictId,
              message: errorMessage(error),
            });
          });
        } catch (error) {
          if (renamed) {
            await this.baseVfs
              .rename(projectId, localNode.id, localNode.name)
              .catch(() => undefined);
          }
          if (previousState) {
            await this.syncPersistence.putFileSyncState(projectId, previousState);
          } else {
            await this.syncPersistence.deleteFileSyncState(projectId, localNode.id);
          }
          throw error;
        }
      } else {
        const applied = await this.applyWorkspaceSyncSnapshot(projectId, snapshot);
        if (!applied) throw new Error('远端版本在冲突处理期间再次变化，请重试');
        outbox.configure(snapshot.mode, snapshot.revision, Date.now());
      }
      await this.syncPersistence.deleteWorkspaceConflict(projectId, conflictId);
      this.notifyWorkspace(projectId);
      void outbox.flush();
      return;
    }
    if (resolution === 'accept-remote') {
      const affectedFileIds = new Set([
        conflict.fileId,
        ...conflictedOperations.flatMap((record) => record.aggregateIds),
      ]);
      const previousStates = new Map<string, WorkspaceFileSyncState>();
      for (const fileId of affectedFileIds) {
        const previousState = await this.syncPersistence.getFileSyncState(projectId, fileId);
        if (!previousState) continue;
        previousStates.set(fileId, previousState);
        const rest = { ...previousState };
        delete rest.lastError;
        await this.syncPersistence.putFileSyncState(projectId, {
          ...rest,
          status: 'metadata-only',
          ...(previousState.fileType
            ? { remoteContentRevision: `discard-local:${snapshot.revision}` }
            : {}),
          updatedAt: Date.now(),
        });
      }
      try {
        const applied = await this.applyWorkspaceSyncSnapshot(projectId, snapshot);
        if (!applied) throw new Error('远端版本在冲突处理期间再次变化，请重试');
        const remoteNode = snapshot.fileTree.nodes.find((node) => node.id === conflict.fileId);
        if (remoteNode?.type === 'file') {
          // Accepting the remote version must repair a missing local content
          // row before the durable conflict is removed. The force path is
          // intentional: the local value is being discarded by this action.
          await this.loadRemoteWorkspaceFile(projectId, conflict.fileId, { force: true });
        }
        outbox.configure(snapshot.mode, snapshot.revision, Date.now());
      } catch (error) {
        await Promise.all(
          Array.from(previousStates.values()).map((previousState) =>
            this.syncPersistence!.putFileSyncState(projectId, {
              ...previousState,
              status: 'conflict',
              updatedAt: Date.now(),
            }),
          ),
        );
        throw error;
      }
      await Promise.all([
        this.syncPersistence.deleteWorkspaceConflict(projectId, conflictId),
        ...conflictedOperations.map((record) =>
          this.syncPersistence!.deleteOutboxRecord(projectId, record.id),
        ),
      ]);
      this.notifyWorkspace(projectId);
      void outbox.flush();
      return;
    }
    if (resolution === 'keep-local' && conflictedOperations.length === 0) {
      const localFile = await this.baseVfs.getNode(projectId, conflict.fileId);
      if (localFile?.type === 'file') {
        const localLink = await this.loadDraftLink(projectId, conflict.fileId).catch(
          () => undefined,
        );
        const localContentState = await this.getLocalSharedFileContentState(
          projectId,
          localFile,
          localLink,
        );
        if (localContentState === 'missing') {
          throw createLocalContentMissingError(conflict.fileId);
        }
      }
    }
    const applied = await this.applyWorkspaceSyncSnapshot(projectId, snapshot);
    if (!applied) throw new Error('远端版本在冲突处理期间再次变化，请重试');
    outbox.configure(snapshot.mode, snapshot.revision, Date.now());

    if (resolution === 'keep-local' && conflictedOperations.length > 0) {
      const remoteNodeById = new Map(snapshot.fileTree.nodes.map((node) => [node.id, node]));
      const replacementIds: string[] = [];
      for (const record of conflictedOperations) {
        const command = record.payload as WorkspaceSyncCommitCommand;
        const operations = command.operations.map((operation) => {
          const remoteNode = remoteNodeById.get(operation.nodeId);
          const rest = { ...operation };
          delete rest.expectedNodeRevision;
          delete rest.expectedContentRevision;
          return {
            ...rest,
            ...(remoteNode?.nodeRevision ? { expectedNodeRevision: remoteNode.nodeRevision } : {}),
            ...(remoteNode?.contentRevision
              ? { expectedContentRevision: remoteNode.contentRevision }
              : {}),
          } satisfies WorkspaceSyncOperation;
        });
        for (const fileId of record.aggregateIds) {
          const currentState = await this.syncPersistence.getFileSyncState(projectId, fileId);
          const operation = operations.find((candidate) => candidate.nodeId === fileId);
          if (!currentState && !operation) continue;
          const remoteNode = remoteNodeById.get(fileId);
          const stateForRebase: WorkspaceFileSyncState = currentState ?? {
            fileId,
            ...(operation?.fileType ? { fileType: operation.fileType } : {}),
            ...(operation?.remoteId ? { remoteId: operation.remoteId } : {}),
            status: 'pending',
            localRevision: record.localRevisions[fileId] ?? 0,
            updatedAt: Date.now(),
          };
          const rest = { ...stateForRebase };
          delete rest.remoteNodeRevision;
          delete rest.remoteContentRevision;
          delete rest.lastError;
          await this.syncPersistence.putFileSyncState(projectId, {
            ...rest,
            status: 'pending',
            ...(remoteNode?.nodeRevision ? { remoteNodeRevision: remoteNode.nodeRevision } : {}),
            ...(remoteNode?.contentRevision
              ? { remoteContentRevision: remoteNode.contentRevision }
              : {}),
            updatedAt: Date.now(),
          });
        }
        const operationId = this.createWorkspaceOperationId();
        const transactionId = this.createWorkspaceOperationId();
        const recordWithoutError = { ...record };
        delete recordWithoutError.lastError;
        replacementIds.push(operationId);
        await outbox.enqueue({
          ...recordWithoutError,
          id: operationId,
          transactionId,
          state: 'pending',
          payload: {
            ...command,
            operationId,
            transactionId,
            baseRevision: snapshot.revision,
            operations,
          },
          attempts: 0,
          nextAttemptAt: Date.now(),
          updatedAt: Date.now(),
        });
      }
      await Promise.all([
        this.syncPersistence.deleteWorkspaceConflict(projectId, conflictId),
        ...conflictedOperations.flatMap((record) =>
          record.aggregateIds.map((fileId) =>
            this.syncPersistence!.deleteWorkspaceConflict(
              projectId,
              `metadata-path:${snapshot.revision}:${fileId}`,
            ),
          ),
        ),
        ...conflictedOperations.map((record) =>
          this.syncPersistence!.deleteOutboxRecord(projectId, record.id),
        ),
      ]);
      this.debug('workspace-sync:conflict-rebased', {
        projectId,
        conflictId,
        replacedOperations: conflictedOperations.length,
        replacementIds,
      });
      this.notifyWorkspace(projectId);
      void outbox.flush();
      return;
    }
    const localNode = await this.baseVfs.getNode(projectId, conflict.fileId);
    if (resolution === 'keep-local' && localNode?.type === 'directory') {
      const remoteNode = snapshot.fileTree.nodes.find((node) => node.id === conflict.fileId);
      const currentState = await this.syncPersistence.getFileSyncState(projectId, conflict.fileId);
      const localRevision = Math.max(1, currentState?.localRevision ?? 0);
      await this.syncPersistence.putFileSyncState(projectId, {
        ...(currentState ?? {}),
        fileId: localNode.id,
        status: 'pending',
        localRevision,
        ...(remoteNode?.nodeRevision ? { remoteNodeRevision: remoteNode.nodeRevision } : {}),
        updatedAt: Date.now(),
      });
      await this.queueWorkspaceOperations(
        projectId,
        [
          {
            kind: 'metadata',
            nodeId: localNode.id,
            ...(remoteNode?.nodeRevision ? { expectedNodeRevision: remoteNode.nodeRevision } : {}),
            node: fsNodeToWorkspaceManifestNode(localNode, {
              ...(remoteNode?.nodeRevision ? { nodeRevision: remoteNode.nodeRevision } : {}),
            }),
          },
        ],
        { [localNode.id]: localRevision },
      );
      await this.syncPersistence.deleteWorkspaceConflict(projectId, conflictId);
      this.notifyWorkspace(projectId);
      void outbox.flush();
      return;
    }
    const content =
      resolution === 'merged' && mergedContent !== undefined
        ? mergedContent
        : await this.baseVfs.readFile(projectId, conflict.fileId);
    const remoteNode = snapshot.fileTree.nodes.find((node) => node.id === conflict.fileId);
    const currentState = await this.syncPersistence.getFileSyncState(projectId, conflict.fileId);
    if (currentState) {
      const rest = { ...currentState };
      delete rest.remoteNodeRevision;
      delete rest.remoteContentRevision;
      delete rest.lastError;
      await this.syncPersistence.putFileSyncState(projectId, {
        ...rest,
        status: 'clean',
        ...(remoteNode?.nodeRevision ? { remoteNodeRevision: remoteNode.nodeRevision } : {}),
        ...(remoteNode?.contentRevision
          ? { remoteContentRevision: remoteNode.contentRevision }
          : {}),
        updatedAt: Date.now(),
      });
    }
    // writeFile persists a fresh, uniquely identified outbox operation before the old
    // conflict is removed. If it fails, the original conflict remains actionable.
    await this.writeFile(projectId, conflict.fileId, content!);
    await Promise.all([
      this.syncPersistence.deleteWorkspaceConflict(projectId, conflictId),
      this.syncPersistence.deleteWorkspaceConflict(
        projectId,
        `metadata-path:${snapshot.revision}:${conflict.fileId}`,
      ),
      ...conflictedOperations.map((record) =>
        this.syncPersistence!.deleteOutboxRecord(projectId, record.id),
      ),
    ]);
    this.notifyWorkspace(projectId);
    void outbox.flush();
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
    const apiNodes = nodes.filter((node) => node.type === 'file' && node.fileType === 'api');
    if (apiNodes.length === 0) {
      return nodes;
    }
    return nodes.map((node): FSNodeMetadata => {
      if (node.type !== 'file' || node.fileType !== 'api') {
        return node;
      }
      const link = linkByFileId.get(node.id);
      const remoteId = link?.remoteId ?? node.id;
      const cached = this.apiSwaggerDocCache.get(remoteId);
      return cached?.hasSwaggerDoc ? { ...node, hasSwaggerDoc: true } : node;
    });
  }

  async refreshRemoteFileTree(projectId: string): Promise<LocodeRemoteFileTreeRefreshResult> {
    if (await this.shouldUseWorkspaceSyncV2(projectId)) {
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
    const inflightHydrate = this.hydratePromisesByProject.get(projectId);
    if (inflightHydrate) {
      await inflightHydrate.catch(() => undefined);
    }
    this.clearSharedFileTreeCaches(projectId);
    const result = await this.hydrateSharedFileTree(projectId, {
      force: true,
      refreshRemoteMetadata: true,
    });
    const changedFileIds = result?.hydratedFileIds ?? [];
    const changed = Boolean(result?.changed || changedFileIds.length > 0);
    this.debug('refresh-remote-file-tree:done', {
      projectId,
      changed,
      changedFileIds,
      skippedFileIds: result?.skippedFileIds ?? [],
    });
    return {
      changed,
      changedFileIds,
      ...(result?.manifest.updatedAt ? { workspaceRevision: result.manifest.updatedAt } : {}),
    };
  }

  async syncSharedFileTree(
    projectId: string,
    mode: SharedFileTreeSyncMode,
  ): Promise<SharedFileTreeSyncResult> {
    if (await this.shouldUseWorkspaceSyncV2(projectId)) {
      const before = await this.getSnapshot(projectId);
      if (mode === 'pushLocal' || mode === 'merge') {
        await this.flushPendingChanges(projectId);
      }
      if (mode === 'pullManifest' || mode === 'merge') {
        await this.requestRemotePull(projectId);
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
            previous.remoteNodeRevision !== node.remoteNodeRevision ||
            previous.remoteContentRevision !== node.remoteContentRevision ||
            previous.contentCached !== node.contentCached
          );
        })
        .map((node) => node.id);
      for (const node of before.nodes) {
        if (!afterIds.has(node.id)) changedFileIds.push(node.id);
      }
      return {
        localChanged: before.version !== after.version,
        manifestChanged: mode !== 'pullManifest',
        changedFileIds,
        skippedFileIds: [],
      };
    }
    if (mode === 'pullManifest') {
      return await this.pullSharedFileTreeFromManifest(projectId);
    }
    if (mode === 'pushLocal') {
      return await this.syncSharedFileTreeFromLocal(projectId, [], 'manual:pushLocal');
    }

    const pulled = await this.pullSharedFileTreeFromManifest(projectId);
    const pushed = await this.syncSharedFileTreeFromLocal(projectId, [], 'manual:merge');
    return {
      localChanged: pulled.localChanged || pushed.localChanged,
      manifestChanged: pulled.manifestChanged || pushed.manifestChanged,
      changedFileIds: Array.from(new Set([...pulled.changedFileIds, ...pushed.changedFileIds])),
      skippedFileIds: Array.from(new Set([...pulled.skippedFileIds, ...pushed.skippedFileIds])),
    };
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
    const localById = new Map(local.nodes.map((node) => [node.id, node]));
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
      if (!localById.has(manifestNode.id)) {
        manifestOnly.push(sharedManifestNodeToDiffItem(manifestNode, 'manifestOnly'));
      }
    }

    return {
      localNodeCount: local.nodes.length,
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

  async scanRemoteOrphans(projectId: string): Promise<RemoteOrphanScanResult> {
    const scanGeneration = (this.remoteOrphanScanGenerationByProject.get(projectId) ?? 0) + 1;
    this.remoteOrphanScanGenerationByProject.set(projectId, scanGeneration);
    this.remoteOrphanScanCacheByProject.delete(projectId);

    const sources: RemoteOrphanScanError['source'][] = [
      'page',
      'api',
      'flow',
      'recycle',
      'document',
    ];
    const settled = await Promise.allSettled([
      this.fetchAllRows('/page/info/draft/query', { applicationId: this.options.applicationId }),
      this.fetchAllRows('/dde/info/draft/query', { applicationId: this.options.applicationId }),
      this.fetchAllRows('/flow/define/draft/query', { applicationId: this.options.applicationId }),
      this.fetchSharedRecycleRemoteIds(),
      this.fetchDocumentRows(),
    ]);
    const errors: RemoteOrphanScanError[] = [];
    settled.forEach((entry, index) => {
      if (entry.status === 'rejected') {
        errors.push({ source: sources[index] ?? 'page', message: errorMessage(entry.reason) });
      }
    });
    const recycleResult = settled[3];
    if (!recycleResult || recycleResult.status !== 'fulfilled') {
      const result: RemoteOrphanScanResult = {
        status: 'error',
        items: [],
        errors,
        scannedAt: new Date().toISOString(),
      };
      if (this.remoteOrphanScanGenerationByProject.get(projectId) === scanGeneration) {
        this.remoteOrphanScanCacheByProject.set(projectId, { result, refs: new Map() });
      }
      return result;
    }

    const pageRows = settled[0]?.status === 'fulfilled' ? settled[0].value : [];
    const apiRows = settled[1]?.status === 'fulfilled' ? settled[1].value : [];
    const flowRows = settled[2]?.status === 'fulfilled' ? settled[2].value : [];
    const allRefs = this.buildSharedRemoteDraftRefs(
      pageRows,
      apiRows,
      flowRows,
      recycleResult.value,
      settled[4]?.status === 'fulfilled' ? settled[4].value : [],
    );
    const storageState = await this.readSharedFileTreeManifestStorage(
      projectId,
      'scanRemoteOrphans',
      { force: true },
    );
    const manifestRemoteIds = new Set(
      storageState.manifest.nodes.flatMap((node) => (node.type === 'file' ? [node.remoteId] : [])),
    );
    const tombstoneIds = new Set(storageState.manifest.tombstones.map((item) => item.id));
    const tombstoneRemoteIds = new Set(
      storageState.manifest.tombstones.flatMap((item) => (item.remoteId ? [item.remoteId] : [])),
    );
    const localNodes = await this.baseVfs.listTree(projectId);
    const localSnapshotByRemoteId = new Map<string, FSNodeMetadata>();
    await Promise.all(
      localNodes.map(async (node) => {
        if (node.type !== 'file' || !isSharedFileType(node.fileType)) {
          return;
        }
        const link = await this.loadDraftLink(projectId, node.id).catch(() => undefined);
        if (link?.visibility === 'recovery') {
          localSnapshotByRemoteId.set(link.remoteId, node);
        }
      }),
    );
    const occupiedPaths = new Set(localNodes.map((node) => node.path.toLocaleLowerCase()));
    const orphanRefs = new Map<string, RemoteDraftRef>();
    const items: RemoteOrphanDraftMetadata[] = [];
    const candidates = Array.from(allRefs.values())
      .filter(
        (remote) =>
          !manifestRemoteIds.has(remote.id) &&
          !tombstoneIds.has(remote.id) &&
          !tombstoneRemoteIds.has(remote.id),
      )
      .sort(
        (left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id),
      );
    for (const remote of candidates) {
      orphanRefs.set(remote.id, remote);
      const localSnapshot = localSnapshotByRemoteId.get(remote.id);
      const proposed = localSnapshot
        ? {
            name: localSnapshot.name,
            path: localSnapshot.path,
            conflict: false,
          }
        : uniqueRemoteOrphanName(remote.name, remote.id, remote.fileType, occupiedPaths);
      items.push({
        remoteId: remote.id,
        name: remote.name,
        fileType: remote.fileType,
        proposedName: proposed.name,
        proposedPath: proposed.path,
        pathConflict: proposed.conflict,
        hasLocalSnapshot: Boolean(localSnapshot),
        ...(remote.createdAt !== undefined ? { createdAt: remote.createdAt } : {}),
        ...(remote.updatedAt !== undefined ? { updatedAt: remote.updatedAt } : {}),
      });
    }
    const result: RemoteOrphanScanResult = {
      status: errors.length > 0 ? 'partial' : 'complete',
      items,
      errors,
      scannedAt: new Date().toISOString(),
    };
    if (this.remoteOrphanScanGenerationByProject.get(projectId) === scanGeneration) {
      this.remoteOrphanScanCacheByProject.set(projectId, { result, refs: orphanRefs });
    }
    this.debug('remote-orphan:scan', {
      projectId,
      status: result.status,
      items: items.length,
      failures: errors.length,
    });
    return result;
  }

  async restoreRemoteOrphans(
    projectId: string,
    remoteIds: string[],
  ): Promise<RemoteOrphanBatchResult> {
    const requestedIds = Array.from(new Set(remoteIds.map((id) => id.trim()).filter(Boolean)));
    if (requestedIds.length === 0) {
      return { succeededRemoteIds: [], failures: [] };
    }
    const scan =
      this.remoteOrphanScanCacheByProject.get(projectId) ??
      (await this.scanRemoteOrphans(projectId).then(() =>
        this.remoteOrphanScanCacheByProject.get(projectId),
      ));
    const failures: RemoteOrphanBatchFailure[] = [];
    const refs = requestedIds.flatMap((remoteId): RemoteDraftRef[] => {
      const remote = scan?.refs.get(remoteId);
      if (remote) {
        return [remote];
      }
      failures.push({
        remoteId,
        code: 'REMOTE_ORPHAN_NOT_FOUND',
        message: `未找到远端孤儿草稿: ${remoteId}`,
      });
      return [];
    });
    if (refs.length === 0) {
      return { succeededRemoteIds: [], failures };
    }

    return await runSharedFileTreeExclusive(this.options.applicationId, async () => {
      const storageState = await this.readSharedFileTreeManifestStorage(
        projectId,
        'restoreRemoteOrphans',
        { force: true },
      );
      const manifestRemoteIds = new Set(
        storageState.manifest.nodes.flatMap((node) =>
          node.type === 'file' ? [node.remoteId] : [],
        ),
      );
      const localNodes = await this.baseVfs.listTree(projectId);
      const localByRemoteId = new Map<string, { node: FSNodeMetadata; link: LocodeDraftLink }>();
      await Promise.all(
        localNodes.map(async (node) => {
          if (node.type !== 'file' || !isSharedFileType(node.fileType)) {
            return;
          }
          const link = await this.loadDraftLink(projectId, node.id).catch(() => undefined);
          if (link?.visibility === 'recovery') {
            localByRemoteId.set(link.remoteId, { node, link });
          }
        }),
      );

      type RestoreCandidate = {
        remote: RemoteDraftRef;
        loaded: LoadedSharedFileContent;
        localSnapshot?: { node: FSNodeMetadata; link: LocodeDraftLink } | undefined;
      };
      const candidates: RestoreCandidate[] = [];
      await mapWithConcurrency(refs, 4, async (remote) => {
        if (manifestRemoteIds.has(remote.id)) {
          failures.push({
            remoteId: remote.id,
            code: 'REMOTE_ORPHAN_NOT_FOUND',
            message: '该草稿已存在于 Manifest，不再属于孤儿草稿',
          });
          return;
        }
        const localSnapshot = localByRemoteId.get(remote.id);
        if (localSnapshot) {
          try {
            const content = await this.baseVfs.readFile(projectId, localSnapshot.node.id);
            candidates.push({
              remote,
              localSnapshot,
              loaded: {
                fileType: isSharedFileType(localSnapshot.node.fileType)
                  ? localSnapshot.node.fileType
                  : remote.fileType,
                content,
                ...(remote.lastUpdateTime ? { lastUpdateTime: remote.lastUpdateTime } : {}),
                ...(remote.updatedAt !== undefined ? { remoteUpdatedAt: remote.updatedAt } : {}),
              },
            });
            return;
          } catch (error) {
            failures.push({
              remoteId: remote.id,
              code: 'REMOTE_ORPHAN_CONTENT_FAILED',
              message: `读取本地恢复快照失败: ${errorMessage(error)}`,
            });
            return;
          }
        }
        const orphanNode: SharedFileTreeFileNode = {
          id: remote.id,
          type: 'file',
          fileType: remote.fileType,
          ...(remote.docType ? { docType: remote.docType } : {}),
          name: remote.name,
          parentId: null,
          remoteId: remote.id,

          createdAt: remote.createdAt ?? Date.now(),
          updatedAt: remote.updatedAt ?? remote.createdAt ?? Date.now(),
          ...(remote.lastUpdateTime ? { lastUpdateTime: remote.lastUpdateTime } : {}),
          ...(remote.updatedAt !== undefined ? { remoteUpdatedAt: remote.updatedAt } : {}),
        };
        try {
          const loaded = await this.loadSharedFileContent(orphanNode, remote);
          if (!loaded) {
            throw new Error('远端草稿内容为空');
          }
          candidates.push({ remote, loaded });
        } catch (error) {
          failures.push({
            remoteId: remote.id,
            code: 'REMOTE_ORPHAN_CONTENT_FAILED',
            message: errorMessage(error),
          });
        }
      });

      const occupiedPaths = new Set(localNodes.map((node) => node.path.toLocaleLowerCase()));
      const occupiedIds = new Set(localNodes.map((node) => node.id));
      const restored: Array<{
        remote: RemoteDraftRef;
        node: FSNodeMetadata;
        previousLink?: LocodeDraftLink | undefined;
        created: boolean;
      }> = [];
      const manifestNodes: SharedFileTreeFileNode[] = [];
      for (const candidate of candidates.sort(
        (left, right) =>
          left.remote.name.localeCompare(right.remote.name) ||
          left.remote.id.localeCompare(right.remote.id),
      )) {
        const { remote, loaded, localSnapshot } = candidate;
        let pendingNode: FSNodeMetadata | undefined;
        let pendingCreated = false;
        let pendingReservedPath: string | undefined;
        const previousLink = localSnapshot?.link;
        try {
          let node: FSNodeMetadata;
          let created = false;
          if (localSnapshot) {
            node = localSnapshot.node;
          } else {
            const proposed = uniqueRemoteOrphanName(
              remote.name,
              remote.id,
              loaded.fileType,
              occupiedPaths,
            );
            pendingReservedPath = proposed.path.toLocaleLowerCase();
            let fileId = remote.id;
            let suffix = 1;
            while (occupiedIds.has(fileId)) {
              fileId = `${remote.id}-recovered-${suffix}`;
              suffix += 1;
            }
            node = await this.baseVfs.createFile(
              projectId,
              null,
              proposed.name,
              loaded.fileType,
              loaded.content,
              { id: fileId, ...(remote.docType ? { docType: remote.docType } : {}) },
            );
            occupiedIds.add(node.id);
            created = true;
            pendingNode = node;
            pendingCreated = true;
          }
          const digest = getDraftDigest(node, loaded.content);
          await this.saveDraftLink({
            projectId,
            fileId: node.id,
            fileType: loaded.fileType,
            remoteId: remote.id,
            syncStatus: 'synced',
            visibility: 'workspace',
            lastSyncedDigest: digest,
            lastPublishedDigest: previousLink?.lastPublishedDigest ?? digest,
            ...(loaded.lastUpdateTime ? { lastRemoteUpdateTime: loaded.lastUpdateTime } : {}),
            ...(loaded.remoteUpdatedAt !== undefined
              ? { lastRemoteUpdatedAt: loaded.remoteUpdatedAt }
              : {}),
            createdAt:
              previousLink?.createdAt ?? new Date(remote.createdAt ?? node.createdAt).toISOString(),
            updatedAt: new Date(remote.updatedAt ?? node.updatedAt).toISOString(),
          });
          restored.push({ remote, node, previousLink, created });
          pendingNode = undefined;
          pendingCreated = false;
          pendingReservedPath = undefined;
          manifestNodes.push({
            id: node.id,
            type: 'file',
            fileType: loaded.fileType,
            ...(remote.docType ? { docType: remote.docType } : {}),
            name: node.name,
            parentId: null,
            remoteId: remote.id,

            createdAt: remote.createdAt ?? node.createdAt,
            updatedAt: remote.updatedAt ?? node.updatedAt,
            ...(loaded.lastUpdateTime ? { lastUpdateTime: loaded.lastUpdateTime } : {}),
            ...(loaded.remoteUpdatedAt !== undefined
              ? { remoteUpdatedAt: loaded.remoteUpdatedAt }
              : {}),
          });
        } catch (error) {
          if (pendingNode) {
            try {
              if (pendingCreated) {
                await this.baseVfs.deleteFile(projectId, pendingNode.id);
                await this.removeDraftLink(projectId, pendingNode.id);
                occupiedIds.delete(pendingNode.id);
                occupiedPaths.delete(pendingNode.path.toLocaleLowerCase());
              } else if (previousLink) {
                await this.saveDraftLink(previousLink);
              }
            } catch (rollbackError) {
              failures.push({
                remoteId: remote.id,
                code: 'REMOTE_ORPHAN_LOCAL_ROLLBACK_FAILED',
                message: errorMessage(rollbackError),
              });
            }
          }
          if (pendingReservedPath) {
            occupiedPaths.delete(pendingReservedPath);
          }
          failures.push({
            remoteId: remote.id,
            code: 'REMOTE_ORPHAN_PATH_CONFLICT',
            message: errorMessage(error),
          });
        }
      }

      if (restored.length === 0) {
        return { succeededRemoteIds: [], failures };
      }
      const updatedBy = this.options.getUserCode?.();
      const restoredRemoteIds = new Set(restored.map((item) => item.remote.id));
      const nextManifest: SharedFileTreeManifest = {
        ...storageState.manifest,
        updatedAt: new Date().toISOString(),
        ...(updatedBy ? { updatedBy } : {}),
        nodes: [
          ...storageState.manifest.nodes.filter(
            (node) => node.type !== 'file' || !restoredRemoteIds.has(node.remoteId),
          ),
          ...manifestNodes,
        ],
        tombstones: storageState.manifest.tombstones.filter(
          (item) => !restoredRemoteIds.has(item.id) && !restoredRemoteIds.has(item.remoteId ?? ''),
        ),
      };
      try {
        await this.writeSharedFileTreeManifest(projectId, nextManifest, storageState);
        await this.verifySharedFileTreeNodes(projectId, manifestNodes, 'restoreRemoteOrphans');
      } catch (error) {
        for (const item of restored) {
          try {
            if (item.created) {
              await this.baseVfs.deleteFile(projectId, item.node.id);
              await this.removeDraftLink(projectId, item.node.id);
            } else if (item.previousLink) {
              await this.saveDraftLink(item.previousLink);
            }
          } catch (rollbackError) {
            failures.push({
              remoteId: item.remote.id,
              code: 'REMOTE_ORPHAN_LOCAL_ROLLBACK_FAILED',
              message: errorMessage(rollbackError),
            });
          }
          failures.push({
            remoteId: item.remote.id,
            code: 'REMOTE_ORPHAN_MANIFEST_CONFLICT',
            message: errorMessage(error),
          });
        }
        this.invalidateRemoteOrphanScan(projectId);
        return { succeededRemoteIds: [], failures };
      }
      this.hydratedManifestUpdatedAtByProject.set(projectId, nextManifest.updatedAt);
      this.markSharedFileTreeHydrated(projectId);
      this.invalidateRemoteOrphanScan(projectId);
      return {
        succeededRemoteIds: restored.map((item) => item.remote.id),
        failures,
      };
    });
  }

  async recycleRemoteOrphans(
    projectId: string,
    remoteIds: string[],
  ): Promise<RemoteOrphanBatchResult> {
    const requestedIds = Array.from(new Set(remoteIds.map((id) => id.trim()).filter(Boolean)));
    if (requestedIds.length === 0) {
      return { succeededRemoteIds: [], failures: [] };
    }
    const scanCache =
      this.remoteOrphanScanCacheByProject.get(projectId) ??
      (await this.scanRemoteOrphans(projectId).then(() =>
        this.remoteOrphanScanCacheByProject.get(projectId),
      ));
    if (!scanCache || scanCache.result.status !== 'complete') {
      return {
        succeededRemoteIds: [],
        failures: requestedIds.map((remoteId) => ({
          remoteId,
          code: 'REMOTE_ORPHAN_SCAN_INCOMPLETE',
          message: '孤儿草稿扫描不完整，已禁止批量回收',
        })),
      };
    }
    const failures: RemoteOrphanBatchFailure[] = [];
    const refs = requestedIds.flatMap((remoteId): RemoteDraftRef[] => {
      const remote = scanCache.refs.get(remoteId);
      if (remote) {
        return [remote];
      }
      failures.push({
        remoteId,
        code: 'REMOTE_ORPHAN_NOT_FOUND',
        message: `未找到远端孤儿草稿: ${remoteId}`,
      });
      return [];
    });
    if (refs.length === 0) {
      return { succeededRemoteIds: [], failures };
    }

    return await runSharedFileTreeExclusive(this.options.applicationId, async () => {
      const storageState = await this.readSharedFileTreeManifestStorage(
        projectId,
        'recycleRemoteOrphans',
        { force: true },
      );
      const manifestRemoteIds = new Set(
        storageState.manifest.nodes.flatMap((node) =>
          node.type === 'file' ? [node.remoteId] : [],
        ),
      );
      const succeeded: RemoteDraftRef[] = [];
      await mapWithConcurrency(refs, 4, async (remote) => {
        if (manifestRemoteIds.has(remote.id)) {
          failures.push({
            remoteId: remote.id,
            code: 'REMOTE_ORPHAN_NOT_FOUND',
            message: '该草稿已进入 Manifest，不能作为孤儿草稿回收',
          });
          return;
        }
        try {
          await this.recycleRemoteFile(remote.fileType, remote.id);
          succeeded.push(remote);
        } catch (error) {
          failures.push({
            remoteId: remote.id,
            code: 'REMOTE_ORPHAN_RECYCLE_FAILED',
            message: errorMessage(error),
          });
        }
      });
      if (succeeded.length === 0) {
        return { succeededRemoteIds: [], failures };
      }
      const deletedAt = new Date().toISOString();
      const deletedBy = this.options.getUserCode?.();
      const tombstones: SharedFileTreeTombstone[] = succeeded.map((remote) => ({
        id: remote.id,
        remoteId: remote.id,
        fileType: remote.fileType,
        deletedAt,
        ...(deletedBy ? { deletedBy } : {}),
      }));
      const nextManifest = addSharedTombstones(
        {
          ...storageState.manifest,
          updatedAt: deletedAt,
          ...(deletedBy ? { updatedBy: deletedBy } : {}),
        },
        tombstones,
      );
      try {
        await this.writeSharedFileTreeManifest(projectId, nextManifest, storageState);
        await this.verifySharedFileTreeTombstones(projectId, tombstones, 'recycleRemoteOrphans');
      } catch (error) {
        for (const remote of succeeded) {
          failures.push({
            remoteId: remote.id,
            code: 'REMOTE_ORPHAN_MANIFEST_CONFLICT',
            message: errorMessage(error),
          });
        }
        this.invalidateRemoteOrphanScan(projectId);
        this.invalidateSharedRecycleRemoteIdsCache();
        return { succeededRemoteIds: [], failures };
      }

      const succeededIds = new Set(succeeded.map((item) => item.id));
      const localNodes = await this.baseVfs.listTree(projectId);
      for (const node of localNodes) {
        if (node.type !== 'file' || !isSharedFileType(node.fileType)) {
          continue;
        }
        const link = await this.loadDraftLink(projectId, node.id).catch(() => undefined);
        if (link?.visibility !== 'recovery' || !succeededIds.has(link.remoteId)) {
          continue;
        }
        await this.baseVfs.deleteFile(projectId, node.id).catch((error) => {
          failures.push({
            remoteId: link.remoteId,
            code: 'REMOTE_ORPHAN_LOCAL_ROLLBACK_FAILED',
            message: `清理本地恢复快照失败: ${errorMessage(error)}`,
          });
        });
        await this.removeDraftLink(projectId, node.id).catch(() => undefined);
      }
      this.invalidateSharedRecycleRemoteIdsCache();
      this.invalidateRemoteOrphanScan(projectId);
      this.hydratedManifestUpdatedAtByProject.set(projectId, nextManifest.updatedAt);
      this.markSharedFileTreeHydrated(projectId);
      return { succeededRemoteIds: succeeded.map((item) => item.id), failures };
    });
  }

  async createFile(
    projectId: string,
    parentId: string | null,
    name: string,
    fileType: FileType,
    content: FileContent,
    options?: CreateFileOptions,
  ): Promise<FSNodeMetadata> {
    if (parentId === UNCLASSIFIED_ROOT_ID) throw new Error('未归类不是普通目录，请选择文件目录');
    const useWorkspaceSyncV2 = await this.shouldUseWorkspaceSyncV2(projectId);
    if (
      isDocumentFileType(fileType) &&
      !useWorkspaceSyncV2 &&
      !(parentId && isAgentRuntimeNode(await this.baseVfs.getNode(projectId, parentId)))
    ) {
      throw new Error('普通文档需要 Workspace V2 同步');
    }
    const node = await this.baseVfs.createFile(projectId, parentId, name, fileType, content, {
      ...options,
      ...(isDocumentFileType(fileType)
        ? {
            id: options?.id ?? crypto.randomUUID().replace(/-/g, ''),
            docType: options?.docType ?? documentTypeForFile(fileType),
          }
        : {}),
    });
    if (isAgentRuntimeNode(node)) {
      return node;
    }
    if (isSharedFileType(fileType)) {
      if (
        fileType === 'flow' &&
        getFlowSaveBlockReason(isFlowDocument(content) ? content : undefined)
      ) {
        return node;
      }
      const lastSyncedDigest = getDraftDigest(node, content);
      const pendingLink: LocodeDraftLink = {
        projectId,
        fileId: node.id,
        fileType,
        remoteId: node.id,
        syncStatus: 'pending',
        lastSyncedDigest,
      };
      await this.saveDraftLink(pendingLink);
      if (useWorkspaceSyncV2 && this.syncPersistence) {
        await this.syncPersistence.putFileSyncState(projectId, {
          fileId: node.id,
          fileType,
          remoteId: node.id,
          status: 'pending',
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

      if (fileType === REACT_PAGE_FILE_TYPE) {
        await this.syncReactPageDraft(projectId, node, content, pendingLink);
      } else if (isPageSchemaFileType(fileType)) {
        await this.syncPageDraft(projectId, node, content, pendingLink);
      } else if (fileType === 'api') {
        await this.syncApiDraft(projectId, node, content, pendingLink);
      } else {
        await this.syncFlowDraft(projectId, node, content, pendingLink);
      }
      await this.syncSharedFileTreeFromLocal(projectId, [], `createFile:${fileType}:${name}`);
    }
    return node;
  }

  private loadRemoteWorkspaceFile(
    projectId: string,
    fileId: string,
    options: { force?: boolean; localError?: unknown } = {},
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
    options: { force?: boolean; localError?: unknown },
  ): Promise<FileContent> {
    if (this.disposed) throw new DOMException('Workspace adapter disposed', 'AbortError');
    await this.ensureWorkspaceSyncReady(projectId);
    if (this.workspaceSyncModeByProject.get(projectId) !== 'v2') {
      throw options.localError ?? new Error(`工作区未启用 V2 远端内容加载: ${fileId}`);
    }
    const [node, state, link] = await Promise.all([
      this.baseVfs.getNode(projectId, fileId),
      this.syncPersistence!.getFileSyncState(projectId, fileId),
      this.loadDraftLink(projectId, fileId).catch(() => undefined),
    ]);
    const canReadRemote =
      state?.status === 'metadata-only' || state?.status === 'clean' || options.force === true;
    if (
      !node ||
      node.type !== 'file' ||
      !isSharedFileType(node.fileType) ||
      !state?.remoteId ||
      !canReadRemote
    ) {
      throw options.localError ?? new Error(`文件不能从远端安全加载: ${fileId}`);
    }
    const response = await this.workspaceSyncClient.getContents(
      [
        {
          remoteId: state.remoteId,
          fileType: node.fileType,
          ...(state.remoteContentRevision ? { contentRevision: state.remoteContentRevision } : {}),
        },
      ],
      signal,
    );
    const item = response.items[0];
    if (item?.status !== 'ok' || !item.draft) {
      throw new Error(`远端文件内容不存在: ${node.path}`);
    }
    const sharedNode: SharedFileTreeFileNode = {
      id: node.id,
      type: 'file',
      fileType: node.fileType,
      ...(node.docType ? { docType: node.docType } : {}),
      name: node.name,
      parentId: node.parentId,
      ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
      remoteId: state.remoteId,

      createdAt: node.createdAt,
      updatedAt: node.updatedAt,
    };
    const loaded = this.decodeSharedFileContent(sharedNode, item.draft);
    if (!loaded) throw new Error(`不支持的远端文件类型: ${node.fileType}`);
    if (signal.aborted || this.disposed) {
      throw signal.reason ?? new DOMException('Workspace adapter disposed', 'AbortError');
    }
    try {
      await this.syncPersistence!.writeRemoteFileAtomic(projectId, fileId, loaded.content, {
        ...state,
        status: 'clean',
        unclassifiedContentStale: false,
        updatedAt: Date.now(),
      });
    } catch (error) {
      if (options.force) throw error;
      const currentLocal = await this.baseVfs.readFile(projectId, fileId).catch(() => undefined);
      if (currentLocal !== undefined) return currentLocal;
      throw error;
    }
    await this.saveDraftLink({
      projectId,
      fileId,
      fileType: loaded.fileType,
      remoteId: state.remoteId,
      syncStatus: 'synced',
      visibility: isUnclassifiedNode(node) ? 'unclassified' : 'workspace',
      lastSyncedDigest: getDraftDigest(node, loaded.content),
      ...(link?.lastPublishedDigest ? { lastPublishedDigest: link.lastPublishedDigest } : {}),
      ...(loaded.lastUpdateTime ? { lastRemoteUpdateTime: loaded.lastUpdateTime } : {}),
      ...(loaded.remoteUpdatedAt !== undefined
        ? { lastRemoteUpdatedAt: loaded.remoteUpdatedAt }
        : {}),
      ...(link?.createdAt ? { createdAt: link.createdAt } : {}),
      updatedAt: new Date().toISOString(),
    });
    if (loaded.reactPageProject) {
      const localById = new Map(
        (await this.baseVfs.listTree(projectId)).map((localNode) => [localNode.id, localNode]),
      );
      await this.ensureReactPageProjectModules(projectId, node, loaded.reactPageProject, localById);
    }
    this.notifyWorkspace(projectId);
    return loaded.content;
  }

  async readFile(projectId: string, fileId: string): Promise<FileContent> {
    await this.materializeUnclassifiedFile(projectId, fileId);
    try {
      return await this.baseVfs.readFile(projectId, fileId);
    } catch (localError) {
      if (!this.options.workspaceSyncV2 || !this.syncPersistence) throw localError;
      return await this.loadRemoteWorkspaceFile(projectId, fileId, { localError });
    }
  }

  async readRemoteFile(projectId: string, fileId: string): Promise<FileContent> {
    await this.materializeUnclassifiedFile(projectId, fileId);
    const node = await this.baseVfs.getNode(projectId, fileId);
    if (node?.type !== 'file' || !isSharedFileType(node.fileType)) {
      throw new Error(`文件不支持远端快照读取: ${fileId}`);
    }
    const [link, state] = await Promise.all([
      this.loadDraftLink(projectId, fileId).catch(() => undefined),
      this.syncPersistence?.getFileSyncState(projectId, fileId).catch(() => undefined),
    ]);
    const sharedNode: SharedFileTreeFileNode = {
      id: node.id,
      type: 'file',
      fileType: node.fileType,
      ...(node.docType ? { docType: node.docType } : {}),
      name: node.name,
      parentId: node.parentId,
      ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
      remoteId: state?.remoteId ?? link?.remoteId ?? node.id,

      createdAt: node.createdAt,
      updatedAt: node.updatedAt,
    };
    const loaded = await this.loadSharedFileContent(sharedNode);
    if (!loaded) throw new Error(`远端文件内容不存在: ${node.path}`);
    return loaded.content;
  }

  async acceptRemoteFile(projectId: string, fileId: string): Promise<FileContent> {
    await this.ensureWorkspaceSyncReady(projectId);
    if (this.workspaceSyncModeByProject.get(projectId) === 'v2' && this.syncPersistence) {
      return await this.loadRemoteWorkspaceFile(projectId, fileId, { force: true });
    }
    const content = await this.readRemoteFile(projectId, fileId);
    const node = await this.baseVfs.getNode(projectId, fileId);
    if (node?.type !== 'file' || !isSharedFileType(node.fileType)) {
      throw new Error(`文件不支持接受远端版本: ${fileId}`);
    }
    await this.baseVfs.writeFile(projectId, fileId, content);
    const link = await this.loadDraftLink(projectId, fileId).catch(() => undefined);
    await this.saveDraftLink({
      ...(link ?? {
        projectId,
        fileId,
        fileType: node.fileType,
        remoteId: node.id,
      }),
      projectId,
      fileId,
      fileType: node.fileType,
      syncStatus: 'synced',
      visibility: 'workspace',
      lastSyncedDigest: getDraftDigest(node, content),
      updatedAt: new Date().toISOString(),
    });
    this.notifyWorkspace(projectId, { changedFileIds: [fileId] });
    return content;
  }

  async readFileVersioned(projectId: string, fileId: string): Promise<VersionedFileContent> {
    await this.materializeUnclassifiedFile(projectId, fileId);
    if (this.baseVfs.readFileVersioned) {
      try {
        return await this.baseVfs.readFileVersioned(projectId, fileId);
      } catch (localError) {
        if (!this.options.workspaceSyncV2 || !this.syncPersistence) throw localError;
        await this.loadRemoteWorkspaceFile(projectId, fileId, { localError });
        return await this.baseVfs.readFileVersioned(projectId, fileId);
      }
    }
    const [node, content] = await Promise.all([
      this.baseVfs.getNode(projectId, fileId),
      this.readFile(projectId, fileId),
    ]);
    if (!node || node.type !== 'file') throw new Error(`File not found: ${fileId}`);
    return { node, content, localRevision: node.updatedAt };
  }

  async writeFileAtomic(
    projectId: string,
    fileId: string,
    content: FileContent,
    options?: WorkspaceAtomicWriteOptions,
  ): Promise<VersionedFileContent> {
    return await this.withFileWriteLock(projectId, fileId, async () => {
      const before = await this.readFileVersioned(projectId, fileId);
      if (
        options?.expectedLocalRevision !== undefined &&
        before.localRevision !== options.expectedLocalRevision
      ) {
        throw workspaceRevisionConflict(
          fileId,
          options.expectedLocalRevision,
          before.localRevision,
        );
      }
      await this.writeFileUnlocked(projectId, fileId, content, options);
      return await this.readFileVersioned(projectId, fileId);
    });
  }

  async writeFile(projectId: string, fileId: string, content: FileContent): Promise<void> {
    await this.withFileWriteLock(projectId, fileId, async () => {
      await this.writeFileUnlocked(projectId, fileId, content);
    });
  }

  private async writeFileUnlocked(
    projectId: string,
    fileId: string,
    content: FileContent,
    atomicOptions?: WorkspaceAtomicWriteOptions,
  ): Promise<void> {
    await this.materializeUnclassifiedFile(projectId, fileId);
    const node = await this.baseVfs.getNode(projectId, fileId);
    if (node?.type === 'file' && node.fileType === 'flow') {
      const blockReason = getFlowSaveBlockReason(isFlowDocument(content) ? content : undefined);
      if (blockReason) {
        throw new Error(blockReason);
      }
    }
    const useWorkspaceSyncV2 = await this.shouldUseWorkspaceSyncV2(projectId);
    if (isDocumentFileType(node?.fileType) && !isAgentRuntimeNode(node) && !useWorkspaceSyncV2)
      throw new Error('普通文档需要 Workspace V2 同步');
    const shouldTrackLocalRevision =
      useWorkspaceSyncV2 &&
      this.syncPersistence &&
      node?.type === 'file' &&
      (isSharedFileType(node.fileType) || node.fileType === REACT_PAGE_MODULE_FILE_TYPE);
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
    if (isAgentRuntimeNode(persistedNode)) {
      return;
    }
    if (persistedNode?.type === 'file' && persistedNode.fileType === REACT_PAGE_MODULE_FILE_TYPE) {
      const owner = await this.findReactPageOwnerForModule(projectId, persistedNode);
      if (!owner) {
        return;
      }
      const ownerContent = await this.baseVfs.readFile(projectId, owner.id);
      const ownerLink = await this.loadDraftLink(projectId, owner.id);
      const projectFiles = await this.collectReactPageProjectFiles(projectId, owner, ownerContent);
      const nextDigest = getDraftDigest(owner, projectFiles as unknown as FileContent);
      if (
        ownerLink?.syncStatus === 'synced' &&
        normalizeDraftDigest(ownerLink.lastSyncedDigest) === nextDigest &&
        normalizeDraftDigest(ownerLink.lastPublishedDigest) === nextDigest
      ) {
        if (useWorkspaceSyncV2 && this.syncPersistence && versionedWrite) {
          await this.syncPersistence.putFileSyncState(projectId, {
            fileId: persistedNode.id,
            fileType: persistedNode.fileType,
            status: 'clean',
            localRevision: versionedWrite.localRevision,
            updatedAt: Date.now(),
          });
        }
        return;
      }
      if (useWorkspaceSyncV2 && this.syncPersistence && versionedWrite) {
        const ownerState = await this.syncPersistence.getFileSyncState(projectId, owner.id);
        const ownerRevision = (ownerState?.localRevision ?? 0) + 1;
        await this.syncPersistence.putFileSyncState(projectId, {
          ...(ownerState ?? {}),
          fileId: owner.id,
          fileType: REACT_PAGE_FILE_TYPE,
          remoteId: ownerLink?.remoteId ?? owner.id,
          status: 'pending',
          localRevision: ownerRevision,
          updatedAt: Date.now(),
        });
        const operation = await this.buildWorkspaceUpsertOperation(
          projectId,
          owner,
          ownerContent,
          ownerLink,
        );
        await this.queueWorkspaceOperations(projectId, [operation], {
          [owner.id]: ownerRevision,
          [persistedNode.id]: versionedWrite.localRevision,
        });
        this.notifyWorkspace(projectId);
        return;
      }
      await this.saveDraftLink({
        ...(ownerLink ?? {
          projectId,
          fileId: owner.id,
          fileType: REACT_PAGE_FILE_TYPE,
          remoteId: owner.id,
        }),
        projectId,
        fileId: owner.id,
        fileType: REACT_PAGE_FILE_TYPE,
        remoteId: ownerLink?.remoteId ?? owner.id,
        remoteExists: hasRemoteDraft(ownerLink),
        syncStatus: 'pending',
        updatedAt: new Date().toISOString(),
      });
      this.notifyWorkspace(projectId, { changedFileIds: [owner.id] });

      await this.syncReactPageDraft(projectId, owner, ownerContent, ownerLink, projectFiles);
      return;
    }
    if (
      !persistedNode ||
      persistedNode.type !== 'file' ||
      !isSharedFileType(persistedNode.fileType)
    ) {
      return;
    }
    const existingLink = await this.loadDraftLink(projectId, fileId);
    const reactPageProject =
      persistedNode.fileType === REACT_PAGE_FILE_TYPE
        ? await this.collectReactPageProjectFiles(projectId, persistedNode, content)
        : undefined;
    const nextDigest =
      reactPageProject !== undefined
        ? getDraftDigest(persistedNode, reactPageProject as unknown as FileContent)
        : getDraftDigest(persistedNode, content);
    if (
      existingLink?.syncStatus === 'synced' &&
      normalizeDraftDigest(existingLink.lastSyncedDigest) === nextDigest &&
      normalizeDraftDigest(existingLink.lastPublishedDigest) === nextDigest
    ) {
      if (useWorkspaceSyncV2 && this.syncPersistence) {
        const currentState = await this.syncPersistence.getFileSyncState(projectId, fileId);
        if (currentState) {
          await this.syncPersistence.putFileSyncState(projectId, {
            ...currentState,
            status: 'clean',
            updatedAt: Date.now(),
          });
        }
      }
      return;
    }
    if (useWorkspaceSyncV2 && this.syncPersistence && versionedWrite) {
      await this.saveDraftLink({
        ...(existingLink ?? {
          projectId,
          fileId,
          fileType: persistedNode.fileType,
          remoteId: persistedNode.id,
        }),
        projectId,
        fileId,
        fileType: persistedNode.fileType,
        remoteId: existingLink?.remoteId ?? persistedNode.id,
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
    await this.saveDraftLink({
      ...(existingLink ?? {
        projectId,
        fileId: persistedNode.id,
        fileType: persistedNode.fileType,
        remoteId: persistedNode.id,
      }),
      projectId,
      fileId: persistedNode.id,
      fileType: persistedNode.fileType,
      remoteId: existingLink?.remoteId ?? persistedNode.id,
      remoteExists: hasRemoteDraft(existingLink),
      syncStatus: 'pending',
      updatedAt: new Date().toISOString(),
    });
    this.notifyWorkspace(projectId, { changedFileIds: [persistedNode.id] });

    if (persistedNode.fileType === REACT_PAGE_FILE_TYPE) {
      await this.syncReactPageDraft(
        projectId,
        persistedNode,
        content,
        existingLink,
        reactPageProject,
      );
      await this.syncSharedFileTreeFromLocal(
        projectId,
        [],
        `writeFile:${persistedNode.fileType}:${persistedNode.name}`,
      );
      return;
    }
    if (isPageSchemaFileType(persistedNode.fileType)) {
      await this.syncPageDraft(projectId, persistedNode, content, existingLink);
      await this.syncSharedFileTreeFromLocal(
        projectId,
        [],
        `writeFile:${persistedNode.fileType}:${persistedNode.name}`,
      );
      return;
    }
    if (persistedNode.fileType === 'api') {
      await this.syncApiDraft(projectId, persistedNode, content, existingLink);
      await this.syncSharedFileTreeFromLocal(
        projectId,
        [],
        `writeFile:${persistedNode.fileType}:${persistedNode.name}`,
      );
      return;
    }
    await this.syncFlowDraft(projectId, persistedNode, content, existingLink);
    await this.syncSharedFileTreeFromLocal(
      projectId,
      [],
      `writeFile:${persistedNode.fileType}:${persistedNode.name}`,
    );
  }

  private async withFileWriteLock<T>(
    projectId: string,
    fileId: string,
    operation: () => Promise<T>,
  ): Promise<T> {
    const key = `${projectId}\u0000${fileId}`;
    const previous = this.fileWriteTails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.catch(() => undefined).then(() => gate);
    this.fileWriteTails.set(key, tail);
    await previous.catch(() => undefined);
    try {
      return await operation();
    } finally {
      release();
      if (this.fileWriteTails.get(key) === tail) this.fileWriteTails.delete(key);
    }
  }

  async deleteNodes(projectId: string, nodeIds: string[]): Promise<DeleteNodesResult> {
    if (nodeIds.includes(UNCLASSIFIED_ROOT_ID))
      return {
        deletedNodeIds: [],
        failures: [{ nodeId: UNCLASSIFIED_ROOT_ID, message: '未归类是固定目录，不能删除' }],
      };
    for (const id of nodeIds) await this.materializeUnclassifiedFile(projectId, id);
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
    if (
      allNodes.some(
        (node) =>
          requestedNodeIds.includes(node.id) &&
          !isAgentRuntimeNode(node) &&
          isDocumentFileType(node.fileType),
      ) &&
      !(await this.shouldUseWorkspaceSyncV2(projectId))
    )
      throw new Error('普通文档需要 Workspace V2 同步');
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
        !isAgentRuntimeNode(node) && (node.type === 'directory' || isSharedFileType(node.fileType)),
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

    if (await this.shouldUseWorkspaceSyncV2(projectId)) {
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
          (node): node is FSNodeMetadata & { type: 'file'; fileType: SharedFileTreeFileType } =>
            node.type === 'file' && isSharedFileType(node.fileType),
        )
        .sort((left, right) => depthOf(right) - depthOf(left));
      for (const node of orderedFiles) {
        const link = linkByFileId.get(node.id);
        const state = stateById.get(node.id);
        operations.push({
          kind: 'delete',
          nodeId: node.id,
          remoteId: link?.remoteId ?? node.id,
          fileType: node.fileType,
          ...(state?.remoteNodeRevision ? { expectedNodeRevision: state.remoteNodeRevision } : {}),
          ...(state?.remoteContentRevision
            ? { expectedContentRevision: state.remoteContentRevision }
            : {}),
          tombstone: {
            id: node.id,
            remoteId: link?.remoteId ?? node.id,
            fileType: node.fileType,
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

    return await runSharedFileTreeExclusive(this.options.applicationId, async () => {
      const storageState = await this.readSharedFileTreeManifestStorage(
        projectId,
        `deleteNodes:${batchId}`,
        { force: true },
      );
      const manifestNodeById = new Map(storageState.manifest.nodes.map((node) => [node.id, node]));
      const parentIdForNode = (nodeId: string): string | null =>
        nodeById.get(nodeId)?.parentId ?? manifestNodeById.get(nodeId)?.parentId ?? null;
      const isUnderSelectedRoot = (nodeId: string): boolean => {
        let currentId: string | null = nodeId;
        const visited = new Set<string>();
        while (currentId && !visited.has(currentId)) {
          if (rootNodeIds.includes(currentId)) {
            return true;
          }
          visited.add(currentId);
          currentId = parentIdForNode(currentId);
        }
        return false;
      };

      type RemoteRecycleTarget = {
        remoteId: string;
        fileType: SharedFileTreeFileType;
        docType?: string | undefined;
        nodeIds: string[];
      };
      const remoteTargetByRemoteId = new Map<string, RemoteRecycleTarget>();
      const addRemoteTarget = (
        remoteId: string,
        fileType: SharedFileTreeFileType,
        nodeId: string,
      ): void => {
        const existing = remoteTargetByRemoteId.get(remoteId);
        if (existing) {
          if (!existing.nodeIds.includes(nodeId)) {
            existing.nodeIds.push(nodeId);
          }
          return;
        }
        remoteTargetByRemoteId.set(remoteId, { remoteId, fileType, nodeIds: [nodeId] });
      };
      for (const node of affectedNodes) {
        if (node.type !== 'file' || !isSharedFileType(node.fileType)) {
          continue;
        }
        const link = linkByFileId.get(node.id);
        if (link?.syncStatus === 'synced') {
          addRemoteTarget(link.remoteId, node.fileType, node.id);
        }
      }
      for (const manifestNode of storageState.manifest.nodes) {
        if (
          manifestNode.type !== 'file' ||
          !isUnderSelectedRoot(manifestNode.id) ||
          hasSharedTombstone(storageState.manifest, {
            id: manifestNode.id,
            remoteId: manifestNode.remoteId,
          })
        ) {
          continue;
        }
        addRemoteTarget(manifestNode.remoteId, manifestNode.fileType, manifestNode.id);
      }

      const failedRemoteNodeIds = new Set<string>();
      const successfulRemoteIds = new Set<string>();
      const remoteTargets = Array.from(remoteTargetByRemoteId.values());
      await mapWithConcurrency(remoteTargets, 4, async (target) => {
        try {
          await this.recycleRemoteFile(target.fileType, target.remoteId);
          successfulRemoteIds.add(target.remoteId);
        } catch (error) {
          if (error instanceof LocodeApiError && error.status === 404) {
            // The remote draft is already gone (e.g. recycled by an earlier
            // delete whose manifest upload failed). Treat the recycle as
            // idempotent so the local delete and tombstone still proceed;
            // otherwise the node could never be deleted again.
            successfulRemoteIds.add(target.remoteId);
            return;
          }
          const message = errorMessage(error);
          for (const nodeId of target.nodeIds) {
            failedRemoteNodeIds.add(nodeId);
            failures.push({ nodeId, message });
          }
        }
      });
      if (successfulRemoteIds.size > 0) {
        this.invalidateSharedRecycleRemoteIdsCache();
      }

      const hasFailedDescendant = (directoryId: string): boolean =>
        Array.from(failedRemoteNodeIds).some((failedNodeId) => {
          let currentId: string | null = failedNodeId;
          const visited = new Set<string>();
          while (currentId && !visited.has(currentId)) {
            if (currentId === directoryId) {
              return true;
            }
            visited.add(currentId);
            currentId = parentIdForNode(currentId);
          }
          return false;
        });
      const plannedLocalNodes = affectedNodes.filter((node) =>
        node.type === 'directory'
          ? !hasFailedDescendant(node.id)
          : !failedRemoteNodeIds.has(node.id),
      );
      const tombstones = await this.buildTombstonesForNodes(
        projectId,
        plannedLocalNodes,
        linkByFileId,
      );
      for (const manifestNode of storageState.manifest.nodes) {
        if (
          manifestNode.type !== 'file' ||
          !isUnderSelectedRoot(manifestNode.id) ||
          !successfulRemoteIds.has(manifestNode.remoteId)
        ) {
          continue;
        }
        tombstones.push({
          id: manifestNode.id,
          remoteId: manifestNode.remoteId,
          fileType: manifestNode.fileType,
          deletedAt: new Date().toISOString(),
          ...(this.options.getUserCode?.() ? { deletedBy: this.options.getUserCode?.() } : {}),
        });
      }

      const { manifest, skippedFileIds } = await this.buildSharedFileTreeManifestFromLocal(
        projectId,
        storageState.manifest,
        tombstones,
      );
      let confirmedState = storageState;
      if (!isSameSharedFileTreeManifestContent(storageState.manifest, manifest)) {
        await this.writeSharedFileTreeManifest(projectId, manifest, storageState);
        confirmedState = await this.verifySharedFileTreeTombstones(
          projectId,
          tombstones,
          `deleteNodes:${batchId}`,
        );
      }
      const failureCountBeforeLocalDelete = failures.length;
      const deletedNodeIds = await this.deleteLocalBatchNodes(
        projectId,
        plannedLocalNodes,
        failures,
      );
      if (failures.length === failureCountBeforeLocalDelete) {
        this.hydratedManifestUpdatedAtByProject.set(
          projectId,
          confirmedState.manifest.updatedAt || manifest.updatedAt,
        );
        this.markSharedFileTreeHydrated(projectId);
      } else {
        this.hydratedManifestUpdatedAtByProject.delete(projectId);
        this.hydratedAtByProject.delete(projectId);
      }
      this.debug('delete-batch:done', {
        batchId,
        projectId,
        deletedNodes: deletedNodeIds.length,
        failures: failures.length,
        tombstones: tombstones.length,
        skippedFiles: skippedFileIds.length,
        remoteRecycled: successfulRemoteIds.size,
      });
      return {
        deletedNodeIds,
        failures: failures.filter(
          (failure, index, values) =>
            values.findIndex(
              (candidate) =>
                candidate.nodeId === failure.nodeId && candidate.message === failure.message,
            ) === index,
        ),
      };
    });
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
    if (parentId === UNCLASSIFIED_ROOT_ID) throw new Error('未归类不能创建子目录');
    const useWorkspaceSyncV2 = await this.shouldUseWorkspaceSyncV2(projectId);
    const node = await this.baseVfs.createDirectory(projectId, parentId, name, options);
    if (isAgentRuntimeNode(node)) {
      return node;
    }
    if (useWorkspaceSyncV2 && this.syncPersistence) {
      await this.syncPersistence.putFileSyncState(projectId, {
        fileId: node.id,
        status: 'pending',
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
    await this.syncSharedFileTreeFromLocal(projectId, [], `createDirectory:${name}`);
    return node;
  }

  async deleteDirectory(projectId: string, dirId: string, recursive?: boolean): Promise<void> {
    void recursive;
    const result = await this.deleteNodes(projectId, [dirId]);
    if (result.failures.length > 0) {
      throw new Error(result.failures.map((failure) => failure.message).join('; '));
    }
  }

  async rename(projectId: string, nodeId: string, newName: string): Promise<FSNodeMetadata> {
    if (nodeId === UNCLASSIFIED_ROOT_ID) throw new Error('未归类是固定目录，不能重命名');
    await this.materializeUnclassifiedFile(projectId, nodeId);
    const useWorkspaceSyncV2 = await this.shouldUseWorkspaceSyncV2(projectId);
    const renamedNode = useWorkspaceSyncV2
      ? await this.baseVfs.rename(projectId, nodeId, newName, { trackSync: true })
      : await this.baseVfs.rename(projectId, nodeId, newName);
    if (isAgentRuntimeNode(renamedNode)) {
      return renamedNode;
    }
    if (useWorkspaceSyncV2 && this.syncPersistence) {
      const currentState = await this.syncPersistence.getFileSyncState(projectId, nodeId);
      const localRevision = currentState?.localRevision ?? 1;
      await this.syncPersistence.putFileSyncState(projectId, {
        ...(currentState ?? {}),
        fileId: nodeId,
        ...(renamedNode.type === 'file' && renamedNode.fileType
          ? { fileType: renamedNode.fileType }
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
      if (renamedNode.type === 'file' && isSharedFileType(renamedNode.fileType)) {
        const content = await this.baseVfs.readFile(projectId, nodeId);
        const blockedFlow =
          renamedNode.fileType === 'flow' &&
          Boolean(getFlowSaveBlockReason(isFlowDocument(content) ? content : undefined));
        if (!blockedFlow) {
          operation = await this.buildWorkspaceUpsertOperation(
            projectId,
            renamedNode,
            content,
            await this.loadDraftLink(projectId, nodeId),
          );
        }
      }
      await this.queueWorkspaceOperations(projectId, [operation], { [nodeId]: localRevision });
      this.notifyWorkspace(projectId);
      return renamedNode;
    }
    if (
      renamedNode.type !== 'file' ||
      (!isPageSchemaFileType(renamedNode.fileType) &&
        renamedNode.fileType !== 'api' &&
        renamedNode.fileType !== 'flow' &&
        renamedNode.fileType !== REACT_PAGE_FILE_TYPE)
    ) {
      await this.syncSharedFileTreeFromLocal(projectId, [], `rename:${nodeId}->${newName}`);
      return renamedNode;
    }

    const content = await this.baseVfs.readFile(projectId, nodeId);
    const existingLink = await this.loadDraftLink(projectId, nodeId);
    let pendingLink = await this.markV1DraftPending(projectId, renamedNode, existingLink);

    if (renamedNode.fileType === REACT_PAGE_FILE_TYPE) {
      await this.syncReactPageDraft(projectId, renamedNode, content, existingLink);
    } else if (isPageSchemaFileType(renamedNode.fileType)) {
      await this.syncPageDraft(projectId, renamedNode, content, existingLink);
    } else if (renamedNode.fileType === 'api') {
      await this.syncApiDraft(projectId, renamedNode, content, existingLink);
    } else {
      if (getFlowSaveBlockReason(isFlowDocument(content) ? content : undefined)) {
        await this.syncSharedFileTreeFromLocal(projectId, [], `rename:${nodeId}->${newName}`, [
          nodeId,
        ]);
        if (existingLink?.syncStatus === 'synced') {
          await this.restoreV1DraftSynced(projectId, pendingLink);
        }
        return renamedNode;
      }
      await this.syncFlowDraft(projectId, renamedNode, content, existingLink);
    }
    pendingLink = await this.markV1DraftPending(
      projectId,
      renamedNode,
      (await this.loadDraftLink(projectId, nodeId)) ?? pendingLink,
    );
    await this.syncSharedFileTreeFromLocal(projectId, [], `rename:${nodeId}->${newName}`, [nodeId]);
    await this.restoreV1DraftSynced(projectId, pendingLink);
    return renamedNode;
  }

  async move(
    projectId: string,
    nodeId: string,
    newParentId: string | null,
    afterNodeId?: string | null,
  ): Promise<FSNodeMetadata> {
    if (nodeId === UNCLASSIFIED_ROOT_ID || newParentId === UNCLASSIFIED_ROOT_ID)
      throw new Error('不能移动固定目录或拖入未归类');
    await this.materializeUnclassifiedFile(projectId, nodeId);
    const useWorkspaceSyncV2 = await this.shouldUseWorkspaceSyncV2(projectId);
    const node = useWorkspaceSyncV2
      ? await this.baseVfs.move(projectId, nodeId, newParentId, afterNodeId, {
          trackSync: true,
        })
      : await this.baseVfs.move(projectId, nodeId, newParentId, afterNodeId);
    if (isAgentRuntimeNode(node)) {
      return node;
    }
    if (useWorkspaceSyncV2 && this.syncPersistence) {
      const currentState = await this.syncPersistence.getFileSyncState(projectId, nodeId);
      const localRevision = currentState?.localRevision ?? 1;
      await this.syncPersistence.putFileSyncState(projectId, {
        ...(currentState ?? {}),
        fileId: nodeId,
        ...(node.type === 'file' && node.fileType ? { fileType: node.fileType } : {}),
        status: 'pending',
        localRevision,
        updatedAt: Date.now(),
      });
      await this.queueWorkspaceOperations(
        projectId,
        [
          {
            kind: 'metadata',
            nodeId,
            ...(currentState?.remoteNodeRevision
              ? { expectedNodeRevision: currentState.remoteNodeRevision }
              : {}),
            ...(currentState?.remoteContentRevision
              ? { expectedContentRevision: currentState.remoteContentRevision }
              : {}),
            node: fsNodeToWorkspaceManifestNode(node, {
              ...(currentState?.remoteId ? { remoteId: currentState.remoteId } : {}),
              ...(currentState?.remoteNodeRevision
                ? { nodeRevision: currentState.remoteNodeRevision }
                : {}),
              ...(currentState?.remoteContentRevision
                ? { contentRevision: currentState.remoteContentRevision }
                : {}),
            }),
          },
        ],
        { [nodeId]: localRevision },
      );
      await this.recoverUnqueuedLocalWorkspaceChanges(projectId);
      this.notifyWorkspace(projectId);
      return node;
    }
    const existingLink =
      node.type === 'file' && isSharedFileType(node.fileType)
        ? await this.loadDraftLink(projectId, node.id)
        : undefined;
    const pendingLink =
      node.type === 'file' && isSharedFileType(node.fileType)
        ? await this.markV1DraftPending(projectId, node, existingLink)
        : undefined;
    await this.syncSharedFileTreeFromLocal(
      projectId,
      [],
      `move:${nodeId}->${newParentId ?? 'root'}`,
      [nodeId],
    );
    if (existingLink?.syncStatus === 'synced') {
      await this.restoreV1DraftSynced(projectId, pendingLink);
    }
    return node;
  }

  async copy(
    projectId: string,
    nodeId: string,
    targetParentId: string | null,
    options?: CopyNodeOptions,
  ): Promise<CopyNodeResult> {
    if (nodeId === UNCLASSIFIED_ROOT_ID || targetParentId === UNCLASSIFIED_ROOT_ID)
      throw new Error('不能复制固定目录或复制到未归类');
    await this.materializeUnclassifiedFile(projectId, nodeId);
    if (!this.baseVfs.copy) {
      throw new Error('VFS copy is not supported');
    }
    const useWorkspaceSyncV2 = await this.shouldUseWorkspaceSyncV2(projectId);
    const result = await this.baseVfs.copy(projectId, nodeId, targetParentId, options);
    if (areOnlyAgentRuntimeNodes(result.nodes)) {
      return result;
    }

    if (useWorkspaceSyncV2 && this.syncPersistence) {
      const operations: WorkspaceSyncOperation[] = [];
      const localRevisions: Record<string, number> = {};
      for (const copiedNode of result.nodes) {
        if (isAgentRuntimeNode(copiedNode)) continue;
        if (copiedNode.type === 'directory') {
          operations.push({
            kind: 'metadata',
            nodeId: copiedNode.id,
            node: fsNodeToWorkspaceManifestNode(copiedNode),
          });
          localRevisions[copiedNode.id] = 1;
          await this.syncPersistence.putFileSyncState(projectId, {
            fileId: copiedNode.id,
            status: 'pending',
            localRevision: 1,
            updatedAt: Date.now(),
          });
          continue;
        }
        if (!isSharedFileType(copiedNode.fileType)) continue;
        const content = await this.baseVfs.readFile(projectId, copiedNode.id);
        if (
          copiedNode.fileType === 'flow' &&
          getFlowSaveBlockReason(isFlowDocument(content) ? content : undefined)
        ) {
          continue;
        }
        const pendingLink: LocodeDraftLink = {
          projectId,
          fileId: copiedNode.id,
          fileType: copiedNode.fileType,
          remoteId: copiedNode.id,
          syncStatus: 'pending',
          lastSyncedDigest: getDraftDigest(copiedNode, content),
        };
        await Promise.all([
          this.saveDraftLink(pendingLink),
          this.syncPersistence.putFileSyncState(projectId, {
            fileId: copiedNode.id,
            fileType: copiedNode.fileType,
            remoteId: copiedNode.id,
            status: 'pending',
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

    const copiedSharedFiles = result.nodes.filter(
      (node) =>
        node.type === 'file' &&
        (isPageSchemaFileType(node.fileType) ||
          node.fileType === 'api' ||
          node.fileType === 'flow' ||
          node.fileType === REACT_PAGE_FILE_TYPE),
    );
    if (copiedSharedFiles.length > 0) {
    }
    for (const node of copiedSharedFiles) {
      if (node.type !== 'file') {
        continue;
      }
      const content = await this.baseVfs.readFile(projectId, node.id);
      if (
        node.fileType === 'flow' &&
        getFlowSaveBlockReason(isFlowDocument(content) ? content : undefined)
      ) {
        continue;
      }
      const lastSyncedDigest = getDraftDigest(node, content);
      const pendingLink: LocodeDraftLink = {
        projectId,
        fileId: node.id,
        fileType: isPageSchemaFileType(node.fileType)
          ? (node.fileType as PageSchemaFileType)
          : (node.fileType as Extract<FileType, 'api' | 'flow' | 'react-page'>),
        remoteId: node.id,
        syncStatus: 'pending',
        lastSyncedDigest,
      };
      await this.saveDraftLink(pendingLink);
      if (node.fileType === REACT_PAGE_FILE_TYPE) {
        await this.syncReactPageDraft(projectId, node, content, pendingLink);
      } else if (isPageSchemaFileType(node.fileType)) {
        await this.syncPageDraft(projectId, node, content, pendingLink);
      } else if (node.fileType === 'api') {
        await this.syncApiDraft(projectId, node, content, pendingLink);
      } else {
        await this.syncFlowDraft(projectId, node, content, pendingLink);
      }
    }

    await this.syncSharedFileTreeFromLocal(
      projectId,
      [],
      `copy:${nodeId}->${targetParentId ?? 'root'}`,
    );
    return result;
  }

  async getNode(projectId: string, nodeId: string): Promise<FSNodeMetadata | undefined> {
    const node = await this.baseVfs.getNode(projectId, nodeId);
    if (!node) {
      return (
        await this.unclassifiedProjection(projectId, await this.baseVfs.listTree(projectId))
      ).find((item) => item.id === nodeId);
    }
    if (await this.isRecoveryFile(projectId, node)) {
      return undefined;
    }
    return await decorateDbNodeDisplayName(projectId, this.baseVfs, node);
  }

  async getNodeByPath(projectId: string, path: string): Promise<FSNodeMetadata | undefined> {
    const node = await this.baseVfs.getNodeByPath(projectId, path);
    if (!node) {
      return (
        await this.unclassifiedProjection(projectId, await this.baseVfs.listTree(projectId))
      ).find((item) => item.path === path);
    }
    if (await this.isRecoveryFile(projectId, node)) {
      return undefined;
    }
    return await decorateDbNodeDisplayName(projectId, this.baseVfs, node);
  }

  private async isRecoveryFile(projectId: string, node: FSNodeMetadata): Promise<boolean> {
    if (node.type !== 'file' || !isSharedFileType(node.fileType)) {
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
            fileType: 'page',
            extension: 'page.json',
          }),
        )
        .filter((file): file is RecycleFileMetadata => Boolean(file)),
      ...apiRows
        .map((row) =>
          buildRecycleFile(row, {
            idKey: 'optApiId',
            nameKey: 'optName',
            fileType: 'api',
            extension: 'api.json',
          }),
        )
        .filter((file): file is RecycleFileMetadata => Boolean(file)),
      ...flowRows
        .map((row) =>
          buildRecycleFile(row, {
            idKey: 'flowCode',
            nameKey: 'flowName',
            fileType: 'flow',
            extension: 'flow.json',
          }),
        )
        .filter((file): file is RecycleFileMetadata => Boolean(file)),
      ...documentRows
        .map((row) =>
          buildRecycleFile(row, {
            idKey: 'docId',
            nameKey: 'docName',
            fileType:
              row.docType === 'requirement'
                ? 'md'
                : row.docType === 'tableDesign'
                  ? 'db'
                  : 'document',
            extension:
              row.docType === 'requirement'
                ? 'md'
                : row.docType === 'tableDesign'
                  ? 'db.json'
                  : 'document.json',
          }),
        )
        .filter((file): file is RecycleFileMetadata => Boolean(file)),
    ].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0) || a.name.localeCompare(b.name));
  }

  async restoreRecycleFiles(projectId: string, targets: RecycleFileTarget[]): Promise<void> {
    const recycleMetadataById = new Map(
      (await this.listRecycleFiles(projectId).catch(() => [])).map((file) => [file.id, file]),
    );
    await Promise.all(
      targets.map((target) => {
        if (isDocumentFileType(target.fileType)) {
          return this.client.request(`/app/document/restore/${encodeURIComponent(target.id)}`, {
            method: 'POST',
          });
        }
        if (target.fileType === 'page') {
          return this.client.request(`/page/info/recover/${target.id}`, { method: 'POST' });
        }
        if (target.fileType === 'api') {
          return this.client.request(`/dde/info/recover/${target.id}`, { method: 'POST' });
        }
        return this.client.request(`/flow/define/recover/${target.id}`, { method: 'PUT' });
      }),
    );
    this.invalidateSharedRecycleRemoteIdsCache();
    const manifestChanged = await runSharedFileTreeExclusive(
      this.options.applicationId,
      async (): Promise<boolean> => {
        const storageState = await this.readSharedFileTreeManifestStorage(
          projectId,
          'restoreRecycleFiles',
          { force: true },
        );
        const restoredIds = new Set(targets.map((target) => target.id));
        const tombstones = storageState.manifest.tombstones.filter(
          (tombstone) =>
            !restoredIds.has(tombstone.id) &&
            !(tombstone.remoteId && restoredIds.has(tombstone.remoteId)),
        );
        if (tombstones.length === storageState.manifest.tombstones.length) {
          return false;
        }
        const updatedBy = this.options.getUserCode?.();
        await this.writeSharedFileTreeManifest(
          projectId,
          {
            ...storageState.manifest,
            updatedAt: new Date().toISOString(),
            ...(updatedBy ? { updatedBy } : {}),
            tombstones,
          },
          storageState,
        );
        return true;
      },
    );
    if (manifestChanged) {
      this.clearSharedFileTreeCaches(projectId);
    }
    this.invalidateRemoteOrphanScan(projectId);
    await this.scanRemoteOrphans(projectId);
    const scanCache = this.remoteOrphanScanCacheByProject.get(projectId);
    if (scanCache) {
      for (const target of targets) {
        if (scanCache.refs.has(target.id)) {
          continue;
        }
        const metadata = recycleMetadataById.get(target.id);
        if (!metadata) {
          continue;
        }
        scanCache.refs.set(target.id, {
          id: target.id,
          name: metadata.name,
          fileType: target.fileType,
          ...(metadata.createdAt !== undefined ? { createdAt: metadata.createdAt } : {}),
          ...(metadata.updatedAt !== undefined ? { updatedAt: metadata.updatedAt } : {}),
          raw: {},
        });
      }
    }
    const restored = await this.restoreRemoteOrphans(
      projectId,
      targets.map((target) => target.id),
    );
    if (restored.failures.length > 0) {
      this.debug('recycle-restore:workspace-restore-pending', {
        projectId,
        restored: restored.succeededRemoteIds.length,
        failures: restored.failures.length,
      });
    }
  }

  async deleteRecycleFiles(_projectId: string, targets: RecycleFileTarget[]): Promise<void> {
    const pageIds = targets
      .filter((target) => target.fileType === 'page')
      .map((target) => target.id);
    const apiIds = targets.filter((target) => target.fileType === 'api').map((target) => target.id);
    const flowCodes = targets
      .filter((target) => target.fileType === 'flow')
      .map((target) => target.id);
    await Promise.all([
      ...targets
        .filter((target) => isDocumentFileType(target.fileType))
        .map((target) =>
          this.client.request(`/app/document/recycle/${encodeURIComponent(target.id)}`, {
            method: 'DELETE',
          }),
        ),
      pageIds.length
        ? this.client.request('/page/info/clearRecycle', { method: 'POST', body: pageIds })
        : Promise.resolve(),
      apiIds.length
        ? this.client.request('/dde/info/clearRecycle', { method: 'POST', body: apiIds })
        : Promise.resolve(),
      flowCodes.length
        ? this.client.request('/flow/define/clearRecycle', { method: 'POST', body: flowCodes })
        : Promise.resolve(),
    ]);
    this.invalidateSharedRecycleRemoteIdsCache();
  }

  async clearRecycleBin(projectId: string): Promise<void> {
    const targets = (await this.listRecycleFiles(projectId)).map(({ id, fileType }) => ({
      id,
      fileType,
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
  }> {
    const startedAt = Date.now();
    const link = await this.loadDraftLink(projectId, fileId);
    const remoteId = link?.remoteId ?? fileId;
    const method = (
      options?.method ??
      getGatewayDebugHttpMethod(await this.readGatewayDocument(projectId, fileId)) ??
      'GET'
    ).toUpperCase();
    const isRunMode = options?.mode === 'run';
    const path = `/dde/${isRunMode ? 'run' : 'runDraft'}/${remoteId}`;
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
      };
    } catch (error) {
      return {
        status: isRecord(error) && typeof error.status === 'number' ? error.status : 500,
        data: { error: error instanceof Error ? error.message : String(error) },
        logs: [],
        duration: Date.now() - startedAt,
        error,
      };
    }
  }

  async startDebugSession(
    projectId: string,
    fileId: string,
    request: Record<string, unknown>,
    options?: PluginDebugSessionStartOptions,
  ): Promise<PluginDebugSessionState> {
    const link = await this.loadDraftLink(projectId, fileId);
    const remoteId = link?.remoteId ?? fileId;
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

  private clearSharedFileTreeCaches(projectId: string): void {
    sharedFileTreeManifestCacheByApplicationId.delete(this.options.applicationId);
    this.hydratedManifestUpdatedAtByProject.delete(projectId);
    this.invalidateRemoteOrphanScan(projectId);
  }

  private invalidateRemoteOrphanScan(projectId: string): void {
    this.remoteOrphanScanGenerationByProject.set(
      projectId,
      (this.remoteOrphanScanGenerationByProject.get(projectId) ?? 0) + 1,
    );
    this.remoteOrphanScanCacheByProject.delete(projectId);
  }

  private async pullSharedFileTreeFromManifest(
    projectId: string,
  ): Promise<SharedFileTreeSyncResult> {
    const inflightHydrate = this.hydratePromisesByProject.get(projectId);
    if (inflightHydrate) {
      await inflightHydrate.catch(() => undefined);
    }
    this.clearSharedFileTreeCaches(projectId);
    const result = await this.hydrateSharedFileTree(projectId, {
      force: true,
      refreshRemoteMetadata: true,
    });
    return {
      localChanged: result?.localChanged ?? false,
      manifestChanged: result?.manifestChanged ?? false,
      changedFileIds: result?.hydratedFileIds ?? [],
      skippedFileIds: result?.skippedFileIds ?? [],
    };
  }

  private async hydrateSharedFileTree(
    projectId: string,
    options: { force?: boolean; refreshRemoteMetadata?: boolean } = {},
  ): Promise<HydrateResult | undefined> {
    if (!options.force && this.isSharedFileTreeHydrateFresh(projectId)) {
      this.debug('hydrate:skip-fresh', { projectId });
      return undefined;
    }
    let hydratePromise = this.hydratePromisesByProject.get(projectId);
    if (!hydratePromise) {
      this.debug('hydrate:start', { projectId, force: options.force === true }, { stack: true });
      hydratePromise = runSharedFileTreeExclusive(this.options.applicationId, () =>
        this.hydrateSharedFileTreeOnce(projectId, options),
      )
        .then((result) => {
          this.markSharedFileTreeHydrated(projectId);
          this.debug('hydrate:done', { projectId });
          return result;
        })
        .catch((error) => {
          this.debug('hydrate:error', {
            projectId,
            message: error instanceof Error ? error.message : String(error),
          });
          throw error;
        })
        .finally(() => {
          if (this.hydratePromisesByProject.get(projectId) === hydratePromise) {
            this.hydratePromisesByProject.delete(projectId);
          }
        });
      this.hydratePromisesByProject.set(projectId, hydratePromise);
    } else {
      this.debug('hydrate:join-inflight', { projectId, force: options.force === true });
    }
    return await hydratePromise;
  }

  private async hydrateSharedFileTreeOnce(
    projectId: string,
    options: { refreshRemoteMetadata?: boolean } = {},
  ): Promise<HydrateResult | undefined> {
    if (readPendingSharedTombstones(this.options.applicationId, projectId).length > 0) {
      // Replay tombstones whose manifest upload previously failed before
      // reconciling, otherwise the orphan guard would pull their remote
      // drafts back into the local tree.
      await this.syncSharedFileTreeFromLocal(
        projectId,
        [],
        'hydrate:replay-pending-tombstones',
      ).catch((error) => {
        this.debug('hydrate:replay-pending-tombstones-failed', {
          projectId,
          message: error instanceof Error ? error.message : String(error),
        });
      });
    }
    const storageState = await this.readSharedFileTreeManifestStorage(
      projectId,
      'hydrateSharedFileTreeOnce',
      { force: true },
    );
    const { manifest, exists } = storageState;
    if (!exists) {
      const result = await this.reconcileSharedFileTree(projectId, manifest);
      const quarantinedFileIds = await this.quarantineManifestExternalLocalFiles(
        projectId,
        result.manifest,
      );
      await this.writeSharedFileTreeManifest(projectId, result.manifest, storageState);
      if (result.skippedFileIds.length === 0) {
        this.hydratedManifestUpdatedAtByProject.set(projectId, result.manifest.updatedAt);
      }
      return {
        ...result,
        changed: true,
        localChanged: result.localChanged || quarantinedFileIds.length > 0,
        manifestChanged: true,
        hydratedFileIds: Array.from(new Set([...result.hydratedFileIds, ...quarantinedFileIds])),
      };
    }
    if (
      !options.refreshRemoteMetadata &&
      this.hydratedManifestUpdatedAtByProject.get(projectId) === manifest.updatedAt
    ) {
      return undefined;
    }
    const remoteDrafts = options.refreshRemoteMetadata
      ? await this.fetchSharedRemoteDraftRefs()
      : undefined;
    const result = await this.reconcileSharedFileTree(projectId, manifest, {
      ...(remoteDrafts ? { remoteDrafts, validateRemotePresence: true } : {}),
    });
    const quarantinedFileIds = await this.quarantineManifestExternalLocalFiles(
      projectId,
      result.manifest,
    );
    const hydratedResult: HydrateResult = {
      ...result,
      changed: result.changed || quarantinedFileIds.length > 0,
      localChanged: result.localChanged || quarantinedFileIds.length > 0,
      hydratedFileIds: Array.from(new Set([...result.hydratedFileIds, ...quarantinedFileIds])),
    };
    if (result.manifestChanged) {
      await this.writeSharedFileTreeManifest(projectId, result.manifest, storageState);
      if (result.skippedFileIds.length === 0) {
        this.hydratedManifestUpdatedAtByProject.set(projectId, result.manifest.updatedAt);
      }
      return hydratedResult;
    }
    if (result.skippedFileIds.length === 0) {
      this.hydratedManifestUpdatedAtByProject.set(projectId, manifest.updatedAt);
    }
    return hydratedResult;
  }

  /**
   * v1 同步路径：读取工作区文档中的文件树清单（服务端已归一化）
   */
  private async fetchSharedFileTreeManifest(
    reason = 'unknown',
    projectId?: string,
    options: { force?: boolean } = {},
  ): Promise<unknown> {
    const applicationId = this.options.applicationId;
    const now = Date.now();
    const cached = sharedFileTreeManifestCacheByApplicationId.get(applicationId);
    if (
      !options.force &&
      cached?.value &&
      cached.fetchedAt !== undefined &&
      now - cached.fetchedAt < SHARED_FILE_TREE_HYDRATE_TTL_MS
    ) {
      this.debug('file-tree:get:cache-hit', {
        reason,
        ...(projectId ? { projectId } : {}),
        applicationId,
      });
      return cached.value;
    }
    if (!options.force && cached?.promise) {
      this.debug('file-tree:get:join-inflight', {
        reason,
        ...(projectId ? { projectId } : {}),
        applicationId,
      });
      return await cached.promise;
    }

    const requestId = ++syncedVfsFileModuleReadSeq;
    this.debug(
      'file-tree:get:start',
      {
        requestId,
        reason,
        ...(projectId ? { projectId } : {}),
        applicationId,
      },
      { stack: true },
    );
    const requestPromise = this.client
      .request<unknown>(`/app/workspace/${applicationId}/fileTree`)
      .then((manifest) => {
        // 原样透传：字符串/非法 JSON 由 normalizeSharedFileTreeManifest 统一报错
        const normalizedManifest = manifest;
        if (
          sharedFileTreeManifestCacheByApplicationId.get(applicationId)?.promise === requestPromise
        ) {
          sharedFileTreeManifestCacheByApplicationId.set(applicationId, {
            value: normalizedManifest,
            fetchedAt: Date.now(),
          });
        }
        this.debug('file-tree:get:done', {
          requestId,
          reason,
          ...(projectId ? { projectId } : {}),
          applicationId,
          hasFileTree: hasSharedFileTreeManifestValue(normalizedManifest),
        });
        return normalizedManifest;
      })
      .catch((error) => {
        const cachedAfterFailure = sharedFileTreeManifestCacheByApplicationId.get(applicationId);
        if (cachedAfterFailure?.promise === requestPromise) {
          sharedFileTreeManifestCacheByApplicationId.delete(applicationId);
        }
        throw error;
      })
      .finally(() => {
        const latestCached = sharedFileTreeManifestCacheByApplicationId.get(applicationId);
        if (latestCached?.promise === requestPromise) {
          sharedFileTreeManifestCacheByApplicationId.set(applicationId, {
            ...latestCached,
            promise: undefined,
          });
        }
      });
    sharedFileTreeManifestCacheByApplicationId.set(applicationId, {
      ...(cached?.value ? { value: cached.value, fetchedAt: cached.fetchedAt } : {}),
      promise: requestPromise,
    });
    return await requestPromise;
  }

  private async readSharedFileTreeManifestStorage(
    projectId: string,
    reason: string,
    options: { force?: boolean } = {},
  ): Promise<SharedFileTreeModuleState> {
    if (await this.shouldUseWorkspaceSyncV2(projectId)) {
      const snapshot = await this.workspaceSyncClient.getSnapshot();
      if (snapshot.mode !== 'v2') {
        throw new Error('工作区同步模式已变化，请刷新后重试');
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
    const manifestPayload = await this.fetchSharedFileTreeManifest(reason, projectId, options);
    const exists = hasSharedFileTreeManifestValue(manifestPayload);
    return {
      manifest: normalizeSharedFileTreeManifest(
        manifestPayload,
        this.options.applicationId,
        this.options.getUserCode?.(),
      ),
      exists,
      source: exists ? 'workspace' : 'empty',
    };
  }

  private async writeSharedFileTreeManifest(
    projectId: string,
    manifest: SharedFileTreeManifest,
    previousState?: SharedFileTreeModuleState,
  ): Promise<void> {
    if (await this.shouldUseWorkspaceSyncV2(projectId)) {
      const outbox = await this.ensureWorkspaceSyncOutbox(projectId);
      const baseRevision =
        previousState?.workspaceRevision ?? (await this.workspaceSyncClient.getSnapshot()).revision;
      const operationId = this.createWorkspaceOperationId();
      const response = await this.workspaceSyncClient.commit({
        operationId,
        transactionId: this.createWorkspaceOperationId(),
        clientId: await this.getWorkspaceSyncClientId(projectId),
        baseRevision,
        operations: [
          {
            kind: 'replaceManifest',
            nodeId: '*',
            manifest: manifest as unknown as Record<string, unknown>,
          },
        ],
      });
      outbox.configure('v2', response.revision, Date.now());
      if (response.fileTree) {
        const applied = await this.applyWorkspaceSyncSnapshotUnlocked(
          projectId,
          {
            applicationId: this.options.applicationId,
            mode: 'v2',
            revision: response.revision,
            minRetainedRevision: response.revision,
            fileTree: response.fileTree,
            workspaceSync: {
              protocolVersion: 2,
              mode: 'v2',
              revision: response.revision,
              minRetainedRevision: response.revision,
            },
          },
          { expectedRevision: baseRevision },
        );
        if (!applied) {
          throw new Error('工作区本地版本已变化，服务端提交已完成，请刷新后重试');
        }
      } else {
        await this.syncPersistence!.advanceWorkspaceRevision(projectId, response.revision);
      }
      this.broadcastWorkspaceChange(projectId, 'committed', response.revision);
      this.notifyWorkspace(projectId);
      this.debug('file-tree-v2:replace-manifest:done', {
        operationId,
        nodes: manifest.nodes.length,
        tombstones: manifest.tombstones.length,
        revision: response.revision,
      });
      return;
    }
    // v1 路径：服务端在锁内仅替换 fileTree 子树，同步状态由 commit/setMode 维护
    const applicationId = this.options.applicationId;
    const requestId = ++syncedVfsFileModuleWriteSeq;
    this.debug(
      'file-tree:put:start',
      {
        requestId,
        applicationId,
        previousSource: previousState?.source,
        nodes: manifest.nodes.length,
        tombstones: manifest.tombstones.length,
        manifestUpdatedAt: manifest.updatedAt,
      },
      { stack: true },
    );
    await this.client.request(`/app/workspace/${applicationId}/fileTree`, {
      method: 'PUT',
      body: manifest,
    });
    sharedFileTreeManifestCacheByApplicationId.set(applicationId, {
      value: manifest as unknown as Record<string, unknown>,
      fetchedAt: Date.now(),
    });
    this.debug('file-tree:put:done', {
      requestId,
      applicationId,
      nodes: manifest.nodes.length,
      tombstones: manifest.tombstones.length,
    });
  }

  private async syncSharedFileTreeFromLocal(
    projectId: string,
    tombstones: SharedFileTreeTombstone[] = [],
    reason = 'unknown',
    includePendingFileIds: readonly string[] = [],
  ): Promise<SharedFileTreeSyncResult> {
    return await runSharedFileTreeExclusive(this.options.applicationId, () =>
      this.syncSharedFileTreeFromLocalUnlocked(
        projectId,
        tombstones,
        reason,
        includePendingFileIds,
      ),
    );
  }

  private async syncSharedFileTreeFromLocalUnlocked(
    projectId: string,
    tombstones: SharedFileTreeTombstone[] = [],
    reason = 'unknown',
    includePendingFileIds: readonly string[] = [],
  ): Promise<SharedFileTreeSyncResult> {
    this.debug(
      'shared-tree:sync-from-local:start',
      { projectId, reason, tombstones: tombstones.length },
      { stack: true },
    );

    const pendingTombstones = readPendingSharedTombstones(this.options.applicationId, projectId);
    const mergedTombstones =
      pendingTombstones.length > 0
        ? mergePendingSharedTombstones(pendingTombstones, tombstones)
        : tombstones;
    const clearPendingTombstones = () => {
      if (pendingTombstones.length > 0) {
        writePendingSharedTombstones(this.options.applicationId, projectId, []);
      }
    };
    const storageState = await this.readSharedFileTreeManifestStorage(
      projectId,
      `syncSharedFileTreeFromLocal:${reason}`,
      { force: true },
    );
    const existingManifest = storageState.manifest;
    const persistManifest = async (nextManifest: SharedFileTreeManifest): Promise<void> => {
      try {
        await this.writeSharedFileTreeManifest(projectId, nextManifest, storageState);
      } catch (error) {
        // Re-queue drained/passed tombstones so a failed upload cannot lose them.
        if (mergedTombstones.length > 0) {
          writePendingSharedTombstones(this.options.applicationId, projectId, mergedTombstones);
        }
        throw error;
      }
      clearPendingTombstones();
    };
    const { manifest, skippedFileIds } = await this.buildSharedFileTreeManifestFromLocal(
      projectId,
      existingManifest,
      mergedTombstones,
      new Set(includePendingFileIds),
    );
    if (isSameSharedFileTreeManifestContent(existingManifest, manifest)) {
      clearPendingTombstones();
      this.debug('shared-tree:sync-from-local:skip-same-content', {
        projectId,
        reason,
        existingUpdatedAt: existingManifest.updatedAt,
        nextUpdatedAt: manifest.updatedAt,
        nodes: manifest.nodes.length,
        tombstones: manifest.tombstones.length,
      });
      this.hydratedManifestUpdatedAtByProject.set(projectId, existingManifest.updatedAt);
      this.markSharedFileTreeHydrated(projectId);
      this.invalidateRemoteOrphanScan(projectId);
      return {
        localChanged: false,
        manifestChanged: false,
        changedFileIds: [],
        skippedFileIds,
      };
    }
    this.debug('shared-tree:sync-from-local:write', {
      projectId,
      reason,
      existingUpdatedAt: existingManifest.updatedAt,
      nextUpdatedAt: manifest.updatedAt,
      nodes: manifest.nodes.length,
      tombstones: manifest.tombstones.length,
    });
    await persistManifest(manifest);
    this.hydratedManifestUpdatedAtByProject.set(projectId, manifest.updatedAt);
    this.markSharedFileTreeHydrated(projectId);
    this.invalidateRemoteOrphanScan(projectId);
    return {
      localChanged: false,
      manifestChanged: true,
      changedFileIds: [],
      skippedFileIds,
    };
  }

  private isSharedFileTreeHydrateFresh(projectId: string): boolean {
    const hydratedAt = this.hydratedAtByProject.get(projectId);
    return hydratedAt !== undefined && Date.now() - hydratedAt < SHARED_FILE_TREE_HYDRATE_TTL_MS;
  }

  private markSharedFileTreeHydrated(projectId: string): void {
    this.hydratedAtByProject.set(projectId, Date.now());
  }

  private async collectLocalSharedFileTreeInspectionNodes(
    projectId: string,
  ): Promise<LocalSharedFileTreeInspectionNodes> {
    const nodes = await this.baseVfs.listTree(projectId);
    const sharedNodes: SharedFileTreeDiffItem[] = [];
    const skippedLocal: SharedFileTreeDiffItem[] = [];

    for (const node of nodes) {
      if (isAgentRuntimeNode(node)) {
        continue;
      }
      if (node.type === 'directory') {
        sharedNodes.push(localSharedNodeToDiffItem(node, 'localOnly'));
        continue;
      }
      if (!isSharedFileType(node.fileType)) {
        continue;
      }
      const link = await this.loadDraftLink(projectId, node.id);
      if (link?.syncStatus === 'synced' && link.visibility !== 'recovery') {
        sharedNodes.push(localSharedNodeToDiffItem(node, 'localOnly'));
        continue;
      }
      skippedLocal.push(
        localSharedNodeToDiffItem(
          node,
          'skippedLocal',
          link?.visibility === 'recovery'
            ? `恢复区草稿: ${link.remoteId}`
            : link
              ? `草稿状态: ${link.syncStatus}`
              : '缺少远端草稿映射',
        ),
      );
    }

    return { nodes: sharedNodes, skippedLocal };
  }

  private async buildSharedFileTreeManifestFromLocal(
    projectId: string,
    existingManifest: SharedFileTreeManifest,
    tombstones: SharedFileTreeTombstone[],
    includePendingFileIds: ReadonlySet<string> = new Set(),
  ): Promise<{ manifest: SharedFileTreeManifest; skippedFileIds: string[] }> {
    const nodes = await this.baseVfs.listTree(projectId);
    const expandedTombstones = expandSharedDirectoryTombstones(existingManifest, tombstones);
    const tombstoneManifest = addSharedTombstones(existingManifest, expandedTombstones);
    const manifestTombstones = tombstoneManifest.tombstones;
    const manifestNodes: SharedFileTreeNode[] = [];
    const skippedFileIds = new Set<string>();
    for (const node of nodes) {
      if (isAgentRuntimeNode(node)) {
        skippedFileIds.add(node.id);
        continue;
      }
      if (node.type === 'directory') {
        manifestNodes.push({
          id: node.id,
          type: 'directory',
          name: node.name,
          parentId: node.parentId,
          ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
          createdAt: node.createdAt,
          updatedAt: node.updatedAt,
        });
        continue;
      }

      if (!isSharedFileType(node.fileType)) {
        continue;
      }
      const link = await this.loadDraftLink(projectId, node.id);
      const includeExplicitPending =
        includePendingFileIds.has(node.id) &&
        link?.syncStatus === 'pending' &&
        hasRemoteDraft(link);
      if (
        !link ||
        (link.syncStatus !== 'synced' && !includeExplicitPending) ||
        link.visibility === 'recovery'
      ) {
        skippedFileIds.add(node.id);
        continue;
      }
      manifestNodes.push({
        id: node.id,
        type: 'file',
        fileType: node.fileType,
        name: node.name,
        parentId: node.parentId,
        ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
        remoteId: link.remoteId,

        createdAt: node.createdAt,
        updatedAt: node.updatedAt,
        ...(link.lastRemoteUpdateTime ? { lastUpdateTime: link.lastRemoteUpdateTime } : {}),
        ...(link.lastRemoteUpdatedAt !== undefined
          ? { remoteUpdatedAt: link.lastRemoteUpdatedAt }
          : {}),
      });
    }

    const localNodeIds = new Set(manifestNodes.map((node) => node.id));
    const preservedRemoteNodes = tombstoneManifest.nodes.filter(
      (node) =>
        !localNodeIds.has(node.id) &&
        !hasSharedTombstone(tombstoneManifest, {
          id: node.id,
          remoteId: node.type === 'file' ? node.remoteId : undefined,
        }),
    );
    const updatedBy = this.options.getUserCode?.();
    const nextManifest = addSharedTombstones(
      {
        version: 1,
        applicationId: this.options.applicationId,
        updatedAt: new Date().toISOString(),
        ...(updatedBy ? { updatedBy } : {}),
        nodes: [...preservedRemoteNodes, ...manifestNodes],
        tombstones: manifestTombstones,
      },
      expandedTombstones,
    );
    return {
      manifest: {
        ...nextManifest,
        nodes: excludeAgentRuntimeManifestNodes(nextManifest.nodes).filter(
          (node) =>
            !hasSharedTombstone(nextManifest, {
              id: node.id,
              remoteId: node.type === 'file' ? node.remoteId : undefined,
            }),
        ),
      },
      skippedFileIds: Array.from(skippedFileIds),
    };
  }

  private async buildTombstonesForNodes(
    projectId: string,
    nodes: FSNodeMetadata[],
    linkByFileId?: Map<string, LocodeDraftLink>,
  ): Promise<SharedFileTreeTombstone[]> {
    const deletedAt = new Date().toISOString();
    const deletedBy = this.options.getUserCode?.();
    const tombstones: SharedFileTreeTombstone[] = [];
    const tombstonableNodes = nodes.filter(
      (node) =>
        !isAgentRuntimeNode(node) && (node.type !== 'file' || isSharedFileType(node.fileType)),
    );
    if (tombstonableNodes.length === 0) {
      return tombstones;
    }
    // Only shared files carry remoteIds, so skip the manifest read entirely
    // for local-only nodes (e.g. db documents must stay off the remote path).
    const manifestRemoteIdById = tombstonableNodes.some((node) => node.type === 'file')
      ? await this.loadSharedManifestRemoteIds(projectId)
      : new Map<string, string>();
    for (const node of tombstonableNodes) {
      const link =
        node.type === 'file'
          ? (linkByFileId?.get(node.id) ?? (await this.loadDraftLink(projectId, node.id)))
          : undefined;
      const remoteId = link?.remoteId ?? manifestRemoteIdById.get(node.id);
      tombstones.push({
        id: node.id,
        ...(remoteId ? { remoteId } : {}),
        ...(node.type === 'file' && isSharedFileType(node.fileType)
          ? { fileType: node.fileType }
          : {}),
        deletedAt,
        ...(deletedBy ? { deletedBy } : {}),
      });
    }
    return tombstones;
  }

  private async recycleRemoteFile(
    fileType: SharedFileTreeFileType,
    remoteId: string,
  ): Promise<void> {
    if (isDocumentFileType(fileType)) {
      await this.client.request(`/app/document/${encodeURIComponent(remoteId)}`, {
        method: 'DELETE',
      });
      return;
    }
    if (isPageSchemaFileType(fileType) || fileType === REACT_PAGE_FILE_TYPE) {
      await this.client.request(`/page/info/recycle/${remoteId}`, { method: 'POST' });
      return;
    }
    if (fileType === 'api') {
      await this.client.request(`/dde/info/recycle/${remoteId}`, { method: 'POST' });
      return;
    }
    await this.client.request(`/flow/define/recycle/${remoteId}`, { method: 'PUT' });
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
      .filter((node): node is FSNodeMetadata & { type: 'directory' } => node.type === 'directory')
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

  private async verifySharedFileTreeTombstones(
    projectId: string,
    expectedTombstones: SharedFileTreeTombstone[],
    reason: string,
  ): Promise<SharedFileTreeModuleState> {
    const retryDelays = [100, 300, 700, 1500, 2400];
    for (let attempt = 0; attempt < retryDelays.length; attempt += 1) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, retryDelays[attempt] ?? 0);
      });
      const latestState = await this.readSharedFileTreeManifestStorage(
        projectId,
        `${reason}:verify:${attempt + 1}`,
        { force: true },
      );
      const complete = expectedTombstones.every((tombstone) =>
        hasSharedTombstone(latestState.manifest, {
          id: tombstone.id,
          remoteId: tombstone.remoteId,
        }),
      );
      if (complete) {
        return latestState;
      }
      if (attempt >= retryDelays.length - 1) {
        break;
      }
      const repairedManifest = addSharedTombstones(
        {
          ...latestState.manifest,
          updatedAt: new Date().toISOString(),
          ...(this.options.getUserCode?.() ? { updatedBy: this.options.getUserCode?.() } : {}),
        },
        expectedTombstones,
      );
      await this.writeSharedFileTreeManifest(projectId, repairedManifest, latestState);
    }
    throw new Error(
      `Shared file tree tombstone verification failed (${expectedTombstones.length} expected)`,
    );
  }

  private async verifySharedFileTreeNodes(
    projectId: string,
    expectedNodes: SharedFileTreeFileNode[],
    reason: string,
  ): Promise<SharedFileTreeModuleState> {
    const expectedRemoteIds = new Set(expectedNodes.map((node) => node.remoteId));
    const retryDelays = [100, 300, 700, 1500, 2400];
    for (let attempt = 0; attempt < retryDelays.length; attempt += 1) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, retryDelays[attempt] ?? 0);
      });
      const latestState = await this.readSharedFileTreeManifestStorage(
        projectId,
        `${reason}:verify:${attempt + 1}`,
        { force: true },
      );
      const presentRemoteIds = new Set(
        latestState.manifest.nodes.flatMap((node) => (node.type === 'file' ? [node.remoteId] : [])),
      );
      const complete = expectedNodes.every(
        (node) =>
          presentRemoteIds.has(node.remoteId) &&
          !hasSharedTombstone(latestState.manifest, {
            id: node.id,
            remoteId: node.remoteId,
          }),
      );
      if (complete) {
        return latestState;
      }
      if (attempt >= retryDelays.length - 1) {
        break;
      }
      const repairedManifest: SharedFileTreeManifest = {
        ...latestState.manifest,
        updatedAt: new Date().toISOString(),
        ...(this.options.getUserCode?.() ? { updatedBy: this.options.getUserCode?.() } : {}),
        nodes: [
          ...latestState.manifest.nodes.filter(
            (node) => node.type !== 'file' || !expectedRemoteIds.has(node.remoteId),
          ),
          ...expectedNodes,
        ],
        tombstones: latestState.manifest.tombstones.filter(
          (item) => !expectedRemoteIds.has(item.id) && !expectedRemoteIds.has(item.remoteId ?? ''),
        ),
      };
      await this.writeSharedFileTreeManifest(projectId, repairedManifest, latestState);
    }
    throw new Error(`Shared file tree node verification failed (${expectedNodes.length} expected)`);
  }
  /**
   * Resolve remoteIds from the shared manifest as a fallback for nodes whose
   * draft link is missing (or has no remoteId). A tombstone without remoteId
   * is not recognized by the orphan-materialization guard, so the remote
   * draft would be pulled back into the local tree on the next hydrate and
   * the deleted file would "come back" after a refresh. On read failure this
   * degrades to the previous behavior (tombstone with local id only).
   */
  private async loadSharedManifestRemoteIds(projectId: string): Promise<Map<string, string>> {
    const remoteIdById = new Map<string, string>();
    try {
      const { manifest } = await this.readSharedFileTreeManifestStorage(
        projectId,
        'buildTombstonesForNodes',
      );
      for (const node of manifest.nodes) {
        if (node.type === 'file' && node.remoteId) {
          remoteIdById.set(node.id, node.remoteId);
        }
      }
    } catch (error) {
      this.debug('buildTombstonesForNodes:manifest-fallback-failed', {
        projectId,
        message: error instanceof Error ? error.message : String(error),
      });
    }
    return remoteIdById;
  }

  private invalidateSharedRecycleRemoteIdsCache(): void {
    sharedRecycleRemoteIdsCacheByApplicationId.delete(this.options.applicationId);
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

  private async fetchSharedRemoteDraftRefs(): Promise<Map<string, RemoteDraftRef>> {
    const [pageRows, apiRows, flowRows, recycledRemoteIds, documentRows] = await Promise.all([
      this.fetchAllRows('/page/info/draft/query', { applicationId: this.options.applicationId }),
      this.fetchAllRows('/dde/info/draft/query', { applicationId: this.options.applicationId }),
      this.fetchAllRows('/flow/define/draft/query', { applicationId: this.options.applicationId }),
      this.fetchSharedRecycleRemoteIds(),
      this.fetchDocumentRows(),
    ]);
    return this.buildSharedRemoteDraftRefs(
      pageRows,
      apiRows,
      flowRows,
      recycledRemoteIds,
      documentRows,
    );
  }

  private buildSharedRemoteDraftRefs(
    pageRows: Record<string, unknown>[],
    apiRows: Record<string, unknown>[],
    flowRows: Record<string, unknown>[],
    recycledRemoteIds: Set<string>,
    documentRows: Record<string, unknown>[] = [],
  ): Map<string, RemoteDraftRef> {
    const refs = new Map<string, RemoteDraftRef>();
    let skippedRecycledRefs = 0;

    for (const row of pageRows) {
      const id = firstString(row, ['pageId']);
      if (!id) {
        continue;
      }
      if (recycledRemoteIds.has(id)) {
        skippedRecycledRefs += 1;
        continue;
      }
      const pageDefinition = parseOptionalJsonRecord(row.pageDefinition);
      const surface =
        firstString(row, ['surface', 'fileType', 'pageType', 'type']) ??
        (pageDefinition
          ? firstString(pageDefinition, ['surface', 'fileType', 'pageType', 'type'])
          : undefined);
      const fileType: SharedFileTreeFileType = isReactPageDraft(row)
        ? REACT_PAGE_FILE_TYPE
        : surface === 'mobile'
          ? 'mobile'
          : 'page';
      const createdAt = firstNumber(row, ['createTime', 'createdAt']);
      const lastUpdateTime = firstString(row, ['lastUpdateTime', 'updateTime', 'updatedAt']);
      const updatedAt = firstNumber(row, ['lastUpdateTime', 'updateTime', 'updatedAt']);
      refs.set(id, {
        id,
        name: firstString(row, ['pageName', 'name']) ?? id,
        fileType,
        ...(createdAt !== undefined ? { createdAt } : {}),
        ...(lastUpdateTime ? { lastUpdateTime } : {}),
        ...(updatedAt !== undefined ? { updatedAt } : {}),
        raw: row,
      });
    }

    for (const row of apiRows) {
      const id = firstString(row, ['optApiId']);
      if (!id) {
        continue;
      }
      if (recycledRemoteIds.has(id)) {
        skippedRecycledRefs += 1;
        continue;
      }
      const createdAt = firstNumber(row, ['createTime', 'createdAt']);
      const lastUpdateTime = firstString(row, ['lastUpdateTime', 'updateTime', 'updatedAt']);
      const updatedAt = firstNumber(row, ['lastUpdateTime', 'updateTime', 'updatedAt']);
      this.apiSwaggerDocCache.set(id, {
        ...(lastUpdateTime ? { lastUpdateTime } : {}),
        hasSwaggerDoc: hasSwaggerDocument(row.extProps),
      });
      refs.set(id, {
        id,
        name: firstString(row, ['optName', 'name']) ?? id,
        fileType: 'api',
        ...(createdAt !== undefined ? { createdAt } : {}),
        ...(lastUpdateTime ? { lastUpdateTime } : {}),
        ...(updatedAt !== undefined ? { updatedAt } : {}),
        raw: row,
      });
    }

    for (const row of flowRows) {
      const id = firstString(row, ['flowCode']);
      if (!id) {
        continue;
      }
      if (recycledRemoteIds.has(id)) {
        skippedRecycledRefs += 1;
        continue;
      }
      const createdAt = firstNumber(row, ['createTime', 'createdAt']);
      const lastUpdateTime = firstString(row, ['lastUpdateTime', 'updateTime', 'updatedAt']);
      const updatedAt = firstNumber(row, ['lastUpdateTime', 'updateTime', 'updatedAt']);
      refs.set(id, {
        id,
        name: firstString(row, ['flowName', 'name']) ?? id,
        fileType: 'flow',
        ...(createdAt !== undefined ? { createdAt } : {}),
        ...(lastUpdateTime ? { lastUpdateTime } : {}),
        ...(updatedAt !== undefined ? { updatedAt } : {}),
        raw: row,
      });
    }

    for (const row of documentRows) {
      const id = firstString(row, ['docId']);
      const docType = firstString(row, ['docType']);
      if (
        !id ||
        !docType ||
        ['workspace', 'applicationMap', 'testStats'].includes(docType) ||
        recycledRemoteIds.has(id) ||
        row.deleted === true ||
        row.deleted === 'T'
      )
        continue;
      refs.set(id, {
        id,
        name: firstString(row, ['docName']) ?? id,
        fileType: docType === 'requirement' ? 'md' : docType === 'tableDesign' ? 'db' : 'document',
        docType,
        raw: row,
      });
    }

    if (skippedRecycledRefs > 0) {
      this.debug('remote-draft:skip-recycled', {
        applicationId: this.options.applicationId,
        skipped: skippedRecycledRefs,
      });
    }
    return refs;
  }

  private async fetchSharedRecycleRemoteIds(): Promise<Set<string>> {
    const applicationId = this.options.applicationId;
    const now = Date.now();
    const cached = sharedRecycleRemoteIdsCacheByApplicationId.get(applicationId);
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

    const requestPromise = this.fetchSharedRecycleRemoteIdsOnce()
      .then((remoteIds) => {
        if (
          sharedRecycleRemoteIdsCacheByApplicationId.get(applicationId)?.promise === requestPromise
        ) {
          sharedRecycleRemoteIdsCacheByApplicationId.set(applicationId, {
            value: remoteIds,
            fetchedAt: Date.now(),
          });
        }
        return remoteIds;
      })
      .catch((error) => {
        const cachedAfterFailure = sharedRecycleRemoteIdsCacheByApplicationId.get(applicationId);
        if (cachedAfterFailure?.promise === requestPromise) {
          sharedRecycleRemoteIdsCacheByApplicationId.delete(applicationId);
        }
        this.debug('remote-recycle:get:error', {
          applicationId,
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      })
      .finally(() => {
        const latestCached = sharedRecycleRemoteIdsCacheByApplicationId.get(applicationId);
        if (latestCached?.promise === requestPromise) {
          sharedRecycleRemoteIdsCacheByApplicationId.set(applicationId, {
            ...latestCached,
            promise: undefined,
          });
        }
      });
    sharedRecycleRemoteIdsCacheByApplicationId.set(applicationId, {
      ...(cached?.value ? { value: cached.value, fetchedAt: cached.fetchedAt } : {}),
      promise: requestPromise,
    });
    return await requestPromise;
  }

  private async fetchSharedRecycleRemoteIdsOnce(): Promise<Set<string>> {
    const recycleRequests = [
      { path: '/page/info/recycle', idKey: 'pageId' },
      { path: '/dde/info/recycle', idKey: 'optApiId' },
      { path: '/flow/define/recycle', idKey: 'flowCode' },
    ];
    const results = await Promise.all(
      recycleRequests.map((request) => this.fetchRecycleRows(request.path)),
    );
    const remoteIds = new Set<string>();
    results.forEach((rows, index) => {
      const request = recycleRequests[index];
      if (!request) {
        return;
      }
      addRecycleRemoteIds(remoteIds, rows, request.idKey);
    });
    addRecycleRemoteIds(remoteIds, await this.fetchDocumentRows(true), 'docId');
    return remoteIds;
  }

  private async fetchAllRows(
    path: string,
    filters: Record<string, unknown> = {},
  ): Promise<Record<string, unknown>[]> {
    const rows: Record<string, unknown>[] = [];
    const seenRowKeys = new Set<string>();
    for (let pageNo = 1; pageNo <= 1000; pageNo += 1) {
      const response = await this.client.request<unknown>(path, {
        query: {
          pageNo,
          pageSize: REMOTE_DRAFT_PAGE_SIZE,
          ...filters,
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
      if (pageRows.length < REMOTE_DRAFT_PAGE_SIZE) {
        if (totalRows !== undefined && rows.length < totalRows) {
          throw new Error(
            `Remote draft pagination ended early: ${path} (${rows.length}/${totalRows})`,
          );
        }
        return rows;
      }
      if (pageNo > 1 && addedRows === 0) {
        throw new Error(`Remote draft pagination made no progress: ${path} (page ${pageNo})`);
      }
    }
    throw new Error(`Remote draft pagination exceeded 1000 pages: ${path}`);
  }

  private async getLocalSharedFileContentState(
    projectId: string,
    node: FSNodeMetadata,
    link: LocodeDraftLink | undefined,
  ): Promise<LocalSharedFileContentState> {
    // IndexedDB exposes this bit without reading the content store. This is
    // important during hydration: a missing row must be repairable without
    // turning every file refresh into a full content read.
    if (node.contentCached === false) {
      return 'missing';
    }
    try {
      const content = await this.baseVfs.readFile(projectId, node.id);
      if (!link?.lastSyncedDigest && !link?.lastPublishedDigest) {
        return 'dirty';
      }
      const digest = getDraftDigest(node, content);
      return digest !== normalizeDraftDigest(link.lastSyncedDigest) &&
        digest !== normalizeDraftDigest(link.lastPublishedDigest)
        ? 'dirty'
        : 'clean';
    } catch {
      return 'missing';
    }
  }

  private async canHydrateMissingSharedFileContent(
    projectId: string,
    fileId: string,
  ): Promise<boolean> {
    const state = await this.syncPersistence?.getFileSyncState(projectId, fileId);
    return !state || state.status === 'metadata-only' || state.status === 'clean';
  }

  private async decorateWorkspaceConflicts(
    projectId: string,
    conflicts: WorkspaceConflictRecord[],
  ): Promise<WorkspaceConflictRecord[]> {
    if (!this.syncPersistence || conflicts.length === 0) return conflicts;
    const snapshot = await this.syncPersistence.getWorkspaceSnapshot(projectId);
    const nodeById = new Map(snapshot.nodes.map((node) => [node.id, node]));
    return conflicts.map((conflict) => {
      const node = nodeById.get(conflict.fileId);
      return node?.type === 'file' && node.contentCached === false
        ? { ...conflict, localContentMissing: true }
        : conflict;
    });
  }

  private async quarantineManifestExternalLocalFiles(
    projectId: string,
    manifest: SharedFileTreeManifest,
  ): Promise<string[]> {
    const localNodes = await this.baseVfs.listTree(projectId);
    const manifestFileIds = new Set<string>();
    const manifestRemoteIds = new Set<string>();
    for (const node of manifest.nodes) {
      if (node.type !== 'file') {
        continue;
      }
      manifestFileIds.add(node.id);
      manifestRemoteIds.add(node.remoteId);
    }

    const links = await this.listDraftLinks(projectId).catch(() => []);
    const linkByFileId = new Map(links.map((link) => [link.fileId, link]));
    const changedLinks: LocodeDraftLink[] = [];
    for (const node of localNodes) {
      if (node.type !== 'file' || !isSharedFileType(node.fileType)) {
        continue;
      }
      const link = linkByFileId.get(node.id);
      if (!link || link.syncStatus !== 'synced') {
        continue;
      }
      const belongsToManifest =
        manifestFileIds.has(node.id) || manifestRemoteIds.has(link.remoteId);
      const tombstoned = hasSharedTombstone(manifest, {
        id: node.id,
        remoteId: link.remoteId,
      });
      if (link.visibility === 'unclassified' && !belongsToManifest && !tombstoned) continue;
      const shouldRecover = !belongsToManifest && !tombstoned;
      if (shouldRecover && link.visibility !== 'recovery') {
        changedLinks.push({
          ...link,
          visibility: 'recovery',
          orphanReason: 'manifest_external',
          updatedAt: new Date().toISOString(),
        });
        continue;
      }
      if (!shouldRecover && link.visibility === 'recovery') {
        const workspaceLink = { ...link };
        delete workspaceLink.orphanReason;
        changedLinks.push({
          ...workspaceLink,
          visibility: 'workspace',
          updatedAt: new Date().toISOString(),
        });
      }
    }
    await this.saveDraftLinks(changedLinks);
    const changedFileIds = changedLinks.map((link) => link.fileId);
    if (changedFileIds.length > 0) {
      this.invalidateRemoteOrphanScan(projectId);
      this.debug('shared-tree:quarantine-updated', {
        projectId,
        changedFiles: changedFileIds.length,
      });
    }
    return changedFileIds;
  }

  private async reconcileSharedFileTree(
    projectId: string,
    manifest: SharedFileTreeManifest,
    options: {
      remoteDrafts?: Map<string, RemoteDraftRef> | undefined;
      validateRemotePresence?: boolean | undefined;
    } = {},
  ): Promise<HydrateResult> {
    const remoteDrafts = options.remoteDrafts;
    const recycledRemoteIds = remoteDrafts ? await this.fetchSharedRecycleRemoteIds() : undefined;
    let localChanged = false;
    let manifestChanged = false;
    const hydratedFileIds = new Set<string>();
    const skippedFileIds = new Set<string>();
    let nextManifest: SharedFileTreeManifest = {
      ...manifest,
      nodes: manifest.nodes.filter(
        (node) =>
          !hasSharedTombstone(manifest, {
            id: node.id,
            remoteId: node.type === 'file' ? node.remoteId : undefined,
          }),
      ),
    };
    validateSharedFileTreeManifest(nextManifest);
    const localNodes = await this.baseVfs.listTree(projectId);
    const localById = new Map(localNodes.map((node) => [node.id, node]));
    const preloadedContentByFileId = await this.preloadSharedFileTreeContent(
      projectId,
      nextManifest,
      localById,
      remoteDrafts,
      recycledRemoteIds,
      options.validateRemotePresence === true,
    );
    if (await this.applySharedTombstones(projectId, manifest, localById)) {
      localChanged = true;
    }

    const directoryNodes = nextManifest.nodes
      .filter((node): node is SharedFileTreeDirectoryNode => node.type === 'directory')
      .sort(
        (left, right) =>
          getManifestNodeDepth(left, nextManifest) - getManifestNodeDepth(right, nextManifest),
      );
    for (const directory of directoryNodes) {
      const existing = localById.get(directory.id);
      if (!existing) {
        const parentId =
          directory.parentId && localById.has(directory.parentId) ? directory.parentId : null;
        const created = await this.baseVfs.createDirectory(projectId, parentId, directory.name, {
          id: directory.id,
        });
        localById.set(created.id, created);
        localChanged = true;
        continue;
      }
      if (existing.type !== 'directory') {
        continue;
      }
      let current = existing;
      if (current.name !== directory.name) {
        current = await this.baseVfs.rename(projectId, current.id, directory.name);
        localById.set(current.id, current);
        localChanged = true;
      }
      if (
        current.parentId !== directory.parentId &&
        (!directory.parentId || localById.has(directory.parentId))
      ) {
        current = await this.baseVfs.move(projectId, current.id, directory.parentId);
        localById.set(current.id, current);
        localChanged = true;
      }
    }

    for (const fileNode of nextManifest.nodes.filter(
      (node): node is SharedFileTreeFileNode => node.type === 'file',
    )) {
      const remote = remoteDrafts?.get(fileNode.remoteId);
      const existing = localById.get(fileNode.id);
      if (recycledRemoteIds?.has(fileNode.remoteId)) {
        nextManifest = addSharedTombstones(nextManifest, [
          {
            id: fileNode.id,
            remoteId: fileNode.remoteId,
            fileType: fileNode.fileType,
            deletedAt: new Date().toISOString(),
            ...(this.options.getUserCode?.() ? { deletedBy: this.options.getUserCode?.() } : {}),
          },
        ]);
        if (existing) {
          await this.deleteLocalNodeForSharedTombstone(projectId, existing, localById);
          localChanged = true;
        }
        manifestChanged = true;
        continue;
      }
      const remoteVersion = getSharedFileRemoteVersion(fileNode, remote);
      const remoteUpdatedManifest = setSharedFileRemoteVersion(
        nextManifest,
        fileNode.id,
        remoteVersion,
      );
      if (remoteUpdatedManifest.changed) {
        nextManifest = remoteUpdatedManifest.manifest;
        manifestChanged = true;
      }
      if (options.validateRemotePresence && remoteDrafts && !remote) {
        nextManifest = addSharedTombstones(nextManifest, [
          {
            id: fileNode.id,
            remoteId: fileNode.remoteId,
            fileType: fileNode.fileType,
            deletedAt: new Date().toISOString(),
            ...(this.options.getUserCode?.() ? { deletedBy: this.options.getUserCode?.() } : {}),
          },
        ]);
        if (existing) {
          await this.deleteLocalNodeForSharedTombstone(projectId, existing, localById);
          localChanged = true;
        }
        manifestChanged = true;
        continue;
      }

      if (!existing) {
        const loaded = preloadedContentByFileId.get(fileNode.id);
        if (!loaded) {
          throw new Error(`共享文件预加载结果缺失: ${fileNode.id}`);
        }
        const parentId =
          fileNode.parentId && localById.has(fileNode.parentId) ? fileNode.parentId : null;
        const created = await this.baseVfs.createFile(
          projectId,
          parentId,
          fileNode.name,
          loaded.fileType,
          loaded.content,
          { id: fileNode.id },
        );
        const digest = getDraftDigest(created, loaded.content);
        const loadedRemoteVersion = getLoadedRemoteVersion(loaded, remoteVersion);
        await this.saveDraftLink({
          projectId,
          fileId: created.id,
          fileType: loaded.fileType,
          remoteId: fileNode.remoteId,
          syncStatus: 'synced',
          lastSyncedDigest: digest,
          lastPublishedDigest: digest,
          ...draftLinkVersionFields(loadedRemoteVersion),
          createdAt: new Date(fileNode.createdAt).toISOString(),
          updatedAt: new Date(fileNode.updatedAt).toISOString(),
        });
        const loadedRemoteUpdatedManifest = setSharedFileRemoteVersion(
          nextManifest,
          fileNode.id,
          loadedRemoteVersion,
        );
        if (loadedRemoteUpdatedManifest.changed) {
          nextManifest = loadedRemoteUpdatedManifest.manifest;
          manifestChanged = true;
        }
        localById.set(created.id, created);
        if (loaded.reactPageProject) {
          const moduleHydration = await this.ensureReactPageProjectModules(
            projectId,
            created,
            loaded.reactPageProject,
            localById,
          );
          if (moduleHydration.changed) {
            for (const hydratedId of moduleHydration.hydratedFileIds) {
              hydratedFileIds.add(hydratedId);
            }
          }
        }
        hydratedFileIds.add(created.id);
        localChanged = true;
        continue;
      }

      if (existing.type !== 'file' || !isSharedFileType(existing.fileType)) {
        continue;
      }
      const existingLink = await this.loadDraftLink(projectId, fileNode.id);
      const comparisonVersion = remoteDrafts
        ? {
            ...(remote?.lastUpdateTime ? { lastUpdateTime: remote.lastUpdateTime } : {}),
            ...(remote?.updatedAt !== undefined ? { remoteUpdatedAt: remote.updatedAt } : {}),
          }
        : {
            ...(fileNode.lastUpdateTime ? { lastUpdateTime: fileNode.lastUpdateTime } : {}),
            ...(fileNode.remoteUpdatedAt !== undefined
              ? { remoteUpdatedAt: fileNode.remoteUpdatedAt }
              : {}),
          };
      const contentHydrationAlreadyCurrent =
        isSameRemoteVersion(
          existingLink?.lastRemoteUpdateTime,
          existingLink?.lastRemoteUpdatedAt,
          comparisonVersion.lastUpdateTime,
          comparisonVersion.remoteUpdatedAt,
        ) ||
        isSameRemoteVersion(
          fileNode.lastUpdateTime,
          fileNode.remoteUpdatedAt,
          comparisonVersion.lastUpdateTime,
          comparisonVersion.remoteUpdatedAt,
        );
      const remoteMissingFromList = Boolean(remoteDrafts && !remote);
      const localContentState =
        !contentHydrationAlreadyCurrent || existing.contentCached === false
          ? await this.getLocalSharedFileContentState(projectId, existing, existingLink)
          : 'clean';
      const canHydrateMissingContent =
        localContentState !== 'missing' ||
        (await this.canHydrateMissingSharedFileContent(projectId, existing.id));
      const shouldHydrateContent =
        !remoteMissingFromList &&
        (!contentHydrationAlreadyCurrent ||
          (localContentState === 'missing' && canHydrateMissingContent));
      const isDirty = localContentState === 'dirty';
      const unresolvedMissingContent = localContentState === 'missing' && !canHydrateMissingContent;
      let current = existing;
      if (current.name !== fileNode.name) {
        current = await this.baseVfs.rename(projectId, current.id, fileNode.name);
        localById.set(current.id, current);
        hydratedFileIds.add(current.id);
        localChanged = true;
      }
      if (
        current.parentId !== fileNode.parentId &&
        (!fileNode.parentId || localById.has(fileNode.parentId))
      ) {
        current = await this.baseVfs.move(projectId, current.id, fileNode.parentId);
        localById.set(current.id, current);
        hydratedFileIds.add(current.id);
        localChanged = true;
      }
      if (shouldHydrateContent && !isDirty) {
        const loaded = preloadedContentByFileId.get(fileNode.id);
        if (!loaded) {
          throw new Error(`共享文件预加载结果缺失: ${fileNode.id}`);
        }
        await this.baseVfs.writeFile(projectId, current.id, loaded.content);
        hydratedFileIds.add(current.id);
        const digest = getDraftDigest(current, loaded.content);
        const loadedRemoteVersion = getLoadedRemoteVersion(loaded, remoteVersion);
        await this.saveDraftLink({
          projectId,
          fileId: fileNode.id,
          fileType: loaded.fileType,
          remoteId: fileNode.remoteId,
          syncStatus: 'synced',
          lastSyncedDigest: digest,
          lastPublishedDigest: digest,
          ...(existingLink?.createdAt ? { createdAt: existingLink.createdAt } : {}),
          ...draftLinkVersionFields(loadedRemoteVersion),
          updatedAt: new Date().toISOString(),
        });
        const loadedRemoteUpdatedManifest = setSharedFileRemoteVersion(
          nextManifest,
          fileNode.id,
          loadedRemoteVersion,
        );
        if (loadedRemoteUpdatedManifest.changed) {
          nextManifest = loadedRemoteUpdatedManifest.manifest;
          manifestChanged = true;
        }
        if (loaded.reactPageProject) {
          const moduleHydration = await this.ensureReactPageProjectModules(
            projectId,
            current,
            loaded.reactPageProject,
            localById,
          );
          if (moduleHydration.changed) {
            localChanged = true;
            for (const hydratedId of moduleHydration.hydratedFileIds) {
              hydratedFileIds.add(hydratedId);
            }
          }
        }
        continue;
      }
      if (
        !shouldHydrateContent &&
        current.fileType === REACT_PAGE_FILE_TYPE &&
        !this.hasReactPageProjectModuleNodes(localById, current.id)
      ) {
        const loaded = preloadedContentByFileId.get(fileNode.id);
        if (loaded?.reactPageProject) {
          const moduleHydration = await this.ensureReactPageProjectModules(
            projectId,
            current,
            loaded.reactPageProject,
            localById,
          );
          if (moduleHydration.changed) {
            localChanged = true;
            for (const hydratedId of moduleHydration.hydratedFileIds) {
              hydratedFileIds.add(hydratedId);
            }
          }
        }
      }
      if (
        (existingLink?.remoteId !== fileNode.remoteId ||
          existingLink?.syncStatus !== 'synced' ||
          (!isDirty &&
            !remoteMissingFromList &&
            hasRemoteVersion(remoteVersion) &&
            shouldBackfillRemoteVersion(
              existingLink?.lastRemoteUpdateTime,
              existingLink?.lastRemoteUpdatedAt,
              remoteVersion,
            ))) &&
        !unresolvedMissingContent
      ) {
        await this.saveDraftLink({
          projectId,
          fileId: fileNode.id,
          fileType: existing.fileType,
          remoteId: fileNode.remoteId,
          syncStatus: 'synced',
          ...(existingLink?.lastSyncedDigest
            ? { lastSyncedDigest: existingLink.lastSyncedDigest }
            : {}),
          ...(existingLink?.lastPublishedDigest
            ? { lastPublishedDigest: existingLink.lastPublishedDigest }
            : {}),
          ...(!isDirty && !remoteMissingFromList ? draftLinkVersionFields(remoteVersion) : {}),
          ...(existingLink?.createdAt ? { createdAt: existingLink.createdAt } : {}),
          updatedAt: new Date(fileNode.updatedAt).toISOString(),
        });
      }
    }

    const updatedBy = this.options.getUserCode?.();
    return {
      manifest: {
        ...nextManifest,
        updatedAt: manifestChanged ? new Date().toISOString() : nextManifest.updatedAt,
        ...(updatedBy ? { updatedBy } : {}),
      },
      changed: localChanged || manifestChanged,
      localChanged,
      manifestChanged,
      hydratedFileIds: Array.from(hydratedFileIds),
      skippedFileIds: Array.from(skippedFileIds),
    };
  }

  private async preloadSharedFileTreeContent(
    projectId: string,
    manifest: SharedFileTreeManifest,
    localById: Map<string, FSNodeMetadata>,
    remoteDrafts: Map<string, RemoteDraftRef> | undefined,
    recycledRemoteIds: Set<string> | undefined,
    validateRemotePresence: boolean,
  ): Promise<Map<string, LoadedSharedFileContent>> {
    const loadedByFileId = new Map<string, LoadedSharedFileContent>();
    const manifestPaths = buildSharedFileTreeManifestPathMap(manifest);
    const localByPath = new Map(
      Array.from(localById.values()).map((node) => [node.path.toLocaleLowerCase(), node]),
    );
    for (const manifestNode of manifest.nodes) {
      const existing = localById.get(manifestNode.id);
      if (
        existing &&
        ((manifestNode.type === 'directory' && existing.type !== 'directory') ||
          (manifestNode.type === 'file' && existing.type !== 'file'))
      ) {
        throw new Error(`Manifest 节点与本地节点类型冲突: ${manifestNode.id}`);
      }
      const targetPath = manifestPaths.get(manifestNode.id)?.toLocaleLowerCase();
      const pathOwner = targetPath ? localByPath.get(targetPath) : undefined;
      if (!pathOwner || pathOwner.id === manifestNode.id) {
        continue;
      }
      const ownerLink =
        pathOwner.type === 'file'
          ? await this.loadDraftLink(projectId, pathOwner.id).catch(() => undefined)
          : undefined;
      if (
        hasSharedTombstone(manifest, {
          id: pathOwner.id,
          remoteId: ownerLink?.remoteId,
        })
      ) {
        continue;
      }
      throw new Error(
        `Manifest 路径与本地节点冲突: ${targetPath ?? manifestNode.id} (${pathOwner.id})`,
      );
    }
    const files = manifest.nodes.filter(
      (node): node is SharedFileTreeFileNode => node.type === 'file',
    );
    await mapWithConcurrency(files, 4, async (fileNode) => {
      const remote = remoteDrafts?.get(fileNode.remoteId);
      if (
        recycledRemoteIds?.has(fileNode.remoteId) ||
        (validateRemotePresence && remoteDrafts && !remote)
      ) {
        return;
      }
      const existing = localById.get(fileNode.id);
      if (existing && (existing.type !== 'file' || !isSharedFileType(existing.fileType))) {
        throw new Error(`Manifest 节点与本地节点类型冲突: ${fileNode.id}`);
      }

      let shouldLoad = !existing;
      if (existing?.type === 'file' && isSharedFileType(existing.fileType)) {
        const existingLink = await this.loadDraftLink(projectId, fileNode.id);
        const comparisonVersion = remoteDrafts
          ? {
              ...(remote?.lastUpdateTime ? { lastUpdateTime: remote.lastUpdateTime } : {}),
              ...(remote?.updatedAt !== undefined ? { remoteUpdatedAt: remote.updatedAt } : {}),
            }
          : {
              ...(fileNode.lastUpdateTime ? { lastUpdateTime: fileNode.lastUpdateTime } : {}),
              ...(fileNode.remoteUpdatedAt !== undefined
                ? { remoteUpdatedAt: fileNode.remoteUpdatedAt }
                : {}),
            };
        const contentHydrationAlreadyCurrent =
          isSameRemoteVersion(
            existingLink?.lastRemoteUpdateTime,
            existingLink?.lastRemoteUpdatedAt,
            comparisonVersion.lastUpdateTime,
            comparisonVersion.remoteUpdatedAt,
          ) ||
          isSameRemoteVersion(
            fileNode.lastUpdateTime,
            fileNode.remoteUpdatedAt,
            comparisonVersion.lastUpdateTime,
            comparisonVersion.remoteUpdatedAt,
          );
        const remoteMissingFromList = Boolean(remoteDrafts && !remote);
        const localContentState =
          !contentHydrationAlreadyCurrent || existing.contentCached === false
            ? await this.getLocalSharedFileContentState(projectId, existing, existingLink)
            : 'clean';
        const canHydrateMissingContent =
          localContentState !== 'missing' ||
          (await this.canHydrateMissingSharedFileContent(projectId, existing.id));
        const shouldHydrateContent =
          !remoteMissingFromList &&
          (!contentHydrationAlreadyCurrent ||
            (localContentState === 'missing' && canHydrateMissingContent));
        const isDirty = localContentState === 'dirty';
        shouldLoad =
          (shouldHydrateContent && !isDirty) ||
          (!shouldHydrateContent &&
            existing.fileType === REACT_PAGE_FILE_TYPE &&
            !this.hasReactPageProjectModuleNodes(localById, existing.id));
      }
      if (!shouldLoad) {
        return;
      }
      try {
        const loaded = await this.loadSharedFileContent(fileNode, remote);
        if (!loaded) {
          throw new Error('远端内容为空');
        }
        loadedByFileId.set(fileNode.id, loaded);
      } catch (error) {
        throw new Error(`加载 Manifest 文件失败 (${fileNode.id}): ${errorMessage(error)}`, {
          cause: error,
        });
      }
    });
    return loadedByFileId;
  }

  private async applySharedTombstones(
    projectId: string,
    manifest: SharedFileTreeManifest,
    localById: Map<string, FSNodeMetadata>,
  ): Promise<boolean> {
    let changed = false;
    const localFileIdByRemoteId = new Map<string, string>();
    await Promise.all(
      Array.from(localById.values()).map(async (node) => {
        if (node.type !== 'file' || !isSharedFileType(node.fileType)) {
          return;
        }
        const link = await this.loadDraftLink(projectId, node.id).catch(() => undefined);
        if (link?.remoteId) {
          localFileIdByRemoteId.set(link.remoteId, node.id);
        }
      }),
    );
    for (const tombstone of manifest.tombstones) {
      const directNode = localById.get(tombstone.id);
      if (directNode) {
        await this.deleteLocalNodeForSharedTombstone(projectId, directNode, localById);
        changed = true;
        continue;
      }
      if (!tombstone.remoteId) {
        continue;
      }
      const linkedNodeId = localFileIdByRemoteId.get(tombstone.remoteId);
      const linkedNode = linkedNodeId ? localById.get(linkedNodeId) : undefined;
      if (linkedNode) {
        await this.deleteLocalNodeForSharedTombstone(projectId, linkedNode, localById);
        changed = true;
      }
    }
    return changed;
  }

  private async deleteLocalNodeForSharedTombstone(
    projectId: string,
    node: FSNodeMetadata,
    localById: Map<string, FSNodeMetadata>,
  ): Promise<void> {
    if (node.type === 'directory') {
      const descendants = collectDescendantNodes(Array.from(localById.values()), node.id);
      await this.baseVfs.deleteDirectory(projectId, node.id, true);
      for (const deletedNode of descendants) {
        localById.delete(deletedNode.id);
        if (deletedNode.type === 'file') {
          await this.removeDraftLink(projectId, deletedNode.id);
        }
      }
      return;
    }
    await this.baseVfs.deleteFile(projectId, node.id);
    await this.removeDraftLink(projectId, node.id);
    localById.delete(node.id);
  }

  private async loadSharedFileContent(
    node: SharedFileTreeFileNode,
    remote?: RemoteDraftRef,
  ): Promise<LoadedSharedFileContent | undefined> {
    if (isDocumentFileType(node.fileType)) {
      const response = await this.workspaceSyncClient.getContents([
        { remoteId: node.remoteId, fileType: node.fileType },
      ]);
      const item = response.items[0];
      return item?.status === 'ok'
        ? this.decodeSharedFileContent(node, item.draft, remote)
        : undefined;
    }
    const path =
      node.fileType === 'api'
        ? `/dde/info/draft/${node.remoteId}`
        : node.fileType === 'flow'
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
    if (isDocumentFileType(node.fileType)) {
      const content = raw.docContent;
      return {
        fileType: node.fileType,
        content:
          node.fileType === 'md'
            ? String(content ?? '')
            : typeof content === 'string'
              ? JSON.parse(content)
              : (content ?? {}),
        ...extractDraftRemoteVersion(raw, getSharedFileRemoteVersion(node, remote)),
      };
    }
    if (node.fileType === REACT_PAGE_FILE_TYPE) {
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
        fileType: REACT_PAGE_FILE_TYPE,
        content: source ?? '',
        ...(project ? { reactPageProject: project } : {}),
        ...(remoteVersion.lastUpdateTime ? { lastUpdateTime: remoteVersion.lastUpdateTime } : {}),
        ...(remoteVersion.remoteUpdatedAt !== undefined
          ? { remoteUpdatedAt: remoteVersion.remoteUpdatedAt }
          : {}),
      };
    }
    if (node.fileType === 'page' || node.fileType === 'mobile') {
      const schema = mergeLocodePageDraftToSchema(raw);
      const remoteVersion = extractDraftRemoteVersion(
        raw,
        getSharedFileRemoteVersion(node, remote),
      );
      return {
        fileType: schema.surface === 'mobile' || node.fileType === 'mobile' ? 'mobile' : 'page',
        content: schema,
        ...(remoteVersion.lastUpdateTime ? { lastUpdateTime: remoteVersion.lastUpdateTime } : {}),
        ...(remoteVersion.remoteUpdatedAt !== undefined
          ? { remoteUpdatedAt: remoteVersion.remoteUpdatedAt }
          : {}),
      };
    }
    if (node.fileType === 'api') {
      const remoteVersion = extractDraftRemoteVersion(
        raw,
        getSharedFileRemoteVersion(node, remote),
      );
      return {
        fileType: 'api',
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
    if (node.fileType === 'flow') {
      const flowJsonDesc = isRecord(raw.flowJsonDesc) ? raw.flowJsonDesc : {};
      const remoteVersion = extractDraftRemoteVersion(
        raw,
        getSharedFileRemoteVersion(node, remote),
      );
      return {
        fileType: 'flow',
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
          throw new Error(`Recycle pagination ended early: ${path} (${rows.length}/${totalRows})`);
        }
        return rows;
      }
      if (pageNo > 1 && addedRows === 0) {
        throw new Error(`Recycle pagination made no progress: ${path} (page ${pageNo})`);
      }
    }
    throw new Error(`Recycle pagination exceeded 1000 pages: ${path}`);
  }

  private async publishPageDraft(pageId: string): Promise<void> {
    await this.client.request(`/page/info/publish/${pageId}`, { method: 'POST' });
  }

  private async publishApiDraft(optApiId: string): Promise<void> {
    await this.client.request(`/dde/info/publish/${optApiId}`, { method: 'POST' });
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
          candidate.type === 'file' && candidate.fileType === REACT_PAGE_MODULE_FILE_TYPE,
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
      if (owner?.type === 'file' && owner.fileType === REACT_PAGE_FILE_TYPE) {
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
            candidate.fileType === REACT_PAGE_FILE_TYPE &&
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
        candidate.fileType === REACT_PAGE_FILE_TYPE &&
        nodeDirectoryPath(candidate.path) === moduleDirectory,
    );
  }

  private async ensureReactPageProjectModules(
    projectId: string,
    pageNode: FSNodeMetadata,
    project: ReactPageProjectFiles,
    localById?: Map<string, FSNodeMetadata> | undefined,
  ): Promise<{ changed: boolean; hydratedFileIds: string[] }> {
    const hydratedFileIds: string[] = [];
    const moduleEntries = Object.entries(project.modules)
      .map(([rawKey, source]) => {
        const key = normalizeReactPageProjectModuleKey(rawKey);
        const segments = key ? reactPageModuleKeyToDisplaySegments(key) : undefined;
        return key && segments ? { key, segments, source } : undefined;
      })
      .filter(
        (entry): entry is { key: string; segments: string[]; source: string } =>
          entry !== undefined,
      );
    if (moduleEntries.length === 0) {
      return { changed: false, hydratedFileIds };
    }

    let changed = false;
    const nodesById =
      localById ?? new Map((await this.baseVfs.listTree(projectId)).map((node) => [node.id, node]));
    const rootId = reactPageModuleRootDirId(pageNode.id);
    let root = nodesById.get(rootId);
    if (!root) {
      root = await this.baseVfs.createDirectory(
        projectId,
        pageNode.parentId,
        reactPageModuleRootDirName(pageNode),
        { id: rootId },
      );
      nodesById.set(root.id, root);
      changed = true;
    }
    if (root.type !== 'directory') {
      return { changed, hydratedFileIds };
    }

    for (const entry of moduleEntries) {
      let parent: FSNodeMetadata | undefined = root;
      const directorySegments = entry.segments.slice(0, -1);
      const fileName = entry.segments[entry.segments.length - 1];
      if (!fileName) {
        continue;
      }
      const accumulated: string[] = [];
      for (const directoryName of directorySegments) {
        accumulated.push(directoryName);
        const dirId = reactPageModuleDirId(pageNode.id, accumulated.join('/'));
        let directory = nodesById.get(dirId);
        if (!directory) {
          directory = await this.baseVfs.createDirectory(projectId, parent.id, directoryName, {
            id: dirId,
          });
          nodesById.set(directory.id, directory);
          changed = true;
        }
        if (directory.type !== 'directory') {
          parent = undefined;
          break;
        }
        parent = directory;
      }
      if (!parent) {
        continue;
      }

      const fileId = reactPageModuleFileId(pageNode.id, entry.key);
      const existing = nodesById.get(fileId);
      if (!existing) {
        const created = await this.baseVfs.createFile(
          projectId,
          parent.id,
          fileName,
          REACT_PAGE_MODULE_FILE_TYPE,
          entry.source,
          { id: fileId },
        );
        nodesById.set(created.id, created);
        hydratedFileIds.push(created.id);
        changed = true;
        continue;
      }
      if (existing.type !== 'file' || existing.fileType !== REACT_PAGE_MODULE_FILE_TYPE) {
        continue;
      }
      const currentContent = await this.baseVfs
        .readFile(projectId, existing.id)
        .catch(() => undefined);
      if (currentContent !== entry.source) {
        await this.baseVfs.writeFile(projectId, existing.id, entry.source);
        hydratedFileIds.push(existing.id);
        changed = true;
      }
    }

    return { changed, hydratedFileIds };
  }

  private hasReactPageProjectModuleNodes(
    localById: Map<string, FSNodeMetadata>,
    pageId: string,
  ): boolean {
    const prefix = `${REACT_PAGE_MODULE_FILE_ID_PREFIX}:${pageId}:`;
    for (const node of localById.values()) {
      if (
        node.type === 'file' &&
        node.fileType === REACT_PAGE_MODULE_FILE_TYPE &&
        node.id.startsWith(prefix)
      ) {
        return true;
      }
    }
    return false;
  }

  private async buildWorkspaceUpsertOperation(
    projectId: string,
    node: FSNodeMetadata,
    content: FileContent,
    existingLink?: LocodeDraftLink,
  ): Promise<WorkspaceSyncOperation> {
    if (node.type !== 'file' || !isSharedFileType(node.fileType)) {
      throw new Error(`工作区同步不支持该文件类型: ${node.path}`);
    }
    const now = new Date().toISOString();
    const remoteId = existingLink?.remoteId ?? node.id;
    const unclassified = node.parentId === UNCLASSIFIED_ROOT_ID;
    if (unclassified) node = { ...node, parentId: null };
    const topUnit = this.options.getTopUnit?.();
    const userCode = this.options.getUserCode?.();
    let draft: Record<string, unknown>;
    const publish = false;
    if (isDocumentFileType(node.fileType)) {
      node = { ...node, docType: node.docType ?? documentTypeForFile(node.fileType) };
      if (!node.docType) throw new Error('普通文档缺少 docType，不能保存');
      draft = {
        docId: remoteId,
        applicationId: this.options.applicationId,
        docType: node.docType,
        docName: node.name,
        docContent: typeof content === 'string' ? content : JSON.stringify(content),
      };
    } else if (node.fileType === REACT_PAGE_FILE_TYPE) {
      const project = await this.collectReactPageProjectFiles(projectId, node, content);
      draft = {
        pageId: remoteId,
        pageName: getNodeName(node, project.source),
        applicationId: this.options.applicationId,
        ...(topUnit ? { topUnit } : {}),
        pageDefinition: buildReactPageDraftPageDefinition(project.source, {
          entry: project.entry,
          modules: project.modules,
        }),
        dataStructure: {},
        ...(userCode ? { lastUpdator: userCode } : {}),
        lastUpdateTime: now,
      } satisfies PageDraftPayload;
    } else if (isPageSchemaFileType(node.fileType)) {
      const pageSchema = normalizePageSchemaForDraft(node.fileType, content);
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
    } else if (node.fileType === 'api') {
      const gatewayDocument = isGatewayDocument(content) ? content : undefined;
      draft = {
        optApiId: remoteId,
        optName: getNodeName(node, content),
        applicationId: this.options.applicationId,
        ...(gatewayDocument?.meta?.moduleId ? { moduleId: gatewayDocument.meta.moduleId } : {}),
        ...(topUnit ? { topUnit } : {}),
        dataOptDescJson: gatewayDocument ? gatewayDocumentToBackendFlow(gatewayDocument) : content,
        ...(gatewayDocument
          ? {
              schemaProps: buildGatewaySchemaProps(gatewayDocument, {}),
              extProps: buildGatewayExtProps(gatewayDocument, {}),
            }
          : {}),
        routeUrl: gatewayDocument ? getGatewayRouteUrl(gatewayDocument) : '/',
        taskType: gatewayDocument?.meta?.taskType ?? 'G',
        ...(gatewayDocument?.meta?.taskCron ? { taskCron: gatewayDocument.meta.taskCron } : {}),
        ...(gatewayDocument?.meta?.requestBodyType
          ? { requestBodyType: gatewayDocument.meta.requestBodyType }
          : {}),
        ...(gatewayDocument?.meta?.optDesc ? { optDesc: gatewayDocument.meta.optDesc } : {}),
        ...(typeof gatewayDocument?.meta?.exitWhenError === 'boolean'
          ? { exitWhenError: gatewayDocument.meta.exitWhenError }
          : {}),
        ...(typeof gatewayDocument?.meta?.logLevel === 'number'
          ? { logLevel: gatewayDocument.meta.logLevel }
          : {}),
        ...(gatewayDocument?.meta?.apiTag ? { apiTag: gatewayDocument.meta.apiTag } : {}),
        ...(gatewayDocument?.meta?.fakeData ? { fakeData: gatewayDocument.meta.fakeData } : {}),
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
      const flowDocument = isFlowDocument(content) ? content : undefined;
      draft = {
        flowCode: remoteId,
        flowName: getNodeName(node, content),
        applicationId: this.options.applicationId,
        moduleId: String(flowDocument?.attrs?.moduleId ?? ''),
        ...(topUnit ? { topUnit } : {}),
        ...(flowDocument ? { flowJsonDesc: flowDocumentToBackendFormat(flowDocument) } : {}),
        ...(flowDocument
          ? stripUndefined(extractFlowAttrs(flowDocument) as Record<string, unknown>)
          : {}),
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
    const state = await this.syncPersistence?.getFileSyncState(projectId, node.id);
    return {
      kind: 'upsert',
      ...(unclassified ? { unclassified: true } : {}),
      nodeId: node.id,
      remoteId,
      fileType: node.fileType,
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

  private async queueWorkspaceOperations(
    projectId: string,
    operations: WorkspaceSyncOperation[],
    localRevisions: Record<string, number>,
  ): Promise<void> {
    if (operations.length === 0) return;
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
      operations,
    };
    const now = this.nextWorkspaceOperationTimestamp();
    await outbox.enqueue({
      id: operationId,
      projectId,
      transactionId,
      aggregateIds,
      state: 'pending',
      payload: command,
      localRevisions,
      attempts: 0,
      nextAttemptAt: now,
      createdAt: now,
      updatedAt: now,
    });
    this.broadcastWorkspaceChange(projectId, 'local');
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
      operations,
    };
    const now = this.nextWorkspaceOperationTimestamp();
    const record: WorkspaceOutboxRecord = {
      id: operationId,
      projectId,
      transactionId,
      aggregateIds: [...new Set(Object.keys(localRevisions))],
      state: 'preparing',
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
    this.broadcastWorkspaceChange(projectId, 'local');
  }

  private async recoverPreparingWorkspaceOperations(
    projectId: string,
    outbox: WorkspaceSyncOutbox,
  ): Promise<void> {
    const records = await readOutboxMetadata(this.syncPersistence!, projectId);
    for (const metadata of records.filter((candidate) => candidate.state === 'preparing')) {
      const record = await readOutboxRecord(this.syncPersistence!, projectId, metadata.id);
      if (!record || record.state !== 'preparing') continue;
      const command = record.payload as WorkspaceSyncCommitCommand;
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
  }

  private async recoverUnqueuedLocalWorkspaceChanges(projectId: string): Promise<void> {
    const [snapshot, states, records, links] = await Promise.all([
      this.getSnapshot(projectId),
      this.syncPersistence!.listFileSyncStates(projectId),
      readOutboxMetadata(this.syncPersistence!, projectId),
      this.listDraftLinks(projectId).catch(() => []),
    ]);
    const queuedIds = new Set(records.flatMap((record) => record.aggregateIds));
    const stateById = new Map(states.map((state) => [state.fileId, state]));
    const linkById = new Map(links.map((link) => [link.fileId, link]));
    const candidates = snapshot.nodes
      .filter((node) => {
        if (queuedIds.has(node.id) || isAgentRuntimeNode(node) || node.id === UNCLASSIFIED_ROOT_ID)
          return false;
        const state = stateById.get(node.id);
        if (node.path.startsWith('/未归类/') && !state) return false;
        if (state?.status === 'recovery' || state?.status === 'conflict') return false;
        if (state && !['local-only', 'pending', 'syncing'].includes(state.status)) return false;
        if (node.type === 'directory') return true;
        return isSharedFileType(node.fileType) && linkById.get(node.id)?.visibility !== 'recovery';
      })
      .sort((left, right) => left.path.split('/').length - right.path.split('/').length);
    if (candidates.length === 0) return;

    const operations: WorkspaceSyncOperation[] = [];
    const localRevisions: Record<string, number> = {};
    for (const node of candidates) {
      const existingState = stateById.get(node.id);
      const localRevision = Math.max(1, existingState?.localRevision ?? 0);
      if (node.type === 'directory') {
        await this.syncPersistence!.putFileSyncState(projectId, {
          ...(existingState ?? {}),
          fileId: node.id,
          status: 'pending',
          localRevision,
          updatedAt: Date.now(),
        });
        operations.push({
          kind: 'metadata',
          nodeId: node.id,
          ...(existingState?.remoteNodeRevision
            ? { expectedNodeRevision: existingState.remoteNodeRevision }
            : {}),
          node: fsNodeToWorkspaceManifestNode(node, {
            ...(existingState?.remoteNodeRevision
              ? { nodeRevision: existingState.remoteNodeRevision }
              : {}),
          }),
        });
        localRevisions[node.id] = localRevision;
        continue;
      }
      if (!isSharedFileType(node.fileType)) continue;
      const content = await this.baseVfs.readFile(projectId, node.id).catch(() => undefined);
      if (content === undefined) continue;
      if (
        node.fileType === 'flow' &&
        getFlowSaveBlockReason(isFlowDocument(content) ? content : undefined)
      ) {
        continue;
      }
      const existingLink = linkById.get(node.id);
      const link: LocodeDraftLink = {
        ...(existingLink ?? {
          projectId,
          fileId: node.id,
          fileType: node.fileType,
          remoteId: existingState?.remoteId ?? node.id,
        }),
        syncStatus: 'pending',
        updatedAt: new Date().toISOString(),
      };
      await Promise.all([
        this.saveDraftLink(link),
        this.syncPersistence!.putFileSyncState(projectId, {
          ...(existingState ?? {}),
          fileId: node.id,
          fileType: node.fileType,
          remoteId: link.remoteId,
          status: 'pending',
          localRevision,
          updatedAt: Date.now(),
        }),
      ]);
      stateById.set(node.id, {
        ...(existingState ?? {}),
        fileId: node.id,
        fileType: node.fileType,
        remoteId: link.remoteId,
        status: 'pending',
        localRevision,
        updatedAt: Date.now(),
      });
      operations.push(await this.buildWorkspaceUpsertOperation(projectId, node, content, link));
      localRevisions[node.id] = localRevision;
    }

    for (let index = 0; index < operations.length; index += 20) {
      const batch = operations.slice(index, index + 20);
      await this.queueWorkspaceOperations(
        projectId,
        batch,
        Object.fromEntries(
          batch.map((operation) => [operation.nodeId, localRevisions[operation.nodeId] ?? 1]),
        ),
      );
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

  private async shouldUseWorkspaceSyncV2(projectId: string): Promise<boolean> {
    if (!this.options.workspaceSyncV2 || !this.syncPersistence) return false;
    const knownMode = this.workspaceSyncModeByProject.get(projectId);
    if (knownMode) return knownMode === 'v2';
    await this.ensureWorkspaceSyncReady(projectId);
    return this.workspaceSyncModeByProject.get(projectId) === 'v2';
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

  private async syncReactPageDraft(
    projectId: string,
    node: FSNodeMetadata,
    content: FileContent,
    existingLink: LocodeDraftLink | undefined,
    projectFiles?: ReactPageProjectFiles | undefined,
  ): Promise<void> {
    const now = new Date().toISOString();
    const remoteId = existingLink?.remoteId ?? node.id;
    const project =
      projectFiles ?? (await this.collectReactPageProjectFiles(projectId, node, content));
    const source = project.source;
    const nextDigest = getDraftDigest(node, project as unknown as FileContent);
    const topUnit = this.options.getTopUnit?.();
    const userCode = this.options.getUserCode?.();
    const body: PageDraftPayload = {
      pageId: remoteId,
      pageName: getNodeName(node, source),
      applicationId: this.options.applicationId,
      ...(topUnit ? { topUnit } : {}),
      pageDefinition: buildReactPageDraftPageDefinition(source, {
        entry: project.entry,
        modules: project.modules,
      }),
      dataStructure: {},
      ...(userCode ? { lastUpdator: userCode } : {}),
      lastUpdateTime: now,
    };
    const response = hasRemoteDraft(existingLink)
      ? await this.client.request<unknown>('/page/info/draft', { method: 'PUT', body })
      : await this.client.request<unknown>('/page/info/draft', { method: 'POST', body });
    const returnedRemoteId = getRemoteId(response, ['pageId']);
    if (returnedRemoteId && returnedRemoteId !== remoteId) {
      throw new Error(`后台返回的代码页面ID与请求不一致: ${remoteId} -> ${returnedRemoteId}`);
    }
    const nextRemoteId = returnedRemoteId ?? remoteId;
    const nextRemoteVersion = extractDraftRemoteVersion(response, { lastUpdateTime: now });
    await this.saveDraftLink({
      projectId,
      fileId: node.id,
      fileType: REACT_PAGE_FILE_TYPE,
      remoteId: nextRemoteId,
      remoteExists: true,
      syncStatus: 'synced',
      lastSyncedDigest: nextDigest,
      lastPublishedDigest: nextDigest,
      ...draftLinkVersionFields(nextRemoteVersion),
      ...(existingLink?.createdAt ? { createdAt: existingLink.createdAt } : {}),
      updatedAt: now,
    });
  }

  private async syncPageDraft(
    projectId: string,
    node: FSNodeMetadata,
    content: FileContent,
    existingLink: LocodeDraftLink | undefined,
  ): Promise<void> {
    const now = new Date().toISOString();
    const remoteId = existingLink?.remoteId ?? node.id;
    const nextDigest = getDraftDigest(node, content);
    const topUnit = this.options.getTopUnit?.();
    const userCode = this.options.getUserCode?.();
    const pageSchema = normalizePageSchemaForDraft(node.fileType, content);
    const { pageDefinition, dataStructure: splitDataStructure } =
      splitPageSchemaForDraft(pageSchema);
    const preservedTests =
      !hasOwnKey(pageSchema as unknown as Record<string, unknown>, 'tests') &&
      hasRemoteDraft(existingLink)
        ? extractPageDraftTests(
            await this.client
              .request<unknown>(`/page/info/draft/${remoteId}`)
              .catch(() => undefined),
          )
        : undefined;
    const dataStructure = applyTestsToPageDataStructure(splitDataStructure, preservedTests);
    const body: PageDraftPayload = {
      pageId: remoteId,
      pageName: getNodeName(node, content),
      applicationId: this.options.applicationId,
      ...(topUnit ? { topUnit } : {}),
      pageDefinition,
      dataStructure,
      ...(userCode ? { lastUpdator: userCode } : {}),
      lastUpdateTime: now,
    };
    const response = hasRemoteDraft(existingLink)
      ? await this.client.request<unknown>('/page/info/draft', { method: 'PUT', body })
      : await this.client.request<unknown>('/page/info/draft', { method: 'POST', body });
    const returnedRemoteId = getRemoteId(response, ['pageId']);
    if (returnedRemoteId && returnedRemoteId !== remoteId) {
      throw new Error(`后台返回的页面ID与请求不一致: ${remoteId} -> ${returnedRemoteId}`);
    }
    const nextRemoteId = returnedRemoteId ?? remoteId;
    const nextRemoteVersion = extractDraftRemoteVersion(response, { lastUpdateTime: now });
    const nextLink: LocodeDraftLink = {
      projectId,
      fileId: node.id,
      fileType: isPageSchemaFileType(node.fileType)
        ? (node.fileType as PageSchemaFileType)
        : 'page',
      remoteId: nextRemoteId,
      remoteExists: true,
      syncStatus: 'synced',
      lastSyncedDigest: nextDigest,
      ...(existingLink?.lastPublishedDigest
        ? { lastPublishedDigest: existingLink.lastPublishedDigest }
        : {}),
      ...draftLinkVersionFields(nextRemoteVersion),
      ...(existingLink?.createdAt ? { createdAt: existingLink.createdAt } : {}),
      updatedAt: now,
    };
    await this.saveDraftLink(nextLink);
    await this.publishPageDraft(nextRemoteId);
    await this.saveDraftLink({
      ...nextLink,
      lastPublishedDigest: nextDigest,
    });
  }

  private async syncApiDraft(
    projectId: string,
    node: FSNodeMetadata,
    content: FileContent,
    existingLink: LocodeDraftLink | undefined,
  ): Promise<void> {
    const now = new Date().toISOString();
    const gatewayDocument = isGatewayDocument(content) ? content : undefined;
    const remoteId = existingLink?.remoteId ?? node.id;
    const nextDigest = getDraftDigest(node, content);
    const topUnit = this.options.getTopUnit?.();
    const userCode = this.options.getUserCode?.();
    const currentRemoteDraft = hasRemoteDraft(existingLink)
      ? await this.client.request<unknown>(`/dde/info/draft/${remoteId}`).catch(() => undefined)
      : undefined;
    const existingSchemaProps = parseOptionalJsonRecord(
      isRecord(currentRemoteDraft) ? currentRemoteDraft.schemaProps : undefined,
    );
    const schemaProps = gatewayDocument
      ? applyTestsToGatewaySchemaProps(
          buildGatewaySchemaProps(gatewayDocument, existingSchemaProps),
          !hasOwnKey(gatewayDocument as unknown as Record<string, unknown>, 'tests') &&
            hasRemoteDraft(existingLink)
            ? extractApiDraftTests(currentRemoteDraft)
            : undefined,
        )
      : undefined;
    const existingExtProps = parseOptionalJsonRecord(
      isRecord(currentRemoteDraft) ? currentRemoteDraft.extProps : undefined,
    );
    const body: OptApiDraftPayload = {
      optApiId: remoteId,
      optName: getNodeName(node, content),
      applicationId: this.options.applicationId,
      ...(gatewayDocument?.meta?.moduleId ? { moduleId: gatewayDocument.meta.moduleId } : {}),
      ...(topUnit ? { topUnit } : {}),
      dataOptDescJson: gatewayDocument ? gatewayDocumentToBackendFlow(gatewayDocument) : content,
      ...(schemaProps ? { schemaProps } : {}),
      ...(gatewayDocument
        ? { extProps: buildGatewayExtProps(gatewayDocument, existingExtProps) }
        : {}),
      routeUrl: gatewayDocument ? getGatewayRouteUrl(gatewayDocument) : '/',
      taskType: gatewayDocument?.meta?.taskType ?? 'G',
      ...(gatewayDocument?.meta?.taskCron ? { taskCron: gatewayDocument.meta.taskCron } : {}),
      ...(gatewayDocument?.meta?.requestBodyType
        ? { requestBodyType: gatewayDocument.meta.requestBodyType }
        : {}),
      ...(gatewayDocument?.meta?.optDesc ? { optDesc: gatewayDocument.meta.optDesc } : {}),
      ...(typeof gatewayDocument?.meta?.exitWhenError === 'boolean'
        ? { exitWhenError: gatewayDocument.meta.exitWhenError }
        : {}),
      ...(typeof gatewayDocument?.meta?.logLevel === 'number'
        ? { logLevel: gatewayDocument.meta.logLevel }
        : {}),
      ...(gatewayDocument?.meta?.apiTag ? { apiTag: gatewayDocument.meta.apiTag } : {}),
      ...(gatewayDocument?.meta?.fakeData ? { fakeData: gatewayDocument.meta.fakeData } : {}),
      ...(hasRemoteDraft(existingLink)
        ? {}
        : {
            ...(userCode ? { creator: userCode } : {}),
            createTime: existingLink?.createdAt ?? now,
          }),
      ...(userCode ? { lastUpdator: userCode } : {}),
      lastUpdateTime: now,
    };
    const response = hasRemoteDraft(existingLink)
      ? await this.client.request<unknown>('/dde/info/draft', { method: 'PUT', body })
      : await this.client.request<unknown>('/dde/info/draft', { method: 'POST', body });
    const returnedRemoteId = getRemoteId(response, ['optApiId']);
    if (returnedRemoteId && returnedRemoteId !== remoteId) {
      throw new Error(`后台返回的接口ID与请求不一致: ${remoteId} -> ${returnedRemoteId}`);
    }
    const nextRemoteId = returnedRemoteId ?? remoteId;
    const nextRemoteVersion = extractDraftRemoteVersion(response, { lastUpdateTime: now });
    const nextLink: LocodeDraftLink = {
      projectId,
      fileId: node.id,
      fileType: 'api',
      remoteId: nextRemoteId,
      remoteExists: true,
      syncStatus: 'synced',
      lastSyncedDigest: nextDigest,
      ...(existingLink?.lastPublishedDigest
        ? { lastPublishedDigest: existingLink.lastPublishedDigest }
        : {}),
      ...draftLinkVersionFields(nextRemoteVersion),
      createdAt: existingLink?.createdAt ?? now,
      updatedAt: now,
    };
    await this.saveDraftLink(nextLink);
    await this.publishApiDraft(nextRemoteId);
    await this.saveDraftLink({
      ...nextLink,
      lastPublishedDigest: nextDigest,
    });
  }

  private async publishFlowDraft(flowCode: string): Promise<void> {
    await this.client.request(`/flow/define/publish/${flowCode}`, { method: 'POST' });
  }

  private async syncFlowDraft(
    projectId: string,
    node: FSNodeMetadata,
    content: FileContent,
    existingLink: LocodeDraftLink | undefined,
  ): Promise<void> {
    const now = new Date().toISOString();
    const flowDocument = isFlowDocument(content) ? content : undefined;
    const remoteId = existingLink?.remoteId ?? node.id;
    const nextDigest = getDraftDigest(node, content);
    const topUnit = this.options.getTopUnit?.();
    const userCode = this.options.getUserCode?.();
    const hasRemoteFlowDraft = hasRemoteDraft(existingLink);
    const buildBody = (useRemoteFlowDraft: boolean): FlowDraftPayload => ({
      flowCode: remoteId,
      flowName: getNodeName(node, content),
      applicationId: this.options.applicationId,
      moduleId: String(flowDocument?.attrs?.moduleId ?? ''),
      ...(topUnit ? { topUnit } : {}),
      ...(flowDocument ? { flowJsonDesc: flowDocumentToBackendFormat(flowDocument) } : {}),
      ...(flowDocument
        ? stripUndefined(extractFlowAttrs(flowDocument) as Record<string, unknown>)
        : {}),
      ...(useRemoteFlowDraft
        ? {}
        : {
            ...(userCode ? { creator: userCode } : {}),
            createTime: existingLink?.createdAt ?? now,
          }),
      ...(userCode ? { lastUpdator: userCode } : {}),
      lastUpdateTime: now,
    });
    let response: unknown;
    try {
      const body = buildBody(hasRemoteFlowDraft);
      response = hasRemoteFlowDraft
        ? await this.client.request<unknown>(`/flow/define/draft`, { method: 'PUT', body })
        : await this.client.request<unknown>('/flow/define/draft', { method: 'POST', body });
    } catch (error) {
      if (!hasRemoteFlowDraft || remoteId !== node.id || !isFlowNotFoundError(error)) {
        throw error;
      }
      await this.removeDraftLink(projectId, node.id);
      response = await this.client.request<unknown>('/flow/define/draft', {
        method: 'POST',
        body: buildBody(false),
      });
    }
    const returnedRemoteId = getRemoteId(response, ['flowCode']);
    if (returnedRemoteId && returnedRemoteId !== remoteId) {
      throw new Error(`后台返回的流程代码与请求不一致: ${remoteId} -> ${returnedRemoteId}`);
    }
    const nextRemoteId = returnedRemoteId ?? remoteId;
    const nextRemoteVersion = extractDraftRemoteVersion(response, { lastUpdateTime: now });
    const nextLink: LocodeDraftLink = {
      projectId,
      fileId: node.id,
      fileType: 'flow',
      remoteId: nextRemoteId,
      remoteExists: true,
      syncStatus: 'synced',
      lastSyncedDigest: nextDigest,
      ...(existingLink?.lastPublishedDigest
        ? { lastPublishedDigest: existingLink.lastPublishedDigest }
        : {}),
      ...draftLinkVersionFields(nextRemoteVersion),
      createdAt: existingLink?.createdAt ?? now,
      updatedAt: now,
    };
    await this.saveDraftLink(nextLink);
    await this.publishFlowDraft(nextRemoteId);
    await this.saveDraftLink({
      ...nextLink,
      lastPublishedDigest: nextDigest,
    });
  }

  private async readGatewayDocument(
    projectId: string,
    fileId: string,
  ): Promise<GatewayDocumentSchema> {
    const content = await this.baseVfs.readFile(projectId, fileId);
    if (isGatewayDocument(content)) {
      return content;
    }
    throw new Error(`File ${fileId} is not a gateway document`);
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
