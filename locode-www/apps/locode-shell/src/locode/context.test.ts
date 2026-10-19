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
  it('keeps projectId empty for the bare shell entry URL', () => {
    const context = parseLocodeShellContext('');
    expect(context.source).toBe('locode');
    expect(context.resourceTypeLabel).toBe('后台资源');
    expect(context).not.toHaveProperty('projectId');
    expect(context).not.toHaveProperty('applicationId');
  });

  it('uses id as the canonical project/application key', () => {
    expect(
      parseLocodeShellContext(
        '?id=Pqh3662y&unit=unit-1&token=token-1&resourceType=page&moduleId=mod-1&fileId=file-1',
      ),
    ).toMatchObject({
      projectId: 'Pqh3662y',
      applicationId: 'Pqh3662y',
      bootstrapTopUnit: 'unit-1',
      bootstrapToken: 'token-1',
      resourceType: 'page',
      moduleId: 'mod-1',
      fileId: 'file-1',
    });
  });

  it('accepts legacy applicationId-only links', () => {
    expect(
      parseLocodeShellContext('?applicationId=Pqh3662y&resourceType=api&optApiId=api-1'),
    ).toMatchObject({
      projectId: 'Pqh3662y',
      applicationId: 'Pqh3662y',
      resourceType: 'api',
      fileId: 'api-1',
    });
  });

  it('maps pageId to auto-open context and skips a blank fileId alias', () => {
    expect(parseLocodeShellContext('?id=Pqh3662y&fileId=%20%20&pageId=page-1')).toMatchObject({
      projectId: 'Pqh3662y',
      fileId: 'page-1',
    });
  });

  it('prefers id when id and applicationId both exist', () => {
    expect(
      parseLocodeShellContext(
        '?id=canonical&applicationId=legacy&unit=unit-2&token=token-2&moduleName=%E5%90%8E%E5%8F%B0%E8%B5%84%E6%BA%90',
      ),
    ).toMatchObject({
      projectId: 'canonical',
      applicationId: 'canonical',
      bootstrapTopUnit: 'unit-2',
      bootstrapToken: 'token-2',
      moduleName: '后台资源',
    });
  });

  it('accepts canonical topUnit for admin entry', () => {
    expect(parseLocodeShellContext('?topUnit=tenant-a')).toMatchObject({
      bootstrapTopUnit: 'tenant-a',
    });
  });

  it('resolves workspace id only from id/topUnit', () => {
    expect(resolveLocodeShellWorkspaceId('?id=P0dqwjri')).toBe(LOCODE_IDE_WORKSPACE_ID);
    expect(resolveLocodeShellWorkspaceId('?topUnit=tenant-a')).toBe(LOCODE_ADMIN_WORKSPACE_ID);
    expect(resolveLocodeShellWorkspaceId('')).toBe(LOCODE_ADMIN_WORKSPACE_ID);
  });

  it('canonicalizes admin URLs to topUnit and strips transient params', () => {
    expect(
      buildCanonicalLocodeAdminUrl(
        '/locode2/',
        '?unit=tenant-a&token=token-1&moduleName=%E5%90%8E%E5%8F%B0%E8%B5%84%E6%BA%90',
        'tenant-a',
      ),
    ).toBe('/locode2/?topUnit=tenant-a&moduleName=%E5%90%8E%E5%8F%B0%E8%B5%84%E6%BA%90');
    expect(
      buildCanonicalLocodeAdminUrl('/locode2/', '?id=P0dqwjri&moduleName=IDE', 'tenant-a'),
    ).toBeNull();
  });

  it('builds a tenant workbench entry independently of the active application and file', () => {
    const current = new URL(
      'https://cloud.centit.com/locode/shenbi/?id=app-1&fileId=page-1#editor',
    );
    const target = buildLocodeTenantWorkbenchUrl(current.pathname, ' tenant & 1 ');
    expect(target).toBe('/locode/shenbi/?topUnit=tenant+%26+1');
    expect(parseLocodeShellContext(new URL(target!, current).search)).toMatchObject({
      bootstrapTopUnit: 'tenant & 1',
    });
    expect(resolveLocodeShellWorkspaceId(new URL(target!, current).search)).toBe(
      LOCODE_ADMIN_WORKSPACE_ID,
    );
    expect(buildLocodeTenantWorkbenchUrl('/locode/shenbi/', ' ')).toBeNull();
  });
});
