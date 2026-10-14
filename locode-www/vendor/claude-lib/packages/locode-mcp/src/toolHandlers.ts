import type { LocodeArtifactService } from './artifactService.js';
import type { LocodeAcceptancePlanInput } from './acceptancePlan.js';
import { parseApprovalReadbackInput } from './approvalReadbackService.js';
import type { BatchProgress } from '@local/claude-code-agent-core/browser';
import { contextPage, projectApplicationContext, projectFileRead } from './contextProjection.js';
import { projectDatabaseContext } from './databaseContextProjection.js';
import type {
  LocodeApiTestCaseInput,
  LocodeArtifactInput,
  LocodeFileOperation,
  LocodeMenuOperation,
  LocodePageTestCaseContent,
  LocodePageTestCaseInput,
  LocodeDatabaseMetadataColumnUpdate,
  LocodeDictionaryEntryInput,
} from './types.js';
import {
  LOCODE_MODULE_CREATE_TOOL_NAME,
  LOCODE_PERMISSION_READ_CONTEXT_TOOL_NAME,
  LOCODE_PERMISSION_STAGE_TOOL_NAME,
  LOCODE_PERMISSION_COMMIT_TOOL_NAME,
  LOCODE_PROGRESS_READ_TOOL_NAME,
  LOCODE_PROGRESS_STAGE_TOOL_NAME,
  LOCODE_PROGRESS_REVIEW_TOOL_NAME,
  LOCODE_PROGRESS_VERIFY_TOOL_NAME,
  LOCODE_RESEARCH_EXTRACT_TOOL_NAME,
  LOCODE_RESEARCH_FETCH_TOOL_NAME,
  LOCODE_RESEARCH_SEARCH_TOOL_NAME,
  LOCODE_RESEARCH_READ_TOOL_NAME,
  LOCODE_APPLICATION_LIST_TOOL_NAME,
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME,
  LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_CONTEXT_GET_TOOL_NAME,
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
  LOCODE_DB_DELETE_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_LIST_RESOURCES_TOOL_NAME,
  LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME,
  LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
  LOCODE_DB_REVERT_TABLE_TOOL_NAME,
  LOCODE_DB_READ_CONTEXT_TOOL_NAME,
  LOCODE_DB_READ_TABLE_DATA_TOOL_NAME,
  LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
  LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME,
  LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME,
  LOCODE_DB_SYNC_METADATA_TOOL_NAME,
  LOCODE_DB_UPDATE_TABLE_ROWS_TOOL_NAME,
  LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
  LOCODE_DICTIONARY_LIST_TOOL_NAME,
  LOCODE_DICTIONARY_READ_TOOL_NAME,
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
  LOCODE_FILE_SEARCH_TOOL_NAME,
  LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
  LOCODE_FILE_OPERATION_STAGE_TOOL_NAME,
  LOCODE_FILE_OPERATION_VALIDATE_TOOL_NAME,
  LOCODE_FILE_READ_TOOL_NAME,
  LOCODE_FILE_TREE_LIST_TOOL_NAME,
  LOCODE_FLOW_GET_INSTANCE_GRAPH_TOOL_NAME,
  LOCODE_FLOW_VERIFY_APPROVAL_TOOL_NAME,
  LOCODE_FLOW_LAYOUT_TOOL_NAME,
  LOCODE_FLOW_LIST_INSTANCES_TOOL_NAME,
  LOCODE_FLOW_LIST_LOGS_TOOL_NAME,
  LOCODE_GATEWAY_RUN_TOOL_NAME,
  LOCODE_ID_GENERATE_TOOL_NAME,
  LOCODE_MENU_COMMIT_TOOL_NAME,
  LOCODE_MENU_LIST_TOOL_NAME,
  LOCODE_ONTOLOGY_DRIFT_TOOL_NAME,
  LOCODE_ONTOLOGY_FULL_TOOL_NAME,
  LOCODE_ONTOLOGY_NEIGHBORHOOD_TOOL_NAME,
  LOCODE_ONTOLOGY_SCHEMA_TOOL_NAME,
  LOCODE_ONTOLOGY_SCOPE_TOOL_NAME,
  LOCODE_ONTOLOGY_CANDIDATES_TOOL_NAME,
  LOCODE_ONTOLOGY_TRANSITION_DRAFT_TOOL_NAME,
  LOCODE_ONTOLOGY_APPROVAL_DRAFT_TOOL_NAME,
  LOCODE_ONTOLOGY_QUERY_DRAFT_TOOL_NAME,
  LOCODE_ONTOLOGY_SUMMARY_TOOL_NAME,
  LOCODE_ONTOLOGY_VALIDATE_TOOL_NAME,
  LOCODE_MENU_STAGE_TOOL_NAME,
  LOCODE_MENU_VALIDATE_TOOL_NAME,
  LOCODE_SKILL_LIST_TOOL_NAME,
  LOCODE_SKILL_READ_TOOL_NAME,
  LOCODE_API_READ_CONTRACT_CONTEXT_TOOL_NAME,
  LOCODE_API_SKELETON_TOOL_NAME,
  LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME,
  LOCODE_TEST_READ_API_TEST_CONTEXT_TOOL_NAME,
  LOCODE_TEST_READ_PAGE_TEST_CONTEXT_TOOL_NAME,
  LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_VALIDATE_API_STATIC_TOOL_NAME,
  LOCODE_TEST_VALIDATE_PAGE_STATIC_TOOL_NAME,
  resolveLegacyLocodeToolName,
} from './toolDefinitions.js';
import { isRecord } from './utils.js';
import { readReviewedApiMetadata } from './apiDocumentation.js';
import { validateLocodeToolInput } from './toolInputValidation.js';
import { sha256Hex } from './sha256.js';
import { sanitizeLocodeMcpOutput } from './outputSanitizer.js';
import { LocodeArtifactsRequiredError } from './artifactInputError.js';
import {
  createMcpWriteActivityContext,
  reportMcpActivityFailed,
  reportMcpPartialActivitySucceeded,
  reportMcpActivityStarted,
  reportMcpActivitySucceeded,
  resolveMcpPartialWriteDetails,
  type LocodeToolExecutionResult,
} from './activity.js';

export interface LocodeSkillToolProvider {
  list(): unknown[];
  read(name: string, path: string): string;
  readSkills?: Set<string>;
  recordRead?: (name: string) => void;
  nativeSkillsReady?: () => boolean | Promise<boolean>;
  bundleVersion?: () => string;
}

/** Supplied by the transport/runtime, never accepted in model tool arguments. */
export interface LocodeToolHostContext {
  sessionId: string;
  signal?: AbortSignal;
  /** Current host ledger; never deserialized from model tool arguments. */
  batchProgress?: BatchProgress;
}

export async function executeLocodeArtifactTool(
  service: LocodeArtifactService,
  name: string,
  input: unknown,
  skillProvider?: LocodeSkillToolProvider,
  hostContext?: LocodeToolHostContext,
): Promise<unknown> {
  // A pure transform returns caller-owned data exactly; sanitizing arbitrary business keys
  // here would silently remove fields (e.g. a variable named "token") before the next stage.
  if (resolveLegacyLocodeToolName(name) === LOCODE_FLOW_LAYOUT_TOOL_NAME)
    return await executeLocodeArtifactToolInternal(
      service,
      name,
      input,
      skillProvider,
      hostContext,
    );
  return sanitizeLocodeMcpOutput(
    await executeLocodeArtifactToolInternal(service, name, input, skillProvider, hostContext),
  );
}

export async function executeLocodeArtifactToolWithActivity(
  service: LocodeArtifactService,
  name: string,
  input: unknown,
  skillProvider?: LocodeSkillToolProvider,
  hostContext?: LocodeToolHostContext,
): Promise<LocodeToolExecutionResult> {
  if (
    resolveLegacyLocodeToolName(name) === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME ||
    resolveLegacyLocodeToolName(name) === LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME ||
    resolveLegacyLocodeToolName(name) === LOCODE_PERMISSION_COMMIT_TOOL_NAME
  ) {
    validateLocodeToolInput(name, input);
  }
  const activityContext = createMcpWriteActivityContext(service, name, input);
  if (activityContext) await reportMcpActivityStarted(service, activityContext);
  try {
    const result = await executeLocodeArtifactTool(
      service,
      name,
      input,
      skillProvider,
      hostContext,
    );
    if (
      activityContext &&
      resolveLegacyLocodeToolName(name) === LOCODE_PERMISSION_COMMIT_TOOL_NAME &&
      isRecord(result) &&
      result.status !== 'completed'
    ) {
      const activity = await reportMcpActivityFailed(
        service,
        activityContext,
        new Error(
          'Permission write outcome is uncertain; retain the original stage and read back.',
        ),
        name,
        input,
      );
      return { result, activity };
    }
    if (
      activityContext &&
      (resolveLegacyLocodeToolName(name) === LOCODE_DICTIONARY_CREATE_TOOL_NAME ||
        resolveLegacyLocodeToolName(name) === LOCODE_DICTIONARY_UPDATE_TOOL_NAME ||
        resolveLegacyLocodeToolName(name) === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME ||
        resolveLegacyLocodeToolName(name) === LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME) &&
      isRecord(result) &&
      result.ok === false
    ) {
      const firstIssue =
        Array.isArray(result.issues) && isRecord(result.issues[0]) ? result.issues[0] : undefined;
      const activity = await reportMcpActivityFailed(
        service,
        activityContext,
        typeof result.error === 'string'
          ? new Error(result.error)
          : typeof firstIssue?.message === 'string'
            ? new Error(firstIssue.message)
            : new Error('Locode write was not confirmed.'),
        name,
        input,
      );
      return { result, activity };
    }
    const activity = activityContext
      ? await reportMcpActivitySucceeded(service, activityContext, name, input, result)
      : undefined;
    return { result, ...(activity ? { activity } : {}) };
  } catch (error) {
    if (activityContext) {
      const partial = await resolveMcpPartialWriteDetails(service, name, input, error).catch(
        () => undefined,
      );
      if (partial) {
        await reportMcpPartialActivitySucceeded(service, activityContext, name, input, partial);
      }
      await reportMcpActivityFailed(service, activityContext, error, name, input, partial);
    }
    throw error;
  }
}

async function executeLocodeArtifactToolInternal(
  service: LocodeArtifactService,
  name: string,
  input: unknown,
  skillProvider?: LocodeSkillToolProvider,
  hostContext?: LocodeToolHostContext,
): Promise<unknown> {
  name = resolveLegacyLocodeToolName(name);
  if (name === LOCODE_FLOW_LAYOUT_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    const { layoutWorkflow } = await import('@shenbi/workflow-layout');
    return await layoutWorkflow(parsed.document as Parameters<typeof layoutWorkflow>[0], {
      ...(parsed.operation === 'optimize' ||
      parsed.operation === 'rearrange' ||
      parsed.operation === 'route'
        ? { operation: parsed.operation }
        : {}),
      ...(isRecord(parsed.scope)
        ? { scope: parsed.scope as NonNullable<Parameters<typeof layoutWorkflow>[1]>['scope'] }
        : {}),
      ...(parsed.manualRoutes === 'preserve' || parsed.manualRoutes === 'reset'
        ? { manualRoutes: parsed.manualRoutes }
        : {}),
      ...(parsed.direction === 'vertical' || parsed.direction === 'horizontal'
        ? { direction: parsed.direction }
        : {}),
      ...(Array.isArray(parsed.mainPathEdgeIds)
        ? { mainPathEdgeIds: parsed.mainPathEdgeIds as string[] }
        : {}),
    });
  }
  if (name === LOCODE_MODULE_CREATE_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    if (parsed.confirmWrite === true) {
      const gate = await validateRequiredSkillReadiness(['locode'], skillProvider, true);
      if (gate) return gate;
    }
    return await service.createBusinessModule({
      moduleId: parsed.moduleId as string,
      moduleName: parsed.moduleName as string,
      ...(typeof parsed.moduleDesc === 'string' ? { moduleDesc: parsed.moduleDesc } : {}),
      ...(typeof parsed.preModuleId === 'string' ? { preModuleId: parsed.preModuleId } : {}),
      confirmWrite: parsed.confirmWrite === true,
    });
  }
  if (name === LOCODE_SKILL_LIST_TOOL_NAME) {
    if (!skillProvider) throw new Error('Locode skill tools are unavailable in this runtime.');
    return {
      bundleVersion: skillProvider.bundleVersion?.(),
      nativeSkillsReady: skillProvider.nativeSkillsReady
        ? await skillProvider.nativeSkillsReady()
        : undefined,
      skills: skillProvider.list(),
    };
  }
  if (name === LOCODE_SKILL_READ_TOOL_NAME) {
    if (!skillProvider) throw new Error('Locode skill tools are unavailable in this runtime.');
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.name !== 'string' || !parsed.name.trim()) {
      throw new Error('name is required.');
    }
    const path =
      typeof parsed.path === 'string' && parsed.path.trim() ? parsed.path.trim() : 'SKILL.md';
    const skillName = parsed.name.trim();
    const content = skillProvider.read(skillName, path);
    skillProvider.readSkills?.add(skillName);
    skillProvider.recordRead?.(skillName);
    return {
      name: skillName,
      path,
      bundleVersion: skillProvider.bundleVersion?.(),
      content,
    };
  }
  if (name === LOCODE_ID_GENERATE_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.value !== 'string') throw new Error('value is required.');
    const value = parsed.value;
    const length =
      typeof parsed.length === 'number' && Number.isInteger(parsed.length)
        ? Math.min(64, Math.max(1, parsed.length))
        : 22;
    const count =
      typeof parsed.count === 'number' && Number.isInteger(parsed.count)
        ? Math.min(100, Math.max(1, parsed.count))
        : 1;
    const ids = Array.from({ length: count }, (_, index) =>
      sha256Hex(count === 1 ? value : `${value}:${index}`).slice(0, length),
    );
    return {
      id: ids[0],
      ids,
    };
  }
  const requestedApplicationId =
    isRecord(input) && typeof input.applicationId === 'string'
      ? input.applicationId.trim()
      : undefined;
  if (
    requestedApplicationId &&
    requestedApplicationId !== service.applicationId &&
    name !== LOCODE_ARTIFACT_VALIDATE_TOOL_NAME
  ) {
    throw new Error(
      `Tool target application ${requestedApplicationId} does not match service application ${service.applicationId}.`,
    );
  }
  if (name === LOCODE_APPLICATION_LIST_TOOL_NAME) {
    const context = await service.getContext();
    return {
      applications: [context.application],
      total: 1,
      issues: [],
      defaultApplicationId: service.applicationId,
    };
  }
  if (name === LOCODE_CONTEXT_GET_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    const page = contextPage(parsed);
    if (
      parsed.includeDescriptions !== undefined &&
      typeof parsed.includeDescriptions !== 'boolean'
    ) {
      throw new Error('includeDescriptions must be a boolean.');
    }
    if (
      parsed.moduleId !== undefined &&
      (typeof parsed.moduleId !== 'string' || !parsed.moduleId.trim())
    ) {
      throw new Error('moduleId must be a nonempty string.');
    }
    return projectApplicationContext(await service.getContext(), {
      ...page,
      ...(typeof parsed.moduleId === 'string' ? { moduleId: parsed.moduleId.trim() } : {}),
      includeDescriptions: parsed.includeDescriptions === true,
    });
  }
  // Ontology 本体只读工具（M3-003）：已发布版本上下文 + 草稿校验/漂移诊断，均无写副作用
  if (name === LOCODE_ONTOLOGY_SCHEMA_TOOL_NAME) return await service.getOntologySchema();
  if (name === LOCODE_ONTOLOGY_QUERY_DRAFT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (Object.hasOwn(parsed, 'candidateIds'))
      throw new Error('Query generation uses the approved object model; omit candidateIds.');
    const options = isRecord(parsed.options) ? parsed.options : {};
    const binding = isRecord(options.binding) ? options.binding : {};
    if (
      [
        parsed.moduleId,
        options.objectId,
        options.ownerProperty,
        options.timeProperty,
        binding.serviceId,
        binding.tableId,
        binding.tableName,
      ].some((value) => typeof value !== 'string' || !value.trim() || value.length > 1024) ||
      !Number.isInteger(options.pageSize) ||
      (options.pageSize as number) < 1 ||
      (options.pageSize as number) > 200 ||
      !Array.isArray(options.properties) ||
      !options.properties.length ||
      options.properties.length > 100 ||
      options.properties.some(
        (value) => typeof value !== 'string' || !value.length || value.length > 1024,
      ) ||
      new Set(options.properties).size !== options.properties.length
    )
      throw new Error(
        'Explicit module, output properties, bounded page size and reviewed query binding are required',
      );
    if (
      options.api !== undefined &&
      (!isRecord(options.api) ||
        typeof options.api.apiId !== 'string' ||
        !/^[A-Za-z0-9_-]+$/.test(options.api.apiId) ||
        typeof options.api.routeUrl !== 'string' ||
        !options.api.routeUrl.startsWith('/') ||
        options.api.timeContract !== 'server-local-calendar-date')
    )
      throw new Error('Complete query API requires an explicit reviewed calendar-date contract');
    return await service.generateReviewedOntologyQuery(
      parsed.moduleId as string,
      options as unknown as Parameters<LocodeArtifactService['generateReviewedOntologyQuery']>[1],
    );
  }
  if (name === LOCODE_ONTOLOGY_APPROVAL_DRAFT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    const options = isRecord(parsed.options) ? parsed.options : {};
    const binding = isRecord(options.binding) ? options.binding : {};
    const fields = [
      parsed.moduleId,
      ...[
        'apiId',
        'routeUrl',
        'lifecycleId',
        'transitionId',
        'applicantProperty',
        'reviewerUserCode',
        'flowCode',
        'nodeCode',
      ].map((key) => options[key]),
      binding.serviceId,
      binding.tableId,
      binding.tableName,
    ];
    if (
      fields.some((value) => typeof value !== 'string' || !value.trim() || value.length > 1024) ||
      !['agree', 'reject'].includes(options.approvalResult as string) ||
      (parsed.candidateIds !== undefined &&
        (!Array.isArray(parsed.candidateIds) ||
          parsed.candidateIds.some((value) => typeof value !== 'string')))
    )
      throw new Error('Explicit module and complete reviewed approval options are required');
    return await service.generateReviewedOntologyApproval(
      parsed.moduleId as string,
      options as unknown as Parameters<
        LocodeArtifactService['generateReviewedOntologyApproval']
      >[1],
      (parsed.candidateIds ?? []) as string[],
    );
  }
  if (name === LOCODE_ONTOLOGY_TRANSITION_DRAFT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    const binding = isRecord(parsed.binding) ? parsed.binding : {};
    const required = [
      parsed.moduleId,
      parsed.lifecycleId,
      parsed.transitionId,
      parsed.storedKeyExpression,
      binding.serviceId,
      binding.tableId,
      binding.tableName,
    ];
    if (
      required.some((value) => typeof value !== 'string' || !value.trim()) ||
      (parsed.storedKeyExpression as string).length > 1024 ||
      !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(binding.tableName as string) ||
      (parsed.candidateIds !== undefined &&
        (!Array.isArray(parsed.candidateIds) ||
          parsed.candidateIds.some((id) => typeof id !== 'string')))
    ) {
      throw new Error(
        'A module, transition, reviewed storage binding and stored key expression are required.',
      );
    }
    return await service.generateReviewedOntologyTransition(
      parsed.moduleId as string,
      {
        lifecycleId: parsed.lifecycleId as string,
        transitionId: parsed.transitionId as string,
        storedKeyExpression: parsed.storedKeyExpression as string,
        binding: {
          serviceId: binding.serviceId as string,
          tableId: binding.tableId as string,
          tableName: binding.tableName as string,
        },
      },
      (parsed.candidateIds ?? []) as string[],
    );
  }
  if (name === LOCODE_ONTOLOGY_SCOPE_TOOL_NAME || name === LOCODE_ONTOLOGY_CANDIDATES_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (
      parsed.moduleId !== undefined &&
      (typeof parsed.moduleId !== 'string' || !parsed.moduleId.trim())
    ) {
      throw new Error('moduleId must be a non-empty string.');
    }
    const moduleId =
      typeof parsed.moduleId === 'string' && parsed.moduleId.trim()
        ? parsed.moduleId.trim()
        : service.moduleId;
    if (!moduleId) {
      throw new Error('moduleId is required when the host has no current module.');
    }
    if (
      parsed.offset !== undefined &&
      (typeof parsed.offset !== 'number' ||
        !Number.isInteger(parsed.offset) ||
        parsed.offset < 0 ||
        parsed.offset > 2147483647)
    ) {
      throw new Error('offset must be an integer between 0 and 2147483647.');
    }
    const options = {
      ...(typeof parsed.offset === 'number' ? { offset: parsed.offset } : {}),
      ...ontologyIntegerOption(parsed, 'limit', 200),
    };
    return name === LOCODE_ONTOLOGY_CANDIDATES_TOOL_NAME
      ? await service.listOntologyCandidates(moduleId, options)
      : await service.getOntologyScope(moduleId, options);
  }
  if (name === LOCODE_ONTOLOGY_SUMMARY_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.ontologyId !== 'string' || !parsed.ontologyId.trim()) {
      throw new Error('ontologyId is required.');
    }
    if (parsed.keyword !== undefined && typeof parsed.keyword !== 'string') {
      throw new Error('keyword must be a string.');
    }
    if (
      parsed.offset !== undefined &&
      (typeof parsed.offset !== 'number' ||
        !Number.isInteger(parsed.offset) ||
        parsed.offset < 0 ||
        parsed.offset > 2147483647)
    ) {
      throw new Error('offset must be an integer between 0 and 2147483647.');
    }
    return await service.getOntologySummary(parsed.ontologyId.trim(), {
      ...(typeof parsed.offset === 'number' ? { offset: parsed.offset } : {}),
      ...(typeof parsed.keyword === 'string' && parsed.keyword.trim()
        ? { keyword: parsed.keyword.trim() }
        : {}),
      ...ontologyIntegerOption(parsed, 'limit', 200),
    });
  }
  if (name === LOCODE_ONTOLOGY_FULL_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.ontologyId !== 'string' || !parsed.ontologyId.trim()) {
      throw new Error('ontologyId is required.');
    }
    if (typeof parsed.objectId !== 'string' || !parsed.objectId.trim()) {
      throw new Error('objectId is required.');
    }
    return await service.getOntologyObjectFull(parsed.ontologyId.trim(), parsed.objectId.trim());
  }
  if (name === LOCODE_ONTOLOGY_NEIGHBORHOOD_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.ontologyId !== 'string' || !parsed.ontologyId.trim()) {
      throw new Error('ontologyId is required.');
    }
    if (typeof parsed.objectId !== 'string' || !parsed.objectId.trim()) {
      throw new Error('objectId is required.');
    }
    return await service.getOntologyNeighborhood(parsed.ontologyId.trim(), parsed.objectId.trim(), {
      ...ontologyIntegerOption(parsed, 'depth', 2),
      ...ontologyIntegerOption(parsed, 'limit', 200),
    });
  }
  if (name === LOCODE_ONTOLOGY_VALIDATE_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.moduleId !== 'string' || !parsed.moduleId.trim()) {
      throw new Error('moduleId is required.');
    }
    const applicationId =
      typeof parsed.applicationId === 'string' && parsed.applicationId.trim()
        ? parsed.applicationId.trim()
        : service.applicationId;
    return await service.validateOntologyDraft(applicationId, parsed.moduleId.trim());
  }
  if (name === LOCODE_ONTOLOGY_DRIFT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.moduleId !== 'string' || !parsed.moduleId.trim()) {
      throw new Error('moduleId is required.');
    }
    const applicationId =
      typeof parsed.applicationId === 'string' && parsed.applicationId.trim()
        ? parsed.applicationId.trim()
        : service.applicationId;
    return await service.detectOntologyDrift(applicationId, parsed.moduleId.trim());
  }
  if (name === LOCODE_DB_LIST_RESOURCES_TOOL_NAME) return await service.listDatabaseResources();
  if (name === LOCODE_DB_READ_CONTEXT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    const selected = [parsed.tableId, parsed.tableName, parsed.tableKey].some(
      (value) => typeof value === 'string' && Boolean(value.trim()),
    );
    const paging = parsed.offset !== undefined || parsed.limit !== undefined;
    if (
      paging &&
      (selected || parsed.verificationLayer !== undefined || parsed.compareLayers === true)
    )
      throw new Error(
        'offset/limit apply only to database catalog discovery, without a selector or verification mode.',
      );
    const page = contextPage(parsed);
    if (parsed.compareLayers !== undefined && typeof parsed.compareLayers !== 'boolean')
      throw new Error('compareLayers must be a boolean.');
    if (parsed.compareLayers === true) {
      if (
        parsed.verificationLayer !== undefined ||
        parsed.tableName !== undefined ||
        parsed.tableKey !== undefined ||
        [parsed.resourceId, parsed.tableId, parsed.draftTableId].some(
          (value) => typeof value !== 'string' || !value.trim(),
        )
      )
        throw new Error(
          'compareLayers requires resourceId, metadata tableId and draftTableId, without other selectors.',
        );
      return await service.compareDatabaseLayers({
        resourceId: parsed.resourceId as string,
        tableId: parsed.tableId as string,
        draftTableId: parsed.draftTableId as string,
      });
    }
    if (parsed.draftTableId !== undefined)
      throw new Error('draftTableId requires compareLayers=true.');
    if (parsed.verificationLayer !== undefined) {
      if (
        !['draft', 'metadata', 'physical'].includes(String(parsed.verificationLayer)) ||
        typeof parsed.resourceId !== 'string' ||
        !parsed.resourceId.trim() ||
        typeof parsed.tableId !== 'string' ||
        !parsed.tableId.trim()
      ) {
        throw new Error('verificationLayer requires a valid layer, resourceId and native tableId.');
      }
      return await service.readDatabaseVerification({
        layer: parsed.verificationLayer as 'draft' | 'metadata' | 'physical',
        resourceId: parsed.resourceId,
        tableId: parsed.tableId,
      });
    }
    const context = await service.readDatabaseContext({
      ...(typeof parsed.resourceId === 'string' ? { resourceId: parsed.resourceId } : {}),
      ...(typeof parsed.tableId === 'string' ? { tableId: parsed.tableId } : {}),
      ...(typeof parsed.tableName === 'string' ? { tableName: parsed.tableName } : {}),
      ...(typeof parsed.tableKey === 'string' ? { tableKey: parsed.tableKey } : {}),
    });
    return projectDatabaseContext(context, { ...page, selected });
  }
  if (name === LOCODE_DICTIONARY_LIST_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.listDictionaries({
      ...(typeof parsed.catalogCode === 'string' ? { catalogCode: parsed.catalogCode } : {}),
      ...(typeof parsed.catalogName === 'string' ? { catalogName: parsed.catalogName } : {}),
      ...(typeof parsed.pageNo === 'number' ? { pageNo: parsed.pageNo } : {}),
      ...(typeof parsed.pageSize === 'number' ? { pageSize: parsed.pageSize } : {}),
    });
  }
  if (name === LOCODE_DICTIONARY_READ_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.readDictionary({
      catalogCode: typeof parsed.catalogCode === 'string' ? parsed.catalogCode : '',
    });
  }
  if (name === LOCODE_DICTIONARY_CREATE_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (parsed.catalogType !== 'L' && parsed.catalogType !== 'T') {
      throw new Error('catalogType must be L or T.');
    }
    if (parsed.confirmWrite === true) {
      const skillGate = await validateRequiredSkillReadiness(['locode'], skillProvider, true);
      if (skillGate) return skillGate;
    }
    return await service.createDictionary({
      catalogCode: typeof parsed.catalogCode === 'string' ? parsed.catalogCode : '',
      catalogName: typeof parsed.catalogName === 'string' ? parsed.catalogName : '',
      catalogType: parsed.catalogType,
      ...(typeof parsed.catalogDesc === 'string' ? { catalogDesc: parsed.catalogDesc } : {}),
      entries: readDictionaryEntryInputs(parsed.entries),
      ...(parsed.confirmWrite === true ? { confirmWrite: true } : {}),
    });
  }
  if (name === LOCODE_DICTIONARY_UPDATE_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (parsed.confirmWrite === true) {
      const skillGate = await validateRequiredSkillReadiness(['locode'], skillProvider, true);
      if (skillGate) return skillGate;
    }
    return await service.updateDictionary({
      catalogCode: typeof parsed.catalogCode === 'string' ? parsed.catalogCode : '',
      ...(typeof parsed.catalogName === 'string' ? { catalogName: parsed.catalogName } : {}),
      ...(parsed.catalogType === 'L' || parsed.catalogType === 'T'
        ? { catalogType: parsed.catalogType }
        : {}),
      ...(typeof parsed.catalogDesc === 'string' ? { catalogDesc: parsed.catalogDesc } : {}),
      ...(Array.isArray(parsed.entries)
        ? { entries: readDictionaryEntryInputs(parsed.entries) }
        : {}),
      ...(parsed.confirmWrite === true ? { confirmWrite: true } : {}),
    });
  }
  if (name === LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (parsed.confirmWrite === true) {
      const skillGate = await validateRequiredSkillReadiness(
        ['locode', 'locode-db'],
        skillProvider,
        true,
      );
      if (skillGate) return skillGate;
    }
    return await service.updateDatabaseMetadataColumns({
      ...(typeof parsed.resourceId === 'string' ? { resourceId: parsed.resourceId } : {}),
      ...(typeof parsed.tableId === 'string' ? { tableId: parsed.tableId } : {}),
      ...(typeof parsed.tableName === 'string' ? { tableName: parsed.tableName } : {}),
      ...(typeof parsed.tableKey === 'string' ? { tableKey: parsed.tableKey } : {}),
      updates: readMetadataColumnUpdates(parsed.updates),
      ...(parsed.confirmWrite === true ? { confirmWrite: true } : {}),
    });
  }
  if (name === LOCODE_DB_READ_TABLE_DATA_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.readDatabaseTableData({
      ...(typeof parsed.resourceId === 'string' ? { resourceId: parsed.resourceId } : {}),
      ...(typeof parsed.tableId === 'string' ? { tableId: parsed.tableId } : {}),
      ...(typeof parsed.tableName === 'string' ? { tableName: parsed.tableName } : {}),
      ...(typeof parsed.tableKey === 'string' ? { tableKey: parsed.tableKey } : {}),
      ...(isRecord(parsed.query) ? { query: parsed.query } : {}),
      ...(typeof parsed.pageNo === 'number' ? { pageNo: parsed.pageNo } : {}),
      ...(typeof parsed.pageSize === 'number' ? { pageSize: parsed.pageSize } : {}),
    });
  }
  if (name === LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.insertDatabaseTableRows({
      ...(typeof parsed.resourceId === 'string' ? { resourceId: parsed.resourceId } : {}),
      ...(typeof parsed.tableId === 'string' ? { tableId: parsed.tableId } : {}),
      ...(typeof parsed.tableName === 'string' ? { tableName: parsed.tableName } : {}),
      ...(typeof parsed.tableKey === 'string' ? { tableKey: parsed.tableKey } : {}),
      rows: readRecordArray(parsed.rows),
      ...(parsed.confirmWrite === true ? { confirmWrite: true } : {}),
    });
  }
  if (name === LOCODE_DB_UPDATE_TABLE_ROWS_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.updateDatabaseTableRows({
      ...(typeof parsed.resourceId === 'string' ? { resourceId: parsed.resourceId } : {}),
      ...(typeof parsed.tableId === 'string' ? { tableId: parsed.tableId } : {}),
      ...(typeof parsed.tableName === 'string' ? { tableName: parsed.tableName } : {}),
      ...(typeof parsed.tableKey === 'string' ? { tableKey: parsed.tableKey } : {}),
      updates: readUpdateArray(parsed.updates),
      ...(parsed.confirmWrite === true ? { confirmWrite: true } : {}),
    });
  }
  if (name === LOCODE_DB_DELETE_TABLE_ROWS_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.deleteDatabaseTableRows({
      ...(typeof parsed.resourceId === 'string' ? { resourceId: parsed.resourceId } : {}),
      ...(typeof parsed.tableId === 'string' ? { tableId: parsed.tableId } : {}),
      ...(typeof parsed.tableName === 'string' ? { tableName: parsed.tableName } : {}),
      ...(typeof parsed.tableKey === 'string' ? { tableKey: parsed.tableKey } : {}),
      keys: readRecordArray(parsed.keys),
      ...(parsed.confirmWrite === true ? { confirmWrite: true } : {}),
    });
  }
  if (name === LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.seedDatabaseMockData({
      ...(typeof parsed.resourceId === 'string' ? { resourceId: parsed.resourceId } : {}),
      tables: readSeedTables(parsed.tables),
      ...(parsed.confirmWrite === true ? { confirmWrite: true } : {}),
    });
  }
  if (name === LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.createDatabaseDraftTable({
      ...(typeof parsed.resourceId === 'string' ? { resourceId: parsed.resourceId } : {}),
      tableName: typeof parsed.tableName === 'string' ? parsed.tableName : '',
      tableLabelName: typeof parsed.tableLabelName === 'string' ? parsed.tableLabelName : '',
      ...(typeof parsed.tableComment === 'string' ? { tableComment: parsed.tableComment } : {}),
      columns: readRecordArray(parsed.columns),
      ...(Object.hasOwn(parsed, 'indexes')
        ? { indexes: parsed.indexes as DatabaseDraftIndex[] }
        : {}),
      ...(isPosition(parsed.position) ? { position: parsed.position } : {}),
      ...(parsed.confirmWrite === true ? { confirmWrite: true } : {}),
    });
  }
  if (name === LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.saveDatabaseDraftTableColumns({
      ...(typeof parsed.resourceId === 'string' ? { resourceId: parsed.resourceId } : {}),
      ...(typeof parsed.tableId === 'string' ? { tableId: parsed.tableId } : {}),
      ...(typeof parsed.tableName === 'string' ? { tableName: parsed.tableName } : {}),
      ...(typeof parsed.tableKey === 'string' ? { tableKey: parsed.tableKey } : {}),
      expectedFingerprint:
        typeof parsed.expectedFingerprint === 'string' ? parsed.expectedFingerprint : '',
      columns: readRecordArray(parsed.columns),
      ...(Object.hasOwn(parsed, 'indexes')
        ? { indexes: parsed.indexes as DatabaseDraftIndex[] }
        : {}),
      ...(parsed.confirmWrite === true ? { confirmWrite: true } : {}),
    });
  }
  if (name === LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.previewDatabasePublishTableSql({
      ...(typeof parsed.resourceId === 'string' ? { resourceId: parsed.resourceId } : {}),
      ...(typeof parsed.tableId === 'string' ? { tableId: parsed.tableId } : {}),
      ...(typeof parsed.tableName === 'string' ? { tableName: parsed.tableName } : {}),
      ...(typeof parsed.tableKey === 'string' ? { tableKey: parsed.tableKey } : {}),
    });
  }
  if (name === LOCODE_DB_PUBLISH_TABLE_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    const publication = {
      ...(typeof parsed.resourceId === 'string' ? { resourceId: parsed.resourceId } : {}),
      ...(typeof parsed.tableId === 'string' ? { tableId: parsed.tableId } : {}),
      ...(typeof parsed.tableName === 'string' ? { tableName: parsed.tableName } : {}),
      ...(typeof parsed.tableKey === 'string' ? { tableKey: parsed.tableKey } : {}),
      ...(typeof parsed.fingerprint === 'string' ? { fingerprint: parsed.fingerprint } : {}),
      ...(parsed.confirmPublish === true ? { confirmPublish: true } : {}),
    };
    if (parsed.acceptancePlan)
      return service.executeWithAcceptancePlan(
        parsed.acceptancePlan as LocodeAcceptancePlanInput,
        (batch) =>
          batch
            ? service.publishDatabaseTableWithAcceptance(publication, batch)
            : service.publishDatabaseTable(publication),
      );
    return hostContext?.batchProgress
      ? await service.publishDatabaseTableWithAcceptance(publication, hostContext.batchProgress)
      : await service.publishDatabaseTable(publication);
  }
  if (name === LOCODE_DB_REVERT_TABLE_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.revertDatabaseTable({
      resourceId: typeof parsed.resourceId === 'string' ? parsed.resourceId : '',
      ...(typeof parsed.draftTableId === 'string' ? { draftTableId: parsed.draftTableId } : {}),
      ...(typeof parsed.metadataTableId === 'string'
        ? { metadataTableId: parsed.metadataTableId }
        : {}),
      ...(typeof parsed.fingerprint === 'string' ? { fingerprint: parsed.fingerprint } : {}),
      ...(parsed.confirmWrite === true ? { confirmWrite: true } : {}),
    });
  }
  if (name === LOCODE_DB_SYNC_METADATA_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.syncDatabaseMetadata({
      ...(typeof parsed.resourceId === 'string' ? { resourceId: parsed.resourceId } : {}),
      tableNames: readStringArray(parsed.tableNames),
      ...(parsed.confirmWrite === true ? { confirmWrite: true } : {}),
    });
  }
  if (name === LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.saveDatabaseMetadataRelation({
      ...(typeof parsed.resourceId === 'string' ? { resourceId: parsed.resourceId } : {}),
      ...(typeof parsed.relationId === 'string' ? { relationId: parsed.relationId } : {}),
      relationName: typeof parsed.relationName === 'string' ? parsed.relationName : '',
      ...(typeof parsed.parentTableId === 'string' ? { parentTableId: parsed.parentTableId } : {}),
      ...(typeof parsed.parentTableName === 'string'
        ? { parentTableName: parsed.parentTableName }
        : {}),
      ...(typeof parsed.childTableId === 'string' ? { childTableId: parsed.childTableId } : {}),
      ...(typeof parsed.childTableName === 'string'
        ? { childTableName: parsed.childTableName }
        : {}),
      referenceColumns: readReferenceColumns(parsed.referenceColumns),
      ...(typeof parsed.relationComment === 'string'
        ? { relationComment: parsed.relationComment }
        : {}),
      ...(parsed.confirmWrite === true ? { confirmWrite: true } : {}),
    });
  }
  if (name === LOCODE_FILE_READ_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return projectFileRead(
      await service.readFile({
        fileId: typeof parsed.fileId === 'string' ? parsed.fileId : undefined,
        path: typeof parsed.path === 'string' ? parsed.path : undefined,
        fileType: isArtifactType(parsed.fileType) ? parsed.fileType : undefined,
      }),
    );
  }
  if (name === LOCODE_FILE_SEARCH_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    const page = contextPage(parsed);
    return await service.searchFiles({
      ...(typeof parsed.query === 'string' ? { query: parsed.query } : {}),
      ...(isArtifactType(parsed.fileType) ? { fileType: parsed.fileType } : {}),
      ...(typeof parsed.moduleId === 'string' ? { moduleId: parsed.moduleId } : {}),
      ...page,
    });
  }
  if (name === LOCODE_TEST_READ_API_TEST_CONTEXT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.readApiTestContext({
      ...(typeof parsed.fileId === 'string' ? { fileId: parsed.fileId } : {}),
      ...(typeof parsed.path === 'string' ? { path: parsed.path } : {}),
    });
  }
  if (name === LOCODE_TEST_VALIDATE_API_STATIC_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.validateApiStatic({
      ...(typeof parsed.fileId === 'string' ? { fileId: parsed.fileId } : {}),
      ...(typeof parsed.path === 'string' ? { path: parsed.path } : {}),
    });
  }
  if (name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    return await service.saveApiTestCases({
      fileId: (parsed.fileId as string).trim(),
      cases: parsed.cases as LocodeApiTestCaseInput[],
      ...(typeof parsed.replaceAiGenerated === 'boolean'
        ? { replaceAiGenerated: parsed.replaceAiGenerated }
        : {}),
    });
  }
  if (name === LOCODE_API_READ_CONTRACT_CONTEXT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.readApiContractContext({
      ...(typeof parsed.fileId === 'string' ? { fileId: parsed.fileId } : {}),
      ...(typeof parsed.path === 'string' ? { path: parsed.path } : {}),
    });
  }
  if (name === LOCODE_API_SKELETON_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    const gate = await validateRequiredSkillReadiness(
      ['locode', 'locode-api'],
      skillProvider,
      true,
    );
    if (gate) return gate;
    return await service.createApiSkeleton(parsed.work_order);
  }
  if (name === LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.fileId !== 'string' || !parsed.fileId.trim()) {
      throw new Error('fileId is required.');
    }
    return await service.saveApiContractMetadata({
      fileId: parsed.fileId.trim(),
      reviewedMetadata: readReviewedApiMetadata(parsed.reviewedMetadata),
    });
  }
  if (name === LOCODE_TEST_READ_PAGE_TEST_CONTEXT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.readPageTestContext({
      ...(typeof parsed.fileId === 'string' ? { fileId: parsed.fileId } : {}),
      ...(typeof parsed.path === 'string' ? { path: parsed.path } : {}),
    });
  }
  if (name === LOCODE_TEST_VALIDATE_PAGE_STATIC_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.validatePageStatic({
      ...(typeof parsed.fileId === 'string' ? { fileId: parsed.fileId } : {}),
      ...(typeof parsed.path === 'string' ? { path: parsed.path } : {}),
    });
  }
  if (name === LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.fileId !== 'string' || !parsed.fileId.trim()) {
      throw new Error('fileId is required.');
    }
    return await service.savePageTestCases({
      fileId: parsed.fileId.trim(),
      cases: readPageTestCases(parsed.cases),
      ...(typeof parsed.replaceAiGenerated === 'boolean'
        ? { replaceAiGenerated: parsed.replaceAiGenerated }
        : {}),
    });
  }
  if (name === LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    const execution = {
      ...(typeof parsed.fileId === 'string' ? { fileId: parsed.fileId } : {}),
      ...(Array.isArray(parsed.targetIds)
        ? { targetIds: parsed.targetIds.filter((item): item is string => typeof item === 'string') }
        : {}),
      ...(typeof parsed.activate === 'boolean' ? { activate: parsed.activate } : {}),
      ...(typeof parsed.waitForCompletion === 'boolean'
        ? { waitForCompletion: parsed.waitForCompletion }
        : {}),
      ...(typeof parsed.timeoutMs === 'number' ? { timeoutMs: parsed.timeoutMs } : {}),
    };
    return parsed.acceptancePlan
      ? service.executeWithAcceptancePlan(
          parsed.acceptancePlan as LocodeAcceptancePlanInput,
          (batch) => service.runSavedTestsWithAcceptance(execution, batch),
        )
      : service.runSavedTestCases(execution);
  }
  if (name === LOCODE_ARTIFACT_DIFF_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.diffArtifacts({
      artifacts: readArtifacts(input),
      ...(parsed.offset !== undefined ? { offset: parsed.offset as number } : {}),
      ...(parsed.limit !== undefined ? { limit: parsed.limit as number } : {}),
      ...(parsed.expectedSnapshots !== undefined
        ? {
            expectedSnapshots: parsed.expectedSnapshots as Array<{
              baseDigest: string;
              proposedDigest: string;
            }>,
          }
        : {}),
    });
  }
  if (name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME) {
    const artifacts = readArtifacts(input);
    const skillGate = await validateSkillReadiness(artifacts, skillProvider);
    if (skillGate) return skillGate;
    return await service.validateArtifactsWithContext(artifacts);
  }
  if (name === LOCODE_ARTIFACT_STAGE_TOOL_NAME) {
    const artifacts = readArtifacts(input);
    const skillGate = await validateSkillReadiness(artifacts, skillProvider);
    if (skillGate) {
      return { ...skillGate, artifacts: [] };
    }
    return await service.stageArtifacts(artifacts);
  }
  if (name === LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    if (typeof parsed.stageId !== 'string' || !parsed.stageId.trim())
      throw new Error('stageId is required.');
    return await service.resolveUncertainStage(
      parsed.stageId.trim(),
      parsed.confirmResolve === true,
    );
  }
  if (name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.stageId !== 'string' || !parsed.stageId.trim()) {
      throw new Error('stageId is required.');
    }
    return await service.commitStage(parsed.stageId.trim());
  }
  if (name === LOCODE_GATEWAY_RUN_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    if (typeof parsed.fileId !== 'string' || !parsed.fileId.trim()) {
      throw new Error('fileId is required.');
    }
    if (parsed.mode !== undefined && parsed.mode !== 'published' && parsed.mode !== 'draft') {
      throw new Error('mode must be published or draft.');
    }
    return await service.runGateway({
      fileId: parsed.fileId.trim(),
      ...(parsed.mode !== undefined ? { mode: parsed.mode } : {}),
      ...(typeof parsed.method === 'string' ? { method: parsed.method } : {}),
      ...(isRecord(parsed.query) ? { query: parsed.query } : {}),
      ...(parsed.requestValidation !== undefined
        ? { requestValidation: parsed.requestValidation as 'contract' | 'negative-test' }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(parsed, 'body') ? { body: parsed.body } : {}),
    });
  }
  if (name === LOCODE_FLOW_LIST_INSTANCES_TOOL_NAME) {
    return await service.listFlowInstances(isRecord(input) ? input : {});
  }
  if (name === LOCODE_FLOW_GET_INSTANCE_GRAPH_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.flowInstId !== 'string' || !parsed.flowInstId.trim()) {
      throw new Error('flowInstId is required.');
    }
    return await service.getFlowInstanceGraph({ flowInstId: parsed.flowInstId.trim() });
  }
  if (name === LOCODE_FLOW_VERIFY_APPROVAL_TOOL_NAME) {
    const parsed = parseApprovalReadbackInput(input);
    return parsed.acceptancePlan
      ? service.executeWithAcceptancePlan(parsed.acceptancePlan, (batch) =>
          service.readApprovalWithAcceptance(parsed, batch),
        )
      : service.readApprovalWithAcceptance(parsed, hostContext?.batchProgress);
  }
  if (name === LOCODE_FLOW_LIST_LOGS_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    return await service.listFlowLogs({
      ...(isFlowLogKind(parsed.kind) ? { kind: parsed.kind } : {}),
      ...(typeof parsed.flowInstId === 'string' ? { flowInstId: parsed.flowInstId } : {}),
      ...(typeof parsed.nodeInstId === 'string' ? { nodeInstId: parsed.nodeInstId } : {}),
      ...(typeof parsed.userCode === 'string' ? { userCode: parsed.userCode } : {}),
    });
  }
  if (name === LOCODE_MENU_LIST_TOOL_NAME) return await service.listMenus();
  if (name === LOCODE_RESEARCH_EXTRACT_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    return service.extractResearchSource(
      parsed.document as import('@local/claude-code-agent-core/browser').ResearchDocumentInput,
      hostContext?.sessionId,
      hostContext?.signal,
    );
  }
  if (name === LOCODE_RESEARCH_FETCH_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    return service.fetchResearchSource(
      { url: parsed.url as string },
      hostContext?.sessionId,
      hostContext?.signal,
    );
  }
  if (name === LOCODE_RESEARCH_SEARCH_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    return service.searchResearchSources(
      {
        query: parsed.query as string,
        ...(parsed.maxResults !== undefined ? { maxResults: parsed.maxResults as number } : {}),
        ...(parsed.domains !== undefined ? { domains: parsed.domains as string[] } : {}),
      },
      hostContext?.sessionId,
      hostContext?.signal,
    );
  }
  if (name === LOCODE_RESEARCH_READ_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    return service.readResearchSource(
      {
        sourceId: parsed.sourceId as string,
        ...(parsed.cursor !== undefined ? { cursor: parsed.cursor as string } : {}),
        ...(parsed.expectedHash !== undefined
          ? { expectedHash: parsed.expectedHash as string }
          : {}),
        ...(parsed.limit !== undefined ? { limit: parsed.limit as number } : {}),
      },
      hostContext?.sessionId,
      hostContext?.signal,
    );
  }
  if (name === LOCODE_PROGRESS_READ_TOOL_NAME) {
    const parsed = { ...validateLocodeToolInput(name, input) };
    delete parsed.applicationId;
    return service.readBusinessProgress(parsed);
  }
  if (name === LOCODE_PROGRESS_STAGE_TOOL_NAME) {
    const parsed = { ...validateLocodeToolInput(name, input) };
    delete parsed.applicationId;
    return service.stageBusinessProgress(
      parsed as unknown as import('./businessProgressService.js').LocodeBusinessProgressStageInput,
    );
  }
  if (name === LOCODE_PROGRESS_REVIEW_TOOL_NAME) {
    const parsed = { ...validateLocodeToolInput(name, input) };
    assertExactProgressApplication(service, parsed);
    delete parsed.applicationId;
    return service.reviewBusinessProgress(
      parsed as unknown as Parameters<LocodeArtifactService['reviewBusinessProgress']>[0],
      hostContext?.signal,
    );
  }
  if (name === LOCODE_PROGRESS_VERIFY_TOOL_NAME) {
    const parsed = { ...validateLocodeToolInput(name, input) };
    assertExactProgressApplication(service, parsed);
    delete parsed.applicationId;
    return service.verifyBusinessProgress(
      parsed as unknown as Parameters<LocodeArtifactService['verifyBusinessProgress']>[0],
      hostContext?.signal,
    );
  }
  if (name === LOCODE_PERMISSION_READ_CONTEXT_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    return service.readPermissionContext(parsed.roleCode as string | undefined);
  }
  if (name === LOCODE_PERMISSION_STAGE_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    return service.stagePermissionChanges(
      parsed as unknown as import('./permissionService.js').LocodePermissionStageInput,
    );
  }
  if (name === LOCODE_PERMISSION_COMMIT_TOOL_NAME) {
    const parsed = validateLocodeToolInput(name, input);
    return service.commitPermissionStage(parsed.stageId as string);
  }
  if (name === LOCODE_MENU_VALIDATE_TOOL_NAME) {
    return await service.validateMenuOperations(readMenuOperations(input));
  }
  if (name === LOCODE_MENU_STAGE_TOOL_NAME) {
    return await service.stageMenuOperations(readMenuOperations(input));
  }
  if (name === LOCODE_MENU_COMMIT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.stageId !== 'string' || !parsed.stageId.trim()) {
      throw new Error('stageId is required.');
    }
    return await service.commitMenuStage(parsed.stageId.trim());
  }
  if (name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME) {
    const validated = validateLocodeToolInput(name, input);
    const parsed =
      validated as unknown as import('./artifactPublication.js').LocodeArtifactPublicationInput;
    const missing = await validateArtifactPublicationSkillReadiness(input, skillProvider);
    if (missing) return missing;
    if (validated.acceptancePlan)
      return service.executeWithAcceptancePlan(
        validated.acceptancePlan as LocodeAcceptancePlanInput,
        (batch) =>
          batch
            ? service.publishArtifactWithAcceptance(parsed, batch)
            : service.publishArtifact(parsed),
      );
    return hostContext?.batchProgress
      ? await service.publishArtifactWithAcceptance(parsed, hostContext.batchProgress)
      : await service.publishArtifact(parsed);
  }
  if (name === LOCODE_FILE_TREE_LIST_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (parsed.pathPrefix !== undefined && typeof parsed.pathPrefix !== 'string') {
      throw new Error('pathPrefix must be a string.');
    }
    if (parsed.expectedRevision !== undefined && typeof parsed.expectedRevision !== 'string') {
      throw new Error('expectedRevision must be a non-empty string.');
    }
    return await service.listFileTree({
      ...contextPage(parsed),
      ...(typeof parsed.pathPrefix === 'string' ? { pathPrefix: parsed.pathPrefix } : {}),
      ...(typeof parsed.expectedRevision === 'string'
        ? { expectedRevision: parsed.expectedRevision }
        : {}),
    });
  }
  if (name === LOCODE_FILE_OPERATION_VALIDATE_TOOL_NAME) {
    return await service.validateFileOperations(readFileOperations(input));
  }
  if (name === LOCODE_FILE_OPERATION_STAGE_TOOL_NAME) {
    return await service.stageFileOperations(readFileOperations(input));
  }
  if (name === LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME) {
    const parsed = isRecord(input) ? input : {};
    if (typeof parsed.stageId !== 'string' || !parsed.stageId.trim()) {
      throw new Error('stageId is required.');
    }
    return await service.commitFileOperationStage(parsed.stageId.trim());
  }
  throw new Error(`Unknown Locode tool: ${name}`);
}

function assertExactProgressApplication(
  service: LocodeArtifactService,
  input: Record<string, unknown>,
) {
  if (Object.hasOwn(input, 'applicationId') && input.applicationId !== service.applicationId) {
    throw new Error('Progress verification requires the exact current application selector.');
  }
}

export async function validateArtifactPublicationSkillReadiness(
  input: unknown,
  skillProvider?: LocodeSkillToolProvider,
) {
  const parsed = validateLocodeToolInput(LOCODE_ARTIFACT_PUBLISH_TOOL_NAME, input);
  return parsed.confirmPublish === true
    ? await validateSkillReadiness(
        [{ fileType: parsed.fileType as LocodeArtifactInput['fileType'] }],
        skillProvider,
      )
    : undefined;
}

async function validateSkillReadiness(
  artifacts: Array<Pick<LocodeArtifactInput, 'fileType'>>,
  skillProvider?: LocodeSkillToolProvider,
): Promise<
  | {
      ok: false;
      issues: Array<{
        artifactIndex: number;
        severity: 'error';
        code: 'LOCODE_SKILL_REQUIRED';
        target: 'skills';
        requiredSkills: string[];
        installCommand: string;
        message: string;
      }>;
    }
  | undefined
> {
  if (artifacts.length === 0) return undefined;
  const required = new Set<string>(['locode']);
  for (const artifact of artifacts) {
    if (artifact.fileType === 'page') {
      required.add('locode-page');
      required.add('locode-page-theme');
    } else if (artifact.fileType === 'mobile') {
      required.add('locode-mobile');
    } else if (artifact.fileType === 'api') {
      required.add('locode-api');
    } else if (artifact.fileType === 'flow') required.add('locode-flow');
    else if (artifact.fileType === 'db') required.add('locode-db');
    else if (artifact.fileType === 'react-page') {
      required.add('locode-react-page');
    }
  }
  return await validateRequiredSkillReadiness(Array.from(required), skillProvider);
}

async function validateRequiredSkillReadiness(
  required: string[],
  skillProvider?: LocodeSkillToolProvider,
  failClosed = false,
) {
  if (!skillProvider && !failClosed) return undefined;
  if (skillProvider?.nativeSkillsReady && (await skillProvider.nativeSkillsReady())) {
    return undefined;
  }
  const missing = required.filter((name) => !skillProvider?.readSkills?.has(name));
  if (missing.length === 0) return undefined;
  const bundleVersion = skillProvider?.bundleVersion?.() ?? 'latest';
  return {
    ok: false as const,
    issues: [
      {
        artifactIndex: 0,
        severity: 'error' as const,
        code: 'LOCODE_SKILL_REQUIRED' as const,
        target: 'skills' as const,
        requiredSkills: missing,
        installCommand: `npx --yes @locode2/skills@${bundleVersion} install --client <codex|opencode|claude-code>`,
        message: `提交前必须在当前会话读取 Locode Skill：${missing.join(', ')}。stdio 请调用 skill_read，内置宿主请通过真实 Skill provider 加载；若尚未安装，可安装 @locode2/skills@${bundleVersion}。`,
      },
    ],
  };
}

function readArtifacts(input: unknown): LocodeArtifactInput[] {
  if (!isRecord(input)) {
    throw new LocodeArtifactsRequiredError('tool input must be an object containing artifacts.');
  }
  if (Object.prototype.hasOwnProperty.call(input, '_raw')) {
    throw new LocodeArtifactsRequiredError(
      '_raw artifact input is not executable; provide structured artifacts instead.',
    );
  }
  if (!Object.prototype.hasOwnProperty.call(input, 'artifacts')) {
    throw new LocodeArtifactsRequiredError('artifacts is required.');
  }
  if (!Array.isArray(input.artifacts)) {
    throw new LocodeArtifactsRequiredError('artifacts must be an array.');
  }
  if (input.artifacts.length === 0) {
    throw new LocodeArtifactsRequiredError('artifacts must contain at least one artifact.');
  }

  return input.artifacts.map((artifact, artifactIndex) => {
    if (!isRecord(artifact)) {
      throw new LocodeArtifactsRequiredError(
        `artifacts[${artifactIndex}] must be an object; no artifact may be discarded.`,
      );
    }
    if (!isArtifactType(artifact.fileType)) {
      throw new LocodeArtifactsRequiredError(
        `artifacts[${artifactIndex}].fileType must be page, mobile, api, flow, md, or react-page.`,
      );
    }
    if (artifact.fileType === 'react-page') {
      if (typeof artifact.source !== 'string' || !artifact.source.trim()) {
        throw new LocodeArtifactsRequiredError(
          `artifacts[${artifactIndex}].source must be a non-empty string for react-page.`,
        );
      }
    } else if (artifact.fileType === 'md') {
      if (typeof artifact.source !== 'string') {
        throw new LocodeArtifactsRequiredError(
          `artifacts[${artifactIndex}].source must be a string for md.`,
        );
      }
      if (
        artifact.docType !== undefined &&
        artifact.docType !== 'plan' &&
        artifact.docType !== 'requirement'
      ) {
        throw new LocodeArtifactsRequiredError(
          `artifacts[${artifactIndex}].docType must be plan or requirement for md.`,
        );
      }
    } else if (artifact.fileType === 'db' && artifact.docType !== 'tableDesign') {
      throw new LocodeArtifactsRequiredError(
        `artifacts[${artifactIndex}].docType must be tableDesign for db.`,
      );
    } else if (
      artifact.fileType === 'db' &&
      artifact.fileId !== undefined &&
      (typeof artifact.fileId !== 'string' || artifact.fileId.trim().length === 0)
    ) {
      throw new LocodeArtifactsRequiredError(
        `artifacts[${artifactIndex}].fileId must be a non-empty string when supplied for a tableDesign document.`,
      );
    } else if (!isRecord(artifact.content)) {
      throw new LocodeArtifactsRequiredError(
        `artifacts[${artifactIndex}].content must be an object for ${artifact.fileType}.`,
      );
    }
    return {
      fileType: artifact.fileType,
      ...(isRecord(artifact.content) ? { content: artifact.content } : {}),
      ...(typeof artifact.source === 'string' ? { source: artifact.source } : {}),
      ...(isRecord(artifact.modules)
        ? { modules: artifact.modules as Record<string, string> }
        : {}),
      ...(isReactPageUseCase(artifact.codePageUseCase)
        ? { codePageUseCase: artifact.codePageUseCase }
        : {}),
      ...(typeof artifact.fileId === 'string' ? { fileId: artifact.fileId } : {}),
      ...(typeof artifact.expectedNodeRevision === 'string'
        ? { expectedNodeRevision: artifact.expectedNodeRevision }
        : {}),
      ...(typeof artifact.expectedContentRevision === 'string'
        ? { expectedContentRevision: artifact.expectedContentRevision }
        : {}),
      ...(typeof artifact.name === 'string' ? { name: artifact.name } : {}),
      ...(typeof artifact.moduleId === 'string' ? { moduleId: artifact.moduleId } : {}),
      ...(typeof artifact.path === 'string' ? { path: artifact.path } : {}),
      ...((artifact.fileType === 'md' || artifact.fileType === 'db') &&
      typeof artifact.docType === 'string'
        ? { docType: artifact.docType }
        : {}),
      ...(typeof artifact.deviationReason === 'string'
        ? { deviationReason: artifact.deviationReason }
        : {}),
    };
  });
}

function readRecordArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((record) => ({ ...record }));
}

function readMetadataColumnUpdates(value: unknown): LocodeDatabaseMetadataColumnUpdate[] {
  return readRecordArray(value).map(
    (item) => ({ ...item, columnName: item.columnName }) as LocodeDatabaseMetadataColumnUpdate,
  );
}

function readDictionaryEntryInputs(value: unknown): LocodeDictionaryEntryInput[] {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    if (!isRecord(item)) throw new Error(`entries[${index}] must be an object.`);
    return {
      dataCode: typeof item.dataCode === 'string' ? item.dataCode : '',
      ...(typeof item.dataValue === 'string' ? { dataValue: item.dataValue } : {}),
      ...(typeof item.parentCode === 'string' ? { parentCode: item.parentCode } : {}),
      ...(typeof item.extraCode === 'string' ? { extraCode: item.extraCode } : {}),
      ...(item.dataStatus === 'T' || item.dataStatus === 'F'
        ? { dataStatus: item.dataStatus }
        : {}),
      ...(typeof item.dataDesc === 'string' ? { dataDesc: item.dataDesc } : {}),
      ...(typeof item.dataOrder === 'number' ? { dataOrder: item.dataOrder } : {}),
    };
  });
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function readReferenceColumns(value: unknown): Array<{
  parentColumn: string;
  childColumn: string;
}> {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((item) => ({
    parentColumn: typeof item.parentColumn === 'string' ? item.parentColumn : '',
    childColumn: typeof item.childColumn === 'string' ? item.childColumn : '',
  }));
}

function isPosition(value: unknown): value is { x: number; y: number } {
  return isRecord(value) && typeof value.x === 'number' && typeof value.y === 'number';
}

function readUpdateArray(value: unknown): Array<{
  pk: Record<string, unknown>;
  values: Record<string, unknown>;
}> {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((update) => ({
    pk: isRecord(update.pk) ? { ...update.pk } : {},
    values: isRecord(update.values) ? { ...update.values } : {},
  }));
}

function readSeedTables(value: unknown): Array<{
  resourceId?: string;
  tableId?: string;
  tableName?: string;
  tableKey?: string;
  rows: Record<string, unknown>[];
}> {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((table) => ({
    ...(typeof table.resourceId === 'string' ? { resourceId: table.resourceId } : {}),
    ...(typeof table.tableId === 'string' ? { tableId: table.tableId } : {}),
    ...(typeof table.tableName === 'string' ? { tableName: table.tableName } : {}),
    ...(typeof table.tableKey === 'string' ? { tableKey: table.tableKey } : {}),
    rows: readRecordArray(table.rows),
  }));
}

function readPageTestCases(value: unknown): LocodePageTestCaseInput[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).map((item) => {
    if (typeof item.name !== 'string' || !item.name.trim()) {
      throw new Error('每个页面测试用例都必须提供 name。');
    }
    if (
      !isRecord(item.content) ||
      (item.content.kind !== 'page' && item.content.kind !== 'page-static')
    ) {
      throw new Error(`页面测试用例 ${item.name} 的 content.kind 必须是 page 或 page-static。`);
    }
    return {
      ...(typeof item.caseId === 'string' ? { caseId: item.caseId } : {}),
      name: item.name.trim(),
      ...(typeof item.enabled === 'boolean' ? { enabled: item.enabled } : {}),
      ...(Array.isArray(item.tags)
        ? { tags: item.tags.filter((tag): tag is string => typeof tag === 'string') }
        : {}),
      content: item.content as unknown as LocodePageTestCaseContent,
    };
  });
}

function isArtifactType(value: unknown): value is LocodeArtifactInput['fileType'] {
  return (
    value === 'page' ||
    value === 'mobile' ||
    value === 'api' ||
    value === 'flow' ||
    value === 'md' ||
    value === 'db' ||
    value === 'react-page'
  );
}

function isReactPageUseCase(
  value: unknown,
): value is NonNullable<LocodeArtifactInput['codePageUseCase']> {
  return value === 'explicit-user-confirmed' || value === 'json-impractical';
}

function isFlowLogKind(value: unknown): value is 'logs' | 'warnings' | 'node' | 'user' {
  return value === 'logs' || value === 'warnings' || value === 'node' || value === 'user';
}

function readMenuOperations(input: unknown): LocodeMenuOperation[] {
  const parsed = isRecord(input) ? input : {};
  if (!Array.isArray(parsed.operations)) return [];
  return parsed.operations.filter(isRecord).map((operation) => ({
    action:
      typeof operation.action === 'string'
        ? (operation.action as LocodeMenuOperation['action'])
        : ('' as LocodeMenuOperation['action']),
    ...(typeof operation.moduleId === 'string' ? { moduleId: operation.moduleId } : {}),
    ...(typeof operation.moduleName === 'string' ? { moduleName: operation.moduleName } : {}),
    ...(typeof operation.parentId === 'string' || operation.parentId === null
      ? { parentId: operation.parentId }
      : {}),
    ...(typeof operation.pageCode === 'string' || operation.pageCode === null
      ? { pageCode: operation.pageCode }
      : {}),
    ...(typeof operation.orderInd === 'number' ? { orderInd: operation.orderInd } : {}),
    ...(typeof operation.iconUri === 'string' || operation.iconUri === null
      ? { iconUri: operation.iconUri }
      : {}),
    ...(typeof operation.visible === 'boolean' ? { visible: operation.visible } : {}),
    ...(typeof operation.index === 'number' ? { index: operation.index } : {}),
    ...(Array.isArray(operation.orderedModuleIds)
      ? {
          orderedModuleIds: operation.orderedModuleIds.filter(
            (moduleId): moduleId is string => typeof moduleId === 'string',
          ),
        }
      : {}),
    ...(typeof operation.deviationReason === 'string'
      ? { deviationReason: operation.deviationReason }
      : {}),
  }));
}

function readFileOperations(input: unknown): LocodeFileOperation[] {
  const parsed = isRecord(input) ? input : {};
  if (!Array.isArray(parsed.operations)) return [];
  return parsed.operations.filter(isRecord).map((operation) => ({
    action:
      typeof operation.action === 'string'
        ? (operation.action as LocodeFileOperation['action'])
        : ('' as LocodeFileOperation['action']),
    ...(typeof operation.nodeId === 'string' ? { nodeId: operation.nodeId } : {}),
    ...(typeof operation.path === 'string' ? { path: operation.path } : {}),
    ...(typeof operation.newName === 'string' ? { newName: operation.newName } : {}),
    ...(typeof operation.targetParentId === 'string' || operation.targetParentId === null
      ? { targetParentId: operation.targetParentId }
      : {}),
    ...(typeof operation.targetParentPath === 'string'
      ? { targetParentPath: operation.targetParentPath }
      : {}),
    ...(typeof operation.afterNodeId === 'string' || operation.afterNodeId === null
      ? { afterNodeId: operation.afterNodeId }
      : {}),
  }));
}

function ontologyIntegerOption(
  input: Record<string, unknown>,
  field: 'limit' | 'depth',
  maximum: number,
): Partial<Record<'limit' | 'depth', number>> {
  const value = input[field];
  if (value === undefined) return {};
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > maximum) {
    throw new Error(`${field} must be an integer between 1 and ${maximum}.`);
  }
  return { [field]: value };
}
import type { DatabaseDraftIndex } from '@shenbi/schema';
