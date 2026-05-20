import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectManagerDialog } from './ProjectManagerDialog';
import { upsertProjectInList } from './project-registry';
import type { PreviewGitLabService } from './preview-types';

vi.mock('./project-registry', () => ({
  loadProjectList: vi.fn(async () => []),
  upsertProjectInList: vi.fn(async () => undefined),
  removeProjectFromList: vi.fn(async () => undefined),
}));
describe('ProjectManagerDialog', () => {
  const gitlabService: PreviewGitLabService = {
    getAuthStatus: vi.fn(async () => ({
      authenticated: true,
      defaultGroupId: 7,
    })),
    logout: vi.fn(async () => undefined),
    listBranches: vi.fn(async () => []),
    listGroupProjects: vi.fn(async () => [
      {
        id: 42,
        name: 'preview-demo',
        name_with_namespace: 'group/preview-demo',
        path_with_namespace: 'group/preview-demo',
        description: null,
        web_url: 'https://gitlab.example.com/group/preview-demo',
        default_branch: 'main',
        last_activity_at: '2026-03-22T08:00:00Z',
      },
    ]),
    selectProjectMetadata: vi.fn((project) => ({
      id: `gitlab-${project.id}`,
      gitlabProjectId: project.id,
      vfsProjectId: `gitlab-${project.id}`,
      projectName: project.name,
      branch: project.default_branch || 'main',
      createdAt: Date.now(),
      lastOpenedAt: Date.now(),
      gitlabUrl: project.web_url,
    })),
  };

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('clone 页会通过 gitlab service 拉取项目并在选择时复用 service 元数据', async () => {
    const onSelectProject = vi.fn();

    render(
      <ProjectManagerDialog
        open
        activeProjectId="local-1"
        gitlabUser={{ username: 'alice' }}
        gitlabService={gitlabService}
        onClose={vi.fn()}
        onSelectProject={onSelectProject}
        onDeleteProject={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Clone' }));

    await waitFor(() => {
      expect(gitlabService.getAuthStatus).toHaveBeenCalled();
      expect(gitlabService.listGroupProjects).toHaveBeenCalledWith(7, undefined);
    });

    fireEvent.click(screen.getByText('preview-demo'));

    await waitFor(() => {
      expect(gitlabService.selectProjectMetadata).toHaveBeenCalled();
      expect(onSelectProject).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'gitlab-42',
          gitlabProjectId: 42,
        }),
      );
    });
  });

  it('项目页会分开展示租户应用和最近项目，并在打开租户应用后写入最近记录', async () => {
    const onSelectProject = vi.fn();
    const onSelectTenant = vi.fn();

    render(
      <ProjectManagerDialog
        open
        activeProjectId="local-1"
        projects={[
          {
            id: 'local-1',
            vfsProjectId: 'local-1',
            projectName: '本地最近项目',
            lastOpenedAt: 100,
            source: 'local',
            syncStatus: 'normal',
            hasLocalRecord: true,
            hasBackendRecord: false,
          },
        ]}
        tenantApplications={[
          {
            id: 'app-1',
            vfsProjectId: 'app-1',
            applicationId: 'app-1',
            projectName: '租户云端应用',
            topUnit: 'tenant-1',
            tenantName: '乐扣平台',
            lastOpenedAt: 0,
            source: 'backend',
            syncStatus: 'cloud',
            hasLocalRecord: false,
            hasBackendRecord: true,
          },
        ]}
        tenantOptions={[
          { topUnit: 'tenant-1', tenantName: '乐扣平台', raw: {} },
          { topUnit: 'tenant-2', tenantName: '测试租户', raw: {} },
        ]}
        selectedTopUnit="tenant-1"
        onSelectTenant={onSelectTenant}
        gitlabUser={{ username: 'alice' }}
        gitlabService={gitlabService}
        onClose={vi.fn()}
        onSelectProject={onSelectProject}
        onDeleteProject={vi.fn()}
      />,
    );

    expect(screen.getByText('租户应用')).toBeInTheDocument();
    expect(screen.getByText('租户云端应用')).toBeInTheDocument();
    expect(screen.getByText('最近项目')).toBeInTheDocument();
    expect(screen.getByText('本地最近项目')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'tenant-2' } });
    expect(onSelectTenant).toHaveBeenCalledWith('tenant-2');

    fireEvent.click(screen.getByText('租户云端应用'));

    await waitFor(() => {
      expect(upsertProjectInList).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationId: 'app-1',
          lastOpenedAt: expect.any(Number),
        }),
      );
      expect(onSelectProject).toHaveBeenCalledWith(
        expect.objectContaining({
          applicationId: 'app-1',
          lastOpenedAt: expect.any(Number),
        }),
      );
    });
  });
});
