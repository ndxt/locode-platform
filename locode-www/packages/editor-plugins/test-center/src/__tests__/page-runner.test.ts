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

  it('asserts gateway payloads from intercepted page requests', async () => {
    const root = document.createElement('div');
    root.innerHTML = `<button data-shenbi-node-id="search">查询</button>`;

    const result = await runPageTestCase(
      pageCase({
        kind: 'page',
        steps: [
          {
            type: 'assertGatewayPayload',
            expected: {
              gatewayFileId: 'api-list',
              method: 'POST',
              payload: { batchCode: 'BATCH-HYD', pageNo: 1 },
            },
          },
        ],
      }),
      {
        root,
        requestLogs: [
          {
            method: 'POST',
            path: '/oil/purchase-batch/list',
            request: {
              gatewayFileId: 'api-list',
              data: { batchCode: 'BATCH-HYD', pageNo: 1, pageSize: 10 },
            },
            status: 200,
          },
        ],
      },
    );

    expect(result.status).toBe('passed');
  });

  it('can submit forms, confirm popconfirm and assert dialogs close', async () => {
    const root = document.createElement('div');
    root.innerHTML = `
      <form data-shenbi-node-id="form"><button type="submit">保存</button></form>
      <div class="ant-popconfirm"><button class="ant-btn-primary">确定</button></div>
      <div class="ant-modal" role="dialog" hidden>弹框</div>
    `;
    let submitted = false;
    let confirmed = false;
    root.querySelector('form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      submitted = true;
    });
    root.querySelector('.ant-popconfirm .ant-btn-primary')?.addEventListener('click', () => {
      confirmed = true;
    });

    const result = await runPageTestCase(
      pageCase({
        kind: 'page',
        steps: [
          { type: 'submitForm', locator: { nodeId: 'form' } },
          { type: 'confirmPopconfirm' },
          { type: 'assertDialogClosed' },
        ],
      }),
      { root },
    );

    expect(result.status).toBe('passed');
    expect(submitted).toBe(true);
    expect(confirmed).toBe(true);
  });
});
