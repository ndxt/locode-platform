import { describe, expect, it } from 'vitest';
import { runApiTestCase } from '../api-runner';
import type { TestCaseDraft } from '../types';

function apiCase(content: TestCaseDraft['content']): TestCaseDraft {
  return {
    caseId: 'case-1',
    targetFileId: 'api-1',
    targetFileType: 'api',
    name: 'case',
    enabled: true,
    source: 'manual',
    tags: [],
    content,
  };
}

describe('api sandbox runner', () => {
  it('runs remote lifecycle steps with captured values and always executes cleanup', async () => {
    const calls: Array<{ fileId: string; request: Record<string, unknown>; options?: unknown }> =
      [];
    const result = await runApiTestCase(
      apiCase({
        kind: 'api',
        executionMode: 'remoteDebug',
        steps: [
          {
            id: 'create',
            name: '创建测试批次',
            fileId: 'save-api',
            method: 'POST',
            path: '/oil/purchase-batch/save',
            body: { batchCode: 'AI_TEST_BATCH_001', purchaseQty: 100 },
            assertions: [
              { target: 'status', operator: 'equals', expected: 200 },
              { target: '$.code', operator: 'equals', expected: 0 },
              { target: '$.data.id', operator: 'exists' },
            ],
            capture: { createdId: '$.data.id', batchCode: '$.data.batchCode' },
          },
          {
            id: 'detail',
            name: '验证详情',
            fileId: 'detail-api',
            method: 'GET',
            path: '/oil/purchase-batch/detail',
            query: { id: '{{createdId}}' },
            assertions: [
              { target: 'status', operator: 'equals', expected: 200 },
              { target: '$.data.batchCode', operator: 'equals', expected: '{{batchCode}}' },
            ],
          },
          {
            id: 'update',
            name: '修改测试批次',
            fileId: 'save-api',
            method: 'POST',
            path: '/oil/purchase-batch/save',
            body: { id: '{{createdId}}', batchCode: '{{batchCode}}', purchaseQty: 120 },
            assertions: [{ target: '$.data.purchaseQty', operator: 'equals', expected: 999 }],
          },
        ],
        cleanupSteps: [
          {
            id: 'cleanup-delete',
            name: '删除测试批次',
            fileId: 'delete-api',
            method: 'DELETE',
            path: '/oil/purchase-batch/delete',
            query: { id: '{{createdId}}' },
            assertions: [
              { target: 'status', operator: 'equals', expected: 200 },
              { target: '$.code', operator: 'equals', expected: 0 },
            ],
          },
        ],
      }),
      {
        remoteExecutor: {
          executeFile: async (fileId, request, options) => {
            calls.push({ fileId, request, options });
            const requestBody = request.body as { id?: unknown } | undefined;
            if (fileId === 'save-api' && requestBody?.id) {
              return {
                status: 200,
                data: {
                  code: 0,
                  data: {
                    id: requestBody.id,
                    batchCode: 'AI_TEST_BATCH_001',
                    purchaseQty: 120,
                  },
                },
              };
            }
            if (fileId === 'save-api') {
              return {
                status: 200,
                data: {
                  code: 0,
                  data: { id: 9001, batchCode: 'AI_TEST_BATCH_001', purchaseQty: 100 },
                },
              };
            }
            if (fileId === 'detail-api') {
              return {
                status: 200,
                data: { code: 0, data: { id: 9001, batchCode: 'AI_TEST_BATCH_001' } },
              };
            }
            return { status: 200, data: { code: 0, data: null } };
          },
        },
      },
    );

    expect(result.status).toBe('failed');
    expect(calls.map((call) => call.fileId)).toEqual([
      'save-api',
      'detail-api',
      'save-api',
      'delete-api',
    ]);
    expect(calls[1]?.request.query).toEqual({ id: 9001 });
    expect(calls[2]?.request.body).toEqual({
      id: 9001,
      batchCode: 'AI_TEST_BATCH_001',
      purchaseQty: 120,
    });
    expect(calls[3]?.request.query).toEqual({ id: 9001 });
    expect(result.logs.some((entry) => entry.message.includes('清理'))).toBe(true);
    expect(result.error).toBe('lifecycle step failed');
    expect(result.snapshot).toEqual({
      code: 0,
      data: { id: 9001, batchCode: 'AI_TEST_BATCH_001', purchaseQty: 120 },
    });
    expect(result.requestLogs.at(-1)?.response).toEqual({ code: 0, data: null });
  });

  it.each([true, false])(
    'preserves lifecycle acceptance passed=%s when cleanup fails',
    async (acceptancePassed) => {
      const result = await runApiTestCase(
        apiCase({
          kind: 'api',
          executionMode: 'remoteDebug',
          steps: [
            {
              id: 'create',
              name: '创建测试数据',
              fileId: 'save-api',
              method: 'POST',
              path: '/save',
              body: { code: 'AI_TEST_CLEANUP_001' },
              assertions: [
                { target: '$.code', operator: 'equals', expected: acceptancePassed ? 0 : 1 },
              ],
              capture: { createdId: '$.data.id' },
            },
          ],
          cleanupSteps: [
            {
              id: 'cleanup',
              name: '清理测试数据',
              fileId: 'delete-api',
              method: 'DELETE',
              path: '/delete',
              query: { id: '{{createdId}}' },
              assertions: [{ target: '$.code', operator: 'equals', expected: 0 }],
            },
          ],
        }),
        {
          remoteExecutor: {
            executeFile: async (fileId) =>
              fileId === 'delete-api'
                ? { status: 500, data: { code: 500, message: 'delete failed' } }
                : { status: 200, data: { code: 0, data: { id: 1 } } },
          },
        },
      );

      expect(result.status).toBe('failed');
      expect(result.error).toBe(
        acceptancePassed ? 'cleanup failed' : 'lifecycle step failed; cleanup failed',
      );
      expect(result.snapshot).toEqual({ code: 0, data: { id: 1 } });
      expect(result.requestLogs.at(-1)?.response).toEqual({ code: 500, message: 'delete failed' });
      expect(result.assertionResults.some((item) => item.name.includes('清理'))).toBe(true);
    },
  );

  it('handles pagination, sorting and filtering with rollback', async () => {
    const seedData = [
      { id: 1, name: 'Alpha', status: 'enabled' },
      { id: 2, name: 'Beta', status: 'disabled' },
      { id: 3, name: 'Gamma', status: 'enabled' },
    ];
    const result = await runApiTestCase(
      apiCase({
        kind: 'api',
        method: 'GET',
        query: { status: 'enabled', page: 1, pageSize: 1, sortField: 'id', sortOrder: 'desc' },
        sandbox: { seedData },
        assertions: [
          { target: '$.data.total', operator: 'equals', expected: 2 },
          { target: '$.data.list[0].id', operator: 'equals', expected: 3 },
        ],
      }),
    );

    expect(result.status).toBe('passed');
    expect(seedData).toHaveLength(3);
  });

  it('treats pageNo as a page alias in sandbox list queries', async () => {
    const result = await runApiTestCase(
      apiCase({
        kind: 'api',
        method: 'GET',
        query: { pageNo: 2, pageSize: 1 },
        sandbox: {
          seedData: [
            { id: 1, name: 'Alpha' },
            { id: 2, name: 'Beta' },
          ],
        },
        assertions: [
          { target: '$.data.page', operator: 'equals', expected: 2 },
          { target: '$.data.total', operator: 'equals', expected: 2 },
          { target: '$.data.list[0].id', operator: 'equals', expected: 2 },
        ],
      }),
    );

    expect(result.status).toBe('passed');
  });

  it('simulates create/update/delete without mutating seed data', async () => {
    const seedData = [{ id: 1, name: 'Alpha' }];
    const create = await runApiTestCase(
      apiCase({
        kind: 'api',
        method: 'POST',
        body: { name: 'Beta' },
        sandbox: { seedData },
        assertions: [{ target: '$.data.id', operator: 'equals', expected: 2 }],
      }),
    );
    const update = await runApiTestCase(
      apiCase({
        kind: 'api',
        method: 'PUT',
        body: { id: 1, name: 'Alpha Updated' },
        sandbox: { seedData },
        assertions: [{ target: '$.data.name', operator: 'equals', expected: 'Alpha Updated' }],
      }),
    );
    const remove = await runApiTestCase(
      apiCase({
        kind: 'api',
        method: 'DELETE',
        body: { id: 1 },
        sandbox: { seedData },
        assertions: [{ target: '$.data', operator: 'equals', expected: null }],
      }),
    );

    expect(create.status).toBe('passed');
    expect(update.status).toBe('passed');
    expect(remove.status).toBe('passed');
    expect(seedData).toEqual([{ id: 1, name: 'Alpha' }]);
  });

  it('supports typeOf assertions for JSON value kinds', async () => {
    const result = await runApiTestCase(
      apiCase({
        kind: 'api',
        method: 'GET',
        expected: {
          status: 200,
          response: {
            data: {
              list: [{ id: 1 }],
              detail: { id: 1 },
              name: 'Alpha',
              count: 1,
              enabled: true,
              deletedAt: null,
            },
          },
        },
        sandbox: {
          mockResponse: {
            data: {
              list: [{ id: 1 }],
              detail: { id: 1 },
              name: 'Alpha',
              count: 1,
              enabled: true,
              deletedAt: null,
            },
          },
        },
        assertions: [
          { target: '$.data.list', operator: 'typeOf', expected: 'array' },
          { target: '$.data.detail', operator: 'typeOf', expected: 'object' },
          { target: '$.data.name', operator: 'typeOf', expected: 'string' },
          { target: '$.data.count', operator: 'typeOf', expected: 'number' },
          { target: '$.data.enabled', operator: 'typeOf', expected: 'boolean' },
          { target: '$.data.deletedAt', operator: 'typeOf', expected: 'null' },
        ],
      }),
    );

    expect(result.status).toBe('passed');
    expect(result.assertionResults.map((item) => item.actual)).toEqual([
      'array',
      'object',
      'string',
      'number',
      'boolean',
      'null',
    ]);
  });

  it('passes exists assertions without pinning dynamic field values', async () => {
    const result = await runApiTestCase(
      apiCase({
        kind: 'api',
        method: 'GET',
        expected: {
          status: 200,
          response: { data: { requestId: `REQ-${Date.now()}` } },
        },
        sandbox: { mockResponse: { data: { requestId: `REQ-${Date.now()}` } } },
        assertions: [{ target: '$.data.requestId', operator: 'exists' }],
      }),
    );

    expect(result.status).toBe('passed');
    expect(result.assertionResults[0]).toMatchObject({
      target: '$.data.requestId',
      operator: 'exists',
      passed: true,
    });
  });

  it('reports clear messages for failed type assertions', async () => {
    const result = await runApiTestCase(
      apiCase({
        kind: 'api',
        method: 'GET',
        expected: {
          status: 200,
          response: { data: { list: { id: 1 } } },
        },
        sandbox: { mockResponse: { data: { list: { id: 1 } } } },
        assertions: [{ target: '$.data.list', operator: 'typeOf', expected: 'array' }],
      }),
    );

    expect(result.status).toBe('failed');
    expect(result.assertionResults[0]?.message).toBe(
      '$.data.list 类型断言失败，期望 array，实际 object',
    );
  });

  it('passes by assertions when expected.response is absent', async () => {
    const result = await runApiTestCase(
      apiCase({
        kind: 'api',
        method: 'GET',
        query: { page: 1, pageSize: 10 },
        sandbox: { seedData: [{ id: 1, name: 'Alpha' }] },
        assertions: [
          { target: '$.code', operator: 'equals', expected: 0 },
          { target: '$.data.list', operator: 'typeOf', expected: 'array' },
        ],
      }),
    );

    expect(result.status).toBe('passed');
    expect(result.snapshot).toMatchObject({ code: 0 });
  });

  it('does not use expected.response as sandbox response', async () => {
    const result = await runApiTestCase(
      apiCase({
        kind: 'api',
        method: 'GET',
        query: { page: 1, pageSize: 10 },
        expected: {
          status: 200,
          response: { code: 0, data: { total: 999, list: [{ id: 999 }] } },
        },
        sandbox: { seedData: [{ id: 1, name: 'Alpha' }] },
        assertions: [
          { target: '$.data.total', operator: 'equals', expected: 1 },
          { target: '$.data.list[0].id', operator: 'equals', expected: 1 },
        ],
      }),
    );

    expect(result.status).toBe('passed');
    expect(result.snapshot).toMatchObject({ code: 0, data: { total: 1 } });
  });

  it('uses sandbox mockResponse and mockStatus for fixed simulated responses', async () => {
    const result = await runApiTestCase(
      apiCase({
        kind: 'api',
        method: 'GET',
        expected: {
          status: 200,
          response: { code: 0, data: { value: 'expected-only' } },
        },
        sandbox: {
          mockStatus: 202,
          mockResponse: { code: 0, data: { value: 'mocked' } },
        },
        assertions: [
          { target: 'status', operator: 'equals', expected: 202 },
          { target: '$.data.value', operator: 'equals', expected: 'mocked' },
        ],
      }),
    );

    expect(result.status).toBe('passed');
    expect(result.snapshot).toEqual({ code: 0, data: { value: 'mocked' } });
    expect(result.requestLogs[0]).toMatchObject({ status: 202 });
  });

  it('does not compare expected.response when remote assertions pass', async () => {
    const result = await runApiTestCase(
      apiCase({
        kind: 'api',
        executionMode: 'remoteDebug',
        method: 'GET',
        expected: {
          status: 200,
          response: { code: 0, data: { value: 'expected' } },
        },
        assertions: [
          { target: 'status', operator: 'equals', expected: 200 },
          { target: '$.code', operator: 'equals', expected: 0 },
        ],
      }),
      {
        remoteExecutor: {
          executeFile: async () => ({
            status: 200,
            data: { code: 0, data: { value: 'actual' } },
            duration: 12,
          }),
        },
      },
    );

    expect(result.status).toBe('passed');
    expect(result.snapshot).toEqual({ code: 0, data: { value: 'actual' } });
  });

  it('wraps successful unwrapped remote responses for assertions', async () => {
    const result = await runApiTestCase(
      apiCase({
        kind: 'api',
        executionMode: 'remoteDebug',
        method: 'GET',
        assertions: [
          { target: 'status', operator: 'equals', expected: 200 },
          { target: '$.code', operator: 'equals', expected: 0 },
          { target: '$.data.objList', operator: 'typeOf', expected: 'array' },
          { target: '$.data.pageDesc.totalRows', operator: 'gte', expected: 1 },
        ],
      }),
      {
        remoteExecutor: {
          executeFile: async () => ({
            status: 200,
            data: { objList: [{ id: 1 }], pageDesc: { totalRows: 1 } },
            duration: 12,
          }),
        },
      },
    );

    expect(result.status).toBe('passed');
    expect(result.snapshot).toEqual({ objList: [{ id: 1 }], pageDesc: { totalRows: 1 } });
  });

  it('fails on request schema and assertion errors', async () => {
    const result = await runApiTestCase(
      apiCase({
        kind: 'api',
        method: 'GET',
        requestSchema: { required: ['id'] },
        assertions: [{ target: 'status', operator: 'equals', expected: 200 }],
      }),
    );

    expect(result.status).toBe('failed');
    expect(result.assertionResults[0]?.name).toBe('必填参数 id');
  });
});
