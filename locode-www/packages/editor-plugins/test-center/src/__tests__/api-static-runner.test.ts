import { describe, expect, it } from 'vitest';
import { runApiStaticTestCase } from '../api-static-runner';
import type { TestCaseDraft } from '../types';

const validDocument = {
  id: 'api1',
  name: '测试接口',
  type: 'api-gateway',
  meta: { taskType: 'G', routeUrl: '/api/test', requestBodyType: 'obj' },
  nodes: [
    {
      id: 'node_start',
      kind: 'start',
      label: '开始',
      position: { x: 0, y: 0 },
      config: { httpMethod: 'GET', path: '/api/test' },
    },
    {
      id: 'node_end',
      kind: 'end',
      label: '结束',
      position: { x: 240, y: 0 },
      config: { resultType: 'data', returnData: { __type__: 'variable', value: 'node_start' } },
    },
  ],
  edges: [
    {
      id: 'edge_start_end',
      source: 'node_start',
      sourceHandle: 'request',
      target: 'node_end',
      targetHandle: 'result',
    },
  ],
};

function staticCase(): TestCaseDraft {
  return {
    caseId: 'static-case',
    targetFileId: 'api1',
    targetFileType: 'api',
    name: '静态结构检查',
    enabled: true,
    source: 'ai',
    tags: ['ai', 'node-derived', 'static', 'gateway-graph'],
    content: {
      kind: 'api-static',
      validatorVersion: 1,
      checks: ['graph', 'ports', 'control-flow', 'node-config', 'expressions'],
    },
  };
}

describe('runApiStaticTestCase', () => {
  it('passes when the loaded API document has no static errors', async () => {
    const result = await runApiStaticTestCase(staticCase(), {
      loadApiDocument: async () => validDocument,
      now: () => 1000,
    });

    expect(result.status).toBe('passed');
    expect(result.requestLogs).toEqual([]);
    expect(result.assertionResults.some((item) => item.name === '图结构')).toBe(true);
  });

  it('fails with assertion rows for invalid static structure', async () => {
    const result = await runApiStaticTestCase(staticCase(), {
      document: {
        ...validDocument,
        edges: [
          {
            id: 'edge_bad',
            source: 'node_start',
            sourceHandle: 'bad',
            target: 'node_missing',
            targetHandle: 'result',
          },
        ],
      },
    });

    expect(result.status).toBe('failed');
    expect(result.assertionResults.map((item) => item.target)).toEqual(
      expect.arrayContaining(['edge_bad.sourceHandle', 'edge_bad.target']),
    );
  });
});
