import {
  IndexedDBFileSystemAdapter,
  isPageSchemaFileType,
  type CreateFileOptions,
  type FileContent,
  type FileType,
  type PageSchemaFileType,
  type FSNodeMetadata,
  type RecycleFileMetadata,
  type RecycleFileTarget,
  type VirtualFileSystemAdapter,
} from '@shenbi/editor-core';
import {
  buildGatewayExtProps,
  buildGatewaySchemaProps,
  gatewayDocumentToBackendFlow,
  getGatewayDebugHttpMethod,
  getGatewayRouteUrl,
  type GatewayDocumentSchema,
} from '@shenbi/editor-plugin-gateway';
import {
  extractFlowAttrs,
  flowDocumentToBackendFormat,
  getFlowSaveBlockReason,
  type FlowDocumentSchema,
} from '@shenbi/editor-plugin-workflow';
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

const RECYCLE_PAGE_SIZE = 500;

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
  private readonly baseVfs: VirtualFileSystemAdapter;

  private readonly client: LocodeApiClient;

  private ensureFileModulePromise: Promise<void> | null = null;

  constructor(private readonly options: LocodeSyncedVfsOptions) {
    this.baseVfs = options.baseVfs ?? new IndexedDBFileSystemAdapter();
    this.client = options.client ?? new LocodeApiClient();
  }

  async initialize(projectId: string): Promise<void> {
    await this.baseVfs.initialize(projectId);
  }

  async listTree(projectId: string): Promise<FSNodeMetadata[]> {
    const nodes = await this.baseVfs.listTree(projectId);
    const visibleNodes = nodes.filter(
      (node) =>
        node.type !== 'file' ||
        node.fileType !== 'db' ||
        !isLocodeDatabaseSnapshotFileName(node.name),
    );
    return await Promise.all(
      visibleNodes.map((node) => decorateDbNodeDisplayName(projectId, this.baseVfs, node)),
    );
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
    if (isPageSchemaFileType(fileType) || fileType === 'api' || fileType === 'flow') {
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
      if (isPageSchemaFileType(fileType)) {
        await this.syncPageDraft(projectId, node, content, pendingLink);
      } else if (fileType === 'api') {
        await this.syncApiDraft(projectId, node, content, pendingLink);
      } else {
        await this.syncFlowDraft(projectId, node, content, pendingLink);
      }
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
    if (
      !node ||
      node.type !== 'file' ||
      (!isPageSchemaFileType(node.fileType) && node.fileType !== 'api' && node.fileType !== 'flow')
    ) {
      return;
    }
    const existingLink = await loadLocodeDraftLink(projectId, fileId);
    const nextDigest = getDraftDigest(node, content);
    if (
      existingLink?.syncStatus === 'synced' &&
      existingLink.lastSyncedDigest === nextDigest &&
      existingLink.lastPublishedDigest === nextDigest
    ) {
      return;
    }
    await this.ensureFileModule();
    if (isPageSchemaFileType(node.fileType)) {
      await this.syncPageDraft(projectId, node, content, existingLink);
      return;
    }
    if (node.fileType === 'api') {
      await this.syncApiDraft(projectId, node, content, existingLink);
      return;
    }
    await this.syncFlowDraft(projectId, node, content, existingLink);
  }

  async deleteFile(projectId: string, fileId: string): Promise<void> {
    const node = await this.baseVfs.getNode(projectId, fileId);
    const link = await loadLocodeDraftLink(projectId, fileId);
    if (node?.type === 'file' && link?.syncStatus === 'synced') {
      if (isPageSchemaFileType(node.fileType)) {
        await this.client.request(`/page/info/recycle/${link.remoteId}`, { method: 'POST' });
      } else if (node.fileType === 'api') {
        await this.client.request(`/dde/info/recycle/${link.remoteId}`, { method: 'POST' });
      } else if (node.fileType === 'flow') {
        await this.client.request(`/flow/define/recycle/${link.remoteId}`, { method: 'PUT' });
      }
    }
    await this.baseVfs.deleteFile(projectId, fileId);
    await removeLocodeDraftLink(projectId, fileId);
  }

  async createDirectory(
    projectId: string,
    parentId: string | null,
    name: string,
  ): Promise<FSNodeMetadata> {
    return await this.baseVfs.createDirectory(projectId, parentId, name);
  }

  async deleteDirectory(projectId: string, dirId: string, recursive?: boolean): Promise<void> {
    await this.baseVfs.deleteDirectory(projectId, dirId, recursive);
  }

  async rename(projectId: string, nodeId: string, newName: string): Promise<FSNodeMetadata> {
    const renamedNode = await this.baseVfs.rename(projectId, nodeId, newName);
    if (
      renamedNode.type !== 'file' ||
      (!isPageSchemaFileType(renamedNode.fileType) &&
        renamedNode.fileType !== 'api' &&
        renamedNode.fileType !== 'flow')
    ) {
      return renamedNode;
    }

    const content = await this.baseVfs.readFile(projectId, nodeId);
    const existingLink = await loadLocodeDraftLink(projectId, nodeId);
    await this.ensureFileModule();
    if (isPageSchemaFileType(renamedNode.fileType)) {
      await this.syncPageDraft(projectId, renamedNode, content, existingLink);
    } else if (renamedNode.fileType === 'api') {
      await this.syncApiDraft(projectId, renamedNode, content, existingLink);
    } else {
      if (getFlowSaveBlockReason(isFlowDocument(content) ? content : undefined)) {
        return renamedNode;
      }
      await this.syncFlowDraft(projectId, renamedNode, content, existingLink);
    }
    return renamedNode;
  }

  async move(
    projectId: string,
    nodeId: string,
    newParentId: string | null,
    afterNodeId?: string | null,
  ): Promise<FSNodeMetadata> {
    return await this.baseVfs.move(projectId, nodeId, newParentId, afterNodeId);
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

  async restoreRecycleFiles(_projectId: string, targets: RecycleFileTarget[]): Promise<void> {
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
    options?: {
      mode?: 'debug' | 'run';
      method?: string;
      query?: Record<string, unknown>;
      headers?: Record<string, unknown>;
      runTargetNodeId?: string;
    },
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
    const path = `/dde/${options?.mode === 'run' ? 'run' : 'debug'}/${remoteId}`;
    const query = options?.query ?? this.extractQuery(request);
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

  private async fetchRecycleRows(path: string): Promise<Record<string, unknown>[]> {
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
    const { pageDefinition, dataStructure } = splitPageSchemaForDraft(pageSchema);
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
    const body: OptApiDraftPayload = {
      optApiId: remoteId,
      optName: getNodeName(node, content),
      applicationId: this.options.applicationId,
      moduleId: getLocodeFileModuleId(this.options.applicationId),
      ...(topUnit ? { topUnit } : {}),
      dataOptDescJson: gatewayDocument ? gatewayDocumentToBackendFlow(gatewayDocument) : content,
      ...(gatewayDocument ? { schemaProps: buildGatewaySchemaProps(gatewayDocument) } : {}),
      ...(gatewayDocument ? { extProps: buildGatewayExtProps(gatewayDocument) } : {}),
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

  private extractBody(request: Record<string, unknown>): unknown {
    if (Object.prototype.hasOwnProperty.call(request, 'body')) {
      return request.body;
    }
    return request;
  }
}
