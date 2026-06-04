import type { RuntimeTool, ToolExecutionResult } from '@local/claude-code-agent-runtime/browser';

export const LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME = 'mcp__locode_menu__get_sync_context';
export const LOCODE_MENU_SYNC_GENERATED_MENUS_TOOL_NAME = 'mcp__locode_menu__sync_generated_menus';

const GET_SYNC_CONTEXT_COMMAND = 'permission.menu.getSyncContext';
const SYNC_GENERATED_MENUS_COMMAND = 'permission.menu.syncGeneratedMenus';

export interface LocodeMenuMcpToolBridge {
  executeCommand(commandId: string, payload?: unknown): Promise<unknown> | unknown;
  refreshWorkspace?: (() => Promise<unknown> | unknown) | undefined;
}

type MenuSyncInput = {
  menus?: unknown;
  menuRoleGrants?: unknown;
  openAfterSync?: unknown;
};

export function createLocodeMenuMcpTools(
  bridge?: LocodeMenuMcpToolBridge | undefined,
): RuntimeTool[] {
  if (!bridge?.executeCommand) return [];
  return [createGetSyncContextTool(bridge), createSyncGeneratedMenusTool(bridge)];
}

function createGetSyncContextTool(bridge: LocodeMenuMcpToolBridge): RuntimeTool {
  return {
    name: LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME,
    description:
      'Read the live Locode backend menu synchronization context through the editor host. Use this before creating or modifying backend menus so generated menu ids reuse existing moduleId values, page bindings use existing page ids, and role grants use existing role codes.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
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

function createSyncGeneratedMenusTool(bridge: LocodeMenuMcpToolBridge): RuntimeTool {
  return {
    name: LOCODE_MENU_SYNC_GENERATED_MENUS_TOOL_NAME,
    description:
      'Synchronize generated Locode menus to the live backend ModuleInfo and RolePower services through the editor host. Use this in live backend mode instead of writing a .menu.json file.',
    inputSchema: {
      type: 'object',
      properties: {
        menus: {
          type: 'array',
          items: { type: 'object' },
          description:
            'PermissionMenuItem tree to upsert. Existing backend menus must reuse moduleId as id.',
        },
        menuRoleGrants: {
          type: 'array',
          items: { type: 'object' },
          description: 'Optional role grants in { menuId, roleCodes } shape.',
        },
        openAfterSync: {
          type: 'boolean',
          description: 'Whether to open Permission Center > Menu Configuration after sync.',
        },
      },
      required: ['menus'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = isRecord(input) ? (input as MenuSyncInput) : {};
      const menuCount = Array.isArray(parsed.menus) ? parsed.menus.length : 0;
      if (menuCount === 0) {
        return toolError(
          `${LOCODE_MENU_SYNC_GENERATED_MENUS_TOOL_NAME} failed: menus must be a non-empty array.`,
        );
      }

      const permission = yield* context.services.permissionChannel.request({
        requestId: createRequestId(),
        toolUseId: context.toolUseId,
        toolName: LOCODE_MENU_SYNC_GENERATED_MENUS_TOOL_NAME,
        input: parsed,
        message: `同步 ${menuCount} 个顶层菜单到后台？`,
        preview: {
          menuCount,
          command: SYNC_GENERATED_MENUS_COMMAND,
        },
        agentId: context.agentId,
      });
      if (permission.behavior === 'deny') {
        return toolError(permission.message ?? 'User rejected menu synchronization.', parsed);
      }

      try {
        const result = await bridge.executeCommand(SYNC_GENERATED_MENUS_COMMAND, parsed);
        await bridge.refreshWorkspace?.();
        return toolResult('Synced generated Locode menus to backend.', result);
      } catch (error) {
        return toolError(
          `${LOCODE_MENU_SYNC_GENERATED_MENUS_TOOL_NAME} failed: ${errorToMessage(error)}`,
          parsed,
        );
      }
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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
