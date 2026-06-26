import { describe, expect, it } from 'vitest';
import { runApiTestCase } from '../api-runner';
import { buildPresetTestCasesForTarget } from '../presets';
import type { TestCaseDraft, TestCaseDraftInput, TestTargetFile } from '../types';

function draftFromInput(input: TestCaseDraftInput, index: number): TestCaseDraft {
  return {
    caseId: `case-${index}`,
    targetFileId: input.targetFileId,
    targetFileType: input.targetFileType,
    targetPath: input.targetPath,
    name: input.name,
    enabled: input.enabled,
    source: input.source,
    tags: input.tags ?? [],
    content: input.content,
  };
}

describe('test center presets', () => {
  it('builds executable blank cert apply query API examples', async () => {
    const target: TestTargetFile = {
      id: 'a5b7c9d0',
      name: '空白证申请查询',
      fileType: 'api',
      path: '/空白证管理/空白证申请查询.api.json',
    };
    const cases = buildPresetTestCasesForTarget(target);

    expect(cases).toHaveLength(7);
    expect(cases.filter((item) => item.enabled)).toHaveLength(6);
    expect(cases.at(-1)?.name).toBe('失败示例：错误总数断言');
    expect(cases.at(-1)?.enabled).toBe(false);

    const enabledResults = await Promise.all(
      cases
        .filter((item) => item.enabled)
        .map((item, index) => runApiTestCase(draftFromInput(item, index))),
    );
    expect(enabledResults.every((result) => result.status === 'passed')).toBe(true);

    const failingResult = await runApiTestCase(draftFromInput(cases[cases.length - 1]!, 99));
    expect(failingResult.status).toBe('failed');
  });

  it('builds blank cert apply query page examples that use stable node ids', () => {
    const target: TestTargetFile = {
      id: 'b5ecfb54',
      name: '空白证申请查询',
      fileType: 'page',
      path: '/空白证管理/空白证申请查询.page.json',
    };
    const cases = buildPresetTestCasesForTarget(target);

    expect(cases.map((item) => item.name)).toEqual([
      '查询区域可见',
      '点击查询按钮',
      '表格分页可见',
    ]);
    expect(JSON.stringify(cases)).toContain('search-card');
    expect(JSON.stringify(cases)).toContain('btn-search');
    expect(JSON.stringify(cases)).toContain('result-table');
  });
});
