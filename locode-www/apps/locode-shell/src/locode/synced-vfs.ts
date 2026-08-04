import {
  IndexedDBFileSystemAdapter,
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
  type SharedFileTreeDiffItem,
  type SharedFileTreeInspectionResult,
  type SharedFileTreeSyncMode,
  type SharedFileTreeSyncResult,
  type VirtualFileSystemAdapter,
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
import {
  ensureLocodeInternalModules,
  getLocodeFileModuleId,
  getLocodeFlowModuleId,
} from './application';
import { LocodeApiClient } from './client';
import { splitPageSchemaForDraft } from './page-draft-payload';
import {
  loadLocodeDraftLink,
  removeLocodeDraftLink,
  saveLocodeDraftLink,
  type LocodeDraftLink,
} from './draft-link-store';
import { isLocodeDatabaseSnapshotFileName } from './database-draft-bindings';
import { mergeLocodePageDraftToSchema } from './runtime-api';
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

type SharedFileTreeFileType = Extract<FileType, 'page' | 'mobile' | 'api' | 'flow' | 'react-page'>;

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
  name: string;
  parentId: string | null;
  sortOrder?: number | undefined;
  remoteId: string;
  remoteModuleId: string;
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
  createdAt?: number | undefined;
  lastUpdateTime?: string | undefined;
  updatedAt?: number | undefined;
  raw: Record<string, unknown>;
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
}

interface LoadedSharedFileContent {
  fileType: SharedFileTreeFileType;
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
  source: 'tableDesign' | 'legacyModuleConfig' | 'empty';
  moduleInfo?: Record<string, unknown> | undefined;
  tableDesign: Record<string, unknown>;
}

interface LocalSharedFileTreeInspectionNodes {
  nodes: SharedFileTreeDiffItem[];
  skippedLocal: SharedFileTreeDiffItem[];
}

interface RemoteDraftVersion {
  lastUpdateTime?: string | undefined;
  remoteUpdatedAt?: number | undefined;
}

const RECYCLE_PAGE_SIZE = 500;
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

interface SharedFileModuleInfoCacheEntry {
  value?: Record<string, unknown> | undefined;
  fetchedAt?: number | undefined;
  promise?: Promise<Record<string, unknown>> | undefined;
}

interface SharedFileTreeTableDesignCacheEntry {
  value?: Record<string, unknown> | undefined;
  fetchedAt?: number | undefined;
  promise?: Promise<Record<string, unknown>> | undefined;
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

const sharedFileModuleInfoCacheByModuleId = new Map<string, SharedFileModuleInfoCacheEntry>();
const sharedFileTreeTableDesignCacheByModuleId = new Map<
  string,
  SharedFileTreeTableDesignCacheEntry
>();
const sharedRecycleRemoteIdsCacheByApplicationId = new Map<
  string,
  SharedRecycleRemoteIdsCacheEntry
>();
const sharedRecycleRowsCacheByApplicationIdAndPath = new Map<string, SharedRecycleRowsCacheEntry>();
const sharedFileTreeMutationQueueByApplicationId = new Map<string, Promise<void>>();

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
  sharedFileModuleInfoCacheByModuleId.clear();
  sharedFileTreeTableDesignCacheByModuleId.clear();
  sharedRecycleRemoteIdsCacheByApplicationId.clear();
  sharedRecycleRowsCacheByApplicationIdAndPath.clear();
  sharedFileTreeMutationQueueByApplicationId.clear();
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
  return JSON.stringify({
    fileType: node.fileType,
    name: getNodeName(node, content),
    content,
  });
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

function isSharedFileType(
  fileType: FileType | string | undefined,
): fileType is SharedFileTreeFileType {
  return (
    fileType === 'page' ||
    fileType === 'mobile' ||
    fileType === 'api' ||
    fileType === 'flow' ||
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

function getSharedRemoteModuleId(applicationId: string, fileType: SharedFileTreeFileType): string {
  return fileType === 'flow'
    ? getLocodeFlowModuleId(applicationId)
    : getLocodeFileModuleId(applicationId);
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

function getRemoteDraftRefVersion(remote: RemoteDraftRef): RemoteDraftVersion {
  return {
    ...(remote.lastUpdateTime ? { lastUpdateTime: remote.lastUpdateTime } : {}),
    ...(remote.updatedAt !== undefined ? { remoteUpdatedAt: remote.updatedAt } : {}),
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

function sharedFileVersionFields(version: RemoteDraftVersion): Partial<SharedFileTreeFileNode> {
  return {
    ...(version.lastUpdateTime ? { lastUpdateTime: version.lastUpdateTime } : {}),
    ...(version.remoteUpdatedAt !== undefined ? { remoteUpdatedAt: version.remoteUpdatedAt } : {}),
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

function normalizeSharedFileTreeManifest(
  value: unknown,
  applicationId: string,
  updatedBy?: string,
): SharedFileTreeManifest {
  const raw = parseOptionalJsonRecord(value);
  if (!raw) {
    return createEmptySharedFileTreeManifest(applicationId, updatedBy);
  }

  const nodes = Array.isArray(raw.nodes)
    ? raw.nodes.flatMap((item): SharedFileTreeNode[] => {
        if (!isRecord(item)) {
          return [];
        }
        const id = firstString(item, ['id']);
        const name = firstString(item, ['name']);
        if (!id || !name) {
          return [];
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
          return [];
        }
        const remoteId = firstString(item, ['remoteId']) ?? id;
        const remoteModuleId =
          firstString(item, ['remoteModuleId']) ??
          (fileType === 'flow'
            ? getLocodeFlowModuleId(applicationId)
            : getLocodeFileModuleId(applicationId));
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
            name,
            parentId,
            ...(sortOrder !== undefined ? { sortOrder } : {}),
            remoteId,
            remoteModuleId,
            createdAt,
            updatedAt,
            ...(lastUpdateTime ? { lastUpdateTime } : {}),
            ...(remoteUpdatedAt !== undefined ? { remoteUpdatedAt } : {}),
          },
        ];
      })
    : [];

  const tombstones = Array.isArray(raw.tombstones)
    ? raw.tombstones.flatMap((item): SharedFileTreeTombstone[] => {
        if (!isRecord(item)) {
          return [];
        }
        const id = firstString(item, ['id']);
        const deletedAt = firstString(item, ['deletedAt']);
        if (!id || !deletedAt) {
          return [];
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
  return {
    version: 1,
    applicationId: firstString(raw, ['applicationId']) ?? applicationId,
    updatedAt: firstString(raw, ['updatedAt']) ?? new Date().toISOString(),
    ...(resolvedUpdatedBy ? { updatedBy: resolvedUpdatedBy } : {}),
    nodes: excludeAgentRuntimeManifestNodes(nodes),
    tombstones,
  };
}

function extractModuleConfig(moduleInfo: unknown): Record<string, unknown> {
  if (!isRecord(moduleInfo)) {
    return {};
  }
  return parseOptionalJsonRecord(moduleInfo.moduleConfig) ?? {};
}

function extractLegacySharedFileTreeModuleState(
  moduleInfo: unknown,
  applicationId: string,
  updatedBy?: string,
): SharedFileTreeModuleState {
  const moduleConfig = extractModuleConfig(moduleInfo);
  const locodeIde = parseOptionalJsonRecord(moduleConfig.locodeIde) ?? {};
  const rawFileTree = locodeIde.fileTree;
  const exists = parseOptionalJsonRecord(rawFileTree) !== undefined;
  return {
    manifest: normalizeSharedFileTreeManifest(rawFileTree, applicationId, updatedBy),
    exists,
    source: exists ? 'legacyModuleConfig' : 'empty',
    ...(isRecord(moduleInfo) ? { moduleInfo } : {}),
    tableDesign: {},
  };
}

function createSharedFileTreeTableDesignContent(
  manifest: SharedFileTreeManifest,
  tableDesign?: unknown,
): Record<string, unknown> {
  const tableDesignPayload = parseOptionalJsonRecord(tableDesign) ?? {};
  const locodeIde = parseOptionalJsonRecord(tableDesignPayload.locodeIde) ?? {};
  return {
    ...tableDesignPayload,
    locodeIde: {
      ...locodeIde,
      fileTree: manifest,
    },
  };
}

function extractSharedFileTreeManifestFromTableDesign(
  tableDesign: unknown,
  applicationId: string,
  updatedBy?: string,
): SharedFileTreeModuleState {
  const tableDesignPayload = parseOptionalJsonRecord(tableDesign) ?? {};
  const locodeIde = parseOptionalJsonRecord(tableDesignPayload.locodeIde) ?? {};
  const rawFileTree = locodeIde.fileTree;
  const exists = parseOptionalJsonRecord(rawFileTree) !== undefined;
  return {
    manifest: normalizeSharedFileTreeManifest(rawFileTree, applicationId, updatedBy),
    exists,
    source: exists ? 'tableDesign' : 'empty',
    tableDesign: tableDesignPayload,
  };
}

function removeSharedFileTreeFromModuleConfig(moduleInfo: unknown): Record<string, unknown> {
  const moduleConfig = extractModuleConfig(moduleInfo);
  const locodeIde = parseOptionalJsonRecord(moduleConfig.locodeIde) ?? {};
  const nextLocodeIde = { ...locodeIde };
  delete nextLocodeIde.fileTree;
  return {
    ...moduleConfig,
    locodeIde: nextLocodeIde,
  };
}

function hasSharedTombstone(
  manifest: SharedFileTreeManifest,
  input: { id?: string | undefined; remoteId?: string | undefined },
): boolean {
  return manifest.tombstones.some(
    (item) =>
      Boolean(input.id && item.id === input.id) ||
      Boolean(input.remoteId && item.remoteId === input.remoteId),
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
    ...(node.type === 'file' ? { fileType: node.fileType } : {}),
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
    name: node.name,
    parentId: node.parentId,
    sortOrder: node.sortOrder,
    remoteId: node.remoteId,
    remoteModuleId: node.remoteModuleId,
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
  projectId: string,
  baseVfs: VirtualFileSystemAdapter,
  node: FSNodeMetadata,
): Promise<FSNodeMetadata> {
  if (node.type !== 'file' || node.fileType !== 'db') {
    return node;
  }

  const content = await baseVfs.readFile(projectId, node.id).catch(() => undefined);
  if (!content) {
    return node;
  }

  const displayName = getNodeName(node, content);
  if (displayName === node.name) {
    return node;
  }

  return {
    ...node,
    name: displayName,
  };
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

export class LocodeSyncedVfsAdapter implements VirtualFileSystemAdapter {
  private readonly debugId = ++syncedVfsAdapterDebugSeq;

  private readonly baseVfs: VirtualFileSystemAdapter;

  private readonly client: LocodeApiClient;

  private ensureFileModulePromise: Promise<void> | null = null;

  private readonly hydratePromisesByProject = new Map<string, Promise<HydrateResult | undefined>>();

  private readonly initializePromisesByProject = new Map<string, Promise<void>>();

  private readonly initializedProjectIds = new Set<string>();

  private readonly hydratedManifestUpdatedAtByProject = new Map<string, string>();

  private readonly hydratedAtByProject = new Map<string, number>();

  private readonly orphanRepairDoneProjectIds = new Set<string>();

  private readonly apiSwaggerDocCache = new Map<
    string,
    { lastUpdateTime?: string | undefined; hasSwaggerDoc: boolean }
  >();

  constructor(private readonly options: LocodeSyncedVfsOptions) {
    this.baseVfs = options.baseVfs ?? new IndexedDBFileSystemAdapter();
    this.client = options.client ?? new LocodeApiClient();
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

  async initialize(projectId: string): Promise<void> {
    if (this.initializedProjectIds.has(projectId)) {
      return;
    }
    const inflight = this.initializePromisesByProject.get(projectId);
    if (inflight) {
      return await inflight;
    }
    const initialization = (async () => {
      this.debug('initialize:start', { projectId }, { stack: true });
      await this.baseVfs.initialize(projectId);
      await this.hydrateSharedFileTree(projectId, { force: true });
      this.initializedProjectIds.add(projectId);
      this.debug('initialize:done', { projectId });
    })().finally(() => {
      if (this.initializePromisesByProject.get(projectId) === initialization) {
        this.initializePromisesByProject.delete(projectId);
      }
    });
    this.initializePromisesByProject.set(projectId, initialization);
    return await initialization;
  }

  async listTree(projectId: string): Promise<FSNodeMetadata[]> {
    this.debug('listTree:start', { projectId }, { stack: true });
    await this.hydrateSharedFileTree(projectId);
    const nodes = await this.baseVfs.listTree(projectId);
    const visibleNodes = nodes.filter(
      (node) =>
        node.type !== 'file' ||
        node.fileType !== 'db' ||
        !isLocodeDatabaseSnapshotFileName(node.name),
    );
    const dbDecoratedNodes = await Promise.all(
      visibleNodes.map((node) => decorateDbNodeDisplayName(projectId, this.baseVfs, node)),
    );
    const decoratedNodes = await this.decorateApiSwaggerNodes(projectId, dbDecoratedNodes);
    this.debug('listTree:done', {
      projectId,
      totalNodes: nodes.length,
      visibleNodes: decoratedNodes.length,
    });
    return decoratedNodes;
  }

  private async decorateApiSwaggerNodes(
    projectId: string,
    nodes: FSNodeMetadata[],
  ): Promise<FSNodeMetadata[]> {
    const apiNodes = nodes.filter((node) => node.type === 'file' && node.fileType === 'api');
    if (apiNodes.length === 0) {
      return nodes;
    }
    const remoteRefs = await this.fetchSharedRemoteDraftRefs().catch(() => undefined);
    if (!remoteRefs) {
      return nodes;
    }
    const decorated = await Promise.all(
      nodes.map(async (node): Promise<FSNodeMetadata> => {
        if (node.type !== 'file' || node.fileType !== 'api') {
          return node;
        }
        const link = await loadLocodeDraftLink(projectId, node.id).catch(() => undefined);
        const remoteId = link?.remoteId ?? node.id;
        const remote = remoteRefs.get(remoteId);
        const hasSwaggerDoc = await this.resolveApiNodeHasSwaggerDocument(remoteId, remote);
        return hasSwaggerDoc ? { ...node, hasSwaggerDoc: true } : node;
      }),
    );
    return decorated;
  }

  private async resolveApiNodeHasSwaggerDocument(
    remoteId: string,
    remote?: RemoteDraftRef | undefined,
  ): Promise<boolean> {
    if (remote?.raw && hasOwnKey(remote.raw, 'extProps')) {
      return hasSwaggerDocument(remote.raw.extProps);
    }
    const lastUpdateTime = remote?.lastUpdateTime;
    const cached = this.apiSwaggerDocCache.get(remoteId);
    if (cached && cached.lastUpdateTime === lastUpdateTime) {
      return cached.hasSwaggerDoc;
    }
    const draft = await this.client
      .request<Record<string, unknown>>(`/dde/info/draft/${remoteId}`)
      .catch(() => undefined);
    const hasSwaggerDoc = hasSwaggerDocument(draft?.extProps);
    this.apiSwaggerDocCache.set(remoteId, { lastUpdateTime, hasSwaggerDoc });
    return hasSwaggerDoc;
  }

  async refreshRemoteFileTree(projectId: string): Promise<LocodeRemoteFileTreeRefreshResult> {
    const inflightHydrate = this.hydratePromisesByProject.get(projectId);
    if (inflightHydrate) {
      await inflightHydrate.catch(() => undefined);
    }
    this.clearSharedFileTreeCaches(projectId);
    const result = await this.hydrateSharedFileTree(projectId, { force: true });
    const changedFileIds = result?.hydratedFileIds ?? [];
    const changed = Boolean(result?.changed || changedFileIds.length > 0);
    this.debug('refresh-remote-file-tree:done', {
      projectId,
      changed,
      changedFileIds,
      skippedFileIds: result?.skippedFileIds ?? [],
    });
    return { changed, changedFileIds };
  }

  async syncSharedFileTree(
    projectId: string,
    mode: SharedFileTreeSyncMode,
  ): Promise<SharedFileTreeSyncResult> {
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
    await this.ensureFileModule();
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

  async createFile(
    projectId: string,
    parentId: string | null,
    name: string,
    fileType: FileType,
    content: FileContent,
    options?: CreateFileOptions,
  ): Promise<FSNodeMetadata> {
    const node = await this.baseVfs.createFile(
      projectId,
      parentId,
      name,
      fileType,
      content,
      options,
    );
    if (isAgentRuntimeNode(node)) {
      return node;
    }
    if (
      isPageSchemaFileType(fileType) ||
      fileType === 'api' ||
      fileType === 'flow' ||
      fileType === REACT_PAGE_FILE_TYPE
    ) {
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
      await saveLocodeDraftLink(pendingLink);
      await this.ensureFileModule();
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

  async readFile(projectId: string, fileId: string): Promise<FileContent> {
    return await this.baseVfs.readFile(projectId, fileId);
  }

  async writeFile(projectId: string, fileId: string, content: FileContent): Promise<void> {
    const node = await this.baseVfs.getNode(projectId, fileId);
    if (node?.type === 'file' && node.fileType === 'flow') {
      const blockReason = getFlowSaveBlockReason(isFlowDocument(content) ? content : undefined);
      if (blockReason) {
        throw new Error(blockReason);
      }
    }
    await this.baseVfs.writeFile(projectId, fileId, content);
    if (isAgentRuntimeNode(node)) {
      return;
    }
    if (node?.type === 'file' && node.fileType === REACT_PAGE_MODULE_FILE_TYPE) {
      const owner = await this.findReactPageOwnerForModule(projectId, node);
      if (!owner) {
        return;
      }
      const ownerContent = await this.baseVfs.readFile(projectId, owner.id);
      const ownerLink = await loadLocodeDraftLink(projectId, owner.id);
      const projectFiles = await this.collectReactPageProjectFiles(projectId, owner, ownerContent);
      const nextDigest = getDraftDigest(owner, projectFiles as unknown as FileContent);
      if (
        ownerLink?.syncStatus === 'synced' &&
        ownerLink.lastSyncedDigest === nextDigest &&
        ownerLink.lastPublishedDigest === nextDigest
      ) {
        return;
      }
      await this.ensureFileModule();
      await this.syncReactPageDraft(projectId, owner, ownerContent, ownerLink, projectFiles);
      return;
    }
    if (
      !node ||
      node.type !== 'file' ||
      (!isPageSchemaFileType(node.fileType) &&
        node.fileType !== 'api' &&
        node.fileType !== 'flow' &&
        node.fileType !== REACT_PAGE_FILE_TYPE)
    ) {
      return;
    }
    const existingLink = await loadLocodeDraftLink(projectId, fileId);
    const reactPageProject =
      node.fileType === REACT_PAGE_FILE_TYPE
        ? await this.collectReactPageProjectFiles(projectId, node, content)
        : undefined;
    const nextDigest =
      reactPageProject !== undefined
        ? getDraftDigest(node, reactPageProject as unknown as FileContent)
        : getDraftDigest(node, content);
    if (
      existingLink?.syncStatus === 'synced' &&
      existingLink.lastSyncedDigest === nextDigest &&
      existingLink.lastPublishedDigest === nextDigest
    ) {
      return;
    }
    await this.ensureFileModule();
    if (node.fileType === REACT_PAGE_FILE_TYPE) {
      await this.syncReactPageDraft(projectId, node, content, existingLink, reactPageProject);
      await this.syncSharedFileTreeFromLocal(
        projectId,
        [],
        `writeFile:${node.fileType}:${node.name}`,
      );
      return;
    }
    if (isPageSchemaFileType(node.fileType)) {
      await this.syncPageDraft(projectId, node, content, existingLink);
      await this.syncSharedFileTreeFromLocal(
        projectId,
        [],
        `writeFile:${node.fileType}:${node.name}`,
      );
      return;
    }
    if (node.fileType === 'api') {
      await this.syncApiDraft(projectId, node, content, existingLink);
      await this.syncSharedFileTreeFromLocal(
        projectId,
        [],
        `writeFile:${node.fileType}:${node.name}`,
      );
      return;
    }
    await this.syncFlowDraft(projectId, node, content, existingLink);
    await this.syncSharedFileTreeFromLocal(
      projectId,
      [],
      `writeFile:${node.fileType}:${node.name}`,
    );
  }

  async deleteNodes(projectId: string, nodeIds: string[]): Promise<DeleteNodesResult> {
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
    await Promise.all(
      affectedNodes.map(async (node) => {
        if (node.type !== 'file') {
          return;
        }
        const link = await loadLocodeDraftLink(projectId, node.id).catch(() => undefined);
        if (link) {
          linkByFileId.set(node.id, link);
        }
      }),
    );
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

    return await runSharedFileTreeExclusive(this.options.applicationId, async () => {
      await this.ensureFileModule();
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
        await this.writeSharedFileTreeManifest(manifest, storageState);
        confirmedState = await this.verifySharedFileTreeTombstones(
          projectId,
          tombstones,
          `deleteNodes:${batchId}`,
        );
      } else if (storageState.source === 'legacyModuleConfig') {
        await this.writeSharedFileTreeManifest(manifest, storageState);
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
    const node = await this.baseVfs.createDirectory(projectId, parentId, name, options);
    if (isAgentRuntimeNode(node)) {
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
    const renamedNode = await this.baseVfs.rename(projectId, nodeId, newName);
    if (isAgentRuntimeNode(renamedNode)) {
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
    const existingLink = await loadLocodeDraftLink(projectId, nodeId);
    await this.ensureFileModule();
    if (renamedNode.fileType === REACT_PAGE_FILE_TYPE) {
      await this.syncReactPageDraft(projectId, renamedNode, content, existingLink);
    } else if (isPageSchemaFileType(renamedNode.fileType)) {
      await this.syncPageDraft(projectId, renamedNode, content, existingLink);
    } else if (renamedNode.fileType === 'api') {
      await this.syncApiDraft(projectId, renamedNode, content, existingLink);
    } else {
      if (getFlowSaveBlockReason(isFlowDocument(content) ? content : undefined)) {
        await this.syncSharedFileTreeFromLocal(projectId, [], `rename:${nodeId}->${newName}`);
        return renamedNode;
      }
      await this.syncFlowDraft(projectId, renamedNode, content, existingLink);
    }
    await this.syncSharedFileTreeFromLocal(projectId, [], `rename:${nodeId}->${newName}`);
    return renamedNode;
  }

  async move(
    projectId: string,
    nodeId: string,
    newParentId: string | null,
    afterNodeId?: string | null,
  ): Promise<FSNodeMetadata> {
    const node = await this.baseVfs.move(projectId, nodeId, newParentId, afterNodeId);
    if (isAgentRuntimeNode(node)) {
      return node;
    }
    await this.syncSharedFileTreeFromLocal(
      projectId,
      [],
      `move:${nodeId}->${newParentId ?? 'root'}`,
    );
    return node;
  }

  async copy(
    projectId: string,
    nodeId: string,
    targetParentId: string | null,
    options?: CopyNodeOptions,
  ): Promise<CopyNodeResult> {
    if (!this.baseVfs.copy) {
      throw new Error('VFS copy is not supported');
    }
    const result = await this.baseVfs.copy(projectId, nodeId, targetParentId, options);
    if (areOnlyAgentRuntimeNodes(result.nodes)) {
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
      await this.ensureFileModule();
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
      await saveLocodeDraftLink(pendingLink);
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
      return node;
    }
    return await decorateDbNodeDisplayName(projectId, this.baseVfs, node);
  }

  async getNodeByPath(projectId: string, path: string): Promise<FSNodeMetadata | undefined> {
    const node = await this.baseVfs.getNodeByPath(projectId, path);
    if (!node) {
      return node;
    }
    return await decorateDbNodeDisplayName(projectId, this.baseVfs, node);
  }

  async listRecycleFiles(projectId: string): Promise<RecycleFileMetadata[]> {
    void projectId;
    const [pageRows, apiRows, flowRows] = await Promise.all([
      this.fetchRecycleRows('/page/info/recycle'),
      this.fetchRecycleRows('/dde/info/recycle'),
      this.fetchRecycleRows('/flow/define/recycle'),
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
    ].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0) || a.name.localeCompare(b.name));
  }

  async restoreRecycleFiles(projectId: string, targets: RecycleFileTarget[]): Promise<void> {
    await Promise.all(
      targets.map((target) => {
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
        await this.ensureFileModule();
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
      await this.hydrateSharedFileTree(projectId, { force: true });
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
    const link = await loadLocodeDraftLink(projectId, fileId);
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
    const link = await loadLocodeDraftLink(projectId, fileId);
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
    const fileModuleId = getLocodeFileModuleId(this.options.applicationId);
    sharedFileModuleInfoCacheByModuleId.delete(fileModuleId);
    sharedFileTreeTableDesignCacheByModuleId.delete(fileModuleId);
    this.hydratedManifestUpdatedAtByProject.delete(projectId);
  }

  private async pullSharedFileTreeFromManifest(
    projectId: string,
  ): Promise<SharedFileTreeSyncResult> {
    const inflightHydrate = this.hydratePromisesByProject.get(projectId);
    if (inflightHydrate) {
      await inflightHydrate.catch(() => undefined);
    }
    this.clearSharedFileTreeCaches(projectId);
    const result = await this.hydrateSharedFileTree(projectId, { force: true });
    return {
      localChanged: result?.localChanged ?? false,
      manifestChanged: result?.manifestChanged ?? false,
      changedFileIds: result?.hydratedFileIds ?? [],
      skippedFileIds: result?.skippedFileIds ?? [],
    };
  }

  private async hydrateSharedFileTree(
    projectId: string,
    options: { force?: boolean } = {},
  ): Promise<HydrateResult | undefined> {
    if (!options.force && this.isSharedFileTreeHydrateFresh(projectId)) {
      this.debug('hydrate:skip-fresh', { projectId });
      return undefined;
    }
    let hydratePromise = this.hydratePromisesByProject.get(projectId);
    if (!hydratePromise) {
      this.debug('hydrate:start', { projectId, force: options.force === true }, { stack: true });
      hydratePromise = runSharedFileTreeExclusive(this.options.applicationId, () =>
        this.hydrateSharedFileTreeOnce(projectId),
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
          return undefined;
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

  private async hydrateSharedFileTreeOnce(projectId: string): Promise<HydrateResult | undefined> {
    await this.ensureFileModule();
    const storageState = await this.readSharedFileTreeManifestStorage(
      projectId,
      'hydrateSharedFileTreeOnce',
      { force: true },
    );
    const { manifest, exists } = storageState;
    if (!exists) {
      if (this.orphanRepairDoneProjectIds.has(projectId)) {
        return undefined;
      }
      const result = await this.bootstrapInitialSharedFileTree(projectId, manifest);
      await this.writeSharedFileTreeManifest(result.manifest, storageState);
      if (result.skippedFileIds.length === 0) {
        this.hydratedManifestUpdatedAtByProject.set(projectId, result.manifest.updatedAt);
      }
      this.orphanRepairDoneProjectIds.add(projectId);
      return {
        ...result,
        changed: true,
        manifestChanged: true,
      };
    }
    if (this.hydratedManifestUpdatedAtByProject.get(projectId) === manifest.updatedAt) {
      return undefined;
    }
    const remoteDrafts = await this.fetchSharedRemoteDraftRefs();
    const result = await this.reconcileSharedFileTree(projectId, manifest, {
      remoteDrafts,
      includeOrphans: true,
    });
    if (result.manifestChanged) {
      await this.writeSharedFileTreeManifest(result.manifest, storageState);
      if (result.skippedFileIds.length === 0) {
        this.hydratedManifestUpdatedAtByProject.set(projectId, result.manifest.updatedAt);
      }
      return result;
    }
    if (result.skippedFileIds.length === 0) {
      this.hydratedManifestUpdatedAtByProject.set(projectId, manifest.updatedAt);
    }
    return result;
  }

  private async bootstrapInitialSharedFileTree(
    projectId: string,
    manifest: SharedFileTreeManifest,
  ): Promise<HydrateResult> {
    const remoteDrafts = await this.fetchSharedRemoteDraftRefs();
    const initialManifest = await this.buildInitialSharedFileTreeManifestFromLocal(
      projectId,
      manifest,
      remoteDrafts,
    );
    return await this.reconcileSharedFileTree(projectId, initialManifest, {
      remoteDrafts,
      includeOrphans: true,
      validateRemotePresence: true,
    });
  }

  private async fetchFileModuleInfo(
    reason = 'unknown',
    projectId?: string,
  ): Promise<Record<string, unknown>> {
    const moduleId = getLocodeFileModuleId(this.options.applicationId);
    const now = Date.now();
    const cached = sharedFileModuleInfoCacheByModuleId.get(moduleId);
    if (
      cached?.value &&
      cached.fetchedAt !== undefined &&
      now - cached.fetchedAt < SHARED_FILE_TREE_HYDRATE_TTL_MS
    ) {
      this.debug('file-module:get:cache-hit', {
        reason,
        ...(projectId ? { projectId } : {}),
        moduleId,
      });
      return cached.value;
    }
    if (cached?.promise) {
      this.debug('file-module:get:join-inflight', {
        reason,
        ...(projectId ? { projectId } : {}),
        moduleId,
      });
      return await cached.promise;
    }

    const requestId = ++syncedVfsFileModuleReadSeq;
    this.debug(
      'file-module:get:start',
      {
        requestId,
        reason,
        ...(projectId ? { projectId } : {}),
        moduleId,
      },
      { stack: true },
    );
    const requestPromise = this.client
      .request<unknown>(`/app/module/${moduleId}`)
      .then((moduleInfo) => {
        const normalizedModuleInfo = isRecord(moduleInfo) ? moduleInfo : {};
        if (sharedFileModuleInfoCacheByModuleId.get(moduleId)?.promise === requestPromise) {
          sharedFileModuleInfoCacheByModuleId.set(moduleId, {
            value: normalizedModuleInfo,
            fetchedAt: Date.now(),
          });
        }
        this.debug('file-module:get:done', {
          requestId,
          reason,
          ...(projectId ? { projectId } : {}),
          moduleId: isRecord(moduleInfo) ? moduleInfo.moduleId : undefined,
          hasFileTree:
            isRecord(moduleInfo) &&
            isRecord(parseOptionalJsonRecord(moduleInfo.moduleConfig)?.locodeIde) &&
            parseOptionalJsonRecord(parseOptionalJsonRecord(moduleInfo.moduleConfig)?.locodeIde)
              ?.fileTree !== undefined,
        });
        return normalizedModuleInfo;
      })
      .catch((error) => {
        const cachedAfterFailure = sharedFileModuleInfoCacheByModuleId.get(moduleId);
        if (cachedAfterFailure?.promise === requestPromise) {
          sharedFileModuleInfoCacheByModuleId.delete(moduleId);
        }
        throw error;
      })
      .finally(() => {
        const latestCached = sharedFileModuleInfoCacheByModuleId.get(moduleId);
        if (latestCached?.promise === requestPromise) {
          sharedFileModuleInfoCacheByModuleId.set(moduleId, {
            ...latestCached,
            promise: undefined,
          });
        }
      });
    sharedFileModuleInfoCacheByModuleId.set(moduleId, {
      ...(cached?.value ? { value: cached.value, fetchedAt: cached.fetchedAt } : {}),
      promise: requestPromise,
    });
    return await requestPromise;
  }

  private async fetchSharedFileTreeTableDesign(
    reason = 'unknown',
    projectId?: string,
    options: { force?: boolean } = {},
  ): Promise<Record<string, unknown>> {
    const moduleId = getLocodeFileModuleId(this.options.applicationId);
    const now = Date.now();
    const cached = sharedFileTreeTableDesignCacheByModuleId.get(moduleId);
    if (
      !options.force &&
      cached?.value &&
      cached.fetchedAt !== undefined &&
      now - cached.fetchedAt < SHARED_FILE_TREE_HYDRATE_TTL_MS
    ) {
      this.debug('file-tree-table-design:get:cache-hit', {
        reason,
        ...(projectId ? { projectId } : {}),
        moduleId,
      });
      return cached.value;
    }
    if (!options.force && cached?.promise) {
      this.debug('file-tree-table-design:get:join-inflight', {
        reason,
        ...(projectId ? { projectId } : {}),
        moduleId,
      });
      return await cached.promise;
    }

    const requestId = ++syncedVfsFileModuleReadSeq;
    this.debug(
      'file-tree-table-design:get:start',
      {
        requestId,
        reason,
        ...(projectId ? { projectId } : {}),
        moduleId,
      },
      { stack: true },
    );
    const requestPromise = this.client
      .request<unknown>(`/app/module/tableDesign/${moduleId}`)
      .then((tableDesign) => {
        const normalizedTableDesign = isRecord(tableDesign) ? tableDesign : {};
        if (sharedFileTreeTableDesignCacheByModuleId.get(moduleId)?.promise === requestPromise) {
          sharedFileTreeTableDesignCacheByModuleId.set(moduleId, {
            value: normalizedTableDesign,
            fetchedAt: Date.now(),
          });
        }
        const state = extractSharedFileTreeManifestFromTableDesign(
          normalizedTableDesign,
          this.options.applicationId,
          this.options.getUserCode?.(),
        );
        this.debug('file-tree-table-design:get:done', {
          requestId,
          reason,
          ...(projectId ? { projectId } : {}),
          moduleId,
          hasFileTree: state.exists,
        });
        return normalizedTableDesign;
      })
      .catch((error) => {
        const cachedAfterFailure = sharedFileTreeTableDesignCacheByModuleId.get(moduleId);
        if (cachedAfterFailure?.promise === requestPromise) {
          sharedFileTreeTableDesignCacheByModuleId.delete(moduleId);
        }
        throw error;
      })
      .finally(() => {
        const latestCached = sharedFileTreeTableDesignCacheByModuleId.get(moduleId);
        if (latestCached?.promise === requestPromise) {
          sharedFileTreeTableDesignCacheByModuleId.set(moduleId, {
            ...latestCached,
            promise: undefined,
          });
        }
      });
    sharedFileTreeTableDesignCacheByModuleId.set(moduleId, {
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
    const tableDesign = await this.fetchSharedFileTreeTableDesign(reason, projectId, options);
    const tableDesignState = extractSharedFileTreeManifestFromTableDesign(
      tableDesign,
      this.options.applicationId,
      this.options.getUserCode?.(),
    );
    if (tableDesignState.exists) {
      return tableDesignState;
    }

    const moduleInfo = await this.fetchFileModuleInfo(`${reason}:legacyModuleConfig`, projectId);
    return {
      ...extractLegacySharedFileTreeModuleState(
        moduleInfo,
        this.options.applicationId,
        this.options.getUserCode?.(),
      ),
      tableDesign,
    };
  }

  private async cleanupLegacySharedFileTreeManifest(
    fileModuleId: string,
    moduleInfo: Record<string, unknown>,
  ): Promise<void> {
    const moduleConfig = extractModuleConfig(moduleInfo);
    const locodeIde = parseOptionalJsonRecord(moduleConfig.locodeIde) ?? {};
    if (parseOptionalJsonRecord(locodeIde.fileTree) === undefined) {
      return;
    }
    const body: Record<string, unknown> = {
      ...moduleInfo,
      moduleId: fileModuleId,
      applicationId: firstString(moduleInfo, ['applicationId']) ?? this.options.applicationId,
      preModuleId: moduleInfo.preModuleId ?? '',
      moduleName: firstString(moduleInfo, ['moduleName']) ?? '内部文件模块（勿删）',
      moduleType: firstString(moduleInfo, ['moduleType']) ?? 'C',
      isInToolbar: firstString(moduleInfo, ['isInToolbar']) ?? 'F',
      moduleConfig: removeSharedFileTreeFromModuleConfig(moduleInfo),
    };
    this.debug(
      'file-module:cleanup-legacy-file-tree:start',
      { moduleId: fileModuleId },
      { stack: true },
    );
    await this.client.request('/app/module', {
      method: 'PUT',
      body,
    });
    sharedFileModuleInfoCacheByModuleId.set(fileModuleId, {
      value: body,
      fetchedAt: Date.now(),
    });
    this.debug('file-module:cleanup-legacy-file-tree:done', { moduleId: fileModuleId });
  }

  private async writeSharedFileTreeManifest(
    manifest: SharedFileTreeManifest,
    previousState?: SharedFileTreeModuleState,
  ): Promise<void> {
    const fileModuleId = getLocodeFileModuleId(this.options.applicationId);
    const existingTableDesign =
      previousState?.tableDesign ??
      (await this.fetchSharedFileTreeTableDesign('writeSharedFileTreeManifest', undefined, {
        force: true,
      }));
    const body = createSharedFileTreeTableDesignContent(manifest, existingTableDesign);
    const requestId = ++syncedVfsFileModuleWriteSeq;
    this.debug(
      'file-tree-table-design:put:start',
      {
        requestId,
        moduleId: fileModuleId,
        previousSource: previousState?.source,
        nodes: manifest.nodes.length,
        tombstones: manifest.tombstones.length,
        manifestUpdatedAt: manifest.updatedAt,
      },
      { stack: true },
    );
    await this.client.request(`/app/module/tableDesign/${fileModuleId}`, {
      method: 'PUT',
      body,
    });
    sharedFileTreeTableDesignCacheByModuleId.set(fileModuleId, {
      value: body,
      fetchedAt: Date.now(),
    });
    if (previousState?.source === 'legacyModuleConfig' && previousState.moduleInfo) {
      await this.cleanupLegacySharedFileTreeManifest(fileModuleId, previousState.moduleInfo);
    }
    this.debug('file-tree-table-design:put:done', {
      requestId,
      moduleId: fileModuleId,
      nodes: manifest.nodes.length,
      tombstones: manifest.tombstones.length,
    });
  }

  private async syncSharedFileTreeFromLocal(
    projectId: string,
    tombstones: SharedFileTreeTombstone[] = [],
    reason = 'unknown',
  ): Promise<SharedFileTreeSyncResult> {
    return await runSharedFileTreeExclusive(this.options.applicationId, () =>
      this.syncSharedFileTreeFromLocalUnlocked(projectId, tombstones, reason),
    );
  }

  private async syncSharedFileTreeFromLocalUnlocked(
    projectId: string,
    tombstones: SharedFileTreeTombstone[] = [],
    reason = 'unknown',
  ): Promise<SharedFileTreeSyncResult> {
    this.debug(
      'shared-tree:sync-from-local:start',
      { projectId, reason, tombstones: tombstones.length },
      { stack: true },
    );
    await this.ensureFileModule();
    const storageState = await this.readSharedFileTreeManifestStorage(
      projectId,
      `syncSharedFileTreeFromLocal:${reason}`,
      { force: true },
    );
    const existingManifest = storageState.manifest;
    const { manifest, skippedFileIds } = await this.buildSharedFileTreeManifestFromLocal(
      projectId,
      existingManifest,
      tombstones,
    );
    if (isSameSharedFileTreeManifestContent(existingManifest, manifest)) {
      if (storageState.source === 'legacyModuleConfig') {
        await this.writeSharedFileTreeManifest(existingManifest, storageState);
      }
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
      return {
        localChanged: false,
        manifestChanged: storageState.source === 'legacyModuleConfig',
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
    await this.writeSharedFileTreeManifest(manifest, storageState);
    this.hydratedManifestUpdatedAtByProject.set(projectId, manifest.updatedAt);
    this.markSharedFileTreeHydrated(projectId);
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

  private async buildInitialSharedFileTreeManifestFromLocal(
    projectId: string,
    existingManifest: SharedFileTreeManifest,
    remoteDrafts: Map<string, RemoteDraftRef>,
  ): Promise<SharedFileTreeManifest> {
    const nodes = await this.baseVfs.listTree(projectId);
    const manifestNodes: SharedFileTreeNode[] = [];

    for (const node of nodes) {
      if (isAgentRuntimeNode(node)) {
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

      const link = await loadLocodeDraftLink(projectId, node.id);
      if (link?.syncStatus === 'synced') {
        const remote = remoteDrafts.get(link.remoteId);
        if (!remote) {
          continue;
        }
        const remoteVersion = getRemoteDraftRefVersion(remote);
        if (
          hasRemoteVersion(remoteVersion) &&
          shouldBackfillRemoteVersion(
            link.lastRemoteUpdateTime,
            link.lastRemoteUpdatedAt,
            remoteVersion,
          )
        ) {
          await saveLocodeDraftLink({
            ...link,
            fileType: node.fileType,
            ...draftLinkVersionFields(remoteVersion),
            updatedAt: new Date(node.updatedAt).toISOString(),
          });
        }
        manifestNodes.push({
          id: node.id,
          type: 'file',
          fileType: node.fileType,
          name: node.name,
          parentId: node.parentId,
          ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
          remoteId: link.remoteId,
          remoteModuleId: getSharedRemoteModuleId(this.options.applicationId, node.fileType),
          createdAt: node.createdAt,
          updatedAt: node.updatedAt,
          ...sharedFileVersionFields(remoteVersion),
        });
        continue;
      }

      if (link) {
        continue;
      }
      const remote = remoteDrafts.get(node.id);
      if (!remote) {
        continue;
      }
      const remoteVersion = getRemoteDraftRefVersion(remote);
      const bootstrapNode: SharedFileTreeFileNode = {
        id: node.id,
        type: 'file',
        fileType: node.fileType,
        name: node.name,
        parentId: node.parentId,
        ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
        remoteId: remote.id,
        remoteModuleId: getSharedRemoteModuleId(this.options.applicationId, node.fileType),
        createdAt: node.createdAt,
        updatedAt: node.updatedAt,
        ...sharedFileVersionFields(remoteVersion),
      };
      const loaded = await this.loadSharedFileContent(bootstrapNode, remote).catch(() => undefined);
      if (!loaded) {
        continue;
      }
      await this.baseVfs.writeFile(projectId, node.id, loaded.content);
      const loadedRemoteVersion = getLoadedRemoteVersion(loaded, remoteVersion);
      const syncedNode: FSNodeMetadata = {
        ...node,
        fileType: loaded.fileType,
      };
      const digest = getDraftDigest(syncedNode, loaded.content);
      await saveLocodeDraftLink({
        projectId,
        fileId: node.id,
        fileType: loaded.fileType,
        remoteId: remote.id,
        syncStatus: 'synced',
        lastSyncedDigest: digest,
        lastPublishedDigest: digest,
        ...draftLinkVersionFields(loadedRemoteVersion),
        createdAt: new Date(node.createdAt).toISOString(),
        updatedAt: new Date(node.updatedAt).toISOString(),
      });
      manifestNodes.push({
        ...bootstrapNode,
        fileType: loaded.fileType,
        remoteModuleId: getSharedRemoteModuleId(this.options.applicationId, loaded.fileType),
        ...sharedFileVersionFields(loadedRemoteVersion),
      });
    }

    const updatedBy = this.options.getUserCode?.();
    return {
      version: 1,
      applicationId: this.options.applicationId,
      updatedAt: new Date().toISOString(),
      ...(updatedBy ? { updatedBy } : {}),
      nodes: excludeAgentRuntimeManifestNodes(manifestNodes).filter(
        (node) =>
          !hasSharedTombstone(existingManifest, {
            id: node.id,
            remoteId: node.type === 'file' ? node.remoteId : undefined,
          }),
      ),
      tombstones: existingManifest.tombstones,
    };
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
      const link = await loadLocodeDraftLink(projectId, node.id);
      if (link?.syncStatus === 'synced') {
        sharedNodes.push(localSharedNodeToDiffItem(node, 'localOnly'));
        continue;
      }
      skippedLocal.push(
        localSharedNodeToDiffItem(
          node,
          'skippedLocal',
          link ? `草稿状态: ${link.syncStatus}` : '缺少远端草稿映射',
        ),
      );
    }

    return { nodes: sharedNodes, skippedLocal };
  }

  private async buildSharedFileTreeManifestFromLocal(
    projectId: string,
    existingManifest: SharedFileTreeManifest,
    tombstones: SharedFileTreeTombstone[],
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
      const link = await loadLocodeDraftLink(projectId, node.id);
      if (link?.syncStatus !== 'synced') {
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
        remoteModuleId: getSharedRemoteModuleId(this.options.applicationId, node.fileType),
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
    for (const node of nodes) {
      if (isAgentRuntimeNode(node)) {
        continue;
      }
      if (node.type === 'file' && !isSharedFileType(node.fileType)) {
        continue;
      }
      const link =
        node.type === 'file'
          ? (linkByFileId?.get(node.id) ?? (await loadLocodeDraftLink(projectId, node.id)))
          : undefined;
      tombstones.push({
        id: node.id,
        ...(link?.remoteId ? { remoteId: link.remoteId } : {}),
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
    const deletedNodeIds = new Set<string>();
    const files = nodes.filter((node) => node.type === 'file');
    for (const file of files) {
      try {
        await this.baseVfs.deleteFile(projectId, file.id);
        deletedNodeIds.add(file.id);
        await removeLocodeDraftLink(projectId, file.id).catch((error) => {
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
      await this.writeSharedFileTreeManifest(repairedManifest, latestState);
    }
    throw new Error(
      `Shared file tree tombstone verification failed (${expectedTombstones.length} expected)`,
    );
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

  private async fetchSharedRemoteDraftRefs(): Promise<Map<string, RemoteDraftRef>> {
    const fileModuleId = getLocodeFileModuleId(this.options.applicationId);
    const flowModuleId = getLocodeFlowModuleId(this.options.applicationId);
    const [pageRows, apiRows, flowRows, recycledRemoteIds] = await Promise.all([
      this.fetchAllRows(`/page/info/draft/module/${fileModuleId}`),
      this.fetchAllRows(`/dde/info/draft/module/${fileModuleId}`),
      this.fetchAllRows(`/flow/define/module/${flowModuleId}/map`),
      this.fetchSharedRecycleRemoteIds(),
    ]);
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
        return new Set<string>();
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
    const results = await Promise.allSettled(
      recycleRequests.map((request) => this.fetchRecycleRows(request.path)),
    );
    const remoteIds = new Set<string>();
    results.forEach((result, index) => {
      const request = recycleRequests[index];
      if (!request) {
        return;
      }
      if (result.status === 'fulfilled') {
        addRecycleRemoteIds(remoteIds, result.value, request.idKey);
        return;
      }
      this.debug('remote-recycle:get:error', {
        applicationId: this.options.applicationId,
        path: request.path,
        message: result.reason instanceof Error ? result.reason.message : String(result.reason),
      });
    });
    return remoteIds;
  }

  private async fetchAllRows(path: string): Promise<Record<string, unknown>[]> {
    const response = await this.client.request<unknown>(path, {
      query: {
        pageNo: 1,
        pageSize: -1,
      },
    });
    return extractRows(response).filter(isRecord);
  }

  private async isLocalSharedFileDirty(
    projectId: string,
    node: FSNodeMetadata,
    link: LocodeDraftLink | undefined,
  ): Promise<boolean> {
    if (!link?.lastSyncedDigest && !link?.lastPublishedDigest) {
      return true;
    }
    try {
      const content = await this.baseVfs.readFile(projectId, node.id);
      const digest = getDraftDigest(node, content);
      return digest !== link.lastSyncedDigest && digest !== link.lastPublishedDigest;
    } catch {
      return true;
    }
  }

  private async repairOrphanDrafts(
    projectId: string,
    manifest: SharedFileTreeManifest,
  ): Promise<HydrateResult> {
    const remoteDrafts = await this.fetchSharedRemoteDraftRefs();
    return await this.reconcileSharedFileTree(projectId, manifest, {
      remoteDrafts,
      includeOrphans: true,
      validateRemotePresence: true,
    });
  }

  private async reconcileSharedFileTree(
    projectId: string,
    manifest: SharedFileTreeManifest,
    options: {
      remoteDrafts?: Map<string, RemoteDraftRef> | undefined;
      includeOrphans?: boolean | undefined;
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
    const localNodes = await this.baseVfs.listTree(projectId);
    const localById = new Map(localNodes.map((node) => [node.id, node]));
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
        const loaded = await this.loadSharedFileContent(fileNode, remote).catch((error) => {
          this.debug('shared-tree:file-load:error', {
            projectId,
            fileId: fileNode.id,
            remoteId: fileNode.remoteId,
            fileType: fileNode.fileType,
            message: error instanceof Error ? error.message : String(error),
          });
          return undefined;
        });
        if (!loaded) {
          skippedFileIds.add(fileNode.id);
          this.debug('shared-tree:file-create:skip-no-content', {
            projectId,
            fileId: fileNode.id,
            remoteId: fileNode.remoteId,
            fileType: fileNode.fileType,
            name: fileNode.name,
          });
          continue;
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
        await saveLocodeDraftLink({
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
      const existingLink = await loadLocodeDraftLink(projectId, fileNode.id);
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
      const shouldHydrateContent = !contentHydrationAlreadyCurrent && !remoteMissingFromList;
      const isDirty = shouldHydrateContent
        ? await this.isLocalSharedFileDirty(projectId, existing, existingLink)
        : false;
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
        const loaded = await this.loadSharedFileContent(fileNode, remote).catch((error) => {
          this.debug('shared-tree:file-load:error', {
            projectId,
            fileId: fileNode.id,
            remoteId: fileNode.remoteId,
            fileType: fileNode.fileType,
            message: error instanceof Error ? error.message : String(error),
          });
          return undefined;
        });
        if (loaded) {
          await this.baseVfs.writeFile(projectId, current.id, loaded.content);
          hydratedFileIds.add(current.id);
          const digest = getDraftDigest(current, loaded.content);
          const loadedRemoteVersion = getLoadedRemoteVersion(loaded, remoteVersion);
          await saveLocodeDraftLink({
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
        skippedFileIds.add(fileNode.id);
        this.debug('shared-tree:file-hydrate:skip-no-content', {
          projectId,
          fileId: fileNode.id,
          remoteId: fileNode.remoteId,
          fileType: fileNode.fileType,
          name: fileNode.name,
        });
      }
      if (
        !shouldHydrateContent &&
        current.fileType === REACT_PAGE_FILE_TYPE &&
        !this.hasReactPageProjectModuleNodes(localById, current.id)
      ) {
        const loaded = await this.loadSharedFileContent(fileNode, remote).catch((error) => {
          this.debug('shared-tree:react-page-modules-load:error', {
            projectId,
            fileId: fileNode.id,
            remoteId: fileNode.remoteId,
            fileType: fileNode.fileType,
            message: error instanceof Error ? error.message : String(error),
          });
          return undefined;
        });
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
        existingLink?.remoteId !== fileNode.remoteId ||
        existingLink?.syncStatus !== 'synced' ||
        (!isDirty &&
          !remoteMissingFromList &&
          hasRemoteVersion(remoteVersion) &&
          shouldBackfillRemoteVersion(
            existingLink?.lastRemoteUpdateTime,
            existingLink?.lastRemoteUpdatedAt,
            remoteVersion,
          ))
      ) {
        await saveLocodeDraftLink({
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

    if (!options.includeOrphans || !remoteDrafts) {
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

    const manifestRemoteIds = new Set(
      nextManifest.nodes
        .filter((node): node is SharedFileTreeFileNode => node.type === 'file')
        .map((node) => node.remoteId),
    );
    for (const remote of remoteDrafts.values()) {
      if (
        manifestRemoteIds.has(remote.id) ||
        hasSharedTombstone(nextManifest, { id: remote.id, remoteId: remote.id })
      ) {
        continue;
      }
      const createdAt = remote.createdAt ?? Date.now();
      const updatedAt = remote.updatedAt ?? createdAt;
      const remoteVersion: RemoteDraftVersion = {
        ...(remote.lastUpdateTime ? { lastUpdateTime: remote.lastUpdateTime } : {}),
        ...(remote.updatedAt !== undefined ? { remoteUpdatedAt: remote.updatedAt } : {}),
      };
      const orphanNode: SharedFileTreeFileNode = {
        id: remote.id,
        type: 'file',
        fileType: remote.fileType,
        name: remote.name,
        parentId: null,
        remoteId: remote.id,
        remoteModuleId: getSharedRemoteModuleId(this.options.applicationId, remote.fileType),
        createdAt,
        updatedAt,
        ...sharedFileVersionFields(remoteVersion),
      };
      const loaded = await this.loadSharedFileContent(orphanNode, remote);
      if (!loaded) {
        continue;
      }
      const loadedRemoteVersion = getLoadedRemoteVersion(loaded, remoteVersion);
      if (!localById.has(remote.id)) {
        const created = await this.baseVfs.createFile(
          projectId,
          null,
          remote.name,
          loaded.fileType,
          loaded.content,
          { id: remote.id },
        );
        const digest = getDraftDigest(created, loaded.content);
        await saveLocodeDraftLink({
          projectId,
          fileId: created.id,
          fileType: loaded.fileType,
          remoteId: remote.id,
          syncStatus: 'synced',
          lastSyncedDigest: digest,
          lastPublishedDigest: digest,
          ...draftLinkVersionFields(loadedRemoteVersion),
          createdAt: new Date(createdAt).toISOString(),
          updatedAt: new Date(updatedAt).toISOString(),
        });
        localById.set(created.id, created);
        hydratedFileIds.add(created.id);
        localChanged = true;
      }
      nextManifest = {
        ...nextManifest,
        nodes: [
          ...nextManifest.nodes,
          {
            ...orphanNode,
            fileType: loaded.fileType,
            remoteModuleId: getSharedRemoteModuleId(this.options.applicationId, loaded.fileType),
            ...sharedFileVersionFields(loadedRemoteVersion),
          },
        ],
      };
      manifestRemoteIds.add(remote.id);
      manifestChanged = true;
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

  private async applySharedTombstones(
    projectId: string,
    manifest: SharedFileTreeManifest,
    localById: Map<string, FSNodeMetadata>,
  ): Promise<boolean> {
    let changed = false;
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
      for (const node of Array.from(localById.values())) {
        if (node.type !== 'file' || !isSharedFileType(node.fileType)) {
          continue;
        }
        const link = await loadLocodeDraftLink(projectId, node.id);
        if (link?.remoteId !== tombstone.remoteId) {
          continue;
        }
        await this.deleteLocalNodeForSharedTombstone(projectId, node, localById);
        changed = true;
        break;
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
          await removeLocodeDraftLink(projectId, deletedNode.id);
        }
      }
      return;
    }
    await this.baseVfs.deleteFile(projectId, node.id);
    await removeLocodeDraftLink(projectId, node.id);
    localById.delete(node.id);
  }

  private async loadSharedFileContent(
    node: SharedFileTreeFileNode,
    remote?: RemoteDraftRef,
  ): Promise<LoadedSharedFileContent | undefined> {
    if (node.fileType === REACT_PAGE_FILE_TYPE) {
      const draft = await this.client.request<unknown>(`/page/info/draft/${node.remoteId}`);
      const raw = isRecord(draft) ? draft : (remote?.raw ?? {});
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
      const draft = await this.client.request<unknown>(`/page/info/draft/${node.remoteId}`);
      const raw = isRecord(draft) ? draft : (remote?.raw ?? {});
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
      const draft = await this.client.request<unknown>(`/dde/info/draft/${node.remoteId}`);
      const raw = isRecord(draft) ? draft : (remote?.raw ?? {});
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
      const draft = await this.client.request<unknown>(`/flow/define/draft/${node.remoteId}`);
      const raw = isRecord(draft) ? draft : (remote?.raw ?? {});
      const flowJsonDesc = isRecord(raw.flowJsonDesc) ? raw.flowJsonDesc : {};
      const remoteVersion = extractDraftRemoteVersion(
        raw,
        getSharedFileRemoteVersion(node, remote),
      );
      return {
        fileType: 'flow',
        content: backendFormatToFlowDocument(
          flowJsonDesc,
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
    for (let pageNo = 1; ; pageNo += 1) {
      const response = await this.client.request<unknown>(path, {
        method: 'GET',
        query: {
          applicationId: this.options.applicationId,
          pageNo,
          pageSize: RECYCLE_PAGE_SIZE,
        },
      });
      const pageRows = extractRows(response).filter(isRecord);
      rows.push(...pageRows);
      const totalRows = extractTotalRows(response);
      if (
        (totalRows !== undefined && rows.length >= totalRows) ||
        (totalRows === undefined && pageRows.length < RECYCLE_PAGE_SIZE)
      ) {
        break;
      }
    }
    return rows;
  }

  private async ensureFileModule(): Promise<void> {
    if (!this.ensureFileModulePromise) {
      this.ensureFileModulePromise = (async () => {
        await ensureLocodeInternalModules(this.client, {
          applicationId: this.options.applicationId,
          ...(this.options.getTopUnit?.() ? { topUnit: this.options.getTopUnit?.() } : {}),
          ...(this.options.getUserCode?.() ? { creator: this.options.getUserCode?.() } : {}),
          createTime: new Date().toISOString(),
        });
      })().then(() => undefined);
    }
    await this.ensureFileModulePromise;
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
      moduleId: getLocodeFileModuleId(this.options.applicationId),
      ...(topUnit ? { topUnit } : {}),
      pageDefinition: buildReactPageDraftPageDefinition(source, {
        entry: project.entry,
        modules: project.modules,
      }),
      dataStructure: {},
      ...(userCode ? { lastUpdator: userCode } : {}),
      lastUpdateTime: now,
    };
    const response =
      existingLink?.syncStatus === 'synced'
        ? await this.client.request<unknown>('/page/info/draft', { method: 'PUT', body })
        : await this.client.request<unknown>('/page/info/draft', { method: 'POST', body });
    const returnedRemoteId = getRemoteId(response, ['pageId']);
    if (returnedRemoteId && returnedRemoteId !== remoteId) {
      throw new Error(`后台返回的代码页面ID与请求不一致: ${remoteId} -> ${returnedRemoteId}`);
    }
    const nextRemoteId = returnedRemoteId ?? remoteId;
    const nextRemoteVersion = extractDraftRemoteVersion(response, { lastUpdateTime: now });
    await saveLocodeDraftLink({
      projectId,
      fileId: node.id,
      fileType: REACT_PAGE_FILE_TYPE,
      remoteId: nextRemoteId,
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
      existingLink?.syncStatus === 'synced'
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
      moduleId: getLocodeFileModuleId(this.options.applicationId),
      ...(topUnit ? { topUnit } : {}),
      pageDefinition,
      dataStructure,
      ...(userCode ? { lastUpdator: userCode } : {}),
      lastUpdateTime: now,
    };
    const response =
      existingLink?.syncStatus === 'synced'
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
      syncStatus: 'synced',
      lastSyncedDigest: nextDigest,
      ...(existingLink?.lastPublishedDigest
        ? { lastPublishedDigest: existingLink.lastPublishedDigest }
        : {}),
      ...draftLinkVersionFields(nextRemoteVersion),
      ...(existingLink?.createdAt ? { createdAt: existingLink.createdAt } : {}),
      updatedAt: now,
    };
    await saveLocodeDraftLink(nextLink);
    await this.publishPageDraft(nextRemoteId);
    await saveLocodeDraftLink({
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
    const currentRemoteDraft =
      existingLink?.syncStatus === 'synced'
        ? await this.client.request<unknown>(`/dde/info/draft/${remoteId}`).catch(() => undefined)
        : undefined;
    const existingSchemaProps = parseOptionalJsonRecord(
      isRecord(currentRemoteDraft) ? currentRemoteDraft.schemaProps : undefined,
    );
    const schemaProps = gatewayDocument
      ? applyTestsToGatewaySchemaProps(
          buildGatewaySchemaProps(gatewayDocument, existingSchemaProps),
          !hasOwnKey(gatewayDocument as unknown as Record<string, unknown>, 'tests') &&
            existingLink?.syncStatus === 'synced'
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
      moduleId: getLocodeFileModuleId(this.options.applicationId),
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
      ...(existingLink?.syncStatus === 'synced'
        ? {}
        : {
            ...(userCode ? { creator: userCode } : {}),
            createTime: existingLink?.createdAt ?? now,
          }),
      ...(userCode ? { lastUpdator: userCode } : {}),
      lastUpdateTime: now,
    };
    const response =
      existingLink?.syncStatus === 'synced'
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
      syncStatus: 'synced',
      lastSyncedDigest: nextDigest,
      ...(existingLink?.lastPublishedDigest
        ? { lastPublishedDigest: existingLink.lastPublishedDigest }
        : {}),
      ...draftLinkVersionFields(nextRemoteVersion),
      createdAt: existingLink?.createdAt ?? now,
      updatedAt: now,
    };
    await saveLocodeDraftLink(nextLink);
    await this.publishApiDraft(nextRemoteId);
    await saveLocodeDraftLink({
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
    const hasRemoteFlowDraft = existingLink?.syncStatus === 'synced';
    const buildBody = (useRemoteFlowDraft: boolean): FlowDraftPayload => ({
      flowCode: remoteId,
      flowName: getNodeName(node, content),
      applicationId: this.options.applicationId,
      moduleId: getLocodeFlowModuleId(this.options.applicationId),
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
      await removeLocodeDraftLink(projectId, node.id);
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
      syncStatus: 'synced',
      lastSyncedDigest: nextDigest,
      ...(existingLink?.lastPublishedDigest
        ? { lastPublishedDigest: existingLink.lastPublishedDigest }
        : {}),
      ...draftLinkVersionFields(nextRemoteVersion),
      createdAt: existingLink?.createdAt ?? now,
      updatedAt: now,
    };
    await saveLocodeDraftLink(nextLink);
    await this.publishFlowDraft(nextRemoteId);
    await saveLocodeDraftLink({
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
