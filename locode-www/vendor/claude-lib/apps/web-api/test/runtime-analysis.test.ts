import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RuntimeAnalysisResults, describeAnalysisTables } from '../src/runtimeAnalysis.ts';
import { prepareRuntimeAgentTools } from '../src/server.ts';
import { parseRuntimePolicy } from '../src/runtimePolicy.ts';
import { RuntimeScopeError } from '../src/runtimeScope.ts';
import type { RuntimeAgentStreamInput } from '../src/runtimeAgent.ts';

const schema = {
  type: 'object',
  properties: {
    rows: {
      type: 'array',
      items: {
        type: 'object',
        required: ['group', 'amount'],
        properties: {
          group: { type: 'string', title: 'Group' },
          amount: { type: 'number', title: 'Amount' },
        },
      },
    },
    unit: { type: 'string' },
    truncated: { type: 'boolean' },
  },
};
const source = {
  optApiId: 'stats',
  definitionDigest: 'a'.repeat(64),
  values: { period: '2026-07' },
};
const contract = {
  title: 'Statistics',
  outputSchema: {
    type: 'object',
    properties: {
      code: { type: 'integer' },
      data: schema,
    },
  },
};
const request = {
  resultId: 'real',
  itemsPath: ['rows'],
  kind: 'column',
  category: 'group',
  value: 'amount',
};

test('analysis uses real values, preserves declared context, and cannot invent data or executable mappings', () => {
  const results = new RuntimeAnalysisResults();
  results.capture('real', source, contract, {
    rows: [{ group: '<script>', amount: 7.5 }],
    unit: 'hours',
    truncated: true,
  });
  const view = results.present(request);
  assert.deepEqual(view.rows, [{ group: '<script>', amount: 7.5 }]);
  assert.deepEqual(view.source.query, source.values);
  assert.equal(view.context.find((field) => field.field === 'unit')?.value, 'hours');
  assert.equal(view.context.find((field) => field.field === 'truncated')?.value, true);
  assert.throws(() => results.present({ ...request, data: [{ group: 'fake', amount: 100 }] }));
  assert.throws(() => results.present({ ...request, value: 'amount * 100' }));
  assert.throws(() => results.present({ ...request, itemsPath: ['__proto__'] }));
  assert.throws(() => new RuntimeAnalysisResults().present(request), /this turn/);
});

test('empty data stays empty, malformed numeric measures fail, and large displays explicitly truncate', () => {
  assert.deepEqual(describeAnalysisTables(contract.outputSchema), [
    {
      itemsPath: ['rows'],
      columns: [
        { field: 'group', type: 'string', label: 'Group' },
        { field: 'amount', type: 'number', label: 'Amount' },
      ],
    },
  ]);
  assert.deepEqual(describeAnalysisTables(undefined), []);
  const results = new RuntimeAnalysisResults();
  results.capture('real', source, contract, { rows: [], unit: 'hours' });
  assert.deepEqual(results.present(request).rows, []);
  results.capture('real', source, contract, { rows: [{ group: 'A', amount: '7' }] });
  assert.throws(() => results.present(request), /not numeric/);
  results.capture('real', source, contract, {
    rows: Array.from({ length: 205 }, (_, i) => ({ group: String(i), amount: i })),
  });
  const view = results.present(request);
  assert.equal(view.rows.length, 200);
  assert.equal(view.returnedRows, 205);
  assert.equal(view.displayTruncated, true);
  results.capture('real', source, { title: 'Undeclared' }, { rows: [] });
  assert.throws(() => results.present(request), /output schema/);
});

test('actual query tools supply analysis handles and recheck revocation without running the query twice', async () => {
  const config = { schemaVersion: 2, enabled: true, limits: { maxToolCallsPerTurn: 8 } };
  let revoked = false;
  let executions = 0;
  const options = {
    locodeApiBaseUrl: 'https://locode.invalid',
    fetcher: (async (url: RequestInfo | URL) => {
      const path = new URL(String(url)).pathname;
      if (path.startsWith('/app/info/'))
        return Response.json({
          code: 0,
          data: {
            applicationId: 'app',
            topUnit: 'tenant',
            appSetUp: { optAgent: config },
          },
        });
      if (path === '/dde/meta/mcp-tools') return Response.json({ code: 0, data: { tools: [{}] } });
      if (path === '/dde/run/stats') {
        executions++;
        return Response.json({
          code: 0,
          data: { rows: [{ group: 'A', amount: 3 }], unit: 'hours' },
        });
      }
      return Response.json(
        revoked
          ? { code: 403 }
          : {
              code: 0,
              data: {
                ...contract,
                inputSchema: { type: 'object', properties: {} },
                annotations: { readOnlyHint: true },
                _meta: {
                  applicationId: 'app',
                  optApiId: 'stats',
                  definitionDigest: source.definitionDigest,
                  httpMethod: 'GET',
                  execution: { effect: 'read' },
                },
              },
            },
      );
    }) as typeof fetch,
  };
  const input = {
    session: { applicationId: 'app', topUnit: 'tenant', userId: 'A' },
    policy: parseRuntimePolicy(config),
    tools: [
      {
        id: 'stats',
        gatewayFileId: 'stats',
        label: 'Stats',
        description: '',
        definitionDigest: source.definitionDigest,
      },
    ],
  } as RuntimeAgentStreamInput;
  const prepared = await prepareRuntimeAgentTools(input, options);
  const run = (id: string, values: unknown) =>
    prepared.execute({
      tool: prepared.tools.find((tool) => tool.id === id)!,
      input: values,
      session: input.session,
    });
  const query = (await run('stats', {})) as {
    selectionResultId: string;
    analysisTables: unknown[];
  };
  assert.deepEqual(query.analysisTables, describeAnalysisTables(contract.outputSchema));
  const result = (await run('present_analysis', {
    ...request,
    resultId: query.selectionResultId,
  })) as any;
  assert.deepEqual(result.analysis.rows, [{ group: 'A', amount: 3 }]);
  assert.equal(executions, 1);
  const next = await prepareRuntimeAgentTools(
    {
      ...input,
      tools: [],
      messages: [
        {
          id: 'previous',
          role: 'assistant',
          content: 'Snapshot',
          createdAt: new Date().toISOString(),
          analyses: [result.analysis],
        },
      ],
    },
    options,
  );
  const rechart = (values: unknown) =>
    next.execute({
      tool: next.tools.find((t) => t.rechart)!,
      input: values,
      session: input.session,
    });
  const changed = (await rechart({ analysisId: result.analysis.id, kind: 'bar' })) as any;
  assert.equal(changed.analysis.chart.kind, 'bar');
  assert.deepEqual(changed.analysis.source, result.analysis.source);
  assert.deepEqual(changed.analysis.rows, result.analysis.rows);
  assert.equal(result.analysis.chart.kind, 'column');
  assert.equal(executions, 1);
  assert.equal(
    (
      (await rechart({
        analysisId: result.analysis.id,
        kind: 'line',
        query: { period: 'other' },
      })) as any
    ).success,
    false,
  );
  assert.equal(
    ((await rechart({ analysisId: 'foreign-conversation', kind: 'line' })) as any).success,
    false,
  );
  revoked = true;
  await assert.rejects(
    rechart({ analysisId: result.analysis.id, kind: 'line' }),
    RuntimeScopeError,
  );
  await assert.rejects(
    run('present_analysis', { ...request, resultId: query.selectionResultId }),
    RuntimeScopeError,
  );
  assert.equal(executions, 1);
});
