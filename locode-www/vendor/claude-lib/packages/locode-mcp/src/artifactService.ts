import { artifactDiffDigest, projectArtifactDiff } from './artifactDiff.js';
import { readLocodeApiWriterContext } from './apiWriterContext.js';
import { parseLocodeApiWriterWorkOrder } from './apiWriterWorkOrder.js';
import { createLocodeApiWriterSkeleton } from './apiWriterSkeleton.js';
import {
  businessProgressEvidenceBindingFromBatch,
  captureBusinessProgressRuntimeCase,
  savedTestArtifactFingerprint,
  savedTestCaseDefinitionFingerprint,
  type BatchProgress,
  type BusinessProgressEvidenceBinding,
  type BusinessProgressRuntimeCase,
  type BusinessProgressSavedTestRun,
  type BusinessProgressArtifactPublicationReview,
  type BusinessProgressDatabasePublication,
} from '@local/claude-code-agent-core/browser';
import { LocodeBusinessAcceptanceService } from './businessAcceptanceService.js';
import {
  parseApprovalReadbackInput,
  readNativeApproval,
  type LocodeApprovalReadbackInput,
} from './approvalReadbackService.js';
import { ProjectGenerationSession, validateProjectGeneration } from './projectGeneration.js';
import { workspaceDirectoryId as directoryIdFor } from './workspaceDirectoryIdentity.js';
import { frozenRecoveryIdentity, readRecoveryOutcome } from './workspaceUncertainRecovery.js';
import { inspectWorkflowLayout } from '@shenbi/workflow-layout/geometry';
import { resolveWorkspaceArtifactId } from './resourceIdentity.js';
import { artifactSummary, contextPage } from './contextProjection.js';
import {
  publishSavedArtifact,
  type LocodeArtifactPublicationInput,
  type LocodeArtifactPublicationStatus,
} from './artifactPublication.js';
import { LocodeWorkspaceCommitError, workspaceCommitFailure } from './workspaceCommitFailure.js';
import { validateLocodeToolInput } from './toolInputValidation.js';
import { auditBusinessContracts } from './businessContractAudit.js';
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
  collectTableDesignStructureIssues,
  collectFlowTopologyIssues,
  collectWorkflowFlowSaveIssues,
  bindWorkflowFlowSaveIntent,
  rekeyWorkflowFlowIntent,
  normalizeWorkflowEdgeLayout,
  validateGatewayApiStaticDocument,
  validatePageStaticDocument,
  type PageSchema,
  type SchemaNode,
} from '@shenbi/schema';
import type { McpActivityEventV1 } from '@shenbi/locode-mcp-activity';
import { inspectInstallation, listSkills, loadManifest } from '@locode2/skills';
import type {
  ResearchDocumentInput,
  ResearchSearchInput,
  ResearchSourceReadInput,
  ResearchSourceScope,
  ResearchSourceService,
} from '@local/claude-code-agent-core/browser';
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
  buildGatewayContractSchemas,
  gatewayDocumentToDraftFields,
  getGatewayRouteUrl,
  type LocodeGatewayDocument,
} from './gatewayDraft.js';
import { inferGatewayContractSchemas } from './gatewayContractInference.js';
import {
  mergeReviewedApiMetadata,
  readCanonicalApiMetadata,
  readReviewedApiMetadata,
  verifyApiMetadataReadback,
} from './apiDocumentation.js';
import { LocodeDatabaseService, type LocodeDatabaseSessionState } from './databaseService.js';
import { createBusinessModule, type LocodeModuleCreateInput } from './moduleService.js';
import {
  parseDatabaseVerificationTarget,
  type DatabaseVerificationTarget,
} from './databaseVerification.js';
import { readOntologyVerification } from './ontologyVerification.js';
import type { DatabaseComparisonInput } from './databaseComparison.js';
import { LocodeFlowRuntimeService } from './flowRuntimeService.js';
import { LocodeGatewayRuntimeService } from './gatewayRuntimeService.js';
import { LocodeMenuService } from './menuService.js';
import { LocodePermissionService, type LocodePermissionStageInput } from './permissionService.js';
import {
  createStageAuthContextHash,
  createStageRecord,
  MemoryStageRepository,
  stagedWriteScope,
  type LocodeStageRecord,
  type StageRepository,
  type UncertainWriteQuery,
  type UncertainWriteScope,
} from './stageRepository.js';
import {
  mergeLocodePageDraftToSchema,
  normalizeLocodePageSchema,
  splitPageSchemaForDraft,
} from './pageDraft.js';
import {
  buildReactPageDraftPageDefinition,
  extractReactPageModulesFromDraft,
  validateReactPageProject,
  extractReactPageSourceFromDraft,
  isReactPageDraft,
  REACT_PAGE_CODE_USE_CASES,
  REACT_PAGE_FILE_TYPE,
  type ReactPageCodeUseCase,
} from './reactPageSource.js';
import type {
  LocodeApplicationInfo,
  LocodeArtifactInput,
  LocodeDesignDocumentStageInput,
  LocodeDesignDocumentSummary,
  LocodeArtifactRef,
  LocodeArtifactType,
  LocodeArtifactValidationIssue,
  LocodeArtifactValidationResult,
  LocodeArtifactResolutionResult,
  LocodeApiTestAssertion,
  LocodeApiTestCaseContent,
  LocodeApiTestCaseDraft,
  LocodeApiTestCaseInput,
  LocodeApiTestCasesSaveInput,
  LocodeApiTestCasesSaveResult,
  LocodeApiTestContextInput,
  LocodeApiTestContextResult,
  LocodeApiContractContextInput,
  LocodeApiContractContextResult,
  LocodeApiContractSaveInput,
  LocodeApiContractSaveResult,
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
  LocodeFileTreeInput,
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
  canonicalJson,
  createId,
  extractList,
  firstNumber,
  firstString,
  isRecord,
  normalizeString,
  parseOptionalJsonObject,
} from './utils.js';
import { isTruthyEnv } from './debugLog.js';
import {
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME,
  LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
  LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
  resolveLocodeToolWireName,
} from './toolDefinitions.js';
import { LocodePartialWriteError, type LocodePartialWriteDetails } from './partialWrite.js';
import { LocodeArtifactsRequiredError } from './artifactInputError.js';

interface StagedArtifact {
  /** Durable current-run receipt retained before result metadata dispatch, never model history. */
  savedTestRun?: BusinessProgressSavedTestRun;
  input: LocodeArtifactInput;
  fileId: string;
  name: string;
  /** Captured stage snapshots retain own undefined values when native ownership/path is absent. */
  moduleId?: string | undefined;
  path?: string | undefined;
  operation: 'create' | 'update';
}

interface StagedFileOperationBatch {
  expectedGeneration: string;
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
  projectGeneration: string;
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
  /** Epoch already captured by the embedding host; omitted until the first explicit context read. */
  projectGeneration?: string;
  moduleId?: string;
  client?: LocodeBackendClient;
  mcpClientId?: string;
  mcpClientName?: string;
  mcpStatusUrl?: string;
  mcpStatusScope?: string;
  mcpStatusToken?: string;
  stageRepository?: StageRepository;
  /** Trusted host providers; native application identity is read before constructing a scoped service. */
  researchSourceFactory?: (
    scope: ResearchSourceScope,
  ) => Promise<ResearchSourceService> | ResearchSourceService;
}

type LocodeApplicationContext = {
  application: LocodeApplicationInfo;
  modules: LocodeModuleInfo[];
  artifacts: LocodeArtifactRef[];
  defaultModuleIds: { api?: string };
  skills: string[];
  skillBundle: {
    bundleVersion: string;
    skills: Array<{ name: string; digest: string }>;
    clientKind?: string;
    nativeInstallation?: Record<string, unknown>;
  };
};

interface LocodeArtifactServiceState {
  researchSources: Map<string, Promise<ResearchSourceService>>;
  mcpActivityOutbox: Map<string, McpActivityOutboxItem>;
  mcpActivityReportedIds: Set<string>;
  mcpActivityOutboxTimer?: ReturnType<typeof setTimeout> | undefined;
  applicationContextCache?: { expiresAt: number; value: LocodeApplicationContext } | undefined;
  applicationContextGeneration: number;
  projectGeneration: ProjectGenerationSession;
  database: LocodeDatabaseSessionState;
}

export class LocodeArtifactService {
  private readonly client: LocodeBackendClient;
  private readonly mcpClientId: string;
  private readonly mcpClientName: string;
  private readonly mcpStatusUrl: string | undefined;
  private readonly mcpStatusScope: string | undefined;
  private readonly mcpStatusToken: string | undefined;
  private readonly fetchImpl: typeof fetch;
  private readonly stageRepository: StageRepository;
  private readonly stageAuthContextHash: string;
  private readonly menuService: LocodeMenuService;
  private readonly permissionService: LocodePermissionService;
  private get researchSources() {
    return this.state.researchSources;
  }
  private readonly databaseService: LocodeDatabaseService;
  private readonly flowRuntimeService: LocodeFlowRuntimeService;
  private readonly gatewayRuntimeService: LocodeGatewayRuntimeService;
  private get mcpActivityOutbox() {
    return this.state.mcpActivityOutbox;
  }
  private get mcpActivityReportedIds() {
    return this.state.mcpActivityReportedIds;
  }
  private get mcpActivityOutboxTimer() {
    return this.state.mcpActivityOutboxTimer;
  }
  private set mcpActivityOutboxTimer(value: ReturnType<typeof setTimeout> | undefined) {
    this.state.mcpActivityOutboxTimer = value;
  }
  private get applicationContextCache() {
    return this.state.applicationContextCache;
  }
  private set applicationContextCache(
    value: LocodeArtifactServiceState['applicationContextCache'],
  ) {
    this.state.applicationContextCache = value;
  }
  private get applicationContextGeneration() {
    return this.state.applicationContextGeneration;
  }
  private set applicationContextGeneration(value: number) {
    this.state.applicationContextGeneration = value;
  }
  private get projectGeneration() {
    return this.state.projectGeneration;
  }
  // An in-flight read belongs to its caller's signal; only completed cache/epochs are shared.
  private applicationContextPromise:
    | { generation: number; promise: Promise<LocodeApplicationContext> }
    | undefined;

  constructor(
    private readonly options: LocodeArtifactServiceOptions,
    private readonly state: LocodeArtifactServiceState = {
      researchSources: new Map(),
      mcpActivityOutbox: new Map(),
      mcpActivityReportedIds: new Set(),
      applicationContextGeneration: 0,
      projectGeneration: new ProjectGenerationSession(),
      database: {
        resourceGenerations: new Map(),
        resourceGenerationChanged: false,
        metadataEpoch: 0,
      },
    },
  ) {
    this.client = options.client ?? new LocodeBackendClient(options);
    if (options.projectGeneration !== undefined)
      this.projectGeneration.frozen(options.projectGeneration);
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
      projectGeneration: this.projectGeneration,
    });
    this.databaseService = new LocodeDatabaseService(
      {
        applicationId: options.applicationId,
        client: this.client,
        getApplicationInfo: () => this.getApplicationInfo(),
        expectedGeneration: () => this.projectGeneration.require(),
      },
      this.state.database,
    );
    this.permissionService = new LocodePermissionService({
      applicationId: options.applicationId,
      client: this.client,
      stageRepository: this.stageRepository,
      authContextHash: this.stageAuthContextHash,
      projectGeneration: this.projectGeneration,
      getApplicationInfo: () => this.getApplicationInfo(),
    });
    this.flowRuntimeService = new LocodeFlowRuntimeService(this.client);
    this.gatewayRuntimeService = new LocodeGatewayRuntimeService(this.client, this.applicationId);
  }

  get applicationId(): string {
    return this.options.applicationId;
  }

  /** Per-invocation transport; stage ownership, epochs and cache invalidation remain shared. */
  withRequestSignal(signal: AbortSignal): LocodeArtifactService {
    signal.throwIfAborted();
    const options = { ...this.options };
    delete options.projectGeneration;
    return new LocodeArtifactService(
      {
        ...options,
        mcpClientId: this.mcpClientId,
        stageRepository: this.stageRepository,
        client: this.client.withRequestSignal(signal),
      },
      this.state,
    );
  }

  get moduleId(): string | undefined {
    return normalizeString(this.options.moduleId);
  }

  /** Host-only API profile context; no native writes or cached application inference. */
  readApiWriterContext(workOrder: unknown) {
    return readLocodeApiWriterContext(this.client, this.applicationId, workOrder);
  }

  /** Authoring aid only: observed scope and comparison hashes never grant a native write. */
  async createApiSkeleton(workOrder: unknown) {
    const order = parseLocodeApiWriterWorkOrder(workOrder);
    if (order.target.mode !== 'create')
      throw new Error('API skeleton requires a reviewed create work order.');
    const context = await this.readApiWriterContext(order);
    const skeleton = createLocodeApiWriterSkeleton(order);
    return {
      ...skeleton,
      applicationId: context.applicationId,
      generation: context.generation,
      moduleId: String(context.module.moduleId),
      target: context.target,
      nativeContextHash: await artifactDiffDigest(context),
      workOrderHash: await artifactDiffDigest(order),
      skeletonDigest: await artifactDiffDigest(skeleton),
    };
  }

  async extractResearchSource(
    input: ResearchDocumentInput,
    sessionId?: string,
    signal?: AbortSignal,
  ) {
    return (await this.researchSourceService(sessionId)).extract(input, signal);
  }

  async fetchResearchSource(input: { url: string }, sessionId?: string, signal?: AbortSignal) {
    return (await this.researchSourceService(sessionId)).fetch(input, signal);
  }

  async searchResearchSources(
    input: ResearchSearchInput,
    sessionId?: string,
    signal?: AbortSignal,
  ) {
    return (await this.researchSourceService(sessionId)).search(input, signal);
  }

  async readResearchSource(
    input: ResearchSourceReadInput,
    sessionId?: string,
    signal?: AbortSignal,
  ) {
    return (await this.researchSourceService(sessionId)).read(input, signal);
  }

  private async researchSourceService(
    sessionId = this.mcpClientId,
  ): Promise<ResearchSourceService> {
    if (!this.options.researchSourceFactory)
      throw new Error('Research material service is not configured by this host.');
    if (!sessionId.trim() || sessionId !== sessionId.trim())
      throw new Error('Research needs a trusted session identity.');
    const application = await this.getApplicationInfo();
    if (application.applicationId !== this.applicationId || !application.topUnit)
      throw new Error('Research needs the authenticated native application and tenant identity.');
    const user = await this.client.request<unknown>('/sys/auth/currentUser');
    if (
      !isRecord(user) ||
      typeof user.userCode !== 'string' ||
      !user.userCode.trim() ||
      user.userCode === 'anonymous'
    )
      throw new Error('Research needs an authenticated native source owner.');
    const ownerFingerprint = await artifactDiffDigest({ userCode: user.userCode });
    const key = JSON.stringify([application.topUnit, ownerFingerprint, sessionId]);
    let service = this.researchSources.get(key);
    if (!service) {
      service = Promise.resolve(
        this.options.researchSourceFactory({
          applicationId: this.applicationId,
          topUnit: application.topUnit,
          sessionId,
          ownerFingerprint,
        }),
      );
      this.researchSources.set(key, service);
      service.catch(() => this.researchSources.delete(key));
    }
    return service;
  }

  async cleanupStages(): Promise<void> {
    await this.stageRepository.cleanup();
  }

  /** Host-only receipt recovery. This path can never dispatch or resolve a workspace write. */
  async recoverArtifactStageReceipt(stageId: string): Promise<LocodeCommitResult> {
    return this.stageRepository
      .withLease(stageId, async () => {
        const stage = await this.stageRepository.get<StagedArtifact[], LocodeCommitResult>(stageId);
        if (
          !stage ||
          stage.kind !== 'artifact' ||
          stage.applicationId !== this.applicationId ||
          !(await this.matchesArtifactStageOwner(stage))
        )
          throw new Error('Artifact stage recovery identity is unavailable.');
        if (stage.state === 'completed' && stage.result) return { ...stage.result, replayed: true };
        if (
          stage.state === 'closed-not-committed' ||
          stage.workspaceCommitPending !== true ||
          !stage.preparedRequest ||
          !Array.isArray(stage.payload) ||
          stage.payload.length === 0
        )
          throw new Error(
            'WORKSPACE_RECEIPT_NOT_UNCERTAIN: retain the original dispatched stage; this check did not dispatch a write.',
          );
        try {
          const request = stage.preparedRequest;
          const baseRevision = validateProjectGeneration(request.baseRevision);
          const operations = Array.isArray(request.operations) ? request.operations : [];
          const targets = stage.payload.map((artifact) => {
            const matches = operations.filter(
              (operation) =>
                isRecord(operation) &&
                operation.kind === 'upsert' &&
                operation.remoteId === artifact.fileId &&
                operation.fileType === artifact.input.fileType,
            );
            const operation = matches.length === 1 ? matches[0] : undefined;
            const nodeId = firstString(operation, ['nodeId']);
            if (!isRecord(operation) || !nodeId || operation.publish !== false)
              throw new Error('Frozen artifact target is unavailable or ambiguous.');
            return {
              nodeId,
              remoteId: artifact.fileId,
              fileType: artifact.input.fileType,
              ...(artifact.input.docType ? { docType: artifact.input.docType } : {}),
            };
          });
          const receipt = await this.readOriginalArtifactStageReceipt(stage);
          const revision = validateProjectGeneration(receipt.revision);
          if (BigInt(revision) <= BigInt(baseRevision))
            throw new Error('Original workspace receipt did not advance its frozen revision.');
          const nodes = Array.isArray(receipt.nodes) ? receipt.nodes : [];
          for (const target of targets) {
            const matching = nodes.filter((node) => isRecord(node) && node.id === target.nodeId);
            const node = matching.length === 1 ? matching[0] : undefined;
            if (
              !isRecord(node) ||
              node.remoteId !== target.remoteId ||
              node.fileType !== target.fileType ||
              (target.docType !== undefined && node.docType !== target.docType)
            )
              throw new Error(
                'Original workspace receipt target differs from the frozen artifact.',
              );
            if (
              Array.isArray(receipt.artifacts) &&
              receipt.artifacts.some(
                (artifact) =>
                  isRecord(artifact) &&
                  (artifact.nodeId === target.nodeId || artifact.remoteId === target.remoteId) &&
                  (artifact.nodeId !== target.nodeId ||
                    artifact.remoteId !== target.remoteId ||
                    artifact.fileType !== target.fileType),
              )
            )
              throw new Error('Original workspace receipt artifact metadata is inconsistent.');
          }
          stage.error = undefined;
          return await this.completeArtifactStage(stage, receipt, { notifyWorkspace: false });
        } catch {
          throw workspaceCommitFailure(
            new Error(
              'Native receipt read did not resolve the original write; no write was replayed.',
            ),
            stage.id,
            this.applicationId,
            stage.preparedRequest,
          );
        }
      })
      .finally(() => this.invalidateApplicationContext());
  }

  private async readOriginalArtifactStageReceipt(
    stage: LocodeStageRecord<StagedArtifact[], LocodeCommitResult>,
  ): Promise<Record<string, unknown>> {
    const request = stage.preparedRequest;
    const operationId = firstString(request, ['operationId']);
    const transactionId = firstString(request, ['transactionId']);
    if (!request || !operationId || !transactionId)
      throw new Error('Frozen workspace operation identity is missing.');
    const generation = validateProjectGeneration(request.expectedGeneration);
    const observed = await this.client.request<unknown>(
      `/app/workspace/${encodeURIComponent(this.applicationId)}/operations/${encodeURIComponent(operationId)}`,
    );
    if (
      !isRecord(observed) ||
      observed.status !== 'committed' ||
      observed.applicationId !== this.applicationId ||
      observed.operationId !== operationId ||
      !isRecord(observed.result) ||
      observed.result.status !== 'committed' ||
      observed.result.applicationId !== this.applicationId ||
      observed.result.operationId !== operationId ||
      observed.result.transactionId !== transactionId ||
      observed.result.generation !== generation
    )
      throw new Error('Workspace receipt remains unknown or mismatched; no write was replayed.');
    return observed.result;
  }

  async readMcpArtifactStagePartialResult(
    stageId: string,
  ): Promise<LocodePartialWriteDetails | undefined> {
    const stage = await this.stageRepository.get<StagedArtifact[], LocodeCommitResult>(stageId);
    if (
      !stage ||
      stage.kind !== 'artifact' ||
      stage.applicationId !== this.applicationId ||
      !(await this.matchesArtifactStageOwner(stage))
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

  async createBusinessModule(input: LocodeModuleCreateInput) {
    if (input.confirmWrite !== true && !this.projectGeneration.hasBaseline())
      await this.getContext();
    const expectedGeneration = this.projectGeneration.require();
    return await createBusinessModule(
      this.client,
      this.applicationId,
      input,
      expectedGeneration,
    ).finally(() => {
      if (input.confirmWrite) this.invalidateApplicationContext();
    });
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
    const latest = (await this.getOntologyGenerationContext(moduleId)) as {
      contentHash?: unknown;
      definition?: typeof definition;
      draftRevisions?: unknown;
    };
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

  /** 只读检查模块保存内容，返回包含输入指纹、修订、文件归属及诊断的统一报告。 */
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
    const [application, modules] = await Promise.all([
      this.getApplicationInfo(),
      this.listModules(),
    ]);
    const artifacts = await this.listArtifacts();
    const manifest = loadManifest();
    const clientKind = normalizeString(
      typeof process === 'undefined' ? undefined : process.env.LOCODE_MCP_CLIENT_KIND,
    );
    const nativeInstallation =
      clientKind && ['codex', 'opencode', 'claude-code'].includes(clientKind)
        ? await inspectInstallation({ client: clientKind }).catch(() => undefined)
        : undefined;
    const commonModuleId = this.commonModuleId(modules);
    return {
      application,
      modules,
      artifacts,
      defaultModuleIds: commonModuleId === undefined ? {} : { api: commonModuleId },
      skills: listSkills().map((skill) => skill.name),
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

  async readFile(input: {
    fileId?: string;
    path?: string;
    fileType?: LocodeArtifactType;
  }): Promise<{
    ref: LocodeArtifactRef;
    content?: Record<string, unknown>;
    source?: string;
    modules?: Record<string, string>;
  }> {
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
      const documentType = documentArtifactType(firstString(draft, ['docType']));
      if (
        firstString(draft, ['docId']) !== ref.fileId ||
        firstString(draft, ['applicationId']) !== this.applicationId ||
        documentType !== ref.fileType
      )
        throw new Error(
          'Document identity, application scope or type differs from the requested artifact.',
        );
      ref.raw = { ...ref.raw, ...draft };
      ref.name = firstString(draft, ['docName']) ?? ref.name;
      ref.moduleId = firstString(draft, ['moduleId']);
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
      const draft = await this.readNativeArtifactDraft('/page/info/draft/', ref);
      const source = isRecord(draft) ? extractReactPageSourceFromDraft(draft) : undefined;
      return {
        ref,
        source: source ?? '',
        modules: isRecord(draft) ? extractReactPageModulesFromDraft(draft) : {},
        content: mergeLocodePageDraftToSchema(isRecord(draft) ? draft : {}) as unknown as Record<
          string,
          unknown
        >,
      };
    }
    if (ref.fileType === 'page' || ref.fileType === 'mobile') {
      const draft = await this.readNativeArtifactDraft('/page/info/draft/', ref);
      return {
        ref,
        content: mergeLocodePageDraftToSchema(isRecord(draft) ? draft : {}) as unknown as Record<
          string,
          unknown
        >,
      };
    }
    if (ref.fileType === 'api') {
      const draft = await this.readNativeArtifactDraft('/dde/info/draft/', ref);
      ref.moduleId = firstString(isRecord(draft) ? draft : undefined, ['moduleId']) ?? ref.moduleId;
      return {
        ref,
        content: backendDraftToGatewayDocument(draft, {
          id: ref.fileId,
          name: ref.name,
        }) as unknown as Record<string, unknown>,
      };
    }
    const draft = await this.readNativeArtifactDraft('/flow/define/draft/', ref);
    const raw = isRecord(draft) ? draft : {};
    ref.moduleId = firstString(raw, ['moduleId']) ?? ref.moduleId;
    return {
      ref,
      content: backendFormatToFlowDocument(
        { ...(isRecord(raw.flowJsonDesc) ? raw.flowJsonDesc : {}), moduleId: raw.moduleId },
        firstString(raw, ['flowCode']) ?? ref.fileId,
        typeof raw.flowName === 'string' ? raw.flowName : ref.name,
      ) as unknown as Record<string, unknown>,
    };
  }

  private async readReferencedArtifacts(
    artifacts: LocodeArtifactInput[],
  ): Promise<LocodeArtifactRef[]> {
    const targets = collectArtifactReferenceTargets(artifacts);
    const signal = this.client.requestSignal;
    const results = await Promise.all(
      targets.map(async (target) => {
        let remainingWaitMs = 1_000;
        for (let attempt = 0; ; attempt += 1) {
          signal?.throwIfAborted();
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
          } catch (error) {
            if (
              error instanceof LocodeBackendError &&
              (error.httpStatus === 404 ||
                (error.failureKind === 'business' && error.businessCode === 404))
            )
              return undefined;
            if (attempt >= 2 || !isTransientArtifactReferenceError(error)) throw error;
            const delayMs = Math.max(
              attempt === 0 ? 250 : 750,
              error instanceof LocodeBackendError ? (error.retryAfterMs ?? 0) : 0,
            );
            // Do not shorten Retry-After or leave an invocation waiting on an oversized timer.
            if (!Number.isFinite(delayMs) || delayMs > remainingWaitMs) throw error;
            remainingWaitMs -= delayMs;
            await waitForArtifactReferenceRetry(delayMs, signal);
          }
        }
      }),
    );
    return results.filter((ref): ref is LocodeArtifactRef => Boolean(ref));
  }

  private resolveArtifactModule(
    artifact: LocodeArtifactInput,
    existing?: LocodeArtifactRef,
  ): string | undefined {
    if (
      artifact.fileType === 'page' ||
      artifact.fileType === 'mobile' ||
      artifact.fileType === REACT_PAGE_FILE_TYPE ||
      isDocumentArtifact(artifact.fileType)
    ) {
      return normalizeString(artifact.moduleId) ?? existing?.moduleId;
    }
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
      (artifact.fileType === 'api'
        ? this.applicationContextCache?.value.defaultModuleIds.api
        : undefined)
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
              if (
                error instanceof LocodeBackendError &&
                (error.httpStatus === 404 ||
                  (error.failureKind === 'business' && error.businessCode === 404))
              )
                return undefined;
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

  private async repairLegacyArtifactModules(
    artifacts: LocodeArtifactInput[],
    validateStatic: typeof validateArtifactInput,
  ): Promise<{
    artifacts: LocodeArtifactInput[];
    issues: LocodeArtifactValidationIssue[];
  }> {
    const issues: LocodeArtifactValidationIssue[] = [];
    if (this.applicationId === '__validation__') return { artifacts, issues };
    if (
      artifacts.some((artifact, index) =>
        validateStatic(artifact, index).some((issue) => issue.severity === 'error'),
      )
    )
      return { artifacts, issues };
    const candidates = artifacts.filter((artifact) => {
      if (artifact.fileType !== 'api' && artifact.fileType !== 'flow') return false;
      const moduleId = this.resolveArtifactModule(artifact);
      return (
        this.isRetiredArtifactModule(moduleId) ||
        (!artifact.moduleId &&
          !firstString(
            parseOptionalJsonObject(
              artifact.fileType === 'api' ? artifact.content?.meta : artifact.content?.attrs,
            ),
            ['moduleId'],
          ) &&
          Boolean(artifact.fileId ?? artifactIdFromContent(artifact)))
      );
    });
    if (!candidates.length) return { artifacts, issues };
    const context = await this.getContext().catch(() => undefined);
    let modules: LocodeModuleInfo[] | undefined;
    const repaired = [...artifacts];
    for (const artifact of candidates) {
      const index = artifacts.indexOf(artifact);
      const reference = normalizeString(artifact.fileId) ?? artifactIdFromContent(artifact);
      let existing = context?.artifacts.find((item) => item.fileId === reference);
      let moduleId = this.resolveArtifactModule(artifact, existing);
      const originalModuleId = moduleId;
      // Read the current draft when repairing an alias; cached inventory cannot establish
      // the latest business ownership. A failed read must never be treated as a new file.
      if (this.isRetiredArtifactModule(moduleId) || !context) {
        if (reference) {
          try {
            const state = await this.readSharedFileTreeManifest();
            const fileId = resolveWorkspaceArtifactId(
              state.manifest.nodes,
              reference,
              artifact.fileType,
            );
            const draft = await this.readArtifactDraft(
              artifact.fileType === 'api' ? '/dde/info/draft/' : '/flow/define/draft/',
              fileId,
            );
            existing = isRecord(draft)
              ? {
                  fileId,
                  fileType: artifact.fileType,
                  name: fileId,
                  moduleId: firstString(draft, ['moduleId']),
                  raw: draft,
                }
              : undefined;
          } catch (error) {
            if (
              !(
                error instanceof LocodeBackendError &&
                (error.httpStatus === 404 ||
                  (error.failureKind === 'business' && error.businessCode === 404))
              )
            )
              throw error;
            existing = undefined;
          }
        }
        moduleId = this.resolveArtifactModule(artifact, existing);
      }
      if (
        !this.isRetiredArtifactModule(moduleId) &&
        !this.isRetiredArtifactModule(originalModuleId)
      )
        continue;
      modules ??= await this.listModules();
      const valid = (id: string | undefined) =>
        id &&
        modules!.some(
          (module) =>
            module.moduleId === id &&
            module.applicationId === this.applicationId &&
            !this.isRetiredArtifactModule(id),
        );
      const commonModuleId = this.commonModuleId(modules);
      const replacement = valid(existing?.moduleId)
        ? existing!.moduleId
        : valid(commonModuleId)
          ? commonModuleId
          : undefined;
      if (!replacement || (artifact.fileType === 'flow' && !existing)) {
        issues.push({
          artifactIndex: index,
          severity: 'error',
          target: 'moduleId',
          code: !replacement ? 'ARTIFACT_COMMON_MODULE_MISSING' : 'ARTIFACT_MODULE_REQUIRED',
          message: '无法确认可用的业务模块，请从当前应用选择 moduleId 后重新暂存。',
        });
        continue;
      }
      const field = artifact.fileType === 'api' ? 'meta' : 'attrs';
      repaired[index] = {
        ...artifact,
        moduleId: replacement,
        ...(artifact.content
          ? {
              content: {
                ...artifact.content,
                [field]: {
                  ...parseOptionalJsonObject(artifact.content[field]),
                  moduleId: replacement,
                },
              },
            }
          : {}),
      };
      issues.push({
        artifactIndex: index,
        severity: 'warning',
        target: 'moduleId',
        code: 'LOCODE_LEGACY_INTERNAL_MODULE_REPAIRED',
        message: `已将停用的内部模块 ${this.isRetiredArtifactModule(originalModuleId) ? originalModuleId : moduleId} 修复为 ${replacement}；文件身份和业务内容保持不变。`,
      });
    }
    return { artifacts: repaired, issues };
  }

  private isRetiredArtifactModule(moduleId: string | undefined): boolean {
    return moduleId === `${this.applicationId}_files` || moduleId === `${this.applicationId}_flow`;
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
      message: `moduleId ${moduleId} 是已停用的内部文件模块，请显式选择当前应用的业务模块${fileType === 'api' ? '（通用接口可选择当前通用模块）' : ''}；不会自动修改权限归属。`,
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
      issues.push(...collectFlowLayoutValidationIssues(artifact, index, true));
    });
    issues.push(...validateGatewayArtifactReferences(artifacts));
    return {
      ok: !issues.some((issue) => issue.severity === 'error'),
      issues,
      contractAudit: auditBusinessContracts(artifacts),
    };
  }

  private async validateExistingDocumentTypes(
    artifacts: LocodeArtifactInput[],
  ): Promise<LocodeArtifactValidationIssue[]> {
    const candidates = artifacts.flatMap((artifact, artifactIndex) =>
      isDocumentArtifact(artifact.fileType) && artifact.fileId && artifact.docType
        ? [{ artifact, artifactIndex }]
        : [],
    );
    if (!candidates.length || this.applicationId === '__validation__') return [];
    const { manifest } = await this.readSharedFileTreeManifest();
    return candidates.flatMap(({ artifact, artifactIndex }) => {
      const fileId = resolveWorkspaceArtifactId(
        manifest.nodes,
        artifact.fileId!,
        artifact.fileType,
      );
      const existing = manifest.nodes.find(
        (node): node is SharedFileTreeFileNode => node.type === 'file' && node.remoteId === fileId,
      );
      return existing && existing.docType !== artifact.docType
        ? [
            {
              artifactIndex,
              severity: 'error' as const,
              code: 'DOCUMENT_TYPE_IMMUTABLE',
              target: 'docType',
              message: `Document ${fileId} already has docType=${existing.docType}; requested ${artifact.docType}. Omit docType or retain the stored type when updating. Do not replay the rejected commit or create a duplicate to bypass identity.`,
            },
          ]
        : [];
    });
  }

  private async validateDocumentArtifactModules(
    artifacts: LocodeArtifactInput[],
  ): Promise<LocodeArtifactValidationIssue[]> {
    if (this.applicationId === '__validation__') return [];
    const candidates = artifacts.flatMap((artifact, artifactIndex) => {
      const moduleId = normalizeString(artifact.moduleId);
      return isDocumentArtifact(artifact.fileType) && moduleId
        ? [{ moduleId, artifactIndex, artifact }]
        : [];
    });
    const manifest = candidates.some(({ artifact }) => artifact.fileId)
      ? (await this.readSharedFileTreeManifest()).manifest
      : undefined;
    const modules = new Map<string, Promise<boolean>>();
    return (
      await Promise.all(
        candidates.map(async ({ moduleId, artifactIndex, artifact }) => {
          if (!modules.has(moduleId)) {
            modules.set(
              moduleId,
              this.isRetiredArtifactModule(moduleId)
                ? Promise.resolve(false)
                : this.client
                    .request<unknown>(`/app/module/${encodeURIComponent(moduleId)}`)
                    .then(
                      (module) =>
                        isRecord(module) &&
                        module.moduleId === moduleId &&
                        module.applicationId === this.applicationId,
                    )
                    .catch(() => false),
            );
          }
          if (await modules.get(moduleId)) {
            const fileId =
              artifact.fileId && manifest
                ? resolveWorkspaceArtifactId(manifest.nodes, artifact.fileId, artifact.fileType)
                : undefined;
            const existing =
              fileId &&
              manifest?.nodes.find((node) => node.type === 'file' && node.remoteId === fileId);
            if (existing) {
              const read = await this.readFile({ fileId, fileType: artifact.fileType });
              if (read.ref.moduleId !== moduleId)
                return [
                  {
                    artifactIndex,
                    severity: 'error' as const,
                    code: 'DOCUMENT_MODULE_IMMUTABLE',
                    target: 'moduleId',
                    message:
                      'An existing document retains its native module; changing its module is not supported.',
                  },
                ];
            }
            return [];
          }
          return [
            {
              artifactIndex,
              severity: 'error' as const,
              code: 'ARTIFACT_MODULE_INVALID',
              target: 'moduleId',
              message:
                'Document module must be an accessible existing module in the current application; reread the module before staging.',
            },
          ];
        }),
      )
    ).flat();
  }

  private async validateNativeTableDesignSources(artifacts: LocodeArtifactInput[]): Promise<void> {
    const candidates = artifacts.filter((artifact) => artifact.fileType === 'db');
    if (!candidates.length) return;
    const { manifest } = await this.readSharedFileTreeManifest();
    for (const artifact of candidates) {
      const fileId = artifact.fileId
        ? resolveWorkspaceArtifactId(manifest.nodes, artifact.fileId, artifact.fileType)
        : undefined;
      const existing = fileId
        ? manifest.nodes.find((node) => node.type === 'file' && node.remoteId === fileId)
        : undefined;
      const operation = existing ? 'update' : 'create';
      let moduleId = normalizeString(artifact.moduleId);
      if (existing) {
        const read = await this.readFile({ fileId: fileId!, fileType: 'db' });
        if (
          read.ref.fileId !== fileId ||
          read.ref.fileType !== 'db' ||
          read.ref.raw.docType !== 'tableDesign'
        )
          throw new Error('TABLE_DESIGN_SOURCE_INVALID: Native document identity does not match.');
        if (moduleId && moduleId !== read.ref.moduleId)
          throw new Error('TABLE_DESIGN_SOURCE_INVALID: Native document module cannot change.');
        moduleId = read.ref.moduleId;
      }
      const result = await this.client.request<unknown>(
        `/app/document/validate-table-design/${encodeURIComponent(this.applicationId)}`,
        {
          method: 'POST',
          body: {
            operation,
            ...(fileId ? { docId: fileId } : {}),
            ...(moduleId ? { moduleId } : {}),
            content: artifact.content,
          },
        },
      );
      if (
        !isRecord(result) ||
        result.ok !== true ||
        result.persisted !== false ||
        result.applicationId !== this.applicationId ||
        result.docType !== 'tableDesign' ||
        result.operation !== operation ||
        (fileId ? result.docId !== fileId : result.docId != null) ||
        !Array.isArray(result.reviewedDrafts)
      )
        throw new Error(
          'TABLE_DESIGN_SOURCE_INVALID: Native source validation returned an invalid receipt.',
        );
    }
  }

  async validateArtifactsWithContext(
    artifacts: LocodeArtifactInput[],
  ): Promise<LocodeArtifactValidationResult> {
    const validateStatic = createArtifactStaticValidator();
    const repaired = await this.repairLegacyArtifactModules(artifacts, validateStatic);
    artifacts = repaired.artifacts;
    const issues: LocodeArtifactValidationIssue[] = [...repaired.issues];
    artifacts.forEach((artifact, index) => {
      issues.push(...validateStatic(artifact, index));
      issues.push(...this.validateArtifactModule(artifact, index));
    });
    if (!issues.some((issue) => issue.severity === 'error')) {
      issues.push(...(await this.validateDocumentArtifactModules(artifacts)));
      issues.push(...(await this.validateExistingDocumentTypes(artifacts)));
      issues.push(...(await this.validateExistingArtifactModules(artifacts)));
    }
    if (!issues.some((issue) => issue.severity === 'error')) {
      await this.validateNativeTableDesignSources(artifacts);
      if (artifacts.some((artifact) => artifact.fileType === 'flow')) {
        const nodes =
          this.applicationId === '__validation__'
            ? []
            : (await this.readSharedFileTreeManifest()).manifest.nodes;
        artifacts.forEach((artifact, index) => {
          const reference = artifact.fileId ?? artifactIdFromContent(artifact);
          const existing = nodes.some(
            (node) =>
              node.type === 'file' &&
              node.fileType === 'flow' &&
              (node.id === reference || node.remoteId === reference),
          );
          issues.push(...collectFlowLayoutValidationIssues(artifact, index, !existing));
        });
      }
    }
    const referencedArtifacts = !issues.some((issue) => issue.severity === 'error')
      ? await this.readReferencedArtifacts(artifacts)
      : [];
    if (!issues.some((issue) => issue.severity === 'error')) {
      issues.push(...validateGatewayArtifactReferences(artifacts, referencedArtifacts));
    }
    const validation: LocodeArtifactValidationResult = {
      ok: !issues.some((issue) => issue.severity === 'error'),
      issues,
      contractAudit: auditBusinessContracts(artifacts),
    };
    return validation;
  }

  async publishArtifact(
    input: LocodeArtifactPublicationInput,
    onReviewedVersion?: ((status: Readonly<LocodeArtifactPublicationStatus>) => void) | undefined,
  ) {
    if (input.confirmPublish !== true && !this.projectGeneration.hasBaseline())
      await this.getContext();
    const expectedGeneration = this.projectGeneration.require();
    return await publishSavedArtifact(
      this.client,
      this.applicationId,
      input,
      async () => {
        const read = await this.readFile({ fileId: input.fileId, fileType: input.fileType });
        if (read.ref.fileId !== input.fileId || read.ref.fileType !== input.fileType)
          throw new Error('Saved publication identity does not match the native target.');
        return await this.validateArtifactsWithContext([
          {
            fileId: input.fileId,
            fileType: input.fileType,
            ...(read.ref.moduleId === undefined ? {} : { moduleId: read.ref.moduleId }),
            name: read.ref.name,
            ...(read.content === undefined ? {} : { content: read.content }),
          },
        ]);
      },
      expectedGeneration,
      onReviewedVersion,
    );
  }

  private async readDesignDocumentOwner(): Promise<string> {
    const application = await this.client.request<unknown>(
      `/app/info/${encodeURIComponent(this.applicationId)}`,
    );
    const user = await this.client.request<unknown>('/sys/auth/currentUser');
    if (
      !isRecord(application) ||
      application.applicationId !== this.applicationId ||
      typeof application.topUnit !== 'string' ||
      !application.topUnit.trim() ||
      !isRecord(user) ||
      typeof user.userCode !== 'string' ||
      !user.userCode.trim() ||
      user.userCode === 'anonymous'
    )
      throw new Error(
        'DESIGN_DOCUMENT_OWNER_UNAVAILABLE: Native application and authenticated owner are required.',
      );
    return artifactDiffDigest({
      applicationId: this.applicationId,
      topUnit: application.topUnit,
      userCode: user.userCode,
    });
  }

  private async matchesArtifactStageOwner(stage: LocodeStageRecord): Promise<boolean> {
    if (stage.designDocumentOwnerFingerprint) {
      return (
        stage.kind === 'artifact' &&
        stage.preparedRequest?.expectedNoDesignDocuments === true &&
        stage.designDocumentOwnerFingerprint === (await this.readDesignDocumentOwner())
      );
    }
    return stage.authContextHash === this.stageAuthContextHash;
  }

  /** Native application inventory only; local VFS placeholders are never document identities. */
  async readNativeDesignDocuments(): Promise<{ documents: LocodeDesignDocumentSummary[] }> {
    const payload = await this.client.request<unknown>(
      `/app/document/list/${encodeURIComponent(this.applicationId)}`,
    );
    if (!Array.isArray(payload))
      throw new Error(
        'DESIGN_DOCUMENT_DISCOVERY_UNAVAILABLE: Native document inventory is required.',
      );
    const documents: LocodeDesignDocumentSummary[] = [];
    const ids = new Set<string>();
    for (const row of payload) {
      if (
        !isRecord(row) ||
        typeof row.docId !== 'string' ||
        !row.docId.trim() ||
        row.docId !== row.docId.trim() ||
        row.applicationId !== this.applicationId ||
        typeof row.docType !== 'string' ||
        !row.docType.trim() ||
        row.docType !== row.docType.trim() ||
        ids.has(row.docId) ||
        (row.deleted !== undefined && typeof row.deleted !== 'boolean') ||
        (row.docName != null && typeof row.docName !== 'string') ||
        (row.moduleId != null &&
          (typeof row.moduleId !== 'string' ||
            !row.moduleId.trim() ||
            row.moduleId !== row.moduleId.trim()))
      )
        throw new Error(
          'DESIGN_DOCUMENT_DISCOVERY_INVALID: Native document inventory has invalid identity, application, deletion state or duplicate rows.',
        );
      ids.add(row.docId);
      // The native list endpoint already scopes to active documents. Check any
      // explicit deletion flag too; no missing/invalid row becomes zero candidates.
      if (row.deleted === true || row.docType !== 'tableDesign') continue;
      documents.push({
        docId: row.docId,
        applicationId: this.applicationId,
        docType: 'tableDesign',
        ...(typeof row.docName === 'string' ? { docName: row.docName } : {}),
        ...(typeof row.moduleId === 'string' ? { moduleId: row.moduleId } : {}),
      });
    }
    return { documents };
  }

  private async assertNoDesignDocuments(): Promise<void> {
    if ((await this.readNativeDesignDocuments()).documents.length)
      throw new Error(
        'DESIGN_DOCUMENT_EXISTS: Read and select the existing native design document.',
      );
  }

  async stageDesignDocument(input: LocodeDesignDocumentStageInput): Promise<LocodeStageResult> {
    if (input.expectedNoDesignDocuments !== true || !input.name?.trim() || !input.moduleId?.trim())
      throw new Error(
        'First design creation requires name, actual moduleId and expectedNoDesignDocuments:true.',
      );
    const owner = await this.readDesignDocumentOwner();
    const slotId = `locode-design-slot-${owner}`;
    const intent = {
      name: input.name.trim(),
      moduleId: input.moduleId.trim(),
      ...(input.path ? { path: input.path } : {}),
    };
    const inputDigest = await artifactDiffDigest(intent);
    return this.stageRepository.withLease(slotId, async () => {
      const slot = await this.stageRepository.get<{ stageId: string; inputDigest: string }>(slotId);
      if (slot) {
        if (
          slot.kind !== 'design-document-slot' ||
          slot.applicationId !== this.applicationId ||
          slot.designDocumentOwnerFingerprint !== owner
        )
          throw new Error('DESIGN_DOCUMENT_SLOT_INVALID: Preserve the original creation evidence.');
        return this.stageRepository.withLease(slot.payload.stageId, async () => {
          const previous = await this.stageRepository.get<StagedArtifact[], LocodeCommitResult>(
            slot.payload.stageId,
          );
          if (
            !previous ||
            previous.kind !== 'artifact' ||
            previous.preparedRequest?.expectedNoDesignDocuments !== true ||
            (previous.state === 'completed' && !previous.result) ||
            previous.designDocumentOwnerFingerprint !== owner ||
            previous.applicationId !== this.applicationId
          )
            throw new Error(
              'DESIGN_DOCUMENT_SLOT_INVALID: Original stage is unavailable; do not recreate.',
            );
          if (
            previous.workspaceCommitPending === true ||
            previous.state === 'pending' ||
            previous.state === 'running'
          ) {
            if (slot.payload.inputDigest !== inputDigest)
              throw new Error(
                'DESIGN_DOCUMENT_CREATION_PENDING: Preserve the original stage and intent; read its original receipt before changing it.',
              );
            return {
              ok: true,
              issues: [],
              stageId: previous.id,
              artifacts: previous.payload.map((item, index) => stageSummary(item, index)),
            };
          }
          if (
            previous.state !== 'completed' &&
            previous.state !== 'failed' &&
            previous.state !== 'closed-not-committed'
          )
            throw new Error('DESIGN_DOCUMENT_CREATION_PENDING: Original stage is not resolved.');
          // Definite rejection or a completed document later deleted permits a fresh
          // review, while the old stage ID and native operation remain immutable.
          await this.assertNoDesignDocuments();
          return this.createFirstDesignStage(intent, inputDigest, owner, slotId);
        });
      }
      await this.assertNoDesignDocuments();
      return this.createFirstDesignStage(intent, inputDigest, owner, slotId);
    });
  }

  /** Host-only frozen write scope, under the same owner and stage lease as commit. */
  async readStagedWriteTargets(
    stageId: string,
  ): Promise<{ fileIds: string[]; paths: string[]; nodeIds: string[] }> {
    return this.stageRepository.withLease(stageId, async () => {
      const stage = await this.stageRepository.get(stageId);
      if (
        !stage ||
        stage.applicationId !== this.applicationId ||
        !(await this.matchesArtifactStageOwner(stage))
      )
        throw new Error('Stage write identity is unavailable.');
      if (stage.kind === 'artifact' || stage.kind === 'file-operation') {
        const { fileIds, paths, nodeIds } = stagedWriteScope(stage, false);
        return { fileIds, paths, nodeIds };
      }
      throw new Error('Stage does not contain file write targets.');
    });
  }

  /** Same-application references only; knowing a stage ID grants no read or write authority. */
  async findUncertainFileWrites(query: Omit<UncertainWriteQuery, 'applicationId'> = {}) {
    const scopes = await this.stageRepository.findUncertainWrites({
      ...query,
      applicationId: this.applicationId,
    });
    return scopes.map((scope) => ({
      stageId: scope.stageId,
      kind: scope.kind,
      fileIds: scope.fileIds,
      nodeIds: scope.nodeIds,
      paths: scope.paths,
    }));
  }

  uncertainFileWriteError(scope: Pick<UncertainWriteScope, 'stageId' | 'kind'>): Error {
    const original = JSON.stringify({ stageId: scope.stageId });
    const receipt =
      scope.kind === 'artifact'
        ? `${LOCODE_ARTIFACT_COMMIT_TOOL_NAME}(${original}) reads the already-dispatched original receipt for its original owner; ${LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME}(${original}) supports one unpublished new API or existing plan update only (read-only by default; confirmResolve:true requires explicit authorization)`
        : `${LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME}(${original}) reads the already-dispatched original receipt for its original owner`;
    return new Error(
      `NATIVE_WRITE_UNCERTAIN: A retained native write affects this target. ${receipt}; existing scope and owner permissions still apply. Do not replay the write.`,
    );
  }

  private async assertNoUncertainFileWrites(
    query: Omit<UncertainWriteQuery, 'applicationId'>,
    stageId: string,
    parentNodeIds: string[] = [],
  ) {
    const conflicts = await this.findUncertainFileWrites(query);
    const parents = parentNodeIds.length
      ? (await this.findUncertainFileWrites({ nodeIds: parentNodeIds })).filter(
          (scope) => scope.kind === 'file-operation',
        )
      : [];
    const conflict = [...conflicts, ...parents].find((scope) => scope.stageId !== stageId);
    if (conflict) throw this.uncertainFileWriteError(conflict);
  }

  /** Host-only frozen DB targets; this does not reselect, commit or mutate a stage. */
  async readStagedDatabaseTargets(stageId: string) {
    const stage = await this.stageRepository.get<StagedArtifact[]>(stageId);
    if (
      !stage ||
      stage.kind !== 'artifact' ||
      stage.applicationId !== this.applicationId ||
      !(await this.matchesArtifactStageOwner(stage))
    )
      throw new Error('Artifact stage identity is unavailable.');
    const designs = stage.payload.filter((artifact) => artifact.input.fileType === 'db');
    return {
      stageId: stage.id,
      docIds: designs.map((artifact) => artifact.fileId),
      resourceIds: [
        ...new Set(
          designs.flatMap((artifact) =>
            Array.isArray(artifact.input.content?.resources)
              ? artifact.input.content.resources.flatMap((resource) =>
                  isRecord(resource) && typeof resource.resourceId === 'string'
                    ? [resource.resourceId]
                    : [],
                )
              : [],
          ),
        ),
      ],
      firstDesign: stage.preparedRequest?.expectedNoDesignDocuments === true,
      receiptOnly:
        stage.workspaceCommitPending === true || (stage.state === 'completed' && !!stage.result),
    };
  }

  private async createFirstDesignStage(
    input: Omit<LocodeDesignDocumentStageInput, 'expectedNoDesignDocuments'>,
    inputDigest: string,
    owner: string,
    slotId: string,
  ): Promise<LocodeStageResult> {
    const id = crypto.randomUUID().replace(/-/g, '');
    const result = await this.stageArtifactBatch(
      [
        {
          fileType: 'db',
          docType: 'tableDesign',
          fileId: id,
          name: input.name,
          moduleId: input.moduleId,
          path: input.path ?? `${input.name}.db.json`,
          content: {
            type: 'database-er-module-table-design',
            format: 'unified',
            version: 2,
            resources: [],
            tables: [],
            graph: { id, name: input.name, tableIds: [], tables: [], relations: [], groups: [] },
          },
        },
      ],
      { expectedNoDesignDocuments: true, owner },
    );
    if (!result.ok || !result.stageId) return result;
    const slot = createStageRecord({
      id: slotId,
      kind: 'design-document-slot',
      applicationId: this.applicationId,
      authContextHash: this.stageAuthContextHash,
      payload: { stageId: result.stageId, inputDigest },
    });
    slot.designDocumentOwnerFingerprint = owner;
    await this.stageRepository.put(slot);
    return result;
  }

  async stageArtifacts(artifacts: LocodeArtifactInput[]): Promise<LocodeStageResult> {
    return this.stageArtifactBatch(artifacts);
  }

  private async stageArtifactBatch(
    artifacts: LocodeArtifactInput[],
    firstDesign?: { expectedNoDesignDocuments: true; owner: string },
  ): Promise<LocodeStageResult> {
    if (artifacts.length === 0) {
      throw new LocodeArtifactsRequiredError(
        'stageArtifacts requires at least one artifact and will not create an empty stage.',
      );
    }
    const validateStatic = createArtifactStaticValidator();
    const repaired = await this.repairLegacyArtifactModules(artifacts, validateStatic);
    artifacts = repaired.artifacts;
    const issues: LocodeArtifactValidationIssue[] = [...repaired.issues];
    artifacts.forEach((artifact, index) => {
      issues.push(...validateStatic(artifact, index));
      issues.push(...this.validateArtifactModule(artifact, index));
    });
    if (!issues.some((issue) => issue.severity === 'error')) {
      issues.push(...(await this.validateDocumentArtifactModules(artifacts)));
      issues.push(...(await this.validateExistingDocumentTypes(artifacts)));
    }
    if (!issues.some((issue) => issue.severity === 'error'))
      await this.validateNativeTableDesignSources(artifacts);
    if (
      !issues.some((issue) => issue.severity === 'error') &&
      artifacts.some((artifact) => artifact.fileId)
    ) {
      const state = await this.readSharedFileTreeManifest();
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
    const validation: LocodeArtifactValidationResult = {
      ok: !issues.some((issue) => issue.severity === 'error'),
      issues,
    };
    const directExistingArtifacts = new Map<string, LocodeArtifactRef>();
    const directExistingArtifactKeys =
      context || !validation.ok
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
                } catch (error) {
                  if (
                    error instanceof LocodeBackendError &&
                    (error.httpStatus === 404 ||
                      (error.failureKind === 'business' && error.businessCode === 404))
                  )
                    return undefined;
                  throw error;
                }
              }),
            )
          ).filter((key): key is string => Boolean(key));
    // Workspace identity is authoritative even when a historical flow is missing from
    // the cached backend inventory; do not misclassify its geometry as a new drawing.
    const flowWorkspaceNodes =
      !issues.some((issue) => issue.severity === 'error') &&
      artifacts.some((artifact) => artifact.fileType === 'flow')
        ? (await this.readSharedFileTreeManifest()).manifest.nodes
        : [];
    const existingArtifactKeys = new Set([
      ...(context?.artifacts.map((artifact) => artifactKey(artifact.fileType, artifact.fileId)) ??
        []),
      ...directExistingArtifactKeys,
      ...flowWorkspaceNodes.flatMap((node) =>
        node.type === 'file' && node.fileType === 'flow'
          ? [artifactKey('flow', node.remoteId ?? node.id)]
          : [],
      ),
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
      const path = resolveStagedArtifactDisplayPath({ input: artifact, fileId, name });
      const docType = artifact.docType ?? firstString(existing?.raw, ['docType']);
      return {
        input: isDocumentArtifact(artifact.fileType)
          ? { ...artifact, ...(docType === undefined ? {} : { docType }) }
          : artifact.fileType === 'flow' &&
              moduleId &&
              !collectWorkflowFlowSaveIssues(artifact.content).length
            ? {
                ...artifact,
                content: bindWorkflowFlowSaveIntent(artifact.content, { id: fileId, moduleId }),
              }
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
    staged.forEach((artifact, index) => {
      issues.push(
        ...collectFlowLayoutValidationIssues(
          artifact.input,
          index,
          artifact.operation === 'create',
        ),
      );
    });
    validation.ok = !issues.some((issue) => issue.severity === 'error');
    if (!validation.ok) {
      return {
        ...validation,
        artifacts: staged.map((item, artifactIndex) => stageSummary(item, artifactIndex)),
      };
    }
    const stageId = createId(firstDesign ? 'locode-design-stage' : 'locode-stage');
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
    if (firstDesign) {
      record.designDocumentOwnerFingerprint = firstDesign.owner;
      record.preparedRequest.expectedNoDesignDocuments = true;
    }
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
        if (!(await this.matchesArtifactStageOwner(stage))) {
          throw new Error(`Unknown or expired Locode artifact stage: ${stageId}`);
        }
        if (stage.state === 'closed-not-committed') {
          throw new Error(
            'WORKSPACE_STAGE_CLOSED_NOT_COMMITTED: read, diff and review a new stage for any new intent. The original request cannot be committed.',
          );
        }
        if (!Array.isArray(stage.payload) || stage.payload.length === 0) {
          throw new LocodeArtifactsRequiredError(
            `artifact stage ${stageId} is empty and cannot be committed.`,
          );
        }
        if (stage.state === 'completed' && stage.result) {
          return { ...stage.result, replayed: true };
        }
        if (stage.workspaceCommitPending !== true)
          await this.assertNoUncertainFileWrites(
            stagedWriteScope(stage, false),
            stageId,
            (Array.isArray(stage.preparedRequest?.operations)
              ? stage.preparedRequest.operations
              : []
            ).flatMap((operation) =>
              isRecord(operation) &&
              isRecord(operation.node) &&
              typeof operation.node.parentId === 'string'
                ? [operation.node.parentId]
                : [],
            ),
          );
        const flowIssues = stage.payload.flatMap((artifact) =>
          artifact.input.fileType === 'flow'
            ? collectFlowTopologyIssues(artifact.input.content)
            : [],
        );
        if (flowIssues.length)
          throw new Error(flowIssues.map((issue) => `${issue.code}: ${issue.message}`).join('; '));
        const layoutIssues = stage.payload
          .flatMap((artifact, index) =>
            collectFlowLayoutValidationIssues(
              artifact.input,
              index,
              artifact.operation !== 'update',
            ),
          )
          .filter((issue) => issue.severity === 'error');
        if (layoutIssues.length)
          throw new Error(
            layoutIssues.map((issue) => `${issue.code}: ${issue.message}`).join('; '),
          );
        if (!stage.preparedRequest)
          throw new Error(
            'PROJECT_GENERATION_REQUIRED: stage has no frozen request; review and stage again.',
          );
        const frozenGeneration = validateProjectGeneration(
          stage.preparedRequest.expectedGeneration,
        );
        if (stage.workspaceCommitPending !== true) this.projectGeneration.frozen(frozenGeneration);
        stage.state = 'running';
        stage.error = undefined;
        stage.updatedAt = new Date().toISOString();
        await this.stageRepository.update(stage);
        try {
          assertFrozenFlowTopology(stage.preparedRequest, stage.payload);
          let response: Record<string, unknown>;
          const readingReceipt = stage.workspaceCommitPending === true;
          try {
            let receipt: unknown;
            if (readingReceipt) {
              receipt = await this.readOriginalArtifactStageReceipt(stage);
            } else {
              // Persist uncertainty before IO so runtime reconstruction cannot dispatch it again.
              stage.workspaceCommitPending = true;
              await this.stageRepository.update(stage);
              receipt = await this.client.request<unknown>(
                `/app/workspace/${encodeURIComponent(this.applicationId)}/commit`,
                { method: 'POST', body: stage.preparedRequest },
              );
            }
            if (
              !isRecord(receipt) ||
              receipt.status !== 'committed' ||
              !firstString(receipt, ['revision'])
            ) {
              throw new Error('Workspace commit did not return a valid receipt.');
            }
            response = receipt;
          } catch (error) {
            const failure = workspaceCommitFailure(
              readingReceipt
                ? new Error(
                    'Native receipt read did not resolve the original write; no write was replayed.',
                  )
                : error,
              stage.id,
              this.applicationId,
              stage.preparedRequest,
            );
            if (failure.diagnostic.outcome === 'rejected') stage.workspaceCommitPending = undefined;
            throw failure;
          }
          return await this.completeArtifactStage(stage, response);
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

  async resolveUncertainStage(
    stageId: string,
    confirmResolve = false,
  ): Promise<LocodeArtifactResolutionResult> {
    if (typeof confirmResolve !== 'boolean') throw new Error('confirmResolve must be a boolean.');
    return this.stageRepository
      .withLease<LocodeArtifactResolutionResult>(stageId, async () => {
        const stage = await this.stageRepository.get<StagedArtifact[], LocodeCommitResult>(stageId);
        if (!stage || stage.kind !== 'artifact' || stage.applicationId !== this.applicationId)
          throw new Error(`Unknown or expired Locode artifact stage: ${stageId}`);
        const identity = frozenRecoveryIdentity(stage);
        // Original-operation GET and resolver POST both require current backend developer authority.
        // Only this validated plan scope can retire an old-token request; API ownership is unchanged.
        if (identity.fileType !== 'md' && stage.authContextHash !== this.stageAuthContextHash)
          throw new Error(`Unknown or expired Locode artifact stage: ${stageId}`);
        const base = {
          stageId,
          applicationId: this.applicationId,
          operationId: identity.operationId,
          requestDigest: identity.requestDigest,
          fileId: identity.remoteId,
          baseRevision: identity.baseRevision,
          generation: identity.generation,
        };
        if (stage.state === 'closed-not-committed') {
          const retained = stage.workspaceNotCommittedProof;
          const checked = readRecoveryOutcome(
            {
              applicationId: this.applicationId,
              operationId: identity.operationId,
              status: 'not-committed',
              currentRevision: retained?.proofRevision,
              result: retained,
            },
            identity,
          );
          if (checked.status !== 'not-committed')
            throw new Error('Closed stage proof is unavailable.');
          return {
            ...base,
            ok: true,
            status: 'not-committed',
            stageState: 'closed-not-committed',
            proof: checked.proof,
            writeAttempted: false,
            requiresConfirmation: false,
            nextAction: 'read-diff-stage-new-intent',
          };
        }
        if (stage.state === 'completed' && stage.result)
          return {
            ...base,
            ok: true,
            status: 'committed',
            stageState: 'completed',
            commit: { ...stage.result, replayed: true },
            writeAttempted: false,
            requiresConfirmation: false,
            nextAction: 'none',
          };
        if (stage.workspaceCommitPending !== true)
          throw new Error(
            'WORKSPACE_RESOLUTION_NOT_UNCERTAIN: only an already-dispatched uncertain stage can be resolved.',
          );
        const path = `/app/workspace/${encodeURIComponent(this.applicationId)}/operations/${encodeURIComponent(identity.operationId)}`;
        let writeAttempted = false;
        try {
          let outcome = readRecoveryOutcome(await this.client.request<unknown>(path), identity, {
            ...(stage.workspaceNotCommittedProof === undefined
              ? {}
              : { priorProof: stage.workspaceNotCommittedProof }),
          });
          if (outcome.status === 'unknown' && confirmResolve && !stage.workspaceResolutionPending) {
            // Persist before resolver IO; a lost response must never dispatch the resolver again.
            stage.workspaceResolutionPending = true;
            stage.updatedAt = new Date().toISOString();
            await this.stageRepository.update(stage);
            writeAttempted = true;
            const resolved = readRecoveryOutcome(
              await this.client.request<unknown>(`${path}/resolve-uncertain`, {
                method: 'POST',
                body: { originalRequestJson: identity.originalRequestJson },
                expectedGeneration: identity.generation,
              }),
              identity,
              {
                requireRequestProof: true,
                ...(stage.workspaceNotCommittedProof === undefined
                  ? {}
                  : { priorProof: stage.workspaceNotCommittedProof }),
              },
            );
            if (resolved.status === 'not-committed') {
              stage.workspaceNotCommittedProof = resolved.proof;
              await this.stageRepository.update(stage);
            }
            if (resolved.status !== 'unknown') {
              outcome = readRecoveryOutcome(await this.client.request<unknown>(path), identity, {
                ...(stage.workspaceNotCommittedProof === undefined
                  ? {}
                  : { priorProof: stage.workspaceNotCommittedProof }),
              });
              if (
                outcome.status !== resolved.status ||
                (outcome.status === 'committed' &&
                  resolved.status === 'committed' &&
                  canonicalJson(outcome.receipt) !== canonicalJson(resolved.receipt))
              )
                throw new Error('WORKSPACE_RESOLUTION_MISMATCH: independent readback differs.');
            } else outcome = resolved;
          }
          if (outcome.status === 'unknown') {
            const requiresConfirmation = !confirmResolve && !stage.workspaceResolutionPending;
            return {
              ...base,
              ok: requiresConfirmation,
              status: 'unknown',
              stageState: 'uncertain',
              reason: outcome.reason,
              writeAttempted,
              requiresConfirmation,
              nextAction: requiresConfirmation ? 'confirm-resolution' : 'read-original-receipt',
            };
          }
          if (outcome.status === 'not-committed') {
            stage.workspaceNotCommittedProof = outcome.proof;
            stage.state = 'closed-not-committed';
            // Preserve the original pending marker/request/generation as an immutable audit boundary.
            stage.updatedAt = new Date().toISOString();
            await this.stageRepository.update(stage);
            return {
              ...base,
              ok: true,
              status: 'not-committed',
              stageState: 'closed-not-committed',
              proof: outcome.proof,
              writeAttempted,
              requiresConfirmation: false,
              nextAction: 'read-diff-stage-new-intent',
            };
          }
          const commit = await this.completeArtifactStage(stage, outcome.receipt);
          return {
            ...base,
            ok: true,
            status: 'committed',
            stageState: 'completed',
            commit,
            writeAttempted,
            requiresConfirmation: false,
            nextAction: 'none',
          };
        } catch {
          // Transport/protocol/authentication failures are not evidence that the original write failed.
          return {
            ...base,
            ok: false,
            status: 'unknown',
            stageState: 'uncertain',
            writeAttempted,
            requiresConfirmation: false,
            reason: 'OUTCOME_UNVERIFIED',
            nextAction: 'read-original-receipt',
          };
        }
      })
      .finally(() => this.invalidateApplicationContext());
  }

  private async completeArtifactStage(
    stage: LocodeStageRecord<StagedArtifact[], LocodeCommitResult>,
    response: Record<string, unknown>,
    options: { notifyWorkspace?: boolean } = {},
  ): Promise<LocodeCommitResult> {
    const stageId = stage.id;
    if (stage.preparedRequest?.expectedNoDesignDocuments === true) {
      try {
        const artifact = stage.payload[0];
        if (stage.payload.length !== 1 || !artifact || artifact.input.fileType !== 'db')
          throw new Error('First design stage has invalid native identity.');
        this.projectGeneration.frozen(stage.preparedRequest.expectedGeneration);
        this.invalidateApplicationContext();
        const saved = await this.readFile({ fileId: artifact.fileId, fileType: 'db' });
        if (
          saved.ref.raw.docType !== 'tableDesign' ||
          saved.ref.moduleId !== artifact.moduleId ||
          (await artifactDiffDigest(saved.content)) !==
            (await artifactDiffDigest(artifact.input.content))
        )
          throw new Error(
            'Saved design document does not match the reviewed identity and content.',
          );
        const state = await this.readSharedFileTreeManifest();
        if (
          !state.manifest.nodes.some(
            (node) =>
              node.type === 'file' &&
              node.fileType === 'db' &&
              node.docType === 'tableDesign' &&
              node.remoteId === artifact.fileId,
          )
        )
          throw new Error('Saved design document is missing its native workspace identity.');
      } catch (error) {
        throw workspaceCommitFailure(error, stageId, this.applicationId, stage.preparedRequest);
      }
    }
    const committed: LocodeCommitResult['committed'] = stage.payload.map((artifact) => {
      const moduleId =
        firstString(
          (Array.isArray(response.artifacts) ? response.artifacts : [])
            .filter(isRecord)
            .find(
              (result) =>
                result.remoteId === artifact.fileId && result.fileType === artifact.input.fileType,
            ),
          ['moduleId'],
        ) ?? (!this.isRetiredArtifactModule(artifact.moduleId) ? artifact.moduleId : undefined);
      return {
        fileId: artifact.fileId,
        ...(artifact.path ? { path: artifact.path } : {}),
        fileType: artifact.input.fileType,
        name: artifact.name,
        ...(moduleId === undefined ? {} : { moduleId }),
        operation: artifact.operation,
        result: response,
        published: false,
        publishResult: null,
      };
    });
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
    if (options.notifyWorkspace !== false) await this.writeMcpWorkspaceChange(workspaceCheckpoint);
    const result: LocodeCommitResult = {
      stageId,
      committed,
      status: 'completed',
      replayed: false,
      expiresAt: stage.expiresAt,
      ...(workspaceCheckpoint ? { revision: workspaceCheckpoint.revision } : {}),
    };
    stage.state = 'completed';
    stage.workspaceCommitPending = undefined;
    stage.result = result;
    stage.updatedAt = new Date().toISOString();
    await this.stageRepository.update(stage);
    return result;
  }

  async listMenus(): Promise<LocodeMenuTreeResult> {
    return await this.menuService.listMenus();
  }

  async readPermissionContext(roleCode?: string) {
    return this.permissionService.readContext(roleCode);
  }

  async stagePermissionChanges(input: LocodePermissionStageInput) {
    return this.permissionService.stage(input);
  }

  async commitPermissionStage(stageId: string) {
    return this.permissionService
      .commit(stageId)
      .finally(() => this.invalidateApplicationContext());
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
    return await this.menuService
      .commitStage(stageId)
      .finally(() => this.invalidateApplicationContext());
  }

  async listFileTree(input: LocodeFileTreeInput = {}): Promise<LocodeFileTreeResult> {
    const page = contextPage(input);
    if (input.pathPrefix !== undefined && typeof input.pathPrefix !== 'string') {
      throw new Error('pathPrefix must be a string.');
    }
    if (
      input.expectedRevision !== undefined &&
      (typeof input.expectedRevision !== 'string' || !input.expectedRevision)
    ) {
      throw new Error('expectedRevision must be a non-empty string.');
    }
    const application = await this.getApplicationInfo();
    const storageState = await this.readSharedFileTreeManifest();
    if (
      input.expectedRevision !== undefined &&
      storageState.workspaceRevision !== input.expectedRevision
    ) {
      throw new Error('Workspace revision changed; restart file tree enumeration at offset 0.');
    }
    return buildLocodeFileTreeResult(
      application,
      storageState.manifest.nodes,
      storageState.workspaceRevision,
      { ...input, ...page },
    );
  }

  async validateFileOperations(
    operations: LocodeFileOperation[],
  ): Promise<LocodeFileOperationValidationResult> {
    await this.getApplicationInfo();
    const storageState = await this.readSharedFileTreeManifest();
    const plannedIds = planFileOperationIds(storageState.manifest.nodes, operations);
    return evaluateFileOperationBatch(storageState.manifest.nodes, operations, plannedIds)
      .validation;
  }

  async stageFileOperations(
    operations: LocodeFileOperation[],
  ): Promise<LocodeFileOperationStageResult> {
    await this.getApplicationInfo();
    const storageState = await this.readSharedFileTreeManifest();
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
          expectedGeneration: storageState.projectGeneration,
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
        if (stage.workspaceCommitPending !== true)
          await this.assertNoUncertainFileWrites(stagedWriteScope(stage, false), stageId);
        const frozenGeneration = validateProjectGeneration(staged.expectedGeneration);
        if (stage.workspaceCommitPending !== true) this.projectGeneration.frozen(frozenGeneration);
        stage.state = 'running';
        stage.error = undefined;
        stage.updatedAt = new Date().toISOString();
        await this.stageRepository.update(stage);
        try {
          const committed = staged.preview;
          if (!stage.preparedRequest) {
            const application = await this.getApplicationInfo();
            const state = await this.readSharedFileTreeManifest();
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
                expectedGeneration: staged.expectedGeneration,
                operations,
              }),
            );
            await this.stageRepository.update(stage);
          }
          const preparedRequest = stage.preparedRequest;
          if (!preparedRequest || preparedRequest.expectedGeneration !== frozenGeneration)
            throw new Error(
              'PROJECT_WRITE_REQUEST_INVALID: frozen stage generation differs from its request.',
            );
          if (stage.workspaceCommitPending !== true)
            await this.assertNoUncertainFileWrites(stagedWriteScope(stage, false), stageId);
          const manifestToWrite = staged.preparedManifest!;
          let writeResult: SharedFileTreeWriteResult;
          try {
            let response: unknown;
            if (stage.workspaceCommitPending === true) {
              const operationId = firstString(preparedRequest, ['operationId']);
              if (!operationId) throw new Error('Frozen workspace operation identity is missing.');
              const observed = await this.client.request<unknown>(
                `/app/workspace/${encodeURIComponent(this.applicationId)}/operations/${encodeURIComponent(operationId)}`,
              );
              if (
                !isRecord(observed) ||
                observed.status !== 'committed' ||
                observed.applicationId !== this.applicationId ||
                observed.operationId !== operationId ||
                !isRecord(observed.result) ||
                observed.result.applicationId !== this.applicationId ||
                observed.result.operationId !== operationId ||
                observed.result.transactionId !== preparedRequest.transactionId ||
                observed.result.generation !== frozenGeneration
              )
                throw new Error(
                  'Workspace receipt remains unknown or mismatched; no write was replayed.',
                );
              response = observed.result;
            } else {
              stage.workspaceCommitPending = true;
              await this.stageRepository.update(stage);
              response = await this.client.request<unknown>(
                `/app/workspace/${encodeURIComponent(this.applicationId)}/commit`,
                { method: 'POST', body: preparedRequest },
              );
            }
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
            if (
              error instanceof LocodeBackendError &&
              (error.httpStatus === 409 ||
                (error.failureKind === 'business' && error.businessCode === 409))
            )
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
    const { offset, limit } = contextPage(input);
    if (
      input.moduleId !== undefined &&
      (typeof input.moduleId !== 'string' || !input.moduleId.trim())
    )
      throw new Error('moduleId must be a non-blank native module ID when supplied.');
    const context = await this.getContext();
    const query = normalizeString(input.query)?.toLowerCase();
    const results = context.artifacts
      .filter((artifact) => {
        if (input.moduleId !== undefined && artifact.moduleId !== input.moduleId) return false;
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
      })
      .sort((a, b) => a.fileId.localeCompare(b.fileId) || a.fileType.localeCompare(b.fileType));
    const page = results.slice(offset, offset + limit);
    const nextOffset = offset + page.length;
    return {
      ...(query ? { query } : {}),
      ...(input.fileType ? { fileType: input.fileType } : {}),
      ...(input.moduleId !== undefined ? { moduleId: input.moduleId } : {}),
      total: results.length,
      offset,
      limit,
      hasMore: nextOffset < results.length,
      nextOffset: nextOffset < results.length ? nextOffset : null,
      results: page.map(artifactSummary),
    };
  }

  async diffArtifacts(input: LocodeArtifactDiffInput): Promise<LocodeArtifactDiffResult[]> {
    const artifacts = Array.isArray(input.artifacts) ? input.artifacts : [];
    const offset = input.offset ?? 0;
    const limit = input.limit ?? 25;
    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new Error(
        'Diff offset must be a non-negative integer; limit must be between 1 and 100.',
      );
    }
    if (
      (offset > 0 || input.expectedSnapshots) &&
      (input.expectedSnapshots?.length !== artifacts.length ||
        input.expectedSnapshots.some(
          (item) =>
            !/^[a-f0-9]{64}$/.test(item.baseDigest) || !/^[a-f0-9]{64}$/.test(item.proposedDigest),
        ))
    ) {
      throw new Error(
        'Subsequent diff pages require the exact base/proposed snapshot digests in artifact order.',
      );
    }
    return await Promise.all(
      artifacts.map(async (artifact, artifactIndex): Promise<LocodeArtifactDiffResult> => {
        const identity = {
          artifactIndex,
          fileType: artifact.fileType,
          ...(artifact.fileId ? { fileId: artifact.fileId } : {}),
          ...(artifact.name ? { name: artifact.name } : {}),
          ...(artifact.path ? { path: artifact.path } : {}),
        };
        let current: Awaited<ReturnType<LocodeArtifactService['readFile']>>;
        try {
          current = await this.readFile({
            ...(artifact.fileId === undefined ? {} : { fileId: artifact.fileId }),
            ...(artifact.path === undefined ? {} : { path: artifact.path }),
            fileType: artifact.fileType,
          });
        } catch (error) {
          if (offset > 0 || input.expectedSnapshots)
            throw new Error(
              'Diff base readback is unavailable; do not combine pages or infer a new artifact.',
              { cause: error },
            );
          const proposed =
            artifact.fileType === REACT_PAGE_FILE_TYPE
              ? {
                  source: artifact.source ?? '',
                  modules: artifact.modules ?? {},
                  ...(artifact.content ? { metadata: artifact.content } : {}),
                }
              : artifact.fileType === 'md'
                ? { source: artifact.source ?? '' }
                : artifact.content;
          const readError = error as {
            name?: unknown;
            httpStatus?: unknown;
            businessCode?: unknown;
          };
          return {
            ...identity,
            operation: 'unknown',
            changed: null,
            baseReadback: 'unavailable',
            snapshot: { baseDigest: null, proposedDigest: await artifactDiffDigest(proposed) },
            readError: {
              name:
                typeof readError?.name === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(readError.name)
                  ? readError.name
                  : 'Error',
              ...(typeof readError?.httpStatus === 'number'
                ? { httpStatus: readError.httpStatus }
                : {}),
              ...(typeof readError?.businessCode === 'number'
                ? { businessCode: readError.businessCode }
                : {}),
            },
            changes: [],
            changePage: { total: null, offset, limit, returned: 0, nextOffset: null },
          };
        }
        const before =
          artifact.fileType === REACT_PAGE_FILE_TYPE
            ? {
                source: current.source ?? '',
                modules: current.modules ?? {},
                ...(artifact.content ? { metadata: current.content } : {}),
              }
            : artifact.fileType === 'md'
              ? { source: current.source ?? '' }
              : current.content;
        const proposed =
          artifact.fileType === REACT_PAGE_FILE_TYPE
            ? {
                source: artifact.source ?? '',
                modules: artifact.modules ?? current.modules ?? {},
                ...(artifact.content
                  ? { metadata: { ...current.content, ...artifact.content } }
                  : {}),
              }
            : artifact.fileType === 'md'
              ? { source: artifact.source ?? '' }
              : artifact.content;
        const [baseDigest, proposedDigest] = await Promise.all([
          artifactDiffDigest(before),
          artifactDiffDigest(proposed),
        ]);
        const expected = input.expectedSnapshots?.[artifactIndex];
        if (
          expected &&
          (expected.baseDigest !== baseDigest || expected.proposedDigest !== proposedDigest)
        ) {
          throw new Error(
            'Diff snapshot changed; restart review from offset 0. No data was written.',
          );
        }
        return {
          ...identity,
          fileId: current.ref.fileId,
          operation: 'update',
          baseReadback: 'observed',
          snapshot: { baseDigest, proposedDigest },
          ...projectArtifactDiff(before, proposed, offset, limit),
        };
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
    const draft = await this.readNativeArtifactDraft('/dde/info/draft/', ref);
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

  async readApiContractContext(
    input: LocodeApiContractContextInput,
  ): Promise<LocodeApiContractContextResult> {
    const ref = await this.resolveArtifactRef({
      ...input,
      fileType: 'api',
    });
    if (ref.fileType !== 'api') {
      throw new Error('API contract context only supports api drafts.');
    }
    const draft = await this.readNativeArtifactDraft('/dde/info/draft/', ref);
    const document = backendDraftToGatewayDocument(draft, {
      id: ref.fileId,
      name: ref.name,
    });
    const api = describeGatewayApi(ref, document);
    const inference = await inferGatewayContractSchemas(document, {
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
    const schemas = buildGatewayContractSchemas(document, inference);
    return {
      ref,
      api,
      requestRoot: inferApiRequestRoot(api.method, api.requestBodyType),
      requestParams: extractGatewayRequestParams(document),
      requestSchema: schemas.requestSchema,
      responseSchema: schemas.responseSchema,
      canonicalMetadata: readCanonicalApiMetadata(isRecord(draft) ? draft : {}),
      warnings: schemas.warnings,
      nodeSchemas: inference.nodeSchemas,
      schemaSources: inference.schemaSources,
      unresolvedNodes: inference.unresolvedNodes,
    };
  }

  async saveApiContractMetadata(
    input: LocodeApiContractSaveInput,
  ): Promise<LocodeApiContractSaveResult> {
    this.projectGeneration.require();
    const fileId = normalizeString(input.fileId);
    if (!fileId) throw new Error('fileId is required.');
    const reviewedMetadata = readReviewedApiMetadata(input.reviewedMetadata);
    const ref = await this.resolveArtifactRef({ fileId, fileType: 'api' });
    if (ref.fileType !== 'api') {
      throw new Error('API documentation metadata can only be saved to api drafts.');
    }
    // Capture CAS before reading the draft: a concurrent workspace save during the
    // read/review sequence must reject this transaction rather than overwrite it.
    const state = await this.readSharedFileTreeManifest();
    const draft = await this.readNativeArtifactDraft('/dde/info/draft/', ref);
    if (
      !isRecord(draft) ||
      draft.optApiId !== ref.fileId ||
      draft.applicationId !== this.applicationId
    ) {
      throw new Error('API metadata save requires the existing draft with the requested identity.');
    }
    const updatedDraft = mergeReviewedApiMetadata(draft, reviewedMetadata);
    const document = backendDraftToGatewayDocument(updatedDraft, {
      id: ref.fileId,
      name: ref.name,
    });
    const api = describeGatewayApi(ref, document);
    const moduleId = ref.moduleId ?? firstString(draft, ['moduleId']);
    this.assertSupportedArtifactModule('api', moduleId, 0);
    const nodes = state.manifest.nodes.filter(
      (node) =>
        node.type === 'file' &&
        node.fileType === 'api' &&
        (node.remoteId === ref.fileId || (!node.remoteId && node.id === ref.fileId)),
    );
    if (nodes.length !== 1 || !state.workspaceRevision)
      throw new Error('API metadata save requires one existing workspace node and revision.');
    const node = nodes[0]!;
    const stageId = createId('locode-stage');
    const stage = createStageRecord({
      id: stageId,
      kind: 'artifact',
      applicationId: this.applicationId,
      authContextHash: this.stageAuthContextHash,
      payload: [
        {
          fileId: ref.fileId,
          name: ref.name,
          moduleId,
          path: ref.path,
          operation: 'update',
          input: {
            fileId: ref.fileId,
            fileType: 'api',
            name: ref.name,
            moduleId,
            content: document,
          },
        },
      ] as StagedArtifact[],
      stepIds: [`artifact:${ref.fileId}`],
    });
    // Use the editor's authorized, versioned workspace transaction. The old draft PUT
    // has a different role filter and cannot represent this tool's workspace contract.
    // Preserve the existing native graph and all unreviewed field values.
    stage.preparedRequest = {
      operationId: createId('locode-mcp-workspace'),
      transactionId: createId('locode-mcp-transaction'),
      clientId: 'locode-mcp',
      baseRevision: state.workspaceRevision,
      expectedGeneration: state.projectGeneration,
      operations: [
        {
          kind: 'upsert',
          nodeId: node.id,
          remoteId: ref.fileId,
          fileType: 'api',
          node: { ...node, updatedAt: Date.now() },
          draft: updatedDraft,
        },
      ],
    };
    await this.stageRepository.put(stage);
    let result: LocodeCommitResult;
    let recoveredReceipt = false;
    try {
      result = await this.commitStage(stageId);
    } catch (error) {
      // Explicit authorization/validation rejection is not an unknown submission.
      if (!(error instanceof LocodeWorkspaceCommitError) || error.diagnostic.outcome === 'rejected')
        throw error;
      // commitStage persists uncertainty before POST. This call reads only the original
      // native operation receipt, including after reconstruction; it cannot repeat POST.
      result = await this.commitStage(stageId);
      recoveredReceipt = true;
    }
    let readback: unknown;
    try {
      readback = await this.readNativeArtifactDraft('/dde/info/draft/', ref);
      verifyApiMetadataReadback(updatedDraft, readback);
    } catch (error) {
      throw new LocodePartialWriteError(
        new Error(
          `API draft write may already have taken effect, but independent metadata readback was not confirmed. Read the draft before retrying. ${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        ),
        {
          result: {
            fileId: ref.fileId,
            stageId,
            savedTo: 'draft',
            verified: false,
            workspaceSynced: false,
            writeAcknowledged: true,
            result,
          },
          completedCount: 1,
          failureTarget: 'API documentation metadata readback',
        },
      );
    }
    const persistedResult: LocodeApiContractSaveResult = {
      fileId: ref.fileId,
      stageId,
      ...(ref.path ? { path: ref.path } : {}),
      method: api.method,
      routePath: api.path,
      canonicalMetadata: readCanonicalApiMetadata(readback),
      savedTo: 'draft',
      verified: true,
      workspaceSynced: false,
      warnings: !recoveredReceipt
        ? []
        : [
            'The workspace POST response was unavailable; the original operation receipt and canonical metadata were independently confirmed by GET. The POST was not repeated.',
          ],
      result,
    };
    let revision: string | undefined;
    let workspaceNodeId: string | undefined;
    try {
      // The workspace transaction already saved the original file and draft atomically.
      // Observe its real node and revision; never reconstruct or replace a manifest.
      const state = await this.readSharedFileTreeManifest();
      const nodes = state.manifest.nodes.filter(
        (node) =>
          node.type === 'file' &&
          node.fileType === 'api' &&
          (node.remoteId === ref.fileId || (!node.remoteId && node.id === ref.fileId)),
      );
      if (nodes.length !== 1 || !state.workspaceRevision) {
        throw new Error(
          'The saved API draft does not have one confirmed workspace node and revision.',
        );
      }
      revision = state.workspaceRevision;
      workspaceNodeId = nodes[0]!.id;
      await this.writeMcpWorkspaceChange({ revision, updatedAt: state.manifest.updatedAt });
    } catch (error) {
      throw new LocodePartialWriteError(
        new Error(
          `API draft metadata was saved and independently verified, but workspace synchronization failed. Read the draft and workspace before retrying; do not repeat the metadata write blindly. ${error instanceof Error ? error.message : String(error)}`,
          { cause: error },
        ),
        {
          result: persistedResult,
          completedCount: 1,
          failureTarget: 'API documentation workspace synchronization',
        },
      );
    }
    return {
      ...persistedResult,
      workspaceSynced: true,
      workspaceNodeId,
      ...(revision ? { revision } : {}),
    };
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
    const draft = await this.readNativeArtifactDraft('/dde/info/draft/', ref);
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
    this.projectGeneration.require();
    validateLocodeToolInput(LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME, input);
    const fileId = normalizeString(input.fileId);
    if (!fileId) throw new Error('fileId is required.');
    if (!Array.isArray(input.cases) || input.cases.length === 0) {
      throw new Error('cases must contain at least one test case.');
    }

    const ref = await this.resolveArtifactRef({ fileId, fileType: 'api' });
    if (ref.fileType !== 'api') {
      throw new Error('API test cases can only be saved to api drafts.');
    }
    const draft = await this.readNativeArtifactDraft('/dde/info/draft/', ref);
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
    const writeResult = await this.writeTestCaseDraft(artifact, draft, nextCases);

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
    const draft = await this.readNativeArtifactDraft('/page/info/draft/', ref);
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
      workspace: summarizePageWorkspace(document),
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
    const draft = await this.readNativeArtifactDraft('/page/info/draft/', ref);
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
    this.projectGeneration.require();
    const fileId = normalizeString(input.fileId);
    if (!fileId) throw new Error('fileId is required.');
    if (!Array.isArray(input.cases) || input.cases.length === 0) {
      throw new Error('cases must contain at least one test case.');
    }

    const ref = await this.resolveArtifactRef({ fileId, fileType: 'page' });
    if (ref.fileType !== 'page' && ref.fileType !== 'mobile') {
      throw new Error('Page test cases can only be saved to page/mobile drafts.');
    }
    const draft = await this.readNativeArtifactDraft('/page/info/draft/', ref);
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
    const writeResult = await this.writeTestCaseDraft(artifact, draft, nextCases);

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
        const result = await this.runSavedTestTarget(targetId, runId);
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

  /** Native epoch already observed by this application host; it never refreshes a reviewed write. */
  observedProjectGeneration(): string {
    return this.projectGeneration.require();
  }

  /** Host-only business binding; public tool arguments never contain a ledger or receipt. */
  async runSavedTestsWithAcceptance(
    input: LocodeSavedTestCasesRunInput,
    batch: BatchProgress | undefined,
    executeHost?: (() => Promise<unknown>) | undefined,
  ): Promise<unknown> {
    const ledger = batch ? structuredClone(batch) : undefined;
    const bindings: BusinessProgressEvidenceBinding[] = [];
    const missing = new Map<string, string>();
    for (const targetId of normalizeSavedTestRunTargetIds(input)) {
      try {
        if (!ledger)
          throw new Error('A registered business plan batch is required for runtime acceptance.');
        const ref = await this.resolveSavedTestTargetRef(targetId);
        const matches =
          ledger?.items.filter((item) => item.verification?.identity?.fileId === ref.fileId) ?? [];
        if (matches.length !== 1)
          throw new Error(
            'Select a single registered verified native target in the business plan.',
          );
        bindings.push(
          businessProgressEvidenceBindingFromBatch(
            ledger!,
            matches[0]!.path,
            this.applicationId,
            this.projectGeneration.require(),
          ),
        );
      } catch (error) {
        missing.set(targetId, errorToMessage(error));
      }
    }
    const acceptance = this.businessAcceptanceForBatch(ledger, bindings);
    const observed = await acceptance.executeSavedRuntimeTestBatch(
      bindings,
      executeHost ?? (() => this.runSavedTestCases(input)),
      (result, binding) => {
        if (!isRecord(result) || !Array.isArray(result.targetResults)) return undefined;
        const target = result.targetResults.find(
          (item) =>
            isRecord(item) &&
            (item.targetFileId === binding.identity.fileId ||
              item.nativeTargetFileId === binding.identity.fileId),
        );
        return isRecord(target) && isRecord(target.runtimeRun)
          ? (target.runtimeRun as unknown as BusinessProgressSavedTestRun)
          : undefined;
      },
    );
    if (!isRecord(observed.result) || !Array.isArray(observed.result.targetResults))
      return observed.result;
    return {
      ...observed.result,
      targetResults: observed.result.targetResults.map((target) => {
        if (!isRecord(target)) return target;
        const binding = bindings.find(
          (candidate) =>
            candidate.identity.fileId === target.targetFileId ||
            candidate.identity.fileId === target.nativeTargetFileId,
        );
        const proof =
          binding &&
          observed.targets.find((candidate) => candidate.target === binding.target)?.acceptance;
        return {
          ...target,
          acceptance: proof ?? {
            acceptance: {
              state: 'unverified',
              reason:
                missing.get(String(target.targetFileId)) ??
                'Registered target checks, dependencies and saved native identity are required.',
            },
            callbackInvoked: true,
            automaticRetryAllowed: false,
          },
        };
      }),
    };
  }

  /** Read-only native approval proof; public expectations never replace the registered ledger. */
  async readApprovalWithAcceptance(input: LocodeApprovalReadbackInput, batch?: BatchProgress) {
    const parsed = parseApprovalReadbackInput(input);
    const ledger = batch ? structuredClone(batch) : undefined;
    const read = () =>
      readNativeApproval(
        {
          client: this.client,
          applicationId: this.applicationId,
          expectedGeneration: () => this.projectGeneration.require(),
          ...(this.moduleId === undefined ? {} : { moduleId: this.moduleId }),
        },
        parsed,
      );
    let binding: BusinessProgressEvidenceBinding | undefined;
    let reason: string | undefined;
    try {
      if (!ledger)
        throw new Error(
          'An explicitly registered business plan is required for approval acceptance.',
        );
      const matches = ledger.items.filter(
        (item) =>
          item.verification?.identity?.fileId === parsed.fileId &&
          item.verification.identity.fileType === 'flow',
      );
      if (matches.length !== 1)
        throw new Error('Approval requires a unique registered current workflow target.');
      binding = businessProgressEvidenceBindingFromBatch(
        ledger,
        matches[0]!.path,
        this.applicationId,
        this.projectGeneration.require(),
      );
      const header = await this.readSavedTestArtifactHeader(parsed.fileId, 'flow');
      if (header.generation !== binding.generation)
        throw new Error('Registered workflow application generation is stale.');
      binding.storageRevision = {
        nodeRevision: header.nodeRevision,
        contentRevision: header.contentRevision,
      };
    } catch (error) {
      reason = errorToMessage(error);
      binding = undefined;
    }
    if (!binding) {
      try {
        const result = await read();
        return {
          fileId: parsed.fileId,
          readback: result,
          acceptance: {
            acceptance: { state: 'unverified' as const, reason },
            callbackInvoked: true,
            automaticRetryAllowed: false,
          },
        };
      } catch (error) {
        return {
          fileId: parsed.fileId,
          acceptance: {
            acceptance: { state: 'unverified' as const, reason: errorToMessage(error) },
            callbackInvoked: true,
            automaticRetryAllowed: false,
          },
        };
      }
    }
    const accepted = await this.businessAcceptanceForBatch(ledger, [binding]).observeApproval(
      binding,
      parsed.expected,
      read,
    );
    const { result, ...acceptance } = accepted;
    if (acceptance.acceptance.state === 'unknown') acceptance.acceptance.state = 'unverified';
    return { fileId: parsed.fileId, ...(result ? { readback: result } : {}), acceptance };
  }

  private businessAcceptanceForBatch(
    ledger: BatchProgress | undefined,
    bindings: BusinessProgressEvidenceBinding[],
  ) {
    return new LocodeBusinessAcceptanceService({
      readFreshBinding: async (target) => {
        const expected = bindings.find((binding) => binding.target === target);
        if (!expected || !ledger) throw new Error('Registered acceptance binding is unavailable.');
        const item = ledger.items.find((candidate) => candidate.path === target)!;
        const current = await this.readBusinessAcceptanceArtifact(item);
        const dependencies: Record<string, string> = {};
        const runtimeDependencyFingerprints: Record<string, string> = {};
        for (const path of Object.keys(expected.dependencies)) {
          const dependency = ledger.items.find((candidate) => candidate.path === path);
          if (!dependency) throw new Error('Registered dependency is missing.');
          const freshDependency = await this.readBusinessAcceptanceArtifact(dependency);
          dependencies[path] = freshDependency.fingerprint;
          if (
            dependency.verification?.identity?.fileType === 'api' &&
            dependency.verification.identity.fileId &&
            freshDependency.runtimeFingerprint
          )
            runtimeDependencyFingerprints[dependency.verification.identity.fileId] =
              freshDependency.runtimeFingerprint;
        }
        return {
          ...expected,
          generation: current.generation,
          fingerprint: current.fingerprint,
          checks: structuredClone(item.checks),
          dependencies,
          ...(current.storageRevision ? { storageRevision: current.storageRevision } : {}),
          ...(current.runtimeSource
            ? {
                runtimeSource: {
                  ...current.runtimeSource,
                  dependencyFingerprints: runtimeDependencyFingerprints,
                },
              }
            : {}),
        };
      },
    });
  }

  /** Wrap existing native publication once; proof eligibility never substitutes for its authorization. */
  async publishArtifactWithAcceptance(input: LocodeArtifactPublicationInput, batch: BatchProgress) {
    const ledger = structuredClone(batch);
    let binding: BusinessProgressEvidenceBinding | undefined;
    try {
      const matches = ledger.items.filter(
        (item) =>
          item.verification?.identity?.fileId === input.fileId &&
          item.verification.identity.fileType === input.fileType,
      );
      if (matches.length !== 1)
        throw new Error('A single registered publication target is required.');
      binding = businessProgressEvidenceBindingFromBatch(
        ledger,
        matches[0]!.path,
        this.applicationId,
        this.projectGeneration.require(),
      );
    } catch {
      /* Authorized native publication still runs when business proof is unavailable. */
    }
    const reviewed: BusinessProgressArtifactPublicationReview = {
      fileId: input.fileId,
      fileType: input.fileType,
      confirmPublish: input.confirmPublish === true,
      expectedDraftDigest: input.expectedDraftDigest ?? '',
      expectedPublicationRevision: null,
    };
    const acceptance = await this.businessAcceptanceForBatch(
      ledger,
      binding ? [binding] : [],
    ).observeAuthorizedArtifactPublication(binding, reviewed, () =>
      this.publishArtifact(input, (status) => {
        reviewed.expectedPublicationRevision = status.contentRevision;
      }),
    );
    const { result, ...observation } = acceptance;
    return { ...result!, acceptance: observation };
  }

  async publishDatabaseTableWithAcceptance(
    input: LocodeDatabasePublishTableInput,
    batch: BatchProgress,
  ) {
    const ledger = structuredClone(batch);
    let binding: BusinessProgressEvidenceBinding | undefined;
    try {
      if (!input.resourceId || !input.tableId)
        throw new Error('Explicit native resource and draft table identities are required.');
      const matches = ledger.items.filter((item) => {
        if (!item.path.startsWith('locode-db://draft/')) return false;
        const identity = item.verification?.identity;
        return (
          identity?.resourceId === input.resourceId &&
          identity?.tableId === input.tableId &&
          identity?.layer === 'draft'
        );
      });
      if (matches.length !== 1)
        throw new Error('A single registered native DB draft target is required.');
      binding = businessProgressEvidenceBindingFromBatch(
        ledger,
        matches[0]!.path,
        this.applicationId,
        this.projectGeneration.require(),
      );
    } catch {
      /* Original native selector/confirmation/generation gates remain authoritative. */
    }
    const acceptance = await this.businessAcceptanceForBatch(
      ledger,
      binding ? [binding] : [],
    ).observeAuthorizedDatabasePublication(
      binding,
      input.fingerprint ?? '',
      async () =>
        (await this.publishDatabaseTable(input)) as unknown as BusinessProgressDatabasePublication,
    );
    const { result, ...observation } = acceptance;
    return { ...result!, acceptance: observation };
  }

  private async readBusinessAcceptanceArtifact(item: BatchProgress['items'][number]): Promise<{
    generation: string;
    fingerprint: string;
    storageRevision?: BusinessProgressEvidenceBinding['storageRevision'];
    runtimeSource?: BusinessProgressEvidenceBinding['runtimeSource'];
    runtimeFingerprint?: string;
  }> {
    const identity = item.verification?.identity;
    if (!identity) throw new Error('Native verified artifact identity is missing.');
    if (item.path.startsWith('locode-db://')) {
      const target = parseDatabaseVerificationTarget(item.path);
      const actual = await this.readDatabaseVerification(target);
      await this.readSharedFileTreeManifest();
      return {
        generation: this.projectGeneration.require(),
        fingerprint: await savedTestArtifactFingerprint(actual, identity),
      };
    }
    if (!identity.fileId || !identity.fileType)
      throw new Error('Native file identity/type is missing.');
    const before = await this.readSavedTestArtifactHeader(identity.fileId, identity.fileType);
    if (before.generation !== identity.generation || identity.applicationId !== this.applicationId)
      throw new Error('Registered native application generation is stale or missing.');
    let actual: unknown;
    if (identity.fileType === 'ontology') {
      const read = await this.readOntologyVerification({ fileId: identity.fileId });
      if (canonicalJson(read.identity) !== canonicalJson(identity))
        throw new Error('Native ontology identity changed.');
      actual = read.actual;
    } else {
      const read = await this.readFile({
        fileId: identity.fileId,
        fileType: identity.fileType as LocodeArtifactType,
      });
      if (
        read.ref.fileId !== identity.fileId ||
        read.ref.fileType !== identity.fileType ||
        (identity.moduleId && (read.ref.moduleId ?? before.moduleId) !== identity.moduleId)
      )
        throw new Error('Native artifact identity changed.');
      actual = identity.fileType === 'md' ? read.source : read.content;
      if (actual === undefined) throw new Error('Native artifact content is unavailable.');
    }
    const after = await this.readSavedTestArtifactHeader(identity.fileId, identity.fileType);
    if (canonicalJson(before) !== canonicalJson(after))
      throw new Error('Native content or project generation changed during readback.');
    return {
      generation: after.generation,
      fingerprint: await savedTestArtifactFingerprint(actual, identity),
      storageRevision: { nodeRevision: after.nodeRevision, contentRevision: after.contentRevision },
      ...(['api', 'page', 'mobile'].includes(identity.fileType)
        ? { runtimeFingerprint: await savedTestArtifactFingerprint(actual, {}) }
        : {}),
      ...(['page', 'mobile'].includes(identity.fileType) && isRecord(actual)
        ? {
            runtimeSource: {
              fingerprint: await savedTestArtifactFingerprint(actual, {}),
              caseFingerprints: Object.fromEntries(
                await Promise.all(
                  (Array.isArray(actual.tests) ? actual.tests : [])
                    .filter(
                      (test): test is Record<string, unknown> =>
                        isRecord(test) &&
                        typeof test.caseId === 'string' &&
                        test.enabled !== false &&
                        isRecord(test.content) &&
                        test.content.kind === 'page',
                    )
                    .map(async (test) => [
                      String(test.caseId),
                      await savedTestCaseDefinitionFingerprint({
                        caseId: String(test.caseId),
                        content: test.content,
                      }),
                    ]),
                ),
              ),
            },
          }
        : {}),
    };
  }

  private async readSavedTestArtifactHeader(
    fileId: string,
    fileType: string,
  ): Promise<{
    generation: string;
    nodeRevision: string;
    contentRevision: string;
    moduleId?: string;
  }> {
    const snapshot = await this.readWorkspaceSnapshotWhenSupported();
    const manifest = isRecord(snapshot) && parseOptionalJsonObject(snapshot.fileTree);
    if (
      !isRecord(snapshot) ||
      snapshot.mode !== 'v2' ||
      !manifest ||
      manifest.applicationId !== this.applicationId ||
      !Array.isArray(manifest.nodes)
    )
      throw new Error('A native Workspace V2 artifact snapshot is required.');
    const generation = this.projectGeneration.observe(snapshot.generation);
    const matches = manifest.nodes.filter(
      (node): node is Record<string, unknown> =>
        isRecord(node) &&
        node.type === 'file' &&
        node.remoteId === fileId &&
        node.fileType === fileType,
    );
    if (matches.length !== 1)
      throw new Error('A unique native Workspace V2 saved artifact is required.');
    const node = matches[0]!;
    const nodeRevision = firstString(node as unknown as Record<string, unknown>, ['nodeRevision']);
    const contentRevision = firstString(node as unknown as Record<string, unknown>, [
      'contentRevision',
    ]);
    if (
      !nodeRevision ||
      !contentRevision ||
      !/^(0|[1-9]\d*)$/.test(nodeRevision) ||
      !/^(0|[1-9]\d*)$/.test(contentRevision)
    )
      throw new Error('Native saved artifact node/content versions are unavailable.');
    const moduleId = firstString(node as unknown as Record<string, unknown>, ['remoteModuleId']);
    return {
      generation,
      nodeRevision,
      contentRevision,
      ...(moduleId === undefined ? {} : { moduleId }),
    };
  }

  private async persistSavedTestRun(
    ref: LocodeArtifactRef,
    content: Record<string, unknown>,
    initial: Awaited<ReturnType<LocodeArtifactService['readSavedTestArtifactHeader']>>,
    runtimeRun: BusinessProgressSavedTestRun,
    nativeDraft: unknown,
  ): Promise<NonNullable<LocodeSavedTestTargetRunResult['persistence']>> {
    const stageId = createId('locode-saved-test-results');
    const artifact: StagedArtifact = {
      input: {
        fileType: ref.fileType,
        fileId: ref.fileId,
        name: ref.name,
        content,
        expectedNodeRevision: initial.nodeRevision,
        expectedContentRevision: initial.contentRevision,
      },
      fileId: ref.fileId,
      name: ref.name,
      moduleId: initial.moduleId ?? ref.moduleId,
      path: ref.path,
      operation: 'update',
      savedTestRun: runtimeRun,
    };
    const record = createStageRecord({
      id: stageId,
      kind: 'artifact',
      applicationId: this.applicationId,
      authContextHash: this.stageAuthContextHash,
      payload: [artifact],
      stepIds: [`artifact:${ref.fileId}`],
    });
    try {
      // Persist the actual executor receipt before preparing or dispatching metadata IO.
      await this.stageRepository.put(record);
      const application = await this.getApplicationInfo();
      if (this.projectGeneration.require() !== initial.generation)
        throw new Error('Native project generation changed after execution.');
      record.preparedRequest = await this.prepareArtifactWorkspaceCommit(
        [artifact],
        application,
        stageId,
      );
      const operation = Array.isArray(record.preparedRequest.operations)
        ? record.preparedRequest.operations.find(
            (value) => isRecord(value) && value.remoteId === ref.fileId,
          )
        : undefined;
      if (!isRecord(operation)) throw new Error('Native result persistence operation is missing.');
      // Observation persistence changes only canonical tests.lastRun/records. It must not
      // re-infer contracts or rewrite unrelated draft implementation/permission metadata.
      operation.draft = savedTestObservationDraft(
        nativeDraft,
        ref.fileType,
        content.tests as Array<LocodeApiTestCaseDraft | LocodePageTestCaseDraft>,
      );
      // The native CAS receives the original node/content versions, never a refreshed write baseline.
      await this.stageRepository.update(record);
      await this.commitStage(stageId);
      return {
        status: 'saved',
        stageId,
        operationId: stageId,
        automaticExecutionRetryAllowed: false,
      };
    } catch (error) {
      const uncertain =
        error instanceof LocodeWorkspaceCommitError && error.diagnostic.outcome !== 'rejected';
      return {
        status: uncertain ? 'unknown' : 'failed',
        stageId,
        operationId: stageId,
        error: errorToMessage(error),
        automaticExecutionRetryAllowed: false,
      };
    }
  }

  private async runSavedTestTarget(
    targetId: string,
    runId: number,
  ): Promise<{
    targetResult: LocodeSavedTestTargetRunResult;
    failures: LocodeSavedTestRunFailure[];
  }> {
    this.projectGeneration.require();
    const ref = await this.resolveSavedTestTargetRef(targetId);
    if (ref.fileType === 'api') {
      return await this.runSavedApiTestTarget(ref, runId);
    }
    if (ref.fileType === 'page' || ref.fileType === 'mobile') {
      return await this.runSavedPageTestTarget(ref, runId);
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

  private async runSavedApiTestTarget(
    ref: LocodeArtifactRef,
    runId: number,
  ): Promise<{
    targetResult: LocodeSavedTestTargetRunResult;
    failures: LocodeSavedTestRunFailure[];
  }> {
    const initial = await this.readSavedTestArtifactHeader(ref.fileId, 'api');
    const draft = await this.readNativeArtifactDraft('/dde/info/draft/', ref);
    if (
      canonicalJson(initial) !==
      canonicalJson(await this.readSavedTestArtifactHeader(ref.fileId, 'api'))
    )
      throw new Error('Native artifact changed while reading saved test definitions.');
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
    const runtimeCases: BusinessProgressRuntimeCase[] = [];
    for (const testCase of cases) {
      if (!testCase.enabled) {
        nextCases.push(testCase);
        continue;
      }
      const startedAt = Date.now();
      const executedTargetFileIds: string[] = [];
      let outcome: BusinessProgressRuntimeCase['outcome'] = 'completed';
      const lastRun = await runSavedApiTestCase(testCase, {
        document,
        runGateway: async (input) => {
          const result = await this.runGateway(input);
          if (result.executionAttempted) executedTargetFileIds.push(result.fileId);
          if (result.failureKind === 'transport') outcome = 'unknown';
          else if (!result.executionAttempted) outcome = 'unavailable';
          return result;
        },
      });
      if (testCase.content.kind === 'api')
        runtimeCases.push(
          captureBusinessProgressRuntimeCase({
            definition: testCase,
            applicationId: this.applicationId,
            targetFileId: ref.fileId,
            targetFileType: 'api',
            runId,
            startedAt,
            completedAt: Date.now(),
            executor:
              testCase.content.steps?.length || testCase.content.executionMode !== 'sandbox'
                ? 'api-remote'
                : 'api-sandbox',
            outcome,
            executedTargetFileIds,
            result: lastRun,
          }),
        );
      nextCases.push({ ...testCase, lastRun });
    }

    const runtimeRun: BusinessProgressSavedTestRun = {
      status: 'completed',
      runId,
      requiredCaseIds: cases
        .filter((item) => item.enabled && item.content.kind === 'api')
        .map((item) => item.caseId),
      cases: runtimeCases,
    };
    const persistence = await this.persistSavedTestRun(
      ref,
      { ...document, tests: nextCases } as unknown as Record<string, unknown>,
      initial,
      runtimeRun,
      draft,
    );
    const stats = buildSavedTestStats('api', nextCases);
    if (persistence.status === 'saved') {
      try {
        await this.writeTestCenterStats(ref, stats);
      } catch (error) {
        persistence.status = 'unknown';
        persistence.error = errorToMessage(error);
      }
    }
    const targetResult: LocodeSavedTestTargetRunResult = {
      targetFileId: ref.fileId,
      targetName: ref.name,
      targetFileType: 'api',
      stats,
      runtimeRun,
      persistence,
    };
    return {
      targetResult,
      failures: [
        ...collectSavedRunFailures(targetResult, nextCases),
        ...(persistence.status !== 'saved'
          ? [
              {
                targetFileId: ref.fileId,
                error: `Business execution completed; result persistence ${persistence.status}: ${persistence.error}`,
              },
            ]
          : []),
      ],
    };
  }

  private async runSavedPageTestTarget(
    ref: LocodeArtifactRef,
    runId: number,
  ): Promise<{
    targetResult: LocodeSavedTestTargetRunResult;
    failures: LocodeSavedTestRunFailure[];
  }> {
    const initial = await this.readSavedTestArtifactHeader(ref.fileId, ref.fileType);
    const draft = await this.readNativeArtifactDraft('/page/info/draft/', ref);
    if (
      canonicalJson(initial) !==
      canonicalJson(await this.readSavedTestArtifactHeader(ref.fileId, ref.fileType))
    )
      throw new Error('Native artifact changed while reading saved test definitions.');
    const rawDraft = isRecord(draft) ? draft : {};
    const document = mergeLocodePageDraftToSchema(rawDraft);
    const cases = normalizeExistingPageTestCases(document.tests, {
      applicationId: this.applicationId,
      ref,
    });
    const nextCases: LocodePageTestCaseDraft[] = [];
    const runtimeCases: BusinessProgressRuntimeCase[] = [];
    for (const testCase of cases) {
      if (!testCase.enabled) {
        nextCases.push(testCase);
        continue;
      }
      const startedAt = Date.now();
      const lastRun = await runSavedPageTestCase(testCase, document);
      if (testCase.content.kind === 'page')
        runtimeCases.push(
          captureBusinessProgressRuntimeCase({
            definition: testCase,
            applicationId: this.applicationId,
            targetFileId: ref.fileId,
            targetFileType: ref.fileType === 'mobile' ? 'mobile' : 'page',
            runId,
            startedAt,
            completedAt: Date.now(),
            executor: 'unavailable',
            outcome: 'unavailable',
            executedTargetFileIds: [],
            result: lastRun,
          }),
        );
      nextCases.push({ ...testCase, lastRun });
    }

    const runtimeRun: BusinessProgressSavedTestRun = {
      status: 'completed',
      runId,
      requiredCaseIds: cases
        .filter((item) => item.enabled && item.content.kind === 'page')
        .map((item) => item.caseId),
      cases: runtimeCases,
    };
    const persistence = await this.persistSavedTestRun(
      ref,
      { ...document, tests: nextCases } as unknown as Record<string, unknown>,
      initial,
      runtimeRun,
      draft,
    );
    const targetFileType = ref.fileType === 'mobile' ? 'mobile' : 'page';
    const stats = buildSavedTestStats(targetFileType, nextCases);
    if (persistence.status === 'saved') {
      try {
        await this.writeTestCenterStats(ref, stats);
      } catch (error) {
        persistence.status = 'unknown';
        persistence.error = errorToMessage(error);
      }
    }
    const targetResult: LocodeSavedTestTargetRunResult = {
      targetFileId: ref.fileId,
      targetName: ref.name,
      targetFileType,
      stats,
      runtimeRun,
      persistence,
    };
    return {
      targetResult,
      failures: [
        ...collectSavedRunFailures(targetResult, nextCases),
        ...(persistence.status !== 'saved'
          ? [
              {
                targetFileId: ref.fileId,
                error: `Business execution completed; result persistence ${persistence.status}: ${persistence.error}`,
              },
            ]
          : []),
      ],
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

  async readOntologyVerification(input: { fileId?: string; path?: string }, signal?: AbortSignal) {
    const evidence = await readOntologyVerification(
      this.client,
      this.applicationId,
      (value) => this.readFile(value),
      input,
      signal,
    );
    if (evidence.actual.generation !== this.projectGeneration.require())
      throw new Error('Ontology diagnostic report belongs to a different project generation.');
    return {
      ...evidence,
      identity: {
        applicationId: this.applicationId,
        generation: this.projectGeneration.require(),
        ...evidence.identity,
      },
    };
  }

  async readDatabaseVerification(input: DatabaseVerificationTarget, signal?: AbortSignal) {
    return await this.databaseService.readVerification(input, signal);
  }

  async compareDatabaseLayers(input: DatabaseComparisonInput, signal?: AbortSignal) {
    return await this.databaseService.compareLayers(input, signal);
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

  async revertDatabaseTable(input: Parameters<LocodeDatabaseService['revertTable']>[0]) {
    return this.databaseService.revertTable(input);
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
    if (input.applicationId !== undefined && input.applicationId !== this.applicationId)
      throw new Error('Flow instance queries must use the configured application identity.');
    const flowCode = normalizeString(input.flowCode);
    const ref = flowCode
      ? await this.resolveArtifactRef({ fileId: flowCode, fileType: 'flow' })
      : undefined;
    return await this.flowRuntimeService.listInstances({
      ...input,
      ...(ref ? { flowCode: ref.fileId } : {}),
      applicationId: this.applicationId,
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

  private async getApplicationInfo(): Promise<LocodeApplicationInfo> {
    const payload = await this.client.request<unknown>(`/app/info/${this.applicationId}`);
    const raw = isRecord(payload) ? payload : {};
    this.projectGeneration.observe(raw.generation);
    const applicationId = firstString(raw, ['applicationId']);
    const appName = firstString(raw, ['appName']);
    const topUnit = firstString(raw, ['topUnit']);
    const tenantName = firstString(raw, ['tenantName', 'topUnitName', 'unitName']);
    return {
      ...(applicationId === undefined ? {} : { applicationId }),
      ...(appName === undefined ? {} : { appName }),
      ...(topUnit === undefined ? {} : { topUnit }),
      ...(tenantName === undefined ? {} : { tenantName }),
      raw,
    };
  }

  private commonModuleId(modules: LocodeModuleInfo[]): string | undefined {
    const common = modules.filter(
      (module) => module.applicationId === this.applicationId && module.moduleType === 'C',
    );
    return common.length === 1 && !this.isRetiredArtifactModule(common[0]!.moduleId)
      ? common[0]!.moduleId
      : undefined;
  }

  private async listModules(): Promise<LocodeModuleInfo[]> {
    const payload = await this.client.request<unknown>(`/app/module/list/${this.applicationId}`);
    return extractList(payload)
      .map((item) => normalizeModuleInfo(item))
      .filter((item): item is LocodeModuleInfo => Boolean(item))
      .sort((left, right) => (left.orderInd ?? 0) - (right.orderInd ?? 0));
  }

  private async listArtifacts(): Promise<LocodeArtifactRef[]> {
    const displayPathMap = await this.readSharedFileTreeManifest().then((state) =>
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
      .filter((row) => !['workspace', 'testStats'].includes(String(row.docType)))
      .map((row): LocodeArtifactRef | null => {
        const fileId = firstString(row, ['docId']);
        if (!fileId) return null;
        const fileType = documentArtifactType(firstString(row, ['docType'])) ?? 'document';
        const name = firstString(row, ['docName']) ?? fileId;
        return {
          fileId,
          fileType,
          name,
          moduleId: firstString(row, ['moduleId']),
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
    if (!isRecord(draft) || Object.keys(draft).length === 0)
      throw new Error('Saved native artifact draft is unavailable.');
    const applicationId = firstString(isRecord(draft) ? draft : undefined, ['applicationId']);
    if (applicationId && applicationId !== this.applicationId) {
      throw new Error('Resource does not belong to the current application.');
    }
    return draft;
  }

  private async readNativeArtifactDraft(
    endpoint: string,
    ref: LocodeArtifactRef,
  ): Promise<unknown> {
    const draft = await this.readArtifactDraft(endpoint, ref.fileId);
    const raw = isRecord(draft) ? draft : {};
    const idField =
      ref.fileType === 'api' ? 'optApiId' : ref.fileType === 'flow' ? 'flowCode' : 'pageId';
    const nativeId = raw[idField];
    if (nativeId !== ref.fileId || raw.applicationId !== this.applicationId)
      throw new Error(
        'Native artifact identity or application differs from the requested artifact.',
      );
    ref.raw = { ...ref.raw, ...raw };
    ref.moduleId = firstString(raw, ['moduleId']);
    if (ref.fileType === 'api') {
      const document = backendDraftToGatewayDocument(draft, { id: ref.fileId, name: ref.name });
      ref.name = firstString(raw, ['optName']) ?? document.name;
    } else {
      ref.name = firstString(raw, [ref.fileType === 'flow' ? 'flowName' : 'pageName']) ?? ref.name;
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
      const state = await this.readSharedFileTreeManifest();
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
    const state = await this.readSharedFileTreeManifest();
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
        const docType = existing?.docType ?? defaultDocumentType(artifact.input.fileType);
        artifact.input = {
          ...artifact.input,
          ...(docType === undefined ? {} : { docType }),
        };
      }
      const path = resolveArtifactPathInfo(artifact, existing, nodes);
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
      const docType = isDocumentArtifact(artifact.input.fileType)
        ? (artifact.input.docType ?? defaultDocumentType(artifact.input.fileType))
        : undefined;
      const node: SharedFileTreeFileNode = {
        ...existing,
        id: existing?.id ?? artifact.fileId,
        type: 'file',
        fileType: artifact.input.fileType,
        ...(docType === undefined ? {} : { docType }),
        name: path.fileName,
        parentId,
        remoteId: artifact.fileId,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      if (hasSiblingCanonicalName(nodes, parentId, node, node.id))
        throw new Error(
          `ARTIFACT_PATH_CONFLICT: Workspace path already exists: ${artifact.path ?? path.fileName}`,
        );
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
      let previousApiFlow: unknown;
      if (artifact.input.fileType === 'api' && existing) {
        const previous = await this.readArtifactDraft('/dde/info/draft/', artifact.fileId);
        previousApiFlow = isRecord(previous) ? previous.dataOptDescJson : undefined;
      }
      operations.push({
        kind: 'upsert',
        nodeId: node.id,
        remoteId: node.remoteId,
        fileType: node.fileType,
        node,
        draft: this.buildArtifactDraft(effectiveArtifact, application, previousApiFlow),
        ...(artifact.input.expectedNodeRevision !== undefined
          ? { expectedNodeRevision: artifact.input.expectedNodeRevision }
          : {}),
        ...(artifact.input.expectedContentRevision !== undefined
          ? { expectedContentRevision: artifact.input.expectedContentRevision }
          : {}),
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
        expectedGeneration: state.projectGeneration,
        operations,
      }),
    );
  }

  private buildArtifactDraft(
    artifact: StagedArtifact,
    application: LocodeApplicationInfo,
    previousApiFlow?: unknown,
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
        ...(artifact.moduleId ? { moduleId: artifact.moduleId } : {}),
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
        moduleId: artifact.moduleId,
        pageDefinition: buildReactPageDraftPageDefinition(
          artifact.input.source ?? '',
          artifact.input.modules,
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
        moduleId: artifact.moduleId,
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
        ...gatewayDocumentToDraftFields(document, previousApiFlow),
      };
    }
    const document = bindWorkflowFlowSaveIntent(artifact.input.content, {
      id: artifact.fileId,
      ...(artifact.moduleId === undefined ? {} : { moduleId: artifact.moduleId }),
    }) as unknown as LocodeFlowDocument;
    return {
      ...common,
      ...extractFlowAttrs(document),
      flowCode: artifact.fileId,
      flowName: document.name,
      flowJsonDesc: flowDocumentToBackendFormat(document),
      moduleId: artifact.moduleId,
    };
  }

  private async writeTestCaseDraft(
    artifact: StagedArtifact,
    nativeDraft: unknown,
    cases: Array<LocodeApiTestCaseDraft | LocodePageTestCaseDraft>,
  ): Promise<unknown> {
    const path = artifact.input.fileType === 'api' ? '/dde/info/draft' : '/page/info/draft';
    return await this.client
      .request(path, {
        method: 'PUT',
        expectedGeneration: this.projectGeneration.require(),
        body: savedTestObservationDraft(nativeDraft, artifact.input.fileType, cases),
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
      if (source.type === 'file' && source.fileType !== 'flow' && options.persistDrafts !== false) {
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
    const docType = source.docType ?? firstString(read.ref.raw, ['docType']);
    const staged: StagedArtifact = {
      input: {
        fileType: source.fileType,
        ...(docType === undefined ? {} : { docType }),
        fileId: remoteId,
        name,
        ...copiedInput,
      },
      fileId: remoteId,
      name,
      moduleId: read.ref.moduleId,
      operation,
    };
    return this.buildArtifactDraft(staged, application);
  }

  private async syncSharedFileTreeManifest(
    artifacts: Array<{ artifact: StagedArtifact; result: unknown }>,
    application: LocodeApplicationInfo,
  ): Promise<SharedFileTreeCheckpoint | undefined> {
    if (artifacts.length === 0) return undefined;

    const storageState = await this.readSharedFileTreeManifest();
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
      const existingFile = manifest.nodes.find(
        (node): node is SharedFileTreeFileNode =>
          node.type === 'file' &&
          (node.id === artifact.fileId || node.remoteId === artifact.fileId),
      );
      const pathInfo = resolveArtifactPathInfo(artifact, existingFile, manifest.nodes);
      const directoryResult = ensureManifestDirectories(manifest.nodes, pathInfo.directories, now);
      const lastUpdateTime = isRecord(result) ? firstString(result, ['lastUpdateTime']) : undefined;
      const remoteUpdatedAt = normalizeTimestamp(lastUpdateTime);
      const fileNode: SharedFileTreeFileNode = {
        id: existingFile?.id ?? artifact.fileId,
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
      if (
        hasSiblingCanonicalName(
          directoryResult.nodes,
          fileNode.parentId,
          fileNode,
          existingFile?.id,
        )
      )
        throw new Error(
          `ARTIFACT_PATH_CONFLICT: Workspace path already exists: ${artifact.path ?? pathInfo.fileName}`,
        );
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

  private async readSharedFileTreeManifest(): Promise<SharedFileTreeStorageState> {
    const snapshot = await this.readWorkspaceSnapshotWhenSupported();
    if (!isRecord(snapshot) || snapshot.mode !== 'v2' || !firstString(snapshot, ['revision'])) {
      throw new Error(
        'Workspace V2 snapshot is required; repair the development workspace data before writing.',
      );
    }
    const state = normalizeSharedFileTreeManifestState(snapshot.fileTree, this.applicationId);
    if (!state.exists) throw new Error('Workspace snapshot has no valid file manifest.');
    const projectGeneration = this.projectGeneration.observe(snapshot.generation);
    return { ...state, workspaceRevision: String(snapshot.revision), projectGeneration };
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
            expectedGeneration: this.projectGeneration.require(),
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
        signal: AbortSignal.timeout(1_500),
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
        signal: AbortSignal.timeout(1_500),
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
  const baseUrl = normalizeString(env.LOCODE_BASE_URL);
  const apiPrefix = normalizeString(env.LOCODE_API_PREFIX);
  const auth = resolveLocodeAuthFromEnv(env);
  const logFile = normalizeString(env.LOCODE_MCP_LOG_FILE);
  const mcpClientName = normalizeString(env.LOCODE_MCP_CLIENT_NAME);
  const mcpStatusUrl = normalizeString(env.LOCODE_MCP_STATUS_URL);
  const mcpStatusScope = normalizeString(env.LOCODE_MCP_STATUS_SCOPE);
  const mcpStatusToken = normalizeString(env.LOCODE_MCP_STATUS_TOKEN);
  return new LocodeArtifactService({
    applicationId,
    ...(baseUrl === undefined ? {} : { baseUrl }),
    ...(apiPrefix === undefined ? {} : { apiPrefix }),
    ...(auth === undefined ? {} : { auth }),
    debug: {
      enabled: isTruthyEnv(env.LOCODE_MCP_DEBUG),
      ...(logFile === undefined ? {} : { logFile }),
    },
    ...(mcpClientName === undefined ? {} : { mcpClientName }),
    ...(mcpStatusUrl === undefined ? {} : { mcpStatusUrl }),
    ...(mcpStatusScope === undefined ? {} : { mcpStatusScope }),
    ...(mcpStatusToken === undefined ? {} : { mcpStatusToken }),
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
      'catch',
      'onOk',
      'onCancel',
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

function summarizePageWorkspace(
  document: PageSchema,
): NonNullable<LocodePageTestContextResult['workspace']> {
  const actions: NonNullable<LocodePageTestContextResult['workspace']>['actions'] = [];
  for (const [chainPath, chain] of collectPageActionChains(document)) {
    walkPageActionChain(chain, chainPath, (action, path) => {
      if (action.type !== 'navigate' && action.type !== 'refreshTabs') return;
      const to = isRecord(action.to) ? action.to : {};
      actions.push({
        path,
        type: String(action.type),
        ...(typeof to.pageId === 'string' ? { pageId: to.pageId } : {}),
        ...(to.workspace !== undefined ? { workspace: to.workspace } : {}),
        ...(action.type === 'refreshTabs' ? { target: action.target ?? 'opener' } : {}),
      });
    });
  }
  const workspace = isRecord(document.workspace) ? document.workspace : {};
  const lifecycle = isRecord(document.lifecycle) ? document.lifecycle : {};
  return {
    hasRefreshHandler: Array.isArray(lifecycle.onRefresh),
    hasDirtyDeclaration: workspace.dirty !== undefined,
    hasDynamicTitle: workspace.title !== undefined,
    actions,
    requiresApplicationWorkspaceTest: Boolean(
      actions.some((action) => action.workspace || action.type === 'refreshTabs') ||
      lifecycle.onRefresh ||
      Object.keys(workspace).length,
    ),
  };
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
  const label = firstString(node, ['label', 'name']);
  return {
    id: firstString(node, ['id']) ?? '',
    kind: getGatewayNodeKind(node),
    ...(label === undefined ? {} : { label }),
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
    const targetPath = firstString(record, ['targetPath']) ?? context.ref.path;
    const createdBy = firstString(record, ['createdBy']);
    const updatedBy = firstString(record, ['updatedBy']);
    return {
      caseId:
        firstString(record, ['caseId']) ?? createPageTestCaseId(context.ref, `case-${index + 1}`),
      applicationId: firstString(record, ['applicationId']) ?? context.applicationId,
      targetFileId: firstString(record, ['targetFileId']) ?? context.ref.fileId,
      targetFileType: context.ref.fileType === 'mobile' ? 'mobile' : 'page',
      ...(targetPath ? { targetPath } : {}),
      name: firstString(record, ['name']) ?? `用例 ${index + 1}`,
      enabled: typeof record.enabled === 'boolean' ? record.enabled : true,
      source,
      tags: normalizeTagList(record.tags ?? record.tagsJson),
      content,
      ...(record.lastRun !== undefined ? { lastRun: parseJsonValue(record.lastRun) } : {}),
      ...(createdBy === undefined ? {} : { createdBy }),
      ...(updatedBy === undefined ? {} : { updatedBy }),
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
    const id = firstString(step, ['id']);
    const name = firstString(step, ['name']);
    const normalizedStep: PageTestStep = {
      ...(id === undefined ? {} : { id }),
      ...(name === undefined ? {} : { name }),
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
  const nodeId = normalizeString(value.nodeId);
  const component = normalizeString(value.component);
  const role = normalizeString(value.role);
  const text = normalizeString(value.text);
  const css = normalizeString(value.css);
  return {
    ...(nodeId === undefined ? {} : { nodeId }),
    ...(component === undefined ? {} : { component }),
    ...(role === undefined ? {} : { role }),
    ...(text === undefined ? {} : { text }),
    ...(css === undefined ? {} : { css }),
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
    const id = firstString(route, ['id']);
    const method = normalizeHttpMethod(route.method);
    return [
      {
        ...(id === undefined ? {} : { id }),
        ...(method === undefined ? {} : { method }),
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
      const targetPath = firstString(record, ['targetPath']) ?? context.ref.path;
      const createdBy = firstString(record, ['createdBy']);
      const updatedBy = firstString(record, ['updatedBy']);
      const draft: LocodeApiTestCaseDraft = {
        caseId:
          firstString(record, ['caseId']) ?? createApiTestCaseId(context.ref, `case-${index + 1}`),
        applicationId: firstString(record, ['applicationId']) ?? context.applicationId,
        targetFileId: firstString(record, ['targetFileId']) ?? context.ref.fileId,
        targetFileType: 'api',
        ...(targetPath ? { targetPath } : {}),
        name: firstString(record, ['name']) ?? `用例 ${index + 1}`,
        enabled: typeof record.enabled === 'boolean' ? record.enabled : true,
        source,
        tags: normalizeTagList(record.tags ?? record.tagsJson),
        content,
        ...(record.lastRun !== undefined ? { lastRun: parseJsonValue(record.lastRun) } : {}),
        ...(createdBy === undefined ? {} : { createdBy }),
        ...(updatedBy === undefined ? {} : { updatedBy }),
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
    const id = firstString(step, ['id']);
    const name = firstString(step, ['name']);
    const fileId = firstString(step, ['fileId']);
    return {
      ...(id === undefined ? {} : { id }),
      ...(name === undefined ? {} : { name }),
      ...(fileId === undefined ? {} : { fileId }),
      method,
      path: normalizeRoutePath(path),
      ...(isRecord(step.query) ? { query: step.query } : {}),
      ...(isRecord(step.params) ? { params: step.params } : {}),
      ...(isRecord(step.headers) ? { headers: step.headers } : {}),
      ...(Object.prototype.hasOwnProperty.call(step, 'body') ? { body: step.body } : {}),
      ...(isRecord(step.requestSchema)
        ? { requestSchema: normalizeRequestSchema(step.requestSchema) }
        : {}),
      assertions: ensureRequiredAssertions(normalizeAssertions(step.assertions)),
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
    const id = firstString(assertion, ['id']);
    const name = firstString(assertion, ['name']);
    return [
      {
        ...(id === undefined ? {} : { id }),
        ...(name === undefined ? {} : { name }),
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
  expected?: ApiRuntimeTestCaseContent['expected'],
): ApiTestAssertions {
  const next = [...assertions];
  if (!next.some((assertion) => assertion.target === 'status')) {
    next.unshift({
      target: 'status',
      operator: 'equals',
      expected: expected?.status ?? 200,
    });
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
  if (
    typeof content.expected?.status === 'number' &&
    content.expected.status >= 400 &&
    content.expected.status < 600
  )
    return true;
  return (content.assertions ?? []).some((assertion) => {
    if (assertion.target === 'status') {
      return (
        assertion.operator === 'equals' &&
        typeof assertion.expected === 'number' &&
        assertion.expected >= 400 &&
        assertion.expected < 600
      );
    }
    if (assertion.target === '$.code') {
      if (assertion.operator === 'equals')
        return typeof assertion.expected === 'number' && assertion.expected !== 0;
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

function savedTestObservationDraft(
  value: unknown,
  fileType: string,
  cases: Array<LocodeApiTestCaseDraft | LocodePageTestCaseDraft>,
): Record<string, unknown> {
  if (!isRecord(value)) throw new Error('Native saved draft is unavailable.');
  const draft = structuredClone(value);
  const preserveJsonColumn = (original: unknown, next: Record<string, unknown>) =>
    typeof original === 'string' ? JSON.stringify(next) : next;
  if (fileType === 'api') {
    const schemaProps = parseOptionalJsonObject(draft.schemaProps);
    const document = schemaProps && parseOptionalJsonObject(schemaProps.gatewayEditorDocument);
    if (!schemaProps || !document)
      throw new Error('Canonical saved Gateway test document is unavailable.');
    schemaProps.gatewayEditorDocument = preserveJsonColumn(schemaProps.gatewayEditorDocument, {
      ...document,
      tests: cases,
    });
    draft.schemaProps = preserveJsonColumn(draft.schemaProps, schemaProps);
  } else {
    const structure = parseOptionalJsonObject(draft.dataStructure);
    if (!structure) throw new Error('Canonical saved page data structure is unavailable.');
    const nested = parseOptionalJsonObject(structure.structure);
    if (nested)
      structure.structure = preserveJsonColumn(structure.structure, { ...nested, tests: cases });
    else structure.tests = cases;
    draft.dataStructure = preserveJsonColumn(draft.dataStructure, structure);
  }
  return draft;
}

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
  const targetTypes = new Set<NonNullable<LocodeTestCaseStats['targetFileType']>>();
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
    const targetFileType = targetTypes.values().next().value;
    if (targetFileType !== undefined) stats.targetFileType = targetFileType;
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
    ...(content.method === undefined ? {} : { method: content.method }),
    ...(isExpectedErrorCase(content) ? { requestValidation: 'negative-test' } : {}),
    ...(isRecord(content.query) || isRecord(content.params)
      ? { query: { ...(content.params ?? {}), ...(content.query ?? {}) } }
      : {}),
    ...(content.body !== undefined ? { body: content.body } : {}),
  });
  requestLogs.push({
    ...(content.method === undefined ? {} : { method: content.method }),
    ...(content.path === undefined ? {} : { path: content.path }),
    ...(remoteResult.status !== null ? { status: remoteResult.status } : {}),
    request: content,
    response: remoteResult.data,
    duration: remoteResult.duration ?? Date.now() - remoteStartedAt,
  });
  assertionResults.push(
    ...gatewayExecutionAssertions(remoteResult),
    ...evaluateTestAssertions(content.assertions, remoteResult.status, remoteResult.data),
  );
  return buildTestRunResult(
    startedAt,
    logs,
    requestLogs,
    assertionResults,
    remoteResult.data,
    savedGatewayError(remoteResult, content),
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
  const snapshot = options.requestLogs.at(-1)?.response;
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
    snapshot,
    failed
      ? cleanupFailed
        ? 'lifecycle step failed; cleanup failed'
        : 'lifecycle step failed'
      : cleanupFailed
        ? 'cleanup failed'
        : undefined,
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
    const assertionContent: ApiRuntimeTestCaseContent = {
      kind: 'api',
      ...(input.assertions === undefined ? {} : { assertions: input.assertions }),
    };
    const remoteResult = await options.runGateway({
      fileId,
      ...(input.method === undefined ? {} : { method: input.method }),
      ...(isExpectedErrorCase(assertionContent) ? { requestValidation: 'negative-test' } : {}),
      ...(isRecord(input.query) || isRecord(input.params)
        ? { query: { ...(input.params ?? {}), ...(input.query ?? {}) } }
        : {}),
      ...(input.body !== undefined ? { body: input.body } : {}),
    });
    options.requestLogs.push({
      ...(input.method === undefined ? {} : { method: input.method }),
      ...(input.path === undefined ? {} : { path: input.path }),
      ...(remoteResult.status !== null ? { status: remoteResult.status } : {}),
      request: input,
      response: remoteResult.data,
      duration: remoteResult.duration ?? Date.now() - startedAt,
    });
    const assertions = prefixAssertionResults(stepName, [
      ...gatewayExecutionAssertions(remoteResult),
      ...evaluateTestAssertions(input.assertions, remoteResult.status, remoteResult.data),
    ]);
    options.assertionResults.push(...assertions);
    const error = savedGatewayError(remoteResult, assertionContent);
    const passed = !error && !assertions.some((item) => !item.passed);
    // A successful write can fail an acceptance assertion; keep its returned identity for cleanup.
    if (!remoteResult.error && remoteResult.executionAttempted && remoteResult.status !== null) {
      captureApiStepValues(step, remoteResult.data, options.context);
    }
    return passed;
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

function gatewayExecutionAssertions(result: LocodeGatewayRunResult): LocodeTestAssertionResult[] {
  return result.executionAttempted &&
    result.status !== null &&
    result.failurePhase !== 'contract-read'
    ? []
    : [
        {
          name: 'Remote execution response received',
          passed: false,
          actual: result.failurePhase,
          expected: 'execution',
          message:
            'Local validation, metadata failures and missing transport responses are not live API results.',
        },
      ];
}

function savedGatewayError(
  result: LocodeGatewayRunResult,
  content: ApiRuntimeTestCaseContent,
): string | undefined {
  if (
    isExpectedErrorCase(content) &&
    !result.error &&
    !(
      (result.status !== null && result.status >= 400) ||
      (result.businessCode !== undefined && result.businessCode !== 0)
    )
  ) {
    return 'Expected an API rejection, but no HTTP or business error was received.';
  }
  if (!result.error) return undefined;
  if (
    result.executionAttempted &&
    result.failurePhase === 'execution' &&
    result.status !== null &&
    (result.failureKind === 'http' || result.failureKind === 'business') &&
    isExpectedErrorCase(content)
  )
    return undefined;
  return String(result.error);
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
  responseStatus: number | null,
  responseData: unknown,
): LocodeTestAssertionResult[] {
  const assertionData = responseData;
  return (assertions ?? []).map((assertion) => {
    const actualValue =
      assertion.target === 'status'
        ? responseStatus
        : getJsonPathValue(assertionData, assertion.target);
    const passed = matchesTestAssertion(actualValue, assertion);
    return {
      ...(assertion.id === undefined ? {} : { id: assertion.id }),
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
      ...(step.query === undefined
        ? {}
        : { query: resolveTemplates(step.query, context, missing) }),
      ...(step.params === undefined
        ? {}
        : { params: resolveTemplates(step.params, context, missing) }),
      ...(step.headers === undefined
        ? {}
        : { headers: resolveTemplates(step.headers, context, missing) }),
      ...(Object.prototype.hasOwnProperty.call(step, 'body')
        ? { body: resolveTemplates(step.body, context, missing) }
        : {}),
      ...(step.assertions === undefined
        ? {}
        : { assertions: resolveTemplates(step.assertions, context, missing) }),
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
  responseData: unknown,
  context: Record<string, unknown>,
): void {
  if (!step.capture) return;
  const assertionData = responseData;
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
      ...(content.path === undefined ? {} : { path: content.path }),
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

function isTransientArtifactReferenceError(error: unknown): boolean {
  if (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name)) return false;
  if (error instanceof LocodeBackendError)
    return error.failureKind === 'http' && [408, 429, 502, 503, 504].includes(error.httpStatus);
  // Only recognized fetch transport failures qualify; codec/identity/programming errors do not.
  return (
    error instanceof TypeError &&
    /^(?:fetch failed|failed to fetch|networkerror when attempting to fetch resource\.?|load failed)$/i.test(
      error.message,
    )
  );
}

function waitForArtifactReferenceRetry(delayMs: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Pure static results belong only to this operation and the complete candidate at this index. */
function createArtifactStaticValidator(): typeof validateArtifactInput {
  const checked = new Map<number, { candidate: string; issues: LocodeArtifactValidationIssue[] }>();
  return (artifact, index) => {
    const candidate = artifactStaticCandidateKey(artifact);
    const previous = checked.get(index);
    if (previous?.candidate === candidate) return previous.issues;
    const issues = validateArtifactInput(artifact, index);
    checked.set(index, { candidate, issues });
    return issues;
  };
}

function artifactStaticCandidateKey(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(artifactStaticCandidateKey).join(',')}]`;
  if (isRecord(value))
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${artifactStaticCandidateKey(value[key])}`)
      .join(',')}}`;
  // Unlike a JSON-only digest, retain undefined versus null and negative zero as distinct values.
  return `${typeof value}:${Object.is(value, -0) ? '-0' : JSON.stringify(value)}`;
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
      code: 'ARTIFACT_FILE_TYPE_INVALID',
      target: '/fileType',
      message: 'fileType must be page, mobile, api, flow, or react-page.',
    });
  }
  if (artifact.docType === 'tableDesign' && artifact.fileType !== 'db') {
    issues.push({
      artifactIndex,
      severity: 'error',
      code: 'ARTIFACT_DOCUMENT_TYPE_INVALID',
      target: 'fileType',
      message: 'tableDesign documents require fileType db and its native source validation.',
    });
  }
  if (isDocumentArtifact(artifact.fileType)) {
    if (
      artifact.moduleId !== undefined &&
      (typeof artifact.moduleId !== 'string' || !normalizeString(artifact.moduleId))
    ) {
      issues.push({
        artifactIndex,
        severity: 'error',
        code: 'ARTIFACT_MODULE_INVALID',
        target: 'moduleId',
        message: 'Document moduleId must be a non-blank string when supplied.',
      });
    }
    const docType = artifact.docType ?? defaultDocumentType(artifact.fileType);
    if (
      !docType ||
      ['workspace', 'testStats'].includes(docType) ||
      (artifact.fileType === 'md' && docType !== 'requirement' && docType !== 'plan') ||
      (artifact.fileType === 'db' && docType !== 'tableDesign') ||
      (artifact.fileType === 'ontology' && docType !== 'ontology') ||
      (docType === 'plan' && artifact.fileType !== 'md')
    ) {
      issues.push({
        artifactIndex,
        severity: 'error',
        code: 'ARTIFACT_DOCUMENT_TYPE_INVALID',
        target: '/docType',
        message: '普通文档必须有匹配的 docType，系统单例不能进入文件树。',
      });
    }
    if (!(artifact.name || artifact.path))
      issues.push({
        artifactIndex,
        severity: 'error',
        code: 'ARTIFACT_NAME_REQUIRED',
        target: '/name',
        message: '文档必须提供名称或路径。',
      });
    if (
      artifact.fileType === 'md' ? typeof artifact.source !== 'string' : !isRecord(artifact.content)
    ) {
      issues.push({
        artifactIndex,
        severity: 'error',
        code: 'ARTIFACT_DOCUMENT_BODY_INVALID',
        target: artifact.fileType === 'md' ? '/source' : '/content',
        message: 'Markdown 使用 source，JSON 文档使用 content。',
      });
    }
    if (artifact.fileType === 'db') {
      issues.push(
        ...collectTableDesignStructureIssues(artifact.content).map((issue) => ({
          artifactIndex,
          severity: 'error' as const,
          ...issue,
        })),
      );
    }
    return issues;
  }
  if (artifact.fileType === REACT_PAGE_FILE_TYPE) {
    if (!REACT_PAGE_CODE_USE_CASES.has(artifact.codePageUseCase as ReactPageCodeUseCase)) {
      issues.push({
        artifactIndex,
        severity: 'error',
        code: 'ARTIFACT_CODE_PAGE_USE_CASE_REQUIRED',
        target: '/codePageUseCase',
        message:
          'react-page requires codePageUseCase: explicit-user-confirmed or json-impractical.',
      });
    }
    if (!normalizeString(artifact.name) && !nameFromPath(artifact.path)) {
      issues.push({
        artifactIndex,
        severity: 'error',
        code: 'ARTIFACT_NAME_REQUIRED',
        target: '/name',
        message: 'react-page artifact name or path is required.',
      });
    }
    if (typeof artifact.source !== 'string' || !artifact.source.trim()) {
      issues.push({
        artifactIndex,
        severity: 'error',
        code: 'ARTIFACT_SOURCE_REQUIRED',
        target: '/source',
        message: 'react-page source must be a non-empty TSX string.',
      });
      return issues;
    }
    for (const message of validateReactPageProject(artifact.source, artifact.modules)) {
      issues.push({ artifactIndex, severity: 'error', message });
    }
    return issues;
  }
  if (!isRecord(artifact.content)) {
    issues.push({
      artifactIndex,
      severity: 'error',
      code: 'ARTIFACT_CONTENT_INVALID',
      target: '/content',
      message: 'content must be a JSON object.',
    });
    return issues;
  }
  const id = artifactIdFromContent(artifact);
  const name = artifactNameFromContent(artifact) ?? artifact.name;
  if (!id && !artifact.fileId) {
    issues.push({
      artifactIndex,
      severity: 'error',
      code: 'ARTIFACT_ID_REQUIRED',
      target: '/content/id',
      message: 'artifact content.id or fileId is required.',
    });
  }
  if (!name) {
    issues.push({
      artifactIndex,
      severity: 'error',
      code: 'ARTIFACT_NAME_REQUIRED',
      target: '/content/name',
      message: 'artifact name or content.name is required.',
    });
  }
  if (artifact.fileType === 'api' && artifact.content.type !== 'api-gateway') {
    issues.push({
      artifactIndex,
      severity: 'error',
      code: 'ARTIFACT_API_TYPE_INVALID',
      target: '/content/type',
      message: 'api artifact content.type must be api-gateway.',
    });
  }
  if (artifact.fileType === 'flow' && !isFlowDocumentSchema(artifact.content)) {
    issues.push({
      artifactIndex,
      severity: 'error',
      code: 'ARTIFACT_FLOW_TYPE_INVALID',
      target: '/content/type',
      message: 'flow artifact must be a workflow-flow document.',
    });
  }
  if (artifact.fileType === 'flow' && isFlowDocumentSchema(artifact.content)) {
    issues.push(
      ...collectWorkflowFlowSaveIssues(artifact.content).map((issue) => ({
        artifactIndex,
        severity: 'error' as const,
        code: issue.code,
        target: issue.pointer,
        message: issue.message,
      })),
    );
    issues.push(
      ...collectFlowTopologyIssues(artifact.content).map((issue) => ({
        artifactIndex,
        severity: 'error' as const,
        code: issue.code,
        target: `nodes.${issue.nodeId}`,
        message: issue.message,
      })),
    );
  }

  if (
    (artifact.fileType === 'page' || artifact.fileType === 'mobile') &&
    !isRecord(artifact.content.body) &&
    !Array.isArray(artifact.content.body)
  ) {
    issues.push({
      artifactIndex,
      severity: 'error',
      code: 'ARTIFACT_PAGE_BODY_REQUIRED',
      target: '/content/body',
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
        ...(issue.target === undefined ? {} : { target: issue.target }),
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
        ...(issue.target === undefined ? {} : { target: issue.target }),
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
  const preModuleId = firstString(value, ['preModuleId']);
  const moduleType = firstString(value, ['moduleType']);
  const orderInd = firstNumber(value, ['orderInd']);
  const topUnit = firstString(value, ['topUnit']);
  return {
    moduleId,
    applicationId,
    moduleName,
    ...(preModuleId === undefined ? {} : { preModuleId }),
    ...(moduleType === undefined ? {} : { moduleType }),
    ...(orderInd === undefined ? {} : { orderInd }),
    ...(topUnit === undefined ? {} : { topUnit }),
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
  const routeUrl = firstString(value, ['routeUrl']);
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
    ...(routeUrl === undefined ? {} : { routeUrl }),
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
): string | undefined {
  return normalizeArtifactDisplayPath(artifact.input.path)?.path;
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
    return typeof artifact.content.name === 'string' && artifact.content.name.trim()
      ? artifact.content.name
      : undefined;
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

function normalizeSharedFileTreeManifestState(
  value: unknown,
  applicationId: string,
): Omit<SharedFileTreeStorageState, 'projectGeneration'> {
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
  const updatedBy = firstString(raw, ['updatedBy']);
  return {
    exists: true,
    manifest: {
      version: 1,
      applicationId: firstString(raw, ['applicationId']) ?? applicationId,
      updatedAt: firstString(raw, ['updatedAt']) ?? new Date().toISOString(),
      ...(updatedBy === undefined ? {} : { updatedBy }),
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
  if (isDocumentArtifact(fileType) && (!docType || ['workspace', 'testStats'].includes(docType))) {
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

/** Workspace location is independent of the authored business title. */
function resolveArtifactPathInfo(
  artifact: StagedArtifact,
  existing?: SharedFileTreeFileNode,
  nodes: SharedFileTreeNode[] = [],
): { directories: string[]; fileName: string } {
  const explicitPath = artifact.input.path ?? artifact.path;
  if (explicitPath === undefined) {
    const directories = new Map(
      nodes
        .filter((node): node is SharedFileTreeDirectoryNode => node.type === 'directory')
        .map((node) => [node.id, node]),
    );
    return {
      directories: existing ? directoryNamesFor(existing.parentId, directories) : [],
      fileName: existing?.name ?? artifact.name,
    };
  }
  const rawPath = explicitPath.replace(/\\/g, '/');
  if (
    rawPath.endsWith('/') ||
    rawPath.split('/').some((part) => part === '.' || part === '..' || part.includes('\0'))
  )
    throw new Error(
      'ARTIFACT_PATH_INVALID: Supply an exact file path without traversal or a trailing slash.',
    );
  const normalizedPath = normalizeArtifactDisplayPath(rawPath)?.path;
  if (!normalizedPath) throw new Error('ARTIFACT_PATH_INVALID: File path is empty.');
  const parts = normalizedPath.split('/');
  const leaf = parts.at(-1)!;
  const extension = artifactFileName('', artifact.input.fileType);
  if (!leaf.endsWith(extension))
    throw new Error(`ARTIFACT_PATH_INVALID: File path must end with ${extension}.`);
  const fileName = leaf.slice(0, -extension.length);
  if (!fileName.trim() || !isValidFileOperationName(fileName))
    throw new Error('ARTIFACT_PATH_INVALID: File name is empty or invalid.');
  if (existing) {
    const currentPath = normalizeArtifactDisplayPath(buildSharedNodePath(existing, nodes))?.path;
    if (currentPath !== normalizedPath)
      throw new Error(
        'ARTIFACT_PATH_CONFLICT: The path does not identify this saved file. Use an explicit file move or rename first.',
      );
  }
  return { directories: parts.slice(0, -1), fileName };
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

function stageSummary(
  item: StagedArtifact,
  artifactIndex: number,
): LocodeStageResult['artifacts'][number] {
  return {
    artifactIndex,
    fileType: item.input.fileType,
    fileId: item.fileId,
    name: item.name,
    ...(item.moduleId === undefined ? {} : { moduleId: item.moduleId }),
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
  workspaceRevision: string | undefined,
  options: LocodeFileTreeInput & { offset: number; limit: number },
): LocodeFileTreeResult {
  const flatNodes = nodes.map((node) => sharedNodeToFileTreeNode(node, nodes));
  const prefix =
    '/' + (options.pathPrefix ?? '').replaceAll('\\', '/').split('/').filter(Boolean).join('/');
  const selected = flatNodes.filter(
    (node) => prefix === '/' || node.path === prefix || node.path.startsWith(prefix + '/'),
  );
  // Stable identity order makes every node available exactly once in one revision.
  selected.sort((left, right) => left.id.localeCompare(right.id));
  const page = selected.slice(options.offset, options.offset + options.limit);
  const nextOffset = options.offset + page.length;
  return {
    application,
    nodes: page,
    nodePage: {
      total: flatNodes.length,
      matched: selected.length,
      offset: options.offset,
      limit: options.limit,
      returned: page.length,
      hasMore: nextOffset < selected.length,
      nextOffset: nextOffset < selected.length ? nextOffset : null,
    },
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

  const newName = normalizeString(operation.newName);
  const copiedNodes = copySharedNodeSubtree(nodes, source, targetParentId, {
    now: options.now,
    plannedIds: options.plannedIds,
    ...(newName === undefined ? {} : { newName }),
  });
  const createdNodes = copiedNodes.map((copiedNode) => {
    const { sourceId, ...node } = copiedNode;
    void sourceId;
    return node;
  });
  const copiedRoot = createdNodes[0];
  if (!copiedRoot) throw new Error('Copy operation did not produce a root node.');
  const nextNodes = applyAfterNodePlacement(
    [...nodes, ...createdNodes],
    copiedRoot.id,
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
      newName: copiedRoot.name,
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
  const visited = new Set<string>();
  let cursor = candidateId;
  while (cursor) {
    if (visited.has(cursor) || visited.size >= nodes.length)
      throw new Error('WORKSPACE_TREE_INVALID: Workspace directory parents contain a cycle.');
    visited.add(cursor);
    if (cursor === sourceId) return true;
    cursor = nodes.find((node) => node.id === cursor)?.parentId ?? null;
  }
  return false;
}

function collectSharedSubtree(nodes: SharedFileTreeNode[], rootId: string): SharedFileTreeNode[] {
  const result: SharedFileTreeNode[] = [];
  const visited = new Set<string>();
  const pending = [rootId];
  while (pending.length) {
    const nodeId = pending.pop()!;
    const node = nodes.find((item) => item.id === nodeId);
    if (!node) continue;
    if (visited.has(nodeId) || visited.size >= nodes.length)
      throw new Error(
        'WORKSPACE_TREE_INVALID: Workspace subtree contains a cycle or duplicate ID.',
      );
    visited.add(nodeId);
    result.push(node);
    const children = nodes.filter((item) => item.parentId === nodeId);
    for (let index = children.length - 1; index >= 0; index--) pending.push(children[index]!.id);
  }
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
  read: { content?: Record<string, unknown>; source?: string; modules?: Record<string, string> },
  fileType: LocodeArtifactType,
  id: string,
  name: string,
): Pick<LocodeArtifactInput, 'content' | 'source' | 'modules' | 'codePageUseCase'> {
  if (fileType === 'md') return { source: read.source ?? '' };
  if (isDocumentArtifact(fileType)) return { content: structuredClone(read.content ?? {}) };
  if (fileType === REACT_PAGE_FILE_TYPE) {
    return {
      source: read.source ?? '',
      modules: structuredClone(read.modules ?? {}),
      content: structuredClone(read.content ?? {}),
      codePageUseCase: 'explicit-user-confirmed',
    };
  }
  const content = read.content ?? {};
  const next = JSON.parse(JSON.stringify(content)) as Record<string, unknown>;
  next.id = id;
  next.name = name;
  if (fileType === 'flow') {
    return { content: rekeyWorkflowFlowIntent(content, { id, name }) };
  }
  return { content: next };
}

/** Revalidate the frozen bytes that will actually be sent, including pre-upgrade stages. */
function assertFrozenFlowTopology(
  request: Record<string, unknown>,
  artifacts: StagedArtifact[],
): void {
  for (const operation of (Array.isArray(request.operations) ? request.operations : []).filter(
    isRecord,
  )) {
    if (operation.kind !== 'upsert' || operation.fileType !== 'flow') continue;
    const draft = isRecord(operation.draft) ? operation.draft : {};
    const document = backendFormatToFlowDocument(
      draft.flowJsonDesc,
      String(draft.flowCode ?? ''),
      String(draft.flowName ?? ''),
    );
    bindWorkflowFlowSaveIntent(document, {
      id: String(draft.flowCode ?? ''),
      ...(typeof draft.moduleId === 'string' ? { moduleId: draft.moduleId } : {}),
    });
    const issues = collectFlowTopologyIssues(document);
    if (issues.length)
      throw new Error(issues.map((issue) => `${issue.code}: ${issue.message}`).join('; '));
    const source = artifacts.find((artifact) => artifact.fileId === document.id);
    const layoutIssues = collectFlowLayoutValidationIssues(
      { fileType: 'flow', content: document },
      0,
      source?.operation !== 'update',
    ).filter((issue) => issue.severity === 'error');
    if (layoutIssues.length)
      throw new Error(layoutIssues.map((issue) => `${issue.code}: ${issue.message}`).join('; '));
  }
}

/** Geometry never moves a document while validating, staging or replaying a frozen request. */
function collectFlowLayoutValidationIssues(
  artifact: LocodeArtifactInput,
  artifactIndex: number,
  isNew: boolean,
): LocodeArtifactValidationIssue[] {
  if (artifact.fileType !== 'flow' || !isFlowDocumentSchema(artifact.content)) return [];
  if (
    artifact.content.nodes.some(
      (node) => !isRecord(node) || !Number.isFinite(node.x) || !Number.isFinite(node.y),
    )
  ) {
    return [
      {
        artifactIndex,
        code: 'FLOW_LAYOUT_INVALID_COORDINATE',
        severity: isNew ? 'error' : 'warning',
        target: 'nodes',
        message: '节点坐标必须是有限数值；新流程请先调用 flow_layout。',
      },
    ];
  }
  const quality = inspectWorkflowLayout({
    ...artifact.content,
    edges: artifact.content.edges.filter(isRecord).map((edge) => ({
      ...edge,
      layout: normalizeWorkflowEdgeLayout(edge.layout),
    })),
  } as unknown as Parameters<typeof inspectWorkflowLayout>[0]);
  return quality.issues.map((issue) => ({
    artifactIndex,
    code: issue.code,
    severity:
      isNew &&
      [
        'FLOW_LAYOUT_NODE_OVERLAP',
        'FLOW_LAYOUT_EDGE_NODE_HIT',
        'FLOW_LAYOUT_UNROUTED_EDGE',
        'FLOW_LAYOUT_INVALID_ROUTE',
        'FLOW_LAYOUT_INVALID_ELEMENT_METADATA',
      ].includes(issue.code)
        ? 'error'
        : 'warning',
    target: issue.nodeIds.length
      ? `nodes.${issue.nodeIds.join(',')}`
      : `edges.${issue.edgeIds.join(',')}`,
    message: `${issue.message}${isNew ? ' 请先调用 flow_layout 并检查布局。' : ' 已有草稿保留当前位置；可显式执行自动布局。'}`,
  }));
}
