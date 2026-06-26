import { describe, expect, it } from 'vitest';
import { buildCanvasBusyStatus } from './er-canvas-busy';
import type { BackgroundTask } from '@shenbi/editor-ui';

function createDatabaseDiffTask(overrides: Partial<BackgroundTask>): BackgroundTask {
  return {
    taskId: 'task-1',
    kind: 'database-diff',
    title: '数据库 Diff',
    status: 'running',
    current: 0,
    total: 0,
    startedAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe('database ER canvas busy status', () => {
  it('uses running background database diff progress before local busy state', () => {
    const status = buildCanvasBusyStatus(
      createDatabaseDiffTask({
        fileId: 'db-file',
        message: '扫描数据库表结构',
        current: 12,
        total: 227,
      }),
      { token: 1, message: '刷新差异...' },
    );

    expect(status?.message).toBe('扫描数据库表结构');
    expect(status?.progressText).toBe('12/227');
    expect(status?.progressPercent).toBeCloseTo(5.286, 3);
  });

  it('falls back to local busy state when there is no running background task', () => {
    const status = buildCanvasBusyStatus(undefined, {
      token: 2,
      message: '加载数据库结构...',
    });

    expect(status).toEqual({
      message: '加载数据库结构...',
    });
  });

  it('hides completed background tasks when no local operation is busy', () => {
    const status = buildCanvasBusyStatus(
      createDatabaseDiffTask({
        status: 'success',
        current: 227,
        total: 227,
      }),
      null,
    );

    expect(status).toBeNull();
  });
});
