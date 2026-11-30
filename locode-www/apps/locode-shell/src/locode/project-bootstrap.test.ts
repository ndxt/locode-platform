import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getLocodeApplicationDetail } from './application';
import { ensureLocodeProjectBootstrap } from './project-bootstrap';

vi.mock('./application', () => ({ getLocodeApplicationDetail: vi.fn() }));

describe('ensureLocodeProjectBootstrap', () => {
  beforeEach(() => vi.clearAllMocks());

  it('takes the project metadata and owner directly from the requested application', async () => {
    const application = {
      applicationId: 'app-1',
      appName: '考勤管理',
      topUnit: 'unit-1',
      raw: { projectIdentity: '0123456789ABCDEFGHIJKL' },
    };
    vi.mocked(getLocodeApplicationDetail).mockResolvedValue(application);
    const result = await ensureLocodeProjectBootstrap({} as never, { applicationId: 'app-1' });
    expect(result).toMatchObject({
      status: 'ready',
      application,
      project: {
        id: 'app-1',
        vfsProjectId: 'app-1',
        projectIdentity: application.raw.projectIdentity,
        applicationId: 'app-1',
        topUnit: 'unit-1',
        projectName: '考勤管理',
        displayName: '考勤管理',
      },
    });
  });

  it('rejects an application with no tenant', async () => {
    vi.mocked(getLocodeApplicationDetail).mockResolvedValue({ applicationId: 'app-1', raw: {} });
    await expect(
      ensureLocodeProjectBootstrap({} as never, { applicationId: 'app-1' }),
    ).rejects.toThrow();
  });

  it('returns missing when the detail does not match the requested application', async () => {
    vi.mocked(getLocodeApplicationDetail).mockResolvedValue({ applicationId: 'another', raw: {} });
    expect(await ensureLocodeProjectBootstrap({} as never, { applicationId: 'app-1' })).toEqual({
      status: 'missing',
    });
  });
});
