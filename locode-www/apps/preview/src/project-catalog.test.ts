import { describe, expect, it } from 'vitest';
import {
  mergeProjectCatalog,
  selectRecentProjects,
  selectTenantApplications,
} from './project-catalog';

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

  it('keeps backend-only applications out of recent projects', () => {
    const projects = mergeProjectCatalog(
      [
        {
          id: 'local-app-1',
          vfsProjectId: 'local-app-1',
          applicationId: 'app-1',
          projectName: '已打开应用',
          topUnit: 'tenant-1',
          lastOpenedAt: 100,
        },
      ],
      [
        {
          applicationId: 'app-1',
          appName: '已打开应用',
          topUnit: 'tenant-1',
          raw: {},
        },
        {
          applicationId: 'app-2',
          appName: '未打开应用',
          topUnit: 'tenant-1',
          raw: {},
        },
      ],
    );

    expect(selectRecentProjects(projects)).toEqual([
      expect.objectContaining({
        applicationId: 'app-1',
        hasLocalRecord: true,
      }),
    ]);
  });

  it('lists backend applications for the selected tenant', () => {
    const projects = mergeProjectCatalog(
      [],
      [
        {
          applicationId: 'app-1',
          appName: '租户一应用',
          topUnit: 'tenant-1',
          raw: {},
        },
        {
          applicationId: 'app-2',
          appName: '租户二应用',
          topUnit: 'tenant-2',
          raw: {},
        },
      ],
    );

    expect(selectTenantApplications(projects, 'tenant-1')).toEqual([
      expect.objectContaining({
        applicationId: 'app-1',
        hasBackendRecord: true,
      }),
    ]);
  });
});
