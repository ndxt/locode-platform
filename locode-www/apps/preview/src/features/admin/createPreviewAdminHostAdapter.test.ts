import { describe, expect, it, vi } from 'vitest';
import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import {
  createPreviewAdminHostAdapter,
  createPreviewAdminHostRuntimeContext,
} from './createPreviewAdminHostAdapter';
import type { PreviewProjectState } from '../../preview-types';

function createProject(overrides: Partial<PreviewProjectState> = {}): PreviewProjectState {
  return {
    activeProjectConfig: {
      id: 'app-1',
      vfsProjectId: 'app-1',
      applicationId: 'app-1',
      projectName: '应用一',
      branch: 'main',
      lastOpenedAt: Date.now(),
    },
    activeProjectId: 'app-1',
    isFirstLaunch: false,
    gitlabUser: null,
    gitlabBranches: [],
    consumePendingMigration: vi.fn(() => null),
    handleBranchChange: vi.fn(),
    handleLogout: vi.fn(),
    handleSelectProject: vi.fn(),
    handleSelectGitLabProject: vi.fn(),
    handleDeleteProject: vi.fn(),
    handleUnbindProject: vi.fn(),
    ...overrides,
  } as PreviewProjectState;
}

describe('createPreviewAdminHostAdapter', () => {
  it('builds a stable admin runtime context from preview project and locode context', () => {
    expect(
      createPreviewAdminHostRuntimeContext({
        project: createProject(),
        locode: {
          applicationId: 'app-1',
          topUnit: 'tenant-a',
          userCode: 'u001',
        },
      }),
    ).toMatchObject({
      projectId: 'app-1',
      applicationId: 'app-1',
      topUnit: 'tenant-a',
      userCode: 'u001',
      source: 'locode-shell',
    });
  });

  it('returns host-owned list data with runtime context', () => {
    const pageModule = getAdminPageModule('admin.application.authorization');
    expect(pageModule).toBeDefined();
    const adapter = createPreviewAdminHostAdapter();

    const result = adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.application.authorization',
        action: 'list',
        authorizationScope: 'application',
      },
      runtimeContext: createPreviewAdminHostRuntimeContext({
        project: createProject(),
        locode: {
          applicationId: 'app-1',
          topUnit: 'tenant-a',
          userCode: 'u001',
        },
      }),
    });

    expect(result).toMatchObject({
      ok: true,
      reason: 'preview admin host adapter 已响应，真实后台接口尚未接入',
      data: {
        viewId: 'admin.application.authorization',
        hostNamespace: 'admin.application.authorization',
        total: 2,
        mock: true,
        runtimeContext: {
          applicationId: 'app-1',
          topUnit: 'tenant-a',
          userCode: 'u001',
        },
      },
    });
  });

  it('applies query filters in the host adapter layer', () => {
    const pageModule = getAdminPageModule('admin.resource.dictionary');
    expect(pageModule).toBeDefined();
    const adapter = createPreviewAdminHostAdapter();

    const result = adapter.invoke({
      pageModule: pageModule!,
      request: {
        viewId: 'admin.resource.dictionary',
        action: 'list',
        authorizationScope: 'admin',
        params: {
          query: {
            keyword: '样例一',
            status: '资源治理',
          },
        },
      },
      runtimeContext: createPreviewAdminHostRuntimeContext({ project: createProject() }),
    });

    expect(result).toMatchObject({
      ok: true,
      data: {
        total: 1,
        appliedQuery: {
          keyword: '样例一',
          status: '资源治理',
        },
      },
    });
  });
});
