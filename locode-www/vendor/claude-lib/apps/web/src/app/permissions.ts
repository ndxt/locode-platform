import type { ToolPermissionRequest } from '@local/claude-code-agent-runtime/browser';

export type WebPermissionScope = 'workspace-write' | 'workspace-delete' | `tool:${string}`;

const WORKSPACE_WRITE_TOOLS = new Set(['Write', 'Edit', 'CreateDirectory', 'Move']);

export function permissionScopeForTool(toolName: string): WebPermissionScope {
  if (toolName === 'Delete') return 'workspace-delete';
  if (WORKSPACE_WRITE_TOOLS.has(toolName)) return 'workspace-write';
  return `tool:${toolName}`;
}

export function shouldAutoAllowPermission(
  allowedScopes: ReadonlySet<string>,
  request: Pick<ToolPermissionRequest, 'toolName'>,
): boolean {
  return allowedScopes.has(permissionScopeForTool(request.toolName));
}
