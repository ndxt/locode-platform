import type { RuntimeTool, ToolExecutionResult } from '@local/claude-code-agent-runtime/browser';

export const LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME = 'mcp__locode_test__run_saved_test_cases';

export interface LocodeSavedTestCaseRunInput {
  targetIds: string[];
  activate?: boolean | undefined;
  waitForCompletion?: boolean | undefined;
  timeoutMs?: number | undefined;
}

export interface LocodeTestRuntimeToolBridge {
  runSavedTestCases?:
    | ((input: LocodeSavedTestCaseRunInput) => Promise<unknown> | unknown)
    | undefined;
}

type LocodeTestRuntimeToolBridgeWithRunner = {
  runSavedTestCases: (input: LocodeSavedTestCaseRunInput) => Promise<unknown> | unknown;
};

export function createLocodeTestRuntimeTools(
  bridge?: LocodeTestRuntimeToolBridge | undefined,
): RuntimeTool[] {
  if (!bridge?.runSavedTestCases) return [];
  return [createRunSavedTestCasesTool(bridge as LocodeTestRuntimeToolBridgeWithRunner)];
}

function createRunSavedTestCasesTool(bridge: LocodeTestRuntimeToolBridgeWithRunner): RuntimeTool {
  return {
    name: LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME,
    description:
      'Run saved Locode Test Center test cases for one or more page/API target files through the editor host, opening the Test Center tab and returning compact pass/fail details for repair loops.',
    inputSchema: {
      type: 'object',
      properties: {
        targetIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Target page/API file ids to run in Test Center.',
        },
        fileId: {
          type: 'string',
          description: 'Convenience single target file id. Used when targetIds is omitted.',
        },
        activate: { type: 'boolean' },
        waitForCompletion: { type: 'boolean' },
        timeoutMs: { type: 'number' },
      },
      additionalProperties: false,
    },
    async *execute(input, context) {
      const normalized = normalizeInput(input);
      if (normalized.targetIds.length === 0) {
        return toolError('No targetIds or fileId provided for saved test-case run.', input);
      }
      const permission = yield* context.services.permissionChannel.request({
        requestId: `locode-${LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME}-${Date.now()}`,
        toolUseId: context.toolUseId,
        toolName: LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME,
        input: normalized,
        message: '运行 Locode 测试中心已保存用例，并写回执行结果？',
        preview: { input: normalized },
        agentId: context.agentId,
      });
      if (permission.behavior === 'deny') {
        return toolError(permission.message ?? 'User rejected saved test-case run.', normalized);
      }

      try {
        const result = await bridge.runSavedTestCases(normalized);
        return toolResult(JSON.stringify(result, null, 2), result);
      } catch (error) {
        return toolError(
          `${LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME} failed: ${errorToMessage(error)}`,
          normalized,
        );
      }
    },
  };
}

function normalizeInput(input: unknown): LocodeSavedTestCaseRunInput {
  const record = isRecord(input) ? input : {};
  const targetIds = Array.isArray(record.targetIds)
    ? record.targetIds
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
  if (targetIds.length === 0 && typeof record.fileId === 'string' && record.fileId.trim()) {
    targetIds.push(record.fileId.trim());
  }
  const timeoutMs =
    typeof record.timeoutMs === 'number' &&
    Number.isFinite(record.timeoutMs) &&
    record.timeoutMs > 0
      ? Math.floor(record.timeoutMs)
      : 120_000;
  return {
    targetIds: Array.from(new Set(targetIds)),
    activate: record.activate !== false,
    waitForCompletion: record.waitForCompletion !== false,
    timeoutMs,
  };
}

function toolResult(content: string, data?: unknown): ToolExecutionResult {
  return { content, ...(data !== undefined ? { data } : {}) };
}

function toolError(content: string, data?: unknown): ToolExecutionResult {
  return { content, isError: true, ...(data !== undefined ? { data } : {}) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
