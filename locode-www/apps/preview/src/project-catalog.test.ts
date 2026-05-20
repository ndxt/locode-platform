import { describe, expect, it } from 'vitest';
import { mergeProjectCatalog } from './project-catalog';

describe('mergeProjectCatalog', () => {
  it('keeps tenant metadata from backend applications', () => {
    const projects = mergeProjectCatalog(
      [],
      [
        {
          applicationId: 'app-1',
          appName: '考勤管理系统',
          topUnit: 'tenant-1',
          tenantName: '乐扣平台',
          raw: {},
        },
      ],
    );

    expect(projects).toEqual([
      expect.objectContaining({
        id: 'app-1',
        applicationId: 'app-1',
        topUnit: 'tenant-1',
        tenantName: '乐扣平台',
      }),
    ]);
  });

  it('preserves local tenant metadata when backend does not return it', () => {
    const projects = mergeProjectCatalog(
      [
        {
          id: 'app-1',
          vfsProjectId: 'app-1',
          applicationId: 'app-1',
          projectName: '本地名称',
          topUnit: 'tenant-1',
          tenantName: '乐扣平台',
          lastOpenedAt: 1,
        },
      ],
      [
        {
          applicationId: 'app-1',
          appName: '后台名称',
          raw: {},
        },
      ],
    );

    expect(projects).toEqual([
      expect.objectContaining({
        id: 'app-1',
        applicationId: 'app-1',
        topUnit: 'tenant-1',
        tenantName: '乐扣平台',
      }),
    ]);
  });
});
