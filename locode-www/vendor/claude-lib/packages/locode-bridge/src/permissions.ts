import type { ToolPermissionRequest } from '@local/claude-code-agent-runtime/browser';

export type LocodePermissionScope = 'delete' | 'write' | `tool:${string}`;

export function permissionScopeForTool(toolName: string): LocodePermissionScope {
  if (toolName === 'Delete') return 'delete';
  if (
    toolName === 'Write' ||
    toolName === 'Edit' ||
    toolName === 'CreateDirectory' ||
    toolName === 'Move'
  )
    return 'write';
  return `tool:${toolName}`;
}

export function shouldAutoAllowPermission(
  allowedScopes: Set<LocodePermissionScope>,
  request: ToolPermissionRequest,
): boolean {
  return allowedScopes.has(permissionScopeForTool(request.toolName));
}
