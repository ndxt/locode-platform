import type { PageSchema } from '@shenbi/schema';
import { LocodeBackendClient, type LocodeBackendClientOptions } from './client.js';
import {
  backendFormatToFlowDocument,
  extractFlowAttrs,
  flowDocumentToBackendFormat,
  isFlowDocumentSchema,
  type LocodeFlowDocument,
} from './flowDraft.js';
import {
  backendDraftToGatewayDocument,
  buildGatewayExtProps,
  buildGatewaySchemaProps,
  gatewayDocumentToBackendFlow,
  getGatewayRouteUrl,
  type LocodeGatewayDocument,
} from './gatewayDraft.js';
import { LocodeMenuService } from './menuService.js';
import {
  mergeLocodePageDraftToSchema,
  normalizeLocodePageSchema,
  splitPageSchemaForDraft,
} from './pageDraft.js';
import type {
  LocodeApplicationInfo,
  LocodeArtifactInput,
  LocodeArtifactRef,
  LocodeArtifactType,
  LocodeArtifactValidationIssue,
  LocodeArtifactValidationResult,
  LocodeCommitResult,
  LocodeMenuCommitResult,
  LocodeMenuOperation,
  LocodeMenuStageResult,
  LocodeMenuTreeResult,
  LocodeMenuValidationResult,
  LocodeModuleInfo,
  LocodeStageResult,
} from './types.js';
import {
  basename,
  createId,
  extractList,
  firstNumber,
  firstString,
  getLocodeFileModuleId,
  getLocodeFlowModuleId,
  isRecord,
  normalizeString,
  parseOptionalJsonObject,
} from './utils.js';
import { isTruthyEnv } from './debugLog.js';

interface StagedArtifact {
  input: LocodeArtifactInput;
  fileId: string;
  name: string;
  moduleId: string;
  path?: string;
  operation: 'create' | 'update';
}

interface SharedFileTreeDirectoryNode {
  id: string;
  type: 'directory';
  name: string;
  parentId: string | null;
  createdAt: number;
  updatedAt: number;
  sortOrder?: number;
}

interface SharedFileTreeFileNode {
  id: string;
  type: 'file';
  fileType: LocodeArtifactType;
  name: string;
  parentId: string | null;
  remoteId: string;
  remoteModuleId: string;
  createdAt: number;
  updatedAt: number;
  sortOrder?: number;
  lastUpdateTime?: string;
  remoteUpdatedAt?: number;
}

type SharedFileTreeNode = SharedFileTreeDirectoryNode | SharedFileTreeFileNode;

interface SharedFileTreeTombstone {
  id: string;
  remoteId?: string;
  fileType?: LocodeArtifactType;
  deletedAt: string;
  deletedBy?: string;
}

interface SharedFileTreeManifest {
  version: 1;
  applicationId: string;
  updatedAt: string;
  updatedBy?: string;
  nodes: SharedFileTreeNode[];
  tombstones: SharedFileTreeTombstone[];
}

interface SharedFileTreeStorageState {
  manifest: SharedFileTreeManifest;
  exists: boolean;
}

interface LocodeMcpConnectionClient {
  clientName: string;
  source: string;
  lastSeenAt: string;
  lastToolName?: string;
  lastActivityAt?: string;
}

interface LocodeMcpConnectionsState {
  version: 1;
  updatedAt: string;
  clients: Record<string, LocodeMcpConnectionClient>;
}

export interface LocodeArtifactServiceOptions extends LocodeBackendClientOptions {
  applicationId: string;
  client?: LocodeBackendClient;
  mcpClientName?: string;
  mcpStatusUrl?: string;
}

export class LocodeArtifactService {
  private readonly client: LocodeBackendClient;
  private readonly mcpClientId = createId('mcp-client');
  private readonly mcpClientName: string;
  private readonly mcpStatusUrl?: string;
  private readonly stageStore = new Map<string, StagedArtifact[]>();
  private readonly menuService: LocodeMenuService;

  constructor(private readonly options: LocodeArtifactServiceOptions) {
    this.client = options.client ?? new LocodeBackendClient(options);
    this.mcpClientName = normalizeString(options.mcpClientName) ?? 'Codex';
    this.mcpStatusUrl = normalizeString(options.mcpStatusUrl);
    this.menuService = new LocodeMenuService({
      applicationId: options.applicationId,
      client: this.client,
    });
  }

  get applicationId(): string {
    return this.options.applicationId;
  }

  async getContext(): Promise<{
    application: LocodeApplicationInfo;
    modules: LocodeModuleInfo[];
    artifacts: LocodeArtifactRef[];
    defaultModuleIds: { page: string; api: string; flow: string };
    skills: string[];
  }> {
    const [application, modules] = await Promise.all([
      this.getApplicationInfo(),
      this.listModules(),
    ]);
    const artifacts = await this.listArtifacts(modules, application);
    return {
      application,
      modules,
      artifacts,
      defaultModuleIds: {
        page: getLocodeFileModuleId(this.applicationId),
        api: getLocodeFileModuleId(this.applicationId),
        flow: getLocodeFlowModuleId(this.applicationId),
      },
      skills: ['locode', 'locode-page', 'locode-api', 'locode-flow'],
    };
  }

  async readFile(input: {
    fileId?: string;
    path?: string;
    fileType?: LocodeArtifactType;
  }): Promise<{ ref: LocodeArtifactRef; content: Record<string, unknown> }> {
    const ref = await this.resolveArtifactRef(input);
    if (ref.fileType === 'page' || ref.fileType === 'mobile') {
      const draft = await this.client.request<unknown>(`/page/info/draft/${ref.fileId}`);
      return {
        ref,
        content: mergeLocodePageDraftToSchema(isRecord(draft) ? draft : {}) as unknown as Record<
          string,
          unknown
        >,
      };
    }
    if (ref.fileType === 'api') {
      const draft = await this.client.request<unknown>(`/dde/info/draft/${ref.fileId}`);
      return {
        ref,
        content: backendDraftToGatewayDocument(draft, {
          id: ref.fileId,
          name: ref.name,
        }) as unknown as Record<string, unknown>,
      };
    }
    const draft = await this.client.request<unknown>(`/flow/define/draft/${ref.fileId}`);
    const raw = isRecord(draft) ? draft : {};
    return {
      ref,
      content: backendFormatToFlowDocument(
        isRecord(raw.flowJsonDesc) ? raw.flowJsonDesc : {},
        firstString(raw, ['flowCode']) ?? ref.fileId,
        firstString(raw, ['flowName']) ?? ref.name,
      ) as unknown as Record<string, unknown>,
    };
  }

  validateArtifacts(artifacts: LocodeArtifactInput[]): LocodeArtifactValidationResult {
    const issues: LocodeArtifactValidationIssue[] = [];
    artifacts.forEach((artifact, index) => {
      issues.push(...validateArtifactInput(artifact, index));
    });
    return {
      ok: !issues.some((issue) => issue.severity === 'error'),
      issues,
    };
  }

  async stageArtifacts(artifacts: LocodeArtifactInput[]): Promise<LocodeStageResult> {
    const validation = this.validateArtifacts(artifacts);
    const context = validation.ok ? await this.getContext().catch(() => undefined) : undefined;
    const existingArtifactKeys = new Set(
      context?.artifacts.map((artifact) => artifactKey(artifact.fileType, artifact.fileId)) ?? [],
    );
    const staged = artifacts.map((artifact): StagedArtifact => {
      const fileId =
        normalizeString(artifact.fileId) ?? artifactIdFromContent(artifact) ?? createShortId();
      const name =
        normalizeString(artifact.name) ??
        artifactNameFromContent(artifact) ??
        nameFromPath(artifact.path) ??
        fileId;
      const moduleId = storageModuleId(this.applicationId, artifact.fileType);
      const path = resolveStagedArtifactDisplayPath(
        { input: artifact, fileId, name },
        context?.modules,
      );
      return {
        input: artifact,
        fileId,
        name,
        moduleId,
        ...(path ? { path } : {}),
        operation: existingArtifactKeys.has(artifactKey(artifact.fileType, fileId))
          ? 'update'
          : 'create',
      };
    });
    if (!validation.ok) {
      return {
        ...validation,
        artifacts: staged.map((item, artifactIndex) => stageSummary(item, artifactIndex)),
      };
    }
    const stageId = createId('locode-stage');
    this.stageStore.set(stageId, staged);
    return {
      ...validation,
      stageId,
      artifacts: staged.map((item, artifactIndex) => stageSummary(item, artifactIndex)),
    };
  }

  async commitStage(stageId: string): Promise<LocodeCommitResult> {
    const staged = this.stageStore.get(stageId);
    if (!staged) throw new Error(`Unknown or expired Locode artifact stage: ${stageId}`);
    const application = await this.getApplicationInfo();
    await this.ensureInternalModules(application);
    const committed: LocodeCommitResult['committed'] = [];
    const syncedArtifacts: Array<{ artifact: StagedArtifact; result: unknown }> = [];
    for (const artifact of staged) {
      const result = await this.writeArtifact(artifact, application);
      const publishResult = await this.publishArtifact(artifact);
      syncedArtifacts.push({ artifact, result });
      committed.push({
        fileId: artifact.fileId,
        fileType: artifact.input.fileType,
        name: artifact.name,
        moduleId: artifact.moduleId,
        operation: artifact.operation,
        result,
        published: true,
        publishResult,
      });
    }
    await this.syncSharedFileTreeManifest(syncedArtifacts, application);
    this.stageStore.delete(stageId);
    return { stageId, committed };
  }

  async listMenus(): Promise<LocodeMenuTreeResult> {
    return await this.menuService.listMenus();
  }

  async validateMenuOperations(
    operations: LocodeMenuOperation[],
  ): Promise<LocodeMenuValidationResult> {
    return await this.menuService.validateOperations(operations);
  }

  async stageMenuOperations(operations: LocodeMenuOperation[]): Promise<LocodeMenuStageResult> {
    return await this.menuService.stageOperations(operations);
  }

  async commitMenuStage(stageId: string): Promise<LocodeMenuCommitResult> {
    return await this.menuService.commitStage(stageId);
  }

  async recordMcpHeartbeat(input: { source?: string; lastToolName?: string } = {}): Promise<void> {
    await Promise.allSettled([this.writeMcpHeartbeat(input), this.writeMcpStatus(input)]);
  }

  private async getApplicationInfo(): Promise<LocodeApplicationInfo> {
    const payload = await this.client.request<unknown>(`/app/info/${this.applicationId}`);
    const raw = isRecord(payload) ? payload : {};
    return {
      ...(firstString(raw, ['applicationId'])
        ? { applicationId: firstString(raw, ['applicationId']) }
        : {}),
      ...(firstString(raw, ['appName']) ? { appName: firstString(raw, ['appName']) } : {}),
      ...(firstString(raw, ['topUnit']) ? { topUnit: firstString(raw, ['topUnit']) } : {}),
      ...(firstString(raw, ['tenantName', 'topUnitName', 'unitName'])
        ? { tenantName: firstString(raw, ['tenantName', 'topUnitName', 'unitName']) }
        : {}),
      raw,
    };
  }

  private async listModules(): Promise<LocodeModuleInfo[]> {
    const payload = await this.client.request<unknown>(`/app/module/list/${this.applicationId}`);
    return extractList(payload)
      .map((item) => normalizeModuleInfo(item))
      .filter((item): item is LocodeModuleInfo => Boolean(item))
      .sort((left, right) => (left.orderInd ?? 0) - (right.orderInd ?? 0));
  }

  private async listArtifacts(
    modules: LocodeModuleInfo[],
    application: LocodeApplicationInfo,
  ): Promise<LocodeArtifactRef[]> {
    const displayPathMap = await this.readSharedFileTreeManifest(application)
      .then((state) => buildSharedFileTreeDisplayPathMap(state.manifest.nodes))
      .catch(() => new Map<string, string>());
    const pageModuleNameByPageId = buildPageModuleNameByPageId(modules);
    const nested = await Promise.all(
      modules.map(async (module) => {
        const [pages, apis, flows] = await Promise.all([
          this.fetchAllRows(`/page/info/draft/module/${module.moduleId}`),
          this.fetchAllRows(`/dde/info/draft/module/${module.moduleId}`),
          this.fetchAllRows(`/flow/define/module/${module.moduleId}/map`),
        ]);
        return [
          ...pages.map((page) =>
            normalizePageRef(page, module, { displayPathMap, pageModuleNameByPageId }),
          ),
          ...apis.map((api) => normalizeApiRef(api, module, { displayPathMap })),
          ...flows.map((flow) => normalizeFlowRef(flow, module, { displayPathMap })),
        ].filter((item): item is LocodeArtifactRef => Boolean(item));
      }),
    );
    return nested.flat();
  }

  private async fetchAllRows(path: string): Promise<Record<string, unknown>[]> {
    const rows: Record<string, unknown>[] = [];
    for (let pageNo = 1; pageNo <= 20; pageNo += 1) {
      const payload = await this.client.request<unknown>(path, {
        query: { pageNo, pageSize: 500 },
      });
      const pageRows = extractList(payload).filter(isRecord);
      rows.push(...pageRows);
      const totalRows = extractTotalRows(payload);
      if (
        (totalRows !== undefined && rows.length >= totalRows) ||
        (totalRows === undefined && pageRows.length < 500)
      ) {
        break;
      }
    }
    return rows;
  }

  private async resolveArtifactRef(input: {
    fileId?: string;
    path?: string;
    fileType?: LocodeArtifactType;
  }): Promise<LocodeArtifactRef> {
    const fileId = normalizeString(input.fileId);
    const path = normalizeString(input.path);
    const context = await this.getContext();
    const matched = context.artifacts.find((artifact) => {
      if (fileId && artifact.fileId === fileId) return true;
      if (path && artifact.path === path) return true;
      return false;
    });
    if (matched && (!input.fileType || matched.fileType === input.fileType)) return matched;
    if (!fileId) throw new Error('fileId or path is required to read a Locode artifact.');
    const fileType = input.fileType;
    if (!fileType) throw new Error(`fileType is required when fileId ${fileId} is not in context.`);
    return {
      fileId,
      fileType,
      name: fileId,
      raw: {},
    };
  }

  private async ensureInternalModules(application: LocodeApplicationInfo): Promise<void> {
    const modules = await this.listModules();
    const moduleIds = new Set(modules.map((module) => module.moduleId));
    const specs = [
      { moduleId: getLocodeFileModuleId(this.applicationId), moduleName: '内部文件模块（勿删）' },
      { moduleId: getLocodeFlowModuleId(this.applicationId), moduleName: '内部流程模块（勿删）' },
    ];
    for (const spec of specs) {
      if (moduleIds.has(spec.moduleId)) continue;
      await this.client.request('/app/module', {
        method: 'POST',
        body: {
          moduleId: spec.moduleId,
          applicationId: this.applicationId,
          preModuleId: '',
          moduleName: spec.moduleName,
          moduleType: 'C',
          isInToolbar: 'F',
          ...(application.topUnit ? { topUnit: application.topUnit } : {}),
        },
      });
    }
  }

  private async writeArtifact(
    artifact: StagedArtifact,
    application: LocodeApplicationInfo,
  ): Promise<unknown> {
    const method = artifact.operation === 'update' ? 'PUT' : 'POST';
    if (artifact.input.fileType === 'page' || artifact.input.fileType === 'mobile') {
      const schema = normalizeLocodePageSchema(artifact.input.content as unknown as PageSchema);
      const { pageDefinition, dataStructure } = splitPageSchemaForDraft(schema);
      return await this.client.request('/page/info/draft', {
        method,
        body: {
          pageId: artifact.fileId,
          applicationId: this.applicationId,
          moduleId: artifact.moduleId,
          pageName: artifact.name,
          pageDefinition,
          dataStructure,
          ...(application.topUnit ? { topUnit: application.topUnit } : {}),
          ...(application.appName ? { appName: application.appName } : {}),
        },
      });
    }
    if (artifact.input.fileType === 'api') {
      const gatewayDocument = artifact.input.content as unknown as LocodeGatewayDocument;
      return await this.client.request('/dde/info/draft', {
        method,
        body: {
          optApiId: artifact.fileId,
          applicationId: this.applicationId,
          moduleId: artifact.moduleId,
          optName: artifact.name,
          dataOptDescJson: gatewayDocumentToBackendFlow(gatewayDocument),
          schemaProps: buildGatewaySchemaProps(gatewayDocument),
          extProps: buildGatewayExtProps(gatewayDocument),
          routeUrl: getGatewayRouteUrl(gatewayDocument),
          taskType: gatewayDocument.meta?.taskType ?? 'G',
          taskCron: gatewayDocument.meta?.taskCron,
          requestBodyType: gatewayDocument.meta?.requestBodyType,
          optDesc: gatewayDocument.meta?.optDesc,
          exitWhenError: gatewayDocument.meta?.exitWhenError,
          logLevel: gatewayDocument.meta?.logLevel,
          apiTag: gatewayDocument.meta?.apiTag,
          fakeData: gatewayDocument.meta?.fakeData,
          ...(application.topUnit ? { topUnit: application.topUnit } : {}),
          ...(application.appName ? { appName: application.appName } : {}),
        },
      });
    }
    const flowDocument = artifact.input.content as unknown as LocodeFlowDocument;
    return await this.client.request('/flow/define/draft', {
      method,
      body: {
        flowCode: artifact.fileId,
        flowName: artifact.name,
        applicationId: this.applicationId,
        moduleId: artifact.moduleId,
        flowJsonDesc: flowDocumentToBackendFormat(flowDocument),
        ...extractFlowAttrs(flowDocument),
        ...(application.topUnit ? { topUnit: application.topUnit } : {}),
        ...(application.appName ? { appName: application.appName } : {}),
      },
    });
  }

  private async publishArtifact(artifact: StagedArtifact): Promise<unknown> {
    if (artifact.input.fileType === 'page' || artifact.input.fileType === 'mobile') {
      return await this.client.request(`/page/info/publish/${artifact.fileId}`, {
        method: 'POST',
      });
    }
    if (artifact.input.fileType === 'api') {
      return await this.client.request(`/dde/info/publish/${artifact.fileId}`, {
        method: 'POST',
      });
    }
    return await this.client.request(`/flow/define/publish/${artifact.fileId}`, {
      method: 'POST',
    });
  }

  private async syncSharedFileTreeManifest(
    artifacts: Array<{ artifact: StagedArtifact; result: unknown }>,
    application: LocodeApplicationInfo,
  ): Promise<void> {
    if (artifacts.length === 0) return;

    const storageState = await this.readSharedFileTreeManifest(application);
    let manifest = storageState.manifest;
    const now = Date.now();
    const touchedIds = new Set(artifacts.map(({ artifact }) => artifact.fileId));
    manifest = {
      ...manifest,
      tombstones: manifest.tombstones.filter(
        (tombstone) =>
          !touchedIds.has(tombstone.id) &&
          !(tombstone.remoteId && touchedIds.has(tombstone.remoteId)),
      ),
    };

    for (const { artifact, result } of artifacts) {
      const pathInfo = resolveArtifactPathInfo(artifact);
      const directoryResult = ensureManifestDirectories(manifest.nodes, pathInfo.directories, now);
      const existingFile = directoryResult.nodes.find(
        (node): node is SharedFileTreeFileNode =>
          node.type === 'file' &&
          (node.id === artifact.fileId || node.remoteId === artifact.fileId),
      );
      const lastUpdateTime = isRecord(result) ? firstString(result, ['lastUpdateTime']) : undefined;
      const remoteUpdatedAt = normalizeTimestamp(lastUpdateTime);
      const fileNode: SharedFileTreeFileNode = {
        id: artifact.fileId,
        type: 'file',
        fileType: artifact.input.fileType,
        name: pathInfo.fileName,
        parentId: directoryResult.parentId,
        remoteId: artifact.fileId,
        remoteModuleId: storageModuleId(this.applicationId, artifact.input.fileType),
        createdAt: existingFile?.createdAt ?? now,
        updatedAt: now,
        ...(existingFile?.sortOrder !== undefined ? { sortOrder: existingFile.sortOrder } : {}),
        ...(lastUpdateTime ? { lastUpdateTime } : {}),
        ...(remoteUpdatedAt !== undefined ? { remoteUpdatedAt } : {}),
      };
      manifest = {
        ...manifest,
        nodes: [
          ...directoryResult.nodes.filter(
            (node) =>
              !(
                node.type === 'file' &&
                (node.id === artifact.fileId || node.remoteId === artifact.fileId)
              ),
          ),
          fileNode,
        ],
      };
      manifest = {
        ...manifest,
        nodes: pruneEmptyDirectories(manifest.nodes),
      };
    }

    const updatedBy = firstString(application.raw, ['lastUpdator', 'creator']);
    await this.writeSharedFileTreeManifest({
      ...manifest,
      updatedAt: new Date().toISOString(),
      ...(updatedBy ? { updatedBy } : {}),
    });
  }

  private async readSharedFileTreeManifest(
    application: LocodeApplicationInfo,
  ): Promise<SharedFileTreeStorageState> {
    const fileModuleId = getLocodeFileModuleId(this.applicationId);
    const tableDesign = await this.client
      .request<unknown>(`/app/module/tableDesign/${fileModuleId}`)
      .catch(() => undefined);
    const tableState = extractSharedFileTreeManifestFromTableDesign(
      tableDesign,
      this.applicationId,
    );
    if (tableState.exists) return tableState;

    const moduleInfo = await this.client
      .request<unknown>(`/app/module/${fileModuleId}`)
      .catch(() => undefined);
    const moduleConfig = isRecord(moduleInfo)
      ? parseOptionalJsonObject(moduleInfo.moduleConfig)
      : undefined;
    const locodeIde = parseOptionalJsonObject(moduleConfig?.locodeIde);
    const legacyState = normalizeSharedFileTreeManifestState(
      locodeIde?.fileTree,
      this.applicationId,
    );
    if (legacyState.exists) return legacyState;

    const updatedBy = firstString(application.raw, ['lastUpdator', 'creator']);
    return {
      exists: false,
      manifest: {
        version: 1,
        applicationId: this.applicationId,
        updatedAt: new Date().toISOString(),
        ...(updatedBy ? { updatedBy } : {}),
        nodes: [],
        tombstones: [],
      },
    };
  }

  private async writeSharedFileTreeManifest(manifest: SharedFileTreeManifest): Promise<void> {
    const fileModuleId = getLocodeFileModuleId(this.applicationId);
    const tableDesign: Record<string, unknown> = await this.readFileModuleTableDesign().catch(
      (): Record<string, unknown> => ({}),
    );
    const locodeIde = parseOptionalJsonObject(tableDesign.locodeIde) ?? {};
    await this.client.request(`/app/module/tableDesign/${fileModuleId}`, {
      method: 'PUT',
      body: {
        ...tableDesign,
        locodeIde: {
          ...locodeIde,
          fileTree: manifest,
        },
      },
    });
  }

  private async writeMcpHeartbeat(input: {
    source?: string;
    lastToolName?: string;
  }): Promise<void> {
    const fileModuleId = getLocodeFileModuleId(this.applicationId);
    const tableDesign: Record<string, unknown> = await this.readFileModuleTableDesign().catch(
      (): Record<string, unknown> => ({}),
    );
    const locodeIde = parseOptionalJsonObject(tableDesign.locodeIde) ?? {};
    const existingConnections = normalizeMcpConnectionsState(locodeIde.mcpConnections);
    const existingClient = existingConnections.clients[this.mcpClientId];
    const now = new Date().toISOString();
    const lastToolName = normalizeString(input.lastToolName);
    const client: LocodeMcpConnectionClient = {
      clientName: this.mcpClientName,
      source: normalizeString(input.source) ?? 'stdio',
      lastSeenAt: now,
      ...(lastToolName
        ? { lastToolName, lastActivityAt: now }
        : {
            ...(existingClient?.lastToolName ? { lastToolName: existingClient.lastToolName } : {}),
            ...(existingClient?.lastActivityAt
              ? { lastActivityAt: existingClient.lastActivityAt }
              : {}),
          }),
    };
    const nextConnections: LocodeMcpConnectionsState = {
      version: 1,
      updatedAt: now,
      clients: {
        ...existingConnections.clients,
        [this.mcpClientId]: client,
      },
    };
    await this.client.request(`/app/module/tableDesign/${fileModuleId}`, {
      method: 'PUT',
      body: {
        ...tableDesign,
        locodeIde: {
          ...locodeIde,
          mcpConnections: nextConnections,
        },
      },
    });
  }

  private async writeMcpStatus(input: { source?: string; lastToolName?: string }): Promise<void> {
    if (!this.mcpStatusUrl) {
      return;
    }
    const now = new Date().toISOString();
    const lastToolName = normalizeString(input.lastToolName);
    try {
      await (this.options.fetchImpl ?? fetch)(this.mcpStatusUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          applicationId: this.applicationId,
          clientId: this.mcpClientId,
          clientName: this.mcpClientName,
          source: normalizeString(input.source) ?? 'stdio',
          connected: true,
          active: Boolean(lastToolName),
          lastSeenAt: now,
          ...(lastToolName
            ? {
                lastToolName,
                lastActivityAt: now,
              }
            : {}),
        }),
      });
    } catch {
      // Status reporting is best effort. Existing MCP tools must keep working offline.
    }
  }

  private async readFileModuleTableDesign(): Promise<Record<string, unknown>> {
    const fileModuleId = getLocodeFileModuleId(this.applicationId);
    const payload = await this.client.request<unknown>(`/app/module/tableDesign/${fileModuleId}`);
    return parseOptionalJsonObject(payload) ?? {};
  }
}

export function createLocodeArtifactServiceFromEnv(env = process.env): LocodeArtifactService {
  const applicationId = normalizeString(env.LOCODE_APPLICATION_ID);
  if (!applicationId) throw new Error('LOCODE_APPLICATION_ID is required.');
  return new LocodeArtifactService({
    applicationId,
    baseUrl: normalizeString(env.LOCODE_BASE_URL),
    apiPrefix: normalizeString(env.LOCODE_API_PREFIX),
    authToken: normalizeString(env.LOCODE_AUTH_TOKEN),
    debug: {
      enabled: isTruthyEnv(env.LOCODE_MCP_DEBUG),
      logFile: normalizeString(env.LOCODE_MCP_LOG_FILE),
    },
    mcpClientName: normalizeString(env.LOCODE_MCP_CLIENT_NAME),
    mcpStatusUrl: normalizeString(env.LOCODE_MCP_STATUS_URL),
  });
}

function validateArtifactInput(
  artifact: LocodeArtifactInput,
  artifactIndex: number,
): LocodeArtifactValidationIssue[] {
  const issues: LocodeArtifactValidationIssue[] = [];
  if (!['page', 'mobile', 'api', 'flow'].includes(artifact.fileType)) {
    issues.push({
      artifactIndex,
      severity: 'error',
      message: 'fileType must be page, mobile, api, or flow.',
    });
  }
  if (!isRecord(artifact.content)) {
    issues.push({ artifactIndex, severity: 'error', message: 'content must be a JSON object.' });
    return issues;
  }
  const id = artifactIdFromContent(artifact);
  const name = artifactNameFromContent(artifact) ?? artifact.name;
  if (!id && !artifact.fileId) {
    issues.push({
      artifactIndex,
      severity: 'error',
      message: 'artifact content.id or fileId is required.',
    });
  }
  if (!name) {
    issues.push({
      artifactIndex,
      severity: 'error',
      message: 'artifact name or content.name is required.',
    });
  }
  if (artifact.fileType === 'api' && artifact.content.type !== 'api-gateway') {
    issues.push({
      artifactIndex,
      severity: 'error',
      message: 'api artifact content.type must be api-gateway.',
    });
  }
  if (artifact.fileType === 'flow' && !isFlowDocumentSchema(artifact.content)) {
    issues.push({
      artifactIndex,
      severity: 'error',
      message: 'flow artifact must be a workflow-flow document.',
    });
  }
  if (
    (artifact.fileType === 'page' || artifact.fileType === 'mobile') &&
    !isRecord(artifact.content.body)
  ) {
    issues.push({
      artifactIndex,
      severity: 'error',
      message: 'page/mobile artifact content.body is required.',
    });
  }
  return issues;
}

function normalizeModuleInfo(value: unknown): LocodeModuleInfo | null {
  if (!isRecord(value)) return null;
  const moduleId = firstString(value, ['moduleId']);
  const applicationId = firstString(value, ['applicationId']);
  const moduleName = firstString(value, ['moduleName']);
  if (!moduleId || !applicationId || !moduleName) return null;
  return {
    moduleId,
    applicationId,
    moduleName,
    ...(firstString(value, ['preModuleId'])
      ? { preModuleId: firstString(value, ['preModuleId']) }
      : {}),
    ...(firstString(value, ['moduleType'])
      ? { moduleType: firstString(value, ['moduleType']) }
      : {}),
    ...(firstNumber(value, ['orderInd']) !== undefined
      ? { orderInd: firstNumber(value, ['orderInd']) }
      : {}),
    ...(firstString(value, ['topUnit']) ? { topUnit: firstString(value, ['topUnit']) } : {}),
    raw: value,
  };
}

function normalizePageRef(
  value: Record<string, unknown>,
  module: LocodeModuleInfo,
  options: {
    displayPathMap: Map<string, string>;
    pageModuleNameByPageId: Map<string, string>;
  },
): LocodeArtifactRef | null {
  const fileId = firstString(value, ['pageId']);
  const name = firstString(value, ['pageName']);
  if (!fileId || !name) return null;
  const path = resolveArtifactRefDisplayPath({
    fileId,
    fileType: 'page',
    name,
    fallbackPath: `${module.moduleName}/${name}.page.json`,
    displayPathMap: options.displayPathMap,
    defaultDirectory: options.pageModuleNameByPageId.get(fileId),
  });
  return {
    fileId,
    fileType: 'page',
    name,
    moduleId: module.moduleId,
    path,
    raw: value,
  };
}

function normalizeApiRef(
  value: Record<string, unknown>,
  module: LocodeModuleInfo,
  options: { displayPathMap: Map<string, string> },
): LocodeArtifactRef | null {
  const fileId = firstString(value, ['optApiId']);
  const name = firstString(value, ['optName']);
  if (!fileId || !name) return null;
  const path = resolveArtifactRefDisplayPath({
    fileId,
    fileType: 'api',
    name,
    fallbackPath: `${module.moduleName}/${name}.api.json`,
    displayPathMap: options.displayPathMap,
  });
  return {
    fileId,
    fileType: 'api',
    name,
    moduleId: module.moduleId,
    path,
    ...(firstString(value, ['routeUrl']) ? { routeUrl: firstString(value, ['routeUrl']) } : {}),
    raw: value,
  };
}

function normalizeFlowRef(
  value: Record<string, unknown>,
  module: LocodeModuleInfo,
  options: { displayPathMap: Map<string, string> },
): LocodeArtifactRef | null {
  const fileId = firstString(value, ['flowCode']);
  const name = firstString(value, ['flowName']);
  if (!fileId || !name) return null;
  const path = resolveArtifactRefDisplayPath({
    fileId,
    fileType: 'flow',
    name,
    fallbackPath: `${module.moduleName}/${name}.flow.json`,
    displayPathMap: options.displayPathMap,
  });
  return {
    fileId,
    fileType: 'flow',
    name,
    moduleId: module.moduleId,
    path,
    raw: value,
  };
}

const INTERNAL_DISPLAY_ROOT_NAMES = new Set([
  '内部文件模块（勿删）',
  '内部流程模块（勿删）',
  '内部资源模块（勿删）',
]);

function buildPageModuleNameByPageId(modules: LocodeModuleInfo[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const module of modules) {
    const pageCode = firstString(module.raw, ['pageCode']);
    if (!pageCode || INTERNAL_DISPLAY_ROOT_NAMES.has(module.moduleName)) continue;
    map.set(pageCode, module.moduleName);
  }
  return map;
}

function buildSharedFileTreeDisplayPathMap(nodes: SharedFileTreeNode[]): Map<string, string> {
  const directories = new Map<string, SharedFileTreeDirectoryNode>();
  for (const node of nodes) {
    if (node.type === 'directory') directories.set(node.id, node);
  }

  const map = new Map<string, string>();
  for (const node of nodes) {
    if (node.type !== 'file') continue;
    const parts = [...directoryNamesFor(node.parentId, directories), node.name];
    const normalized = normalizeArtifactDisplayPath(parts.join('/'));
    if (!normalized?.path) continue;
    map.set(artifactKey(node.fileType, node.remoteId), normalized.path);
    map.set(artifactKey(node.fileType, node.id), normalized.path);
  }
  return map;
}

function directoryNamesFor(
  parentId: string | null,
  directories: Map<string, SharedFileTreeDirectoryNode>,
): string[] {
  const parts: string[] = [];
  const seen = new Set<string>();
  let currentId = parentId;
  while (currentId) {
    if (seen.has(currentId)) break;
    seen.add(currentId);
    const directory = directories.get(currentId);
    if (!directory) break;
    parts.unshift(directory.name);
    currentId = directory.parentId;
  }
  return parts;
}

function resolveArtifactRefDisplayPath(options: {
  fileId: string;
  fileType: LocodeArtifactType;
  name: string;
  fallbackPath: string;
  displayPathMap: Map<string, string>;
  defaultDirectory?: string;
}): string {
  const mapped = options.displayPathMap.get(artifactKey(options.fileType, options.fileId));
  const normalizedMapped = normalizeArtifactDisplayPath(mapped);
  if (normalizedMapped?.path && !shouldUseDefaultDirectory(normalizedMapped)) {
    return normalizedMapped.path;
  }

  const normalizedFallback = normalizeArtifactDisplayPath(options.fallbackPath);
  if (options.defaultDirectory && shouldUseDefaultDirectory(normalizedFallback)) {
    return `${options.defaultDirectory}/${artifactFileName(options.name, options.fileType)}`;
  }
  return (
    normalizedMapped?.path ??
    normalizedFallback?.path ??
    artifactFileName(options.name, options.fileType)
  );
}

function resolveStagedArtifactDisplayPath(
  artifact: Pick<StagedArtifact, 'input' | 'fileId' | 'name'>,
  modules: LocodeModuleInfo[] | undefined,
): string | undefined {
  const normalizedInputPath = normalizeArtifactDisplayPath(artifact.input.path);
  if (normalizedInputPath?.path && !shouldUseDefaultDirectory(normalizedInputPath)) {
    return normalizedInputPath.path;
  }

  const moduleDirectory = moduleDisplayNameForId(modules, artifact.input.moduleId);
  if (moduleDirectory) {
    return `${moduleDirectory}/${artifactFileName(artifact.name, artifact.input.fileType)}`;
  }

  if (artifact.input.fileType === 'page' || artifact.input.fileType === 'mobile') {
    const pageModuleDirectory = buildPageModuleNameByPageId(modules ?? []).get(artifact.fileId);
    if (pageModuleDirectory) {
      return `${pageModuleDirectory}/${artifactFileName(artifact.name, artifact.input.fileType)}`;
    }
  }

  return normalizedInputPath?.path;
}

function moduleDisplayNameForId(
  modules: LocodeModuleInfo[] | undefined,
  moduleId: unknown,
): string | undefined {
  const normalizedModuleId = normalizeString(moduleId);
  if (!normalizedModuleId) return undefined;
  const module = modules?.find((item) => item.moduleId === normalizedModuleId);
  if (!module || INTERNAL_DISPLAY_ROOT_NAMES.has(module.moduleName)) return undefined;
  return module.moduleName;
}

function normalizeArtifactDisplayPath(
  path: string | undefined,
): { path: string; strippedInternalRoot: boolean } | undefined {
  const normalized = normalizeString(path)
    ?.replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
  if (!normalized) return undefined;
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0) return undefined;
  const strippedInternalRoot = INTERNAL_DISPLAY_ROOT_NAMES.has(parts[0] ?? '');
  if (strippedInternalRoot) parts.shift();
  if (parts.length === 0) return undefined;
  return { path: parts.join('/'), strippedInternalRoot };
}

function shouldUseDefaultDirectory(
  normalizedPath: { path: string; strippedInternalRoot: boolean } | undefined,
): boolean {
  if (!normalizedPath?.path) return true;
  const hasDirectory = normalizedPath.path.split('/').filter(Boolean).length > 1;
  return normalizedPath.strippedInternalRoot || !hasDirectory;
}

function artifactFileName(name: string, fileType: LocodeArtifactType): string {
  return `${name}.${fileType}.json`;
}

function extractTotalRows(payload: unknown): number | undefined {
  if (!isRecord(payload)) return undefined;
  const pageDesc = isRecord(payload.pageDesc) ? payload.pageDesc : undefined;
  return (
    firstNumber(payload, ['totalRows', 'total', 'count']) ??
    firstNumber(pageDesc, ['totalRows', 'total', 'count'])
  );
}

function artifactIdFromContent(artifact: LocodeArtifactInput): string | undefined {
  return firstString(artifact.content, ['id']);
}

function artifactNameFromContent(artifact: LocodeArtifactInput): string | undefined {
  if (artifact.fileType === 'flow') {
    const attrs = isRecord(artifact.content.attrs) ? artifact.content.attrs : undefined;
    return firstString(artifact.content, ['name']) ?? firstString(attrs, ['flowName']);
  }
  return firstString(artifact.content, ['name']);
}

function nameFromPath(path: string | undefined): string | undefined {
  return basename(path)
    ?.replace(/\.(?:page|mobile|api|flow)\.json$/i, '')
    .replace(/\.json$/i, '');
}

function storageModuleId(applicationId: string, fileType: LocodeArtifactType): string {
  return fileType === 'flow'
    ? getLocodeFlowModuleId(applicationId)
    : getLocodeFileModuleId(applicationId);
}

function artifactKey(fileType: LocodeArtifactType, fileId: string): string {
  return `${fileType}:${fileId}`;
}

function extractSharedFileTreeManifestFromTableDesign(
  tableDesign: unknown,
  applicationId: string,
): SharedFileTreeStorageState {
  const tableDesignPayload = parseOptionalJsonObject(tableDesign) ?? {};
  const locodeIde = parseOptionalJsonObject(tableDesignPayload.locodeIde) ?? {};
  return normalizeSharedFileTreeManifestState(locodeIde.fileTree, applicationId);
}

function normalizeSharedFileTreeManifestState(
  value: unknown,
  applicationId: string,
): SharedFileTreeStorageState {
  const raw = parseOptionalJsonObject(value);
  if (!raw) {
    return {
      exists: false,
      manifest: {
        version: 1,
        applicationId,
        updatedAt: new Date().toISOString(),
        nodes: [],
        tombstones: [],
      },
    };
  }
  return {
    exists: true,
    manifest: {
      version: 1,
      applicationId: firstString(raw, ['applicationId']) ?? applicationId,
      updatedAt: firstString(raw, ['updatedAt']) ?? new Date().toISOString(),
      ...(firstString(raw, ['updatedBy']) ? { updatedBy: firstString(raw, ['updatedBy']) } : {}),
      nodes: Array.isArray(raw.nodes) ? raw.nodes.flatMap(normalizeSharedFileTreeNode) : [],
      tombstones: Array.isArray(raw.tombstones)
        ? raw.tombstones.flatMap(normalizeSharedFileTreeTombstone)
        : [],
    },
  };
}

function normalizeMcpConnectionsState(value: unknown): LocodeMcpConnectionsState {
  const raw = parseOptionalJsonObject(value);
  const clients: Record<string, LocodeMcpConnectionClient> = {};
  const rawClients = parseOptionalJsonObject(raw?.clients);
  if (rawClients) {
    for (const [clientId, rawClient] of Object.entries(rawClients)) {
      const client = normalizeMcpConnectionClient(rawClient);
      if (client) {
        clients[clientId] = client;
      }
    }
  }
  return {
    version: 1,
    updatedAt: firstString(raw, ['updatedAt']) ?? new Date().toISOString(),
    clients,
  };
}

function normalizeMcpConnectionClient(value: unknown): LocodeMcpConnectionClient | undefined {
  const raw = parseOptionalJsonObject(value);
  const lastSeenAt = firstString(raw, ['lastSeenAt']);
  if (!lastSeenAt) return undefined;
  return {
    clientName: firstString(raw, ['clientName']) ?? 'Codex',
    source: firstString(raw, ['source']) ?? 'stdio',
    lastSeenAt,
    ...(firstString(raw, ['lastToolName'])
      ? { lastToolName: firstString(raw, ['lastToolName']) }
      : {}),
    ...(firstString(raw, ['lastActivityAt'])
      ? { lastActivityAt: firstString(raw, ['lastActivityAt']) }
      : {}),
  };
}

function normalizeSharedFileTreeNode(value: unknown): SharedFileTreeNode[] {
  if (!isRecord(value)) return [];
  const id = firstString(value, ['id']);
  const name = firstString(value, ['name']);
  if (!id || !name) return [];
  const parentId = normalizeParentId(value.parentId);
  const createdAt = normalizeTimestamp(value.createdAt) ?? Date.now();
  const updatedAt = normalizeTimestamp(value.updatedAt) ?? createdAt;
  const sortOrder = firstNumber(value, ['sortOrder']);
  if (value.type === 'directory') {
    return [
      {
        id,
        type: 'directory',
        name,
        parentId,
        createdAt,
        updatedAt,
        ...(sortOrder !== undefined ? { sortOrder } : {}),
      },
    ];
  }
  const fileType = firstString(value, ['fileType']);
  if (value.type !== 'file' || !isArtifactFileType(fileType)) return [];
  const remoteId = firstString(value, ['remoteId']) ?? id;
  const remoteModuleId = firstString(value, ['remoteModuleId']) ?? '';
  const lastUpdateTime = firstString(value, ['lastUpdateTime']);
  const remoteUpdatedAt = normalizeTimestamp(value.remoteUpdatedAt);
  return [
    {
      id,
      type: 'file',
      fileType,
      name,
      parentId,
      remoteId,
      remoteModuleId,
      createdAt,
      updatedAt,
      ...(sortOrder !== undefined ? { sortOrder } : {}),
      ...(lastUpdateTime ? { lastUpdateTime } : {}),
      ...(remoteUpdatedAt !== undefined ? { remoteUpdatedAt } : {}),
    },
  ];
}

function normalizeSharedFileTreeTombstone(value: unknown): SharedFileTreeTombstone[] {
  if (!isRecord(value)) return [];
  const id = firstString(value, ['id']);
  const deletedAt = firstString(value, ['deletedAt']);
  if (!id || !deletedAt) return [];
  const remoteId = firstString(value, ['remoteId']);
  const fileType = firstString(value, ['fileType']);
  const deletedBy = firstString(value, ['deletedBy']);
  return [
    {
      id,
      ...(remoteId ? { remoteId } : {}),
      ...(isArtifactFileType(fileType) ? { fileType } : {}),
      deletedAt,
      ...(deletedBy ? { deletedBy } : {}),
    },
  ];
}

function isArtifactFileType(value: unknown): value is LocodeArtifactType {
  return value === 'page' || value === 'mobile' || value === 'api' || value === 'flow';
}

function normalizeParentId(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function normalizeTimestamp(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric;
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function resolveArtifactPathInfo(artifact: StagedArtifact): {
  directories: string[];
  fileName: string;
} {
  const normalizedPath = artifact.path?.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!normalizedPath) return { directories: [], fileName: artifact.name };
  const parts = normalizedPath.split('/').filter(Boolean);
  if (parts.length === 0) return { directories: [], fileName: artifact.name };
  return {
    directories: parts.slice(0, -1),
    fileName: artifact.name || nameFromPath(parts.at(-1)) || parts.at(-1) || artifact.fileId,
  };
}

function ensureManifestDirectories(
  nodes: SharedFileTreeNode[],
  directories: string[],
  now: number,
): { nodes: SharedFileTreeNode[]; parentId: string | null } {
  let nextNodes = [...nodes];
  let parentId: string | null = null;
  const pathParts: string[] = [];
  for (const directoryName of directories) {
    pathParts.push(directoryName);
    const existing = nextNodes.find(
      (node): node is SharedFileTreeDirectoryNode =>
        node.type === 'directory' && node.name === directoryName && node.parentId === parentId,
    );
    if (existing) {
      parentId = existing.id;
      continue;
    }
    const directoryNode: SharedFileTreeDirectoryNode = {
      id: directoryIdFor(pathParts),
      type: 'directory',
      name: directoryName,
      parentId,
      createdAt: now,
      updatedAt: now,
    };
    nextNodes = [...nextNodes, directoryNode];
    parentId = directoryNode.id;
  }
  return { nodes: nextNodes, parentId };
}

function pruneEmptyDirectories(nodes: SharedFileTreeNode[]): SharedFileTreeNode[] {
  let nextNodes = [...nodes];
  while (true) {
    const referencedParentIds = new Set(
      nextNodes
        .map((node) => node.parentId)
        .filter((parentId): parentId is string => Boolean(parentId)),
    );
    const prunedNodes = nextNodes.filter((node) => {
      if (node.type !== 'directory') return true;
      return referencedParentIds.has(node.id);
    });
    if (prunedNodes.length === nextNodes.length) return nextNodes;
    nextNodes = prunedNodes;
  }
}

function directoryIdFor(pathParts: string[]): string {
  return `dir_${hashString(pathParts.join('/'))}`;
}

function hashString(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function stageSummary(
  item: StagedArtifact,
  artifactIndex: number,
): LocodeStageResult['artifacts'][number] {
  return {
    artifactIndex,
    fileType: item.input.fileType,
    fileId: item.fileId,
    name: item.name,
    moduleId: item.moduleId,
    operation: item.operation,
    ...(item.path ? { path: item.path } : {}),
  };
}

function createShortId(): string {
  return Math.random().toString(16).slice(2, 10).padEnd(8, '0').slice(0, 8);
}
