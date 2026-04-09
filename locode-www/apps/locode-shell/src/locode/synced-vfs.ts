import {
  IndexedDBFileSystemAdapter,
  type FileContent,
  type FileType,
  type FSNodeMetadata,
  type VirtualFileSystemAdapter,
} from '@shenbi/editor-core';
import type { GatewayDocumentSchema } from '@shenbi/editor-plugin-gateway';
import type { PageSchema } from '@shenbi/schema';
import { ensureLocodeFileModule, getLocodeFileModuleId } from './application';
import { LocodeApiClient } from './client';
import { splitPageSchemaForDraft } from './page-draft-payload';
import {
  loadLocodeDraftLink,
  removeLocodeDraftLink,
  saveLocodeDraftLink,
  type LocodeDraftLink,
} from './draft-link-store';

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
  routeUrl?: string;
  taskType?: string;
  creator?: string;
  createTime?: string;
  lastUpdator?: string;
  lastUpdateTime?: string;
}

function getContentDigest(content: FileContent): string {
  return JSON.stringify(content);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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

function isGatewayDocument(content: unknown): content is GatewayDocumentSchema {
  return isRecord(content) && content.type === 'api-gateway' && Array.isArray(content.nodes);
}

function getRouteUrl(content: GatewayDocumentSchema): string {
  const startNode = content.nodes.find((node) => node.kind === 'start');
  if (!startNode || !isRecord(startNode.config)) {
    return '/';
  }
  const path = startNode.config.path;
  return typeof path === 'string' && path.trim() ? path.trim() : '/';
}

function getTaskType(content: GatewayDocumentSchema): string {
  const startNode = content.nodes.find((node) => node.kind === 'start');
  const method = isRecord(startNode?.config) ? startNode.config.httpMethod : undefined;
  switch (typeof method === 'string' ? method.toUpperCase() : '') {
    case 'POST':
      return 'P';
    case 'PUT':
      return 'U';
    case 'DELETE':
      return 'D';
    case 'GET':
    default:
      return 'G';
  }
}

function getNodeName(node: FSNodeMetadata, content: FileContent): string {
  if (node.fileType === 'page') {
    const schemaName = (content as PageSchema).name;
    if (typeof schemaName === 'string' && schemaName.trim()) {
      return node.name;
    }
  }
  if (isRecord(content) && typeof content.name === 'string' && content.name.trim()) {
    return node.name;
  }
  return node.name;
}

function getRemoteId(payload: unknown, keys: string[]): string | undefined {
  if (!isRecord(payload)) {
    return undefined;
  }
  return firstString(payload, keys);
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
    return await this.baseVfs.listTree(projectId);
  }

  async createFile(
    projectId: string,
    parentId: string | null,
    name: string,
    fileType: FileType,
    content: FileContent,
  ): Promise<FSNodeMetadata> {
    const node = await this.baseVfs.createFile(projectId, parentId, name, fileType, content);
    if (fileType === 'page' || fileType === 'api') {
      const lastSyncedDigest = getContentDigest(content);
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
      if (fileType === 'page') {
        await this.syncPageDraft(projectId, node, content, pendingLink);
      } else {
        await this.syncApiDraft(projectId, node, content, pendingLink);
      }
    }
    return node;
  }

  async readFile(projectId: string, fileId: string): Promise<FileContent> {
    return await this.baseVfs.readFile(projectId, fileId);
  }

  async writeFile(projectId: string, fileId: string, content: FileContent): Promise<void> {
    await this.baseVfs.writeFile(projectId, fileId, content);
    const node = await this.baseVfs.getNode(projectId, fileId);
    if (!node || node.type !== 'file' || (node.fileType !== 'page' && node.fileType !== 'api')) {
      return;
    }
    const existingLink = await loadLocodeDraftLink(projectId, fileId);
    const nextDigest = getContentDigest(content);
    if (existingLink?.syncStatus === 'synced' && existingLink.lastSyncedDigest === nextDigest) {
      return;
    }
    await this.ensureFileModule();
    if (node.fileType === 'page') {
      await this.syncPageDraft(projectId, node, content, existingLink);
      return;
    }
    await this.syncApiDraft(projectId, node, content, existingLink);
  }

  async deleteFile(projectId: string, fileId: string): Promise<void> {
    const node = await this.baseVfs.getNode(projectId, fileId);
    const link = await loadLocodeDraftLink(projectId, fileId);
    if (node?.type === 'file' && link?.syncStatus === 'synced') {
      if (node.fileType === 'page') {
        await this.client.request(`/page/info/recycle/${link.remoteId}`, { method: 'POST' });
      } else if (node.fileType === 'api') {
        await this.client.request(`/dde/info/recycle/${link.remoteId}`, { method: 'POST' });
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
      renamedNode.type !== 'file'
      || (renamedNode.fileType !== 'page' && renamedNode.fileType !== 'api')
    ) {
      return renamedNode;
    }

    const content = await this.baseVfs.readFile(projectId, nodeId);
    const existingLink = await loadLocodeDraftLink(projectId, nodeId);
    await this.ensureFileModule();
    if (renamedNode.fileType === 'page') {
      await this.syncPageDraft(projectId, renamedNode, content, existingLink);
    } else {
      await this.syncApiDraft(projectId, renamedNode, content, existingLink);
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
    return await this.baseVfs.getNode(projectId, nodeId);
  }

  async getNodeByPath(projectId: string, path: string): Promise<FSNodeMetadata | undefined> {
    return await this.baseVfs.getNodeByPath(projectId, path);
  }

  private async ensureFileModule(): Promise<void> {
    if (!this.ensureFileModulePromise) {
      this.ensureFileModulePromise = ensureLocodeFileModule(this.client, {
        applicationId: this.options.applicationId,
        ...(this.options.getTopUnit?.() ? { topUnit: this.options.getTopUnit?.() } : {}),
        ...(this.options.getUserCode?.() ? { creator: this.options.getUserCode?.() } : {}),
        createTime: new Date().toISOString(),
      }).then(() => undefined);
    }
    await this.ensureFileModulePromise;
  }

  private async syncPageDraft(
    projectId: string,
    node: FSNodeMetadata,
    content: FileContent,
    existingLink: LocodeDraftLink | undefined,
  ): Promise<void> {
    const now = new Date().toISOString();
    const remoteId = existingLink?.remoteId ?? node.id;
    const topUnit = this.options.getTopUnit?.();
    const userCode = this.options.getUserCode?.();
    const pageSchema = content as PageSchema;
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
    const response = existingLink?.syncStatus === 'synced'
      ? await this.client.request<unknown>('/page/info/draft', { method: 'PUT', body })
      : await this.client.request<unknown>('/page/info/draft', { method: 'POST', body });
    const nextRemoteId = getRemoteId(response, ['pageId']) ?? remoteId;
    await saveLocodeDraftLink({
      projectId,
      fileId: node.id,
      fileType: 'page',
      remoteId: nextRemoteId,
      syncStatus: 'synced',
      lastSyncedDigest: getContentDigest(content),
      ...(existingLink?.createdAt ? { createdAt: existingLink.createdAt } : {}),
      updatedAt: now,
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
    const topUnit = this.options.getTopUnit?.();
    const userCode = this.options.getUserCode?.();
    const body: OptApiDraftPayload = {
      optApiId: remoteId,
      optName: getNodeName(node, content),
      applicationId: this.options.applicationId,
      moduleId: getLocodeFileModuleId(this.options.applicationId),
      ...(topUnit ? { topUnit } : {}),
      dataOptDescJson: content,
      routeUrl: gatewayDocument ? getRouteUrl(gatewayDocument) : '/',
      taskType: gatewayDocument ? getTaskType(gatewayDocument) : 'G',
      ...(existingLink?.syncStatus === 'synced'
        ? {}
        : {
            ...(userCode ? { creator: userCode } : {}),
            createTime: existingLink?.createdAt ?? now,
          }),
      ...(userCode ? { lastUpdator: userCode } : {}),
      lastUpdateTime: now,
    };
    const response = existingLink?.syncStatus === 'synced'
      ? await this.client.request<unknown>('/dde/info/draft', { method: 'PUT', body })
      : await this.client.request<unknown>('/dde/info/draft', { method: 'POST', body });
    const nextRemoteId = getRemoteId(response, ['optApiId']) ?? remoteId;
    await saveLocodeDraftLink({
      projectId,
      fileId: node.id,
      fileType: 'api',
      remoteId: nextRemoteId,
      syncStatus: 'synced',
      lastSyncedDigest: getContentDigest(content),
      createdAt: existingLink?.createdAt ?? now,
      updatedAt: now,
    });
  }
}
