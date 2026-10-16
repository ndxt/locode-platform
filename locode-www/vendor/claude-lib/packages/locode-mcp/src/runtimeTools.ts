import { bindBusinessAcceptanceEvidence } from './businessAcceptanceLedger.js';
import {
  assertWorkflowFlowSaveIntent,
  bindWorkflowFlowSaveIntent,
  WORKFLOW_FLOW_INTENT_NORMALIZER_ID,
} from '@shenbi/schema';
import type { RuntimeTool, ToolExecutionResult } from '@local/claude-code-agent-runtime/browser';
import {
  normalizeSavedTestArtifact,
  SAVED_TEST_ARTIFACT_NORMALIZER_ID,
  type ToolServices,
  type ToolExecutionContext,
  type TaskVerificationContentProjection,
} from '@local/claude-code-agent-core/browser';
import type { LocodeArtifactService } from './artifactService.js';
import type {
  LocodeReactPageCodeUseCase,
  LocodeArtifactInput,
  LocodeArtifactRef,
} from './types.js';
import { isLocodeExecutionFailure } from './executionFeedback.js';
import {
  locodeToolEffects,
  supportsWorkspaceArtifactPaths,
  supportsWorkspaceApiReference,
} from './locodeCapabilityMetadata.js';
import {
  LOCODE_MODULE_CREATE_TOOL_NAME,
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME,
  LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME,
  LOCODE_API_SKELETON_TOOL_NAME,
  LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
  LOCODE_MENU_COMMIT_TOOL_NAME,
  LOCODE_PERMISSION_COMMIT_TOOL_NAME,
  LOCODE_INTERNAL_TOOLS,
  LOCODE_GATEWAY_RUN_TOOL_NAME,
  LOCODE_FLOW_VERIFY_APPROVAL_TOOL_NAME,
  LOCODE_SKILL_LIST_TOOL_NAME,
  LOCODE_SKILL_READ_TOOL_NAME,
  LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
  LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
  LOCODE_DB_REVERT_TABLE_TOOL_NAME,
  LOCODE_DB_READ_CONTEXT_TOOL_NAME,
  LOCODE_DB_STAGE_DESIGN_DOCUMENT_TOOL_NAME,
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
} from './toolDefinitions.js';
import {
  executeLocodeArtifactTool,
  validateArtifactPublicationSkillReadiness,
  type LocodeSkillToolProvider,
} from './toolHandlers.js';
export type { LocodeSkillToolProvider } from './toolHandlers.js';
import { sanitizeLocodeMcpMessage } from './outputSanitizer.js';
import { LocodeWorkspaceCommitError } from './workspaceCommitFailure.js';
import { LocodeToolInputValidationError } from './toolInputValidation.js';
import { validateLocodeToolInput } from './toolInputValidation.js';
import { readLocodePartialWriteDetails } from './partialWrite.js';
import { parseDatabaseVerificationTarget } from './databaseVerification.js';
import { ontologyIntentNormalizer, ontologyWriteIntent } from './ontologyVerification.js';
import { locodeToolSearchTerms } from './locodeToolSearchTerms.js';

function artifactReadIdentity(
  ref: LocodeArtifactRef,
  type: string,
  applicationId: string,
  generation: string,
  expectedId?: string,
): Record<string, string> {
  if (
    !ref ||
    typeof ref.fileId !== 'string' ||
    !ref.fileId.trim() ||
    ref.fileType !== type ||
    (expectedId && ref.fileId !== expectedId)
  )
    throw new Error('Backend artifact identity is missing or does not match the requested target.');
  return {
    applicationId,
    generation,
    fileId: ref.fileId,
    fileType: ref.fileType,
    ...(ref.moduleId ? { moduleId: ref.moduleId } : {}),
  };
}

function isConfirmedDatabaseWrite(name: string, input: unknown): boolean {
  return (
    name.startsWith('mcp__locode_db__') &&
    isRecord(input) &&
    (input.confirmWrite === true ||
      (name === 'mcp__locode_db__publish_table' && input.confirmPublish === true))
  );
}

export interface LocodeSavedTestCaseRunInput {
  targetIds: string[];
  activate?: boolean | undefined;
  waitForCompletion?: boolean | undefined;
  timeoutMs?: number | undefined;
}

export type LocodeArtifactStageScope =
  | { paths: readonly string[] }
  | { fileIds: readonly string[] };

export interface LocodeArtifactRuntimeToolOptions {
  /** Host-owned binding/native/durable-render attestation, never exposed in tool arguments. */
  planContentProjection?:
    | ((read: {
        sessionId?: string | undefined;
        identity: Record<string, string>;
        source: string;
      }) => Promise<TaskVerificationContentProjection | undefined>)
    | undefined;
  /** Recheck host-owned selections after permission waiting, immediately before native dispatch. */
  beforeConfirmedWrite?:
    | ((name: string, input: unknown, context: ToolExecutionContext) => Promise<void>)
    | undefined;
  /** Actual workspace storage capability, independent of user authorization. Defaults to false. */
  allowReactPageFiles?: boolean | undefined;
  refreshWorkspace?: (() => Promise<unknown> | unknown) | undefined;
  /** Reconcile only the file IDs returned by a confirmed artifact commit. */
  reconcileCommittedArtifacts?:
    | ((fileIds: readonly string[]) => Promise<unknown> | unknown)
    | undefined;
  /** Check only selected drafts and their directory dependencies; never flush unrelated writes. */
  prepareArtifactStage?: ((scope: LocodeArtifactStageScope) => Promise<void>) | undefined;
  resolveArtifactReference?:
    | ((
        path: string,
        source: { version?: string | undefined; content: string },
        requireSynced?: boolean,
      ) => Promise<{
        fileId: string;
        expectedNodeRevision?: string;
        expectedContentRevision?: string;
      }>)
    | undefined;
  onConfirmedWriteSuccess?:
    | ((event: { toolName: string; input: unknown; result: unknown }) => Promise<unknown> | unknown)
    | undefined;
  /** Trusted host-side opt-in used when a .page.tsx path entry omits codePageUseCase. */
  trustedReactPageCodeUseCase?: LocodeReactPageCodeUseCase | undefined;
  runSavedTestCases?:
    | ((input: LocodeSavedTestCaseRunInput) => Promise<unknown> | unknown)
    | undefined;
  /** Embedded hosts pass session-scoped Skill reads so confirmed DB metadata writes use the same gate as stdio. */
  skillProvider?: LocodeSkillToolProvider | undefined;
  skillProviderForSession?:
    | ((sessionId: string) => LocodeSkillToolProvider | undefined)
    | undefined;
}

export function createLocodeArtifactRuntimeTools(
  service: LocodeArtifactService | undefined,
  options: LocodeArtifactRuntimeToolOptions = {},
): RuntimeTool[] {
  if (!service) return [];
  return LOCODE_INTERNAL_TOOLS.filter(
    (definition) =>
      definition.name !== LOCODE_SKILL_LIST_TOOL_NAME &&
      definition.name !== LOCODE_SKILL_READ_TOOL_NAME,
  ).map(
    (definition): RuntimeTool => ({
      ...definition,
      searchTerms: locodeToolSearchTerms(definition.name),
      description: runtimeToolDescription(
        definition.name,
        definition.description,
        options.allowReactPageFiles === true,
      ),
      inputSchema: runtimeInputSchema(
        definition.name,
        definition.inputSchema,
        options.allowReactPageFiles === true,
      ),
      effects: locodeToolEffects(definition.name),
      ...(definition.name === LOCODE_DB_READ_CONTEXT_TOOL_NAME
        ? {
            taskVerification: {
              targetKind: 'resource' as const,
              supports: (path: string) => path.startsWith('locode-db://'),
              async read(path, services, checks = []) {
                services.abortSignal.throwIfAborted();
                const target = parseDatabaseVerificationTarget(path);
                const actual = await service.readDatabaseVerification(target, services.abortSignal);
                services.abortSignal.throwIfAborted();
                const required =
                  target.layer === 'metadata'
                    ? ['/columns', '/relations', '/tableProperties']
                    : target.layer === 'physical'
                      ? ['/columns', '/primaryKeys', '/indexes', '/importedKeys', '/exportedKeys']
                      : ['/columns', '/tableProperties'];
                const missing = required.filter(
                  (pointer) =>
                    !checks.some(
                      (check) =>
                        check.pointer === pointer &&
                        (pointer === '/tableProperties'
                          ? isRecord(check.equals)
                          : Array.isArray(check.equals)),
                    ),
                );
                return {
                  expected: target,
                  actual,
                  identity: {
                    applicationId: service.applicationId,
                    generation: service.observedProjectGeneration(),
                    resourceId: target.resourceId,
                    tableId: target.tableId,
                    layer: target.layer,
                  },
                  valid: missing.length === 0,
                  details: [
                    `Fresh ${target.layer} structure for ${target.tableId}; other layers are not verified.`,
                    ...missing.map(
                      (pointer) =>
                        `Register the complete intended ${pointer} equality check; count-only or sampled checks cannot complete this target.`,
                    ),
                    ...actual.unverified.map((limit) => `Unverified: ${limit}`),
                  ],
                };
              },
            } satisfies NonNullable<RuntimeTool['taskVerification']>,
          }
        : {}),
      ...(definition.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME ||
      definition.name === LOCODE_DB_STAGE_DESIGN_DOCUMENT_TOOL_NAME
        ? {
            taskEffect: 'prepare' as const,
            taskTargets: (_input: unknown, result: { data?: unknown }) =>
              artifactVerificationPaths(result.data, 'artifacts'),
          }
        : {}),
      ...(definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME
        ? {
            taskEffect: 'save' as const,
            taskTargets: (_input: unknown, result: { data?: unknown }) =>
              artifactVerificationPaths(result.data, 'committed'),
          }
        : {}),
      ...(definition.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME
        ? {
            taskVerification: {
              supports: (path: string) =>
                /\.(api|page|mobile|flow|ontology)\.json$|\.md$/i.test(path),
              intentNormalizer: {
                id:
                  ontologyIntentNormalizer.id +
                  '+' +
                  WORKFLOW_FLOW_INTENT_NORMALIZER_ID +
                  '+' +
                  SAVED_TEST_ARTIFACT_NORMALIZER_ID,
                normalize: (intent, path) =>
                  /\.ontology\.json$/i.test(path)
                    ? ontologyIntentNormalizer.normalize(intent)
                    : /\.flow\.json$/i.test(path)
                      ? assertWorkflowFlowSaveIntent(intent)
                      : /\.(api|page|mobile)\.json$/i.test(path)
                        ? normalizeSavedTestArtifact(intent)
                        : intent,
              },
              async prepare(path, services) {
                if (/\.ontology\.json$/i.test(path)) {
                  const file = await readWorkspaceDocumentSource(path, services);
                  const definition: unknown = JSON.parse(file.source);
                  if (!isRecord(definition))
                    throw new Error('Ontology document root must be an object.');
                  return ontologyWriteIntent(definition);
                }
                if (/\.md$/i.test(path))
                  return (await readWorkspaceDocumentSource(path, services)).source;
                const hydrated = (await hydrateRuntimeArtifactsFromPaths(
                  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
                  { paths: [path] },
                  services.workspace,
                  services.currentDirectory,
                  options.trustedReactPageCodeUseCase,
                  options.allowReactPageFiles === true,
                  options,
                )) as { artifacts: LocodeArtifactInput[] };
                return /\.(api|page|mobile)\.json$/i.test(path)
                  ? normalizeSavedTestArtifact(hydrated.artifacts[0]!.content)
                  : hydrated.artifacts[0]!.content;
              },
              async read(path, services) {
                services.abortSignal.throwIfAborted();
                if (/\.ontology\.json$/i.test(path)) {
                  const file = await readWorkspaceDocumentSource(path, services);
                  const definition: unknown = JSON.parse(file.source);
                  if (!isRecord(definition))
                    throw new Error('Ontology document root must be an object.');
                  // A logical ontologyId is not the workspace/backend document ID.
                  const resolved =
                    options.resolveArtifactReference &&
                    (await options.resolveArtifactReference(file.resolvedPath, {
                      content: file.source,
                      version: file.version,
                    }));
                  const evidence = await service.readOntologyVerification(
                    resolved ? { fileId: resolved.fileId } : { path: file.path },
                    services.abortSignal,
                  );
                  return { expected: ontologyWriteIntent(definition), ...evidence };
                }
                if (/\.md$/i.test(path)) {
                  const expected = await readWorkspaceDocumentSource(path, services);
                  const resolved =
                    options.resolveArtifactReference &&
                    (await options.resolveArtifactReference(expected.resolvedPath, {
                      content: expected.source,
                      version: expected.version,
                    }));
                  const saved = await service.readFile({
                    ...(resolved ? { fileId: resolved.fileId } : { path: expected.path }),
                    fileType: 'md',
                  });
                  services.abortSignal.throwIfAborted();
                  if (typeof saved.source !== 'string')
                    throw new Error('Saved Markdown source is unavailable.');
                  const identity = artifactReadIdentity(
                    saved.ref,
                    'md',
                    service.applicationId,
                    service.observedProjectGeneration(),
                    resolved?.fileId,
                  );
                  const contentProjection =
                    isRecord(saved.ref.raw) && saved.ref.raw.docType === 'plan'
                      ? await options.planContentProjection?.({
                          sessionId: services.sessionId,
                          identity,
                          source: saved.source,
                        })
                      : undefined;
                  return {
                    expected: expected.source,
                    actual: saved.source,
                    identity,
                    ...(contentProjection ? { contentProjection } : {}),
                    valid: true,
                    details: [
                      `Markdown source read from backend document ${saved.ref.fileId}; content checks do not establish semantic correctness.`,
                    ],
                  };
                }
                const hydrated = (await hydrateRuntimeArtifactsFromPaths(
                  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
                  { paths: [path] },
                  services.workspace,
                  services.currentDirectory,
                  options.trustedReactPageCodeUseCase,
                  options.allowReactPageFiles === true,
                  options,
                )) as { artifacts: LocodeArtifactInput[] };
                const expected = hydrated.artifacts[0]!;
                const saved = await service.readFile({
                  ...(expected.fileId
                    ? { fileId: expected.fileId }
                    : expected.path !== undefined
                      ? { path: expected.path }
                      : {}),
                  fileType: expected.fileType,
                });
                services.abortSignal.throwIfAborted();
                const identity = artifactReadIdentity(
                  saved.ref,
                  expected.fileType,
                  service.applicationId,
                  service.observedProjectGeneration(),
                  expected.fileId,
                );
                const { content: intendedContent, ...expectedMetadata } = expected;
                const validation = await service.validateArtifactsWithContext([
                  {
                    ...expectedMetadata,
                    fileId: saved.ref.fileId,
                    ...(saved.content === undefined ? {} : { content: saved.content }),
                  },
                ]);
                return {
                  expected: /\.(api|page|mobile)\.json$/i.test(path)
                    ? normalizeSavedTestArtifact(intendedContent)
                    : intendedContent,
                  actual: /\.(api|page|mobile)\.json$/i.test(path)
                    ? normalizeSavedTestArtifact(saved.content)
                    : saved.content,
                  identity,
                  valid: validation.ok,
                  details: validation.issues.map((issue) => `${issue.severity}: ${issue.message}`),
                };
              },
            } satisfies NonNullable<RuntimeTool['taskVerification']>,
          }
        : {}),
      async *execute(input, context) {
        if (
          context.agentId &&
          (definition.name === LOCODE_DB_STAGE_DESIGN_DOCUMENT_TOOL_NAME ||
            (definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME &&
              isRecord(input) &&
              typeof input.stageId === 'string' &&
              input.stageId.startsWith('locode-design-stage-')))
        )
          return toolError(
            'Only the root agent may stage the application design-document selection.',
            {
              code: 'DESIGN_DOCUMENT_ROOT_REQUIRED',
            },
          );
        if (definition.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME) {
          try {
            const missing = await validateArtifactPublicationSkillReadiness(
              input,
              options.skillProviderForSession?.(context.services.sessionId) ??
                options.skillProvider,
            );
            if (missing) return toolError(JSON.stringify(missing, null, 2), missing);
          } catch (error) {
            if (error instanceof LocodeToolInputValidationError) {
              return toolError(error.message, {
                code: error.code,
                issues: error.issues,
                issueCount: error.issueCount,
                issuesTruncated: error.issuesTruncated,
              });
            }
            return toolError(`${definition.name} failed: ${errorToMessage(error)}`, input);
          }
        }
        let confirmedWrite = false;
        if (
          definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME ||
          (definition.name === LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME &&
            isRecord(input) &&
            input.confirmResolve === true) ||
          definition.name === LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME ||
          definition.name === LOCODE_MENU_COMMIT_TOOL_NAME ||
          definition.name === LOCODE_PERMISSION_COMMIT_TOOL_NAME ||
          (definition.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME &&
            isRecord(input) &&
            input.confirmPublish === true) ||
          definition.name === LOCODE_GATEWAY_RUN_TOOL_NAME ||
          definition.name === LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME ||
          definition.name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME ||
          definition.name === LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME ||
          isConfirmedDatabaseWrite(definition.name, input) ||
          (definition.name === LOCODE_MODULE_CREATE_TOOL_NAME &&
            isRecord(input) &&
            input.confirmWrite === true) ||
          (definition.name === LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME &&
            isRecord(input) &&
            input.confirmWrite === true) ||
          (isDictionaryWriteTool(definition.name) && isRecord(input) && input.confirmWrite === true)
        ) {
          const permission = yield* context.services.permissionChannel.request({
            requestId: `locode-${definition.name}-${Date.now()}`,
            toolUseId: context.toolUseId,
            toolName: definition.name,
            input,
            message:
              definition.name === LOCODE_MODULE_CREATE_TOOL_NAME
                ? '创建当前应用的业务模块（不创建菜单或权限）？'
                : definition.name === LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME
                  ? '确认由原生服务核验原操作并封存未提交证据？此操作不会重放草稿提交。'
                  : definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME
                    ? '提交已暂存的 Locode 页面/接口/流程草稿或文档（含表设计）到后台？'
                    : definition.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME
                      ? '确认发布已预览的当前接口、页面或工作流版本？不执行业务操作或数据库 DDL。'
                      : definition.name === LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME
                        ? '提交已暂存的文件复制、移动、改名或目录变更？'
                        : definition.name === LOCODE_PERMISSION_COMMIT_TOOL_NAME
                          ? '提交已审阅角色的菜单、接口及数据范围权限变更？'
                          : definition.name === LOCODE_MENU_COMMIT_TOOL_NAME
                            ? '提交已暂存的菜单变更？'
                            : definition.name === LOCODE_GATEWAY_RUN_TOOL_NAME
                              ? '执行 Locode Gateway API 进行运行时验证？'
                              : definition.name === LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME
                                ? '执行已保存的 Locode 测试用例并写回 lastRun/统计？'
                                : definition.name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME
                                  ? '写入 Locode API 测试用例到接口草稿？'
                                  : definition.name === LOCODE_DB_REVERT_TABLE_TOOL_NAME
                                    ? '根据正式基线撤销草稿变更？不会执行 DDL。'
                                    : definition.name ===
                                        LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME
                                      ? '更新选中表的元数据字段配置？'
                                      : isConfirmedDatabaseWrite(definition.name, input)
                                        ? definition.name === 'mcp__locode_db__publish_table'
                                          ? '确认按已审阅指纹发布数据库结构？此操作可能执行 DDL。'
                                          : '确认写入所选数据库的草稿或元数据？'
                                        : isDictionaryWriteTool(definition.name)
                                          ? definition.name === LOCODE_DICTIONARY_CREATE_TOOL_NAME
                                            ? '创建数据字典并关联当前应用？'
                                            : '合并更新当前租户的数据字典？'
                                          : '写入 Locode 页面测试用例到页面草稿？',
            preview: { input },
            ...(context.agentId !== undefined ? { agentId: context.agentId } : {}),
          });
          if (permission.behavior === 'deny') {
            return toolError(permission.message ?? `User rejected ${definition.name}.`, input);
          }
          confirmedWrite = true;
        } else {
          yield* noToolEvents();
        }
        let releaseConfirmedWriter: (() => void) | undefined;
        try {
          if (confirmedWrite) {
            releaseConfirmedWriter = await context.acquireWorkspaceWriter?.();
            await options.beforeConfirmedWrite?.(definition.name, input, context);
          }
          const runtimeInput =
            definition.name === LOCODE_API_SKELETON_TOOL_NAME
              ? input
              : await hydrateRuntimeArtifactsFromPaths(
                  definition.name,
                  input,
                  context.services?.workspace,
                  context.services?.currentDirectory ?? '',
                  options.trustedReactPageCodeUseCase,
                  options.allowReactPageFiles === true,
                  options,
                );
          const savedInput =
            definition.name === LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME
              ? validateLocodeToolInput(LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME, runtimeInput)
              : undefined;
          const executeSaved = (
            batch: import('@local/claude-code-agent-core/browser').BatchProgress | undefined,
          ) =>
            service.runSavedTestsWithAcceptance(
              savedInput!,
              batch,
              options.runSavedTestCases
                ? async () => {
                    const result = await runSavedTestsInHost(
                      service,
                      runtimeInput,
                      options.runSavedTestCases!,
                    );
                    try {
                      await options.prepareArtifactStage?.({
                        fileIds: savedTestRunTargetIds(savedInput!),
                      });
                    } catch (error) {
                      return withPostWriteWarning(
                        result,
                        'Test execution completed; result synchronization is uncertain. Do not rerun business operations.',
                        error,
                      );
                    }
                    return result;
                  }
                : undefined,
            );
          const explicitPlan = isRecord(runtimeInput) ? runtimeInput.acceptancePlan : undefined;
          const batchProgress = context.services.appState?.get().batchProgress;
          const result =
            definition.name === LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME
              ? explicitPlan
                ? await service.executeWithAcceptancePlan(
                    explicitPlan as import('./acceptancePlan.js').LocodeAcceptancePlanInput,
                    executeSaved,
                  )
                : await executeSaved(context.services.appState.get().batchProgress)
              : await executeLocodeArtifactTool(
                  service,
                  definition.name,
                  runtimeInput,
                  options.skillProviderForSession?.(context.services.sessionId) ??
                    options.skillProvider,
                  {
                    sessionId: context.services.sessionId,
                    signal: context.services.abortSignal,
                    ...(batchProgress !== undefined ? { batchProgress } : {}),
                  },
                );
          let output = result;
          if (
            !explicitPlan &&
            (definition.name === LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME ||
              definition.name === LOCODE_FLOW_VERIFY_APPROVAL_TOOL_NAME ||
              definition.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME ||
              definition.name === 'mcp__locode_db__publish_table')
          )
            recordBusinessAcceptanceEvidence(service, result, context.services.appState);
          const confirmedDictionaryWriteSucceeded =
            isDictionaryWriteTool(definition.name) &&
            isRecord(input) &&
            input.confirmWrite === true &&
            isRecord(result) &&
            result.confirmed === true &&
            result.requiresConfirmation === false;
          const confirmedModuleWriteSucceeded =
            definition.name === LOCODE_MODULE_CREATE_TOOL_NAME &&
            isRecord(result) &&
            result.ok === true &&
            result.readback === true &&
            result.writeAttempted === true;
          const confirmedPermissionWriteSucceeded =
            definition.name === LOCODE_PERMISSION_COMMIT_TOOL_NAME &&
            isRecord(result) &&
            result.status === 'completed' &&
            result.replayed !== true;
          const confirmedPublicationSucceeded =
            definition.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME &&
            isRecord(result) &&
            result.ok === true &&
            result.writeAttempted === true &&
            result.readback === 'observed';
          const committedRecoveryObserved =
            definition.name === LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME &&
            isRecord(result) &&
            result.ok === true &&
            result.status === 'committed' &&
            result.stageState === 'completed';
          if (
            definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME ||
            definition.name === LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME ||
            isConfirmedDatabaseWrite(definition.name, input) ||
            confirmedDictionaryWriteSucceeded ||
            confirmedModuleWriteSucceeded ||
            confirmedPermissionWriteSucceeded ||
            confirmedPublicationSucceeded ||
            committedRecoveryObserved ||
            definition.name === LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME ||
            definition.name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME ||
            definition.name === LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME
          ) {
            if (definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME) {
              const fileIds = committedArtifactFileIds(result);
              if (fileIds.length > 0 && options.reconcileCommittedArtifacts) {
                try {
                  await options.reconcileCommittedArtifacts(fileIds);
                } catch (error) {
                  output = withPostWriteWarning(
                    output,
                    '后台工件已提交；目标本地副本的同步状态未完成回读，不要重放提交',
                    error,
                  );
                }
              }
            }
            try {
              await options.refreshWorkspace?.();
            } catch (error) {
              output = withPostWriteWarning(
                output,
                '后台操作已完成，工作区同步未完成；请重试同步，不要重复提交',
                error,
              );
            }
          }
          if (confirmedDictionaryWriteSucceeded || confirmedPermissionWriteSucceeded) {
            try {
              await options.onConfirmedWriteSuccess?.({
                toolName: definition.name,
                input: runtimeInput,
                result,
              });
            } catch (error) {
              output = withPostWriteWarning(output, '后台操作已完成，界面刷新未完成', error);
            }
          }
          if (
            definition.name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME ||
            definition.name === LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME
          ) {
            output = await appendSavedTestRunResult(input, output, options);
          }
          return isLocodeExecutionFailure(definition.name, output)
            ? toolError(JSON.stringify(output, null, 2), output)
            : toolResult(JSON.stringify(output, null, 2), output);
        } catch (error) {
          if (error instanceof LocodeToolInputValidationError) {
            return toolError(error.message, {
              code: error.code,
              issues: error.issues,
              issueCount: error.issueCount,
              issuesTruncated: error.issuesTruncated,
            });
          }
          if (error instanceof LocodeWorkspaceCommitError) {
            return toolError(JSON.stringify(error.diagnostic, null, 2), {
              error: error.diagnostic,
            });
          }
          const partial = readLocodePartialWriteDetails(error);
          if (definition.name === LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME && partial) {
            const saved = isRecord(partial.result) ? partial.result : {};
            const diagnostic = {
              message: errorToMessage(error),
              completedCount: partial.completedCount,
              failureTarget: partial.failureTarget,
              ...Object.fromEntries(
                ['fileId', 'stageId', 'savedTo', 'verified', 'workspaceSynced', 'writeAcknowledged']
                  .filter((key) => Object.hasOwn(saved, key))
                  .map((key) => [key, saved[key]]),
              ),
              recovery: 'read-original-draft-and-stage',
            };
            return toolError(JSON.stringify(diagnostic, null, 2), { error: diagnostic });
          }
          return toolError(`${definition.name} failed: ${errorToMessage(error)}`, input);
        } finally {
          releaseConfirmedWriter?.();
        }
      },
    }),
  );
}

function artifactVerificationPaths(data: unknown, key: 'artifacts' | 'committed'): string[] {
  if (!isRecord(data) || data.ok === false || typeof data.stageId !== 'string') return [];
  const entries = data[key];
  if (!Array.isArray(entries)) return [];
  return [
    ...new Set(
      entries
        .filter(isRecord)
        .flatMap((entry) =>
          typeof entry.path === 'string' && entry.path.length > 0 ? [entry.path] : [],
        ),
    ),
  ];
}

function committedArtifactFileIds(result: unknown): string[] {
  if (!isRecord(result) || !Array.isArray(result.committed)) return [];
  return [
    ...new Set(
      result.committed
        .filter(isRecord)
        .flatMap((item) =>
          typeof item.fileId === 'string' && item.fileId.trim() ? [item.fileId.trim()] : [],
        ),
    ),
  ];
}

function withPostWriteWarning(result: unknown, message: string, error: unknown): unknown {
  const record = isRecord(result) ? result : { result };
  const warnings = Array.isArray(record.warnings) ? record.warnings : [];
  return { ...record, warnings: [...warnings, `${message}: ${errorToMessage(error)}`] };
}

/** Existing post-tool checkpoint persists only a fresh receipt bound to this host ledger. */
function recordBusinessAcceptanceEvidence(
  service: LocodeArtifactService,
  result: unknown,
  appState: ToolServices['appState'],
): void {
  if (!isRecord(result)) return;
  const targets = Array.isArray(result.targetResults) ? result.targetResults : [result];
  if (
    !targets.some(
      (target) =>
        isRecord(target) && isRecord(target.acceptance) && isRecord(target.acceptance.evidence),
    )
  )
    return;
  appState.set((state) => {
    if (!state.batchProgress) return state;
    try {
      const batchProgress = bindBusinessAcceptanceEvidence(
        state.batchProgress,
        result,
        service.applicationId,
        service.observedProjectGeneration(),
      );
      return batchProgress ? { ...state, batchProgress } : state;
    } catch {
      // Keep the native operation result when its acceptance epoch is unavailable.
      return state;
    }
  });
}

function isDictionaryWriteTool(name: string): boolean {
  return name === LOCODE_DICTIONARY_CREATE_TOOL_NAME || name === LOCODE_DICTIONARY_UPDATE_TOOL_NAME;
}

function runtimeToolDescription(
  name: string,
  description: string,
  allowReactPageFiles: boolean,
): string {
  if (!allowReactPageFiles) {
    description = description
      .replace(/ or (?:explicitly confirmed )?react-page TSX(?: source)?/g, '')
      .replace('/react-page', '');
  }
  if (!supportsWorkspaceArtifactPaths(name)) return description;
  description +=
    ' Workflow .flow.json ownership belongs in attrs.moduleId; select an actual business module before writing and preserve it on update. ' +
    'A root moduleId or stage argument does not set the workflow draft owner. ' +
    ' Embedded Markdown Write/Edit queues automatic workspace synchronization; new .md documents default to requirement and receive a host-allocated ID. ' +
    'For a new development plan in the browser IDE, discover mcp__locode_plan_host__create_plan and pass an explicit project-relative path, complete source and expectedAbsent:true; this creates docType plan without retyping an existing file. ' +
    'Resolve the actual saved ID/type with file_search/file_read and compare the complete backend source before source verification. ' +
    'A matching synchronized Markdown checkpoint needs no additional stage/commit. Do not allocate a replacement ID or force docType plan after Write. ' +
    'If a Markdown artifact operation is needed, use {paths:[{path:"/workspace/plan.md",fileId:"<actual saved remote id>"}]} and omit docType to preserve the stored type. ' +
    'Uncertain synchronization requires readback of the same ID, not repeated unchanged writes or commits. ' +
    'For a selected tableDesign document use {paths:[{path:"/workspace/module/design.db.json",fileId:"<actual selected docId>",docType:"tableDesign"}]}. ' +
    'Database paths require the explicit selected native docId and a matching current workspace reference. Resource IDs and graph IDs never select a document. ' +
    'Database document stage/commit preserves members and layout and does not save shared table drafts or execute DDL.';
  if (!allowReactPageFiles) {
    return (
      `${description} Embedded runtime contract: first write complete Locode JSON or Markdown files ` +
      'to the workspace, then pass only short workspace paths such as {"paths":["/workspace/module/file.page.json"]}. ' +
      'Use .page.json for pages. Do not send artifacts, content, localFiles, _raw, or a serialized file body.'
    );
  }
  return (
    `${description} Embedded runtime contract: first write each complete Locode JSON, Markdown or TSX file ` +
    'to the workspace, then pass only short workspace paths such as ' +
    '{"paths":["/workspace/module/file.page.json"]}. React pages must end exactly in ' +
    '.page.tsx and use {"path":"/workspace/module/file.page.tsx",' +
    '"codePageUseCase":"explicit-user-confirmed"} unless the trusted Runtime already ' +
    'provides that opt-in. Do not send artifacts, content, localFiles, _raw, or a serialized file body.'
  );
}

async function runSavedTestsInHost(
  service: LocodeArtifactService,
  input: unknown,
  run: NonNullable<LocodeArtifactRuntimeToolOptions['runSavedTestCases']>,
): Promise<unknown> {
  const parsed = validateLocodeToolInput(LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME, input);
  if (
    typeof parsed.applicationId === 'string' &&
    parsed.applicationId.trim() &&
    parsed.applicationId.trim() !== service.applicationId
  )
    throw new Error('Test target application does not match the current application.');
  const targetIds = savedTestRunTargetIds(parsed);
  if (targetIds.length === 0) throw new Error('A saved test target is required.');
  return await run({
    targetIds,
    activate: typeof parsed.activate === 'boolean' ? parsed.activate : true,
    waitForCompletion:
      typeof parsed.waitForCompletion === 'boolean' ? parsed.waitForCompletion : true,
    timeoutMs: typeof parsed.timeoutMs === 'number' ? parsed.timeoutMs : 120_000,
  });
}

function savedTestRunTargetIds(parsed: Record<string, unknown>): string[] {
  return [
    ...new Set(
      [
        ...(typeof parsed.fileId === 'string' ? [parsed.fileId] : []),
        ...(Array.isArray(parsed.targetIds) ? (parsed.targetIds as string[]) : []),
      ]
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  ];
}

async function appendSavedTestRunResult(
  input: unknown,
  result: unknown,
  options: LocodeArtifactRuntimeToolOptions,
): Promise<unknown> {
  if (!options.runSavedTestCases || !isRecord(result)) {
    return result;
  }
  const targetIds = resolveSavedTestTargetIds(input, result);
  if (targetIds.length === 0) {
    return result;
  }
  try {
    const testRun = await options.runSavedTestCases({
      targetIds,
      activate: true,
      waitForCompletion: true,
      timeoutMs: 120_000,
    });
    return { ...result, testRun };
  } catch (error) {
    return {
      ...result,
      testRun: {
        status: 'failed',
        error: errorToMessage(error),
      },
    };
  }
}

function runtimeInputSchema(
  name: string,
  schema: RuntimeTool['inputSchema'],
  allowReactPageFiles: boolean,
): RuntimeTool['inputSchema'] {
  if (!supportsWorkspaceArtifactPaths(name)) {
    return schema;
  }
  // The public stdio schema accepts either inline `artifacts` or `localFiles`.
  // Neither transport belongs in the embedded runtime: keeping the inherited
  // `oneOf` here would make `{ paths }` look required while still failing the
  // old artifacts/localFiles union during admission.
  const embeddedSchema = { ...schema };
  delete embeddedSchema.oneOf;
  const properties = { ...(schema.properties ?? {}) };
  delete properties.artifacts;
  delete properties.localFiles;
  const required = Array.from(
    new Set([
      ...(schema.required?.filter((field) => field !== 'artifacts' && field !== 'localFiles') ??
        []),
      'paths',
    ]),
  );
  return {
    ...embeddedSchema,
    properties: {
      ...properties,
      paths: {
        type: 'array',
        minItems: 1,
        maxItems: 20,
        items: {
          oneOf: [
            { type: 'string', minLength: 1, maxLength: 1024 },
            {
              type: 'object',
              properties: {
                path: { type: 'string', minLength: 1, maxLength: 1024 },
                fileId: {
                  type: 'string',
                  minLength: 1,
                  description:
                    'Required explicit stable native document ID for Markdown and .db.json tableDesign paths. Select the database document independently of resourceId and graph.id; reuse its current backend ID.',
                },
                docType: {
                  type: 'string',
                  enum: ['plan', 'requirement', 'tableDesign'],
                  description:
                    'Markdown uses plan/requirement; .db.json uses tableDesign. Omit only when the path fixes the database type or an existing Markdown document preserves its stored type.',
                },
                ...(allowReactPageFiles
                  ? {
                      codePageUseCase: {
                        type: 'string',
                        enum: ['explicit-user-confirmed', 'json-impractical'],
                        description:
                          'Required for .page.tsx unless the trusted embedded Runtime supplies the same opt-in.',
                      },
                    }
                  : {}),
              },
              required: ['path'],
              additionalProperties: false,
            },
          ],
        },
        description: allowReactPageFiles
          ? 'Required embedded-runtime workspace paths. .db.json and Markdown use {path,fileId,docType?}; tableDesign needs an explicitly selected docId. React pages use an exact .page.tsx path and an explicit codePageUseCase unless the trusted Runtime supplies it.'
          : 'Required embedded-runtime JSON or Markdown workspace paths. Markdown and .db.json tableDesign use {path,fileId,docType?}; database fileId is the explicitly selected docId. External stdio MCP keeps its own artifacts/localFiles contract.',
      },
    },
    required,
    additionalProperties: false,
  };
}

async function hydrateRuntimeArtifactsFromPaths(
  name: string,
  input: unknown,
  workspace:
    | {
        cwd(): string;
        resolvePath(path: string, cwd?: string): Promise<string>;
        readTextWithMetadata(
          path: string,
        ): Promise<{ exists: boolean; content: string; version?: string }>;
      }
    | undefined,
  currentDirectory: string,
  trustedReactPageCodeUseCase: LocodeReactPageCodeUseCase | undefined,
  allowReactPageFiles: boolean,
  host: Pick<LocodeArtifactRuntimeToolOptions, 'prepareArtifactStage' | 'resolveArtifactReference'>,
): Promise<unknown> {
  if (
    supportsWorkspaceApiReference(name) &&
    isRecord(input) &&
    !input.fileId &&
    typeof input.path === 'string'
  ) {
    if (!workspace) throw new Error('Workspace service is required when API paths are used.');
    const resolved = await workspace.resolvePath(input.path, currentDirectory);
    const path = workspaceRelativeArtifactPath(workspace.cwd(), resolved);
    const file = await workspace.readTextWithMetadata(resolved);
    if (!file.exists) throw new Error('Workspace artifact does not exist: ' + input.path);
    const artifact = runtimeArtifactFromFile(path, file.content, undefined, undefined);
    if (host.resolveArtifactReference)
      Object.assign(artifact, await host.resolveArtifactReference(resolved, file));
    if (
      artifact.fileType !== 'api' ||
      typeof artifact.fileId !== 'string' ||
      !artifact.fileId.trim()
    ) {
      throw new Error('API test paths require an API document with a saved id.');
    }
    return { ...input, fileId: artifact.fileId.trim() };
  }
  if (!supportsWorkspaceArtifactPaths(name)) {
    return input;
  }
  if (!isRecord(input)) {
    throw new Error(
      'Embedded Locode artifact tools accept only { paths: ["/workspace/..."] } input.',
    );
  }
  const accepted = new Set([
    'applicationId',
    'paths',
    ...(name === LOCODE_ARTIFACT_DIFF_TOOL_NAME ? ['offset', 'limit', 'expectedSnapshots'] : []),
  ]);
  const unsupported = Object.keys(input).filter((field) => !accepted.has(field));
  if (unsupported.length > 0) {
    throw new Error(
      `Embedded Locode artifact tools accept workspace paths only; unsupported field(s): ${unsupported
        .slice(0, 4)
        .join(
          ', ',
        )}. Write complete files first, then pass { paths: ["/workspace/..."] } without artifacts or content.`,
    );
  }
  if (!Array.isArray(input.paths) || input.paths.length === 0) {
    throw new Error(
      'Embedded Locode artifact tools require at least one short workspace path in paths; do not send artifact JSON in tool arguments.',
    );
  }
  if (!workspace) throw new Error('Workspace service is required when artifact paths are used.');
  const entries = input.paths.map((candidate) => {
    if (!allowReactPageFiles && isRecord(candidate) && candidate.codePageUseCase !== undefined) {
      throw new Error('This workspace does not support React page files; use a .page.json page.');
    }
    const entry = runtimeArtifactPathEntry(candidate);
    const path = entry.path;
    if (!allowReactPageFiles && path.toLowerCase().endsWith('.tsx')) {
      throw new Error('This workspace does not support React page files; use a .page.json page.');
    }
    return entry;
  });
  const artifacts: unknown[] = [];
  if (name === LOCODE_ARTIFACT_STAGE_TOOL_NAME && host.prepareArtifactStage) {
    // Unsaved flow drafts need an actionable owner diagnostic before the host flushes them.
    // These reads are preflight only; staging rereads content and versions after synchronization.
    for (const entry of entries.filter((item) => /\.flow\.json$/i.test(item.path))) {
      const resolved = await workspace.resolvePath(entry.path, currentDirectory);
      const projectPath = workspaceRelativeArtifactPath(workspace.cwd(), resolved);
      const file = await workspace.readTextWithMetadata(resolved);
      if (!file.exists) throw new Error(`Workspace artifact does not exist: ${entry.path}`);
      runtimeArtifactFromFile(projectPath, file.content, undefined, undefined);
    }
    await host.prepareArtifactStage({ paths: entries.map((entry) => entry.path) });
  }
  for (const entry of entries) {
    const path = entry.path;
    const resolved = await workspace.resolvePath(path, currentDirectory);
    const file = await workspace.readTextWithMetadata(resolved);
    if (!file.exists) throw new Error(`Workspace artifact does not exist: ${path}`);
    const projectPath = workspaceRelativeArtifactPath(workspace.cwd(), resolved);
    const artifact = runtimeArtifactFromFile(
      projectPath,
      file.content,
      entry.codePageUseCase,
      trustedReactPageCodeUseCase,
      entry.fileId,
      entry.docType,
    );
    if (artifact.fileType === 'db' && !host.resolveArtifactReference)
      throw new Error('Database document paths require native workspace identity resolution.');
    if (host.resolveArtifactReference) {
      const reference = await host.resolveArtifactReference(
        resolved,
        file,
        name === LOCODE_ARTIFACT_STAGE_TOOL_NAME,
      );
      if (artifact.fileType === 'db' && reference.fileId !== artifact.fileId)
        throw new Error('Selected database docId does not match the native workspace path.');
      Object.assign(artifact, reference);
      if (artifact.fileType === 'flow')
        artifact.content = bindWorkflowFlowSaveIntent(artifact.content, {
          id: reference.fileId,
        });
      else if (artifact.fileType !== 'db' && isRecord(artifact.content))
        artifact.content = { ...artifact.content, id: reference.fileId };
    }
    artifacts.push(artifact);
  }
  const rest = { ...input };
  delete rest.paths;
  return { ...rest, artifacts };
}

function runtimeArtifactPathEntry(candidate: unknown): {
  path: string;
  codePageUseCase?: LocodeReactPageCodeUseCase;
  fileId?: string;
  docType?: 'plan' | 'requirement' | 'tableDesign';
} {
  if (typeof candidate === 'string') {
    if (!candidate.trim()) throw new Error('Runtime artifact paths must be non-empty strings.');
    return { path: candidate.trim() };
  }
  if (!isRecord(candidate)) {
    throw new Error('Runtime artifact paths must be strings or { path, codePageUseCase } objects.');
  }
  const unsupported = Object.keys(candidate).filter(
    (field) => !['path', 'codePageUseCase', 'fileId', 'docType'].includes(field),
  );
  if (unsupported.length > 0) {
    throw new Error(
      `Runtime artifact path entries contain unsupported field(s): ${unsupported
        .slice(0, 4)
        .join(', ')}.`,
    );
  }
  if (typeof candidate.path !== 'string' || !candidate.path.trim()) {
    throw new Error('Runtime artifact path entry.path must be a non-empty string.');
  }
  if (
    candidate.fileId !== undefined &&
    (typeof candidate.fileId !== 'string' || !candidate.fileId.trim())
  ) {
    throw new Error('Document fileId must be a non-empty stable native document ID.');
  }
  if (
    candidate.path.toLowerCase().endsWith('.db.json') &&
    typeof candidate.fileId === 'string' &&
    candidate.fileId !== candidate.fileId.trim()
  )
    throw new Error('Database document docId must be exact, without surrounding whitespace.');
  if (
    candidate.docType !== undefined &&
    candidate.docType !== 'plan' &&
    candidate.docType !== 'requirement' &&
    candidate.docType !== 'tableDesign'
  ) {
    throw new Error('Document docType must be plan, requirement or tableDesign.');
  }
  if (
    candidate.codePageUseCase !== undefined &&
    !isReactPageCodeUseCase(candidate.codePageUseCase)
  ) {
    throw new Error(
      'Runtime React page codePageUseCase must be explicit-user-confirmed or json-impractical.',
    );
  }
  return {
    path: candidate.path.trim(),
    ...(typeof candidate.fileId === 'string' ? { fileId: candidate.fileId.trim() } : {}),
    ...(candidate.docType
      ? { docType: candidate.docType as 'plan' | 'requirement' | 'tableDesign' }
      : {}),
    ...(candidate.codePageUseCase
      ? { codePageUseCase: candidate.codePageUseCase as LocodeReactPageCodeUseCase }
      : {}),
  };
}

function runtimeArtifactFromFile(
  path: string,
  source: string,
  entryCodePageUseCase: LocodeReactPageCodeUseCase | undefined,
  trustedReactPageCodeUseCase: LocodeReactPageCodeUseCase | undefined,
  fileId?: string,
  docType?: 'plan' | 'requirement' | 'tableDesign',
): Record<string, unknown> {
  const normalized = path.replace(/\\/g, '/').toLowerCase();
  if (normalized.endsWith('.md')) {
    if (docType === 'tableDesign')
      throw new Error('Markdown document paths cannot use tableDesign.');
    if (entryCodePageUseCase !== undefined) {
      throw new Error('codePageUseCase is only valid for exact .page.tsx workspace paths.');
    }
    if (!fileId) {
      throw new Error(
        'Markdown paths require an explicit stable fileId. Resolve the existing remote ID before updating; allocate an ID only for a new document.',
      );
    }
    return { fileType: 'md', path, fileId, source, ...(docType ? { docType } : {}) };
  }
  if (normalized.endsWith('.db.json')) {
    if (entryCodePageUseCase !== undefined)
      throw new Error('codePageUseCase is only valid for exact .page.tsx workspace paths.');
    if (!fileId || fileId !== fileId.trim())
      throw new Error('Database document paths require an explicit selected stable docId.');
    if (docType !== undefined && docType !== 'tableDesign')
      throw new Error('Database document paths require tableDesign.');
    let content: unknown;
    try {
      content = JSON.parse(source);
    } catch {
      throw new Error(`Workspace database design is not valid JSON: ${path}`);
    }
    if (
      !isRecord(content) ||
      content.type !== 'database-er-module-table-design' ||
      content.version !== 2 ||
      content.format !== 'unified' ||
      !Array.isArray(content.resources) ||
      !Array.isArray(content.tables) ||
      !isRecord(content.graph)
    )
      throw new Error(
        'Database document paths require the complete current V2 tableDesign envelope.',
      );
    return { fileType: 'db', path, fileId, docType: 'tableDesign', content };
  }
  if (fileId !== undefined || docType !== undefined) {
    throw new Error(
      'Path entry fileId and docType are only supported for Markdown or .db.json tableDesign; other JSON identity comes from its content.',
    );
  }
  if (normalized.endsWith('.page.tsx')) {
    const codePageUseCase = entryCodePageUseCase ?? trustedReactPageCodeUseCase;
    if (!isReactPageCodeUseCase(codePageUseCase)) {
      throw new Error(
        'Embedded .page.tsx requires codePageUseCase: explicit-user-confirmed or json-impractical.',
      );
    }
    if (!source.trim()) throw new Error(`Workspace React page is empty: ${path}`);
    return { fileType: 'react-page', path, source, codePageUseCase };
  }
  if (normalized.endsWith('.tsx')) {
    throw new Error(`Embedded React page paths must end exactly with .page.tsx: ${path}`);
  }
  if (entryCodePageUseCase !== undefined) {
    throw new Error('codePageUseCase is only valid for exact .page.tsx workspace paths.');
  }
  const fileType = normalized.endsWith('.mobile.json')
    ? 'mobile'
    : normalized.endsWith('.api.json')
      ? 'api'
      : normalized.endsWith('.flow.json')
        ? 'flow'
        : normalized.endsWith('.page.json')
          ? 'page'
          : undefined;
  if (!fileType) throw new Error(`Cannot infer Locode artifact type from path: ${path}`);
  let content: unknown;
  try {
    content = JSON.parse(source);
  } catch {
    throw new Error(`Workspace artifact is not valid JSON: ${path}`);
  }
  if (!isRecord(content)) throw new Error(`Workspace artifact root must be an object: ${path}`);
  const moduleId =
    fileType === 'flow'
      ? isRecord(content.attrs)
        ? content.attrs.moduleId
        : undefined
      : content.moduleId;
  if (fileType === 'flow' && (typeof moduleId !== 'string' || !moduleId.trim())) {
    throw new Error(
      `FLOW_MODULE_REQUIRED ${path}: Set attrs.moduleId to the actual workflow business module before saving.`,
    );
  }
  const authored = fileType === 'flow' ? assertWorkflowFlowSaveIntent(content) : content;

  return {
    fileType,
    path,
    content: authored,
    ...(typeof authored.id === 'string' ? { fileId: authored.id } : {}),
    ...(typeof authored.name === 'string' ? { name: authored.name } : {}),
    ...(typeof moduleId === 'string' ? { moduleId } : {}),
  };
}

function isReactPageCodeUseCase(value: unknown): value is LocodeReactPageCodeUseCase {
  return value === 'explicit-user-confirmed' || value === 'json-impractical';
}

function resolveSavedTestTargetIds(input: unknown, result: Record<string, unknown>): string[] {
  const ids = [
    typeof result.fileId === 'string' ? result.fileId : undefined,
    typeof result.targetFileId === 'string' ? result.targetFileId : undefined,
    isRecord(input) && typeof input.fileId === 'string' ? input.fileId : undefined,
    isRecord(input) && typeof input.targetFileId === 'string' ? input.targetFileId : undefined,
  ].filter((value): value is string => Boolean(value?.trim()));
  return Array.from(new Set(ids.map((id) => id.trim())));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toolResult(content: string, data?: unknown): ToolExecutionResult {
  return { content, ...(data !== undefined ? { data } : {}) };
}

function toolError(content: string, data?: unknown): ToolExecutionResult {
  return { content, isError: true, ...(data !== undefined ? { data } : {}) };
}

function errorToMessage(error: unknown): string {
  return sanitizeLocodeMcpMessage(error);
}

async function* noToolEvents(shouldYield = false): AsyncGenerator<never, void> {
  if (shouldYield) yield undefined as never;
}

async function readWorkspaceDocumentSource(
  path: string,
  services: Parameters<NonNullable<RuntimeTool['taskVerification']>['read']>[1],
): Promise<{ path: string; resolvedPath: string; source: string; version?: string | undefined }> {
  services.abortSignal.throwIfAborted();
  const workspace = services.workspace;
  if (!workspace) throw new Error('Document verification requires a workspace.');
  const resolved = await workspace.resolvePath(path, services.currentDirectory);
  const projectPath = workspaceRelativeArtifactPath(workspace.cwd(), resolved);
  const file = await workspace.readTextWithMetadata(resolved);
  if (!file.exists) throw new Error(`Workspace artifact does not exist: ${path}`);
  return { path: projectPath, resolvedPath: resolved, source: file.content, version: file.version };
}

function workspaceRelativeArtifactPath(workspaceRoot: string, resolved: string): string {
  const root = workspaceRoot.replace(/\\/g, '/').replace(/\/+$/, '');
  const normalizedPath = resolved.replace(/\\/g, '/');
  const prefix = root + '/';
  const inWorkspace = /^[A-Za-z]:\//.test(root)
    ? normalizedPath.toLowerCase().startsWith(prefix.toLowerCase())
    : normalizedPath.startsWith(prefix);
  if (!inWorkspace) throw new Error('Artifact path is outside the workspace root.');
  return normalizedPath.slice(prefix.length);
}
