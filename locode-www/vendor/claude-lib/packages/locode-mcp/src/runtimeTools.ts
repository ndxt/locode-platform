import type { RuntimeTool, ToolExecutionResult } from '@local/claude-code-agent-runtime/browser';
import type { LocodeArtifactService } from './artifactService.js';
import {
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_TOOLS,
  LOCODE_GATEWAY_RUN_TOOL_NAME,
  LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
  LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
} from './toolDefinitions.js';
import { executeLocodeArtifactTool } from './toolHandlers.js';

export function createLocodeArtifactRuntimeTools(
  service: LocodeArtifactService | undefined,
  options: { refreshWorkspace?: (() => Promise<unknown> | unknown) | undefined } = {},
): RuntimeTool[] {
  if (!service) return [];
  return LOCODE_ARTIFACT_TOOLS.map(
    (definition): RuntimeTool => ({
      ...definition,
      async *execute(input, context) {
        if (
          definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME ||
          definition.name === LOCODE_GATEWAY_RUN_TOOL_NAME ||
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
                : definition.name === LOCODE_GATEWAY_RUN_TOOL_NAME
                  ? '执行 Locode Gateway API 进行运行时验证？'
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
          if (
            definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME ||
            definition.name === LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME ||
            definition.name === LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME
          ) {
            await options.refreshWorkspace?.();
          }
          return toolResult(JSON.stringify(result, null, 2), result);
        } catch (error) {
          return toolError(`${definition.name} failed: ${errorToMessage(error)}`, input);
        }
      },
    }),
  );
}

function toolResult(content: string, data?: unknown): ToolExecutionResult {
  return { content, ...(data !== undefined ? { data } : {}) };
}

function toolError(content: string, data?: unknown): ToolExecutionResult {
  return { content, isError: true, ...(data !== undefined ? { data } : {}) };
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function* noToolEvents(shouldYield = false): AsyncGenerator<never, void> {
  if (shouldYield) yield undefined as never;
}
