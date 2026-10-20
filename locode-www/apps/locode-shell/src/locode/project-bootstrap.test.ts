import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActiveProjectConfig } from '../../../preview/src/constants';

const mockGetLocodeApplicationDetail = vi.fn();
const mockLoadProjectList = vi.fn();
const mockSaveActiveProject = vi.fn();
const mockUpsertProjectInList = vi.fn();
const mockSetLocodeCurrentApplication = vi.fn();

vi.mock('./application', () => ({
  getLocodeApplicationDetail: (...args: unknown[]) => mockGetLocodeApplicationDetail(...args),
}));

vi.mock('../../../preview/src/project-registry', () => ({
  loadProjectList: (...args: unknown[]) => mockLoadProjectList(...args),
  saveActiveProject: (...args: unknown[]) => mockSaveActiveProject(...args),
  upsertProjectInList: (...args: unknown[]) => mockUpsertProjectInList(...args),
}));

vi.mock('./store', () => ({
  setLocodeCurrentApplication: (...args: unknown[]) => mockSetLocodeCurrentApplication(...args),
}));

import { ensureLocodeProjectBootstrap } from './project-bootstrap';

describe('ensureLocodeProjectBootstrap', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-13T12:00:00.000Z'));
    vi.clearAllMocks();
    mockLoadProjectList.mockResolvedValue([]);
    mockSaveActiveProject.mockResolvedValue(undefined);
    mockUpsertProjectInList.mockResolvedValue(undefined);
    mockSetLocodeCurrentApplication.mockImplementation((payload: Record<string, unknown>) => ({
      applicationId: payload.applicationId,
      appName: payload.appName,
      topUnit: payload.topUnit,
      raw: payload,
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('creates and activates a local project record when the backend app exists but registry is empty', async () => {
    mockGetLocodeApplicationDetail.mockResolvedValue({
      applicationId: 'app-1',
      appName: '考勤管理',
      raw: {
        applicationId: 'app-1',
        appName: '考勤管理',
      },
    });

    const result = await ensureLocodeProjectBootstrap({} as never, {
      applicationId: 'app-1',
      fallbackTopUnit: 'unit-1',
    });

    expect(result).toMatchObject({
      status: 'ready',
      project: {
        id: 'app-1',
        vfsProjectId: 'app-1',
        applicationId: 'app-1',
        projectName: '考勤管理',
        displayName: '考勤管理',
        createdAt: new Date('2026-04-13T12:00:00.000Z').getTime(),
      },
      application: {
        applicationId: 'app-1',
        appName: '考勤管理',
        topUnit: 'unit-1',
      },
    });
    expect(mockUpsertProjectInList).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'app-1',
        vfsProjectId: 'app-1',
        applicationId: 'app-1',
      }),
    );
    expect(mockSaveActiveProject).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'app-1',
        vfsProjectId: 'app-1',
        applicationId: 'app-1',
      }),
    );
    expect(result.applicationTopUnit).toBeUndefined();
  });

  it('reuses the existing local project entry and preserves createdAt when present', async () => {
    const existingProject: ActiveProjectConfig = {
      id: 'app-1',
      vfsProjectId: 'app-1',
      applicationId: 'app-1',
      projectName: '旧名称',
      displayName: '旧展示名',
      createdAt: 123,
      lastOpenedAt: 456,
    };
    mockLoadProjectList.mockResolvedValue([existingProject]);
    mockGetLocodeApplicationDetail.mockResolvedValue({
      applicationId: 'app-1',
      appName: '新名称',
      topUnit: 'unit-2',
      raw: {
        applicationId: 'app-1',
        appName: '新名称',
        topUnit: 'unit-2',
      },
    });

    const result = await ensureLocodeProjectBootstrap({} as never, {
      applicationId: 'app-1',
      fallbackTopUnit: 'different-selected-unit',
    });

    expect(result.applicationTopUnit).toBe('unit-2');
    expect(result.project).toMatchObject({
      id: 'app-1',
      vfsProjectId: 'app-1',
      applicationId: 'app-1',
      projectName: '新名称',
      displayName: '新名称',
      createdAt: 123,
    });
  });

  it('returns missing without touching registry when backend detail has no applicationId', async () => {
    mockGetLocodeApplicationDetail.mockResolvedValue({
      raw: {},
    });

    const result = await ensureLocodeProjectBootstrap({} as never, {
      applicationId: 'missing-app',
    });

    expect(result).toEqual({ status: 'missing' });
    expect(mockUpsertProjectInList).not.toHaveBeenCalled();
    expect(mockSaveActiveProject).not.toHaveBeenCalled();
    expect(mockSetLocodeCurrentApplication).not.toHaveBeenCalled();
  });
});
