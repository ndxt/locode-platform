import { resolveWorkspaceArtifactId } from './resourceIdentity.js';
import {
  generateOntologyTransitionDraft,
  type OntologyTransitionInput,
} from './ontologyTransitionDraft.js';
import { generateOntologyApprovalDraft } from './ontologyApprovalDraft.js';
import { generateOntologyQueryDraft, generateOntologyQueryApiDraft } from './ontologyQueryDraft.js';
import {
  selectOntologyGenerationCandidates,
  type OntologyGenerationCandidate,
} from './ontologyCandidateSelection.js';
import {
  validateGatewayApiStaticDocument,
  validatePageStaticDocument,
  type PageSchema,
  type SchemaNode,
} from '@shenbi/schema';
import type { McpActivityEventV1 } from '@shenbi/locode-mcp-activity';
import {
  APPLICATION_MAP_SCHEMA_VERSION,
  cloneApplicationMapValue,
  applyApplicationMapPlanPatch,
  beginApplicationMapPlan,
  controlApplicationMapPlan,
  diffApplicationMapGraphsVersioned,
  failApplicationMapPlanActiveNode,
  isApplicationMapDiffEmpty,
  normalizeApplicationMapState,
  markApplicationMapPlanStaged,
  normalizeApplicationMapPlanSession,
  rebaseApplicationMapPlan,
  validateApplicationMapGraph,
  validateApplicationMapState,
  type ApplicationMapGraph,
  type ApplicationMapState,
  type ApplicationMapMenuNode,
  type ApplicationMapPlanSession,
  type ApplicationMapSourceBinding,
} from '@shenbi/application-map';
import { inspectInstallation, listSkills, loadManifest } from '@locode2/skills';
import {
  LocodeBackendClient,
  LocodeBackendError,
  resolveLocodeAuthCredential,
  resolveLocodeAuthFromEnv,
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
  buildGatewaySwaggerDocument,
  gatewayDocumentToBackendFlow,
  getGatewayRouteUrl,
  mergeGatewaySwaggerExtProps,
  type LocodeGatewayDocument,
} from './gatewayDraft.js';
import { inferGatewaySwaggerSchemas } from './gatewaySwaggerInference.js';
import { LocodeDatabaseService } from './databaseService.js';
import { LocodeFlowRuntimeService } from './flowRuntimeService.js';
import { LocodeGatewayRuntimeService } from './gatewayRuntimeService.js';
import { LocodeMenuService } from './menuService.js';
import {
  createStageAuthContextHash,
  createStageRecord,
  MemoryStageRepository,
  type StageRepository,
} from './stageRepository.js';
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
  LocodeApplicationMapCommitResult,
  LocodeApplicationMapGetInput,
  LocodeApplicationMapGetResult,
  LocodeApplicationMapStageInput,
  LocodeApplicationMapStageResult,
  LocodeApplicationMapSummary,
  LocodeApplicationMapValidateInput,
  LocodeApplicationMapValidationResult,
  LocodeApplicationMapPlanBeginInput,
  LocodeApplicationMapPlanControlInput,
  LocodeApplicationMapPlanGetInput,
  LocodeApplicationMapPlanPatchInput,
  LocodeApplicationMapPlanResult,
  LocodeApplicationMapPlanStageInput,
  LocodeApplicationMapPlanStageResult,
  LocodeArtifactInput,
  LocodeArtifactRef,
  LocodeArtifactType,
  LocodeArtifactValidationIssue,
  LocodeArtifactValidationResult,
  LocodeApiTestAssertion,
  LocodeApiTestCaseContent,
  LocodeApiTestCaseDraft,
  LocodeApiTestCaseInput,
  LocodeApiTestCasesSaveInput,
  LocodeApiTestCasesSaveResult,
  LocodeApiTestContextInput,
  LocodeApiTestContextResult,
  LocodeApiSwaggerContextInput,
  LocodeApiSwaggerContextResult,
  LocodeApiSwaggerSaveInput,
  LocodeApiSwaggerSaveResult,
  LocodeApiTestStep,
  LocodePageStaticCheckCategory,
  LocodePageStaticValidationResult,
  LocodePageTestCaseContent,
  LocodePageTestCaseDraft,
  LocodePageTestCaseInput,
  LocodePageTestCasesSaveInput,
  LocodePageTestCasesSaveResult,
  LocodePageTestContextInput,
  LocodePageTestContextResult,
  LocodeSavedTestCasesRunInput,
  LocodeSavedTestCasesRunResult,
  LocodeSavedTestRunFailure,
  LocodeSavedTestTargetRunResult,
  LocodeTestAssertionResult,
  LocodeTestCaseStats,
  LocodeTestRequestLogEntry,
  LocodeTestRunLogEntry,
  LocodeTestRunResult,
  LocodeApiStaticCheckCategory,
  LocodeApiStaticValidationResult,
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
  LocodeDatabaseDraftTableColumnsSaveInput,
  LocodeDatabaseDraftTableCreateInput,
  LocodeDatabaseDraftTableMutationResult,
  LocodeDatabaseInsertTableRowsInput,
  LocodeDatabaseMetadataColumnsUpdateInput,
  LocodeDatabaseMetadataColumnsUpdateResult,
  LocodeDatabaseMetadataRelationSaveInput,
  LocodeDatabaseMetadataRelationSaveResult,
  LocodeDatabaseMetadataSyncInput,
  LocodeDatabaseMetadataSyncResult,
  LocodeDatabasePublishSqlPreviewResult,
  LocodeDatabasePublishTableInput,
  LocodeDatabasePublishTableResult,
  LocodeDatabaseReadContextInput,
  LocodeDatabaseReadContextResult,
  LocodeDatabaseReadTableDataInput,
  LocodeDatabaseReadTableDataResult,
  LocodeDatabaseResourceListResult,
  LocodeDatabaseSeedMockDataInput,
  LocodeDatabaseUpdateTableRowsInput,
  LocodeDatabaseWriteResult,
  LocodeDictionaryCreateInput,
  LocodeDictionaryListInput,
  LocodeDictionaryListResult,
  LocodeDictionaryMutationResult,
  LocodeDictionaryReadInput,
  LocodeDictionaryReadResult,
  LocodeDictionaryUpdateInput,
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
  isRecord,
  normalizeString,
  parseOptionalJsonObject,
} from './utils.js';
import { isTruthyEnv } from './debugLog.js';
import { resolveLocodeToolWireName } from './toolDefinitions.js';
import { LocodePartialWriteError, type LocodePartialWriteDetails } from './partialWrite.js';
import { LocodeArtifactsRequiredError } from './artifactInputError.js';

interface StagedArtifact {
  input: LocodeArtifactInput;
  fileId: string;
  name: string;
  moduleId?: string;
  path?: string;
  operation: 'create' | 'update';
}

interface StagedApplicationMapProposal {
  expectedRevision: number;
  schemaVersion: 1 | 2;
  draft: ApplicationMapGraph;
}

interface StagedMenuOperationsForBinding {
  operations: LocodeMenuOperation[];
}

interface StagedFileOperationBatch {
  operations: LocodeFileOperation[];
  preview: LocodeFileOperationPreview[];
  plannedIds: Record<number, string[]>;
  baseRevision?: string;
  workspaceOperationId?: string;
  workspaceTransactionId?: string;
  preparedManifest?: SharedFileTreeManifest;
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
  docType?: string;
  name: string;
  parentId: string | null;
  remoteId: string;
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
  workspaceRevision?: string;
}

interface SharedFileTreeWriteResult {
  revision?: string;
  idempotentReplay?: boolean;
}

interface SharedFileTreeCheckpoint {
  updatedAt: string;
  revision: string;
}

interface McpActivityOutboxItem {
  activity: McpActivityEventV1;
  attempt: number;
  nextAttemptAt: number;
}

const MCP_STATUS_REQUEST_TIMEOUT_MS = 1_500;
const MCP_ACTIVITY_OUTBOX_MAX_ITEMS = 100;
const MCP_ACTIVITY_REPORTED_ID_MAX_ITEMS = 200;
const MCP_ACTIVITY_RETRY_BASE_MS = 250;
const MCP_ACTIVITY_RETRY_MAX_MS = 30_000;

export interface LocodeArtifactServiceOptions extends LocodeBackendClientOptions {
  applicationId: string;
  moduleId?: string;
  client?: LocodeBackendClient;
  mcpClientId?: string;
  mcpClientName?: string;
  mcpStatusUrl?: string;
  mcpStatusScope?: string;
  mcpStatusToken?: string;
  stageRepository?: StageRepository;
  onApplicationMapPlanUpdate?:
    | ((session: ApplicationMapPlanSession) => void | Promise<void>)
    | undefined;
}

type LocodeApplicationContext = {
  application: LocodeApplicationInfo;
  modules: LocodeModuleInfo[];
  artifacts: LocodeArtifactRef[];
  defaultModuleIds: { api?: string };
  skills: string[];
  applicationMap: LocodeApplicationMapSummary;
  skillBundle: {
    bundleVersion: string;
    skills: Array<{ name: string; digest: string }>;
    clientKind?: string;
    nativeInstallation?: Record<string, unknown>;
  };
};

export class LocodeArtifactService {
  private readonly client: LocodeBackendClient;
  private readonly mcpClientId: string;
  private readonly mcpClientName: string;
  private readonly mcpStatusUrl?: string;
  private readonly mcpStatusScope?: string;
  private readonly mcpStatusToken?: string;
  private readonly fetchImpl: typeof fetch;
  private readonly stageRepository: StageRepository;
  private readonly stageAuthContextHash: string;
  private readonly menuService: LocodeMenuService;
  private readonly databaseService: LocodeDatabaseService;
  private readonly flowRuntimeService: LocodeFlowRuntimeService;
  private readonly gatewayRuntimeService: LocodeGatewayRuntimeService;
  private readonly mcpActivityOutbox = new Map<string, McpActivityOutboxItem>();
  private readonly mcpActivityReportedIds = new Set<string>();
  private mcpActivityOutboxTimer?: ReturnType<typeof setTimeout>;
  private applicationContextCache?: { expiresAt: number; value: LocodeApplicationContext };
  private applicationContextGeneration = 0;
  private applicationContextPromise?: {
    generation: number;
    promise: Promise<LocodeApplicationContext>;
  };

  constructor(private readonly options: LocodeArtifactServiceOptions) {
    this.client = options.client ?? new LocodeBackendClient(options);
    this.mcpClientId = normalizeString(options.mcpClientId) ?? createId('mcp-client');
    this.mcpClientName = normalizeString(options.mcpClientName) ?? 'MCP client';
    this.mcpStatusUrl = normalizeString(options.mcpStatusUrl);
    this.mcpStatusScope = normalizeString(options.mcpStatusScope);
    this.mcpStatusToken = normalizeString(options.mcpStatusToken);
    this.fetchImpl = resolveLocodeFetch(options.fetchImpl);
    this.stageRepository = options.stageRepository ?? new MemoryStageRepository();
    const auth = resolveLocodeAuthCredential(options);
    this.stageAuthContextHash = createStageAuthContextHash(
      options.applicationId,
      auth?.token,
      this.mcpStatusScope,
      auth?.kind,
    );
    this.menuService = new LocodeMenuService({
      applicationId: options.applicationId,
      client: this.client,
      stageRepository: this.stageRepository,
      authContextHash: this.stageAuthContextHash,
    });
    this.databaseService = new LocodeDatabaseService({
      applicationId: options.applicationId,
      client: this.client,
      getApplicationInfo: () => this.getApplicationInfo(),
    });
    this.flowRuntimeService = new LocodeFlowRuntimeService(this.client);
    this.gatewayRuntimeService = new LocodeGatewayRuntimeService(this.client, this.applicationId);
  }

  get applicationId(): string {
    return this.options.applicationId;
  }

  get moduleId(): string | undefined {
    return normalizeString(this.options.moduleId);
  }

  async cleanupStages(): Promise<void> {
    await this.stageRepository.cleanup();
  }

  async readMcpArtifactStagePartialResult(
    stageId: string,
  ): Promise<LocodePartialWriteDetails | undefined> {
    const stage = await this.stageRepository.get<StagedArtifact[], LocodeCommitResult>(stageId);
    if (
      !stage ||
      stage.kind !== 'artifact' ||
      stage.applicationId !== this.applicationId ||
      stage.authContextHash !== this.stageAuthContextHash
    ) {
      return undefined;
    }
    const committed = stage.steps.flatMap((step) =>
      step.state === 'completed' && isRecord(step.result)
        ? [step.result as unknown as LocodeCommitResult['committed'][number]]
        : [],
    );
    if (committed.length === 0) return undefined;
    const failedIndex = stage.steps.findIndex((step) => step.state !== 'completed');
    const failureTarget =
      failedIndex >= 0
        ? (stage.payload[failedIndex]?.name ?? stage.payload[failedIndex]?.fileId)
        : '工作区文件树同步';
    return {
      result: { stageId, committed },
      completedCount: committed.length,
      ...(failureTarget ? { failureTarget } : {}),
    };
  }

  async getContext(): Promise<LocodeApplicationContext> {
    if (this.applicationContextCache && this.applicationContextCache.expiresAt > Date.now()) {
      return this.applicationContextCache.value;
    }
    const pending = this.applicationContextPromise ?? {
      generation: this.applicationContextGeneration,
      promise: this.loadApplicationContext(),
    };
    const generation = pending.generation;
    this.applicationContextPromise = pending;
    let value: LocodeApplicationContext;
    try {
      value = await pending.promise;
    } catch (error) {
      if (generation !== this.applicationContextGeneration) return await this.getContext();
      throw error;
    } finally {
      if (this.applicationContextPromise === pending) this.applicationContextPromise = undefined;
    }
    if (generation !== this.applicationContextGeneration) return await this.getContext();
    this.applicationContextCache = { expiresAt: Date.now() + 30_000, value };
    return value;
  }

  private invalidateApplicationContext(): void {
    this.applicationContextGeneration += 1;
    this.applicationContextCache = undefined;
    // Do not let a context load started before a write repopulate the new cache.
    this.applicationContextPromise = undefined;
  }

  // ---- Ontology（本体层只读工具，M3-003；全部只读已发布版本或草稿诊断，不产生副作用）----

  /** 服务端结构校验实际使用的唯一 JSON Schema */
  async getOntologySchema(): Promise<unknown> {
    return await this.client.request('/app/ontology/meta/schema');
  }

  /** Developer-only reviewed design input. Does not grant runtime action permissions. */
  async listOntologyCandidates(
    moduleId: string,
    options: { offset?: number; limit?: number } = {},
  ): Promise<unknown> {
    return await this.client.request(
      `/app/ontology/candidates/${encodeURIComponent(this.applicationId)}/${encodeURIComponent(moduleId)}`,
      { query: options },
    );
  }

  /** Developer-only reviewed design input. Does not grant runtime action permissions. */
  async getOntologyGenerationContext(moduleId: string): Promise<unknown> {
    return await this.client.request(
      `/app/ontology/draft/generation-context/${encodeURIComponent(this.applicationId)}/${encodeURIComponent(moduleId)}`,
    );
  }

  async generateReviewedOntologyTransition(
    moduleId: string,
    options: Parameters<typeof generateOntologyTransitionDraft>[1],
    candidateIds: string[] = [],
  ) {
    return this.generateReviewedOntology(moduleId, candidateIds, (input) =>
      generateOntologyTransitionDraft(input, options),
    );
  }

  async generateReviewedOntologyApproval(
    moduleId: string,
    options: Parameters<typeof generateOntologyApprovalDraft>[1],
    candidateIds: string[] = [],
  ) {
    return this.generateReviewedOntology(moduleId, candidateIds, (input) =>
      generateOntologyApprovalDraft(input, options),
    );
  }

  async generateReviewedOntologyQuery(
    moduleId: string,
    options: Parameters<typeof generateOntologyQueryDraft>[1],
  ) {
    return this.generateReviewedOntology(moduleId, [], (input) =>
      options.api
        ? generateOntologyQueryApiDraft(input, { ...options, ...options.api })
        : generateOntologyQueryDraft(input, options),
    );
  }

  private async generateReviewedOntology<T extends object>(
    moduleId: string,
    candidateIds: string[],
    generate: (input: OntologyTransitionInput) => T,
  ) {
    if (
      candidateIds.length > 20 ||
      new Set(candidateIds).size !== candidateIds.length ||
      candidateIds.some((id) => !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(id))
    )
      throw new Error('Select at most 20 distinct valid candidate IDs');
    const raw = await this.getOntologyGenerationContext(moduleId);
    if (!raw || typeof raw !== 'object') throw new Error('Missing reviewed design context');
    const context = raw as Record<string, unknown>;
    const definition = context.definition as OntologyTransitionInput & {
      'x-design-review'?: { status?: string; reviewId?: string; contentHash?: string };
    };
    const review = definition?.['x-design-review'];
    if (
      context.kind !== 'reviewed-design-generation-context' ||
      context.runnable !== false ||
      review?.status !== 'approved' ||
      !review.reviewId ||
      !review.contentHash ||
      context.contentHash !== review.contentHash
    ) {
      throw new Error('Current design approval is required before generating a transition');
    }
    const candidates = await Promise.all(
      candidateIds.map(
        async (id) =>
          (await this.client.request(
            `/app/ontology/candidates/${encodeURIComponent(this.applicationId)}/${encodeURIComponent(moduleId)}/${encodeURIComponent(id)}`,
          )) as OntologyGenerationCandidate,
      ),
    );
    if (candidates.some((candidate, i) => !candidate || candidate.candidateId !== candidateIds[i]))
      throw new Error('Candidate response identity does not match the requested selection');
    const selection = selectOntologyGenerationCandidates(definition, candidates);
    const fragment = generate(selection.input);
    // These reads are not an atomic snapshot. Reject changes observed during generation;
    // publication must independently revalidate these receipts and storage bindings.
    const latest = (await this.getOntologyGenerationContext(moduleId)) as Record<string, any>;
    const revisionKey = (value: unknown) =>
      JSON.stringify(
        Object.entries((value ?? {}) as Record<string, unknown>).sort(([a], [b]) =>
          a.localeCompare(b),
        ),
      );
    if (
      latest?.contentHash !== context.contentHash ||
      latest?.definition?.['x-design-review']?.reviewId !== review.reviewId ||
      latest?.definition?.['x-design-review']?.status !== 'approved' ||
      revisionKey(latest?.draftRevisions) !== revisionKey(context.draftRevisions)
    ) {
      throw new Error('Design changed during generation; reload and regenerate');
    }
    for (const evidence of selection.candidateEvidence) {
      const current = (await this.client.request(
        `/app/ontology/candidates/${encodeURIComponent(this.applicationId)}/${encodeURIComponent(moduleId)}/${encodeURIComponent(evidence.candidateId)}`,
      )) as OntologyGenerationCandidate;
      if (
        !current ||
        current.candidateId !== evidence.candidateId ||
        current.revision !== evidence.revision ||
        current.contentHash !== evidence.contentHash ||
        current.status !== 'accepted'
      ) {
        throw new Error('Candidate changed during generation; reload and regenerate');
      }
    }
    return {
      ...fragment,
      candidateEvidence: selection.candidateEvidence,
      designReviewId: review.reviewId,
      designContentHash: context.contentHash,
      draftRevisions: context.draftRevisions,
    };
  }

  /** 当前应用模块内最新已发布本体，用于解析存储 ontologyId 与版本 */
  async getOntologyScope(
    moduleId: string,
    options: { offset?: number; limit?: number } = {},
  ): Promise<unknown> {
    return await this.client.request(
      `/app/ontology/context/scope/${encodeURIComponent(this.applicationId)}/${encodeURIComponent(moduleId)}`,
      { query: options },
    );
  }

  /** 本体紧凑摘要（对象/动作），供 AI 意图检索 */
  async getOntologySummary(
    ontologyId: string,
    options: { keyword?: string; limit?: number; offset?: number } = {},
  ): Promise<unknown> {
    return await this.client.request(
      `/app/ontology/context/summary/${encodeURIComponent(ontologyId)}`,
      { query: options },
    );
  }

  /** 对象详情上下文（属性 hide 除外、关系、动作、生命周期） */
  async getOntologyObjectFull(ontologyId: string, objectId: string): Promise<unknown> {
    return await this.client.request(
      `/app/ontology/context/full/${encodeURIComponent(ontologyId)}/${encodeURIComponent(objectId)}`,
    );
  }

  /** 对象一跳关系邻域 */
  async getOntologyNeighborhood(
    ontologyId: string,
    objectId: string,
    options: { depth?: number; limit?: number } = {},
  ): Promise<unknown> {
    return await this.client.request(
      `/app/ontology/context/neighborhood/${encodeURIComponent(ontologyId)}/${encodeURIComponent(objectId)}`,
      { query: options },
    );
  }

  /** 校验模块合并草稿，返回 ONT-* 诊断列表（error→warning→info） */
  async validateOntologyDraft(applicationId: string, moduleId: string): Promise<unknown> {
    return await this.client.request(
      `/app/ontology/draft/validate/${encodeURIComponent(applicationId)}/${encodeURIComponent(moduleId)}`,
      { method: 'POST' },
    );
  }

  /** 漂移检测：来源工件变更的 stale/broken 诊断（只诊断不修改） */
  async detectOntologyDrift(applicationId: string, moduleId: string): Promise<unknown> {
    return await this.client.request(
      `/app/ontology/draft/drift/${encodeURIComponent(applicationId)}/${encodeURIComponent(moduleId)}`,
      { method: 'POST' },
    );
  }

  private async loadApplicationContext(): Promise<LocodeApplicationContext> {
    const [application, modules, applicationMap] = await Promise.all([
      this.getApplicationInfo(),
      this.listModules(),
      this.getApplicationMapSummary().catch(
        (error): LocodeApplicationMapSummary => ({
          available: false,
          schemaVersion: 2,
          revision: 0,
          nodeCount: 0,
          featureCount: 0,
          menuItemCount: 0,
          implementationResourceCount: 0,
          edgeCount: 0,
          driftCount: 0,
          diagnosticCount: 0,
          issue: error instanceof Error ? error.message : String(error),
        }),
      ),
    ]);
    const artifacts = await this.listArtifacts(modules, application);
    const manifest = loadManifest();
    const clientKind = normalizeString(
      typeof process === 'undefined' ? undefined : process.env.LOCODE_MCP_CLIENT_KIND,
    );
    const nativeInstallation =
      clientKind && ['codex', 'opencode', 'claude-code'].includes(clientKind)
        ? await inspectInstallation({ client: clientKind }).catch(() => undefined)
        : undefined;
    return {
      application,
      modules,
      artifacts,
      defaultModuleIds: { api: `${this.applicationId}_common` },
      skills: [
        'locode',
        'locode-api',
        'locode-application-map',
        'locode-db',
        'locode-flow',
        'locode-menu',
        'locode-mobile',
        'locode-ontology',
        'locode-page',
        'locode-page-theme',
        'locode-react-page',
      ],
      applicationMap,
      skillBundle: {
        bundleVersion: manifest.bundleVersion,
        skills: listSkills().map((skill) => ({ name: skill.name, digest: skill.digest })),
        ...(clientKind ? { clientKind } : {}),
        ...(nativeInstallation
          ? { nativeInstallation: nativeInstallation as unknown as Record<string, unknown> }
          : {}),
      },
    };
  }

  async getApplicationMap(
    input: LocodeApplicationMapGetInput = {},
  ): Promise<LocodeApplicationMapGetResult> {
    const state = await this.readApplicationMapState();
    const nodeIds = (input.nodeIds ?? []).map((id) => id.trim()).filter(Boolean);
    const featureIds = (input.featureIds ?? []).map((id) => id.trim()).filter(Boolean);
    const menuItemIds = (input.menuItemIds ?? []).map((id) => id.trim()).filter(Boolean);
    const depth = Math.max(0, Math.min(8, Math.trunc(input.depth ?? 1)));
    const focused = nodeIds.length > 0 || featureIds.length > 0 || menuItemIds.length > 0;
    const draft = selectApplicationMapGraph(state.draft, {
      nodeIds,
      featureIds,
      menuItemIds,
      depth,
      includeImplementationResources:
        input.includeImplementationResources === true || input.includeApiNodes === true,
    });
    return {
      summary: summarizeApplicationMapState(state),
      draft,
      projection: { kind: focused ? 'focused' : 'full', stageable: !focused },
      ...(input.includeBaseline && state.baseline
        ? { baseline: cloneApplicationMapValue(state.baseline) }
        : {}),
      ...(nodeIds.length > 0 ? { selectedNodeIds: nodeIds } : {}),
      ...(menuItemIds.length > 0 ? { selectedMenuItemIds: menuItemIds } : {}),
    };
  }

  private applicationMapPlanRecordId(): string {
    return `locode-application-map-plan:${this.applicationId}`;
  }

  private async notifyApplicationMapPlanUpdate(session: ApplicationMapPlanSession): Promise<void> {
    try {
      await this.options.onApplicationMapPlanUpdate?.(cloneApplicationMapValue(session));
    } catch {
      // UI progress notification is best-effort and must not invalidate a durable checkpoint.
    }
  }

  private async readApplicationMapPlanRecord(planId?: string) {
    const record = await this.stageRepository.get<ApplicationMapPlanSession>(
      this.applicationMapPlanRecordId(),
    );
    if (
      !record ||
      record.kind !== 'application-map-plan' ||
      record.applicationId !== this.applicationId ||
      record.authContextHash !== this.stageAuthContextHash ||
      (planId && record.payload.planId !== planId)
    ) {
      return undefined;
    }
    record.payload = normalizeApplicationMapPlanSession(record.payload);
    return record;
  }

  private async clearCommittedApplicationMapPlan(
    stageId: string,
    committedDraft?: ApplicationMapGraph,
  ): Promise<void> {
    const plan = await this.readApplicationMapPlanRecord();
    const matchesLegacyStage =
      plan?.payload.status === 'staged' &&
      !plan.payload.stageId &&
      committedDraft &&
      isApplicationMapDiffEmpty(
        diffApplicationMapGraphsVersioned(plan.payload.proposal, committedDraft),
      );
    if (
      plan?.payload.status === 'staged' &&
      (plan.payload.stageId === stageId || matchesLegacyStage)
    ) {
      await this.stageRepository.delete(plan.id);
    }
  }

  async beginApplicationMapPlan(
    input: LocodeApplicationMapPlanBeginInput,
  ): Promise<LocodeApplicationMapPlanResult> {
    await this.stageRepository.cleanup();
    const currentRecord = await this.readApplicationMapPlanRecord();
    if (
      currentRecord &&
      !['discarded', 'staged'].includes(currentRecord.payload.status) &&
      Date.parse(currentRecord.expiresAt) > Date.now()
    ) {
      throw new Error(`Application ${this.applicationId} already has an active plan`);
    }
    const state = await this.readApplicationMapState();
    if (state.schemaVersion !== APPLICATION_MAP_SCHEMA_VERSION) {
      throw new Error('Progressive application-map planning requires schemaVersion 2');
    }
    if (input.initialProposal) {
      const validation = validateApplicationMapGraph(input.initialProposal);
      if (!validation.ok) {
        throw new Error(
          `Invalid initial plan proposal: ${validation.issues.map((issue) => issue.message).join('; ')}`,
        );
      }
    }
    const session = beginApplicationMapPlan({
      planId: createId('locode-application-map-plan'),
      state,
      mode: input.mode,
      scope: input.scope,
      requirementsSummary: input.requirementsSummary,
      initialProposal: input.initialProposal,
    });
    const record = createStageRecord({
      id: this.applicationMapPlanRecordId(),
      kind: 'application-map-plan',
      applicationId: this.applicationId,
      authContextHash: this.stageAuthContextHash,
      payload: session,
      stepIds: [],
    });
    await this.stageRepository.put(record);
    await this.notifyApplicationMapPlanUpdate(session);
    return { session };
  }

  async getApplicationMapPlan(
    input: LocodeApplicationMapPlanGetInput = {},
  ): Promise<LocodeApplicationMapPlanResult> {
    await this.stageRepository.cleanup();
    const record = await this.readApplicationMapPlanRecord(input.planId?.trim());
    return record ? { session: cloneApplicationMapValue(record.payload) } : {};
  }

  async applyApplicationMapPlanPatch(
    input: LocodeApplicationMapPlanPatchInput,
  ): Promise<LocodeApplicationMapPlanResult> {
    return await this.stageRepository.withLease(this.applicationMapPlanRecordId(), async () => {
      const record = await this.readApplicationMapPlanRecord(input.planId.trim());
      if (!record) throw new Error(`Unknown or expired application map plan: ${input.planId}`);
      const current = await this.readApplicationMapState();
      if (current.schemaVersion !== APPLICATION_MAP_SCHEMA_VERSION) {
        throw new Error('Progressive application-map planning requires schemaVersion 2');
      }
      let session = rebaseApplicationMapPlan(record.payload, current);
      if (session.status !== 'conflicted') {
        session = applyApplicationMapPlanPatch(session, input.patch);
      }
      record.payload = session;
      record.updatedAt = session.updatedAt;
      record.expiresAt = session.expiresAt;
      await this.stageRepository.update(record);
      await this.notifyApplicationMapPlanUpdate(session);
      return { session };
    });
  }

  async controlApplicationMapPlan(
    input: LocodeApplicationMapPlanControlInput,
  ): Promise<LocodeApplicationMapPlanResult> {
    return await this.stageRepository.withLease(this.applicationMapPlanRecordId(), async () => {
      const record = await this.readApplicationMapPlanRecord(input.planId.trim());
      if (!record) throw new Error(`Unknown or expired application map plan: ${input.planId}`);
      const session = controlApplicationMapPlan(record.payload, input.action);
      record.payload = session;
      record.updatedAt = session.updatedAt;
      record.expiresAt = session.expiresAt;
      if (input.action === 'discard') record.state = 'cancelled';
      await this.stageRepository.update(record);
      if (input.action === 'discard' && session.stageId) {
        await this.stageRepository.delete(session.stageId);
      }
      await this.notifyApplicationMapPlanUpdate(session);
      return { session };
    });
  }

  async failApplicationMapPlanActiveNode(input: {
    planId: string;
    error: string;
  }): Promise<LocodeApplicationMapPlanResult> {
    return await this.stageRepository.withLease(this.applicationMapPlanRecordId(), async () => {
      const record = await this.readApplicationMapPlanRecord(input.planId.trim());
      if (!record) throw new Error(`Unknown or expired application map plan: ${input.planId}`);
      const session = failApplicationMapPlanActiveNode(record.payload, input.error);
      record.payload = session;
      record.updatedAt = session.updatedAt;
      record.expiresAt = session.expiresAt;
      await this.stageRepository.update(record);
      await this.notifyApplicationMapPlanUpdate(session);
      return { session };
    });
  }

  async stageApplicationMapPlan(
    input: LocodeApplicationMapPlanStageInput,
  ): Promise<LocodeApplicationMapPlanStageResult> {
    return await this.stageRepository.withLease(this.applicationMapPlanRecordId(), async () => {
      const record = await this.readApplicationMapPlanRecord(input.planId.trim());
      if (!record) throw new Error(`Unknown or expired application map plan: ${input.planId}`);
      const current = await this.readApplicationMapState();
      if (current.schemaVersion !== APPLICATION_MAP_SCHEMA_VERSION) {
        throw new Error('Progressive application-map planning requires schemaVersion 2');
      }
      let session = rebaseApplicationMapPlan(record.payload, current);
      if (session.status === 'conflicted') {
        record.payload = session;
        record.updatedAt = session.updatedAt;
        record.expiresAt = session.expiresAt;
        await this.stageRepository.update(record);
        await this.notifyApplicationMapPlanUpdate(session);
        return { session };
      }
      if (session.status === 'paused') {
        throw new Error('Resume the application map plan before staging it');
      }
      if (session.mode === 'document' && session.nodeOrder.length === 0) {
        throw new Error(
          'Cannot stage an empty document plan; begin again with an initialProposal containing at least one page surface',
        );
      }
      const incompleteNodeIds = Object.entries(session.nodeStates)
        .filter(([, progress]) => progress.status !== 'completed')
        .map(([nodeId]) => nodeId);
      if (incompleteNodeIds.length > 0) {
        throw new Error(
          `Application map plan still has incomplete pages: ${incompleteNodeIds.join(', ')}`,
        );
      }
      const stage = await this.stageApplicationMapProposal({
        expectedRevision: current.revision,
        schemaVersion: 2,
        draft: session.proposal,
      });
      if (stage.ok && stage.stageId) {
        session = markApplicationMapPlanStaged(session, stage.stageId);
        record.state = 'completed';
      }
      record.payload = session;
      record.updatedAt = session.updatedAt;
      record.expiresAt = session.expiresAt;
      await this.stageRepository.update(record);
      await this.notifyApplicationMapPlanUpdate(session);
      return { session, stage };
    });
  }

  async validateApplicationMapProposal(
    input: LocodeApplicationMapValidateInput,
  ): Promise<LocodeApplicationMapValidationResult> {
    const current = await this.readApplicationMapState();
    const structural = validateApplicationMapGraph(input.draft);
    const issues = [...structural.issues];
    if (input.schemaVersion !== current.schemaVersion) {
      issues.push({
        severity: 'error',
        code: 'MAP_SCHEMA_VERSION_MISMATCH',
        message: `提案 schemaVersion=${input.schemaVersion}，当前地图为 v${current.schemaVersion}，禁止混版暂存。`,
        target: 'schemaVersion',
      });
    }
    if (input.draft.applicationId !== this.applicationId) {
      issues.push({
        severity: 'error',
        code: 'MAP_APPLICATION_MISMATCH',
        message: `地图 applicationId 必须为 ${this.applicationId}`,
        target: 'applicationId',
      });
    }
    if (
      input.expectedRevision !== undefined &&
      (!Number.isInteger(input.expectedRevision) || input.expectedRevision !== current.revision)
    ) {
      issues.push({
        severity: 'error',
        code: 'MAP_REVISION_STALE',
        message: `地图版本已从 ${input.expectedRevision} 变为 ${current.revision}，请重新读取后暂存。`,
        target: 'expectedRevision',
      });
    }
    const sameVersion = input.schemaVersion === current.schemaVersion;
    const draftDiff = sameVersion
      ? diffApplicationMapGraphsVersioned(current.draft, input.draft)
      : emptyApplicationMapDiff();
    const baselineDiff =
      sameVersion && current.baseline
        ? diffApplicationMapGraphsVersioned(current.baseline.graph, input.draft)
        : undefined;
    if (baselineDiff && !isApplicationMapDiffEmpty(baselineDiff)) {
      issues.push({
        severity: 'warning',
        code: 'MAP_BASELINE_DEVIATION',
        message: '提案与已确认基线存在差异；这是软约束，可在确认业务偏离原因后继续。',
        target: 'draft',
      });
    }
    return {
      ok: !issues.some((issue) => issue.severity === 'error'),
      currentRevision: current.revision,
      issues,
      draftDiff,
      ...(baselineDiff ? { baselineDiff } : {}),
    };
  }

  async stageApplicationMapProposal(
    input: LocodeApplicationMapStageInput,
  ): Promise<LocodeApplicationMapStageResult> {
    const validation = await this.validateApplicationMapProposal(input);
    if (!validation.ok) return validation;
    const stageId = createId('locode-application-map-stage');
    const record = createStageRecord({
      id: stageId,
      kind: 'application-map',
      applicationId: this.applicationId,
      authContextHash: this.stageAuthContextHash,
      payload: {
        expectedRevision: input.expectedRevision,
        schemaVersion: input.schemaVersion,
        draft: cloneApplicationMapValue(input.draft),
      } satisfies StagedApplicationMapProposal,
      stepIds: ['application-map-draft'],
    });
    await this.stageRepository.put(record);
    return { ...validation, stageId, expiresAt: record.expiresAt };
  }

  async commitApplicationMapStage(stageId: string): Promise<LocodeApplicationMapCommitResult> {
    return await this.stageRepository
      .withLease(stageId, async () => {
        const stage = await this.stageRepository.get<
          StagedApplicationMapProposal,
          LocodeApplicationMapCommitResult
        >(stageId);
        if (
          !stage ||
          stage.kind !== 'application-map' ||
          stage.applicationId !== this.applicationId ||
          stage.authContextHash !== this.stageAuthContextHash
        ) {
          throw new Error(`Unknown or expired Locode application map stage: ${stageId}`);
        }
        if (stage.state === 'completed' && stage.result) {
          await this.clearCommittedApplicationMapPlan(stageId, stage.payload.draft);
          return { ...stage.result, replayed: true };
        }
        stage.state = 'running';
        stage.error = undefined;
        stage.updatedAt = new Date().toISOString();
        await this.stageRepository.update(stage);
        try {
          const current = await this.readApplicationMapState();
          if (current.revision !== stage.payload.expectedRevision) {
            throw new Error(
              `APPLICATION_MAP_STAGE_STALE: revision ${stage.payload.expectedRevision} -> ${current.revision}`,
            );
          }
          if (current.schemaVersion !== stage.payload.schemaVersion) {
            throw new Error(
              `APPLICATION_MAP_STAGE_SCHEMA_STALE: v${stage.payload.schemaVersion} -> v${current.schemaVersion}`,
            );
          }
          const next = await this.client.request<ApplicationMapState>(
            `/app/module/applicationMap/${encodeURIComponent(this.applicationId)}`,
            {
              method: 'PUT',
              body: {
                expectedRevision: stage.payload.expectedRevision,
                schemaVersion: stage.payload.schemaVersion,
                draft: stage.payload.draft,
              },
            },
          );
          const stateValidation = validateApplicationMapState(next);
          if (!stateValidation.ok) {
            throw new Error(
              `Backend returned an invalid application map: ${stateValidation.issues
                .map((issue) => issue.message)
                .join('; ')}`,
            );
          }
          const result: LocodeApplicationMapCommitResult = {
            stageId,
            status: 'completed',
            replayed: false,
            expiresAt: stage.expiresAt,
            state: next,
            diff: diffApplicationMapGraphsVersioned(current.draft, next.draft),
          };
          stage.steps[0] = {
            id: 'application-map-draft',
            state: 'completed',
            result: { revision: next.revision },
            completedAt: new Date().toISOString(),
          };
          stage.state = 'completed';
          stage.result = result;
          stage.updatedAt = new Date().toISOString();
          await this.stageRepository.update(stage);
          await this.clearCommittedApplicationMapPlan(stageId, stage.payload.draft);
          this.invalidateApplicationContext();
          await this.writeMcpApplicationMapChange(next.revision);
          return result;
        } catch (error) {
          stage.state = 'failed';
          stage.error = error instanceof Error ? error.message : String(error);
          stage.updatedAt = new Date().toISOString();
          await this.stageRepository.update(stage);
          throw error;
        }
      })
      .finally(() => this.invalidateApplicationContext());
  }

  async readFile(input: {
    fileId?: string;
    path?: string;
    fileType?: LocodeArtifactType;
  }): Promise<{ ref: LocodeArtifactRef; content?: Record<string, unknown>; source?: string }> {
    const ref = await this.resolveArtifactRef(input);
    if (isDocumentArtifact(ref.fileType)) {
      const result = await this.client.request<{
        items: Array<{ status: string; draft?: Record<string, unknown> }>;
      }>(`/app/workspace/${encodeURIComponent(this.applicationId)}/contents:batch`, {
        method: 'POST',
        body: [{ remoteId: ref.fileId, fileType: ref.fileType }],
      });
      const draft = result.items[0]?.draft;
      if (!draft || result.items[0]?.status !== 'ok') throw new Error('Document not found.');
      ref.raw = { ...ref.raw, ...draft };
      ref.fileType = documentArtifactType(firstString(draft, ['docType'])) ?? ref.fileType;
      return ref.fileType === 'md'
        ? { ref, source: String(draft.docContent ?? '') }
        : {
            ref,
            content:
              typeof draft.docContent === 'string'
                ? JSON.parse(draft.docContent)
                : (draft.docContent as Record<string, unknown>),
          };
    }

    if (ref.fileType === REACT_PAGE_FILE_TYPE) {
      const draft = await this.readArtifactDraft('/page/info/draft/', ref.fileId);
      const source = isRecord(draft) ? extractReactPageSourceFromDraft(draft) : undefined;
      return {
        ref,
        source: source ?? '',
        content: mergeLocodePageDraftToSchema(isRecord(draft) ? draft : {}) as unknown as Record<
          string,
          unknown
        >,
      };
    }
    if (ref.fileType === 'page' || ref.fileType === 'mobile') {
      const draft = await this.readArtifactDraft('/page/info/draft/', ref.fileId);
      return {
        ref,
        content: mergeLocodePageDraftToSchema(isRecord(draft) ? draft : {}) as unknown as Record<
          string,
          unknown
        >,
      };
    }
    if (ref.fileType === 'api') {
      const draft = await this.readArtifactDraft('/dde/info/draft/', ref.fileId);
      ref.moduleId = firstString(isRecord(draft) ? draft : undefined, ['moduleId']) ?? ref.moduleId;
      return {
        ref,
        content: backendDraftToGatewayDocument(draft, {
          id: ref.fileId,
          name: ref.name,
        }) as unknown as Record<string, unknown>,
      };
    }
    const draft = await this.readArtifactDraft('/flow/define/draft/', ref.fileId);
    const raw = isRecord(draft) ? draft : {};
    ref.moduleId = firstString(raw, ['moduleId']) ?? ref.moduleId;
    return {
      ref,
      content: backendFormatToFlowDocument(
        { ...(isRecord(raw.flowJsonDesc) ? raw.flowJsonDesc : {}), moduleId: raw.moduleId },
        firstString(raw, ['flowCode']) ?? ref.fileId,
        firstString(raw, ['flowName']) ?? ref.name,
      ) as unknown as Record<string, unknown>,
    };
  }

  private async readReferencedArtifacts(
    artifacts: LocodeArtifactInput[],
  ): Promise<LocodeArtifactRef[]> {
    const targets = collectArtifactReferenceTargets(artifacts);
    const results = await Promise.all(
      targets.map(async (target) => {
        for (const delayMs of [0, 250, 750]) {
          if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
          try {
            const read = await this.readFile(target);
            if (target.fileType !== 'api' || !read.content) return read.ref;
            const method = gatewayMethodFromArtifactInput({
              fileType: 'api',
              fileId: target.fileId,
              content: read.content,
            });
            return {
              ...read.ref,
              raw: { ...read.ref.raw, ...(method ? { httpMethod: method } : {}) },
            };
          } catch {
            // Retry transient proxy/TLS failures before reporting a missing reference.
          }
        }
        return undefined;
      }),
    );
    return results.filter((ref): ref is LocodeArtifactRef => Boolean(ref));
  }

  private resolveArtifactModule(
    artifact: LocodeArtifactInput,
    existing?: LocodeArtifactRef,
  ): string | undefined {
    if (artifact.fileType !== 'api' && artifact.fileType !== 'flow') return undefined;
    return (
      normalizeString(artifact.moduleId) ??
      firstString(
        parseOptionalJsonObject(
          artifact.fileType === 'api' ? artifact.content?.meta : artifact.content?.attrs,
        ),
        ['moduleId'],
      ) ??
      existing?.moduleId ??
      (artifact.fileType === 'api' ? `${this.applicationId}_common` : undefined)
    );
  }

  private async validateExistingArtifactModules(
    artifacts: LocodeArtifactInput[],
  ): Promise<LocodeArtifactValidationIssue[]> {
    const candidates = artifacts.flatMap((artifact, index) => {
      if (artifact.fileType !== 'api' && artifact.fileType !== 'flow') return [];
      const explicit =
        normalizeString(artifact.moduleId) ??
        firstString(
          parseOptionalJsonObject(
            artifact.fileType === 'api' ? artifact.content?.meta : artifact.content?.attrs,
          ),
          ['moduleId'],
        );
      const fileId = normalizeString(artifact.fileId) ?? artifactIdFromContent(artifact);
      return !explicit && fileId ? [{ artifact, index, fileId }] : [];
    });
    if (!candidates.length || this.applicationId === '__validation__') return [];
    const context = await this.getContext().catch(() => undefined);
    return (
      await Promise.all(
        candidates.map(async ({ artifact, index, fileId }) => {
          const existing = context?.artifacts.find((item) => item.fileId === fileId);
          if (context) return this.validateArtifactModule(artifact, index, existing);
          const endpoint = artifact.fileType === 'api' ? '/dde/info/draft/' : '/flow/define/draft/';
          const draft = await this.client
            .request<unknown>(`${endpoint}${encodeURIComponent(fileId)}`)
            .catch((error: unknown) => {
              // A caller may supply the ID of a new draft. Only an explicit absence is safe
              // to treat as new; authorization and transport failures cannot prove that.
              if (error instanceof LocodeBackendError && error.status === 404) return undefined;
              throw error;
            });
          const issue = this.legacyModuleIssue(
            artifact.fileType,
            firstString(isRecord(draft) ? draft : undefined, ['moduleId']),
            index,
          );
          return issue ? [issue] : [];
        }),
      )
    ).flat();
  }

  private legacyModuleIssue(
    fileType: unknown,
    moduleId: string | undefined,
    artifactIndex: number,
  ): LocodeArtifactValidationIssue | undefined {
    if (
      this.applicationId === '__validation__' ||
      (fileType !== 'api' && fileType !== 'flow') ||
      (moduleId !== `${this.applicationId}_files` && moduleId !== `${this.applicationId}_flow`)
    )
      return undefined;
    return {
      artifactIndex,
      severity: 'error',
      code: 'LOCODE_LEGACY_INTERNAL_MODULE',
      target: 'moduleId',
      message: `moduleId ${moduleId} 是已停用的内部文件模块，请显式选择当前应用的业务模块${fileType === 'api' ? `（通用接口可选择 ${this.applicationId}_common）` : ''}；不会自动修改权限归属。`,
    };
  }

  private validateArtifactModule(
    artifact: LocodeArtifactInput,
    artifactIndex: number,
    existing?: LocodeArtifactRef,
  ): LocodeArtifactValidationIssue[] {
    const issue = this.legacyModuleIssue(
      artifact.fileType,
      this.resolveArtifactModule(artifact, existing),
      artifactIndex,
    );
    return issue ? [issue] : [];
  }

  private assertSupportedArtifactModule(
    fileType: unknown,
    moduleId: string | undefined,
    index: number,
  ): void {
    const issue = this.legacyModuleIssue(fileType, moduleId, index);
    if (issue) throw new Error(`${issue.code}: ${issue.message}`);
  }

  validateArtifacts(artifacts: LocodeArtifactInput[]): LocodeArtifactValidationResult {
    const issues: LocodeArtifactValidationIssue[] = [];
    artifacts.forEach((artifact, index) => {
      issues.push(...validateArtifactInput(artifact, index));
      issues.push(...this.validateArtifactModule(artifact, index));
    });
    issues.push(...validateGatewayArtifactReferences(artifacts));
    return {
      ok: !issues.some((issue) => issue.severity === 'error'),
      issues,
    };
  }

  async validateArtifactsWithContext(
    artifacts: LocodeArtifactInput[],
  ): Promise<LocodeArtifactValidationResult> {
    const issues: LocodeArtifactValidationIssue[] = [];
    artifacts.forEach((artifact, index) => {
      issues.push(...validateArtifactInput(artifact, index));
      issues.push(...this.validateArtifactModule(artifact, index));
    });
    if (!issues.some((issue) => issue.severity === 'error')) {
      issues.push(...(await this.validateExistingArtifactModules(artifacts)));
    }
    const referencedArtifacts = !issues.some((issue) => issue.severity === 'error')
      ? await this.readReferencedArtifacts(artifacts)
      : [];
    if (!issues.some((issue) => issue.severity === 'error')) {
      issues.push(...validateGatewayArtifactReferences(artifacts, referencedArtifacts));
    }
    if (
      !issues.some((issue) => issue.severity === 'error') &&
      this.applicationId !== '__validation__'
    ) {
      issues.push(...(await this.validateArtifactsAgainstApplicationMap(artifacts)));
    }
    const validation: LocodeArtifactValidationResult = {
      ok: !issues.some((issue) => issue.severity === 'error'),
      issues,
    };
    return validation;
  }

  async stageArtifacts(artifacts: LocodeArtifactInput[]): Promise<LocodeStageResult> {
    if (artifacts.length === 0) {
      throw new LocodeArtifactsRequiredError(
        'stageArtifacts requires at least one artifact and will not create an empty stage.',
      );
    }
    const issues: LocodeArtifactValidationIssue[] = [];
    artifacts.forEach((artifact, index) => {
      issues.push(...validateArtifactInput(artifact, index));
      issues.push(...this.validateArtifactModule(artifact, index));
    });
    if (
      !issues.some((issue) => issue.severity === 'error') &&
      artifacts.some((artifact) => artifact.fileId)
    ) {
      const state = await this.readSharedFileTreeManifest({ raw: {} });
      artifacts = artifacts.map((artifact) => {
        if (!artifact.fileId) return artifact;
        const fileId = resolveWorkspaceArtifactId(
          state.manifest.nodes,
          artifact.fileId,
          artifact.fileType,
        );
        return {
          ...artifact,
          fileId,
          ...(artifact.content?.id === artifact.fileId
            ? { content: { ...artifact.content, id: fileId } }
            : {}),
        };
      });
    }
    const referencedArtifacts = !issues.some((issue) => issue.severity === 'error')
      ? await this.readReferencedArtifacts(artifacts)
      : [];
    const context = !issues.some((issue) => issue.severity === 'error')
      ? await this.getContext().catch(() => undefined)
      : undefined;
    if (!issues.some((issue) => issue.severity === 'error')) {
      issues.push(
        ...validateGatewayArtifactReferences(artifacts, [
          ...(context?.artifacts ?? []),
          ...referencedArtifacts,
        ]),
      );
    }
    if (!issues.some((issue) => issue.severity === 'error')) {
      issues.push(...(await this.validateArtifactsAgainstApplicationMap(artifacts)));
    }
    const validation: LocodeArtifactValidationResult = {
      ok: !issues.some((issue) => issue.severity === 'error'),
      issues,
    };
    const directExistingArtifacts = new Map<string, LocodeArtifactRef>();
    const directExistingArtifactKeys = context
      ? []
      : (
          await Promise.all(
            artifacts.map(async (artifact) => {
              const fileId = normalizeString(artifact.fileId) ?? artifactIdFromContent(artifact);
              if (!fileId) return undefined;
              try {
                const read = await this.readFile({ fileId, fileType: artifact.fileType });
                directExistingArtifacts.set(fileId, read.ref);
                return artifactKey(artifact.fileType, fileId);
              } catch {
                return undefined;
              }
            }),
          )
        ).filter((key): key is string => Boolean(key));
    const existingArtifactKeys = new Set([
      ...(context?.artifacts.map((artifact) => artifactKey(artifact.fileType, artifact.fileId)) ??
        []),
      ...directExistingArtifactKeys,
    ]);
    const staged = artifacts.map((artifact): StagedArtifact => {
      const fileId =
        normalizeString(artifact.fileId) ??
        (isDocumentArtifact(artifact.fileType)
          ? crypto.randomUUID().replace(/-/g, '')
          : (artifactIdFromContent(artifact) ?? createShortId()));
      const name =
        normalizeString(artifact.name) ??
        artifactNameFromContent(artifact) ??
        nameFromPath(artifact.path) ??
        fileId;
      const existing =
        context?.artifacts.find((item) => item.fileId === fileId) ??
        directExistingArtifacts.get(fileId);
      const moduleId = this.resolveArtifactModule(artifact, existing);
      const moduleIssues = this.validateArtifactModule(
        artifact,
        artifacts.indexOf(artifact),
        existing,
      );
      for (const issue of moduleIssues) {
        if (
          !issues.some(
            (current) =>
              current.artifactIndex === issue.artifactIndex && current.code === issue.code,
          )
        ) {
          issues.push(issue);
        }
      }
      if (moduleIssues.length) validation.ok = false;
      if (artifact.fileType === 'flow' && !moduleId) {
        issues.push({
          artifactIndex: artifacts.indexOf(artifact),
          severity: 'error',
          message: '流程必须选择实际业务模块（moduleId）。',
        });
        validation.ok = false;
      }
      const path = resolveStagedArtifactDisplayPath(
        { input: artifact, fileId, name },
        context?.modules,
      );
      return {
        input: isDocumentArtifact(artifact.fileType)
          ? { ...artifact, docType: artifact.docType ?? firstString(existing?.raw, ['docType']) }
          : artifact,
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
    const record = createStageRecord({
      id: stageId,
      kind: 'artifact',
      applicationId: this.applicationId,
      authContextHash: this.stageAuthContextHash,
      payload: staged,
      stepIds: staged.map((artifact) => `artifact:${artifact.fileId}`),
    });
    record.preparedRequest = await this.prepareArtifactWorkspaceCommit(
      staged,
      context?.application ?? (await this.getApplicationInfo()),
      stageId,
    );
    await this.stageRepository.put(record);
    return {
      ...validation,
      stageId,
      artifacts: staged.map((item, artifactIndex) => stageSummary(item, artifactIndex)),
    };
  }

  async commitStage(stageId: string): Promise<LocodeCommitResult> {
    return await this.stageRepository
      .withLease(stageId, async () => {
        const stage = await this.stageRepository.get<StagedArtifact[], LocodeCommitResult>(stageId);
        if (!stage || stage.kind !== 'artifact' || stage.applicationId !== this.applicationId) {
          throw new Error(`Unknown or expired Locode artifact stage: ${stageId}`);
        }
        if (stage.authContextHash !== this.stageAuthContextHash) {
          throw new Error(`Unknown or expired Locode artifact stage: ${stageId}`);
        }
        if (!Array.isArray(stage.payload) || stage.payload.length === 0) {
          throw new LocodeArtifactsRequiredError(
            `artifact stage ${stageId} is empty and cannot be committed.`,
          );
        }
        if (stage.state === 'completed' && stage.result) {
          return { ...stage.result, replayed: true };
        }
        for (const [index, artifact] of stage.payload.entries()) {
          this.assertSupportedArtifactModule(artifact.input.fileType, artifact.moduleId, index);
        }
        if (isRecord(stage.preparedRequest) && Array.isArray(stage.preparedRequest.operations)) {
          for (const [index, operation] of stage.preparedRequest.operations.entries()) {
            if (!isRecord(operation) || !isRecord(operation.draft)) continue;
            this.assertSupportedArtifactModule(
              operation.fileType,
              firstString(operation.draft, ['moduleId']),
              index,
            );
          }
        }
        stage.state = 'running';
        stage.error = undefined;
        stage.updatedAt = new Date().toISOString();
        await this.stageRepository.update(stage);
        try {
          const application = await this.getApplicationInfo();

          if (!stage.preparedRequest) {
            stage.preparedRequest = await this.prepareArtifactWorkspaceCommit(
              stage.payload,
              application,
              stage.id,
            );
            await this.stageRepository.update(stage);
          }
          const response = await this.client.request<unknown>(
            `/app/workspace/${encodeURIComponent(this.applicationId)}/commit`,
            { method: 'POST', body: stage.preparedRequest },
          );
          if (
            !isRecord(response) ||
            response.status !== 'committed' ||
            !firstString(response, ['revision'])
          ) {
            throw new Error(
              'Workspace commit did not return a valid receipt; retry this stage with the same request.',
            );
          }
          const committed: LocodeCommitResult['committed'] = stage.payload.map((artifact) => ({
            fileId: artifact.fileId,
            fileType: artifact.input.fileType,
            name: artifact.name,
            moduleId: artifact.moduleId,
            operation: artifact.operation,
            result: response,
            published: false,
            publishResult: null,
          }));
          const syncedArtifacts = stage.payload.map((artifact) => ({ artifact, result: response }));
          for (let index = 0; index < stage.steps.length; index += 1) {
            stage.steps[index]!.state = 'completed';
            stage.steps[index]!.result = committed[index];
            stage.steps[index]!.completedAt = new Date().toISOString();
          }
          await this.stageRepository.update(stage);
          const workspaceCheckpoint = {
            revision: String(response.revision),
            updatedAt: new Date().toISOString(),
          };
          await this.writeMcpWorkspaceChange(workspaceCheckpoint);
          const applicationMapWarnings: string[] = [];
          for (const { artifact } of syncedArtifacts) {
            const nodeId = normalizeString(artifact.input.applicationMapNodeId);
            const resourceId = normalizeString(artifact.input.applicationMapResourceId);
            if (!nodeId && !resourceId) continue;
            const binding: ApplicationMapSourceBinding = {
              type: 'file',
              refId: artifact.fileId,
              sourceKey: `file:${artifact.fileId}`,
              fileId: artifact.fileId,
              ...(artifact.path ? { path: artifact.path } : {}),
            };
            const warning =
              resourceId && artifact.input.fileType === 'api'
                ? await this.bindGeneratedImplementationResourceToApplicationMap(
                    resourceId,
                    binding,
                  )
                : nodeId
                  ? await this.bindGeneratedResourceToApplicationMap(nodeId, binding)
                  : 'API 工件指定了 applicationMapResourceId，但工件类型不是 api。';
            if (warning) applicationMapWarnings.push(warning);
          }
          const result: LocodeCommitResult = {
            stageId,
            committed,
            status: 'completed',
            replayed: false,
            expiresAt: stage.expiresAt,
            ...(workspaceCheckpoint ? { revision: workspaceCheckpoint.revision } : {}),
            ...(applicationMapWarnings.length > 0 ? { warnings: applicationMapWarnings } : {}),
          };
          stage.state = 'completed';
          stage.result = result;
          stage.updatedAt = new Date().toISOString();
          await this.stageRepository.update(stage);
          return result;
        } catch (error) {
          stage.state = 'failed';
          stage.error = error instanceof Error ? error.message : String(error);
          stage.updatedAt = new Date().toISOString();
          await this.stageRepository.update(stage);
          throw error;
        }
      })
      .finally(() => this.invalidateApplicationContext());
  }

  async listMenus(): Promise<LocodeMenuTreeResult> {
    return await this.menuService.listMenus();
  }

  async validateMenuOperations(
    operations: LocodeMenuOperation[],
  ): Promise<LocodeMenuValidationResult> {
    const result = await this.menuService.validateOperations(operations);
    if (result.ok) {
      result.issues.push(...(await this.validateMenusAgainstApplicationMap(operations)));
    }
    return result;
  }

  async stageMenuOperations(operations: LocodeMenuOperation[]): Promise<LocodeMenuStageResult> {
    const result = await this.menuService.stageOperations(operations);
    if (result.ok) {
      result.issues.push(...(await this.validateMenusAgainstApplicationMap(operations)));
    }
    return result;
  }

  async commitMenuStage(stageId: string): Promise<LocodeMenuCommitResult> {
    const staged = await this.stageRepository.get<StagedMenuOperationsForBinding>(stageId);
    const result = await this.menuService
      .commitStage(stageId)
      .finally(() => this.invalidateApplicationContext());
    if (result.replayed) return result;
    const warnings: string[] = [];
    for (const operation of staged?.payload.operations ?? []) {
      const menuItemId =
        normalizeString(operation.applicationMapMenuItemId) ??
        normalizeString(operation.applicationMapNodeId);
      const moduleId = normalizeString(operation.moduleId);
      if (!menuItemId || !moduleId || !['create', 'update', 'move'].includes(operation.action))
        continue;
      const warning = await this.bindGeneratedMenuItemToApplicationMap(menuItemId, {
        type: 'menu',
        refId: moduleId,
        sourceKey: `menu:${moduleId}`,
      });
      if (warning) warnings.push(warning);
    }
    return warnings.length > 0 ? { ...result, warnings } : result;
  }

  async listFileTree(): Promise<LocodeFileTreeResult> {
    const application = await this.getApplicationInfo();
    const storageState = await this.readSharedFileTreeManifest(application);
    return buildLocodeFileTreeResult(
      application,
      storageState.manifest.nodes,
      storageState.workspaceRevision,
    );
  }

  async validateFileOperations(
    operations: LocodeFileOperation[],
  ): Promise<LocodeFileOperationValidationResult> {
    const application = await this.getApplicationInfo();
    const storageState = await this.readSharedFileTreeManifest(application);
    const plannedIds = planFileOperationIds(storageState.manifest.nodes, operations);
    return evaluateFileOperationBatch(storageState.manifest.nodes, operations, plannedIds)
      .validation;
  }

  async stageFileOperations(
    operations: LocodeFileOperation[],
  ): Promise<LocodeFileOperationStageResult> {
    const application = await this.getApplicationInfo();
    const storageState = await this.readSharedFileTreeManifest(application);
    const plannedIds = planFileOperationIds(storageState.manifest.nodes, operations);
    const evaluation = evaluateFileOperationBatch(
      storageState.manifest.nodes,
      operations,
      plannedIds,
    );
    const { validation, preview } = evaluation;
    if (!validation.ok) {
      return {
        ...validation,
        preview,
        ...(storageState.workspaceRevision !== undefined
          ? { baseRevision: storageState.workspaceRevision }
          : {}),
      };
    }
    const stageId = createId('locode-file-op-stage');
    const baseRevision = storageState.workspaceRevision;
    await this.stageRepository.put(
      createStageRecord({
        id: stageId,
        kind: 'file-operation',
        applicationId: this.applicationId,
        authContextHash: this.stageAuthContextHash,
        payload: {
          operations,
          preview,
          plannedIds,
          ...(baseRevision !== undefined
            ? {
                baseRevision,
                workspaceOperationId: createId('locode-mcp-file-operation'),
                workspaceTransactionId: createId('locode-mcp-file-transaction'),
              }
            : {}),
        },
        stepIds: operations.map((_, index) => `operation:${index}`),
      }),
    );
    return {
      ...validation,
      stageId,
      preview,
      ...(baseRevision !== undefined ? { baseRevision } : {}),
    };
  }

  async commitFileOperationStage(stageId: string): Promise<LocodeFileOperationCommitResult> {
    return await this.stageRepository
      .withLease(stageId, async () => {
        const stage = await this.stageRepository.get<
          StagedFileOperationBatch,
          LocodeFileOperationCommitResult
        >(stageId);
        if (
          !stage ||
          stage.kind !== 'file-operation' ||
          stage.applicationId !== this.applicationId
        ) {
          throw new Error(`Unknown or expired Locode file operation stage: ${stageId}`);
        }
        if (stage.authContextHash !== this.stageAuthContextHash) {
          throw new Error(`Unknown or expired Locode file operation stage: ${stageId}`);
        }
        if (stage.state === 'completed' && stage.result) {
          return { ...stage.result, replayed: true };
        }
        const staged = stage.payload;
        stage.state = 'running';
        stage.error = undefined;
        stage.updatedAt = new Date().toISOString();
        await this.stageRepository.update(stage);
        try {
          const application = await this.getApplicationInfo();
          const committed = staged.preview;
          if (!stage.preparedRequest) {
            const state = await this.readSharedFileTreeManifest(application);
            if (state.workspaceRevision !== staged.baseRevision) {
              throw fileOperationStageStale('工作区版本已变化，请重新读取文件树并暂存操作。');
            }
            let nodes = [...state.manifest.nodes];
            const drafts = new Map<string, Record<string, unknown>>();
            for (let index = 0; index < staged.operations.length; index += 1) {
              const operation = staged.operations[index]!;
              const plannedIds = staged.plannedIds[index] ?? [];
              const issues = validateSingleFileOperation(nodes, operation, index, plannedIds);
              if (issues.length) throw new Error(issues.map((issue) => issue.message).join('; '));
              const applied = await this.applyFileOperation(nodes, operation, {
                application,
                operationIndex: index,
                plannedIds,
              });
              nodes = applied.nodes;
              for (const [id, draft] of applied.drafts) drafts.set(id, draft);
            }
            const oldNodes = new Map(state.manifest.nodes.map((node) => [node.id, node]));
            const nextIds = new Set(nodes.map((node) => node.id));
            const operations: Record<string, unknown>[] = [];
            for (const node of state.manifest.nodes) {
              if (!nextIds.has(node.id))
                operations.push({
                  kind: 'delete',
                  nodeId: node.id,
                  ...(node.type === 'file'
                    ? { fileType: node.fileType, remoteId: node.remoteId }
                    : {}),
                });
            }
            for (const node of nodes) {
              const draft = drafts.get(node.id);
              if (!draft && JSON.stringify(oldNodes.get(node.id)) === JSON.stringify(node))
                continue;
              operations.push({
                kind: draft ? 'upsert' : 'metadata',
                nodeId: node.id,
                node,
                ...(node.type === 'file'
                  ? { fileType: node.fileType, remoteId: node.remoteId }
                  : {}),
                ...(draft ? { draft, publish: false } : {}),
              });
            }
            staged.preparedManifest = {
              ...state.manifest,
              nodes,
              updatedAt: new Date().toISOString(),
            };
            if (
              drafts.size === 0 &&
              !operations.some((operation) => operation.kind === 'delete' && operation.fileType)
            ) {
              operations.splice(0, operations.length, {
                kind: 'replaceManifest',
                nodeId: '*',
                manifest: staged.preparedManifest,
              });
            }
            if (operations.length > 100)
              throw new Error('Too many draft changes; split the file operation stage.');
            stage.preparedRequest = JSON.parse(
              JSON.stringify({
                operationId: staged.workspaceOperationId ?? stage.id,
                transactionId: staged.workspaceTransactionId ?? stage.id,
                clientId: 'locode-mcp',
                baseRevision: staged.baseRevision,
                operations,
              }),
            );
            await this.stageRepository.update(stage);
          }
          const manifestToWrite = staged.preparedManifest!;
          let writeResult: SharedFileTreeWriteResult;
          try {
            const response = await this.client.request<unknown>(
              `/app/workspace/${encodeURIComponent(this.applicationId)}/commit`,
              { method: 'POST', body: stage.preparedRequest },
            );
            if (
              !isRecord(response) ||
              response.status !== 'committed' ||
              !firstString(response, ['revision'])
            ) {
              throw new Error('Workspace file operation commit returned an invalid receipt.');
            }
            writeResult = {
              revision: String(response.revision),
              idempotentReplay: response.idempotentReplay === true,
            };
          } catch (error) {
            if (error instanceof LocodeBackendError && error.status === 409)
              throw fileOperationStageStale(error.message);
            throw error;
          }
          for (let index = 0; index < stage.steps.length; index += 1) {
            stage.steps[index]!.state = 'completed';
            stage.steps[index]!.result = committed[index];
            stage.steps[index]!.completedAt = new Date().toISOString();
          }
          const fileTreeUpdatedAt = manifestToWrite.updatedAt;
          await this.writeMcpWorkspaceChange({
            updatedAt: fileTreeUpdatedAt,
            revision: writeResult.revision ?? fileTreeUpdatedAt,
          });
          const result: LocodeFileOperationCommitResult = {
            stageId,
            committed,
            status: 'completed',
            replayed: writeResult.idempotentReplay === true,
            expiresAt: stage.expiresAt,
            revision: writeResult.revision ?? fileTreeUpdatedAt,
          };
          stage.state = 'completed';
          stage.result = result;
          stage.updatedAt = new Date().toISOString();
          await this.stageRepository.update(stage);
          return result;
        } catch (error) {
          stage.state = 'failed';
          stage.error = error instanceof Error ? error.message : String(error);
          stage.updatedAt = new Date().toISOString();
          await this.stageRepository.update(stage);
          throw error;
        }
      })
      .finally(() => this.invalidateApplicationContext());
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
              ? [
                  ...diffJson(current.source ?? '', artifact.source ?? ''),
                  ...(artifact.content
                    ? diffJson(current.content, { ...current.content, ...artifact.content })
                    : []),
                ]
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

  async readApiTestContext(input: LocodeApiTestContextInput): Promise<LocodeApiTestContextResult> {
    const ref = await this.resolveArtifactRef({
      ...input,
      fileType: 'api',
    });
    if (ref.fileType !== 'api') {
      throw new Error('API test context only supports api drafts.');
    }
    const draft = await this.readArtifactDraft('/dde/info/draft/', ref.fileId);
    const document = backendDraftToGatewayDocument(draft, {
      id: ref.fileId,
      name: ref.name,
    });
    const api = describeGatewayApi(ref, document);
    const nodes = getGatewayNodes(document).map((node) => summarizeGatewayNode(node));
    const returnNode = getGatewayNodes(document).find(isGatewayReturnNode);
    return {
      ref,
      api,
      requestRoot: inferApiRequestRoot(api.method, api.requestBodyType),
      nodes,
      edges: getGatewayEdges(document),
      requestParams: extractGatewayRequestParams(document),
      ...(returnNode ? { returnNode: summarizeGatewayNode(returnNode) } : {}),
      existingTests: normalizeExistingApiTestCases(document.tests, {
        applicationId: this.applicationId,
        ref,
        api,
      }),
    };
  }

  async readApiSwaggerContext(
    input: LocodeApiSwaggerContextInput,
  ): Promise<LocodeApiSwaggerContextResult> {
    const ref = await this.resolveArtifactRef({
      ...input,
      fileType: 'api',
    });
    if (ref.fileType !== 'api') {
      throw new Error('API swagger context only supports api drafts.');
    }
    const draft = await this.readArtifactDraft('/dde/info/draft/', ref.fileId);
    const document = backendDraftToGatewayDocument(draft, {
      id: ref.fileId,
      name: ref.name,
    });
    const api = describeGatewayApi(ref, document);
    const inference = await inferGatewaySwaggerSchemas(document, {
      resolveMetadataTable: async (selector) => {
        const context = await this.databaseService.findMetadataTableContext(selector);
        return context
          ? {
              tableId: context.tableId,
              tableName: context.tableName,
              ...(context.tableLabelName ? { tableLabelName: context.tableLabelName } : {}),
              columns: context.columns,
            }
          : undefined;
      },
    });
    const swagger = buildGatewaySwaggerDocument(document, {
      fileId: ref.fileId,
      name: ref.name,
      method: api.method,
      path: api.path,
      inference,
    });
    const extProps = isRecord(draft) ? parseOptionalJsonObject(draft.extProps) : undefined;
    return {
      ref,
      api,
      requestRoot: inferApiRequestRoot(api.method, api.requestBodyType),
      requestParams: extractGatewayRequestParams(document),
      requestSchema: swagger.requestSchema,
      responseSchema: swagger.responseSchema,
      swagger: swagger as unknown as Record<string, unknown>,
      ...(extProps && Object.prototype.hasOwnProperty.call(extProps, 'swagger')
        ? { existingSwagger: extProps.swagger }
        : {}),
      warnings: swagger.warnings ?? [],
      nodeSchemas: inference.nodeSchemas,
      schemaSources: inference.schemaSources,
      unresolvedNodes: inference.unresolvedNodes,
    };
  }

  async saveApiSwaggerDocument(
    input: LocodeApiSwaggerSaveInput,
  ): Promise<LocodeApiSwaggerSaveResult> {
    const fileId = normalizeString(input.fileId);
    if (!fileId) throw new Error('fileId is required.');
    const ref = await this.resolveArtifactRef({ fileId, fileType: 'api' });
    if (ref.fileType !== 'api') {
      throw new Error('Swagger can only be saved to api drafts.');
    }
    const draft = await this.readArtifactDraft('/dde/info/draft/', ref.fileId);
    const document = backendDraftToGatewayDocument(draft, {
      id: ref.fileId,
      name: ref.name,
    });
    const api = describeGatewayApi(ref, document);
    const inference = await inferGatewaySwaggerSchemas(document, {
      resolveMetadataTable: async (selector) => {
        const context = await this.databaseService.findMetadataTableContext(selector);
        return context
          ? {
              tableId: context.tableId,
              tableName: context.tableName,
              ...(context.tableLabelName ? { tableLabelName: context.tableLabelName } : {}),
              columns: context.columns,
            }
          : undefined;
      },
    });
    const swagger = buildGatewaySwaggerDocument(document, {
      fileId: ref.fileId,
      name: ref.name,
      method: api.method,
      path: api.path,
      inference,
    });
    const rawDraft = isRecord(draft) ? draft : {};
    const extProps = parseOptionalJsonObject(rawDraft.extProps) ?? {};
    const application = await this.getApplicationInfo();
    const moduleId = ref.moduleId ?? firstString(rawDraft, ['moduleId']);
    this.assertSupportedArtifactModule('api', moduleId, 0);
    const artifact: StagedArtifact = {
      input: {
        fileType: 'api',
        fileId: ref.fileId,
        name: ref.name,
        content: document as unknown as Record<string, unknown>,
      },
      fileId: ref.fileId,
      name: ref.name,
      moduleId,
      path: ref.path,
      operation: 'update',
    };
    const result = await this.client
      .request('/dde/info/draft', {
        method: 'PUT',
        body: {
          ...rawDraft,
          optApiId: ref.fileId,
          applicationId: this.applicationId,
          moduleId,
          optName: ref.name,
          dataOptDescJson: gatewayDocumentToBackendFlow(document),
          schemaProps: buildGatewaySchemaProps(document),
          extProps: mergeGatewaySwaggerExtProps(buildGatewayExtProps(document, extProps), swagger),
          routeUrl: getGatewayRouteUrl(document),
          taskType: document.meta?.taskType ?? 'G',
          taskCron: document.meta?.taskCron,
          requestBodyType: document.meta?.requestBodyType,
          optDesc: document.meta?.optDesc,
          exitWhenError: document.meta?.exitWhenError,
          logLevel: document.meta?.logLevel,
          apiTag: document.meta?.apiTag,
          fakeData: document.meta?.fakeData,
          ...(application.topUnit ? { topUnit: application.topUnit } : {}),
          ...(application.appName ? { appName: application.appName } : {}),
        },
      })
      .finally(() => this.invalidateApplicationContext());
    const persistedResult: LocodeApiSwaggerSaveResult = {
      fileId: ref.fileId,
      ...(ref.path ? { path: ref.path } : {}),
      method: api.method,
      routePath: api.path,
      swagger: swagger as unknown as Record<string, unknown>,
      warnings: swagger.warnings ?? [],
      result,
    };
    const revision = await this.syncPersistedArtifactWorkspace(
      artifact,
      result,
      application,
      persistedResult,
    );
    return { ...persistedResult, ...(revision ? { revision } : {}) };
  }

  async validateApiStatic(
    input: LocodeApiTestContextInput,
  ): Promise<LocodeApiStaticValidationResult> {
    const ref = await this.resolveArtifactRef({
      ...input,
      fileType: 'api',
    });
    if (ref.fileType !== 'api') {
      throw new Error('API static validation only supports api drafts.');
    }
    const draft = await this.readArtifactDraft('/dde/info/draft/', ref.fileId);
    const document = backendDraftToGatewayDocument(draft, {
      id: ref.fileId,
      name: ref.name,
    });
    const api = describeGatewayApi(ref, document);
    const validation = validateGatewayApiStaticDocument(document);
    return {
      ref,
      api,
      ok: validation.ok,
      checkedCategories: validation.checkedCategories as LocodeApiStaticCheckCategory[],
      issues: validation.issues.map((issue) => ({
        ruleId: issue.ruleId,
        category: issue.category as LocodeApiStaticCheckCategory,
        severity: issue.severity,
        message: issue.message,
        ...(issue.target ? { target: issue.target } : {}),
        ...(issue.nodeId ? { nodeId: issue.nodeId } : {}),
        ...(issue.edgeId ? { edgeId: issue.edgeId } : {}),
        ...(issue.expected !== undefined ? { expected: issue.expected } : {}),
        ...(issue.actual !== undefined ? { actual: issue.actual } : {}),
      })),
    };
  }

  async saveApiTestCases(
    input: LocodeApiTestCasesSaveInput,
  ): Promise<LocodeApiTestCasesSaveResult> {
    const fileId = normalizeString(input.fileId);
    if (!fileId) throw new Error('fileId is required.');
    if (!Array.isArray(input.cases) || input.cases.length === 0) {
      throw new Error('cases must contain at least one test case.');
    }

    const ref = await this.resolveArtifactRef({ fileId, fileType: 'api' });
    if (ref.fileType !== 'api') {
      throw new Error('API test cases can only be saved to api drafts.');
    }
    const draft = await this.readArtifactDraft('/dde/info/draft/', ref.fileId);
    const document = backendDraftToGatewayDocument(draft, {
      id: ref.fileId,
      name: ref.name,
    });
    const api = describeGatewayApi(ref, document);
    const existing = normalizeExistingApiTestCases(document.tests, {
      applicationId: this.applicationId,
      ref,
      api,
    });
    const incoming = input.cases
      .map((testCase, index) =>
        normalizeIncomingApiTestCase(testCase, index, {
          applicationId: this.applicationId,
          ref,
          api,
          requestRoot: inferApiRequestRoot(api.method, api.requestBodyType),
        }),
      )
      .map(sanitizeApiTestCaseLastRun)
      .filter((testCase) => !isLowValueGeneratedApiTestCase(testCase));
    if (incoming.length === 0) {
      throw new Error('cases must contain at least one enabled executable or static test case.');
    }
    const replaceAiGenerated = input.replaceAiGenerated !== false;
    const incomingKinds = new Set(incoming.map((testCase) => getApiCaseContentKind(testCase)));
    const retained = replaceAiGenerated
      ? existing.filter(
          (testCase) =>
            testCase.source !== 'ai' || !incomingKinds.has(getApiCaseContentKind(testCase)),
        )
      : existing;
    const replacedCount = existing.length - retained.length;
    const nextCases = replaceAiGenerated
      ? [...retained, ...incoming]
      : upsertApiTestCases(retained, incoming);

    const application = await this.getApplicationInfo();
    const artifact: StagedArtifact = {
      input: {
        fileType: 'api',
        fileId: ref.fileId,
        name: ref.name,
        content: {
          ...document,
          tests: nextCases,
        } as unknown as Record<string, unknown>,
      },
      fileId: ref.fileId,
      name: ref.name,
      moduleId: ref.moduleId ?? firstString(ref.raw, ['moduleId']),
      path: ref.path,
      operation: 'update',
    };
    const writeResult = await this.writeArtifact(artifact, application);

    const stats = buildApiTestStats(nextCases);
    const persistedResult: LocodeApiTestCasesSaveResult = {
      fileId: ref.fileId,
      ...(ref.path ? { path: ref.path } : {}),
      method: api.method,
      routePath: api.path,
      savedCount: incoming.length,
      replacedCount,
      total: nextCases.length,
      stats,
      cases: nextCases,
    };
    try {
      await this.writeTestCenterStats(ref, stats);
    } catch (error) {
      throw new LocodePartialWriteError(error, {
        result: persistedResult,
        completedCount: 1,
        failureTarget: '测试中心统计',
      });
    }
    const revision = await this.syncPersistedArtifactWorkspace(
      artifact,
      writeResult,
      application,
      persistedResult,
    );
    return { ...persistedResult, ...(revision ? { revision } : {}) };
  }

  async readPageTestContext(
    input: LocodePageTestContextInput,
  ): Promise<LocodePageTestContextResult> {
    const ref = await this.resolveArtifactRef({
      ...input,
      fileType: 'page',
    });
    if (ref.fileType !== 'page' && ref.fileType !== 'mobile') {
      throw new Error('Page test context only supports page/mobile drafts.');
    }
    const draft = await this.readArtifactDraft('/page/info/draft/', ref.fileId);
    const document = mergeLocodePageDraftToSchema(isRecord(draft) ? draft : {});
    return {
      ref,
      page: describePage(ref, document),
      components: summarizePageComponents(document),
      buttons: summarizePageButtons(document),
      forms: summarizePageForms(document),
      tables: summarizePageTables(document),
      dialogs: summarizePageDialogs(document),
      gatewayCalls: summarizePageGatewayCalls(document),
      existingTests: normalizeExistingPageTestCases(document.tests, {
        applicationId: this.applicationId,
        ref,
      }),
    };
  }

  async validatePageStatic(
    input: LocodePageTestContextInput,
  ): Promise<LocodePageStaticValidationResult> {
    const ref = await this.resolveArtifactRef({
      ...input,
      fileType: 'page',
    });
    if (ref.fileType !== 'page' && ref.fileType !== 'mobile') {
      throw new Error('Page static validation only supports page/mobile drafts.');
    }
    const draft = await this.readArtifactDraft('/page/info/draft/', ref.fileId);
    const document = mergeLocodePageDraftToSchema(isRecord(draft) ? draft : {});
    const validation = validatePageStaticDocument(document);
    return {
      ref,
      page: describePage(ref, document),
      ok: validation.ok,
      checkedCategories: validation.checkedCategories as LocodePageStaticCheckCategory[],
      issues: validation.issues.map((issue) => ({
        ruleId: issue.ruleId,
        category: issue.category as LocodePageStaticCheckCategory,
        severity: issue.severity,
        message: issue.message,
        ...(issue.target ? { target: issue.target } : {}),
        ...(issue.nodeId ? { nodeId: issue.nodeId } : {}),
        ...(issue.expected !== undefined ? { expected: issue.expected } : {}),
        ...(issue.actual !== undefined ? { actual: issue.actual } : {}),
      })),
    };
  }

  async savePageTestCases(
    input: LocodePageTestCasesSaveInput,
  ): Promise<LocodePageTestCasesSaveResult> {
    const fileId = normalizeString(input.fileId);
    if (!fileId) throw new Error('fileId is required.');
    if (!Array.isArray(input.cases) || input.cases.length === 0) {
      throw new Error('cases must contain at least one test case.');
    }

    const ref = await this.resolveArtifactRef({ fileId, fileType: 'page' });
    if (ref.fileType !== 'page' && ref.fileType !== 'mobile') {
      throw new Error('Page test cases can only be saved to page/mobile drafts.');
    }
    const draft = await this.readArtifactDraft('/page/info/draft/', ref.fileId);
    const rawDraft = isRecord(draft) ? draft : {};
    const document = mergeLocodePageDraftToSchema(rawDraft);
    const existing = normalizeExistingPageTestCases(document.tests, {
      applicationId: this.applicationId,
      ref,
    });
    const incoming = input.cases.map((testCase, index) =>
      normalizeIncomingPageTestCase(testCase, index, {
        applicationId: this.applicationId,
        ref,
      }),
    );
    const replaceAiGenerated = input.replaceAiGenerated !== false;
    const incomingKinds = new Set(incoming.map((testCase) => getPageCaseContentKind(testCase)));
    const retained = replaceAiGenerated
      ? existing.filter(
          (testCase) =>
            testCase.source !== 'ai' || !incomingKinds.has(getPageCaseContentKind(testCase)),
        )
      : existing;
    const replacedCount = existing.length - retained.length;
    const nextCases = replaceAiGenerated
      ? [...retained, ...incoming]
      : upsertPageTestCases(retained, incoming);

    const application = await this.getApplicationInfo();
    const artifact: StagedArtifact = {
      input: {
        fileType: ref.fileType,
        fileId: ref.fileId,
        name: ref.name,
        content: {
          ...document,
          tests: nextCases,
        } as unknown as Record<string, unknown>,
      },
      fileId: ref.fileId,
      name: ref.name,
      moduleId: ref.moduleId ?? firstString(ref.raw, ['moduleId']),
      path: ref.path,
      operation: 'update',
    };
    const writeResult = await this.writeArtifact(artifact, application);

    const stats = buildPageTestStats(ref, nextCases);
    const persistedResult: LocodePageTestCasesSaveResult = {
      fileId: ref.fileId,
      ...(ref.path ? { path: ref.path } : {}),
      savedCount: incoming.length,
      replacedCount,
      total: nextCases.length,
      stats,
      cases: nextCases,
    };
    try {
      await this.writeTestCenterStats(ref, stats);
    } catch (error) {
      throw new LocodePartialWriteError(error, {
        result: persistedResult,
        completedCount: 1,
        failureTarget: '测试中心统计',
      });
    }
    const revision = await this.syncPersistedArtifactWorkspace(
      artifact,
      writeResult,
      application,
      persistedResult,
    );
    return { ...persistedResult, ...(revision ? { revision } : {}) };
  }

  async runSavedTestCases(
    input: LocodeSavedTestCasesRunInput = {},
  ): Promise<LocodeSavedTestCasesRunResult> {
    const targetIds = normalizeSavedTestRunTargetIds(input);
    if (targetIds.length === 0) {
      throw new Error('fileId or targetIds is required.');
    }
    const runId = Date.now();
    const timeoutMs = normalizeRunTimeoutMs(input.timeoutMs);
    const deadline = Date.now() + timeoutMs;
    const targetResults: LocodeSavedTestTargetRunResult[] = [];
    const failures: LocodeSavedTestRunFailure[] = [];

    for (const targetId of targetIds) {
      if (Date.now() > deadline) {
        return {
          status: 'timeout',
          runId,
          totals: mergeSavedTestStats(targetResults),
          failures: failures.slice(0, MAX_SAVED_TEST_FAILURES),
          targetResults,
        };
      }
      try {
        const result = await this.runSavedTestTarget(targetId);
        targetResults.push(result.targetResult);
        failures.push(...result.failures);
      } catch (error) {
        const failure = {
          targetFileId: targetId,
          error: errorToMessage(error),
        };
        failures.push(failure);
        targetResults.push({
          targetFileId: targetId,
          stats: { ...EMPTY_TEST_STATS },
        });
      }
    }

    return {
      status: 'completed',
      runId,
      totals: mergeSavedTestStats(targetResults),
      failures: failures.slice(0, MAX_SAVED_TEST_FAILURES),
      targetResults,
    };
  }

  private async runSavedTestTarget(targetId: string): Promise<{
    targetResult: LocodeSavedTestTargetRunResult;
    failures: LocodeSavedTestRunFailure[];
  }> {
    const ref = await this.resolveSavedTestTargetRef(targetId);
    if (ref.fileType === 'api') {
      return await this.runSavedApiTestTarget(ref);
    }
    if (ref.fileType === 'page' || ref.fileType === 'mobile') {
      return await this.runSavedPageTestTarget(ref);
    }
    throw new Error(`Unsupported test target file type: ${ref.fileType}`);
  }

  private async resolveSavedTestTargetRef(targetId: string): Promise<LocodeArtifactRef> {
    const normalizedTargetId = normalizeString(targetId);
    if (!normalizedTargetId) throw new Error('targetId is required.');
    const contextRef = await this.resolveArtifactRef({ fileId: normalizedTargetId }).catch(
      () => undefined,
    );
    if (contextRef) return contextRef;
    const apiRef = await this.resolveArtifactRef({
      fileId: normalizedTargetId,
      fileType: 'api',
    });
    try {
      await this.readArtifactDraft('/dde/info/draft/', apiRef.fileId);
      return apiRef;
    } catch {
      return await this.resolveArtifactRef({ fileId: normalizedTargetId, fileType: 'page' });
    }
  }

  private async runSavedApiTestTarget(ref: LocodeArtifactRef): Promise<{
    targetResult: LocodeSavedTestTargetRunResult;
    failures: LocodeSavedTestRunFailure[];
  }> {
    const draft = await this.readArtifactDraft('/dde/info/draft/', ref.fileId);
    const document = backendDraftToGatewayDocument(draft, {
      id: ref.fileId,
      name: ref.name,
    });
    const api = describeGatewayApi(ref, document);
    const cases = normalizeExistingApiTestCases(document.tests, {
      applicationId: this.applicationId,
      ref,
      api,
      preserveLowValueGenerated: true,
    });
    const nextCases: LocodeApiTestCaseDraft[] = [];
    for (const testCase of cases) {
      if (!testCase.enabled) {
        nextCases.push(testCase);
        continue;
      }
      const lastRun = await runSavedApiTestCase(testCase, {
        document,
        runGateway: (input) => this.runGateway(input),
      });
      nextCases.push({ ...testCase, lastRun });
    }

    const application = await this.getApplicationInfo();
    await this.writeArtifact(
      {
        input: {
          fileType: 'api',
          fileId: ref.fileId,
          name: ref.name,
          content: {
            ...document,
            tests: nextCases,
          } as unknown as Record<string, unknown>,
        },
        fileId: ref.fileId,
        name: ref.name,
        moduleId: ref.moduleId ?? firstString(ref.raw, ['moduleId']),
        path: ref.path,
        operation: 'update',
      },
      application,
    );

    const stats = buildSavedTestStats('api', nextCases);
    await this.writeTestCenterStats(ref, stats);
    const targetResult: LocodeSavedTestTargetRunResult = {
      targetFileId: ref.fileId,
      targetName: ref.name,
      targetFileType: 'api',
      stats,
    };
    return {
      targetResult,
      failures: collectSavedRunFailures(targetResult, nextCases),
    };
  }

  private async runSavedPageTestTarget(ref: LocodeArtifactRef): Promise<{
    targetResult: LocodeSavedTestTargetRunResult;
    failures: LocodeSavedTestRunFailure[];
  }> {
    const draft = await this.readArtifactDraft('/page/info/draft/', ref.fileId);
    const rawDraft = isRecord(draft) ? draft : {};
    const document = mergeLocodePageDraftToSchema(rawDraft);
    const cases = normalizeExistingPageTestCases(document.tests, {
      applicationId: this.applicationId,
      ref,
    });
    const nextCases: LocodePageTestCaseDraft[] = [];
    for (const testCase of cases) {
      if (!testCase.enabled) {
        nextCases.push(testCase);
        continue;
      }
      const lastRun = await runSavedPageTestCase(testCase, document);
      nextCases.push({ ...testCase, lastRun });
    }

    const application = await this.getApplicationInfo();
    await this.writeArtifact(
      {
        input: {
          fileType: ref.fileType,
          fileId: ref.fileId,
          name: ref.name,
          content: {
            ...document,
            tests: nextCases,
          } as unknown as Record<string, unknown>,
        },
        fileId: ref.fileId,
        name: ref.name,
        moduleId: ref.moduleId ?? firstString(ref.raw, ['moduleId']),
        path: ref.path,
        operation: 'update',
      },
      application,
    );

    const targetFileType = ref.fileType === 'mobile' ? 'mobile' : 'page';
    const stats = buildSavedTestStats(targetFileType, nextCases);
    await this.writeTestCenterStats(ref, stats);
    const targetResult: LocodeSavedTestTargetRunResult = {
      targetFileId: ref.fileId,
      targetName: ref.name,
      targetFileType,
      stats,
    };
    return {
      targetResult,
      failures: collectSavedRunFailures(targetResult, nextCases),
    };
  }

  async listDatabaseResources(): Promise<LocodeDatabaseResourceListResult> {
    return await this.databaseService.listResources();
  }

  async readDatabaseContext(
    input: LocodeDatabaseReadContextInput = {},
  ): Promise<LocodeDatabaseReadContextResult> {
    return await this.databaseService.readContext(input);
  }

  async listDictionaries(
    input: LocodeDictionaryListInput = {},
  ): Promise<LocodeDictionaryListResult> {
    return await this.databaseService.listDictionaries(input);
  }

  async readDictionary(input: LocodeDictionaryReadInput): Promise<LocodeDictionaryReadResult> {
    return await this.databaseService.readDictionary(input);
  }

  async createDictionary(
    input: LocodeDictionaryCreateInput,
  ): Promise<LocodeDictionaryMutationResult> {
    return await this.databaseService.createDictionary(input);
  }

  async updateDictionary(
    input: LocodeDictionaryUpdateInput,
  ): Promise<LocodeDictionaryMutationResult> {
    return await this.databaseService.updateDictionary(input);
  }

  async updateDatabaseMetadataColumns(
    input: LocodeDatabaseMetadataColumnsUpdateInput,
  ): Promise<LocodeDatabaseMetadataColumnsUpdateResult> {
    return await this.databaseService.updateMetadataColumns(input);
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

  async createDatabaseDraftTable(
    input: LocodeDatabaseDraftTableCreateInput,
  ): Promise<LocodeDatabaseDraftTableMutationResult> {
    return await this.databaseService.createDraftTable(input);
  }

  async saveDatabaseDraftTableColumns(
    input: LocodeDatabaseDraftTableColumnsSaveInput,
  ): Promise<LocodeDatabaseDraftTableMutationResult> {
    return await this.databaseService.saveDraftTableColumns(input);
  }

  async previewDatabasePublishTableSql(
    input: LocodeDatabasePublishTableInput,
  ): Promise<LocodeDatabasePublishSqlPreviewResult> {
    return await this.databaseService.previewPublishTableSql(input);
  }

  async publishDatabaseTable(
    input: LocodeDatabasePublishTableInput,
  ): Promise<LocodeDatabasePublishTableResult> {
    return await this.databaseService.publishTable(input);
  }

  async syncDatabaseMetadata(
    input: LocodeDatabaseMetadataSyncInput,
  ): Promise<LocodeDatabaseMetadataSyncResult> {
    return await this.databaseService.syncMetadata(input);
  }

  async saveDatabaseMetadataRelation(
    input: LocodeDatabaseMetadataRelationSaveInput,
  ): Promise<LocodeDatabaseMetadataRelationSaveResult> {
    return await this.databaseService.saveMetadataRelation(input);
  }

  async runGateway(input: LocodeGatewayRunInput): Promise<LocodeGatewayRunResult> {
    const ref = await this.resolveArtifactRef({ fileId: input.fileId, fileType: 'api' });
    return await this.gatewayRuntimeService.run({ ...input, fileId: ref.fileId });
  }

  async listFlowInstances(
    input: LocodeFlowListInstancesInput = {},
  ): Promise<LocodeFlowListInstancesResult> {
    const flowCode = normalizeString(input.flowCode);
    const ref = flowCode
      ? await this.resolveArtifactRef({ fileId: flowCode, fileType: 'flow' })
      : undefined;
    return await this.flowRuntimeService.listInstances({
      ...input,
      ...(ref ? { flowCode: ref.fileId } : {}),
    });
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
    await this.writeMcpStatus(input);
  }

  async recordMcpActivity(
    input: Omit<McpActivityEventV1, 'schemaVersion' | 'applicationId' | 'statusScope' | 'source'>,
  ): Promise<McpActivityEventV1> {
    const activity: McpActivityEventV1 = {
      schemaVersion: 1,
      ...input,
      applicationId: this.applicationId,
      statusScope: this.mcpStatusScope ?? 'legacy',
      source: {
        clientId: this.mcpClientId,
        clientName: this.mcpClientName,
        transport: 'stdio',
      },
    };
    if (
      this.mcpActivityReportedIds.has(activity.eventId) ||
      this.mcpActivityOutbox.has(activity.eventId)
    ) {
      return activity;
    }
    if (this.mcpActivityOutbox.size === 0 && (await this.sendMcpActivity(activity))) {
      this.markMcpActivityReported(activity.eventId);
      return activity;
    }
    this.enqueueMcpActivity(activity);
    return activity;
  }

  private async validateArtifactsAgainstApplicationMap(
    artifacts: LocodeArtifactInput[],
  ): Promise<LocodeArtifactValidationIssue[]> {
    const state = await this.tryReadApplicationMapState();
    if (!state?.baseline) return [];
    const baseline = state.baseline;
    const nodes = new Map(baseline.graph.nodes.map((node) => [node.id, node]));
    const issues: LocodeArtifactValidationIssue[] = [];
    artifacts.forEach((artifact, artifactIndex) => {
      if (artifact.fileType === 'api') {
        const resourceId = normalizeString(artifact.applicationMapResourceId);
        const reason = normalizeString(artifact.deviationReason);
        if (!resourceId) {
          issues.push({
            artifactIndex,
            severity: 'warning',
            code: 'APPLICATION_MAP_RESOURCE_UNSPECIFIED',
            target: 'applicationMapResourceId',
            message: `已确认应用地图基线 v${state.baseline!.version}，但该 API 未指定 applicationMapResourceId。${reason ? ` 偏离原因：${reason}` : ''}`,
          });
          return;
        }
        const resource = state.baseline!.graph.implementationResources.find(
          (item) => item.id === resourceId,
        );
        if (!resource) {
          issues.push({
            artifactIndex,
            severity: 'warning',
            code: 'APPLICATION_MAP_RESOURCE_NOT_IN_BASELINE',
            target: 'applicationMapResourceId',
            message: `实现资源 ${resourceId} 不在当前基线中。${reason ? ` 偏离原因：${reason}` : ''}`,
          });
        }
        return;
      }
      const expectedKind = ['page', 'mobile', 'react-page'].includes(artifact.fileType)
        ? 'surface'
        : undefined;
      if (!expectedKind) return;
      const nodeId = normalizeString(artifact.applicationMapNodeId);
      const reason = normalizeString(artifact.deviationReason);
      if (!nodeId) {
        issues.push({
          artifactIndex,
          severity: 'warning',
          code: 'APPLICATION_MAP_NODE_UNSPECIFIED',
          target: 'applicationMapNodeId',
          message: `已确认基线 v${state.baseline!.version}，但该 ${artifact.fileType} 未指定规划节点。可继续生成，并说明偏离原因。${reason ? ` 原因：${reason}` : ''}`,
        });
        return;
      }
      const node = nodes.get(nodeId);
      if (!node) {
        issues.push({
          artifactIndex,
          severity: 'warning',
          code: 'APPLICATION_MAP_NODE_NOT_IN_BASELINE',
          target: 'applicationMapNodeId',
          message: `规划节点 ${nodeId} 不在当前基线中。可继续生成，并说明偏离原因。${reason ? ` 原因：${reason}` : ''}`,
        });
        return;
      }
      if (
        node.kind !== expectedKind ||
        (expectedKind === 'surface' && 'surfaceKind' in node && node.surfaceKind !== 'page')
      ) {
        issues.push({
          artifactIndex,
          severity: 'warning',
          code: 'APPLICATION_MAP_NODE_KIND_MISMATCH',
          target: 'applicationMapNodeId',
          message: `规划节点 ${node.title} 类型为 ${node.kind}，与 ${artifact.fileType} 不一致。${reason ? ` 偏离原因：${reason}` : ''}`,
        });
      }
      const fileId = normalizeString(artifact.fileId) ?? artifactIdFromContent(artifact);
      if (node.binding?.refId && fileId && node.binding.refId !== fileId) {
        issues.push({
          artifactIndex,
          severity: 'warning',
          code: 'APPLICATION_MAP_BINDING_CONFLICT',
          target: 'applicationMapNodeId',
          message: `规划节点 ${node.title} 已绑定 ${node.binding.refId}，本次资源为 ${fileId}；提交后不会覆盖现有绑定。`,
        });
      }
    });
    return issues;
  }

  private async validateMenusAgainstApplicationMap(
    operations: LocodeMenuOperation[],
  ): Promise<import('./types.js').LocodeMenuOperationIssue[]> {
    const state = await this.tryReadApplicationMapState();
    if (!state?.baseline) return [];
    const baseline = state.baseline;
    return operations.flatMap((operation, operationIndex) => {
      if (!['create', 'update', 'move'].includes(operation.action)) return [];
      const legacyNodeId = normalizeString(operation.applicationMapNodeId);
      const menuItemId = normalizeString(operation.applicationMapMenuItemId) ?? legacyNodeId;
      const reason = normalizeString(operation.deviationReason);
      if (!menuItemId) {
        return [
          {
            operationIndex,
            severity: 'warning' as const,
            message: `已确认应用地图基线 v${baseline.version}，但菜单操作未指定 applicationMapMenuItemId。${reason ? ` 偏离原因：${reason}` : ''}`,
          },
        ];
      }
      const menu = baseline.graph.nodes.find(
        (node): node is ApplicationMapMenuNode =>
          node.kind === 'menu' &&
          'items' in node &&
          node.items.some((item) => item.id === menuItemId),
      );
      if (!menu) {
        return [
          {
            operationIndex,
            severity: 'warning' as const,
            message: `规划菜单项 ${menuItemId} 不在当前基线中。${reason ? ` 偏离原因：${reason}` : ''}`,
          },
        ];
      }
      return [];
    });
  }

  private async bindGeneratedMenuItemToApplicationMap(
    menuItemId: string,
    binding: ApplicationMapSourceBinding,
  ): Promise<string | undefined> {
    try {
      const state = await this.readApplicationMapState();
      const draft = cloneApplicationMapValue(state.draft);
      const menu = draft.nodes.find(
        (node) => node.kind === 'menu' && node.items.some((item) => item.id === menuItemId),
      );
      if (!menu || menu.kind !== 'menu') {
        return `地图规划菜单项 ${menuItemId} 已不存在，菜单已生成但未自动绑定。`;
      }
      const itemIndex = menu.items.findIndex((item) => item.id === menuItemId);
      const item = menu.items[itemIndex]!;
      if (item.binding?.refId === binding.refId) return undefined;
      if (item.binding?.refId && item.binding.refId !== binding.refId) {
        return `地图菜单项 ${item.title} 已绑定 ${item.binding.refId}，菜单 ${binding.refId} 已生成但绑定待人工处理。`;
      }
      menu.items[itemIndex] = { ...item, binding, syncStatus: 'unreviewed' };
      const next = await this.client
        .request<ApplicationMapState>(
          `/app/module/applicationMap/${encodeURIComponent(this.applicationId)}`,
          {
            method: 'PUT',
            body: { expectedRevision: state.revision, schemaVersion: 2, draft },
          },
        )
        .finally(() => this.invalidateApplicationContext());
      await this.writeMcpApplicationMapChange(next.revision);
      return undefined;
    } catch (error) {
      return `菜单已生成，但应用地图菜单项自动绑定失败：${error instanceof Error ? error.message : String(error)}`;
    }
  }

  private async bindGeneratedResourceToApplicationMap(
    nodeId: string,
    binding: ApplicationMapSourceBinding,
  ): Promise<string | undefined> {
    try {
      const state = await this.readApplicationMapState();
      const nodeIndex = state.draft.nodes.findIndex((node) => node.id === nodeId);
      if (nodeIndex < 0) return `地图规划节点 ${nodeId} 已不存在，资源已生成但未自动绑定。`;
      const currentNode = state.draft.nodes[nodeIndex]!;
      if (currentNode.binding?.refId === binding.refId) return undefined;
      if (currentNode.binding?.refId && currentNode.binding.refId !== binding.refId) {
        return `地图节点 ${currentNode.title} 已绑定 ${currentNode.binding.refId}，资源 ${binding.refId} 已生成但绑定待人工处理。`;
      }
      const draft = cloneApplicationMapValue(state.draft);
      Object.assign(draft.nodes[nodeIndex]!, { binding, syncStatus: 'unreviewed' });
      const next = await this.client
        .request<ApplicationMapState>(
          `/app/module/applicationMap/${encodeURIComponent(this.applicationId)}`,
          {
            method: 'PUT',
            body: { expectedRevision: state.revision, schemaVersion: state.schemaVersion, draft },
          },
        )
        .finally(() => this.invalidateApplicationContext());
      await this.writeMcpApplicationMapChange(next.revision);
      return undefined;
    } catch (error) {
      return `资源已生成，但应用地图自动绑定失败：${error instanceof Error ? error.message : String(error)}`;
    }
  }

  private async bindGeneratedImplementationResourceToApplicationMap(
    resourceId: string,
    binding: ApplicationMapSourceBinding,
  ): Promise<string | undefined> {
    try {
      const state = await this.readApplicationMapState();
      const resourceIndex = state.draft.implementationResources.findIndex(
        (resource) => resource.id === resourceId,
      );
      if (resourceIndex < 0) return `地图实现资源 ${resourceId} 已不存在，API 已生成但未自动绑定。`;
      const resource = state.draft.implementationResources[resourceIndex]!;
      if (resource.binding?.refId === binding.refId) return undefined;
      if (
        resource.binding?.refId &&
        resource.binding.refId !== resource.id &&
        resource.binding.refId !== binding.refId
      ) {
        return `地图实现资源 ${resource.title} 已绑定 ${resource.binding.refId}，API ${binding.refId} 已生成但绑定待人工处理。`;
      }
      const draft = cloneApplicationMapValue(state.draft);
      draft.implementationResources[resourceIndex] = {
        ...draft.implementationResources[resourceIndex]!,
        binding,
        syncStatus: 'unreviewed',
      };
      const next = await this.client
        .request<ApplicationMapState>(
          `/app/module/applicationMap/${encodeURIComponent(this.applicationId)}`,
          {
            method: 'PUT',
            body: { expectedRevision: state.revision, schemaVersion: 2, draft },
          },
        )
        .finally(() => this.invalidateApplicationContext());
      await this.writeMcpApplicationMapChange(next.revision);
      return undefined;
    } catch (error) {
      return `API 已生成，但应用地图实现资源自动绑定失败：${error instanceof Error ? error.message : String(error)}`;
    }
  }

  private async readApplicationMapState(): Promise<ApplicationMapState> {
    const state = await this.client.request<ApplicationMapState>(
      `/app/module/applicationMap/${encodeURIComponent(this.applicationId)}`,
    );
    const validation = validateApplicationMapState(state);
    if (!validation.ok) {
      throw new Error(
        `Invalid application map state: ${validation.issues.map((issue) => issue.message).join('; ')}`,
      );
    }
    return normalizeApplicationMapState(state);
  }

  private async tryReadApplicationMapState(): Promise<ApplicationMapState | undefined> {
    try {
      return await this.readApplicationMapState();
    } catch {
      // Baseline constraints are intentionally soft and must stay compatible with
      // Locode servers that have not deployed the application-map endpoint yet.
      return undefined;
    }
  }

  private async getApplicationMapSummary(): Promise<LocodeApplicationMapSummary> {
    return summarizeApplicationMapState(await this.readApplicationMapState());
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
    const displayPathMap = await this.readSharedFileTreeManifest(application).then((state) =>
      buildSharedFileTreeDisplayPathMap(state.manifest.nodes),
    );
    const [pages, apis, flows, documents] = await Promise.all([
      this.fetchAllRows('/page/info/draft/query', { applicationId: this.applicationId }),
      this.fetchAllRows('/dde/info/draft/query', { applicationId: this.applicationId }),
      this.fetchAllRows('/flow/define/draft/query', { applicationId: this.applicationId }),
      this.client
        .request<unknown>(`/app/document/list/${encodeURIComponent(this.applicationId)}`)
        .then((payload) => extractList(payload).filter(isRecord)),
    ]);
    const documentRefs = documents
      .filter((row) => !['workspace', 'applicationMap', 'testStats'].includes(String(row.docType)))
      .map((row): LocodeArtifactRef | null => {
        const fileId = firstString(row, ['docId']);
        if (!fileId) return null;
        const fileType = documentArtifactType(firstString(row, ['docType'])) ?? 'document';
        const name = firstString(row, ['docName']) ?? fileId;
        return {
          fileId,
          fileType,
          name,
          raw: row,
          path:
            displayPathMap.get(artifactKey(fileType, fileId)) ??
            `未归类/${artifactFileName(name, fileType)}`,
        };
      });
    return [
      ...documentRefs,
      ...pages.map((page) => normalizePageRef(page, { displayPathMap })),
      ...apis.map((api) => normalizeApiRef(api, { displayPathMap })),
      ...flows.map((flow) => normalizeFlowRef(flow, { displayPathMap })),
    ].filter((item): item is LocodeArtifactRef => Boolean(item));
  }

  private async fetchAllRows(
    path: string,
    filters: Record<string, string> = {},
  ): Promise<Record<string, unknown>[]> {
    const rows: Record<string, unknown>[] = [];
    for (let pageNo = 1; ; pageNo += 1) {
      const payload = await this.client.request<unknown>(path, {
        query: { ...filters, pageNo, pageSize: 500 },
      });
      const pageRows = extractList(payload).filter(isRecord);
      rows.push(...pageRows);
      const totalRows = extractTotalRows(payload);
      if (
        (totalRows !== undefined && rows.length >= totalRows) ||
        (totalRows === undefined && pageRows.length < 500)
      )
        return rows;
      if (pageRows.length === 0 || pageNo >= 1000)
        throw new Error('Incomplete application artifact inventory.');
    }
  }

  private async readArtifactDraft(endpoint: string, fileId: string): Promise<unknown> {
    const draft = await this.client.request<unknown>(`${endpoint}${encodeURIComponent(fileId)}`, {
      resourceScope: { applicationId: this.applicationId, kind: 'resource' },
    });
    const applicationId = firstString(isRecord(draft) ? draft : undefined, ['applicationId']);
    if (applicationId && applicationId !== this.applicationId) {
      throw new Error('Resource does not belong to the current application.');
    }
    return draft;
  }

  private async resolveArtifactRef(input: {
    fileId?: string;
    path?: string;
    fileType?: LocodeArtifactType;
  }): Promise<LocodeArtifactRef> {
    let fileId = normalizeString(input.fileId);
    if (fileId) {
      const state = await this.readSharedFileTreeManifest({ raw: {} });
      fileId = resolveWorkspaceArtifactId(state.manifest.nodes, fileId, input.fileType);
    }
    const path = normalizeString(input.path);
    if (fileId && input.fileType) {
      return {
        fileId,
        fileType: input.fileType,
        name: fileId,
        raw: {},
      };
    }
    const context = await this.getContext();
    const matched = context.artifacts.find((artifact) => {
      if (fileId && artifact.fileId === fileId) return true;
      if (path && artifact.path === path) return true;
      return false;
    });
    if (
      matched &&
      (!input.fileType ||
        matched.fileType === input.fileType ||
        (input.fileType === 'page' && matched.fileType === 'mobile'))
    ) {
      return matched;
    }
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

  private async prepareArtifactWorkspaceCommit(
    artifacts: StagedArtifact[],
    application: LocodeApplicationInfo,
    stageId: string,
  ): Promise<Record<string, unknown>> {
    const state = await this.readSharedFileTreeManifest(application);
    if (state.workspaceRevision === undefined) throw new Error('Workspace V2 is required.');
    let nodes = [...state.manifest.nodes];
    const operations: Record<string, unknown>[] = [];
    const now = Date.now();
    for (const artifact of artifacts) {
      const existing = nodes.find(
        (node): node is SharedFileTreeFileNode =>
          node.type === 'file' && node.remoteId === artifact.fileId,
      );
      if (isDocumentArtifact(artifact.input.fileType) && artifact.input.docType === undefined) {
        artifact.input = {
          ...artifact.input,
          docType: existing?.docType ?? defaultDocumentType(artifact.input.fileType),
        };
      }
      const path = resolveArtifactPathInfo(artifact);
      let parentId = existing?.parentId ?? null;
      if (artifact.path || !existing) {
        const result = ensureManifestDirectories(nodes, path.directories, now);
        const knownIds = new Set(nodes.map((node) => node.id));
        for (const directory of result.nodes) {
          if (!knownIds.has(directory.id))
            operations.push({ kind: 'metadata', nodeId: directory.id, node: directory });
        }
        nodes = result.nodes;
        parentId = result.parentId;
      }
      const node: SharedFileTreeFileNode = {
        ...existing,
        id: existing?.id ?? artifact.fileId,
        type: 'file',
        fileType: artifact.input.fileType,
        ...(isDocumentArtifact(artifact.input.fileType)
          ? { docType: artifact.input.docType ?? defaultDocumentType(artifact.input.fileType) }
          : {}),
        name: artifact.name,
        parentId,
        remoteId: artifact.fileId,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      let effectiveArtifact = artifact;
      if (artifact.input.fileType === REACT_PAGE_FILE_TYPE && existing) {
        const previous = await this.readArtifactDraft('/page/info/draft/', artifact.fileId);
        if (!isRecord(previous)) throw new Error('React page draft metadata is unavailable.');
        effectiveArtifact = {
          ...artifact,
          input: {
            ...artifact.input,
            content: {
              ...mergeLocodePageDraftToSchema(previous),
              ...artifact.input.content,
            },
          },
        };
      }
      operations.push({
        kind: 'upsert',
        nodeId: node.id,
        remoteId: node.remoteId,
        fileType: node.fileType,
        node,
        draft: this.buildArtifactDraft(effectiveArtifact, application),
        publish: false,
      });
      nodes = [...nodes.filter((item) => item.id !== node.id), node];
    }
    if (operations.length > 100)
      throw new Error(
        'A workspace commit supports at most 100 file and directory operations; split this stage.',
      );
    return JSON.parse(
      JSON.stringify({
        operationId: stageId,
        transactionId: stageId,
        clientId: 'locode-mcp',
        baseRevision: state.workspaceRevision,
        operations,
      }),
    );
  }

  private buildArtifactDraft(
    artifact: StagedArtifact,
    application: LocodeApplicationInfo,
  ): Record<string, unknown> {
    this.assertSupportedArtifactModule(artifact.input.fileType, artifact.moduleId, 0);
    const common = {
      applicationId: this.applicationId,
      ...(application.topUnit ? { topUnit: application.topUnit } : {}),
      ...(application.appName ? { appName: application.appName } : {}),
    };
    if (isDocumentArtifact(artifact.input.fileType)) {
      return {
        docId: artifact.fileId,
        applicationId: this.applicationId,
        docType: artifact.input.docType ?? defaultDocumentType(artifact.input.fileType),
        docName: artifact.name,
        docContent:
          artifact.input.fileType === 'md'
            ? (artifact.input.source ?? '')
            : JSON.stringify(artifact.input.content),
      };
    }
    if (artifact.input.fileType === REACT_PAGE_FILE_TYPE) {
      const { pageDefinition, dataStructure } = splitPageSchemaForDraft(
        (artifact.input.content ?? {}) as unknown as PageSchema,
      );
      return {
        ...common,
        pageId: artifact.fileId,
        pageName: artifact.name,
        pageDefinition: buildReactPageDraftPageDefinition(
          artifact.input.source ?? '',
          pageDefinition,
        ),
        dataStructure,
      };
    }
    if (artifact.input.fileType === 'page' || artifact.input.fileType === 'mobile') {
      const schema = normalizeLocodePageSchema(artifact.input.content as unknown as PageSchema);
      return {
        ...common,
        pageId: artifact.fileId,
        pageName: artifact.name,
        ...splitPageSchemaForDraft(schema),
      };
    }
    if (artifact.input.fileType === 'api') {
      const document = artifact.input.content as unknown as LocodeGatewayDocument;
      return {
        ...common,
        optApiId: artifact.fileId,
        optName: artifact.name,
        moduleId: artifact.moduleId,
        dataOptDescJson: gatewayDocumentToBackendFlow(document),
        schemaProps: buildGatewaySchemaProps(document),
        extProps: buildGatewayExtProps(document),
        routeUrl: getGatewayRouteUrl(document),
        taskType: document.meta?.taskType ?? 'G',
        taskCron: document.meta?.taskCron,
        requestBodyType: document.meta?.requestBodyType,
        optDesc: document.meta?.optDesc,
        exitWhenError: document.meta?.exitWhenError,
        logLevel: document.meta?.logLevel,
        apiTag: document.meta?.apiTag,
        fakeData: document.meta?.fakeData,
      };
    }
    const document = artifact.input.content as unknown as LocodeFlowDocument;
    return {
      ...common,
      flowCode: artifact.fileId,
      flowName: artifact.name,
      flowJsonDesc: flowDocumentToBackendFormat(document),
      ...extractFlowAttrs(document),
      moduleId: artifact.moduleId,
    };
  }

  private async writeArtifact(
    artifact: StagedArtifact,
    application: LocodeApplicationInfo,
  ): Promise<unknown> {
    const path =
      artifact.input.fileType === 'api'
        ? '/dde/info/draft'
        : artifact.input.fileType === 'flow'
          ? '/flow/define/draft'
          : '/page/info/draft';
    return await this.client
      .request(path, {
        method: artifact.operation === 'update' ? 'PUT' : 'POST',
        body: this.buildArtifactDraft(artifact, application),
      })
      .finally(() => this.invalidateApplicationContext());
  }

  private async applyFileOperation(
    nodes: SharedFileTreeNode[],
    operation: LocodeFileOperation,
    options: {
      application: LocodeApplicationInfo;
      operationIndex: number;
      plannedIds: string[];
      persistDrafts?: boolean;
    },
  ): Promise<{
    nodes: SharedFileTreeNode[];
    preview: LocodeFileOperationPreview;
    drafts: Map<string, Record<string, unknown>>;
  }> {
    const drafts = new Map<string, Record<string, unknown>>();
    const source = resolveFileOperationNode(nodes, operation);
    if (operation.action !== 'mkdir' && !source) {
      throw new Error(`File tree node not found for operation ${options.operationIndex}`);
    }
    const result = applyFileOperationLocally(nodes, operation, {
      operationIndex: options.operationIndex,
      plannedIds: options.plannedIds,
      now: Date.now(),
    });

    if (operation.action === 'rename' && source) {
      const newName = normalizeString(operation.newName);
      if (!newName) throw new Error('newName is required for rename.');
      if (source.type === 'file' && options.persistDrafts !== false) {
        drafts.set(
          source.id,
          await this.buildCopiedOrRenamedFileDraft(
            source,
            newName,
            source.remoteId,
            options.application,
            'update',
          ),
        );
      }
    }

    if (operation.action === 'copy' && source && options.persistDrafts !== false) {
      const createdNodeIds = new Set(result.preview.createdNodeIds ?? []);
      const copiedNodes = result.nodes.filter((node) => createdNodeIds.has(node.id));
      const sourceSubtree = collectSharedSubtree(nodes, source.id);
      for (const copiedNode of copiedNodes) {
        if (copiedNode.type !== 'file') continue;
        const copiedIndex = options.plannedIds.indexOf(copiedNode.id);
        const sourceNode = sourceSubtree[copiedIndex];
        if (!sourceNode || sourceNode.type !== 'file') continue;
        drafts.set(
          copiedNode.id,
          await this.buildCopiedOrRenamedFileDraft(
            sourceNode,
            copiedNode.name,
            copiedNode.remoteId,
            options.application,
            'create',
          ),
        );
      }
    }
    return { ...result, drafts };
  }

  private async buildCopiedOrRenamedFileDraft(
    source: SharedFileTreeFileNode,
    name: string,
    remoteId: string,
    application: LocodeApplicationInfo,
    operation: 'create' | 'update',
  ): Promise<Record<string, unknown>> {
    const read = await this.readFile({ fileId: source.remoteId, fileType: source.fileType });
    const copiedInput = normalizeCopiedFileOperationInput(read, source.fileType, remoteId, name);
    const staged: StagedArtifact = {
      input: {
        fileType: source.fileType,
        docType: source.docType ?? firstString(read.ref.raw, ['docType']),
        fileId: remoteId,
        name,
        ...copiedInput,
      },
      fileId: remoteId,
      name,
      moduleId: firstString(
        parseOptionalJsonObject(copiedInput.content?.meta ?? copiedInput.content?.attrs),
        ['moduleId'],
      ),
      operation,
    };
    return this.buildArtifactDraft(staged, application);
  }

  private async syncSharedFileTreeManifest(
    artifacts: Array<{ artifact: StagedArtifact; result: unknown }>,
    application: LocodeApplicationInfo,
  ): Promise<SharedFileTreeCheckpoint | undefined> {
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
    }

    const updatedBy = firstString(application.raw, ['lastUpdator', 'creator']);
    const fileTreeUpdatedAt = new Date().toISOString();
    const writeResult = await this.writeSharedFileTreeManifest(
      {
        ...manifest,
        updatedAt: fileTreeUpdatedAt,
        ...(updatedBy ? { updatedBy } : {}),
      },
      storageState.workspaceRevision,
    );
    return {
      updatedAt: fileTreeUpdatedAt,
      revision: writeResult.revision ?? fileTreeUpdatedAt,
    };
  }

  private async syncPersistedArtifactWorkspace(
    artifact: StagedArtifact,
    writeResult: unknown,
    application: LocodeApplicationInfo,
    persistedResult: unknown,
  ): Promise<string | undefined> {
    try {
      const checkpoint = await this.syncSharedFileTreeManifest(
        [{ artifact, result: writeResult }],
        application,
      );
      if (checkpoint) await this.writeMcpWorkspaceChange(checkpoint);
      return checkpoint?.revision;
    } catch (error) {
      throw new LocodePartialWriteError(error, {
        result: persistedResult,
        completedCount: 1,
        failureTarget: '工作区文件树同步',
      });
    }
  }

  private async readSharedFileTreeManifest(
    _application: LocodeApplicationInfo,
  ): Promise<SharedFileTreeStorageState> {
    const snapshot = await this.readWorkspaceSnapshotWhenSupported();
    if (!isRecord(snapshot) || snapshot.mode !== 'v2' || !firstString(snapshot, ['revision'])) {
      throw new Error(
        'Workspace V2 snapshot is required; repair the development workspace data before writing.',
      );
    }
    const state = normalizeSharedFileTreeManifestState(snapshot.fileTree, this.applicationId);
    if (!state.exists) throw new Error('Workspace snapshot has no valid file manifest.');
    return { ...state, workspaceRevision: String(snapshot.revision) };
  }

  private async writeSharedFileTreeManifest(
    manifest: SharedFileTreeManifest,
    workspaceRevision?: string,
    identity?: { operationId: string; transactionId: string },
  ): Promise<SharedFileTreeWriteResult> {
    if (workspaceRevision !== undefined) {
      const response = await this.client
        .request<unknown>(`/app/workspace/${encodeURIComponent(this.applicationId)}/commit`, {
          method: 'POST',
          body: {
            operationId: identity?.operationId ?? createId('locode-mcp-workspace'),
            transactionId: identity?.transactionId ?? createId('locode-mcp-transaction'),
            clientId: 'locode-mcp',
            baseRevision: workspaceRevision,
            operations: [
              {
                kind: 'replaceManifest',
                nodeId: '*',
                manifest,
              },
            ],
          },
        })
        .finally(() => this.invalidateApplicationContext());
      if (!isRecord(response) || firstString(response, ['status']) !== 'committed') {
        throw new Error('Workspace V2 manifest commit returned an invalid response.');
      }
      const revision = firstString(response, ['revision']);
      if (!revision) {
        throw new Error('Workspace V2 manifest commit did not return a revision.');
      }
      return {
        revision,
        ...(response.idempotentReplay === true ? { idempotentReplay: true } : {}),
      };
    }
    throw new Error('A workspace revision is required; reload the file tree before writing.');
  }

  private async readWorkspaceSnapshotWhenSupported(): Promise<unknown> {
    return await this.client.request<unknown>(
      `/app/workspace/${encodeURIComponent(this.applicationId)}/snapshot`,
    );
  }

  private async writeTestCenterStats(
    ref: LocodeArtifactRef,
    stats:
      | LocodeApiTestCasesSaveResult['stats']
      | LocodePageTestCasesSaveResult['stats']
      | LocodeTestCaseStats,
  ): Promise<void> {
    await this.client.request(
      `/app/document/test-stats/${encodeURIComponent(this.applicationId)}/${encodeURIComponent(ref.fileId)}`,
      { method: 'PUT', body: stats },
    );
  }

  private async writeMcpStatus(input: { source?: string; lastToolName?: string }): Promise<void> {
    if (!this.mcpStatusUrl || !this.mcpStatusScope) {
      return;
    }
    const now = new Date().toISOString();
    const requestedToolName = normalizeString(input.lastToolName);
    const lastToolName = requestedToolName
      ? resolveLocodeToolWireName(requestedToolName)
      : undefined;
    try {
      await this.fetchImpl(this.mcpStatusUrl, {
        method: 'POST',
        headers: this.mcpStatusHeaders(),
        body: JSON.stringify({
          applicationId: this.applicationId,
          statusScope: this.mcpStatusScope,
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

  private async writeMcpWorkspaceChange(checkpoint: SharedFileTreeCheckpoint): Promise<void> {
    if (!this.mcpStatusUrl || !this.mcpStatusScope) {
      return;
    }
    const now = new Date().toISOString();
    try {
      await this.fetchImpl(this.mcpStatusUrl, {
        method: 'POST',
        headers: this.mcpStatusHeaders(),
        body: JSON.stringify({
          applicationId: this.applicationId,
          statusScope: this.mcpStatusScope,
          clientId: this.mcpClientId,
          clientName: this.mcpClientName,
          source: 'stdio',
          connected: true,
          active: false,
          lastSeenAt: now,
          workspaceChange: {
            fileTreeUpdatedAt: checkpoint.updatedAt,
            fileTreeRevision: checkpoint.revision,
            changeId: createId('workspace-change'),
            reason: 'file-tree-manifest-updated',
          },
        }),
      });
    } catch {
      // Workspace change reporting is best effort; commit already persisted remotely.
    }
  }

  private enqueueMcpActivity(activity: McpActivityEventV1): void {
    if (!this.mcpStatusUrl || !this.mcpStatusScope) return;
    if (
      !this.mcpActivityOutbox.has(activity.eventId) &&
      !this.mcpActivityReportedIds.has(activity.eventId)
    ) {
      this.mcpActivityOutbox.set(activity.eventId, {
        activity,
        attempt: 0,
        nextAttemptAt: Date.now(),
      });
    }
    while (this.mcpActivityOutbox.size > MCP_ACTIVITY_OUTBOX_MAX_ITEMS) {
      const oldestEventId = this.mcpActivityOutbox.keys().next().value as string | undefined;
      if (!oldestEventId) break;
      this.mcpActivityOutbox.delete(oldestEventId);
    }
    this.scheduleMcpActivityOutbox(0);
  }

  private scheduleMcpActivityOutbox(delayMs: number): void {
    if (this.mcpActivityOutboxTimer) return;
    this.mcpActivityOutboxTimer = setTimeout(() => {
      this.mcpActivityOutboxTimer = undefined;
      void this.flushMcpActivityOutbox();
    }, delayMs);
    this.mcpActivityOutboxTimer.unref?.();
  }

  private async flushMcpActivityOutbox(): Promise<void> {
    if (!this.mcpStatusUrl || !this.mcpStatusScope || this.mcpActivityOutbox.size === 0) return;
    const now = Date.now();
    for (const item of this.mcpActivityOutbox.values()) {
      if (item.nextAttemptAt > now) break;
      if (await this.sendMcpActivity(item.activity)) {
        this.mcpActivityOutbox.delete(item.activity.eventId);
        this.markMcpActivityReported(item.activity.eventId);
      } else {
        item.attempt += 1;
        item.nextAttemptAt =
          Date.now() +
          Math.min(MCP_ACTIVITY_RETRY_MAX_MS, MCP_ACTIVITY_RETRY_BASE_MS * 2 ** item.attempt);
        // Preserve operation order: a later succeeded event must not overtake a failed started event.
        break;
      }
    }
    if (this.mcpActivityOutbox.size) {
      const nextAttemptAt =
        this.mcpActivityOutbox.values().next().value?.nextAttemptAt ?? Date.now();
      this.scheduleMcpActivityOutbox(Math.max(0, nextAttemptAt - Date.now()));
    }
  }

  private markMcpActivityReported(eventId: string): void {
    this.mcpActivityReportedIds.add(eventId);
    while (this.mcpActivityReportedIds.size > MCP_ACTIVITY_REPORTED_ID_MAX_ITEMS) {
      const oldestEventId = this.mcpActivityReportedIds.values().next().value as string | undefined;
      if (!oldestEventId) break;
      this.mcpActivityReportedIds.delete(oldestEventId);
    }
  }

  private async sendMcpActivity(activity: McpActivityEventV1): Promise<boolean> {
    if (!this.mcpStatusUrl || !this.mcpStatusScope) return true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), MCP_STATUS_REQUEST_TIMEOUT_MS);
    timeout.unref?.();
    try {
      const response = await this.fetchImpl(this.mcpStatusUrl, {
        method: 'POST',
        headers: this.mcpStatusHeaders(),
        signal: controller.signal,
        body: JSON.stringify({
          applicationId: this.applicationId,
          statusScope: this.mcpStatusScope,
          clientId: this.mcpClientId,
          clientName: this.mcpClientName,
          source: 'stdio',
          connected: true,
          active: activity.phase === 'started',
          lastSeenAt: new Date().toISOString(),
          lastToolName: activity.toolName,
          activity,
        }),
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timeout);
    }
  }

  private mcpStatusHeaders(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(this.mcpStatusToken ? { Authorization: `Bearer ${this.mcpStatusToken}` } : {}),
    };
  }

  private async writeMcpApplicationMapChange(applicationMapRevision: number): Promise<void> {
    if (!this.mcpStatusUrl || !this.mcpStatusScope) return;
    const now = new Date().toISOString();
    try {
      await this.fetchImpl(this.mcpStatusUrl, {
        method: 'POST',
        headers: this.mcpStatusHeaders(),
        body: JSON.stringify({
          applicationId: this.applicationId,
          statusScope: this.mcpStatusScope,
          clientId: this.mcpClientId,
          clientName: this.mcpClientName,
          source: 'stdio',
          connected: true,
          active: false,
          lastSeenAt: now,
          workspaceChange: {
            applicationMapRevision,
            changeId: createId('application-map-change'),
            reason: 'application-map-updated',
          },
        }),
      });
    } catch {
      // Realtime notification is best effort; the map commit has already succeeded.
    }
  }
}

function isUnindexedDraftCreateCollision(method: string, error: unknown): boolean {
  if (method !== 'POST') return false;
  const message = error instanceof Error ? error.message : String(error);
  return message.includes('Duplicate entry') && message.includes('PRIMARY');
}

function collectArtifactReferenceTargets(
  artifacts: LocodeArtifactInput[],
): Array<{ fileId: string; fileType: LocodeArtifactType }> {
  const targets = new Map<string, { fileId: string; fileType: LocodeArtifactType }>();
  for (const artifact of artifacts) {
    if (artifact.fileType === 'page' || artifact.fileType === 'mobile') {
      for (const node of walkPageNodes(artifact.content as unknown as PageSchema)) {
        if (node.component !== 'Model') continue;
        const fileId = firstString(node.props, ['fileId']);
        if (fileId) targets.set(`page:${fileId}`, { fileId, fileType: 'page' });
      }
    }
    if (
      artifact.fileType !== 'page' &&
      artifact.fileType !== 'mobile' &&
      artifact.fileType !== 'flow'
    ) {
      continue;
    }
    walkGatewayActions(artifact.content, '', (action) => {
      if (action.type !== 'callGateway' && action.type !== 'downloadGateway') return;
      const fileId = normalizeString(action.gatewayFileId);
      if (fileId) targets.set(`api:${fileId}`, { fileId, fileType: 'api' });
    });
  }
  return [...targets.values()];
}

function summarizeApplicationMapState(state: ApplicationMapState): LocodeApplicationMapSummary {
  const features = state.draft.nodes.flatMap((node) =>
    node.kind === 'surface' ? node.features : [],
  );
  const menuItems = state.draft.nodes.flatMap((node) => (node.kind === 'menu' ? node.items : []));
  return {
    available: true,
    schemaVersion: state.schemaVersion,
    revision: state.revision,
    ...(state.baseline ? { baselineVersion: state.baseline.version } : {}),
    nodeCount: state.draft.nodes.length,
    featureCount: features.length,
    menuItemCount: menuItems.length,
    implementationResourceCount: state.draft.implementationResources.length,
    edgeCount: state.draft.edges.length,
    driftCount:
      state.draft.nodes.filter((node) =>
        ['drift', 'missing', 'unreviewed'].includes(node.syncStatus),
      ).length +
      features.filter((feature) => ['drift', 'missing', 'unreviewed'].includes(feature.syncStatus))
        .length +
      menuItems.filter((item) => ['drift', 'missing', 'unreviewed'].includes(item.syncStatus))
        .length +
      state.draft.implementationResources.filter((resource) =>
        ['drift', 'missing', 'unreviewed'].includes(resource.syncStatus),
      ).length,
    diagnosticCount: state.draft.diagnostics.length,
  };
}

function selectApplicationMapGraph(
  source: ApplicationMapGraph,
  input: {
    nodeIds: string[];
    featureIds: string[];
    menuItemIds: string[];
    depth: number;
    includeImplementationResources: boolean;
  },
): ApplicationMapGraph {
  const graph = cloneApplicationMapValue(source);
  const focused =
    input.nodeIds.length > 0 || input.featureIds.length > 0 || input.menuItemIds.length > 0;
  const requestedNodeIds = [...input.nodeIds];
  if (input.featureIds.length > 0) {
    const featureIds = new Set(input.featureIds);
    for (const node of graph.nodes) {
      if (node.kind === 'surface' && node.features.some((feature) => featureIds.has(feature.id))) {
        requestedNodeIds.push(node.id);
      }
    }
  }
  if (input.menuItemIds.length > 0) {
    const menuItemIds = new Set(input.menuItemIds);
    for (const node of graph.nodes) {
      if (node.kind === 'menu' && node.items.some((item) => menuItemIds.has(item.id))) {
        requestedNodeIds.push(node.id);
      }
    }
  }
  let selectedIds: Set<string>;
  if (requestedNodeIds.length === 0) {
    selectedIds = new Set(graph.nodes.map((node) => node.id));
  } else {
    selectedIds = new Set(requestedNodeIds);
    let frontier = new Set(requestedNodeIds);
    for (let level = 0; level < input.depth; level += 1) {
      const next = new Set<string>();
      for (const edge of graph.edges) {
        if (frontier.has(edge.source) && !selectedIds.has(edge.target)) next.add(edge.target);
        if (frontier.has(edge.target) && !selectedIds.has(edge.source)) next.add(edge.source);
      }
      for (const id of next) selectedIds.add(id);
      frontier = next;
      if (frontier.size === 0) break;
    }
  }
  graph.nodes = graph.nodes.filter((node) => selectedIds.has(node.id)) as typeof graph.nodes;
  const visibleIds = new Set(graph.nodes.map((node) => node.id));
  graph.edges = graph.edges.filter(
    (edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target),
  );
  const featureFilter = new Set(input.featureIds);
  if (featureFilter.size > 0) {
    for (const node of graph.nodes) {
      if (node.kind === 'surface') {
        node.features = node.features.filter((feature) => featureFilter.has(feature.id));
      }
    }
  }
  const menuItemFilter = new Set(input.menuItemIds);
  if (menuItemFilter.size > 0) {
    for (const node of graph.nodes) {
      if (node.kind === 'menu') {
        const selected = new Set(menuItemFilter);
        for (const item of node.items) {
          if (!selected.has(item.id)) continue;
          let parentId = item.parentItemId;
          while (parentId && !selected.has(parentId)) {
            selected.add(parentId);
            parentId = node.items.find((candidate) => candidate.id === parentId)?.parentItemId;
          }
        }
        node.items = node.items.filter((item) => selected.has(item.id));
      }
    }
    graph.edges = graph.edges.filter(
      (edge) => !edge.sourceMenuItemId || menuItemFilter.has(edge.sourceMenuItemId),
    );
  }
  const referencedResourceIds = new Set(
    graph.nodes.flatMap((node) =>
      node.kind === 'surface'
        ? node.features.flatMap((feature) => [
            ...(feature.implementationResourceIds ?? []),
            ...(feature.observed?.evidence ?? [])
              .filter((item) => item.role === 'api' && item.refId)
              .map((item) => item.refId!),
          ])
        : [],
    ),
  );
  graph.implementationResources = focused
    ? graph.implementationResources.filter((resource) => referencedResourceIds.has(resource.id))
    : graph.implementationResources;
  if (featureFilter.size > 0) {
    graph.edges = graph.edges.filter(
      (edge) => !edge.sourceFeatureId || featureFilter.has(edge.sourceFeatureId),
    );
  }
  graph.diagnostics = graph.diagnostics.filter(
    (diagnostic) =>
      (!diagnostic.nodeId || visibleIds.has(diagnostic.nodeId)) &&
      (!diagnostic.featureId ||
        input.featureIds.length === 0 ||
        input.featureIds.includes(diagnostic.featureId)) &&
      (!diagnostic.menuItemId ||
        input.menuItemIds.length === 0 ||
        input.menuItemIds.includes(diagnostic.menuItemId)) &&
      (!diagnostic.resourceId ||
        graph.implementationResources.some((item) => item.id === diagnostic.resourceId)),
  );
  return graph;
}

function emptyApplicationMapDiff(): import('@shenbi/application-map').ApplicationMapGraphDiff {
  return {
    addedNodeIds: [],
    removedNodeIds: [],
    changedNodeIds: [],
    addedFeatureIds: [],
    removedFeatureIds: [],
    changedFeatureIds: [],
    addedMenuItemIds: [],
    removedMenuItemIds: [],
    changedMenuItemIds: [],
    addedEdgeIds: [],
    removedEdgeIds: [],
    changedEdgeIds: [],
    addedResourceIds: [],
    removedResourceIds: [],
    changedResourceIds: [],
  };
}

function validateGatewayArtifactReferences(
  artifacts: LocodeArtifactInput[],
  existingArtifacts: LocodeArtifactRef[] = [],
): LocodeArtifactValidationIssue[] {
  const availableGatewayMethods = new Map<string, string | undefined>();
  for (const artifact of existingArtifacts.filter((item) => item.fileType === 'api')) {
    availableGatewayMethods.set(artifact.fileId, gatewayMethodFromArtifactRef(artifact));
  }
  for (const artifact of artifacts.filter((item) => item.fileType === 'api')) {
    const id = artifactIdFromContent(artifact) ?? normalizeString(artifact.fileId);
    if (id) availableGatewayMethods.set(id, gatewayMethodFromArtifactInput(artifact));
  }
  const availablePageIds = new Set<string>(
    existingArtifacts
      .filter(
        (artifact) =>
          artifact.fileType === 'page' ||
          artifact.fileType === 'mobile' ||
          artifact.fileType === REACT_PAGE_FILE_TYPE,
      )
      .map((artifact) => artifact.fileId),
  );
  for (const artifact of artifacts.filter(
    (item) =>
      item.fileType === 'page' ||
      item.fileType === 'mobile' ||
      item.fileType === REACT_PAGE_FILE_TYPE,
  )) {
    const id = artifactIdFromContent(artifact) ?? normalizeString(artifact.fileId);
    if (id) availablePageIds.add(id);
  }
  const issues: LocodeArtifactValidationIssue[] = [];
  artifacts.forEach((artifact, artifactIndex) => {
    if (artifact.fileType === 'page' || artifact.fileType === 'mobile') {
      const document = artifact.content as unknown as PageSchema;
      for (const node of walkPageNodes(document)) {
        if (node.component !== 'Model') continue;
        const targetId = firstString(node.props, ['fileId']);
        if (!targetId || availablePageIds.has(targetId)) continue;
        issues.push({
          artifactIndex,
          severity: 'error',
          code: 'page-artifact-reference-missing',
          target: `Model.props.fileId`,
          message: `Model 引用的页面文件不存在：${targetId}`,
        });
      }
    }
    if (
      artifact.fileType !== 'page' &&
      artifact.fileType !== 'mobile' &&
      artifact.fileType !== 'flow'
    )
      return;
    walkGatewayActions(artifact.content, '', (action, path) => {
      if (action.type !== 'callGateway' && action.type !== 'downloadGateway') return;
      const targetId = typeof action.gatewayFileId === 'string' ? action.gatewayFileId.trim() : '';
      if (!targetId) {
        issues.push({
          artifactIndex,
          severity: 'error',
          code: 'gateway-artifact-reference-missing',
          target: `${path}.gatewayFileId`,
          message: `${action.type} 必须配置 gatewayFileId`,
        });
        return;
      }
      if (!availableGatewayMethods.has(targetId)) {
        issues.push({
          artifactIndex,
          severity: 'error',
          code: 'gateway-artifact-reference-missing',
          target: `${path}.gatewayFileId`,
          message: `${action.type} 引用的 Gateway 文件不存在：${targetId}`,
        });
        return;
      }
      const expectedMethod = availableGatewayMethods.get(targetId);
      const dynamicMethod = typeof action.method === 'string' && /\$\{|\{\{|^=/.test(action.method);
      const configuredMethod = dynamicMethod
        ? undefined
        : (normalizeHttpMethod(action.method) ??
          (typeof action.method === 'string' && action.method.trim()
            ? action.method.trim().toUpperCase()
            : 'GET'));
      if (expectedMethod && configuredMethod && expectedMethod !== configuredMethod) {
        issues.push({
          artifactIndex,
          severity: 'error',
          code: 'gateway-artifact-method-mismatch',
          target: `${path}.method`,
          message: `${action.type} 的 method=${configuredMethod} 与 Gateway ${targetId} 的 method=${expectedMethod} 不一致`,
        });
      }
    });
  });
  return issues;
}

function gatewayMethodFromArtifactRef(artifact: LocodeArtifactRef): string | undefined {
  const taskType = firstString(artifact.raw, ['taskType']);
  return (
    normalizeHttpMethod(firstString(artifact.raw, ['method', 'httpMethod'])) ??
    (taskType ? methodFromTaskType(taskType) : undefined)
  );
}

function gatewayMethodFromArtifactInput(artifact: LocodeArtifactInput): string | undefined {
  const document = isRecord(artifact.content) ? artifact.content : {};
  const nodes = Array.isArray(document.nodes) ? document.nodes.filter(isRecord) : [];
  const start = nodes.find((node) => getGatewayNodeKind(node as GatewayNodeRecord) === 'start');
  const config = getGatewayNodeConfig(start as GatewayNodeRecord | undefined);
  return (
    normalizeHttpMethod(firstString(config, ['httpMethod', 'method'])) ??
    methodFromTaskType(
      firstString(isRecord(document.meta) ? document.meta : undefined, ['taskType']),
    )
  );
}

function walkGatewayActions(
  value: unknown,
  path: string,
  visit: (action: Record<string, unknown>, path: string) => void,
): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => walkGatewayActions(item, `${path}[${index}]`, visit));
    return;
  }
  if (!isRecord(value)) return;
  if (typeof value.type === 'string') visit(value, path || 'action');
  for (const [key, child] of Object.entries(value))
    walkGatewayActions(child, path ? `${path}.${key}` : key, visit);
}

export function createLocodeArtifactServiceFromEnv(env = process.env): LocodeArtifactService {
  const applicationId = normalizeString(env.LOCODE_APPLICATION_ID);
  if (!applicationId) throw new Error('LOCODE_APPLICATION_ID is required.');
  return new LocodeArtifactService({
    applicationId,
    baseUrl: normalizeString(env.LOCODE_BASE_URL),
    apiPrefix: normalizeString(env.LOCODE_API_PREFIX),
    auth: resolveLocodeAuthFromEnv(env),
    debug: {
      enabled: isTruthyEnv(env.LOCODE_MCP_DEBUG),
      logFile: normalizeString(env.LOCODE_MCP_LOG_FILE),
    },
    mcpClientName: normalizeString(env.LOCODE_MCP_CLIENT_NAME),
    mcpStatusUrl: normalizeString(env.LOCODE_MCP_STATUS_URL),
    mcpStatusScope: normalizeString(env.LOCODE_MCP_STATUS_SCOPE),
    mcpStatusToken: normalizeString(env.LOCODE_MCP_STATUS_TOKEN),
  });
}

type ApiDescriptor = LocodeApiTestContextResult['api'];
type ApiRuntimeTestCaseContent = Extract<LocodeApiTestCaseContent, { kind: 'api' }>;
type ApiHttpMethod = NonNullable<ApiRuntimeTestCaseContent['method']>;
type ApiRequestRoot = LocodeApiTestContextResult['requestRoot'];
type ApiTestStep = NonNullable<ApiRuntimeTestCaseContent['steps']>[number];
type ApiTestAssertions = NonNullable<ApiRuntimeTestCaseContent['assertions']>;
type PageDescriptor = LocodePageTestContextResult['page'];
type PageRuntimeTestCaseContent = Extract<LocodePageTestCaseContent, { kind: 'page' }>;
type PageTestStep = NonNullable<PageRuntimeTestCaseContent['steps']>[number];
type GatewayNodeRecord = Record<string, unknown>;

const API_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const API_ASSERTION_OPERATORS = new Set([
  'equals',
  'notEquals',
  'contains',
  'exists',
  'notExists',
  'gt',
  'gte',
  'lt',
  'lte',
  'matches',
  'typeOf',
]);

const PAGE_STATIC_CHECK_CATEGORIES: LocodePageStaticCheckCategory[] = [
  'schema',
  'components',
  'events',
  'forms',
  'tables',
  'dialogs',
  'gateway',
  'antd',
];

const PAGE_STEP_TYPES = new Set([
  'click',
  'fill',
  'select',
  'check',
  'submitForm',
  'confirmPopconfirm',
  'waitFor',
  'assertVisible',
  'assertText',
  'assertRequest',
  'assertGatewayPayload',
  'assertState',
  'assertModalOpen',
  'assertDrawerOpen',
  'assertDialogClosed',
  'assertFormError',
  'assertTablePage',
  'assertTableSort',
]);

const PAGE_STEP_TYPES_REQUIRING_LOCATOR = new Set<PageTestStep['type']>([
  'click',
  'fill',
  'select',
  'check',
  'submitForm',
  'assertVisible',
  'assertText',
  'assertFormError',
  'assertTablePage',
  'assertTableSort',
]);

const PAGE_STEP_TYPES_REQUIRING_VALUE = new Set<PageTestStep['type']>(['fill', 'select', 'check']);

const PAGE_STEP_TYPES_REQUIRING_EXPECTED = new Set<PageTestStep['type']>([
  'assertRequest',
  'assertGatewayPayload',
  'assertTablePage',
  'assertTableSort',
]);

type PageStepNormalizationOptions = {
  requireRunnable?: boolean;
  caseName?: string;
};

function describePage(ref: LocodeArtifactRef, document: PageSchema): PageDescriptor {
  return {
    fileId: ref.fileId,
    name: ref.name,
    ...(document.surface ? { surface: document.surface } : {}),
    ...(ref.routeUrl ? { routeUrl: ref.routeUrl } : {}),
  };
}

function walkPageNodes(document: PageSchema): SchemaNode[] {
  const result: SchemaNode[] = [];
  const walk = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (!isSchemaNode(value)) return;
    result.push(value);
    walk(value.children);
    Object.values(value.slots ?? {}).forEach(walk);
    (value.columns ?? []).forEach((column) => {
      walk(column.render);
      walk(column.editRender);
    });
  };
  walk(document.body);
  walk(document.dialogs);
  Object.values(document.templates ?? {}).forEach(walk);
  return result;
}

function isSchemaNode(value: unknown): value is SchemaNode {
  return isRecord(value) && typeof value.component === 'string';
}

function nodeText(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() || undefined;
  return undefined;
}

function nodeLabel(node: SchemaNode): string | undefined {
  return nodeText(node.children) ?? nodeText(node.props?.label) ?? nodeText(node.props?.title);
}

function summarizePageComponents(document: PageSchema): LocodePageTestContextResult['components'] {
  return walkPageNodes(document).map((node) => {
    const label = nodeLabel(node);
    return {
      ...(node.id ? { id: node.id } : {}),
      component: node.component,
      ...(label ? { label } : {}),
      propsKeys: Object.keys(node.props ?? {}).sort(),
      eventNames: Object.keys(node.events ?? {}).sort(),
    };
  });
}

function summarizePageButtons(document: PageSchema): LocodePageTestContextResult['buttons'] {
  const tableColumnNodeIds = collectTableColumnNodeIds(document);
  return walkPageNodes(document)
    .filter((node) => node.component === 'Button')
    .map((node) => {
      const label = nodeLabel(node);
      return {
        ...(node.id ? { id: node.id } : {}),
        ...(label ? { label } : {}),
        eventNames: Object.keys(node.events ?? {}).sort(),
        ...(node.id && tableColumnNodeIds.has(node.id) ? { inTableColumn: true } : {}),
      };
    });
}

function collectTableColumnNodeIds(document: PageSchema): Set<string> {
  const ids = new Set<string>();
  const collect = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(collect);
      return;
    }
    if (!isSchemaNode(value)) return;
    if (value.id) ids.add(value.id);
    collect(value.children);
    Object.values(value.slots ?? {}).forEach(collect);
  };
  for (const table of walkPageNodes(document).filter((node) => node.component === 'Table')) {
    (table.columns ?? []).forEach((column) => {
      collect(column.render);
      collect(column.editRender);
    });
  }
  return ids;
}

function summarizePageForms(document: PageSchema): LocodePageTestContextResult['forms'] {
  const nodes = walkPageNodes(document);
  const forms = nodes.filter((node) => node.component === 'Form');
  return forms.map((form) => ({
    ...(form.id ? { id: form.id } : {}),
    fields: collectFormFields(form).map((field) => ({
      name: field.name,
      ...(field.component ? { component: field.component } : {}),
      ...(field.label ? { label: field.label } : {}),
      ...(field.required !== undefined ? { required: field.required } : {}),
    })),
  }));
}

function collectFormFields(root: SchemaNode): Array<{
  name: string;
  component?: string;
  label?: string;
  required?: boolean;
}> {
  const fields: Array<{ name: string; component?: string; label?: string; required?: boolean }> =
    [];
  const walk = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (!isSchemaNode(value)) return;
    if (value.component === 'Form.Item' && typeof value.props?.name === 'string') {
      const child = Array.isArray(value.children)
        ? value.children.find(isSchemaNode)
        : isSchemaNode(value.children)
          ? value.children
          : undefined;
      fields.push({
        name: value.props.name,
        ...(child?.component ? { component: child.component } : {}),
        ...(typeof value.props?.label === 'string' ? { label: value.props.label } : {}),
        ...(typeof value.props?.required === 'boolean' ? { required: value.props.required } : {}),
      });
    }
    walk(value.children);
    Object.values(value.slots ?? {}).forEach(walk);
  };
  walk(root);
  return fields;
}

function summarizePageTables(document: PageSchema): LocodePageTestContextResult['tables'] {
  return walkPageNodes(document)
    .filter((node) => node.component === 'Table')
    .map((table) => ({
      ...(table.id ? { id: table.id } : {}),
      ...(typeof table.props?.rowKey === 'string' ? { rowKey: table.props.rowKey } : {}),
      columns: collectPageTableColumns(table).map((column) => ({
        ...(typeof column.title === 'string' ? { title: column.title } : {}),
        ...(typeof column.dataIndex === 'string' ? { dataIndex: column.dataIndex } : {}),
        ...(typeof column.sorter === 'boolean' ? { sorter: column.sorter } : {}),
      })),
    }));
}

function collectPageTableColumns(table: SchemaNode): Array<Record<string, unknown>> {
  const columns: Array<Record<string, unknown>> = [];
  const propColumns = table.props?.columns as unknown;
  if (Array.isArray(table.columns)) columns.push(...table.columns.filter(isRecord));
  if (Array.isArray(propColumns)) columns.push(...propColumns.filter(isRecord));
  return columns;
}

function summarizePageDialogs(document: PageSchema): LocodePageTestContextResult['dialogs'] {
  return walkPageNodes(document)
    .filter((node) => node.component === 'Modal' || node.component === 'Drawer')
    .map((node) => ({
      ...(node.id ? { id: node.id } : {}),
      component: node.component as 'Modal' | 'Drawer',
    }));
}

function summarizePageGatewayCalls(
  document: PageSchema,
): LocodePageTestContextResult['gatewayCalls'] {
  const calls: LocodePageTestContextResult['gatewayCalls'] = [];
  for (const [path, actions] of collectPageActionChains(document)) {
    walkPageActionChain(actions, path, (action, actionPath) => {
      if (action.type !== 'callGateway') return;
      const dataKeys = summarizePayloadKeys(action.data);
      const paramsKeys = summarizePayloadKeys(action.params);
      calls.push({
        path: actionPath,
        ...(typeof action.gatewayFileId === 'string'
          ? { gatewayFileId: action.gatewayFileId }
          : {}),
        ...(typeof action.method === 'string' ? { method: action.method } : {}),
        hasData: Object.prototype.hasOwnProperty.call(action, 'data'),
        hasParams: Object.prototype.hasOwnProperty.call(action, 'params'),
        ...(dataKeys.length ? { dataKeys } : {}),
        ...(paramsKeys.length ? { paramsKeys } : {}),
      });
    });
  }
  return calls;
}

function collectPageActionChains(document: PageSchema): Array<[string, unknown[]]> {
  const chains: Array<[string, unknown[]]> = [];
  const add = (path: string, value: unknown) => {
    if (Array.isArray(value)) chains.push([path, value]);
  };
  if (isRecord(document.methods)) {
    for (const [name, method] of Object.entries(document.methods)) {
      if (!isRecord(method)) continue;
      add(`methods.${name}.actions`, method.actions);
      add(`methods.${name}.body`, method.body);
    }
  }
  if (isRecord(document.lifecycle)) {
    for (const [name, actions] of Object.entries(document.lifecycle))
      add(`lifecycle.${name}`, actions);
  }
  if (Array.isArray(document.watchers)) {
    document.watchers.forEach((watcher, index) => {
      if (isRecord(watcher)) add(`watchers[${index}].handler`, watcher.handler);
    });
  }
  for (const node of walkPageNodes(document)) {
    for (const [eventName, event] of Object.entries(node.events ?? {})) {
      const eventPath = `node.${node.id ?? node.component}.events.${eventName}`;
      add(eventPath, event);
      if (isRecord(event)) {
        add(`${eventPath}.actions`, event.actions);
        add(`${eventPath}.body`, event.body);
      }
    }
  }
  return chains;
}

function walkPageActionChain(
  actions: unknown[],
  path: string,
  visit: (action: Record<string, unknown>, path: string) => void,
): void {
  actions.forEach((action, index) => {
    if (!isRecord(action)) return;
    const actionPath = `${path}[${index}]`;
    visit(action, actionPath);
    for (const key of [
      'then',
      'else',
      'body',
      'actions',
      'onSuccess',
      'onError',
      'onFinally',
      'finally',
    ]) {
      const nested = action[key];
      if (Array.isArray(nested)) {
        walkPageActionChain(nested, `${actionPath}.${key}`, visit);
      } else if (isRecord(nested)) {
        if (Array.isArray(nested.actions)) {
          walkPageActionChain(nested.actions, `${actionPath}.${key}.actions`, visit);
        }
        if (Array.isArray(nested.body)) {
          walkPageActionChain(nested.body, `${actionPath}.${key}.body`, visit);
        }
      }
    }
  });
}

function describeGatewayApi(
  ref: LocodeArtifactRef,
  document: LocodeGatewayDocument,
): ApiDescriptor {
  const startNode = getGatewayNodes(document).find((node) => getGatewayNodeKind(node) === 'start');
  const startConfig = getGatewayNodeConfig(startNode);
  const meta = isRecord(document.meta) ? document.meta : {};
  const taskType = firstString(meta, ['taskType']) ?? firstString(ref.raw, ['taskType']);
  const requestBodyType =
    firstString(meta, ['requestBodyType']) ?? firstString(ref.raw, ['requestBodyType']);
  const configuredMethod = firstString(startConfig, ['httpMethod', 'method']);
  const method = normalizeHttpMethod(configuredMethod) ?? methodFromTaskType(taskType);
  const routePath =
    firstString(startConfig, ['path', 'routeUrl', 'url']) ??
    firstString(meta, ['routeUrl']) ??
    ref.routeUrl ??
    getGatewayRouteUrl(document);
  return {
    fileId: ref.fileId,
    name: ref.name,
    method,
    path: normalizeRoutePath(routePath),
    ...(taskType ? { taskType } : {}),
    ...(requestBodyType ? { requestBodyType } : {}),
  };
}

function methodFromTaskType(taskType: string | undefined): ApiHttpMethod {
  const normalized = normalizeString(taskType)?.toUpperCase();
  if (normalized === 'P') return 'POST';
  if (normalized === 'U') return 'PUT';
  if (normalized === 'D') return 'DELETE';
  return 'GET';
}

function normalizeHttpMethod(value: unknown): ApiHttpMethod | undefined {
  const normalized = normalizeString(value)?.toUpperCase();
  return normalized && API_METHODS.has(normalized) ? (normalized as ApiHttpMethod) : undefined;
}

function normalizeRoutePath(value: string): string {
  const trimmed = normalizeString(value) ?? '/';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

function inferApiRequestRoot(method: string, requestBodyType: string | undefined): ApiRequestRoot {
  if (method.toUpperCase() === 'GET') return 'query';
  if (normalizeString(requestBodyType)?.toLowerCase() === 'query') return 'query';
  return 'body';
}

function getGatewayNodes(document: LocodeGatewayDocument): GatewayNodeRecord[] {
  return Array.isArray(document.nodes) ? document.nodes.filter(isRecord) : [];
}

function getGatewayEdges(document: LocodeGatewayDocument): Array<Record<string, unknown>> {
  return Array.isArray(document.edges)
    ? document.edges.filter(isRecord).map((edge) => ({ ...edge }))
    : [];
}

function getGatewayNodeKind(node: GatewayNodeRecord | undefined): string {
  return firstString(node, ['kind', 'type']) ?? 'script';
}

function getGatewayNodeConfig(node: GatewayNodeRecord | undefined): Record<string, unknown> {
  if (!node) return {};
  if (isRecord(node.config)) return node.config;
  if (isRecord(node.callParams)) return node.callParams;
  if (isRecord(node.properties)) return node.properties;
  return {};
}

function summarizeGatewayNode(
  node: GatewayNodeRecord,
): LocodeApiTestContextResult['nodes'][number] {
  const config = getGatewayNodeConfig(node);
  return {
    id: firstString(node, ['id']) ?? '',
    kind: getGatewayNodeKind(node),
    ...(firstString(node, ['label', 'name'])
      ? { label: firstString(node, ['label', 'name']) }
      : {}),
    config,
    inputKeys: extractConfigKeys(config, ['params', 'query', 'body', 'where', 'input', 'filters']),
    outputKeys: extractConfigKeys(config, ['fields', 'columns', 'output', 'returnData', 'data']),
  };
}

function isGatewayReturnNode(node: GatewayNodeRecord): boolean {
  const kind = getGatewayNodeKind(node);
  return kind === 'end' || kind === 'results';
}

function extractGatewayRequestParams(document: LocodeGatewayDocument): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  if (isRecord(document.params)) {
    Object.assign(result, document.params);
  }
  const startNode = getGatewayNodes(document).find((node) => getGatewayNodeKind(node) === 'start');
  const config = getGatewayNodeConfig(startNode);
  for (const key of ['params', 'query', 'body', 'requestParams', 'fields']) {
    const value = config[key];
    if (isRecord(value)) Object.assign(result, value);
    if (Array.isArray(value)) {
      for (const item of value) {
        if (!isRecord(item)) continue;
        const name = firstString(item, ['name', 'field', 'paramName', 'key']);
        if (name) result[name] = item;
      }
    }
  }
  return result;
}

function extractConfigKeys(config: Record<string, unknown>, candidateKeys: string[]): string[] {
  const keys = new Set<string>();
  for (const key of candidateKeys) {
    collectFieldKeys(config[key], keys);
  }
  return Array.from(keys).sort();
}

function collectFieldKeys(value: unknown, keys: Set<string>): void {
  if (Array.isArray(value)) {
    value.forEach((item) => collectFieldKeys(item, keys));
    return;
  }
  if (!isRecord(value)) return;
  const fieldName = firstString(value, [
    'name',
    'field',
    'fieldName',
    'paramName',
    'column',
    'columnName',
    'propertyName',
    'key',
  ]);
  if (fieldName) keys.add(fieldName);
  for (const [key, child] of Object.entries(value)) {
    if (!fieldName && !isRecord(child) && !Array.isArray(child)) keys.add(key);
    if (isRecord(child) || Array.isArray(child)) collectFieldKeys(child, keys);
  }
}

function summarizePayloadKeys(value: unknown): string[] {
  const keys = new Set<string>();
  collectFieldKeys(value, keys);
  return Array.from(keys).sort();
}

function normalizeExistingPageTestCases(
  value: unknown,
  context: {
    applicationId: string;
    ref: LocodeArtifactRef;
  },
): LocodePageTestCaseDraft[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((record, index) => {
    const createdAt = firstString(record, ['createdAt']) ?? new Date().toISOString();
    const updatedAt = firstString(record, ['updatedAt']) ?? createdAt;
    const source = normalizeTestCaseSource(record.source) as LocodePageTestCaseDraft['source'];
    const content = normalizeExistingPageContent(record.content ?? record.contentJson);
    return {
      caseId:
        firstString(record, ['caseId']) ?? createPageTestCaseId(context.ref, `case-${index + 1}`),
      applicationId: firstString(record, ['applicationId']) ?? context.applicationId,
      targetFileId: firstString(record, ['targetFileId']) ?? context.ref.fileId,
      targetFileType: context.ref.fileType === 'mobile' ? 'mobile' : 'page',
      ...((firstString(record, ['targetPath']) ?? context.ref.path)
        ? { targetPath: firstString(record, ['targetPath']) ?? context.ref.path }
        : {}),
      name: firstString(record, ['name']) ?? `用例 ${index + 1}`,
      enabled: typeof record.enabled === 'boolean' ? record.enabled : true,
      source,
      tags: normalizeTagList(record.tags ?? record.tagsJson),
      content,
      ...(record.lastRun !== undefined ? { lastRun: parseJsonValue(record.lastRun) } : {}),
      ...(firstString(record, ['createdBy'])
        ? { createdBy: firstString(record, ['createdBy']) }
        : {}),
      ...(firstString(record, ['updatedBy'])
        ? { updatedBy: firstString(record, ['updatedBy']) }
        : {}),
      createdAt,
      updatedAt,
    };
  });
}

function normalizeExistingPageContent(value: unknown): LocodePageTestCaseContent {
  const parsed = parseJsonValue(value);
  const record = isRecord(parsed) ? parsed : {};
  if (record.kind === 'page-static') return normalizeStaticPageContent(record);
  return normalizeRuntimePageContent(record, { requireRunnable: false });
}

function getPageCaseContentKind(
  testCase: LocodePageTestCaseDraft,
): LocodePageTestCaseContent['kind'] {
  return testCase.content.kind === 'page-static' ? 'page-static' : 'page';
}

function normalizeIncomingPageTestCase(
  input: LocodePageTestCaseInput,
  index: number,
  context: {
    applicationId: string;
    ref: LocodeArtifactRef;
  },
): LocodePageTestCaseDraft {
  const name = normalizeString(input.name);
  if (!name) throw new Error(`页面测试用例 ${index + 1} 缺少 name。`);
  if (
    !isRecord(input.content) ||
    (input.content.kind !== 'page' && input.content.kind !== 'page-static')
  ) {
    throw new Error(`页面测试用例 ${name} 的 content.kind 必须是 page 或 page-static。`);
  }
  const content =
    input.content.kind === 'page-static'
      ? normalizeStaticPageContent(input.content)
      : normalizeRuntimePageContent(input.content, {
          requireRunnable: true,
          caseName: name,
        });
  const timestamp = new Date().toISOString();
  const tags = uniqueStrings([
    ...(input.tags ?? []),
    'ai',
    'node-derived',
    ...(content.kind === 'page-static' ? ['static', 'page-schema'] : ['page-behavior']),
  ]);
  return {
    caseId: normalizeString(input.caseId) ?? createPageTestCaseId(context.ref, name, index),
    applicationId: context.applicationId,
    targetFileId: context.ref.fileId,
    targetFileType: context.ref.fileType === 'mobile' ? 'mobile' : 'page',
    ...(context.ref.path ? { targetPath: context.ref.path } : {}),
    name,
    enabled: typeof input.enabled === 'boolean' ? input.enabled : true,
    source: 'ai',
    tags,
    content,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function normalizeRuntimePageContent(
  input: unknown,
  options: PageStepNormalizationOptions = {},
): LocodePageTestCaseContent {
  const record = isRecord(input) ? input : {};
  const steps = normalizePageSteps(record.steps, options);
  if (options.requireRunnable && steps.length === 0) {
    throw new Error(`页面测试用例 ${options.caseName ?? ''} 至少包含一个有效步骤。`);
  }
  const assertions = normalizeAssertions(record.assertions);
  const schemaSnapshot = isRecord(record.schemaSnapshot) ? record.schemaSnapshot : undefined;
  return {
    kind: 'page',
    ...(isRecord(record.mockParams) ? { mockParams: record.mockParams } : {}),
    ...(Array.isArray(record.mockApiRoutes)
      ? { mockApiRoutes: normalizePageMockRoutes(record.mockApiRoutes) }
      : {}),
    ...(steps.length ? { steps } : { steps: [] }),
    ...(assertions.length ? { assertions } : {}),
    ...(schemaSnapshot ? { schemaSnapshot } : {}),
  };
}

function normalizeStaticPageContent(input: unknown): LocodePageTestCaseContent {
  const record = isRecord(input) ? input : {};
  const checks = Array.isArray(record.checks)
    ? record.checks.filter((item): item is LocodePageStaticCheckCategory =>
        PAGE_STATIC_CHECK_CATEGORIES.includes(item as LocodePageStaticCheckCategory),
      )
    : [];
  return {
    kind: 'page-static',
    validatorVersion: 1,
    checks:
      checks.length > 0
        ? (uniqueStrings(checks) as LocodePageStaticCheckCategory[])
        : PAGE_STATIC_CHECK_CATEGORIES,
  };
}

function normalizePageSteps(
  value: unknown,
  options: PageStepNormalizationOptions = {},
): PageTestStep[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((step, index) => {
    if (!isRecord(step)) {
      if (options.requireRunnable) {
        throw new Error(`页面测试用例 ${options.caseName ?? ''} 的 steps[${index}] 不是对象。`);
      }
      return [];
    }
    if (typeof step.type !== 'string' || !PAGE_STEP_TYPES.has(step.type)) {
      if (options.requireRunnable) {
        throw new Error(
          `页面测试用例 ${options.caseName ?? ''} 的 steps[${index}] 缺少有效 type。`,
        );
      }
      return [];
    }
    const normalizedStep: PageTestStep = {
      ...(firstString(step, ['id']) ? { id: firstString(step, ['id']) } : {}),
      ...(firstString(step, ['name']) ? { name: firstString(step, ['name']) } : {}),
      type: step.type as PageTestStep['type'],
      ...(isRecord(step.locator) ? { locator: normalizePageStepLocator(step.locator) } : {}),
      ...(Object.prototype.hasOwnProperty.call(step, 'value') ? { value: step.value } : {}),
      ...(Object.prototype.hasOwnProperty.call(step, 'expected')
        ? { expected: step.expected }
        : {}),
      ...(typeof step.timeoutMs === 'number' ? { timeoutMs: step.timeoutMs } : {}),
    };
    if (options.requireRunnable) {
      validateRunnablePageStep(normalizedStep, index, options.caseName);
    }
    return [normalizedStep];
  });
}

function normalizePageStepLocator(
  value: Record<string, unknown>,
): NonNullable<PageTestStep['locator']> {
  return {
    ...(normalizeString(value.nodeId) ? { nodeId: normalizeString(value.nodeId) } : {}),
    ...(normalizeString(value.component) ? { component: normalizeString(value.component) } : {}),
    ...(normalizeString(value.role) ? { role: normalizeString(value.role) } : {}),
    ...(normalizeString(value.text) ? { text: normalizeString(value.text) } : {}),
    ...(normalizeString(value.css) ? { css: normalizeString(value.css) } : {}),
  };
}

function validateRunnablePageStep(step: PageTestStep, index: number, caseName?: string): void {
  const prefix = `页面测试用例 ${caseName ?? ''} 的 steps[${index}]`;
  if (PAGE_STEP_TYPES_REQUIRING_LOCATOR.has(step.type) && !hasRunnablePageStepLocator(step)) {
    throw new Error(`${prefix} 缺少有效 locator。`);
  }
  if (
    PAGE_STEP_TYPES_REQUIRING_VALUE.has(step.type) &&
    !Object.prototype.hasOwnProperty.call(step, 'value')
  ) {
    throw new Error(`${prefix} 缺少 value。`);
  }
  if (step.type === 'assertText' && !hasPageStepExpectedOrValue(step)) {
    throw new Error(`${prefix} 缺少 expected。`);
  }
  if (PAGE_STEP_TYPES_REQUIRING_EXPECTED.has(step.type) && !hasPageStepExpected(step)) {
    throw new Error(`${prefix} 缺少 expected。`);
  }
  if (step.type === 'assertState') {
    if (!Object.prototype.hasOwnProperty.call(step, 'value')) {
      throw new Error(`${prefix} 缺少 value。`);
    }
    if (!hasPageStepExpected(step)) {
      throw new Error(`${prefix} 缺少 expected。`);
    }
  }
}

function hasRunnablePageStepLocator(step: PageTestStep): boolean {
  return Boolean(step.locator && Object.values(step.locator).some((value) => Boolean(value)));
}

function hasPageStepExpected(step: PageTestStep): boolean {
  return Object.prototype.hasOwnProperty.call(step, 'expected');
}

function hasPageStepExpectedOrValue(step: PageTestStep): boolean {
  return (
    Object.prototype.hasOwnProperty.call(step, 'expected') ||
    Object.prototype.hasOwnProperty.call(step, 'value')
  );
}

function normalizePageMockRoutes(
  value: unknown[],
): NonNullable<PageRuntimeTestCaseContent['mockApiRoutes']> {
  return value.filter(isRecord).flatMap((route) => {
    const path = firstString(route, ['path']);
    if (!path) return [];
    return [
      {
        ...(firstString(route, ['id']) ? { id: firstString(route, ['id']) } : {}),
        ...(normalizeHttpMethod(route.method) ? { method: normalizeHttpMethod(route.method) } : {}),
        path,
        response: route.response,
        ...(typeof route.delayMs === 'number' ? { delayMs: route.delayMs } : {}),
      },
    ];
  });
}

function normalizeExistingApiTestCases(
  value: unknown,
  context: {
    applicationId: string;
    ref: LocodeArtifactRef;
    api: ApiDescriptor;
    preserveLowValueGenerated?: boolean;
  },
): LocodeApiTestCaseDraft[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(isRecord)
    .map((record, index) => {
      const createdAt = firstString(record, ['createdAt']) ?? new Date().toISOString();
      const updatedAt = firstString(record, ['updatedAt']) ?? createdAt;
      const source = normalizeTestCaseSource(record.source);
      const content = normalizeExistingApiContent(
        record.content ?? record.contentJson,
        context.api,
      );
      const draft: LocodeApiTestCaseDraft = {
        caseId:
          firstString(record, ['caseId']) ?? createApiTestCaseId(context.ref, `case-${index + 1}`),
        applicationId: firstString(record, ['applicationId']) ?? context.applicationId,
        targetFileId: firstString(record, ['targetFileId']) ?? context.ref.fileId,
        targetFileType: 'api',
        ...((firstString(record, ['targetPath']) ?? context.ref.path)
          ? { targetPath: firstString(record, ['targetPath']) ?? context.ref.path }
          : {}),
        name: firstString(record, ['name']) ?? `用例 ${index + 1}`,
        enabled: typeof record.enabled === 'boolean' ? record.enabled : true,
        source,
        tags: normalizeTagList(record.tags ?? record.tagsJson),
        content,
        ...(record.lastRun !== undefined ? { lastRun: parseJsonValue(record.lastRun) } : {}),
        ...(firstString(record, ['createdBy'])
          ? { createdBy: firstString(record, ['createdBy']) }
          : {}),
        ...(firstString(record, ['updatedBy'])
          ? { updatedBy: firstString(record, ['updatedBy']) }
          : {}),
        createdAt,
        updatedAt,
      };
      return draft;
    })
    .map(sanitizeApiTestCaseLastRun)
    .filter(
      (testCase) => context.preserveLowValueGenerated || !isLowValueGeneratedApiTestCase(testCase),
    );
}

function sanitizeApiTestCaseLastRun(testCase: LocodeApiTestCaseDraft): LocodeApiTestCaseDraft {
  if (testCase.content.kind !== 'api-static' || !isWrongRunnerInvalidLastRun(testCase.lastRun)) {
    return testCase;
  }
  const sanitized = { ...testCase };
  delete sanitized.lastRun;
  return sanitized;
}

function isLowValueGeneratedApiTestCase(testCase: LocodeApiTestCaseDraft): boolean {
  if (testCase.source !== 'ai') return false;
  if (!testCase.enabled) return true;
  if (testCase.content.kind !== 'api') return false;
  if (isExpectedErrorCase(testCase.content)) return false;
  return /缺少主键|不存在主键|删除成功禁用示例/.test(testCase.name);
}

function isWrongRunnerInvalidLastRun(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (firstString(value, ['error']) !== 'invalid-case') return false;
  return containsText(value, '当前用例不是页面用例') || containsText(value, '当前用例不是接口用例');
}

function containsText(value: unknown, text: string): boolean {
  if (typeof value === 'string') return value.includes(text);
  if (Array.isArray(value)) return value.some((item) => containsText(item, text));
  if (!isRecord(value)) return false;
  return Object.values(value).some((item) => containsText(item, text));
}

function normalizeExistingApiContent(value: unknown, api: ApiDescriptor): LocodeApiTestCaseContent {
  const parsed = parseJsonValue(value);
  const record = isRecord(parsed) ? parsed : {};
  if (record.kind === 'api-static') {
    return normalizeStaticApiContent(record);
  }
  const method = normalizeHttpMethod(record.method) ?? api.method;
  const path = typeof record.path === 'string' ? normalizeRoutePath(record.path) : api.path;
  return {
    ...record,
    kind: 'api',
    executionMode:
      record.executionMode === 'sandbox' || record.executionMode === 'remoteDebug'
        ? record.executionMode
        : 'remoteDebug',
    method,
    path,
    assertions: normalizeAssertions(record.assertions),
  } as LocodeApiTestCaseContent;
}

function getApiCaseContentKind(testCase: LocodeApiTestCaseDraft): LocodeApiTestCaseContent['kind'] {
  return testCase.content.kind === 'api-static' ? 'api-static' : 'api';
}

function normalizeIncomingApiTestCase(
  input: LocodeApiTestCaseInput,
  index: number,
  context: {
    applicationId: string;
    ref: LocodeArtifactRef;
    api: ApiDescriptor;
    requestRoot: ApiRequestRoot;
  },
): LocodeApiTestCaseDraft {
  const name = normalizeString(input.name);
  if (!name) throw new Error(`测试用例 ${index + 1} 缺少 name。`);
  if (
    !isRecord(input.content) ||
    (input.content.kind !== 'api' && input.content.kind !== 'api-static')
  ) {
    throw new Error(`测试用例 ${name} 的 content.kind 必须是 api 或 api-static。`);
  }
  const content =
    input.content.kind === 'api-static'
      ? normalizeStaticApiContent(input.content)
      : normalizeIncomingApiContent(input.content, context.api, context.requestRoot, name);
  const enabled = typeof input.enabled === 'boolean' ? input.enabled : true;
  if (content.kind === 'api') {
    validateMutationTestCaseSafety(name, content, enabled);
  }
  const timestamp = new Date().toISOString();
  const tags = uniqueStrings([
    ...(input.tags ?? []),
    'ai',
    'node-derived',
    ...(content.kind === 'api-static' ? ['static', 'gateway-graph'] : []),
    ...(content.kind === 'api' && (hasMutationSteps(content) || isMutatingMethod(content.method))
      ? ['mutation']
      : []),
  ]);
  return {
    caseId: normalizeString(input.caseId) ?? createApiTestCaseId(context.ref, name, index),
    applicationId: context.applicationId,
    targetFileId: context.ref.fileId,
    targetFileType: 'api',
    ...(context.ref.path ? { targetPath: context.ref.path } : {}),
    name,
    enabled,
    source: 'ai',
    tags,
    content,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function normalizeIncomingApiContent(
  input: ApiRuntimeTestCaseContent,
  api: ApiDescriptor,
  requestRoot: ApiRequestRoot,
  caseName: string,
): LocodeApiTestCaseContent {
  const apiMethod = normalizeHttpMethod(api.method) ?? 'GET';
  const method = normalizeHttpMethod(input.method) ?? apiMethod;
  if (method !== apiMethod) {
    throw new Error(`测试用例 ${caseName} 的 method=${method} 与接口 ${api.method} 不一致。`);
  }
  const path = typeof input.path === 'string' ? normalizeRoutePath(input.path) : api.path;
  if (path !== api.path) {
    throw new Error(`测试用例 ${caseName} 的 path=${path} 与接口 ${api.path} 不一致。`);
  }
  if (method === 'GET' && input.body !== undefined) {
    throw new Error(`测试用例 ${caseName} 是 GET 接口，参数应放在 query，不能放 body。`);
  }
  if (requestRoot === 'body' && method !== 'GET' && input.body === undefined && input.query) {
    throw new Error(`测试用例 ${caseName} 是 ${method} 接口，主体参数应放在 body。`);
  }
  const steps = normalizeApiTestSteps(input.steps, caseName, 'steps');
  const cleanupSteps = normalizeApiTestSteps(input.cleanupSteps, caseName, 'cleanupSteps');
  const assertions = ensureRequiredAssertions(
    normalizeAssertions(input.assertions),
    api,
    input.expected,
  );
  return {
    ...input,
    kind: 'api',
    executionMode:
      input.executionMode === 'sandbox' || input.executionMode === 'remoteDebug'
        ? input.executionMode
        : 'remoteDebug',
    method,
    path,
    expected: {
      status: input.expected?.status ?? 200,
      ...(input.expected?.response !== undefined ? { response: input.expected.response } : {}),
      ...(input.expected?.template ? { template: input.expected.template } : {}),
    },
    assertions,
    ...(steps.length > 0 ? { steps } : {}),
    ...(cleanupSteps.length > 0 ? { cleanupSteps } : {}),
  };
}

const API_STATIC_CHECK_CATEGORIES: LocodeApiStaticCheckCategory[] = [
  'graph',
  'ports',
  'control-flow',
  'node-config',
  'expressions',
];

function normalizeStaticApiContent(input: unknown): LocodeApiTestCaseContent {
  const record = isRecord(input) ? input : {};
  const checks = Array.isArray(record.checks)
    ? record.checks.filter((item): item is LocodeApiStaticCheckCategory =>
        API_STATIC_CHECK_CATEGORIES.includes(item as LocodeApiStaticCheckCategory),
      )
    : [];
  return {
    kind: 'api-static',
    validatorVersion: 1,
    checks:
      checks.length > 0
        ? (uniqueStrings(checks) as LocodeApiStaticCheckCategory[])
        : API_STATIC_CHECK_CATEGORIES,
  };
}

function normalizeApiTestSteps(
  value: unknown,
  caseName: string,
  fieldName: 'steps' | 'cleanupSteps',
): ApiTestStep[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((step, index): ApiTestStep => {
    const method = normalizeHttpMethod(step.method);
    if (!method) {
      throw new Error(`测试用例 ${caseName} 的 ${fieldName}[${index}] 缺少有效 method。`);
    }
    const path = normalizeString(step.path);
    if (!path) {
      throw new Error(`测试用例 ${caseName} 的 ${fieldName}[${index}] 缺少 path。`);
    }
    if (method === 'GET' && Object.prototype.hasOwnProperty.call(step, 'body')) {
      throw new Error(`测试用例 ${caseName} 的 ${fieldName}[${index}] 是 GET，不能放 body。`);
    }
    return {
      ...(firstString(step, ['id']) ? { id: firstString(step, ['id']) } : {}),
      ...(firstString(step, ['name']) ? { name: firstString(step, ['name']) } : {}),
      ...(firstString(step, ['fileId']) ? { fileId: firstString(step, ['fileId']) } : {}),
      method,
      path: normalizeRoutePath(path),
      ...(isRecord(step.query) ? { query: step.query } : {}),
      ...(isRecord(step.params) ? { params: step.params } : {}),
      ...(isRecord(step.headers) ? { headers: step.headers } : {}),
      ...(Object.prototype.hasOwnProperty.call(step, 'body') ? { body: step.body } : {}),
      ...(isRecord(step.requestSchema)
        ? { requestSchema: normalizeRequestSchema(step.requestSchema) }
        : {}),
      assertions: ensureStepRequiredAssertions(normalizeAssertions(step.assertions)),
      ...(isRecord(step.capture) ? { capture: normalizeCaptureMap(step.capture) } : {}),
    };
  });
}

function normalizeRequestSchema(
  value: Record<string, unknown>,
): NonNullable<ApiTestStep['requestSchema']> {
  const required = Array.isArray(value.required)
    ? value.required.filter(
        (item): item is string => typeof item === 'string' && item.trim() !== '',
      )
    : undefined;
  const fieldTypes: Record<string, 'string' | 'number' | 'boolean' | 'object' | 'array'> = {};
  if (isRecord(value.fieldTypes)) {
    for (const [key, type] of Object.entries(value.fieldTypes)) {
      if (
        type === 'string' ||
        type === 'number' ||
        type === 'boolean' ||
        type === 'object' ||
        type === 'array'
      ) {
        fieldTypes[key] = type;
      }
    }
  }
  return {
    ...(required && required.length > 0 ? { required } : {}),
    ...(Object.keys(fieldTypes).length > 0 ? { fieldTypes } : {}),
  };
}

function normalizeCaptureMap(value: Record<string, unknown>): Record<string, string> {
  const capture: Record<string, string> = {};
  for (const [key, path] of Object.entries(value)) {
    if (typeof path === 'string' && key.trim() && path.trim()) {
      capture[key] = path;
    }
  }
  return capture;
}

function normalizeAssertions(value: unknown): ApiTestAssertions {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).flatMap((assertion) => {
    const target = firstString(assertion, ['target']);
    const operator = firstString(assertion, ['operator']);
    if (!target || !operator || !API_ASSERTION_OPERATORS.has(operator)) return [];
    return [
      {
        ...(firstString(assertion, ['id']) ? { id: firstString(assertion, ['id']) } : {}),
        ...(firstString(assertion, ['name']) ? { name: firstString(assertion, ['name']) } : {}),
        target,
        operator: operator as ApiTestAssertions[number]['operator'],
        ...(Object.prototype.hasOwnProperty.call(assertion, 'expected')
          ? { expected: assertion.expected }
          : {}),
      },
    ];
  });
}

function ensureRequiredAssertions(
  assertions: ApiTestAssertions,
  api: ApiDescriptor,
  expected: ApiRuntimeTestCaseContent['expected'],
): ApiTestAssertions {
  const next = [...assertions];
  if (!next.some((assertion) => assertion.target === 'status')) {
    next.unshift({
      target: 'status',
      operator: 'equals',
      expected: expected?.status ?? 200,
    });
  }
  if (!next.some((assertion) => assertion.target === '$.code')) {
    next.push({ target: '$.code', operator: 'exists' });
  }
  if (isLikelyListApi(api) && !hasListShapeAssertions(next)) {
    if (!next.some((assertion) => assertion.target === '$.data.objList')) {
      next.push({ target: '$.data.objList', operator: 'typeOf', expected: 'array' });
    }
    if (!next.some((assertion) => assertion.target === '$.data.pageDesc.totalRows')) {
      next.push({ target: '$.data.pageDesc.totalRows', operator: 'typeOf', expected: 'number' });
    }
  }
  return next;
}

function ensureStepRequiredAssertions(assertions: ApiTestAssertions): ApiTestAssertions {
  const next = [...assertions];
  if (!next.some((assertion) => assertion.target === 'status')) {
    next.unshift({ target: 'status', operator: 'equals', expected: 200 });
  }
  if (!next.some((assertion) => assertion.target === '$.code')) {
    next.push({ target: '$.code', operator: 'exists' });
  }
  return next;
}

function validateMutationTestCaseSafety(
  caseName: string,
  content: ApiRuntimeTestCaseContent,
  enabled: boolean,
): void {
  if (!enabled) return;
  if (hasMutationSteps(content)) {
    if (!content.cleanupSteps || content.cleanupSteps.length === 0) {
      throw new Error(`测试用例 ${caseName} 包含写操作，必须提供 cleanupSteps。`);
    }
    if (!containsAiTestMarker(content.steps)) {
      throw new Error(`测试用例 ${caseName} 的写操作必须使用 AI_TEST 测试数据前缀。`);
    }
    return;
  }
  if (isUnsafeSingleMutationCase(content)) {
    throw new Error(`测试用例 ${caseName} 是写操作成功用例，必须改为带清理的生命周期步骤。`);
  }
}

function hasMutationSteps(content: ApiRuntimeTestCaseContent): boolean {
  return (content.steps ?? []).some((step) => isMutatingMethod(step.method));
}

function isUnsafeSingleMutationCase(content: ApiRuntimeTestCaseContent): boolean {
  if (!isMutatingMethod(content.method)) return false;
  if (content.executionMode === 'sandbox') return false;
  return !isExpectedErrorCase(content);
}

function isMutatingMethod(method: unknown): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

function isExpectedErrorCase(content: ApiRuntimeTestCaseContent): boolean {
  if (typeof content.expected?.status === 'number' && content.expected.status >= 400) return true;
  return (content.assertions ?? []).some((assertion) => {
    if (assertion.target === 'status') {
      if (assertion.operator === 'equals') return assertion.expected !== 200;
      if (assertion.operator === 'notEquals') return assertion.expected === 200;
    }
    if (assertion.target === '$.code') {
      if (assertion.operator === 'equals') return assertion.expected !== 0;
      if (assertion.operator === 'notEquals') return assertion.expected === 0;
    }
    return false;
  });
}

function containsAiTestMarker(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('AI_TEST');
  if (Array.isArray(value)) return value.some((item) => containsAiTestMarker(item));
  if (!isRecord(value)) return false;
  return Object.values(value).some((item) => containsAiTestMarker(item));
}

function hasListShapeAssertions(assertions: ApiTestAssertions): boolean {
  return assertions.some((assertion) =>
    /(\.list|\[\]|objList|records|pageDesc|totalRows|\btotal\b)/.test(assertion.target),
  );
}

function isLikelyListApi(api: ApiDescriptor): boolean {
  return /(^|\/)(list|query|search)(\/|$)/i.test(api.path) || /查询|列表/.test(api.name);
}

function upsertApiTestCases(
  existing: LocodeApiTestCaseDraft[],
  incoming: LocodeApiTestCaseDraft[],
): LocodeApiTestCaseDraft[] {
  const next = [...existing];
  for (const testCase of incoming) {
    const index = next.findIndex((item) => item.caseId === testCase.caseId);
    if (index >= 0) next[index] = testCase;
    else next.push(testCase);
  }
  return next;
}

function upsertPageTestCases(
  existing: LocodePageTestCaseDraft[],
  incoming: LocodePageTestCaseDraft[],
): LocodePageTestCaseDraft[] {
  const next = [...existing];
  for (const testCase of incoming) {
    const index = next.findIndex((item) => item.caseId === testCase.caseId);
    if (index >= 0) next[index] = testCase;
    else next.push(testCase);
  }
  return next;
}

function buildApiTestStats(cases: LocodeApiTestCaseDraft[]): LocodeApiTestCasesSaveResult['stats'] {
  const stats: LocodeApiTestCasesSaveResult['stats'] = {
    targetFileType: 'api',
    total: 0,
    enabled: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    notRun: 0,
  };
  for (const testCase of cases) {
    stats.total += 1;
    if (testCase.enabled) stats.enabled += 1;
    const status = isRecord(testCase.lastRun)
      ? firstString(testCase.lastRun, ['status'])
      : undefined;
    if (status === 'passed') stats.passed += 1;
    else if (status === 'failed') stats.failed += 1;
    else if (status === 'skipped') stats.skipped += 1;
    else stats.notRun += 1;
  }
  return stats;
}

function buildPageTestStats(
  ref: LocodeArtifactRef,
  cases: LocodePageTestCaseDraft[],
): LocodePageTestCasesSaveResult['stats'] {
  const stats: LocodePageTestCasesSaveResult['stats'] = {
    targetFileType: ref.fileType === 'mobile' ? 'mobile' : 'page',
    total: 0,
    enabled: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    notRun: 0,
  };
  for (const testCase of cases) {
    stats.total += 1;
    if (testCase.enabled) stats.enabled += 1;
    const status = isRecord(testCase.lastRun)
      ? firstString(testCase.lastRun, ['status'])
      : undefined;
    if (status === 'passed') stats.passed += 1;
    else if (status === 'failed') stats.failed += 1;
    else if (status === 'skipped') stats.skipped += 1;
    else stats.notRun += 1;
  }
  return stats;
}

type ApiRuntimeContent = Extract<LocodeApiTestCaseContent, { kind: 'api' }>;
type ApiRequestInput = Pick<
  ApiRuntimeContent,
  'method' | 'path' | 'query' | 'params' | 'headers' | 'body' | 'requestSchema' | 'assertions'
>;

const MAX_SAVED_TEST_FAILURES = 20;
const MAX_LOGS_PER_SAVED_TEST_FAILURE = 5;
const MAX_REQUEST_LOGS_PER_SAVED_TEST_FAILURE = 3;
const MAX_ASSERTIONS_PER_SAVED_TEST_FAILURE = 5;
const DEFAULT_SAVED_TEST_RUN_TIMEOUT_MS = 120_000;

const EMPTY_TEST_STATS: LocodeTestCaseStats = {
  total: 0,
  enabled: 0,
  passed: 0,
  failed: 0,
  skipped: 0,
  notRun: 0,
};

const API_STATIC_CATEGORY_LABEL: Record<LocodeApiStaticCheckCategory, string> = {
  graph: '图结构',
  ports: '端口连线',
  'control-flow': '控制流',
  'node-config': '节点配置',
  expressions: '表达式引用',
};

const PAGE_STATIC_CATEGORY_LABEL: Record<LocodePageStaticCheckCategory, string> = {
  schema: '页面结构',
  components: '组件使用',
  events: '事件绑定',
  forms: '表单绑定',
  tables: '表格交互',
  dialogs: '弹窗抽屉',
  gateway: '接口调用',
  antd: 'AntD 兼容',
};

function normalizeSavedTestRunTargetIds(input: LocodeSavedTestCasesRunInput): string[] {
  const ids = [
    normalizeString(input.fileId),
    ...(input.targetIds ?? []).map((targetId) => normalizeString(targetId)),
  ].filter((targetId): targetId is string => Boolean(targetId));
  return Array.from(new Set(ids));
}

function normalizeRunTimeoutMs(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_SAVED_TEST_RUN_TIMEOUT_MS;
  }
  return Math.max(1_000, Math.floor(value));
}

function mergeSavedTestStats(targetResults: LocodeSavedTestTargetRunResult[]): LocodeTestCaseStats {
  const stats: LocodeTestCaseStats = { ...EMPTY_TEST_STATS };
  const targetTypes = new Set<string>();
  for (const item of targetResults) {
    stats.total += item.stats.total;
    stats.enabled += item.stats.enabled;
    stats.passed += item.stats.passed;
    stats.failed += item.stats.failed;
    stats.skipped += item.stats.skipped;
    stats.notRun += item.stats.notRun;
    if (item.stats.targetFileType) targetTypes.add(item.stats.targetFileType);
  }
  if (targetTypes.size === 1) {
    stats.targetFileType = Array.from(targetTypes)[0] as LocodeTestCaseStats['targetFileType'];
  }
  if (stats.failed > 0) stats.lastStatus = 'failed';
  else if (stats.enabled > 0 && stats.passed === stats.enabled) stats.lastStatus = 'passed';
  else if (stats.enabled > 0 && stats.skipped === stats.enabled) stats.lastStatus = 'skipped';
  return stats;
}

function buildSavedTestStats(
  targetFileType: NonNullable<LocodeTestCaseStats['targetFileType']>,
  cases: Array<LocodeApiTestCaseDraft | LocodePageTestCaseDraft>,
): LocodeTestCaseStats {
  const stats: LocodeTestCaseStats = {
    ...EMPTY_TEST_STATS,
    targetFileType,
  };
  let enabledPassed = 0;
  let enabledSkipped = 0;
  for (const testCase of cases) {
    stats.total += 1;
    if (testCase.enabled) stats.enabled += 1;
    const status = isRecord(testCase.lastRun)
      ? firstString(testCase.lastRun, ['status'])
      : undefined;
    if (status === 'passed') {
      stats.passed += 1;
      if (testCase.enabled) enabledPassed += 1;
    } else if (status === 'failed') {
      stats.failed += 1;
    } else if (status === 'skipped') {
      stats.skipped += 1;
      if (testCase.enabled) enabledSkipped += 1;
    } else {
      stats.notRun += 1;
    }
  }
  if (stats.failed > 0) stats.lastStatus = 'failed';
  else if (stats.enabled > 0 && enabledPassed === stats.enabled) stats.lastStatus = 'passed';
  else if (stats.enabled > 0 && enabledSkipped === stats.enabled) stats.lastStatus = 'skipped';
  return stats;
}

function collectSavedRunFailures(
  target: LocodeSavedTestTargetRunResult,
  cases: Array<LocodeApiTestCaseDraft | LocodePageTestCaseDraft>,
): LocodeSavedTestRunFailure[] {
  return cases.flatMap((testCase) => {
    const lastRun = isRecord(testCase.lastRun)
      ? (testCase.lastRun as unknown as LocodeTestRunResult)
      : undefined;
    if (lastRun?.status !== 'failed') return [];
    return [
      {
        targetFileId: target.targetFileId,
        ...(target.targetName ? { targetName: target.targetName } : {}),
        ...(target.targetFileType ? { targetFileType: target.targetFileType } : {}),
        caseId: testCase.caseId,
        caseName: testCase.name,
        ...(lastRun.error ? { error: lastRun.error } : {}),
        logs: (lastRun.logs ?? [])
          .slice(0, MAX_LOGS_PER_SAVED_TEST_FAILURE)
          .map((entry) => ({ level: entry.level, message: entry.message })),
        requestLogs: (lastRun.requestLogs ?? []).slice(0, MAX_REQUEST_LOGS_PER_SAVED_TEST_FAILURE),
        assertionResults: (lastRun.assertionResults ?? []).slice(
          0,
          MAX_ASSERTIONS_PER_SAVED_TEST_FAILURE,
        ),
      },
    ];
  });
}

async function runSavedApiTestCase(
  testCase: LocodeApiTestCaseDraft,
  options: {
    document: LocodeGatewayDocument;
    runGateway: (input: LocodeGatewayRunInput) => Promise<LocodeGatewayRunResult>;
  },
): Promise<LocodeTestRunResult> {
  if (testCase.content.kind === 'api-static') {
    return runSavedApiStaticTestCase(testCase, options.document);
  }
  return await runSavedApiRuntimeTestCase(testCase, testCase.content, options.runGateway);
}

function runSavedApiStaticTestCase(
  testCase: LocodeApiTestCaseDraft,
  document: LocodeGatewayDocument,
): LocodeTestRunResult {
  const startedAt = Date.now();
  const content = testCase.content;
  if (content.kind !== 'api-static') {
    return buildTestRunResult(
      startedAt,
      [testLog('error', '当前用例不是接口静态检查用例')],
      [],
      [],
      undefined,
      'invalid-case',
    );
  }
  const checks = getApiStaticChecks(content);
  const validation = validateGatewayApiStaticDocument(document, { checks });
  const assertionResults: LocodeTestAssertionResult[] = [];
  for (const category of checks) {
    const issues = validation.issues.filter((issue) => issue.category === category);
    if (issues.length === 0) {
      assertionResults.push({
        name: API_STATIC_CATEGORY_LABEL[category],
        target: category,
        operator: 'equals',
        expected: '无错误',
        actual: '通过',
        passed: true,
      });
      continue;
    }
    for (const issue of issues) {
      assertionResults.push({
        name: `${API_STATIC_CATEGORY_LABEL[category]} / ${issue.ruleId}`,
        target: issue.target ?? issue.edgeId ?? issue.nodeId ?? category,
        operator: 'equals',
        expected: issue.expected ?? '无错误',
        actual: issue.actual ?? issue.message,
        passed: issue.severity !== 'error',
        message: issue.message,
      });
    }
  }
  return buildTestRunResult(
    startedAt,
    [
      testLog('info', `开始执行接口静态检查：${testCase.name}`),
      testLog('info', '接口静态检查完成'),
    ],
    [],
    assertionResults,
    validation,
  );
}

async function runSavedApiRuntimeTestCase(
  testCase: LocodeApiTestCaseDraft,
  content: ApiRuntimeContent,
  runGateway: (input: LocodeGatewayRunInput) => Promise<LocodeGatewayRunResult>,
): Promise<LocodeTestRunResult> {
  const startedAt = Date.now();
  const logs: LocodeTestRunLogEntry[] = [testLog('info', `开始执行接口用例：${testCase.name}`)];
  const requestLogs: LocodeTestRequestLogEntry[] = [];
  const assertionResults: LocodeTestAssertionResult[] = [];
  if (Array.isArray(content.steps) && content.steps.length > 0) {
    return await runSavedApiLifecycleTestCase({
      testCase,
      content,
      runGateway,
      startedAt,
      logs,
      requestLogs,
      assertionResults,
    });
  }

  assertionResults.push(...validateTestRequestSchema(content));
  if (assertionResults.some((item) => !item.passed)) {
    return buildTestRunResult(startedAt, logs, requestLogs, assertionResults);
  }

  if (content.executionMode === 'sandbox') {
    const sandbox = runSavedApiSandbox(content);
    requestLogs.push(sandbox.requestLog);
    assertionResults.push(
      ...evaluateTestAssertions(content.assertions, sandbox.status, sandbox.data),
    );
    return buildTestRunResult(
      startedAt,
      [...logs, testLog('info', 'sandbox 执行完成')],
      requestLogs,
      assertionResults,
      sandbox.data,
    );
  }

  const remoteStartedAt = Date.now();
  logs.push(testLog('info', '执行模式：真实 Debug'));
  const remoteResult = await runGateway({
    fileId: testCase.targetFileId,
    method: content.method,
    ...(isRecord(content.query) || isRecord(content.params)
      ? { query: { ...(content.params ?? {}), ...(content.query ?? {}) } }
      : {}),
    ...(content.body !== undefined ? { body: content.body } : {}),
  });
  requestLogs.push({
    method: content.method,
    path: content.path,
    status: remoteResult.status,
    request: content,
    response: remoteResult.data,
    duration: remoteResult.duration ?? Date.now() - remoteStartedAt,
  });
  assertionResults.push(
    ...evaluateTestAssertions(content.assertions, remoteResult.status, remoteResult.data),
  );
  return buildTestRunResult(
    startedAt,
    logs,
    requestLogs,
    assertionResults,
    remoteResult.data,
    remoteResult.error ? String(remoteResult.error) : undefined,
  );
}

async function runSavedApiLifecycleTestCase(options: {
  testCase: LocodeApiTestCaseDraft;
  content: ApiRuntimeContent;
  runGateway: (input: LocodeGatewayRunInput) => Promise<LocodeGatewayRunResult>;
  startedAt: number;
  logs: LocodeTestRunLogEntry[];
  requestLogs: LocodeTestRequestLogEntry[];
  assertionResults: LocodeTestAssertionResult[];
}): Promise<LocodeTestRunResult> {
  const context: Record<string, unknown> = {};
  let failed = false;
  for (const step of options.content.steps ?? []) {
    const passed = await runSavedApiStep(step, {
      defaultFileId: options.testCase.targetFileId,
      runGateway: options.runGateway,
      context,
      logs: options.logs,
      requestLogs: options.requestLogs,
      assertionResults: options.assertionResults,
    });
    if (!passed) {
      failed = true;
      break;
    }
  }
  let cleanupFailed = false;
  for (const step of options.content.cleanupSteps ?? []) {
    const passed = await runSavedApiStep(step, {
      defaultFileId: options.testCase.targetFileId,
      runGateway: options.runGateway,
      context,
      logs: options.logs,
      requestLogs: options.requestLogs,
      assertionResults: options.assertionResults,
      cleanup: true,
    });
    if (!passed) cleanupFailed = true;
  }
  return buildTestRunResult(
    options.startedAt,
    options.logs,
    options.requestLogs,
    options.assertionResults,
    options.requestLogs.at(-1)?.response,
    cleanupFailed ? 'cleanup failed' : failed ? 'lifecycle step failed' : undefined,
  );
}

async function runSavedApiStep(
  step: LocodeApiTestStep,
  options: {
    defaultFileId: string;
    runGateway: (input: LocodeGatewayRunInput) => Promise<LocodeGatewayRunResult>;
    context: Record<string, unknown>;
    logs: LocodeTestRunLogEntry[];
    requestLogs: LocodeTestRequestLogEntry[];
    assertionResults: LocodeTestAssertionResult[];
    cleanup?: boolean;
  },
): Promise<boolean> {
  const { input, missing } = resolveApiStepTemplates(step, options.context);
  const stepName = step.name ?? step.id ?? input.path ?? '步骤';
  if (missing.length > 0) {
    const message = `${stepName} 缺少运行变量：${missing.join(', ')}`;
    options.logs.push(testLog(options.cleanup ? 'warning' : 'error', message));
    if (!options.cleanup) {
      options.assertionResults.push({
        name: `${stepName} / 运行变量`,
        passed: false,
        actual: missing,
        expected: '已捕获变量',
        message,
      });
    }
    return false;
  }
  const schemaResults = prefixAssertionResults(stepName, validateTestRequestSchema(input));
  options.assertionResults.push(...schemaResults);
  if (schemaResults.some((item) => !item.passed)) return false;

  const fileId = step.fileId ?? options.defaultFileId;
  const startedAt = Date.now();
  options.logs.push(testLog('info', `${options.cleanup ? '清理' : '执行'}步骤：${stepName}`));
  try {
    const remoteResult = await options.runGateway({
      fileId,
      method: input.method,
      ...(isRecord(input.query) || isRecord(input.params)
        ? { query: { ...(input.params ?? {}), ...(input.query ?? {}) } }
        : {}),
      ...(input.body !== undefined ? { body: input.body } : {}),
    });
    options.requestLogs.push({
      method: input.method,
      path: input.path,
      status: remoteResult.status,
      request: input,
      response: remoteResult.data,
      duration: remoteResult.duration ?? Date.now() - startedAt,
    });
    const assertions = prefixAssertionResults(
      stepName,
      evaluateTestAssertions(input.assertions, remoteResult.status, remoteResult.data),
    );
    options.assertionResults.push(...assertions);
    captureApiStepValues(step, remoteResult.status, remoteResult.data, options.context);
    return !remoteResult.error && !assertions.some((item) => !item.passed);
  } catch (error) {
    const message = errorToMessage(error);
    options.logs.push(testLog('error', `${stepName} 执行失败：${message}`));
    options.assertionResults.push({
      name: `${stepName} / 远程执行`,
      passed: false,
      actual: message,
      expected: '执行成功',
      message,
    });
    return false;
  }
}

function runSavedPageTestCase(
  testCase: LocodePageTestCaseDraft,
  document: PageSchema,
): LocodeTestRunResult {
  if (testCase.content.kind === 'page-static') {
    return runSavedPageStaticTestCase(testCase, document);
  }
  const startedAt = Date.now();
  const message = '页面行为用例需要编辑器测试中心浏览器运行时，stdio MCP 无头模式不能执行。';
  return buildTestRunResult(
    startedAt,
    [testLog('info', `开始执行页面行为用例：${testCase.name}`), testLog('error', message)],
    [],
    [
      {
        name: '页面行为执行器',
        target: testCase.targetFileId,
        operator: 'exists',
        expected: 'editor Test Center runtime',
        actual: 'stdio headless MCP',
        passed: false,
        message,
      },
    ],
    undefined,
    'page-runtime-unavailable',
  );
}

function runSavedPageStaticTestCase(
  testCase: LocodePageTestCaseDraft,
  document: PageSchema,
): LocodeTestRunResult {
  const startedAt = Date.now();
  const content = testCase.content;
  if (content.kind !== 'page-static') {
    return buildTestRunResult(
      startedAt,
      [testLog('error', '当前用例不是页面静态检查用例')],
      [],
      [],
      undefined,
      'invalid-case',
    );
  }
  const checks = getPageStaticChecks(content);
  const validation = validatePageStaticDocument(document, { checks });
  const assertionResults: LocodeTestAssertionResult[] = [];
  for (const category of checks) {
    const issues = validation.issues.filter((issue) => issue.category === category);
    if (issues.length === 0) {
      assertionResults.push({
        name: PAGE_STATIC_CATEGORY_LABEL[category],
        target: category,
        operator: 'equals',
        expected: '无错误',
        actual: '通过',
        passed: true,
      });
      continue;
    }
    for (const issue of issues) {
      assertionResults.push({
        name: `${PAGE_STATIC_CATEGORY_LABEL[category]} / ${issue.ruleId}`,
        target: issue.target ?? issue.nodeId ?? category,
        operator: 'equals',
        expected: issue.expected ?? '无错误',
        actual: issue.actual ?? issue.message,
        passed: issue.severity !== 'error',
        message: issue.message,
      });
    }
  }
  return buildTestRunResult(
    startedAt,
    [
      testLog('info', `开始执行页面静态检查：${testCase.name}`),
      testLog('info', '页面静态检查完成'),
    ],
    [],
    assertionResults,
    validation,
  );
}

function getApiStaticChecks(content: Extract<LocodeApiTestCaseContent, { kind: 'api-static' }>) {
  const input = content.checks?.length ? content.checks : API_STATIC_CHECK_CATEGORIES;
  return input.filter((item) => API_STATIC_CHECK_CATEGORIES.includes(item));
}

function getPageStaticChecks(content: Extract<LocodePageTestCaseContent, { kind: 'page-static' }>) {
  const input = content.checks?.length ? content.checks : PAGE_STATIC_CHECK_CATEGORIES;
  return input.filter((item) => PAGE_STATIC_CHECK_CATEGORIES.includes(item));
}

function buildTestRunResult(
  startedAt: number,
  logs: LocodeTestRunLogEntry[],
  requestLogs: LocodeTestRequestLogEntry[],
  assertionResults: LocodeTestAssertionResult[],
  snapshot?: unknown,
  error?: string,
): LocodeTestRunResult {
  const failed = assertionResults.some((item) => !item.passed) || Boolean(error);
  return {
    status: failed ? 'failed' : 'passed',
    duration: Math.max(0, Date.now() - startedAt),
    logs,
    requestLogs,
    assertionResults,
    ...(snapshot !== undefined ? { snapshot } : {}),
    ...(error ? { error } : {}),
  };
}

function testLog(level: LocodeTestRunLogEntry['level'], message: string): LocodeTestRunLogEntry {
  return { level, message, timestamp: new Date().toISOString() };
}

function validateTestRequestSchema(content: ApiRequestInput): LocodeTestAssertionResult[] {
  const schema = content.requestSchema;
  if (!schema) return [];
  const results: LocodeTestAssertionResult[] = [];
  for (const key of schema.required ?? []) {
    const actual = getApiRequestField(content, key);
    const passed = actual !== undefined && actual !== null && actual !== '';
    results.push({
      name: `必填参数 ${key}`,
      passed,
      actual,
      expected: '非空',
      ...(passed ? {} : { message: `缺少必填参数 ${key}` }),
    });
  }
  for (const [key, type] of Object.entries(schema.fieldTypes ?? {})) {
    const actual = getApiRequestField(content, key);
    if (actual === undefined || actual === null || actual === '') continue;
    const actualType = Array.isArray(actual) ? 'array' : typeof actual;
    const passed = actualType === type;
    results.push({
      name: `参数类型 ${key}`,
      passed,
      actual: actualType,
      expected: type,
      ...(passed ? {} : { message: `参数 ${key} 应为 ${type}` }),
    });
  }
  return results;
}

function getApiRequestField(content: ApiRequestInput, key: string): unknown {
  if (content.query && key in content.query) return content.query[key];
  if (content.params && key in content.params) return content.params[key];
  if (isRecord(content.body) && key in content.body) return content.body[key];
  return undefined;
}

function evaluateTestAssertions(
  assertions: LocodeApiTestAssertion[] | undefined,
  responseStatus: number,
  responseData: unknown,
): LocodeTestAssertionResult[] {
  const assertionData = buildAssertionResponseData(responseStatus, responseData);
  return (assertions ?? []).map((assertion) => {
    const actualValue =
      assertion.target === 'status'
        ? responseStatus
        : getJsonPathValue(assertionData, assertion.target);
    const passed = matchesTestAssertion(actualValue, assertion);
    return {
      id: assertion.id,
      name: assertion.name ?? assertion.target,
      target: assertion.target,
      operator: assertion.operator,
      passed,
      actual: assertion.operator === 'typeOf' ? getRuntimeValueType(actualValue) : actualValue,
      expected: assertion.expected,
      ...(passed ? {} : { message: getAssertionFailureMessage(assertion, actualValue) }),
    };
  });
}

function buildAssertionResponseData(responseStatus: number, responseData: unknown): unknown {
  if (isRecord(responseData) && Object.prototype.hasOwnProperty.call(responseData, 'code')) {
    return responseData;
  }
  if (isRecord(responseData) && Object.prototype.hasOwnProperty.call(responseData, 'data')) {
    return responseData;
  }
  if (responseStatus >= 200 && responseStatus < 300) {
    return { code: 0, data: responseData };
  }
  return responseData;
}

function getJsonPathValue(source: unknown, path: string): unknown {
  const normalized = path.startsWith('$.')
    ? path.slice(2)
    : path.startsWith('$')
      ? path.slice(1)
      : path;
  if (!normalized) return source;
  const tokens = normalized
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .map((item) => item.trim())
    .filter(Boolean);
  let current = source;
  for (const token of tokens) {
    if (Array.isArray(current)) {
      const index = Number(token);
      current = Number.isInteger(index) ? current[index] : undefined;
    } else if (isRecord(current)) {
      current = current[token];
    } else {
      return undefined;
    }
  }
  return current;
}

function matchesTestAssertion(actual: unknown, assertion: LocodeApiTestAssertion): boolean {
  const expected = assertion.expected;
  switch (assertion.operator) {
    case 'equals':
      return JSON.stringify(actual) === JSON.stringify(expected);
    case 'notEquals':
      return JSON.stringify(actual) !== JSON.stringify(expected);
    case 'contains':
      return String(actual ?? '').includes(String(expected ?? ''));
    case 'exists':
      return actual !== undefined && actual !== null;
    case 'notExists':
      return actual === undefined || actual === null;
    case 'gt':
      return Number(actual) > Number(expected);
    case 'gte':
      return Number(actual) >= Number(expected);
    case 'lt':
      return Number(actual) < Number(expected);
    case 'lte':
      return Number(actual) <= Number(expected);
    case 'matches':
      return new RegExp(String(expected ?? '')).test(String(actual ?? ''));
    case 'typeOf':
      return (
        typeof expected === 'string' &&
        ['string', 'number', 'boolean', 'object', 'array', 'null'].includes(expected) &&
        getRuntimeValueType(actual) === expected
      );
    default:
      return false;
  }
}

function getRuntimeValueType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function getAssertionFailureMessage(assertion: LocodeApiTestAssertion, actual: unknown): string {
  if (assertion.operator === 'typeOf') {
    return `${assertion.target} 类型断言失败，期望 ${String(
      assertion.expected,
    )}，实际 ${getRuntimeValueType(actual)}`;
  }
  if (assertion.operator === 'exists') return `${assertion.target} 字段不存在`;
  if (assertion.operator === 'notExists') return `${assertion.target} 字段不应存在`;
  return `${assertion.target} ${assertion.operator} 断言失败`;
}

function prefixAssertionResults(
  prefix: string,
  results: LocodeTestAssertionResult[],
): LocodeTestAssertionResult[] {
  return results.map((result) => ({
    ...result,
    name: `${prefix} / ${result.name}`,
  }));
}

function resolveApiStepTemplates(
  step: LocodeApiTestStep,
  context: Record<string, unknown>,
): { input: ApiRequestInput; missing: string[] } {
  const missing = new Set<string>();
  return {
    input: {
      ...step,
      query: resolveTemplates(step.query, context, missing),
      params: resolveTemplates(step.params, context, missing),
      headers: resolveTemplates(step.headers, context, missing),
      body: resolveTemplates(step.body, context, missing),
      assertions: resolveTemplates(step.assertions, context, missing),
    },
    missing: Array.from(missing),
  };
}

function resolveTemplates<T>(value: T, context: Record<string, unknown>, missing: Set<string>): T {
  if (typeof value === 'string') {
    const exact = value.match(/^\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}$/);
    if (exact) {
      const key = exact[1]!;
      if (!Object.prototype.hasOwnProperty.call(context, key)) {
        missing.add(key);
        return undefined as T;
      }
      return context[key] as T;
    }
    return value.replace(/\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g, (_match, key: string) => {
      if (!Object.prototype.hasOwnProperty.call(context, key)) {
        missing.add(key);
        return '';
      }
      return String(context[key] ?? '');
    }) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveTemplates(item, context, missing)) as T;
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, resolveTemplates(child, context, missing)]),
    ) as T;
  }
  return value;
}

function captureApiStepValues(
  step: LocodeApiTestStep,
  responseStatus: number,
  responseData: unknown,
  context: Record<string, unknown>,
): void {
  if (!step.capture) return;
  const assertionData = buildAssertionResponseData(responseStatus, responseData);
  for (const [key, path] of Object.entries(step.capture)) {
    context[key] = getJsonPathValue(assertionData, path);
  }
}

function runSavedApiSandbox(content: ApiRuntimeContent): {
  status: number;
  data: unknown;
  requestLog: LocodeTestRequestLogEntry;
} {
  const method = normalizeHttpMethod(content.method) ?? 'GET';
  const status = content.sandbox?.mockStatus ?? content.expected?.status ?? 200;
  const records = (content.sandbox?.seedData ?? []).map((item) => ({ ...item }));
  const data =
    content.sandbox?.mockResponse !== undefined
      ? content.sandbox.mockResponse
      : method === 'GET'
        ? { code: 0, data: buildSandboxListData(records, content.query) }
        : { code: 0, data: content.body ?? null };
  return {
    status,
    data,
    requestLog: {
      method,
      path: content.path,
      status,
      request: content,
      response: data,
    },
  };
}

function buildSandboxListData(
  records: Record<string, unknown>[],
  query: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const pageNo = toPositiveInt(query?.pageNo ?? query?.page ?? query?.current, 1);
  const pageSize = toPositiveInt(query?.pageSize ?? query?.size, 10);
  const start = (pageNo - 1) * pageSize;
  return {
    objList: records.slice(start, start + pageSize),
    pageDesc: { totalRows: records.length, pageNo, pageSize },
  };
}

function toPositiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function normalizeTestCaseSource(value: unknown): LocodeApiTestCaseDraft['source'] {
  return value === 'manual' || value === 'preset' || value === 'ai' ? value : 'manual';
}

function normalizeTagList(value: unknown): string[] {
  const parsed = parseJsonValue(value);
  return Array.isArray(parsed)
    ? uniqueStrings(parsed.filter((item): item is string => typeof item === 'string'))
    : [];
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter((value) => Boolean(value))));
}

function parseJsonValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function createApiTestCaseId(ref: LocodeArtifactRef, name: string, index = 0): string {
  const slug =
    normalizeString(name)
      ?.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `case-${index + 1}`;
  return `ai-${ref.fileId}-${slug}`;
}

function createPageTestCaseId(ref: LocodeArtifactRef, name: string, index = 0): string {
  const slug =
    normalizeString(name)
      ?.toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `case-${index + 1}`;
  return `ai-${ref.fileId}-${slug}`;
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
  if (isDocumentArtifact(artifact.fileType)) {
    const docType = artifact.docType ?? defaultDocumentType(artifact.fileType);
    if (
      !docType ||
      ['workspace', 'applicationMap', 'testStats'].includes(docType) ||
      (artifact.fileType === 'md' && docType !== 'requirement' && docType !== 'plan') ||
      (artifact.fileType === 'db' && docType !== 'tableDesign') ||
      (artifact.fileType === 'ontology' && docType !== 'ontology') ||
      (docType === 'plan' && artifact.fileType !== 'md')
    ) {
      issues.push({
        artifactIndex,
        severity: 'error',
        message: '普通文档必须有匹配的 docType，系统单例不能进入文件树。',
      });
    }
    if (!(artifact.name || artifact.path))
      issues.push({ artifactIndex, severity: 'error', message: '文档必须提供名称或路径。' });
    if (
      artifact.fileType === 'md' ? typeof artifact.source !== 'string' : !isRecord(artifact.content)
    ) {
      issues.push({
        artifactIndex,
        severity: 'error',
        message: 'Markdown 使用 source，JSON 文档使用 content。',
      });
    }
    return issues;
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
    !isRecord(artifact.content.body) &&
    !Array.isArray(artifact.content.body)
  ) {
    issues.push({
      artifactIndex,
      severity: 'error',
      message: 'page/mobile artifact content.body is required.',
    });
  }
  if (artifact.fileType === 'page' && isRecord(artifact.content)) {
    const validation = validatePageStaticDocument({
      ...artifact.content,
      ...(artifact.content.id === undefined && artifact.fileId ? { id: artifact.fileId } : {}),
      ...(artifact.content.name === undefined && artifact.name ? { name: artifact.name } : {}),
    });
    for (const issue of validation.issues) {
      issues.push({
        artifactIndex,
        severity: issue.severity,
        code: issue.ruleId,
        target: issue.target,
        message: issue.message,
      });
    }
  }
  if (artifact.fileType === 'api' && isRecord(artifact.content)) {
    const validation = validateGatewayApiStaticDocument(artifact.content);
    for (const issue of validation.issues) {
      issues.push({
        artifactIndex,
        severity: issue.severity,
        code: issue.ruleId,
        target: issue.target,
        message: issue.message,
      });
    }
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
  options: { displayPathMap: Map<string, string> },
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
    fallbackPath: `未归类/${artifactFileName(name, fileType)}`,
    displayPathMap: options.displayPathMap,
  });
  return {
    fileId,
    fileType,
    name,
    moduleId: firstString(value, ['moduleId']),
    path,
    raw: value,
  };
}

function normalizeApiRef(
  value: Record<string, unknown>,
  options: { displayPathMap: Map<string, string> },
): LocodeArtifactRef | null {
  const fileId = firstString(value, ['optApiId']);
  const name = firstString(value, ['optName']);
  if (!fileId || !name) return null;
  const path = resolveArtifactRefDisplayPath({
    fileId,
    fileType: 'api',
    name,
    fallbackPath: `未归类/${name}.api.json`,
    displayPathMap: options.displayPathMap,
  });
  return {
    fileId,
    fileType: 'api',
    name,
    moduleId: firstString(value, ['moduleId']),
    path,
    ...(firstString(value, ['routeUrl']) ? { routeUrl: firstString(value, ['routeUrl']) } : {}),
    raw: value,
  };
}

function normalizeFlowRef(
  value: Record<string, unknown>,
  options: { displayPathMap: Map<string, string> },
): LocodeArtifactRef | null {
  const fileId = firstString(value, ['flowCode']);
  const name = firstString(value, ['flowName']);
  if (!fileId || !name) return null;
  const path = resolveArtifactRefDisplayPath({
    fileId,
    fileType: 'flow',
    name,
    fallbackPath: `未归类/${name}.flow.json`,
    displayPathMap: options.displayPathMap,
  });
  return {
    fileId,
    fileType: 'flow',
    name,
    moduleId: firstString(value, ['moduleId']),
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
    const parts = [...directoryNamesFor(node.parentId, directories), canonicalNodeName(node)];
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
  _modules: LocodeModuleInfo[] | undefined,
): string | undefined {
  return normalizeArtifactDisplayPath(artifact.input.path)?.path;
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

function isDocumentArtifact(fileType: string): boolean {
  return (
    fileType === 'md' || fileType === 'db' || fileType === 'ontology' || fileType === 'document'
  );
}
function documentArtifactType(docType: string | undefined): LocodeArtifactType | undefined {
  if (docType === 'requirement' || docType === 'plan') return 'md';
  if (docType === 'tableDesign') return 'db';
  if (docType === 'ontology') return 'ontology';
  return undefined;
}
function defaultDocumentType(fileType: string): string | undefined {
  if (fileType === 'md') return 'requirement';
  if (fileType === 'db') return 'tableDesign';
  if (fileType === 'ontology') return 'ontology';
  return undefined;
}

function artifactFileName(name: string, fileType: LocodeArtifactType): string {
  if (fileType === REACT_PAGE_FILE_TYPE) {
    return `${name}.page.tsx`;
  }
  return fileType === 'md' ? `${name}.md` : `${name}.${fileType}.json`;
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
  if (!artifact.content || isDocumentArtifact(artifact.fileType)) return undefined;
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
    ?.replace(/\.(?:page|mobile|api|flow|db|document)\.json$/i, '')
    ?.replace(/\.md$/i, '')
    .replace(/\.json$/i, '');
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

function normalizeSharedFileTreeNode(value: unknown): SharedFileTreeNode[] {
  if (!isRecord(value)) throw new Error('Invalid workspace node');
  const id = firstString(value, ['id']);
  const name = firstString(value, ['name']);
  if (!id || !name) throw new Error('Workspace node requires id and name');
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
  if (value.type !== 'file' || !isArtifactFileType(fileType))
    throw new Error('Unsupported workspace node type');
  const docType = firstString(value, ['docType']) ?? defaultDocumentType(fileType);
  if (
    isDocumentArtifact(fileType) &&
    (!docType || ['workspace', 'applicationMap', 'testStats'].includes(docType))
  ) {
    throw new Error('Invalid workspace document type');
  }
  const remoteId = firstString(value, ['remoteId']) ?? id;
  const lastUpdateTime = firstString(value, ['lastUpdateTime']);
  const remoteUpdatedAt = normalizeTimestamp(value.remoteUpdatedAt);
  return [
    {
      id,
      type: 'file',
      fileType,
      ...(docType ? { docType } : {}),
      name,
      parentId,
      remoteId,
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
    value === 'md' ||
    value === 'db' ||
    value === 'ontology' ||
    value === 'document' ||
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
  workspaceRevision?: string,
): LocodeFileTreeResult {
  const flatNodes = nodes.map((node) => sharedNodeToFileTreeNode(node, nodes));
  const byParent = new Map<string | null, LocodeFileTreeNode[]>();
  for (const node of flatNodes) {
    const parentId = node.parentId ?? null;
    if (!byParent.has(parentId)) byParent.set(parentId, []);
    byParent.get(parentId)!.push({ ...node, children: node.type === 'directory' ? [] : undefined });
  }
  for (const children of byParent.values()) {
    children.sort((left, right) => {
      const order = (left.sortOrder ?? 0) - (right.sortOrder ?? 0);
      if (order !== 0) return order;
      return left.type === right.type
        ? left.name.localeCompare(right.name)
        : left.type === 'directory'
          ? -1
          : 1;
    });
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
    workspaceSync: {
      mode: workspaceRevision === undefined ? 'v1' : 'v2',
      ...(workspaceRevision !== undefined ? { revision: workspaceRevision } : {}),
    },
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
    ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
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

function evaluateFileOperationBatch(
  nodes: SharedFileTreeNode[],
  operations: LocodeFileOperation[],
  plannedIds: Record<number, string[]>,
): {
  validation: LocodeFileOperationValidationResult;
  preview: LocodeFileOperationPreview[];
  nodes: SharedFileTreeNode[];
} {
  const issues: LocodeFileOperationIssue[] = [];
  const preview: LocodeFileOperationPreview[] = [];
  let nextNodes = [...nodes];
  if (operations.length === 0) {
    issues.push({ operationIndex: 0, severity: 'error', message: 'operations is required.' });
  }
  operations.forEach((operation, index) => {
    const operationIssues = validateSingleFileOperation(
      nextNodes,
      operation,
      index,
      plannedIds[index] ?? [],
    );
    issues.push(...operationIssues);
    if (operationIssues.some((issue) => issue.severity === 'error')) return;
    const applied = applyFileOperationLocally(nextNodes, operation, {
      operationIndex: index,
      plannedIds: plannedIds[index] ?? [],
      now: Date.now() + index,
    });
    nextNodes = applied.nodes;
    preview.push(applied.preview);
  });
  return {
    validation: { ok: !issues.some((issue) => issue.severity === 'error'), issues },
    preview,
    nodes: nextNodes,
  };
}

function validateSingleFileOperation(
  nodes: SharedFileTreeNode[],
  operation: LocodeFileOperation,
  operationIndex: number,
  plannedIds: string[],
): LocodeFileOperationIssue[] {
  const issue = (message: string): LocodeFileOperationIssue => ({
    operationIndex,
    severity: 'error',
    message,
  });
  if (!['rename', 'move', 'copy', 'mkdir', 'rmdir'].includes(operation.action)) {
    return [issue('Unsupported action.')];
  }

  if (operation.action === 'rmdir') {
    const source = resolveFileOperationNode(nodes, operation);
    if (!source) return [issue('Source directory not found.')];
    if (source.type !== 'directory') return [issue('rmdir only supports directories.')];
    if (nodes.some((node) => node.parentId === source.id)) {
      return [issue('Directory must be empty before rmdir.')];
    }
    return [];
  }

  if (operation.action === 'mkdir') {
    const newName = normalizeString(operation.newName);
    if (!newName) return [issue('newName is required for mkdir.')];
    if (!isValidFileOperationName(newName)) return [issue(`Invalid directory name: ${newName}`)];
    const targetIssue = getFileOperationTargetIssue(nodes, operation);
    if (targetIssue) return [issue(targetIssue)];
    const targetParent = resolveFileOperationTargetParent(nodes, operation);
    const targetParentId = targetParent?.id ?? null;
    if (hasSiblingCanonicalName(nodes, targetParentId, { type: 'directory', name: newName })) {
      return [issue(`Target directory already contains ${newName}.`)];
    }
    if (plannedIds.length !== 1) {
      return [issue('mkdir requires exactly one planned node id.')];
    }
    const afterIssue = getAfterNodeIssue(nodes, operation, targetParentId);
    return afterIssue ? [issue(afterIssue)] : [];
  }

  const source = resolveFileOperationNode(nodes, operation);
  if (!source) return [issue('Source node not found.')];
  if (operation.action === 'rename') {
    const newName = normalizeString(operation.newName);
    if (!newName) return [issue('newName is required.')];
    if (!isValidFileOperationName(newName)) return [issue(`Invalid node name: ${newName}`)];
    if (hasSiblingCanonicalName(nodes, source.parentId, source, source.id, newName)) {
      return [issue(`Sibling name already exists: ${canonicalNodeName(source, newName)}`)];
    }
    return [];
  }

  const targetIssue = getFileOperationTargetIssue(nodes, operation);
  if (targetIssue) return [issue(targetIssue)];
  const targetParent = resolveFileOperationTargetParent(nodes, operation);
  const targetParentId = targetParent?.id ?? null;
  if (
    source.type === 'directory' &&
    isSharedNodeSelfOrDescendant(nodes, targetParentId, source.id)
  ) {
    return [issue('Cannot move or copy a directory into itself or its descendants.')];
  }
  if (
    operation.action === 'move' &&
    hasSiblingCanonicalName(nodes, targetParentId, source, source.id)
  ) {
    return [issue(`Target directory already contains ${canonicalNodeName(source)}.`)];
  }
  if (operation.action === 'copy') {
    const newName = normalizeString(operation.newName);
    if (newName && !isValidFileOperationName(newName)) {
      return [issue(`Invalid copied node name: ${newName}`)];
    }
    if (newName && hasSiblingCanonicalName(nodes, targetParentId, source, undefined, newName)) {
      return [issue(`Target directory already contains ${canonicalNodeName(source, newName)}.`)];
    }
    const subtree = collectSharedSubtree(nodes, source.id);
    if (plannedIds.length !== subtree.length) {
      return [issue('Planned copy id count does not match subtree size.')];
    }
  }
  const afterIssue = getAfterNodeIssue(
    nodes,
    operation,
    targetParentId,
    operation.action === 'move' ? source.id : undefined,
  );
  return afterIssue ? [issue(afterIssue)] : [];
}

function planFileOperationIds(
  nodes: SharedFileTreeNode[],
  operations: LocodeFileOperation[],
): Record<number, string[]> {
  const usedIds = new Set(nodes.map((node) => node.id));
  const result: Record<number, string[]> = {};
  let nextNodes = [...nodes];
  operations.forEach((operation, index) => {
    let idCount = 0;
    if (operation.action === 'mkdir') {
      idCount = 1;
    } else if (operation.action === 'copy') {
      const source = resolveFileOperationNode(nextNodes, operation);
      if (source) idCount = collectSharedSubtree(nextNodes, source.id).length;
    }
    if (idCount > 0) {
      const ids: string[] = [];
      for (let plannedIndex = 0; plannedIndex < idCount; plannedIndex += 1) {
        let id = crypto.randomUUID().replace(/-/g, '');
        while (usedIds.has(id)) id = crypto.randomUUID().replace(/-/g, '');
        usedIds.add(id);
        ids.push(id);
      }
      result[index] = ids;
    }
    const operationIssues = validateSingleFileOperation(
      nextNodes,
      operation,
      index,
      result[index] ?? [],
    );
    if (operationIssues.some((item) => item.severity === 'error')) return;
    nextNodes = applyFileOperationLocally(nextNodes, operation, {
      operationIndex: index,
      plannedIds: result[index] ?? [],
      now: Date.now() + index,
    }).nodes;
  });
  return result;
}

function applyFileOperationLocally(
  nodes: SharedFileTreeNode[],
  operation: LocodeFileOperation,
  options: { operationIndex: number; plannedIds: string[]; now: number },
): { nodes: SharedFileTreeNode[]; preview: LocodeFileOperationPreview } {
  const targetParent = resolveFileOperationTargetParent(nodes, operation);
  const targetParentId = targetParent?.id ?? null;
  const targetParentPath = targetParent ? buildSharedNodePath(targetParent, nodes) : '/';

  if (operation.action === 'mkdir') {
    const newName = normalizeString(operation.newName)!;
    const nodeId = options.plannedIds[0]!;
    const directory: SharedFileTreeDirectoryNode = {
      id: nodeId,
      type: 'directory',
      name: newName,
      parentId: targetParentId,
      createdAt: options.now,
      updatedAt: options.now,
    };
    const nextNodes = applyAfterNodePlacement(
      [...nodes, directory],
      nodeId,
      targetParentId,
      operation.afterNodeId,
    );
    return {
      nodes: nextNodes,
      preview: {
        operationIndex: options.operationIndex,
        action: 'mkdir',
        nodeId,
        nodeName: newName,
        newName,
        targetParentId,
        targetParentPath,
        createdNodeIds: [nodeId],
      },
    };
  }

  const source = resolveFileOperationNode(nodes, operation);
  if (!source) throw new Error(`Source node not found for operation ${options.operationIndex}`);
  if (operation.action === 'rmdir') {
    const parent = source.parentId
      ? nodes.find(
          (node): node is SharedFileTreeDirectoryNode =>
            node.type === 'directory' && node.id === source.parentId,
        )
      : undefined;
    return {
      nodes: nodes.filter((node) => node.id !== source.id),
      preview: {
        operationIndex: options.operationIndex,
        action: 'rmdir',
        nodeId: source.id,
        nodeName: source.name,
        targetParentId: source.parentId,
        targetParentPath: parent ? buildSharedNodePath(parent, nodes) : '/',
      },
    };
  }
  if (operation.action === 'rename') {
    const newName = normalizeString(operation.newName)!;
    return {
      nodes: nodes.map((node) =>
        node.id === source.id ? { ...node, name: newName, updatedAt: options.now } : node,
      ),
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
    const movedNodes = nodes.map((node) =>
      node.id === source.id ? { ...node, parentId: targetParentId, updatedAt: options.now } : node,
    );
    return {
      nodes: applyAfterNodePlacement(movedNodes, source.id, targetParentId, operation.afterNodeId),
      preview: {
        operationIndex: options.operationIndex,
        action: 'move',
        nodeId: source.id,
        nodeName: source.name,
        targetParentId,
        targetParentPath,
      },
    };
  }

  const copiedNodes = copySharedNodeSubtree(nodes, source, targetParentId, {
    now: options.now,
    plannedIds: options.plannedIds,
    newName: normalizeString(operation.newName),
  });
  const createdNodes = copiedNodes.map((copiedNode) => {
    const { sourceId, ...node } = copiedNode;
    void sourceId;
    return node;
  });
  const nextNodes = applyAfterNodePlacement(
    [...nodes, ...createdNodes],
    createdNodes[0]!.id,
    targetParentId,
    operation.afterNodeId,
  );
  return {
    nodes: nextNodes,
    preview: {
      operationIndex: options.operationIndex,
      action: 'copy',
      nodeId: source.id,
      nodeName: source.name,
      targetParentId,
      targetParentPath,
      newName: createdNodes[0]?.name,
      createdNodeIds: createdNodes.map((node) => node.id),
    },
  };
}

function applyAfterNodePlacement(
  nodes: SharedFileTreeNode[],
  nodeId: string,
  parentId: string | null,
  afterNodeId: string | null | undefined,
): SharedFileTreeNode[] {
  if (afterNodeId === undefined) return nodes;
  const siblings = nodes
    .filter((node) => node.parentId === parentId && node.id !== nodeId)
    .sort(compareSharedNodeOrder);
  const orderUpdates = new Map<string, number>();
  let sortOrder: number;
  if (afterNodeId === null) {
    sortOrder = siblings.length === 0 ? 0 : (siblings[0]!.sortOrder ?? 0) - 1000;
  } else {
    const afterIndex = siblings.findIndex((node) => node.id === afterNodeId);
    if (afterIndex < 0) throw new Error(`afterNodeId not found among siblings: ${afterNodeId}`);
    let afterNode = siblings[afterIndex]!;
    let nextNode: SharedFileTreeNode | undefined = siblings[afterIndex + 1];
    if (nextNode) {
      const afterOrder = afterNode.sortOrder ?? 0;
      const nextOrder = nextNode.sortOrder ?? 0;
      const midpoint = (afterOrder + nextOrder) / 2;
      if (midpoint === afterOrder || midpoint === nextOrder) {
        siblings.forEach((sibling, index) => orderUpdates.set(sibling.id, index * 1000));
        afterNode = { ...afterNode, sortOrder: orderUpdates.get(afterNode.id)! };
        nextNode = nextNode
          ? { ...nextNode, sortOrder: orderUpdates.get(nextNode.id)! }
          : undefined;
        sortOrder = nextNode
          ? ((afterNode.sortOrder ?? 0) + (nextNode.sortOrder ?? 0)) / 2
          : (afterNode.sortOrder ?? 0) + 1000;
      } else {
        sortOrder = midpoint;
      }
    } else {
      sortOrder = (afterNode.sortOrder ?? 0) + 1000;
    }
  }
  return nodes.map((node) => {
    if (node.id === nodeId) return { ...node, sortOrder };
    const normalizedOrder = orderUpdates.get(node.id);
    return normalizedOrder === undefined ? node : { ...node, sortOrder: normalizedOrder };
  });
}

function compareSharedNodeOrder(left: SharedFileTreeNode, right: SharedFileTreeNode): number {
  const order = (left.sortOrder ?? 0) - (right.sortOrder ?? 0);
  if (order !== 0) return order;
  if (left.type !== right.type) return left.type === 'directory' ? -1 : 1;
  const nameOrder = canonicalNodeName(left).localeCompare(canonicalNodeName(right));
  return nameOrder !== 0 ? nameOrder : left.id.localeCompare(right.id);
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

type SharedNodeNameDescriptor =
  | Pick<SharedFileTreeDirectoryNode, 'type' | 'name'>
  | Pick<SharedFileTreeFileNode, 'type' | 'name' | 'fileType'>;

function hasSiblingCanonicalName(
  nodes: SharedFileTreeNode[],
  parentId: string | null,
  candidate: SharedNodeNameDescriptor,
  excludeNodeId?: string,
  overrideName?: string,
): boolean {
  const candidateName = canonicalNodeName(candidate, overrideName);
  return nodes.some(
    (node) =>
      node.parentId === parentId &&
      node.id !== excludeNodeId &&
      canonicalNodeName(node) === candidateName,
  );
}

function canonicalNodeName(node: SharedNodeNameDescriptor, overrideName?: string): string {
  const name = overrideName ?? node.name;
  return node.type === 'directory' ? name : artifactFileName(name, node.fileType);
}

function isValidFileOperationName(name: string): boolean {
  return name !== '.' && name !== '..' && !name.includes('/') && !name.includes('\\');
}

function getAfterNodeIssue(
  nodes: SharedFileTreeNode[],
  operation: LocodeFileOperation,
  targetParentId: string | null,
  excludedNodeId?: string,
): string | undefined {
  if (operation.afterNodeId === undefined || operation.afterNodeId === null) return undefined;
  const afterNode = nodes.find((node) => node.id === operation.afterNodeId);
  if (!afterNode || afterNode.id === excludedNodeId || afterNode.parentId !== targetParentId) {
    return `afterNodeId not found among target siblings: ${operation.afterNodeId}`;
  }
  return undefined;
}

function fileOperationStageStale(message: string): Error {
  return new Error(`FILE_OPERATION_STAGE_STALE: ${message}`);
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
  const rootName = options.newName ?? getFileOperationCopyName(source, nodes, targetParentId);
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
      ...(node.docType ? { docType: node.docType } : {}),
      name,
      parentId,
      remoteId: id,
      createdAt: options.now,
      updatedAt: options.now,
      ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
    };
  });
}

function getFileOperationCopyName(
  source: SharedFileTreeNode,
  nodes: SharedFileTreeNode[],
  targetParentId: string | null,
): string {
  const first = `${source.name} 副本`;
  if (!hasSiblingCanonicalName(nodes, targetParentId, source, undefined, first)) return first;
  for (let index = 2; ; index += 1) {
    const candidate = `${first} ${index}`;
    if (!hasSiblingCanonicalName(nodes, targetParentId, source, undefined, candidate)) {
      return candidate;
    }
  }
}

function normalizeCopiedFileOperationInput(
  read: { content?: Record<string, unknown>; source?: string },
  fileType: LocodeArtifactType,
  id: string,
  name: string,
): Pick<LocodeArtifactInput, 'content' | 'source' | 'codePageUseCase'> {
  if (fileType === 'md') return { source: read.source ?? '' };
  if (isDocumentArtifact(fileType)) return { content: structuredClone(read.content ?? {}) };
  if (fileType === REACT_PAGE_FILE_TYPE) {
    return {
      source: read.source ?? '',
      content: structuredClone(read.content ?? {}),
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
