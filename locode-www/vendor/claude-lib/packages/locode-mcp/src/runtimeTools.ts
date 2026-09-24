import type { RuntimeTool, ToolExecutionResult } from '@local/claude-code-agent-runtime/browser';
import type { LocodeArtifactService } from './artifactService.js';
import type { LocodeReactPageCodeUseCase } from './types.js';
import {
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
  LOCODE_MENU_COMMIT_TOOL_NAME,
  LOCODE_INTERNAL_TOOLS,
  LOCODE_GATEWAY_RUN_TOOL_NAME,
  LOCODE_SKILL_LIST_TOOL_NAME,
  LOCODE_SKILL_READ_TOOL_NAME,
  LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_READ_API_TEST_CONTEXT_TOOL_NAME,
  LOCODE_TEST_VALIDATE_API_STATIC_TOOL_NAME,
  LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
} from './toolDefinitions.js';
import { executeLocodeArtifactTool, type LocodeSkillToolProvider } from './toolHandlers.js';
export type { LocodeSkillToolProvider } from './toolHandlers.js';
import { sanitizeLocodeMcpMessage } from './outputSanitizer.js';
import { LocodeWorkspaceCommitError } from './workspaceCommitFailure.js';

export interface LocodeSavedTestCaseRunInput {
  targetIds: string[];
  activate?: boolean | undefined;
  waitForCompletion?: boolean | undefined;
  timeoutMs?: number | undefined;
}

export interface LocodeArtifactRuntimeToolOptions {
  /** Actual workspace storage capability, independent of user authorization. Defaults to false. */
  allowReactPageFiles?: boolean | undefined;
  refreshWorkspace?: (() => Promise<unknown> | unknown) | undefined;
  /** Embedded VFS hosts must settle their saved drafts before the backend captures stage versions. */
  prepareArtifactStage?: (() => Promise<void>) | undefined;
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
      async *execute(input, context) {
        if (
          definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME ||
          definition.name === LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME ||
          definition.name === LOCODE_MENU_COMMIT_TOOL_NAME ||
          definition.name === LOCODE_GATEWAY_RUN_TOOL_NAME ||
          definition.name === LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME ||
          definition.name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME ||
          definition.name === LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME ||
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
              definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME
                ? '提交已暂存的 Locode 页面/接口/流程草稿到后台？'
                : definition.name === LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME
                  ? '提交已暂存的文件复制、移动、改名或目录变更？'
                  : definition.name === LOCODE_MENU_COMMIT_TOOL_NAME
                    ? '提交已暂存的菜单变更？'
                    : definition.name === LOCODE_GATEWAY_RUN_TOOL_NAME
                      ? '执行 Locode Gateway API 进行运行时验证？'
                      : definition.name === LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME
                        ? '执行已保存的 Locode 测试用例并写回 lastRun/统计？'
                        : definition.name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME
                          ? '写入 Locode API 测试用例到接口草稿？'
                          : definition.name === LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME
                            ? '更新选中表的元数据字段配置？'
                            : isDictionaryWriteTool(definition.name)
                              ? definition.name === LOCODE_DICTIONARY_CREATE_TOOL_NAME
                                ? '创建数据字典并关联当前应用？'
                                : '合并更新当前租户的数据字典？'
                              : '写入 Locode 页面测试用例到页面草稿？',
            preview: { input },
            agentId: context.agentId,
          });
          if (permission.behavior === 'deny') {
            return toolError(permission.message ?? `User rejected ${definition.name}.`, input);
          }
        } else {
          yield* noToolEvents();
        }
        try {
          const runtimeInput = await hydrateRuntimeArtifactsFromPaths(
            definition.name,
            input,
            context.services?.workspace,
            context.services?.currentDirectory ?? '',
            options.trustedReactPageCodeUseCase,
            options.allowReactPageFiles === true,
            options,
          );
          const result = await executeLocodeArtifactTool(
            service,
            definition.name,
            runtimeInput,
            options.skillProviderForSession?.(context.services.sessionId) ?? options.skillProvider,
          );
          let output = result;
          const confirmedDictionaryWriteSucceeded =
            isDictionaryWriteTool(definition.name) &&
            isRecord(input) &&
            input.confirmWrite === true &&
            isRecord(result) &&
            result.confirmed === true &&
            result.requiresConfirmation === false;
          if (
            definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME ||
            definition.name === LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME ||
            (definition.name === LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME &&
              isRecord(input) &&
              input.confirmWrite === true) ||
            confirmedDictionaryWriteSucceeded ||
            definition.name === LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME ||
            definition.name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME ||
            definition.name === LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME
          ) {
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
          if (confirmedDictionaryWriteSucceeded) {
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
          return toolResult(JSON.stringify(output, null, 2), output);
        } catch (error) {
          if (error instanceof LocodeWorkspaceCommitError) {
            return toolError(JSON.stringify(error.diagnostic, null, 2), {
              error: error.diagnostic,
            });
          }
          return toolError(`${definition.name} failed: ${errorToMessage(error)}`, input);
        }
      },
    }),
  );
}

function withPostWriteWarning(result: unknown, message: string, error: unknown): unknown {
  const record = isRecord(result) ? result : { result };
  const warnings = Array.isArray(record.warnings) ? record.warnings : [];
  return { ...record, warnings: [...warnings, `${message}: ${errorToMessage(error)}`] };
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
  if (!allowReactPageFiles) {
    return (
      `${description} Embedded runtime contract: first write complete Locode JSON files ` +
      'to the workspace, then pass only short workspace paths such as {"paths":["/workspace/module/file.page.json"]}. ' +
      'Use .page.json for pages. Do not send artifacts, content, localFiles, _raw, or a serialized file body.'
    );
  }
  return (
    `${description} Embedded runtime contract: first write each complete Locode JSON or TSX file ` +
    'to the workspace, then pass only short workspace paths such as ' +
    '{"paths":["/workspace/module/file.page.json"]}. React pages must end exactly in ' +
    '.page.tsx and use {"path":"/workspace/module/file.page.tsx",' +
    '"codePageUseCase":"explicit-user-confirmed"} unless the trusted Runtime already ' +
    'provides that opt-in. Do not send artifacts, content, localFiles, _raw, or a serialized file body.'
  );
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
          ? 'Required embedded-runtime workspace paths. JSON artifacts may use short string paths. React pages must use an exact .page.tsx path and an explicit codePageUseCase unless the trusted Runtime supplies it.'
          : 'Required embedded-runtime JSON workspace paths. External stdio MCP keeps its own artifacts/localFiles contract.',
      },
    },
    required,
    additionalProperties: false,
  };
}

function locodeToolEffects(name: string): NonNullable<RuntimeTool['effects']> {
  const pathRead = supportsWorkspaceArtifactPaths(name) || supportsWorkspaceApiReference(name);
  const externalWrite =
    name === LOCODE_ARTIFACT_STAGE_TOOL_NAME ||
    name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME ||
    /__(stage|commit|save|delete|insert|update|publish|run|execute|create|revoke)(?:_|$)/.test(
      name,
    );
  return {
    workspace: pathRead ? 'read' : 'none',
    external: externalWrite ? 'write' : 'read',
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
  const unsupported = Object.keys(input).filter(
    (field) => field !== 'applicationId' && field !== 'paths',
  );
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
  if (name === LOCODE_ARTIFACT_STAGE_TOOL_NAME) await host.prepareArtifactStage?.();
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
    );
    if (host.resolveArtifactReference) {
      const reference = await host.resolveArtifactReference(
        resolved,
        file,
        name === LOCODE_ARTIFACT_STAGE_TOOL_NAME,
      );
      Object.assign(artifact, reference);
      if (isRecord(artifact.content))
        artifact.content = { ...artifact.content, id: reference.fileId };
    }
    artifacts.push(artifact);
  }
  const rest = { ...input };
  delete rest.paths;
  return { ...rest, artifacts };
}

function supportsWorkspaceArtifactPaths(name: string): boolean {
  return [
    LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
    LOCODE_ARTIFACT_DIFF_TOOL_NAME,
    LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  ].includes(name);
}

function runtimeArtifactPathEntry(candidate: unknown): {
  path: string;
  codePageUseCase?: LocodeReactPageCodeUseCase;
} {
  if (typeof candidate === 'string') {
    if (!candidate.trim()) throw new Error('Runtime artifact paths must be non-empty strings.');
    return { path: candidate.trim() };
  }
  if (!isRecord(candidate)) {
    throw new Error('Runtime artifact paths must be strings or { path, codePageUseCase } objects.');
  }
  const unsupported = Object.keys(candidate).filter(
    (field) => field !== 'path' && field !== 'codePageUseCase',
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
    candidate.codePageUseCase !== undefined &&
    !isReactPageCodeUseCase(candidate.codePageUseCase)
  ) {
    throw new Error(
      'Runtime React page codePageUseCase must be explicit-user-confirmed or json-impractical.',
    );
  }
  return {
    path: candidate.path.trim(),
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
): Record<string, unknown> {
  const normalized = path.replace(/\\/g, '/').toLowerCase();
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
  return {
    fileType,
    path,
    content,
    ...(typeof content.id === 'string' ? { fileId: content.id } : {}),
    ...(typeof content.name === 'string' ? { name: content.name } : {}),
    ...(typeof content.moduleId === 'string' ? { moduleId: content.moduleId } : {}),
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

function supportsWorkspaceApiReference(name: string): boolean {
  return [
    LOCODE_TEST_READ_API_TEST_CONTEXT_TOOL_NAME,
    LOCODE_TEST_VALIDATE_API_STATIC_TOOL_NAME,
  ].includes(name);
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
