import type { PageSchema } from '@shenbi/schema';
import {
  LocodeBackendClient,
  resolveLocodeFetch,
  type LocodeBackendClientOptions,
} from './client.js';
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
import { LocodeDatabaseService } from './databaseService.js';
import { LocodeFlowRuntimeService } from './flowRuntimeService.js';
import { LocodeGatewayRuntimeService } from './gatewayRuntimeService.js';
import { LocodeMenuService } from './menuService.js';
import {
  mergeLocodePageDraftToSchema,
  normalizeLocodePageSchema,
  splitPageSchemaForDraft,
} from './pageDraft.js';
import {
  buildReactPageDraftPageDefinition,
  extractReactPageSourceFromDraft,
  isReactPageDraft,
  REACT_PAGE_CODE_USE_CASES,
  REACT_PAGE_FILE_TYPE,
  type ReactPageCodeUseCase,
  validateReactPageSource,
} from './reactPageSource.js';
import type {
  LocodeApplicationInfo,
  LocodeArtifactInput,
  LocodeArtifactRef,
  LocodeArtifactType,
  LocodeArtifactValidationIssue,
  LocodeArtifactValidationResult,
  LocodeCommitResult,
  LocodeFileOperation,
  LocodeFileOperationCommitResult,
  LocodeFileOperationIssue,
  LocodeFileOperationPreview,
  LocodeFileOperationStageResult,
  LocodeFileOperationValidationResult,
  LocodeFileSearchInput,
  LocodeFileSearchResult,
  LocodeFileTreeNode,
  LocodeFileTreeResult,
  LocodeArtifactDiffInput,
  LocodeArtifactDiffResult,
  LocodeDatabaseDeleteTableRowsInput,
  LocodeDatabaseInsertTableRowsInput,
  LocodeDatabaseReadContextInput,
  LocodeDatabaseReadContextResult,
  LocodeDatabaseReadTableDataInput,
  LocodeDatabaseReadTableDataResult,
  LocodeDatabaseResourceListResult,
  LocodeDatabaseSeedMockDataInput,
  LocodeDatabaseUpdateTableRowsInput,
  LocodeDatabaseWriteResult,
  LocodeFlowGetInstanceGraphInput,
  LocodeFlowGetInstanceGraphResult,
  LocodeFlowListInstancesInput,
  LocodeFlowListInstancesResult,
  LocodeFlowListLogsInput,
  LocodeFlowListLogsResult,
  LocodeGatewayRunInput,
  LocodeGatewayRunResult,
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

interface StagedFileOperationBatch {
  operations: LocodeFileOperation[];
  preview: LocodeFileOperationPreview[];
  plannedIds: Record<number, string[]>;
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
  statusScope?: string;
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
  mcpStatusScope?: string;
}

export class LocodeArtifactService {
  private readonly client: LocodeBackendClient;
  private readonly mcpClientId = createId('mcp-client');
  private readonly mcpClientName: string;
  private readonly mcpStatusUrl?: string;
  private readonly mcpStatusScope?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly stageStore = new Map<string, StagedArtifact[]>();
  private readonly fileOperationStageStore = new Map<string, StagedFileOperationBatch>();
  private readonly menuService: LocodeMenuService;
  private readonly databaseService: LocodeDatabaseService;
  private readonly flowRuntimeService: LocodeFlowRuntimeService;
  private readonly gatewayRuntimeService: LocodeGatewayRuntimeService;

  constructor(private readonly options: LocodeArtifactServiceOptions) {
    this.client = options.client ?? new LocodeBackendClient(options);
    this.mcpClientName = normalizeString(options.mcpClientName) ?? 'Codex';
    this.mcpStatusUrl = normalizeString(options.mcpStatusUrl);
    this.mcpStatusScope = normalizeString(options.mcpStatusScope);
    this.fetchImpl = resolveLocodeFetch(options.fetchImpl);
    this.menuService = new LocodeMenuService({
      applicationId: options.applicationId,
      client: this.client,
    });
    this.databaseService = new LocodeDatabaseService({
      applicationId: options.applicationId,
      client: this.client,
      getApplicationInfo: () => this.getApplicationInfo(),
    });
    this.flowRuntimeService = new LocodeFlowRuntimeService(this.client);
    this.gatewayRuntimeService = new LocodeGatewayRuntimeService(this.client);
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
  }): Promise<{ ref: LocodeArtifactRef; content?: Record<string, unknown>; source?: string }> {
    const ref = await this.resolveArtifactRef(input);
    if (ref.fileType === REACT_PAGE_FILE_TYPE) {
      const draft = await this.client.request<unknown>(`/page/info/draft/${ref.fileId}`);
      const source = isRecord(draft) ? extractReactPageSourceFromDraft(draft) : undefined;
      return {
        ref,
        source: source ?? '',
      };
    }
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
      const shouldPublish = artifact.input.fileType !== REACT_PAGE_FILE_TYPE;
      const publishResult = shouldPublish ? await this.publishArtifact(artifact) : undefined;
      syncedArtifacts.push({ artifact, result });
      committed.push({
        fileId: artifact.fileId,
        fileType: artifact.input.fileType,
        name: artifact.name,
        moduleId: artifact.moduleId,
        operation: artifact.operation,
        result,
        published: shouldPublish,
        publishResult,
      });
    }
    const fileTreeUpdatedAt = await this.syncSharedFileTreeManifest(syncedArtifacts, application);
    if (fileTreeUpdatedAt) {
      await this.writeMcpWorkspaceChange(fileTreeUpdatedAt);
    }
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

  async listFileTree(): Promise<LocodeFileTreeResult> {
    const application = await this.getApplicationInfo();
    const storageState = await this.readSharedFileTreeManifest(application);
    return buildLocodeFileTreeResult(application, storageState.manifest.nodes);
  }

  async validateFileOperations(
    operations: LocodeFileOperation[],
  ): Promise<LocodeFileOperationValidationResult> {
    const application = await this.getApplicationInfo();
    const storageState = await this.readSharedFileTreeManifest(application);
    return validateFileOperationBatch(storageState.manifest.nodes, operations, {});
  }

  async stageFileOperations(
    operations: LocodeFileOperation[],
  ): Promise<LocodeFileOperationStageResult> {
    const application = await this.getApplicationInfo();
    const storageState = await this.readSharedFileTreeManifest(application);
    const plannedIds = planFileOperationCopyIds(storageState.manifest.nodes, operations);
    const validation = validateFileOperationBatch(
      storageState.manifest.nodes,
      operations,
      plannedIds,
    );
    const preview = buildFileOperationPreview(storageState.manifest.nodes, operations, plannedIds);
    if (!validation.ok) {
      return { ...validation, preview };
    }
    const stageId = createId('locode-file-op-stage');
    this.fileOperationStageStore.set(stageId, {
      operations,
      preview,
      plannedIds,
    });
    return { ...validation, stageId, preview };
  }

  async commitFileOperationStage(stageId: string): Promise<LocodeFileOperationCommitResult> {
    const staged = this.fileOperationStageStore.get(stageId);
    if (!staged) throw new Error(`Unknown or expired Locode file operation stage: ${stageId}`);
    const application = await this.getApplicationInfo();
    await this.ensureInternalModules(application);
    const storageState = await this.readSharedFileTreeManifest(application);
    let nodes = [...storageState.manifest.nodes];
    const committed: LocodeFileOperationPreview[] = [];
    for (let index = 0; index < staged.operations.length; index += 1) {
      const operation = staged.operations[index]!;
      const validation = validateFileOperationBatch(nodes, [operation], {
        0: staged.plannedIds[index] ?? [],
      });
      if (!validation.ok) {
        const message = validation.issues.map((issue) => issue.message).join('; ');
        throw new Error(message || `Invalid file operation at index ${index}`);
      }
      const result = await this.applyFileOperation(nodes, operation, {
        application,
        operationIndex: index,
        plannedIds: staged.plannedIds[index] ?? [],
      });
      nodes = result.nodes;
      committed.push(result.preview);
    }
    const fileTreeUpdatedAt = new Date().toISOString();
    await this.writeSharedFileTreeManifest({
      ...storageState.manifest,
      nodes: pruneEmptyDirectories(nodes),
      updatedAt: fileTreeUpdatedAt,
      ...(firstString(application.raw, ['lastUpdator', 'creator'])
        ? { updatedBy: firstString(application.raw, ['lastUpdator', 'creator']) }
        : {}),
    });
    await this.writeMcpWorkspaceChange(fileTreeUpdatedAt);
    this.fileOperationStageStore.delete(stageId);
    return { stageId, committed };
  }

  async searchFiles(input: LocodeFileSearchInput = {}): Promise<LocodeFileSearchResult> {
    const context = await this.getContext();
    const query = normalizeString(input.query)?.toLowerCase();
    const limit = normalizePositiveLimit(input.limit, 50);
    const results = context.artifacts.filter((artifact) => {
      if (input.fileType && artifact.fileType !== input.fileType) return false;
      if (!query) return true;
      return [
        artifact.fileId,
        artifact.fileType,
        artifact.name,
        artifact.path,
        artifact.routeUrl,
        artifact.moduleId,
      ]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLowerCase().includes(query));
    });
    return {
      ...(query ? { query } : {}),
      ...(input.fileType ? { fileType: input.fileType } : {}),
      total: results.length,
      results: results.slice(0, limit),
    };
  }

  async diffArtifacts(input: LocodeArtifactDiffInput): Promise<LocodeArtifactDiffResult[]> {
    const artifacts = Array.isArray(input.artifacts) ? input.artifacts : [];
    return await Promise.all(
      artifacts.map(async (artifact, artifactIndex): Promise<LocodeArtifactDiffResult> => {
        const base = {
          artifactIndex,
          fileType: artifact.fileType,
          ...(artifact.fileId ? { fileId: artifact.fileId } : {}),
          ...(artifact.name ? { name: artifact.name } : {}),
          ...(artifact.path ? { path: artifact.path } : {}),
        };
        try {
          const current = await this.readFile({
            fileId: artifact.fileId,
            path: artifact.path,
            fileType: artifact.fileType,
          });
          const changes =
            artifact.fileType === REACT_PAGE_FILE_TYPE
              ? diffJson(current.source ?? '', artifact.source ?? '')
              : diffJson(current.content, artifact.content);
          return {
            ...base,
            operation: 'update',
            changed: changes.length > 0,
            changes,
          };
        } catch {
          const changes =
            artifact.fileType === REACT_PAGE_FILE_TYPE
              ? diffJson(undefined, artifact.source ?? '')
              : diffJson(undefined, artifact.content);
          return {
            ...base,
            operation: artifact.fileId || artifact.path ? 'unknown' : 'create',
            changed: changes.length > 0,
            changes,
          };
        }
      }),
    );
  }

  async listDatabaseResources(): Promise<LocodeDatabaseResourceListResult> {
    return await this.databaseService.listResources();
  }

  async readDatabaseContext(
    input: LocodeDatabaseReadContextInput = {},
  ): Promise<LocodeDatabaseReadContextResult> {
    return await this.databaseService.readContext(input);
  }

  async readDatabaseTableData(
    input: LocodeDatabaseReadTableDataInput,
  ): Promise<LocodeDatabaseReadTableDataResult> {
    return await this.databaseService.readTableData(input);
  }

  async insertDatabaseTableRows(
    input: LocodeDatabaseInsertTableRowsInput,
  ): Promise<LocodeDatabaseWriteResult> {
    return await this.databaseService.insertTableRows(input);
  }

  async updateDatabaseTableRows(
    input: LocodeDatabaseUpdateTableRowsInput,
  ): Promise<LocodeDatabaseWriteResult> {
    return await this.databaseService.updateTableRows(input);
  }

  async deleteDatabaseTableRows(
    input: LocodeDatabaseDeleteTableRowsInput,
  ): Promise<LocodeDatabaseWriteResult> {
    return await this.databaseService.deleteTableRows(input);
  }

  async seedDatabaseMockData(
    input: LocodeDatabaseSeedMockDataInput,
  ): Promise<LocodeDatabaseWriteResult> {
    return await this.databaseService.seedMockData(input);
  }

  async runGateway(input: LocodeGatewayRunInput): Promise<LocodeGatewayRunResult> {
    return await this.gatewayRuntimeService.run(input);
  }

  async listFlowInstances(
    input: LocodeFlowListInstancesInput = {},
  ): Promise<LocodeFlowListInstancesResult> {
    return await this.flowRuntimeService.listInstances(input);
  }

  async getFlowInstanceGraph(
    input: LocodeFlowGetInstanceGraphInput,
  ): Promise<LocodeFlowGetInstanceGraphResult> {
    return await this.flowRuntimeService.getInstanceGraph(input);
  }

  async listFlowLogs(input: LocodeFlowListLogsInput): Promise<LocodeFlowListLogsResult> {
    return await this.flowRuntimeService.listLogs(input);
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
    if (artifact.input.fileType === REACT_PAGE_FILE_TYPE) {
      return await this.client.request('/page/info/draft', {
        method,
        body: {
          pageId: artifact.fileId,
          applicationId: this.applicationId,
          moduleId: artifact.moduleId,
          pageName: artifact.name,
          pageDefinition: buildReactPageDraftPageDefinition(artifact.input.source ?? ''),
          dataStructure: {},
          ...(application.topUnit ? { topUnit: application.topUnit } : {}),
          ...(application.appName ? { appName: application.appName } : {}),
        },
      });
    }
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
    if (artifact.input.fileType === REACT_PAGE_FILE_TYPE) {
      return undefined;
    }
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

  private async applyFileOperation(
    nodes: SharedFileTreeNode[],
    operation: LocodeFileOperation,
    options: {
      application: LocodeApplicationInfo;
      operationIndex: number;
      plannedIds: string[];
    },
  ): Promise<{ nodes: SharedFileTreeNode[]; preview: LocodeFileOperationPreview }> {
    const now = Date.now();
    const source = resolveFileOperationNode(nodes, operation);
    if (!source) {
      throw new Error(`File tree node not found for operation ${options.operationIndex}`);
    }
    if (operation.action === 'rename') {
      const newName = normalizeString(operation.newName);
      if (!newName) throw new Error('newName is required for rename.');
      if (source.type === 'file') {
        await this.syncCopiedOrRenamedFileDraft(
          source,
          newName,
          source.remoteId,
          options.application,
          'update',
        );
      }
      const nextNodes = nodes.map((node) =>
        node.id === source.id
          ? {
              ...node,
              name: newName,
              updatedAt: now,
            }
          : node,
      );
      return {
        nodes: nextNodes,
        preview: {
          operationIndex: options.operationIndex,
          action: 'rename',
          nodeId: source.id,
          nodeName: source.name,
          newName,
        },
      };
    }

    if (operation.action === 'move') {
      const targetParent = resolveFileOperationTargetParent(nodes, operation);
      const nextNodes = nodes.map((node) =>
        node.id === source.id
          ? {
              ...node,
              parentId: targetParent?.id ?? null,
              updatedAt: now,
            }
          : node,
      );
      return {
        nodes: nextNodes,
        preview: {
          operationIndex: options.operationIndex,
          action: 'move',
          nodeId: source.id,
          nodeName: source.name,
          targetParentId: targetParent?.id ?? null,
          targetParentPath: targetParent ? buildSharedNodePath(targetParent, nodes) : '/',
        },
      };
    }

    const targetParent = resolveFileOperationTargetParent(nodes, operation);
    const copiedNodes = copySharedNodeSubtree(nodes, source, targetParent?.id ?? null, {
      now,
      plannedIds: options.plannedIds,
      newName: normalizeString(operation.newName),
    });
    for (const copiedNode of copiedNodes) {
      if (copiedNode.type !== 'file') continue;
      const sourceNode = nodes.find((node) => node.id === copiedNode.sourceId);
      if (!sourceNode || sourceNode.type !== 'file') continue;
      await this.syncCopiedOrRenamedFileDraft(
        sourceNode,
        copiedNode.name,
        copiedNode.remoteId,
        options.application,
        'create',
      );
    }
    const nextNodes = [
      ...nodes,
      ...copiedNodes.map((copiedNode) => {
        const { sourceId, ...node } = copiedNode;
        void sourceId;
        return node;
      }),
    ];
    return {
      nodes: nextNodes,
      preview: {
        operationIndex: options.operationIndex,
        action: 'copy',
        nodeId: source.id,
        nodeName: source.name,
        targetParentId: targetParent?.id ?? null,
        targetParentPath: targetParent ? buildSharedNodePath(targetParent, nodes) : '/',
        newName: copiedNodes[0]?.name,
        createdNodeIds: copiedNodes.map((node) => node.id),
      },
    };
  }

  private async syncCopiedOrRenamedFileDraft(
    source: SharedFileTreeFileNode,
    name: string,
    remoteId: string,
    application: LocodeApplicationInfo,
    operation: 'create' | 'update',
  ): Promise<void> {
    const read = await this.readFile({ fileId: source.remoteId, fileType: source.fileType });
    const copiedInput = normalizeCopiedFileOperationInput(read, source.fileType, remoteId, name);
    const staged: StagedArtifact = {
      input: {
        fileType: source.fileType,
        fileId: remoteId,
        name,
        ...copiedInput,
      },
      fileId: remoteId,
      name,
      moduleId: storageModuleId(this.applicationId, source.fileType),
      operation,
    };
    await this.writeArtifact(staged, application);
    await this.publishArtifact(staged);
  }

  private async syncSharedFileTreeManifest(
    artifacts: Array<{ artifact: StagedArtifact; result: unknown }>,
    application: LocodeApplicationInfo,
  ): Promise<string | undefined> {
    if (artifacts.length === 0) return undefined;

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
    const fileTreeUpdatedAt = new Date().toISOString();
    await this.writeSharedFileTreeManifest({
      ...manifest,
      updatedAt: fileTreeUpdatedAt,
      ...(updatedBy ? { updatedBy } : {}),
    });
    return fileTreeUpdatedAt;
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
      ...(this.mcpStatusScope ? { statusScope: this.mcpStatusScope } : {}),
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
      await this.fetchImpl(this.mcpStatusUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          applicationId: this.applicationId,
          ...(this.mcpStatusScope ? { statusScope: this.mcpStatusScope } : {}),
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

  private async writeMcpWorkspaceChange(fileTreeUpdatedAt: string): Promise<void> {
    if (!this.mcpStatusUrl) {
      return;
    }
    const now = new Date().toISOString();
    try {
      await this.fetchImpl(this.mcpStatusUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          applicationId: this.applicationId,
          ...(this.mcpStatusScope ? { statusScope: this.mcpStatusScope } : {}),
          clientId: this.mcpClientId,
          clientName: this.mcpClientName,
          source: 'stdio',
          connected: true,
          active: false,
          lastSeenAt: now,
          workspaceChange: {
            fileTreeUpdatedAt,
            reason: 'file-tree-manifest-updated',
          },
        }),
      });
    } catch {
      // Workspace change reporting is best effort; commit already persisted remotely.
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
    mcpStatusScope: normalizeString(env.LOCODE_MCP_STATUS_SCOPE),
  });
}

function normalizePositiveLimit(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  return fallback;
}

function diffJson(
  before: unknown,
  after: unknown,
  path = '$',
  changes: LocodeArtifactDiffResult['changes'] = [],
): LocodeArtifactDiffResult['changes'] {
  if (changes.length >= 200) return changes;
  if (Object.is(before, after)) return changes;
  if (isDiffContainer(before) && isDiffContainer(after)) {
    const beforeRecord = before as Record<string, unknown>;
    const afterRecord = after as Record<string, unknown>;
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of [...keys].sort()) {
      if (changes.length >= 200) break;
      const childPath =
        Array.isArray(after) || Array.isArray(before) ? `${path}[${key}]` : `${path}.${key}`;
      if (!Object.prototype.hasOwnProperty.call(beforeRecord, key)) {
        changes.push({ path: childPath, type: 'added', after: afterRecord[key] });
      } else if (!Object.prototype.hasOwnProperty.call(afterRecord, key)) {
        changes.push({ path: childPath, type: 'removed', before: beforeRecord[key] });
      } else {
        diffJson(beforeRecord[key], afterRecord[key], childPath, changes);
      }
    }
    return changes;
  }
  changes.push({
    path,
    type: before === undefined ? 'added' : after === undefined ? 'removed' : 'changed',
    ...(before !== undefined ? { before } : {}),
    ...(after !== undefined ? { after } : {}),
  });
  return changes;
}

function isDiffContainer(value: unknown): value is Record<string, unknown> | unknown[] {
  return value !== null && typeof value === 'object';
}

function validateArtifactInput(
  artifact: LocodeArtifactInput,
  artifactIndex: number,
): LocodeArtifactValidationIssue[] {
  const issues: LocodeArtifactValidationIssue[] = [];
  if (!isArtifactFileType(artifact.fileType)) {
    issues.push({
      artifactIndex,
      severity: 'error',
      message: 'fileType must be page, mobile, api, flow, or react-page.',
    });
  }
  if (artifact.fileType === REACT_PAGE_FILE_TYPE) {
    if (!REACT_PAGE_CODE_USE_CASES.has(artifact.codePageUseCase as ReactPageCodeUseCase)) {
      issues.push({
        artifactIndex,
        severity: 'error',
        message:
          'react-page requires codePageUseCase: explicit-user-confirmed or json-impractical.',
      });
    }
    if (!normalizeString(artifact.name) && !nameFromPath(artifact.path)) {
      issues.push({
        artifactIndex,
        severity: 'error',
        message: 'react-page artifact name or path is required.',
      });
    }
    if (typeof artifact.source !== 'string' || !artifact.source.trim()) {
      issues.push({
        artifactIndex,
        severity: 'error',
        message: 'react-page source must be a non-empty TSX string.',
      });
      return issues;
    }
    for (const message of validateReactPageSource(artifact.source)) {
      issues.push({ artifactIndex, severity: 'error', message });
    }
    return issues;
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
  const fileType: Extract<LocodeArtifactType, 'page' | 'react-page'> =
    isReactPageDraft(value) || options.displayPathMap.has(artifactKey(REACT_PAGE_FILE_TYPE, fileId))
      ? REACT_PAGE_FILE_TYPE
      : 'page';
  const path = resolveArtifactRefDisplayPath({
    fileId,
    fileType,
    name,
    fallbackPath: `${module.moduleName}/${artifactFileName(name, fileType)}`,
    displayPathMap: options.displayPathMap,
    defaultDirectory: options.pageModuleNameByPageId.get(fileId),
  });
  return {
    fileId,
    fileType,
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
  if (fileType === REACT_PAGE_FILE_TYPE) {
    return `${name}.page.tsx`;
  }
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
  if (!artifact.content) return undefined;
  return firstString(artifact.content, ['id']);
}

function artifactNameFromContent(artifact: LocodeArtifactInput): string | undefined {
  if (!artifact.content) return undefined;
  if (artifact.fileType === 'flow') {
    const attrs = isRecord(artifact.content.attrs) ? artifact.content.attrs : undefined;
    return firstString(artifact.content, ['name']) ?? firstString(attrs, ['flowName']);
  }
  return firstString(artifact.content, ['name']);
}

function nameFromPath(path: string | undefined): string | undefined {
  return basename(path)
    ?.replace(/\.page\.tsx$/i, '')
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
    ...(firstString(raw, ['statusScope'])
      ? { statusScope: firstString(raw, ['statusScope']) }
      : {}),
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
  return (
    value === 'page' ||
    value === 'mobile' ||
    value === 'api' ||
    value === 'flow' ||
    value === REACT_PAGE_FILE_TYPE
  );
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
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function buildLocodeFileTreeResult(
  application: LocodeApplicationInfo,
  nodes: SharedFileTreeNode[],
): LocodeFileTreeResult {
  const flatNodes = nodes.map((node) => sharedNodeToFileTreeNode(node, nodes));
  const byParent = new Map<string | null, LocodeFileTreeNode[]>();
  for (const node of flatNodes) {
    const parentId = node.parentId ?? null;
    if (!byParent.has(parentId)) byParent.set(parentId, []);
    byParent.get(parentId)!.push({ ...node, children: node.type === 'directory' ? [] : undefined });
  }
  for (const children of byParent.values()) {
    children.sort((left, right) =>
      left.type === right.type
        ? left.name.localeCompare(right.name)
        : left.type === 'directory'
          ? -1
          : 1,
    );
  }
  const attach = (node: LocodeFileTreeNode): LocodeFileTreeNode => {
    if (node.type !== 'directory') return node;
    return {
      ...node,
      children: (byParent.get(node.id) ?? []).map(attach),
    };
  };
  return {
    application,
    nodes: (byParent.get(null) ?? []).map(attach),
    flatNodes,
  };
}

function sharedNodeToFileTreeNode(
  node: SharedFileTreeNode,
  nodes: SharedFileTreeNode[],
): LocodeFileTreeNode {
  return {
    id: node.id,
    type: node.type,
    name: node.name,
    parentId: node.parentId,
    path: buildSharedNodePath(node, nodes),
    ...(node.type === 'file'
      ? {
          fileType: node.fileType,
          remoteId: node.remoteId,
        }
      : {}),
  };
}

function buildSharedNodePath(node: SharedFileTreeNode, nodes: SharedFileTreeNode[]): string {
  const directories = new Map(
    nodes
      .filter((item): item is SharedFileTreeDirectoryNode => item.type === 'directory')
      .map((item) => [item.id, item]),
  );
  const parts = [...directoryNamesFor(node.parentId, directories)];
  if (node.type === 'file') {
    parts.push(artifactFileName(node.name, node.fileType));
  } else {
    parts.push(node.name);
  }
  return `/${parts.filter(Boolean).join('/')}`;
}

function validateFileOperationBatch(
  nodes: SharedFileTreeNode[],
  operations: LocodeFileOperation[],
  plannedIds: Record<number, string[]>,
): LocodeFileOperationValidationResult {
  const issues: LocodeFileOperationIssue[] = [];
  if (operations.length === 0) {
    issues.push({ operationIndex: 0, severity: 'error', message: 'operations is required.' });
  }
  operations.forEach((operation, index) => {
    if (!['rename', 'move', 'copy'].includes(operation.action)) {
      issues.push({ operationIndex: index, severity: 'error', message: 'Unsupported action.' });
      return;
    }
    const source = resolveFileOperationNode(nodes, operation);
    if (!source) {
      issues.push({ operationIndex: index, severity: 'error', message: 'Source node not found.' });
      return;
    }
    if (operation.action === 'rename') {
      const newName = normalizeString(operation.newName);
      if (!newName) {
        issues.push({ operationIndex: index, severity: 'error', message: 'newName is required.' });
      } else if (hasSiblingName(nodes, source.parentId, newName, source.id)) {
        issues.push({
          operationIndex: index,
          severity: 'error',
          message: `Sibling name already exists: ${newName}`,
        });
      }
      return;
    }
    const targetIssue = getFileOperationTargetIssue(nodes, operation);
    if (targetIssue) {
      issues.push({ operationIndex: index, severity: 'error', message: targetIssue });
      return;
    }
    const targetParent = resolveFileOperationTargetParent(nodes, operation);
    const targetParentId = targetParent?.id ?? null;
    if (
      source.type === 'directory' &&
      isSharedNodeSelfOrDescendant(nodes, targetParentId, source.id)
    ) {
      issues.push({
        operationIndex: index,
        severity: 'error',
        message: 'Cannot move or copy a directory into itself or its descendants.',
      });
    }
    if (
      operation.action === 'move' &&
      hasSiblingName(nodes, targetParentId, source.name, source.id)
    ) {
      issues.push({
        operationIndex: index,
        severity: 'error',
        message: `Target directory already contains ${source.name}.`,
      });
    }
    if (operation.action === 'copy') {
      const newName = normalizeString(operation.newName);
      if (newName && hasSiblingName(nodes, targetParentId, newName)) {
        issues.push({
          operationIndex: index,
          severity: 'error',
          message: `Target directory already contains ${newName}.`,
        });
      }
      const subtree = collectSharedSubtree(nodes, source.id);
      if (
        (plannedIds[index] ?? []).length > 0 &&
        (plannedIds[index] ?? []).length !== subtree.length
      ) {
        issues.push({
          operationIndex: index,
          severity: 'error',
          message: 'Planned copy id count does not match subtree size.',
        });
      }
    }
  });
  return { ok: !issues.some((issue) => issue.severity === 'error'), issues };
}

function buildFileOperationPreview(
  nodes: SharedFileTreeNode[],
  operations: LocodeFileOperation[],
  plannedIds: Record<number, string[]>,
): LocodeFileOperationPreview[] {
  return operations.flatMap((operation, index) => {
    const source = resolveFileOperationNode(nodes, operation);
    if (!source) return [];
    const targetParent = resolveFileOperationTargetParent(nodes, operation);
    return [
      {
        operationIndex: index,
        action: operation.action,
        nodeId: source.id,
        nodeName: source.name,
        ...(operation.action !== 'rename'
          ? {
              targetParentId: targetParent?.id ?? null,
              targetParentPath: targetParent ? buildSharedNodePath(targetParent, nodes) : '/',
            }
          : {}),
        ...(normalizeString(operation.newName)
          ? { newName: normalizeString(operation.newName) }
          : {}),
        ...(operation.action === 'copy' ? { createdNodeIds: plannedIds[index] ?? [] } : {}),
      },
    ];
  });
}

function planFileOperationCopyIds(
  nodes: SharedFileTreeNode[],
  operations: LocodeFileOperation[],
): Record<number, string[]> {
  const usedIds = new Set(nodes.map((node) => node.id));
  const result: Record<number, string[]> = {};
  operations.forEach((operation, index) => {
    if (operation.action !== 'copy') return;
    const source = resolveFileOperationNode(nodes, operation);
    if (!source) return;
    const ids: string[] = [];
    const subtreeLength = collectSharedSubtree(nodes, source.id).length;
    for (let copiedIndex = 0; copiedIndex < subtreeLength; copiedIndex += 1) {
      let id = createShortId();
      while (usedIds.has(id)) id = createShortId();
      usedIds.add(id);
      ids.push(id);
    }
    result[index] = ids;
  });
  return result;
}

function resolveFileOperationNode(
  nodes: SharedFileTreeNode[],
  operation: LocodeFileOperation,
): SharedFileTreeNode | undefined {
  const nodeId = normalizeString(operation.nodeId);
  if (nodeId)
    return nodes.find(
      (node) => node.id === nodeId || (node.type === 'file' && node.remoteId === nodeId),
    );
  const path = normalizeFileOperationPath(operation.path);
  if (!path) return undefined;
  return nodes.find(
    (node) => normalizeFileOperationPath(buildSharedNodePath(node, nodes)) === path,
  );
}

function resolveFileOperationTargetParent(
  nodes: SharedFileTreeNode[],
  operation: LocodeFileOperation,
): SharedFileTreeDirectoryNode | undefined {
  if (operation.targetParentId === null) return undefined;
  const targetParentId = normalizeString(operation.targetParentId);
  if (targetParentId) {
    return nodes.find(
      (node): node is SharedFileTreeDirectoryNode =>
        node.type === 'directory' && node.id === targetParentId,
    );
  }
  const targetParentPath = normalizeFileOperationPath(operation.targetParentPath);
  if (!targetParentPath || targetParentPath === '/') return undefined;
  return nodes.find(
    (node): node is SharedFileTreeDirectoryNode =>
      node.type === 'directory' &&
      normalizeFileOperationPath(buildSharedNodePath(node, nodes)) === targetParentPath,
  );
}

function getFileOperationTargetIssue(
  nodes: SharedFileTreeNode[],
  operation: LocodeFileOperation,
): string | undefined {
  const targetParentId = normalizeString(operation.targetParentId);
  if (targetParentId) {
    const target = nodes.find((node) => node.id === targetParentId);
    if (!target) return `Target parent not found: ${targetParentId}`;
    if (target.type !== 'directory') return `Target parent is not a directory: ${targetParentId}`;
    return undefined;
  }
  const targetParentPath = normalizeFileOperationPath(operation.targetParentPath);
  if (targetParentPath && targetParentPath !== '/') {
    const target = nodes.find(
      (node) => normalizeFileOperationPath(buildSharedNodePath(node, nodes)) === targetParentPath,
    );
    if (!target) return `Target parent path not found: ${targetParentPath}`;
    if (target.type !== 'directory')
      return `Target parent path is not a directory: ${targetParentPath}`;
  }
  return undefined;
}

function normalizeFileOperationPath(path: string | undefined): string | undefined {
  const normalized = normalizeString(path)
    ?.replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
  if (!normalized) return path === '/' ? '/' : undefined;
  return `/${normalized}`;
}

function hasSiblingName(
  nodes: SharedFileTreeNode[],
  parentId: string | null,
  name: string,
  excludeNodeId?: string,
): boolean {
  return nodes.some(
    (node) => node.parentId === parentId && node.id !== excludeNodeId && node.name === name,
  );
}

function isSharedNodeSelfOrDescendant(
  nodes: SharedFileTreeNode[],
  candidateId: string | null,
  sourceId: string,
): boolean {
  let cursor = candidateId;
  while (cursor) {
    if (cursor === sourceId) return true;
    cursor = nodes.find((node) => node.id === cursor)?.parentId ?? null;
  }
  return false;
}

function collectSharedSubtree(nodes: SharedFileTreeNode[], rootId: string): SharedFileTreeNode[] {
  const result: SharedFileTreeNode[] = [];
  const collect = (nodeId: string) => {
    const node = nodes.find((item) => item.id === nodeId);
    if (!node) return;
    result.push(node);
    for (const child of nodes.filter((item) => item.parentId === nodeId)) {
      collect(child.id);
    }
  };
  collect(rootId);
  return result;
}

type CopiedSharedFileTreeNode = SharedFileTreeNode & { sourceId: string };

function copySharedNodeSubtree(
  nodes: SharedFileTreeNode[],
  source: SharedFileTreeNode,
  targetParentId: string | null,
  options: {
    now: number;
    plannedIds: string[];
    newName?: string;
  },
): CopiedSharedFileTreeNode[] {
  const sourceNodes = collectSharedSubtree(nodes, source.id);
  const idMap = new Map<string, string>();
  sourceNodes.forEach((node, index) => {
    idMap.set(node.id, options.plannedIds[index] ?? createShortId());
  });
  const siblingNames = new Set(
    nodes.filter((node) => node.parentId === targetParentId).map((node) => node.name),
  );
  const rootName = options.newName ?? getFileOperationCopyName(source.name, siblingNames);
  return sourceNodes.map((node): CopiedSharedFileTreeNode => {
    const isRoot = node.id === source.id;
    const id = idMap.get(node.id)!;
    const parentId = isRoot ? targetParentId : (idMap.get(node.parentId ?? '') ?? targetParentId);
    const name = isRoot ? rootName : node.name;
    if (node.type === 'directory') {
      return {
        id,
        sourceId: node.id,
        type: 'directory',
        name,
        parentId,
        createdAt: options.now,
        updatedAt: options.now,
        ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
      };
    }
    return {
      id,
      sourceId: node.id,
      type: 'file',
      fileType: node.fileType,
      name,
      parentId,
      remoteId: id,
      remoteModuleId: node.remoteModuleId,
      createdAt: options.now,
      updatedAt: options.now,
      ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
    };
  });
}

function getFileOperationCopyName(baseName: string, siblingNames: Set<string>): string {
  const first = `${baseName} 副本`;
  if (!siblingNames.has(first)) return first;
  for (let index = 2; ; index += 1) {
    const candidate = `${first} ${index}`;
    if (!siblingNames.has(candidate)) return candidate;
  }
}

function normalizeCopiedFileOperationInput(
  read: { content?: Record<string, unknown>; source?: string },
  fileType: LocodeArtifactType,
  id: string,
  name: string,
): Pick<LocodeArtifactInput, 'content' | 'source' | 'codePageUseCase'> {
  if (fileType === REACT_PAGE_FILE_TYPE) {
    return {
      source: read.source ?? '',
      codePageUseCase: 'explicit-user-confirmed',
    };
  }
  const content = read.content ?? {};
  const next = JSON.parse(JSON.stringify(content)) as Record<string, unknown>;
  next.id = id;
  next.name = name;
  if (fileType === 'flow') {
    const attrs = isRecord(next.attrs) ? next.attrs : {};
    next.attrs = { ...attrs, flowName: name };
  }
  return { content: next };
}
