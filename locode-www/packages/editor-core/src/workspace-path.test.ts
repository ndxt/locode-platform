import { describe, expect, it } from 'vitest';
import { toWorkspaceRelativePath } from './workspace-path';

describe('project-relative workspace paths', () => {
  it.each([
    ['/每日打卡/打卡录入.api.json', '每日打卡/打卡录入.api.json'],
    ['每日打卡/打卡录入.api.json', '每日打卡/打卡录入.api.json'],
    ['/workspace/计划.md', 'workspace/计划.md'],
    ['workspace/计划.md', 'workspace/计划.md'],
    ['/内部文件模块（勿删）/说明.md', '内部文件模块（勿删）/说明.md'],
    ['\\目录\\说明.md', '目录/说明.md'],
    ['/README.md', 'README.md'],
    ['/', ''],
  ])('preserves the actual path in %s', (path, relative) => {
    expect(toWorkspaceRelativePath(path)).toBe(relative);
  });
});
