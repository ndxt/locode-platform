import { describe, expect, it } from 'vitest';
import { DEFAULT_GITLAB_ACTIVITY_ORDER, createGitLabSyncPlugin } from './plugin';

const noopOptions = {
  getLocalFiles: async () => [],
  writeLocalFile: async () => undefined,
  deleteLocalFile: async () => undefined,
  refreshFileTree: async () => undefined,
};

describe('createGitLabSyncPlugin', () => {
  it('默认将 GitLab 活动栏图标排到最后', () => {
    const plugin = createGitLabSyncPlugin(noopOptions);

    expect(plugin.contributes?.activityBarItems?.[0]?.order).toBe(DEFAULT_GITLAB_ACTIVITY_ORDER);
    expect(plugin.contributes?.activityBarItems?.[0]?.hidden).toBe(true);
  });

  it('允许调用方覆盖 GitLab 活动栏排序', () => {
    const plugin = createGitLabSyncPlugin({
      ...noopOptions,
      activityOrder: 12,
    });

    expect(plugin.contributes?.activityBarItems?.[0]?.order).toBe(12);
  });
});
