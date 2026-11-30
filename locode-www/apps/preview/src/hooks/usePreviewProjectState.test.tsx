import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePreviewProjectState } from './usePreviewProjectState';
import type { ActiveProjectConfig } from '../constants';

// Mock the project-registry module so we control what "IndexedDB" returns.
const mockLoadActiveProject = vi.fn();
const mockSaveActiveProject = vi.fn();
const mockLoadProjectList = vi.fn();
const mockUpsertProjectInList = vi.fn();

vi.mock('../project-registry', () => ({
  loadActiveProject: (...args: any[]) => mockLoadActiveProject(...args),
  saveActiveProject: (...args: any[]) => mockSaveActiveProject(...args),
  loadProjectList: (...args: any[]) => mockLoadProjectList(...args),
  upsertProjectInList: (...args: any[]) => mockUpsertProjectInList(...args),
}));

describe('usePreviewProjectState', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLoadActiveProject.mockResolvedValue(null);
    mockSaveActiveProject.mockResolvedValue(undefined);
    mockLoadProjectList.mockResolvedValue([]);
    mockUpsertProjectInList.mockResolvedValue(undefined);
  });

  it('从 URL 项目 ID 加载项目配置', async () => {
    const storedProject: ActiveProjectConfig = {
      id: 'local-url-test',
      vfsProjectId: 'local-url-test',
      projectName: '通过 URL 加载',
      lastOpenedAt: Date.now(),
    };
    mockLoadProjectList.mockResolvedValue([storedProject]);

    const { result } = renderHook(() => usePreviewProjectState({ urlProjectId: 'local-url-test' }));

    await waitFor(() => {
      expect(result.current.activeProjectId).toBe('local-url-test');
    });
    expect(result.current.activeProjectConfig?.projectName).toBe('通过 URL 加载');
  });

  it('URL 指定项目不存在时不会回退到上次 activeProject', async () => {
    const previousActiveProject: ActiveProjectConfig = {
      id: 'previous-project',
      vfsProjectId: 'previous-project',
      projectName: '上次项目',
      lastOpenedAt: Date.now(),
    };
    mockLoadProjectList.mockResolvedValue([]);
    mockLoadActiveProject.mockResolvedValue(previousActiveProject);

    const { result } = renderHook(() =>
      usePreviewProjectState({ urlProjectId: 'missing-project' }),
    );

    await waitFor(() => {
      expect(result.current.activeProjectId).toBeNull();
    });
    expect(result.current.activeProjectConfig).toBeNull();
    expect(mockLoadActiveProject).not.toHaveBeenCalled();
  });

  it('显式空项目入口时不会恢复上次 activeProject', async () => {
    const previousActiveProject: ActiveProjectConfig = {
      id: 'previous-project',
      vfsProjectId: 'previous-project',
      projectName: '上次项目',
      lastOpenedAt: Date.now(),
    };
    mockLoadActiveProject.mockResolvedValue(previousActiveProject);

    const { result } = renderHook(() => usePreviewProjectState({ urlProjectId: null }));

    await waitFor(() => {
      expect(result.current.activeProjectId).toBeNull();
    });
    expect(result.current.activeProjectConfig).toBeNull();
    expect(mockLoadActiveProject).not.toHaveBeenCalled();
  });

  it('首次启动时 isFirstLaunch 为 true', async () => {
    mockLoadActiveProject.mockResolvedValue(null);

    const { result } = renderHook(() => usePreviewProjectState());

    await waitFor(() => {
      expect(result.current.isFirstLaunch).toBe(true);
    });
    expect(result.current.activeProjectId).toBeNull();
  });

  it('uses only the verified host project in a platform IDE tab', () => {
    const hostProject: ActiveProjectConfig = {
      vfsProjectId: 'app-a',
      applicationId: 'app-a',
      projectName: 'A',
      topUnit: 'tenant-a',
      lastOpenedAt: 1,
    };
    mockLoadActiveProject.mockResolvedValue({ ...hostProject, vfsProjectId: 'other-tab' });
    const { result, rerender } = renderHook(
      (project: ActiveProjectConfig | undefined) =>
        usePreviewProjectState({ urlProjectId: 'app-a', localPreview: false, hostProject: project }),
      { initialProps: hostProject as ActiveProjectConfig | undefined },
    );
    expect(result.current.activeProjectConfig).toBe(hostProject);
    rerender(undefined);
    expect(result.current.activeProjectConfig).toBeNull();
    expect(mockLoadProjectList).not.toHaveBeenCalled();
    expect(mockLoadActiveProject).not.toHaveBeenCalled();
  });
});
