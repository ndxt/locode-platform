// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { runPageTestCase } from '../page-runner';
import type { TestCaseDraft } from '../types';

function pageCase(content: TestCaseDraft['content']): TestCaseDraft {
  return {
    caseId: 'case-1',
    targetFileId: 'page-1',
    targetFileType: 'page',
    name: 'page case',
    enabled: true,
    source: 'manual',
    tags: [],
    content,
  };
}

describe('page step runner', () => {
  it('runs fill, click and visible assertions against a DOM root', async () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <input data-shenbi-node-id="keyword" />
      <button data-shenbi-node-id="search">查询</button>
      <div data-shenbi-node-id="table">结果</div>
    `;
    let clicked = false;
    root.querySelector('button')?.addEventListener('click', () => {
      clicked = true;
    });

    const result = await runPageTestCase(
      pageCase({
        kind: 'page',
        steps: [
          { type: 'fill', locator: { nodeId: 'keyword' }, value: 'abc' },
          { type: 'click', locator: { nodeId: 'search' } },
          { type: 'assertVisible', locator: { nodeId: 'table' } },
        ],
      }),
      { root },
    );

    expect(result.status).toBe('passed');
    expect(clicked).toBe(true);
    expect((root.querySelector('input') as HTMLInputElement).value).toBe('abc');
  });

  it('asserts modal, drawer, form errors and table state', async () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <div class="ant-modal" role="dialog">弹框</div>
      <div class="ant-drawer">抽屉</div>
      <div class="ant-form-item-explain-error">必填</div>
      <div class="ant-pagination">1</div>
      <div aria-sort="ascending">排序</div>
    `;

    const result = await runPageTestCase(
      pageCase({
        kind: 'page',
        steps: [
          { type: 'assertModalOpen' },
          { type: 'assertDrawerOpen' },
          { type: 'assertFormError' },
          { type: 'assertTablePage', expected: '1' },
          { type: 'assertTableSort' },
        ],
      }),
      { root },
    );

    expect(result.status).toBe('passed');
    expect(result.assertionResults).toHaveLength(5);
  });
});
