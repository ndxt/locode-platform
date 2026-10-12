import type { RuntimeTool, ToolExecutionResult } from '@local/claude-code-agent-runtime/browser';

export const LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME = 'mcp__locode_menu__get_sync_context';

const GET_SYNC_CONTEXT_COMMAND = 'permission.menu.getSyncContext';

export interface LocodeMenuMcpToolBridge {
  executeCommand(commandId: string, payload?: unknown): Promise<unknown> | unknown;
}

export function createLocodeMenuMcpTools(
  bridge?: LocodeMenuMcpToolBridge | undefined,
): RuntimeTool[] {
  if (!bridge?.executeCommand) return [];
  return [createGetSyncContextTool(bridge)];
}

function createGetSyncContextTool(bridge: LocodeMenuMcpToolBridge): RuntimeTool {
  return {
    name: LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME,
    description:
      'Read the current editor application menu context, assignable roles, and page options. This host-only UI discovery tool does not grant permissions or write menus. Use canonical menu stage/commit and permission stage/commit with the reviewed role fingerprint for generated changes.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    effects: { workspace: 'none', external: 'read' },
    async *execute(_input, context) {
      const permission = yield* context.services.permissionChannel.request({
        requestId: createRequestId(),
        toolUseId: context.toolUseId,
        toolName: LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME,
        input: {},
        message: '读取后台菜单同步上下文？',
        preview: {
          command: GET_SYNC_CONTEXT_COMMAND,
        },
        agentId: context.agentId,
      });
      if (permission.behavior === 'deny') {
        return toolError(permission.message ?? 'User rejected menu sync context read.');
      }

      try {
        const result = await bridge.executeCommand(GET_SYNC_CONTEXT_COMMAND);
        return toolResult('Loaded live Locode menu sync context.', result);
      } catch (error) {
        return toolError(
          `${LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME} failed: ${errorToMessage(error)}`,
        );
      }
    },
  };
}

function toolResult(content: string, data?: unknown): ToolExecutionResult {
  return {
    content,
    ...(data !== undefined ? { data } : {}),
  };
}

function toolError(content: string, data?: unknown): ToolExecutionResult {
  return {
    content,
    isError: true,
    ...(data !== undefined ? { data } : {}),
  };
}

function createRequestId(): string {
  return `locode-menu-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
