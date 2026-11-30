import { describe, expect, it } from 'vitest';
import {
  buildCanonicalLocodeAdminUrl,
  buildLocodeTenantWorkbenchUrl,
  LOCODE_ADMIN_WORKSPACE_ID,
  LOCODE_IDE_WORKSPACE_ID,
  parseLocodeShellContext,
  resolveLocodeHostTopUnit,
  resolveLocodeShellWorkspaceId,
} from './context';

describe('resolveLocodeHostTopUnit', () => {
  it.each([
    {
      name: 'uses the loaded application owner instead of the selected tenant',
      input: {
        projectId: 'TestOnt02',
        selectedTopUnit: 'Tudaelci',
        resolvedTopUnit: 'Tudaelci',
        resolvedApplicationTopUnit: 'Toftxj8v',
      },
      expected: 'Toftxj8v',
    },
    {
      name: 'waits for the application owner instead of falling back to the selected tenant',
      input: { projectId: 'TestOnt02', selectedTopUnit: 'Tudaelci', resolvedTopUnit: 'Tudaelci' },
      expected: undefined,
    },
    {
      name: 'does not use a blank application owner',
      input: {
        projectId: 'TestOnt02',
        selectedTopUnit: 'Tudaelci',
        resolvedApplicationTopUnit: '  ',
      },
      expected: undefined,
    },
    {
      name: 'keeps the selected tenant for the admin workbench',
      input: { selectedTopUnit: 'Tudaelci', resolvedTopUnit: 'Toftxj8v' },
      expected: 'Tudaelci',
    },
    {
      name: 'uses the resolved tenant when the workbench has no selection',
      input: { resolvedTopUnit: 'Toftxj8v' },
      expected: 'Toftxj8v',
    },
    {
      name: 'normalizes empty workbench selection',
      input: { projectId: ' ', selectedTopUnit: ' ', resolvedTopUnit: ' Toftxj8v ' },
      expected: 'Toftxj8v',
    },
  ])('$name', ({ input, expected }) => {
    expect(resolveLocodeHostTopUnit(input)).toBe(expected);
  });
});

describe('parseLocodeShellContext', () => {
  it('opens the IDE application picker in its workspace without selecting a project', () => {
    const context = parseLocodeShellContext('', '/ide');
    expect(context.applicationPicker).toBe(true);
    expect(context.projectId).toBeUndefined();
    expect(resolveLocodeShellWorkspaceId(context)).toBe(LOCODE_IDE_WORKSPACE_ID);
    expect(parseLocodeShellContext('', '/admin').applicationPicker).toBeUndefined();
    expect(parseLocodeShellContext('?id=app', '/ide').applicationPicker).toBeUndefined();
  });

  it('reads the project and file on the IDE route and ignores the tenant hint', () => {
    const context = parseLocodeShellContext(
      '?id=app&topUnit=tenant&token=t&resourceType=page&fileId=file',
      '/ide',
    );
    expect(context).toMatchObject({
      projectId: 'app',
      applicationId: 'app',
      bootstrapToken: 't',
      resourceType: 'page',
      fileId: 'file',
    });
    expect(context.bootstrapTopUnit).toBeUndefined();
    expect(resolveLocodeShellWorkspaceId(context)).toBe(LOCODE_IDE_WORKSPACE_ID);
  });

  it('keeps the admin workspace independent of project IDs', () => {
    const context = parseLocodeShellContext('?id=other&topUnit=tenant', '/admin');
    expect(context).not.toHaveProperty('projectId');
    expect(context.bootstrapTopUnit).toBe('tenant');
    expect(resolveLocodeShellWorkspaceId(context)).toBe(LOCODE_ADMIN_WORKSPACE_ID);
  });

  it('does not resolve the retired documentation or query-only project entry', () => {
    expect(parseLocodeShellContext('?topUnit=tenant', '/locode2/documents/')).not.toHaveProperty(
      'bootstrapTopUnit',
    );
    expect(parseLocodeShellContext('?id=app', '/')).not.toHaveProperty('applicationId');
    expect(parseLocodeShellContext('?applicationId=app', '/ide')).not.toHaveProperty(
      'applicationId',
    );
    expect(parseLocodeShellContext('?unit=tenant', '/admin')).not.toHaveProperty(
      'bootstrapTopUnit',
    );
  });

  it('records the selected tenant on the admin route only', () => {
    expect(buildCanonicalLocodeAdminUrl('/admin', '?token=t', 'tenant-a')).toBe(
      '/admin?topUnit=tenant-a',
    );
    expect(buildCanonicalLocodeAdminUrl('/ide', '?id=app', 'tenant-a')).toBeNull();
  });

  it('builds a tenant workbench entry independently of the active application and file', () => {
    const current = new URL('http://localhost:5173/ide?id=app-1&fileId=page-1#editor');
    const target = buildLocodeTenantWorkbenchUrl(' tenant & 1 ');
    expect(target).toBe('/admin?topUnit=tenant+%26+1');
    const { search, pathname } = new URL(target!, current);
    const context = parseLocodeShellContext(search, pathname);
    expect(context.bootstrapTopUnit).toBe('tenant & 1');
    expect(resolveLocodeShellWorkspaceId(context)).toBe(LOCODE_ADMIN_WORKSPACE_ID);
    expect(buildLocodeTenantWorkbenchUrl(' ')).toBeNull();
  });
});
