import type { RuntimeTool, ToolExecutionResult } from '@local/claude-code-agent-runtime/browser';
import type { LocodeArtifactService } from './artifactService.js';
import {
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_APPLICATION_MAP_COMMIT_TOOL_NAME,
  LOCODE_INTERNAL_TOOLS,
  LOCODE_GATEWAY_RUN_TOOL_NAME,
  LOCODE_SKILL_LIST_TOOL_NAME,
  LOCODE_SKILL_READ_TOOL_NAME,
  LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
} from './toolDefinitions.js';
import { executeLocodeArtifactTool } from './toolHandlers.js';
import { sanitizeLocodeMcpMessage } from './outputSanitizer.js';

export interface LocodeSavedTestCaseRunInput {
  targetIds: string[];
  activate?: boolean | undefined;
  waitForCompletion?: boolean | undefined;
  timeoutMs?: number | undefined;
}

export interface LocodeArtifactRuntimeToolOptions {
  refreshWorkspace?: (() => Promise<unknown> | unknown) | undefined;
  runSavedTestCases?:
    | ((input: LocodeSavedTestCaseRunInput) => Promise<unknown> | unknown)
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
      async *execute(input, context) {
        if (
          definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME ||
          definition.name === LOCODE_APPLICATION_MAP_COMMIT_TOOL_NAME ||
          definition.name === LOCODE_GATEWAY_RUN_TOOL_NAME ||
          definition.name === LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME ||
          definition.name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME ||
          definition.name === LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME
        ) {
          const permission = yield* context.services.permissionChannel.request({
            requestId: `locode-${definition.name}-${Date.now()}`,
            toolUseId: context.toolUseId,
            toolName: definition.name,
            input,
            message:
              definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME
                ? '提交已暂存的 Locode 页面/接口/流程草稿到后台？'
                : definition.name === LOCODE_APPLICATION_MAP_COMMIT_TOOL_NAME
                  ? '提交已暂存的应用网站地图草稿？此操作不会确认基线。'
                  : definition.name === LOCODE_GATEWAY_RUN_TOOL_NAME
                    ? '执行 Locode Gateway API 进行运行时验证？'
                    : definition.name === LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME
                      ? '执行已保存的 Locode 测试用例并写回 lastRun/统计？'
                      : definition.name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME
                        ? '写入 Locode API 测试用例到接口草稿？'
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
          const result = await executeLocodeArtifactTool(service, definition.name, input);
          let output = result;
          if (
            definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME ||
            definition.name === LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME ||
            definition.name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME ||
            definition.name === LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME
          ) {
            await options.refreshWorkspace?.();
          }
          if (
            definition.name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME ||
            definition.name === LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME
          ) {
            output = await appendSavedTestRunResult(input, result, options);
          }
          return toolResult(JSON.stringify(output, null, 2), output);
        } catch (error) {
          return toolError(`${definition.name} failed: ${errorToMessage(error)}`, input);
        }
      },
    }),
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
