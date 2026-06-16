import type { RuntimeTool, ToolExecutionResult } from '@local/claude-code-agent-runtime/browser';
import type { LocodeArtifactService } from './artifactService.js';
import { LOCODE_ARTIFACT_COMMIT_TOOL_NAME, LOCODE_ARTIFACT_TOOLS } from './toolDefinitions.js';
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
        if (definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME) {
          const permission = yield* context.services.permissionChannel.request({
            requestId: `locode-artifact-${Date.now()}`,
            toolUseId: context.toolUseId,
            toolName: definition.name,
            input,
            message: '提交已暂存的 Locode 页面/接口/流程草稿到后台？',
            preview: { input },
            agentId: context.agentId,
          });
          if (permission.behavior === 'deny') {
            return toolError(permission.message ?? 'User rejected Locode artifact commit.', input);
          }
        } else {
          yield* noToolEvents();
        }
        try {
          const result = await executeLocodeArtifactTool(service, definition.name, input);
          if (definition.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME) {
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
