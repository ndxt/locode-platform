import { SpecialtyTools } from './specialtyTools.js';
import { LocodeArtifactService, type LocodeArtifactServiceOptions } from './artifactService.js';
import {
  LocodeBackendClient,
  resolveLocodeAuthCredential,
  resolveLocodeAuthFromEnv,
  type LocodeBackendClientOptions,
  resolveLocodeFetch,
} from './client.js';
import {
  LOCODE_APPLICATION_LIST_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_ID_GENERATE_TOOL_NAME,
  LOCODE_FLOW_LAYOUT_TOOL_NAME,
  LOCODE_FLOW_BUILD_APPROVAL_FRAGMENT_TOOL_NAME,
  LOCODE_SKILL_LIST_TOOL_NAME,
  LOCODE_SKILL_READ_TOOL_NAME,
  resolveLegacyLocodeToolName,
  resolveLocodeToolWireName,
} from './toolDefinitions.js';
import {
  executeLocodeArtifactTool,
  executeLocodeArtifactToolWithActivity,
  type LocodeSkillToolProvider,
  type LocodeToolHostContext,
} from './toolHandlers.js';
import type { LocodeToolExecutionResult } from './activity.js';
import { FileStageRepository } from './fileStageRepository.js';
import { createLocodeResearchSourceServiceFromEnv } from './researchSourceService.js';
import { MemoryStageRepository, type StageRepository } from './stageRepository.js';
import {
  getLocodeSkillsBundleVersion,
  listLocodeSkills,
  readLocodeSkillFile,
} from './skillAssets.js';
import {
  createId,
  extractList,
  firstNumber,
  firstString,
  isRecord,
  normalizeString,
} from './utils.js';

const DEFAULT_APPLICATION_CACHE_TTL_MS = 5 * 60 * 1000;
const APPLICATION_PAGE_SIZE = 100;
const MAX_APPLICATION_PAGES = 100;
function createFileSystemSkillProvider(): LocodeSkillToolProvider {
  return {
    list: listLocodeSkills,
    read: readLocodeSkillFile,
    bundleVersion: getLocodeSkillsBundleVersion,
  };
}

export interface LocodeApplicationSummary {
  applicationId: string;
  appName?: string;
  topUnit?: string;
  tenantName?: string;
}

export interface LocodeApplicationListIssue {
  topUnit?: string;
  message: string;
}

export interface LocodeApplicationListResult {
  applications: LocodeApplicationSummary[];
  total: number;
  issues: LocodeApplicationListIssue[];
  defaultApplicationId?: string;
}

export interface LocodeMultiApplicationRuntimeOptions extends LocodeBackendClientOptions {
  defaultApplicationId?: string;
  applicationCacheTtlMs?: number;
  client?: LocodeBackendClient;
  mcpClientName?: string;
  mcpStatusUrl?: string;
  mcpStatusScope?: string;
  mcpStatusToken?: string;
  stageRepository?: StageRepository;
  researchSourceFactory?: LocodeArtifactServiceOptions['researchSourceFactory'];
}

interface CachedApplicationList {
  result: LocodeApplicationListResult;
  fetchedAt: number;
}

export class LocodeMultiApplicationRuntime {
  private readonly client: LocodeBackendClient;
  readonly specialtyTools: SpecialtyTools;
  private readonly fetchImpl: typeof fetch;
  private readonly defaultApplicationId?: string;
  private readonly applicationCacheTtlMs: number;
  private readonly mcpClientId = createId('mcp-client');
  private readonly mcpClientName: string;
  private readonly mcpStatusUrl?: string;
  private readonly mcpStatusScope?: string;
  private readonly mcpStatusToken?: string;
  private readonly serviceOptions: LocodeBackendClientOptions;
  private readonly services = new Map<string, LocodeArtifactService>();
  private readonly stageRepository: StageRepository;
  private readonly validationService: LocodeArtifactService;
  private readonly fallbackSkillProvider = createFileSystemSkillProvider();
  private applicationCache?: CachedApplicationList;
  private applicationListRequest?: Promise<LocodeApplicationListResult>;

  constructor(private readonly options: LocodeMultiApplicationRuntimeOptions = {}) {
    this.client = options.client ?? new LocodeBackendClient(options);
    this.specialtyTools = new SpecialtyTools(this.client);
    this.fetchImpl = resolveLocodeFetch(options.fetchImpl);
    this.defaultApplicationId = normalizeString(options.defaultApplicationId);
    this.applicationCacheTtlMs = normalizeCacheTtl(options.applicationCacheTtlMs);
    this.mcpClientName = normalizeString(options.mcpClientName) ?? 'MCP client';
    this.mcpStatusUrl = normalizeString(options.mcpStatusUrl);
    this.mcpStatusScope = normalizeString(options.mcpStatusScope);
    this.mcpStatusToken = normalizeString(options.mcpStatusToken);
    this.stageRepository = options.stageRepository ?? new MemoryStageRepository();
    void this.stageRepository.cleanup();
    const auth = resolveLocodeAuthCredential(options);
    this.serviceOptions = {
      ...(normalizeString(options.baseUrl) ? { baseUrl: normalizeString(options.baseUrl) } : {}),
      ...(normalizeString(options.apiPrefix)
        ? { apiPrefix: normalizeString(options.apiPrefix) }
        : {}),
      ...(auth ? { auth } : {}),
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
      ...(options.credentials ? { credentials: options.credentials } : {}),
      ...(options.debug ? { debug: options.debug } : {}),
    };
    this.validationService = new LocodeArtifactService({
      ...this.serviceOptions,
      applicationId: '__validation__',
      client: this.client,
      mcpClientId: this.mcpClientId,
      mcpClientName: this.mcpClientName,
      stageRepository: this.stageRepository,
    });
  }

  async listApplications(refresh = false): Promise<LocodeApplicationListResult> {
    return await this.loadApplications(refresh, true);
  }

  async cleanupStages(): Promise<void> {
    await this.stageRepository.cleanup();
  }

  private async loadApplications(
    refresh: boolean,
    reportRefreshStatus: boolean,
  ): Promise<LocodeApplicationListResult> {
    const now = Date.now();
    if (
      !refresh &&
      this.applicationCache &&
      now - this.applicationCache.fetchedAt < this.applicationCacheTtlMs
    ) {
      return cloneApplicationListResult(this.applicationCache.result);
    }
    if (!refresh && this.applicationListRequest) {
      const result = await this.applicationListRequest;
      if (reportRefreshStatus) {
        await this.postBatchStatus(
          result.applications.map((application) => application.applicationId),
        );
      }
      return cloneApplicationListResult(result);
    }

    const request = this.discoverApplications();
    this.applicationListRequest = request;
    try {
      const result = await request;
      this.applicationCache = { result, fetchedAt: Date.now() };
      if (reportRefreshStatus) {
        await this.postBatchStatus(
          result.applications.map((application) => application.applicationId),
        );
      }
      return cloneApplicationListResult(result);
    } finally {
      if (this.applicationListRequest === request) this.applicationListRequest = undefined;
    }
  }

  async executeTool(
    name: string,
    input: unknown,
    skillProvider?: LocodeSkillToolProvider,
    hostContext?: LocodeToolHostContext,
  ): Promise<unknown> {
    return (await this.executeToolWithActivity(name, input, skillProvider, hostContext)).result;
  }

  async executeToolWithActivity(
    name: string,
    input: unknown,
    skillProvider?: LocodeSkillToolProvider,
    hostContext?: LocodeToolHostContext,
  ): Promise<LocodeToolExecutionResult> {
    skillProvider ??= this.fallbackSkillProvider;
    const wireName = resolveLocodeToolWireName(name);
    name = resolveLegacyLocodeToolName(name);
    if (name === LOCODE_APPLICATION_LIST_TOOL_NAME) {
      return { result: await this.listApplications(isRecord(input) && input.refresh === true) };
    }
    if (
      (name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME ||
        name === LOCODE_SKILL_LIST_TOOL_NAME ||
        name === LOCODE_SKILL_READ_TOOL_NAME ||
        name === LOCODE_ID_GENERATE_TOOL_NAME ||
        name === LOCODE_FLOW_LAYOUT_TOOL_NAME ||
        name === LOCODE_FLOW_BUILD_APPROVAL_FRAGMENT_TOOL_NAME) &&
      !readApplicationId(input)
    ) {
      return {
        result: await executeLocodeArtifactTool(this.validationService, name, input, skillProvider),
      };
    }
    const stageId = readStageId(input);
    const stageRecord = stageId ? await this.stageRepository.get(stageId) : undefined;
    const stageOwner = stageRecord?.applicationId;
    const requestedApplicationId = readApplicationId(input);
    if (stageOwner && requestedApplicationId && requestedApplicationId !== stageOwner) {
      throw new Error(
        `Stage ${stageId} belongs to application ${stageOwner}, not ${requestedApplicationId}.`,
      );
    }
    const applicationId = await this.resolveApplicationId(
      stageOwner ?? requestedApplicationId ?? this.defaultApplicationId,
      Boolean(stageOwner),
    );
    const service = this.getService(applicationId);
    await service.recordMcpHeartbeat({ source: 'stdio', lastToolName: wireName });
    const execution = await executeLocodeArtifactToolWithActivity(
      service,
      name,
      input,
      skillProvider,
      hostContext,
    );
    return { ...execution, result: annotateApplicationResult(execution.result, applicationId) };
  }

  async recordConnectionHeartbeat(): Promise<void> {
    let applicationIds: string[] = [];
    try {
      const result = await this.loadApplications(false, false);
      applicationIds = result.applications.map((application) => application.applicationId);
    } catch {
      if (this.defaultApplicationId) applicationIds = [this.defaultApplicationId];
    }
    await this.postBatchStatus(applicationIds);
  }

  private async resolveApplicationId(
    applicationId: string | undefined,
    stageAlreadyValidated: boolean,
  ): Promise<string> {
    const normalized = normalizeString(applicationId);
    if (!normalized) {
      throw new Error(
        'applicationId is required. Call application_list, then pass the target applicationId explicitly.',
      );
    }
    if (stageAlreadyValidated) return normalized;

    let cached: LocodeApplicationListResult;
    try {
      cached = await this.listApplications(false);
    } catch (error) {
      if (this.services.has(normalized) || this.defaultApplicationId === normalized) {
        return normalized;
      }
      throw new Error(
        `Unable to verify application ${normalized} because the participating application directory could not be refreshed: ${errorToMessage(error)}`,
        { cause: error },
      );
    }
    if (cached.applications.some((application) => application.applicationId === normalized)) {
      return normalized;
    }
    const canUseKnownTarget =
      this.services.has(normalized) || this.defaultApplicationId === normalized;
    let refreshed: LocodeApplicationListResult;
    try {
      refreshed = await this.listApplications(true);
    } catch (error) {
      if (canUseKnownTarget) return normalized;
      throw new Error(
        `Unable to verify application ${normalized} because the participating application directory could not be refreshed: ${errorToMessage(error)}`,
        { cause: error },
      );
    }
    if (refreshed.applications.some((application) => application.applicationId === normalized)) {
      return normalized;
    }
    if (refreshed.issues.length > 0 && canUseKnownTarget) return normalized;
    const issueSuffix = refreshed.issues.length
      ? ` Discovery issues: ${refreshed.issues.map((issue) => issue.message).join('; ')}`
      : '';
    throw new Error(
      `Application ${normalized} is not in the authenticated user's participating application list.${issueSuffix}`,
    );
  }

  private getService(applicationId: string): LocodeArtifactService {
    const existing = this.services.get(applicationId);
    if (existing) return existing;
    const serviceOptions: LocodeArtifactServiceOptions = {
      ...this.serviceOptions,
      applicationId,
      client: this.client,
      mcpClientId: this.mcpClientId,
      mcpClientName: this.mcpClientName,
      ...(this.mcpStatusUrl ? { mcpStatusUrl: this.mcpStatusUrl } : {}),
      ...(this.mcpStatusScope ? { mcpStatusScope: this.mcpStatusScope } : {}),
      ...(this.mcpStatusToken ? { mcpStatusToken: this.mcpStatusToken } : {}),
      stageRepository: this.stageRepository,
      ...(this.options.researchSourceFactory
        ? { researchSourceFactory: this.options.researchSourceFactory }
        : {}),
    };
    const service = new LocodeArtifactService(serviceOptions);
    this.services.set(applicationId, service);
    return service;
  }

  private async discoverApplications(): Promise<LocodeApplicationListResult> {
    const tenantPayload = await this.client.request<unknown>('/sys/auth/userTenants');
    const tenants: Array<{ topUnit: string; tenantName?: string }> = [];
    for (const tenantValue of extractList<unknown>(tenantPayload)) {
      if (!isRecord(tenantValue)) continue;
      const topUnit = firstString(tenantValue, ['topUnit', 'unitCode']);
      if (!topUnit || topUnit === 'system') continue;
      const tenantName = firstString(tenantValue, [
        'tenantName',
        'topUnitName',
        'unitName',
        'name',
      ]);
      tenants.push({ topUnit, ...(tenantName ? { tenantName } : {}) });
    }

    const applications = new Map<string, LocodeApplicationSummary>();
    const issues: LocodeApplicationListIssue[] = [];
    await Promise.all(
      tenants.map(async (tenant) => {
        try {
          const rows = await this.listTenantApplications(tenant.topUnit);
          for (const row of rows) {
            const application = normalizeApplication(row, tenant);
            if (application) applications.set(application.applicationId, application);
          }
        } catch (error) {
          issues.push({ topUnit: tenant.topUnit, message: errorToMessage(error) });
        }
      }),
    );

    const sorted = Array.from(applications.values()).sort((left, right) =>
      `${left.tenantName ?? left.topUnit ?? ''}\u0000${left.appName ?? ''}\u0000${left.applicationId}`.localeCompare(
        `${right.tenantName ?? right.topUnit ?? ''}\u0000${right.appName ?? ''}\u0000${right.applicationId}`,
      ),
    );
    issues.sort((left, right) =>
      `${left.topUnit ?? ''}\u0000${left.message}`.localeCompare(
        `${right.topUnit ?? ''}\u0000${right.message}`,
      ),
    );
    return {
      applications: sorted,
      total: sorted.length,
      issues,
      ...(this.defaultApplicationId ? { defaultApplicationId: this.defaultApplicationId } : {}),
    };
  }

  private async listTenantApplications(topUnit: string): Promise<unknown[]> {
    const rows: unknown[] = [];
    for (let pageNo = 1; pageNo <= MAX_APPLICATION_PAGES; pageNo += 1) {
      const payload = await this.client.request<unknown>('/app/info', {
        query: { topUnit, involved: true, pageNo, pageSize: APPLICATION_PAGE_SIZE },
      });
      const pageRows = extractList<unknown>(payload);
      rows.push(...pageRows);
      const pageDesc =
        isRecord(payload) && isRecord(payload.pageDesc) ? payload.pageDesc : undefined;
      const total = firstNumber(pageDesc, [
        'totalRows',
        'totalCount',
        'total',
        'recordCount',
        'rowsCount',
      ]);
      if (pageRows.length === 0) break;
      if (total !== undefined && rows.length >= total) break;
      if (total === undefined && pageRows.length < APPLICATION_PAGE_SIZE) break;
    }
    return rows;
  }

  private async postBatchStatus(applicationIds: string[]): Promise<void> {
    if (!this.mcpStatusUrl || !this.mcpStatusScope) return;
    const normalizedIds = Array.from(
      new Set(
        applicationIds.map((applicationId) => normalizeString(applicationId)).filter(Boolean),
      ),
    ) as string[];
    if (normalizedIds.length === 0) return;
    const now = new Date().toISOString();
    try {
      await this.fetchImpl(this.mcpStatusUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(1_500),
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(this.mcpStatusToken ? { Authorization: `Bearer ${this.mcpStatusToken}` } : {}),
        },
        body: JSON.stringify({
          applicationIds: normalizedIds,
          statusScope: this.mcpStatusScope,
          clientId: this.mcpClientId,
          clientName: this.mcpClientName,
          source: 'stdio',
          connected: true,
          active: false,
          lastSeenAt: now,
        }),
      });
    } catch {
      // Realtime connection status is best effort and must never block MCP tools.
    }
  }
}

export function createLocodeMultiApplicationRuntimeFromEnv(
  env = process.env,
): LocodeMultiApplicationRuntime {
  const auth = resolveLocodeAuthFromEnv(env);
  return new LocodeMultiApplicationRuntime({
    researchSourceFactory: (scope) => createLocodeResearchSourceServiceFromEnv(scope, {}, env),
    ...(normalizeString(env.LOCODE_APPLICATION_ID)
      ? { defaultApplicationId: normalizeString(env.LOCODE_APPLICATION_ID) }
      : {}),
    ...(normalizeString(env.LOCODE_BASE_URL)
      ? { baseUrl: normalizeString(env.LOCODE_BASE_URL) }
      : {}),
    ...(normalizeString(env.LOCODE_API_PREFIX)
      ? { apiPrefix: normalizeString(env.LOCODE_API_PREFIX) }
      : {}),
    ...(auth ? { auth } : {}),
    ...(normalizeString(env.LOCODE_MCP_CLIENT_NAME)
      ? { mcpClientName: normalizeString(env.LOCODE_MCP_CLIENT_NAME) }
      : {}),
    ...(normalizeString(env.LOCODE_MCP_STATUS_URL)
      ? { mcpStatusUrl: normalizeString(env.LOCODE_MCP_STATUS_URL) }
      : {}),
    ...(normalizeString(env.LOCODE_MCP_STATUS_SCOPE)
      ? { mcpStatusScope: normalizeString(env.LOCODE_MCP_STATUS_SCOPE) }
      : {}),
    ...(normalizeString(env.LOCODE_MCP_STATUS_TOKEN)
      ? { mcpStatusToken: normalizeString(env.LOCODE_MCP_STATUS_TOKEN) }
      : {}),
    stageRepository: new FileStageRepository(normalizeString(env.LOCODE_MCP_STATE_DIR)),
    debug: {
      enabled: isTruthyEnv(env.LOCODE_MCP_DEBUG),
      ...(normalizeString(env.LOCODE_MCP_LOG_FILE)
        ? { logFile: normalizeString(env.LOCODE_MCP_LOG_FILE) }
        : {}),
    },
  });
}

function normalizeApplication(
  value: unknown,
  tenant: { topUnit: string; tenantName?: string },
): LocodeApplicationSummary | undefined {
  if (!isRecord(value)) return undefined;
  const applicationId = firstString(value, ['applicationId']);
  if (!applicationId) return undefined;
  const appName = firstString(value, ['appName']);
  const topUnit = firstString(value, ['topUnit']) ?? tenant.topUnit;
  const tenantName =
    firstString(value, ['tenantName', 'topUnitName', 'unitName']) ?? tenant.tenantName;
  return {
    applicationId,
    ...(appName ? { appName } : {}),
    ...(topUnit ? { topUnit } : {}),
    ...(tenantName ? { tenantName } : {}),
  };
}

function readApplicationId(input: unknown): string | undefined {
  return isRecord(input) ? normalizeString(input.applicationId) : undefined;
}

function readStageId(input: unknown): string | undefined {
  return isRecord(input) ? normalizeString(input.stageId) : undefined;
}

function annotateApplicationResult(result: unknown, applicationId: string): unknown {
  return isRecord(result) ? { ...result, applicationId } : { applicationId, result };
}

function cloneApplicationListResult(
  result: LocodeApplicationListResult,
): LocodeApplicationListResult {
  return {
    ...result,
    applications: result.applications.map((application) => ({ ...application })),
    issues: result.issues.map((issue) => ({ ...issue })),
  };
}

function normalizeCacheTtl(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : DEFAULT_APPLICATION_CACHE_TTL_MS;
}

function isTruthyEnv(value: string | undefined): boolean {
  return ['1', 'true', 'yes', 'on'].includes(value?.trim().toLowerCase() ?? '');
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
