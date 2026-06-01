import { describe, expect, it } from 'vitest';
import {
  permissionScopeForTool,
  shouldAutoAllowPermission,
} from '../apps/web/src/app/permissions.js';

describe('web permission scopes', () => {
  it('keeps create/edit allow-all separate from delete allow-all', () => {
    const writeScope = permissionScopeForTool('Write');
    expect(permissionScopeForTool('Edit')).toBe(writeScope);
    expect(permissionScopeForTool('CreateDirectory')).toBe(writeScope);
    expect(permissionScopeForTool('Move')).toBe(writeScope);
    expect(permissionScopeForTool('Delete')).not.toBe(writeScope);
  });

  it('auto-allows only requests in a previously allowed scope', () => {
    const allowedScopes = new Set([permissionScopeForTool('Write')]);

    expect(shouldAutoAllowPermission(allowedScopes, { toolName: 'Edit' })).toBe(true);
    expect(shouldAutoAllowPermission(allowedScopes, { toolName: 'Move' })).toBe(true);
    expect(shouldAutoAllowPermission(allowedScopes, { toolName: 'Delete' })).toBe(false);
  });

  it('falls back to per-tool scopes for non-file tools', () => {
    const allowedScopes = new Set([permissionScopeForTool('Bash')]);

    expect(shouldAutoAllowPermission(allowedScopes, { toolName: 'Bash' })).toBe(true);
    expect(shouldAutoAllowPermission(allowedScopes, { toolName: 'WebFetch' })).toBe(false);
  });
});
