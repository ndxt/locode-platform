import {
  backendDraftToGatewayDocument,
  buildGatewayExtProps,
  buildGatewaySchemaProps,
  gatewayDocumentToBackendFlow,
  type GatewayDocumentSchema,
} from '@shenbi/editor-plugin-gateway';
import {
  backendFormatToFlowDocument,
  extractFlowAttrs,
  flowDocumentToBackendFormat,
  isFlowDocumentSchema,
  type FlowDocumentSchema,
} from '@shenbi/editor-plugin-workflow';
import type {
  PluginDebugCommandRequest,
  PluginDebugSessionStartOptions,
  PluginDebugSessionState,
} from '@shenbi/editor-plugin-api';
import { message } from 'antd';
import {
  isPageSchemaFileType,
  type CreateFileOptions,
  type FileContent,
  type FileType,
  type FSNodeMetadata,
  type VirtualFileSystemAdapter,
} from '@shenbi/editor-core';
import type { PageSchema } from '@shenbi/schema';
import type { LocodeShellContext } from './context';
import { LocodeApiClient } from './client';
import {
  clearLocodeModuleListCache,
  ensureLocodeInternalModules,
  getLocodeFileModuleId,
  getLocodeFlowModuleId,
  getLocodeResourceModuleId,
  listLocodeModules,
} from './application';
import { splitPageSchemaForDraft } from './page-draft-payload';
import { mergeLocodePageDraftToSchema } from './runtime-api';

type LocodeResourceContext = LocodeShellContext & { applicationId: string; projectId: string };

type ResourceType = 'module' | 'page' | 'api' | 'flow';

interface ApplicationInfo {
  applicationId: string;
  appName?: string;
  topUnit?: string;
  projectManager?: string;
}

interface ModuleInfo {
  moduleId: string;
  applicationId: string;
  preModuleId?: string;
  moduleName: string;
  moduleType?: string;
  iconUri?: string;
  orderInd?: number;
  createTime?: unknown;
  lastUpdateTime?: unknown;
  topUnit?: string;
}

interface PageDraft {
  pageId: string;
  applicationId: string;
  moduleId: string;
  pageName: string;
  pageDefinition?: unknown;
  dataStructure?: unknown;
  appPageDefinition?: unknown;
  topUnit?: string;
  appName?: string;
  createTime?: unknown;
  lastUpdateTime?: unknown;
}

interface OptApiDraft {
  optApiId: string;
  applicationId: string;
  moduleId: string;
  optName: string;
  dataOptDescJson?: unknown;
  extProps?: unknown;
  schemaProps?: unknown;
  routeUrl?: string;
  taskType?: string;
  taskCron?: string;
  requestBodyType?: string;
  optDesc?: string;
  exitWhenError?: boolean;
  logLevel?: number;
  apiTag?: string;
  fakeData?: string;
  topUnit?: string;
  appName?: string;
  createTime?: unknown;
  lastUpdateTime?: unknown;
}

interface FlowDraft {
  flowCode: string;
  flowName: string;
  applicationId: string;
  moduleId: string;
  flowJsonDesc?: unknown;
  flowState?: string;
  flowClass?: string;
  flowVersion?: number;
  topUnit?: string;
  appName?: string;
  createTime?: unknown;
  lastUpdateTime?: unknown;
}

interface LocodeNodeMetadata extends FSNodeMetadata {
  resourceType: ResourceType;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeRequestedFileId(id: string | undefined): string | undefined {
  const normalized = id?.trim();
  return normalized ? normalized : undefined;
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

function extractList<T>(value: unknown): T[] {
  if (Array.isArray(value)) {
    return value as T[];
  }
  if (!isRecord(value)) {
    return [];
  }
  if (Array.isArray(value.list)) {
    return value.list as T[];
  }
  if (Array.isArray(value.objList)) {
    return value.objList as T[];
  }
  if (Array.isArray(value.records)) {
    return value.records as T[];
  }
  return [];
}

function toTimestamp(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value) {
    const time = Date.parse(value);
    return Number.isNaN(time) ? Date.now() : time;
  }
  return Date.now();
}

function sortByOrder<T extends { orderInd?: number; moduleName?: string }>(items: T[]): T[] {
  return items.slice().sort((left, right) => {
    const orderDiff = (left.orderInd ?? 0) - (right.orderInd ?? 0);
    if (orderDiff !== 0) {
      return orderDiff;
    }
    return String(left.moduleName ?? '').localeCompare(String(right.moduleName ?? ''));
  });
}

function parseJsonObject<T>(value: unknown, fallback: T): T {
  if (typeof value === 'string' && value) {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  if (isRecord(value)) {
    return value as T;
  }
  return fallback;
}

function hasSwaggerDocument(extProps: unknown): boolean {
  const parsed = parseJsonObject<Record<string, unknown>>(extProps, {});
  const swagger = parseJsonObject<Record<string, unknown>>(parsed.swagger, {});
  return swagger.openapi === '3.0.3' || isRecord(swagger.spec);
}

function hasOwnKey(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function extractPageDraftTests(draft: unknown): unknown[] | undefined {
  if (!isRecord(draft)) {
    return undefined;
  }
  const dataStructure = parseJsonObject<Record<string, unknown>>(draft.dataStructure, {});
  const structure = parseJsonObject<Record<string, unknown>>(draft.structure, {});
  const nestedDataStructure = parseJsonObject<Record<string, unknown>>(dataStructure.structure, {});
  const nestedStructure = parseJsonObject<Record<string, unknown>>(structure.structure, {});
  for (const candidate of [dataStructure, structure, nestedDataStructure, nestedStructure]) {
    if (Array.isArray(candidate.tests)) {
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
  const nestedStructure = parseJsonObject<Record<string, unknown>>(dataStructure.structure, {});
  if (Object.keys(nestedStructure).length > 0) {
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
  const schemaProps = parseJsonObject<Record<string, unknown>>(draft.schemaProps, {});
  const document = parseJsonObject<Record<string, unknown>>(schemaProps.gatewayEditorDocument, {});
  return Array.isArray(document.tests) ? document.tests : undefined;
}

function applyTestsToGatewaySchemaProps(
  schemaProps: Record<string, unknown>,
  tests: unknown[] | undefined,
): Record<string, unknown> {
  if (!tests) {
    return schemaProps;
  }
  const document = parseJsonObject<Record<string, unknown>>(schemaProps.gatewayEditorDocument, {});
  return {
    ...schemaProps,
    gatewayEditorDocument: {
      ...document,
      tests,
    },
  };
}

export class LocodeBackendVfsAdapter implements VirtualFileSystemAdapter {
  private readonly client = new LocodeApiClient();

  private applicationInfo: ApplicationInfo | null = null;

  private readonly moduleMap = new Map<string, ModuleInfo>();

  private readonly pageMap = new Map<string, PageDraft>();

  private readonly apiMap = new Map<string, OptApiDraft>();

  private readonly flowMap = new Map<string, FlowDraft>();

  private readonly nodeMap = new Map<string, LocodeNodeMetadata>();

  private ensureFileModulePromise: Promise<void> | null = null;

  private internalModuleWarningShown = false;

  constructor(private readonly context: LocodeResourceContext) {}

  async initialize(_projectId: string): Promise<void> {
    void _projectId;
    await this.loadTree();
  }

  async listTree(_projectId: string): Promise<FSNodeMetadata[]> {
    void _projectId;
    await this.loadTree();
    return Array.from(this.nodeMap.values()).map((node) => ({ ...node }));
  }

  async createFile(
    _projectId: string,
    parentId: string | null,
    name: string,
    fileType: FileType,
    content: FileContent,
    options?: CreateFileOptions,
  ): Promise<FSNodeMetadata> {
    const moduleId = this.resolveModuleId(parentId);
    const appInfo = await this.ensureApplicationInfo();
    const requestedFileId = normalizeRequestedFileId(options?.id);
    let responseId: string | undefined;

    if (isPageSchemaFileType(fileType)) {
      const pageSchema = normalizePageSchemaForDraft(fileType, content);
      const { pageDefinition, dataStructure } = splitPageSchemaForDraft(pageSchema);
      const response = await this.client.request<PageDraft>('/page/info/draft', {
        method: 'POST',
        body: {
          ...(requestedFileId ? { pageId: requestedFileId } : {}),
          applicationId: this.context.applicationId,
          moduleId,
          pageName: name,
          pageDefinition: JSON.stringify(pageDefinition),
          dataStructure,
          topUnit: appInfo.topUnit,
          appName: appInfo.appName,
        },
      });
      responseId = response.pageId;
    } else if (fileType === 'api') {
      const gatewayDocument = content as unknown as GatewayDocumentSchema;
      const response = await this.client.request<OptApiDraft>('/dde/info/draft', {
        method: 'POST',
        body: {
          ...(requestedFileId ? { optApiId: requestedFileId } : {}),
          applicationId: this.context.applicationId,
          optName: name,
          dataOptDescJson: gatewayDocumentToBackendFlow(gatewayDocument),
          schemaProps: buildGatewaySchemaProps(gatewayDocument),
          extProps: buildGatewayExtProps(gatewayDocument),
          moduleId: gatewayDocument.meta?.moduleId || undefined,
          routeUrl: gatewayDocument.meta?.routeUrl,
          taskType: gatewayDocument.meta?.taskType,
          taskCron: gatewayDocument.meta?.taskCron,
          requestBodyType: gatewayDocument.meta?.requestBodyType,
          optDesc: gatewayDocument.meta?.optDesc,
          exitWhenError: gatewayDocument.meta?.exitWhenError,
          logLevel: gatewayDocument.meta?.logLevel,
          apiTag: gatewayDocument.meta?.apiTag,
          fakeData: gatewayDocument.meta?.fakeData,
          topUnit: appInfo.topUnit,
          appName: appInfo.appName,
        },
      });
      responseId = response.optApiId;
    } else if (fileType === 'flow') {
      const flowDocument = isFlowDocumentSchema(content)
        ? content
        : (content as unknown as FlowDocumentSchema);
      const attrs = extractFlowAttrs(flowDocument);
      const response = await this.client.request<FlowDraft>('/flow/define/draft', {
        method: 'POST',
        body: {
          applicationId: this.context.applicationId,
          moduleId: getLocodeFlowModuleId(this.context.applicationId),
          flowCode: requestedFileId ?? name,
          flowName: name,
          flowJsonDesc: flowDocumentToBackendFormat(flowDocument),
          ...attrs,
          topUnit: appInfo.topUnit,
          appName: appInfo.appName,
        },
      });
      responseId = response.flowCode;
    } else {
      throw new Error(`locode-shell 暂不支持创建 ${fileType} 文件`);
    }

    if (requestedFileId && responseId && responseId !== requestedFileId) {
      throw new Error(`后台返回的文件ID与请求不一致: ${requestedFileId} -> ${responseId}`);
    }

    await this.loadTree();
    const matched = requestedFileId
      ? this.nodeMap.get(requestedFileId)
      : Array.from(this.nodeMap.values()).find(
          (node) =>
            node.parentId === moduleId &&
            node.type === 'file' &&
            (node.fileType === fileType ||
              (isPageSchemaFileType(node.fileType) && isPageSchemaFileType(fileType))) &&
            node.name === name,
        );
    if (!matched) {
      throw new Error(
        requestedFileId
          ? `文件已创建，但未能按指定ID重新定位到新节点: ${requestedFileId}`
          : '文件已创建，但未能重新定位到新节点',
      );
    }
    if (requestedFileId && matched.id !== requestedFileId) {
      throw new Error(`后台未按指定文件ID创建: ${requestedFileId}`);
    }
    return isPageSchemaFileType(fileType) && matched.fileType !== fileType
      ? { ...matched, fileType }
      : { ...matched };
  }

  async readFile(_projectId: string, fileId: string): Promise<FileContent> {
    await this.loadTree();
    const node = this.nodeMap.get(fileId);
    if (!node || node.type !== 'file') {
      throw new Error(`文件不存在: ${fileId}`);
    }

    if (isPageSchemaFileType(node.fileType)) {
      const page = await this.client.request<PageDraft>(`/page/info/draft/${fileId}`);
      this.pageMap.set(fileId, page);
      return this.readPageContent(page);
    }

    if (node.fileType === 'api') {
      const api = await this.client.request<OptApiDraft>(`/dde/info/draft/${fileId}`);
      this.apiMap.set(fileId, api);
      return this.readApiContent(api) as unknown as FileContent;
    }

    if (node.fileType === 'flow') {
      const flow = await this.client.request<FlowDraft>(`/flow/define/draft/${fileId}`);
      this.flowMap.set(fileId, flow);
      return this.readFlowContent(flow) as unknown as FileContent;
    }

    throw new Error(`locode-shell 暂不支持读取 ${node.fileType ?? 'unknown'} 文件`);
  }

  async writeFile(_projectId: string, fileId: string, content: FileContent): Promise<void> {
    await this.loadTree();
    const node = this.nodeMap.get(fileId);
    if (!node || node.type !== 'file') {
      throw new Error(`文件不存在: ${fileId}`);
    }

    if (isPageSchemaFileType(node.fileType)) {
      const page = await this.fetchPage(fileId);
      const pageSchema = normalizePageSchemaForDraft(node.fileType, content);
      const { pageDefinition, dataStructure: splitDataStructure } =
        splitPageSchemaForDraft(pageSchema);
      const dataStructure = applyTestsToPageDataStructure(
        splitDataStructure,
        hasOwnKey(pageSchema as unknown as Record<string, unknown>, 'tests')
          ? undefined
          : extractPageDraftTests(page),
      );
      await this.client.request('/page/info/draft', {
        method: 'PUT',
        body: {
          ...page,
          pageId: fileId,
          pageName: this.extractSchemaName(content, node.name),
          pageDefinition: JSON.stringify(pageDefinition),
          dataStructure,
        },
      });
      await this.loadTree();
      return;
    }

    if (node.fileType === 'api') {
      const api = await this.fetchApi(fileId);
      const gatewayDocument = content as unknown as GatewayDocumentSchema;
      const schemaProps = applyTestsToGatewaySchemaProps(
        buildGatewaySchemaProps(
          gatewayDocument,
          parseJsonObject<Record<string, unknown>>(api.schemaProps, {}),
        ),
        hasOwnKey(gatewayDocument as unknown as Record<string, unknown>, 'tests')
          ? undefined
          : extractApiDraftTests(api),
      );
      await this.client.request('/dde/info/draft', {
        method: 'PUT',
        body: {
          ...api,
          optApiId: fileId,
          optName: this.extractSchemaName(content, node.name),
          dataOptDescJson: gatewayDocumentToBackendFlow(gatewayDocument),
          schemaProps,
          extProps: buildGatewayExtProps(
            gatewayDocument,
            parseJsonObject<Record<string, unknown>>(api.extProps, {}),
          ),
          moduleId: gatewayDocument.meta?.moduleId || undefined,
          routeUrl: gatewayDocument.meta?.routeUrl,
          taskType: gatewayDocument.meta?.taskType,
          taskCron: gatewayDocument.meta?.taskCron,
          requestBodyType: gatewayDocument.meta?.requestBodyType,
          optDesc: gatewayDocument.meta?.optDesc,
          exitWhenError: gatewayDocument.meta?.exitWhenError,
          logLevel: gatewayDocument.meta?.logLevel,
          apiTag: gatewayDocument.meta?.apiTag,
          fakeData: gatewayDocument.meta?.fakeData,
        },
      });
      await this.loadTree();
      return;
    }

    if (node.fileType === 'flow') {
      const flowDocument = isFlowDocumentSchema(content)
        ? content
        : (content as unknown as FlowDocumentSchema);
      const attrs = extractFlowAttrs(flowDocument);
      await this.client.request('/flow/define/draft', {
        method: 'PUT',
        body: {
          ...flowDocumentToBackendFormat(flowDocument),
          ...attrs,
        },
      });
      await this.loadTree();
      return;
    }

    throw new Error(`locode-shell 暂不支持保存 ${node.fileType ?? 'unknown'} 文件`);
  }

  async deleteFile(_projectId: string, fileId: string): Promise<void> {
    await this.loadTree();
    const node = this.nodeMap.get(fileId);
    if (!node || node.type !== 'file') {
      throw new Error(`文件不存在: ${fileId}`);
    }

    if (isPageSchemaFileType(node.fileType)) {
      await this.client.request(`/page/info/recycle/${fileId}`, { method: 'POST' });
    } else if (node.fileType === 'api') {
      await this.client.request(`/dde/info/recycle/${fileId}`, { method: 'POST' });
    } else if (node.fileType === 'flow') {
      await this.client.request(`/flow/define/recycle/${fileId}`, { method: 'PUT' });
    } else {
      throw new Error(`locode-shell 暂不支持删除 ${node.fileType ?? 'unknown'} 文件`);
    }

    await this.loadTree();
  }

  async createDirectory(
    _projectId: string,
    parentId: string | null,
    name: string,
  ): Promise<FSNodeMetadata> {
    const appInfo = await this.ensureApplicationInfo();
    await this.client.request<ModuleInfo>('/app/module', {
      method: 'POST',
      body: {
        applicationId: this.context.applicationId,
        preModuleId: parentId ?? this.context.applicationId,
        moduleName: name,
        moduleType: 'O',
        topUnit: appInfo.topUnit,
      },
    });
    clearLocodeModuleListCache(this.context.applicationId);

    await this.loadTree();
    const matched = Array.from(this.nodeMap.values()).find(
      (node) =>
        node.type === 'directory' && node.parentId === (parentId ?? null) && node.name === name,
    );
    if (!matched) {
      throw new Error('模块已创建，但未能重新定位到新节点');
    }
    return { ...matched };
  }

  async deleteDirectory(_projectId: string, dirId: string, recursive = false): Promise<void> {
    await this.loadTree();
    const node = this.nodeMap.get(dirId);
    if (!node || node.type !== 'directory') {
      throw new Error(`目录不存在: ${dirId}`);
    }

    const childNodes = Array.from(this.nodeMap.values()).filter((item) => item.parentId === dirId);
    if (childNodes.length > 0 && !recursive) {
      throw new Error('目录非空，请先移除子资源');
    }

    for (const child of childNodes) {
      if (child.type === 'file') {
        await this.deleteFile(this.context.projectId, child.id);
      } else {
        await this.deleteDirectory(this.context.projectId, child.id, true);
      }
    }

    await this.client.request(`/app/module/${dirId}`, { method: 'DELETE' });
    clearLocodeModuleListCache(this.context.applicationId);
    await this.loadTree();
  }

  async rename(_projectId: string, nodeId: string, newName: string): Promise<FSNodeMetadata> {
    await this.loadTree();
    const node = this.nodeMap.get(nodeId);
    if (!node) {
      throw new Error(`资源不存在: ${nodeId}`);
    }

    if (node.type === 'directory') {
      const module = this.moduleMap.get(nodeId);
      if (!module) {
        throw new Error(`模块不存在: ${nodeId}`);
      }
      await this.client.request('/app/module', {
        method: 'PUT',
        body: {
          ...module,
          moduleName: newName,
        },
      });
      clearLocodeModuleListCache(this.context.applicationId);
    } else if (isPageSchemaFileType(node.fileType)) {
      const page = await this.fetchPage(nodeId);
      await this.client.request('/page/info/draft', {
        method: 'PUT',
        body: {
          ...page,
          pageName: newName,
        },
      });
    } else if (node.fileType === 'api') {
      const api = await this.fetchApi(nodeId);
      await this.client.request('/dde/info/draft', {
        method: 'PUT',
        body: {
          ...api,
          optName: newName,
        },
      });
    } else if (node.fileType === 'flow') {
      const flow = await this.fetchFlow(nodeId);
      await this.client.request('/flow/define/draft', {
        method: 'PUT',
        body: {
          ...flow,
          flowName: newName,
        },
      });
    }

    await this.loadTree();
    const nextNode = this.nodeMap.get(nodeId);
    if (!nextNode) {
      throw new Error('重命名后未找到资源');
    }
    return { ...nextNode };
  }

  async move(
    _projectId: string,
    nodeId: string,
    newParentId: string | null,
    _afterNodeId?: string | null,
  ): Promise<FSNodeMetadata> {
    void _afterNodeId;
    await this.loadTree();
    const node = this.nodeMap.get(nodeId);
    if (!node) {
      throw new Error(`资源不存在: ${nodeId}`);
    }

    if (node.type === 'directory') {
      const module = this.moduleMap.get(nodeId);
      if (!module) {
        throw new Error(`模块不存在: ${nodeId}`);
      }
      await this.client.request('/app/module', {
        method: 'PUT',
        body: {
          ...module,
          preModuleId: newParentId ?? this.context.applicationId,
        },
      });
      clearLocodeModuleListCache(this.context.applicationId);
    } else if (isPageSchemaFileType(node.fileType)) {
      const page = await this.fetchPage(nodeId);
      await this.client.request('/page/info/draft', {
        method: 'PUT',
        body: {
          ...page,
          moduleId: this.resolveModuleId(newParentId),
        },
      });
    } else if (node.fileType === 'api') {
      const api = await this.fetchApi(nodeId);
      await this.client.request('/dde/info/draft', {
        method: 'PUT',
        body: {
          ...api,
          moduleId: this.resolveModuleId(newParentId),
        },
      });
    } else if (node.fileType === 'flow') {
      const flow = await this.fetchFlow(nodeId);
      await this.client.request('/flow/define/draft', {
        method: 'PUT',
        body: {
          ...flow,
          moduleId: this.resolveModuleId(newParentId),
        },
      });
    }

    await this.loadTree();
    const nextNode = this.nodeMap.get(nodeId);
    if (!nextNode) {
      throw new Error('移动后未找到资源');
    }
    return { ...nextNode };
  }

  async getNode(_projectId: string, nodeId: string): Promise<FSNodeMetadata | undefined> {
    await this.loadTree();
    const node = this.nodeMap.get(nodeId);
    return node ? { ...node } : undefined;
  }

  async getNodeByPath(_projectId: string, path: string): Promise<FSNodeMetadata | undefined> {
    await this.loadTree();
    const node = Array.from(this.nodeMap.values()).find((item) => item.path === path);
    return node ? { ...node } : undefined;
  }

  async executeFile(
    _projectId: string,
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
    const method = (options?.method || 'POST').toUpperCase();
    const isRunMode = options?.mode === 'run';
    const path = `/dde/${isRunMode ? 'run' : 'runDraft'}/${fileId}`;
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
    _projectId: string,
    fileId: string,
    request: Record<string, unknown>,
    options?: PluginDebugSessionStartOptions,
  ): Promise<PluginDebugSessionState> {
    const method = (options?.method || 'POST').toUpperCase();
    const queryParams = options?.query ?? options?.params ?? this.extractQuery(request);
    const body = this.extractBody(request);
    return await this.client.request('/dde/debug/start', {
      method: 'POST',
      body: {
        optApiId: fileId,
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

  private async ensureApplicationInfo(): Promise<ApplicationInfo> {
    if (this.applicationInfo) {
      return this.applicationInfo;
    }
    this.applicationInfo = await this.client.request<ApplicationInfo>(
      `/app/info/${this.context.applicationId}`,
    );
    return this.applicationInfo;
  }

  private getFileModuleId(): string {
    return getLocodeFileModuleId(this.context.applicationId);
  }

  private isHiddenFileModule(moduleId: string): boolean {
    return (
      moduleId === this.getFileModuleId() ||
      moduleId === getLocodeFlowModuleId(this.context.applicationId) ||
      moduleId === getLocodeResourceModuleId(this.context.applicationId)
    );
  }

  private notifyInternalModuleWarning(error: unknown): void {
    if (this.internalModuleWarningShown) {
      return;
    }
    this.internalModuleWarningShown = true;
    const description =
      error instanceof Error && error.message
        ? `内部模块初始化失败：${error.message}`
        : '内部模块初始化失败';
    message.warning(description);
  }

  private async ensureFileModuleReady(): Promise<void> {
    if (this.ensureFileModulePromise) {
      return this.ensureFileModulePromise;
    }
    this.ensureFileModulePromise = (async () => {
      const appInfo = await this.ensureApplicationInfo();
      try {
        await ensureLocodeInternalModules(this.client, {
          applicationId: this.context.applicationId,
          ...(appInfo.topUnit ? { topUnit: appInfo.topUnit } : {}),
        });
      } catch (error) {
        this.notifyInternalModuleWarning(error);
      }
    })();
    return this.ensureFileModulePromise;
  }

  private async fetchPage(pageId: string): Promise<PageDraft> {
    const page =
      this.pageMap.get(pageId) ??
      (await this.client.request<PageDraft>(`/page/info/draft/${pageId}`));
    this.pageMap.set(pageId, page);
    return page;
  }

  private async fetchApi(optApiId: string): Promise<OptApiDraft> {
    const api =
      this.apiMap.get(optApiId) ??
      (await this.client.request<OptApiDraft>(`/dde/info/draft/${optApiId}`));
    this.apiMap.set(optApiId, api);
    return api;
  }

  private async fetchFlow(flowCode: string): Promise<FlowDraft> {
    const flow =
      this.flowMap.get(flowCode) ??
      (await this.client.request<FlowDraft>(`/flow/define/draft/${flowCode}`));
    this.flowMap.set(flowCode, flow);
    return flow;
  }

  private readFlowContent(flow: FlowDraft): FlowDocumentSchema {
    const flowJsonDesc = isRecord(flow.flowJsonDesc) ? flow.flowJsonDesc : {};
    return backendFormatToFlowDocument(flowJsonDesc, flow.flowCode, flow.flowName);
  }

  private async loadTree(): Promise<void> {
    const appInfo = await this.ensureApplicationInfo();
    await this.ensureFileModuleReady();
    const modules = sortByOrder(
      (await listLocodeModules(this.client, { applicationId: this.context.applicationId })).map(
        (module) => module as ModuleInfo,
      ),
    );
    const hiddenModuleIds = new Set<string>();
    for (const module of modules) {
      if (this.isHiddenFileModule(module.moduleId)) {
        hiddenModuleIds.add(module.moduleId);
      }
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const module of modules) {
        if (
          module.preModuleId &&
          hiddenModuleIds.has(module.preModuleId) &&
          !hiddenModuleIds.has(module.moduleId)
        ) {
          hiddenModuleIds.add(module.moduleId);
          changed = true;
        }
      }
    }
    const visibleModules = modules.filter((module) => !hiddenModuleIds.has(module.moduleId));

    this.moduleMap.clear();
    this.pageMap.clear();
    this.apiMap.clear();
    this.flowMap.clear();
    this.nodeMap.clear();

    for (const module of modules) {
      this.moduleMap.set(module.moduleId, module);
    }

    const modulePathCache = new Map<string, string>();
    const resolveModulePath = (moduleId: string): string => {
      const cached = modulePathCache.get(moduleId);
      if (cached) {
        return cached;
      }
      const module = this.moduleMap.get(moduleId);
      if (!module) {
        return '';
      }
      const parentModule = module.preModuleId ? this.moduleMap.get(module.preModuleId) : undefined;
      const parentPath = parentModule ? resolveModulePath(parentModule.moduleId) : '';
      const path = `${parentPath}/${module.moduleName}`;
      modulePathCache.set(moduleId, path);
      return path;
    };

    const moduleResources = await Promise.all(
      visibleModules.map(async (module) => ({
        module,
        pages: await this.client.request(`/page/info/draft/module/${module.moduleId}`, {
          query: { pageNo: 1, pageSize: 500 },
        }),
        apis: await this.client.request(`/dde/info/draft/module/${module.moduleId}`, {
          query: { pageNo: 1, pageSize: 500 },
        }),
        flows: await this.client.request(`/flow/define/module/${module.moduleId}/map`, {
          query: { pageNo: 1, pageSize: 500 },
        }),
      })),
    );

    for (const { module, pages, apis, flows } of moduleResources) {
      const modulePath = resolveModulePath(module.moduleId);
      this.nodeMap.set(module.moduleId, {
        id: module.moduleId,
        name: module.moduleName,
        type: 'directory',
        parentId: this.moduleMap.has(module.preModuleId || '') ? module.preModuleId || null : null,
        path: modulePath,
        createdAt: toTimestamp(module.createTime),
        updatedAt: toTimestamp(module.lastUpdateTime),
        sortOrder: module.orderInd ?? 0,
        resourceType: 'module',
      });

      for (const page of extractList<PageDraft>(pages)) {
        this.pageMap.set(page.pageId, page);
        this.nodeMap.set(page.pageId, {
          id: page.pageId,
          name: page.pageName,
          type: 'file',
          fileType: 'page',
          parentId: module.moduleId,
          path: `${modulePath}/${page.pageName}.page.json`,
          createdAt: toTimestamp(page.createTime),
          updatedAt: toTimestamp(page.lastUpdateTime),
          resourceType: 'page',
        });
      }

      for (const api of extractList<OptApiDraft>(apis)) {
        this.apiMap.set(api.optApiId, api);
        this.nodeMap.set(api.optApiId, {
          id: api.optApiId,
          name: api.optName,
          type: 'file',
          fileType: 'api',
          parentId: module.moduleId,
          path: `${modulePath}/${api.optName}.api.json`,
          createdAt: toTimestamp(api.createTime),
          updatedAt: toTimestamp(api.lastUpdateTime),
          ...(hasSwaggerDocument(api.extProps) ? { hasSwaggerDoc: true } : {}),
          resourceType: 'api',
        });
      }

      for (const flow of extractList<FlowDraft>(flows)) {
        this.flowMap.set(flow.flowCode, flow);
        this.nodeMap.set(flow.flowCode, {
          id: flow.flowCode,
          name: flow.flowName,
          type: 'file',
          fileType: 'flow',
          parentId: module.moduleId,
          path: `${modulePath}/${flow.flowName}.flow.json`,
          createdAt: toTimestamp(flow.createTime),
          updatedAt: toTimestamp(flow.lastUpdateTime),
          resourceType: 'flow',
        });
      }
    }

    if (!this.context.appName && appInfo.appName) {
      this.context.appName = appInfo.appName;
    }
  }

  private resolveModuleId(parentId: string | null): string {
    const moduleId = parentId ?? this.context.moduleId;
    if (!moduleId) {
      throw new Error('当前操作缺少目标模块，请从应用模块树打开页面或接口');
    }
    return moduleId;
  }

  private readPageContent(page: PageDraft): PageSchema {
    return mergeLocodePageDraftToSchema(page);
  }

  private readApiContent(api: OptApiDraft): GatewayDocumentSchema {
    return backendDraftToGatewayDocument(api, {
      id: api.optApiId,
      name: api.optName,
    });
  }

  private extractSchemaName(content: FileContent, fallback: string): string {
    return isRecord(content) && typeof content.name === 'string' && content.name.trim()
      ? content.name.trim()
      : fallback;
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
