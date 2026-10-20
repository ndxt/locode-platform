// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext, PluginFileExecutionResult } from '@shenbi/editor-plugin-api';
import type { PageSchema } from '@shenbi/schema';
import {
  savedTestArtifactFingerprint,
  type BusinessProgressRuntimeCase,
  savedTestRunEvidence,
  savedTestCaseDefinitionFingerprint,
  cloneBusinessProgressRuntimeCase,
  type BusinessProgressEvidenceBinding,
} from '@local/claude-code-agent-core/browser';
import { runMountedPageTestCase } from '../mounted-page-runner';
import { executeTestCase } from '../test-case-executor';
import type { TestCaseDraft } from '../types';

function page(): PageSchema {
  return {
    id: 'authored-id-is-not-native-owner',
    state: { count: { default: 0 }, loaded: { default: false } },
    lifecycle: { onLoad: [{ type: 'setState', key: 'loaded', value: true }] },
    body: {
      component: 'Container',
      children: [
        {
          id: 'increment',
          component: 'Button',
          children: 'Add',
          events: { onClick: [{ type: 'setState', key: 'count', value: '{{state.count + 1}}' }] },
        },
        { id: 'count', component: 'Typography.Text', children: '{{state.count}}' },
      ],
    },
  };
}

function testCase(
  steps: Extract<TestCaseDraft['content'], { kind: 'page' }>['steps'],
): TestCaseDraft {
  return {
    caseId: 'case-1',
    targetFileId: 'case-metadata-other-page',
    targetFileType: 'page',
    name: 'actual page behavior',
    enabled: true,
    source: 'manual',
    tags: [],
    content: { kind: 'page', steps },
  };
}

function setup(schema = page(), nativeResult?: PluginFileExecutionResult) {
  const root = document.createElement('div');
  root.innerHTML = '<div data-original-preview>Idle preview</div>';
  document.body.append(root);
  const executeFile = vi.fn(
    async () =>
      nativeResult ?? {
        status: 207,
        data: { count: 4 },
        logs: [],
        duration: 1,
        nativeExecution: {
          applicationId: 'app-1',
          fileId: 'native-api',
          executor: 'gateway-draft' as const,
          outcome: 'completed' as const,
        },
      },
  );
  const readFile = vi.fn(async (fileId: string) =>
    fileId === 'api-node'
      ? {
          id: 'native-api',
          name: 'Fixture API',
          type: 'api-gateway',
          nodes: [
            {
              id: 'start',
              kind: 'start',
              label: 'Start',
              position: { x: 0, y: 0 },
              config: { httpMethod: 'POST', path: '/fixture/business' },
            },
            {
              id: 'end',
              kind: 'end',
              label: 'End',
              position: { x: 100, y: 0 },
              config: { resultType: 'data' },
            },
          ],
          edges: [
            {
              id: 'edge',
              source: 'start',
              sourceHandle: 'request',
              target: 'end',
              targetHandle: 'input',
            },
          ],
        }
      : schema,
  );
  const listTree = vi.fn(async () => [
    {
      id: 'selected-page-node',
      remoteId: 'native-page',
      type: 'file',
      fileType: 'page',
      name: 'Actual page',
    },
    {
      id: 'api-node',
      remoteId: 'native-api',
      type: 'file',
      fileType: 'api',
      name: 'Actual Gateway',
    },
  ]);
  const context = {
    filesystem: { readFile, listTree, executeFile },
    backend: {
      applicationId: 'app-1',
      captureProjectGeneration: () => '7',
    },
  } as unknown as PluginContext;
  return { root, context, executeFile, readFile, listTree };
}

const options = {
  applicationId: 'app-1',
  targetFileId: 'selected-page-node',
  targetFileType: 'page' as const,
};

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('explicit mounted page runner', () => {
  it('runs the actual engine, Ant Design events and live state against the selected immutable source', async () => {
    const source = page();
    const original = structuredClone(source);
    const host = setup(source);
    const draft = testCase([
      { type: 'assertState', value: 'loaded', expected: true },
      { type: 'click', locator: { nodeId: 'increment' } },
      { type: 'assertState', value: 'count', expected: 1 },
      { type: 'assertText', locator: { nodeId: 'count' }, expected: '1' },
    ]);
    if (draft.content.kind === 'page')
      draft.content.schemaSnapshot = {
        body: { component: 'Container' },
        lifecycle: { onLoad: [{ type: 'callGateway', gatewayFileId: 'snapshot-trap' }] },
      };
    expect(host.executeFile).not.toHaveBeenCalled();
    const result = await runMountedPageTestCase(host.context, draft, {
      ...options,
      root: host.root,
    });
    expect(result.status, JSON.stringify(result)).toBe('passed');
    expect(result.assertionResults).toHaveLength(4);
    expect(result.pageRuntime).toMatchObject({
      nativeFileId: 'native-page',
      nodeId: 'selected-page-node',
      mounted: true,
      sourceFingerprint: await savedTestArtifactFingerprint(original, {}),
      sourceBindingVerified: false,
      executedTargetFileIds: ['native-page'],
      limitationCodes: ['mounted-source-binding-unverified'],
    });
    expect(source).toEqual(original);
    expect(host.executeFile).not.toHaveBeenCalled();
    expect(host.root.querySelector('[data-original-preview]')).toHaveProperty('hidden', false);
    expect(host.root.querySelector('.test-center-mounted-page')).toBeNull();
  });

  it('captures a single genuine lifecycle Gateway invocation and observes response-driven state', async () => {
    const source = page();
    source.lifecycle = {
      onMount: [
        {
          type: 'callGateway',
          gatewayFileId: 'api-node',
          data: { businessId: 'fixture' },
          onSuccess: [{ type: 'setState', key: 'count', value: '{{response.count}}' }],
        },
      ],
    };
    const host = setup(source);
    const result = await runMountedPageTestCase(
      host.context,
      testCase([
        { type: 'assertState', value: 'count', expected: 4 },
        {
          type: 'assertGatewayPayload',
          expected: {
            gatewayFileId: 'api-node',
            method: 'POST',
            path: '/fixture/business',
            payload: { businessId: 'fixture' },
          },
        },
      ]),
      { ...options, root: host.root },
    );
    expect(result.status, JSON.stringify(result)).toBe('passed');
    expect(host.executeFile).toHaveBeenCalledTimes(1);
    expect(host.executeFile).toHaveBeenCalledWith(
      'api-node',
      expect.objectContaining({
        method: 'POST',
        path: '/fixture/business',
        body: { businessId: 'fixture' },
      }),
      { mode: 'debug' },
    );
    expect(result.requestLogs[0]).toMatchObject({ status: 207, response: { count: 4 } });
    expect(result.pageRuntime?.executedTargetFileIds).toEqual(['native-page', 'native-api']);
  });

  it('binds the actual loaded Gateway body to native dependencies without replaying a mismatched execution', async () => {
    const draft = testCase([{ type: 'assertState', value: 'count', expected: 4 }]);
    const schema = { ...page(), tests: [draft as unknown as Record<string, unknown>] };
    schema.lifecycle = {
      onLoad: [
        {
          type: 'callGateway',
          gatewayFileId: 'api-node',
          onSuccess: [{ type: 'setState', key: 'count', value: '{{response.count}}' }],
        },
      ],
    };
    const host = setup(schema);
    const beganAt = Date.now();
    const receipts: BusinessProgressRuntimeCase[] = [];
    const result = await executeTestCase({
      context: host.context,
      testCase: draft,
      previewRoot: host.root,
      pageRuntime: options,
      capture: {
        applicationId: 'app-1',
        targetFileId: 'selected-page-node',
        targetFileType: 'page',
        runId: 10,
        record: (receipt) => receipts.push(receipt),
      },
    });
    expect(result.status, JSON.stringify(result)).toBe('passed');
    expect(receipts[0]!.executedTargetFileIds).toEqual(['native-page', 'native-api']);
    const gateway = await host.readFile('api-node');
    const identity = {
      applicationId: 'app-1',
      generation: '7',
      fileId: 'native-page',
      fileType: 'page',
    };
    const gatewayIdentity = {
      applicationId: 'app-1',
      generation: '7',
      fileId: 'native-api',
      fileType: 'api',
    };
    const expected: BusinessProgressEvidenceBinding = {
      applicationId: 'app-1',
      generation: '7',
      identity,
      target: '/workspace/page.page.json',
      fingerprint: await savedTestArtifactFingerprint(schema, identity),
      checks: [{ pointer: '/body/component', equals: 'Container' }],
      dependencies: {
        '/workspace/call.api.json': await savedTestArtifactFingerprint(gateway, gatewayIdentity),
      },
      dependencyFileIds: { '/workspace/call.api.json': 'native-api' },
    };
    const fresh = {
      ...expected,
      runtimeSource: {
        fingerprint: await savedTestArtifactFingerprint(schema, {}),
        caseFingerprints: { 'case-1': await savedTestCaseDefinitionFingerprint(draft) },
        dependencyFingerprints: { 'native-api': await savedTestArtifactFingerprint(gateway, {}) },
      },
    };
    const observed = {
      origin: 'platform-host' as const,
      sourceId: '10',
      startedAt: beganAt,
      completedAt: Date.now(),
      before: fresh,
      after: structuredClone(fresh),
    };
    const run = {
      status: 'completed' as const,
      runId: 10,
      requiredCaseIds: ['case-1'],
      cases: [cloneBusinessProgressRuntimeCase(receipts[0]!)],
    };
    expect(savedTestRunEvidence(expected, observed, run).state).toBe('passed');
    observed.after.runtimeSource.dependencyFingerprints['native-api'] = 'different-saved-route';
    expect(() => savedTestRunEvidence(expected, observed, run)).toThrow(/loaded Gateway/);
    expect(host.executeFile).toHaveBeenCalledTimes(1);
  });

  it('does not issue trusted proof when the native Gateway receipt belongs to a different API', async () => {
    const draft = testCase([{ type: 'assertState', value: 'count', expected: 4 }]);
    const source = { ...page(), tests: [draft as unknown as Record<string, unknown>] };
    source.lifecycle = {
      onLoad: [
        {
          type: 'callGateway',
          gatewayFileId: 'api-node',
          onSuccess: [{ type: 'setState', key: 'count', value: '{{response.count}}' }],
        },
      ],
    };
    const host = setup(source, {
      status: 207,
      data: { count: 4 },
      logs: [],
      duration: 1,
      nativeExecution: {
        applicationId: 'app-1',
        fileId: 'different-api',
        executor: 'gateway-draft',
        outcome: 'completed',
      },
    });
    const receipts: BusinessProgressRuntimeCase[] = [];
    const result = await executeTestCase({
      context: host.context,
      testCase: draft,
      previewRoot: host.root,
      pageRuntime: options,
      capture: {
        applicationId: 'app-1',
        targetFileId: 'selected-page-node',
        targetFileType: 'page',
        runId: 10,
        record: (receipt) => receipts.push(receipt),
      },
    });
    expect(result.status).toBe('passed');
    expect(result.pageRuntime?.limitationCodes).toContain('native-gateway-provenance-unavailable');
    expect(receipts[0]!.outcome).toBe('unavailable');
    expect(receipts[0]!.executedTargetFileIds).toEqual(['native-page']);
    expect(host.executeFile).toHaveBeenCalledTimes(1);
  });

  it('binds a true mounted execution to two fresh native source digests and rejects an unsaved changed case', async () => {
    const draft = testCase([{ type: 'assertState', value: 'loaded', expected: true }]);
    const schema = { ...page(), tests: [draft as unknown as Record<string, unknown>] };
    const host = setup(schema);
    const beganAt = Date.now();
    const receipts: BusinessProgressRuntimeCase[] = [];
    const result = await executeTestCase({
      context: host.context,
      testCase: draft,
      previewRoot: host.root,
      pageRuntime: options,
      capture: {
        applicationId: 'app-1',
        targetFileId: 'selected-page-node',
        targetFileType: 'page',
        runId: 9,
        record: (receipt) => receipts.push(receipt),
      },
    });
    expect(result.status).toBe('passed');
    expect(receipts[0]).toMatchObject({
      executor: 'page-host',
      targetFileId: 'native-page',
      runId: 9,
      outcome: 'completed',
      executedTargetFileIds: ['native-page'],
    });
    expect(receipts[0]).not.toHaveProperty('targetFileId', 'case-metadata-other-page');
    const identity = {
      applicationId: 'app-1',
      generation: '7',
      fileId: 'native-page',
      fileType: 'page',
    };
    const expected: BusinessProgressEvidenceBinding = {
      applicationId: 'app-1',
      generation: '7',
      identity,
      target: '/workspace/page.page.json',
      fingerprint: await savedTestArtifactFingerprint(schema, identity),
      checks: [{ pointer: '/body/component', equals: 'Container' }],
      dependencies: {},
    };
    const fresh = {
      ...expected,
      runtimeSource: {
        fingerprint: await savedTestArtifactFingerprint(schema, {}),
        caseFingerprints: { 'case-1': await savedTestCaseDefinitionFingerprint(draft) },
      },
    };
    const observed = {
      origin: 'platform-host' as const,
      sourceId: '9',
      startedAt: beganAt,
      completedAt: Date.now(),
      before: fresh,
      after: structuredClone(fresh),
    };
    const run = {
      status: 'completed' as const,
      runId: 9,
      requiredCaseIds: ['case-1'],
      cases: [cloneBusinessProgressRuntimeCase(receipts[0]!)],
    };
    expect(savedTestRunEvidence(expected, observed, run).state).toBe('passed');
    observed.after.runtimeSource.caseFingerprints['case-1'] = 'changed-case';
    expect(() => savedTestRunEvidence(expected, observed, run)).toThrow(/executed case/);
    observed.after.runtimeSource = structuredClone(fresh.runtimeSource);
    expect(() => savedTestRunEvidence(expected, observed, JSON.parse(JSON.stringify(run)))).toThrow(
      /trusted mounted/,
    );
  });

  it.each([
    [
      'nested',
      { body: { component: 'Model', props: { fileId: 'nested' } } },
      'nested-page-runtime-unavailable',
    ],
    [
      'extension',
      { body: { component: 'CustomBusinessWidget' } },
      'component-runtime-unavailable:CustomBusinessWidget',
    ],
    ['mobile', { surface: 'mobile' }, 'mobile-runtime-resolver-unavailable'],
    [
      'fetch',
      { lifecycle: { onLoad: [{ type: 'fetch', url: '/business' }] } },
      'native-fetch-provenance-unavailable',
    ],
    [
      'script',
      { methods: { run: { body: [{ type: 'script', code: 'fetch("/business")' }] } } },
      'script-request-provenance-unavailable',
    ],
    [
      'datasource',
      { dataSources: { orders: { url: '/orders' } } },
      'datasource-native-provenance-unavailable',
    ],
  ])(
    'reports %s support as unavailable before mounting or calling business',
    async (_label, patch, code) => {
      const source = { ...page(), ...patch } as PageSchema;
      const host = setup(source);
      const result = await runMountedPageTestCase(
        host.context,
        testCase([{ type: 'assertVisible', locator: { nodeId: 'increment' } }]),
        { ...options, root: host.root },
      );
      expect(result.status).toBe('failed');
      expect(result.pageRuntime).toMatchObject({ mounted: false, limitationCodes: [code] });
      expect(host.executeFile).not.toHaveBeenCalled();
    },
  );

  it('does not replay uncertain transport or turn its missing response into HTTP 200', async () => {
    const source = page();
    source.lifecycle = { onLoad: [{ type: 'callGateway', gatewayFileId: 'api-node' }] };
    const host = setup(source);
    host.executeFile.mockRejectedValueOnce(new Error('native request acknowledgment lost'));
    const result = await runMountedPageTestCase(
      host.context,
      testCase([{ type: 'assertVisible', locator: { nodeId: 'increment' } }]),
      { ...options, root: host.root },
    );
    expect(result.status).toBe('failed');
    expect(result.pageRuntime?.limitationCodes).toContain('native-gateway-outcome-unknown');
    expect(result.requestLogs[0]).not.toHaveProperty('status');
    expect(host.executeFile).toHaveBeenCalledTimes(1);
  });

  it('does not mount or execute a cancelled run', async () => {
    const source = page();
    source.lifecycle = { onLoad: [{ type: 'callGateway', gatewayFileId: 'api-node' }] };
    const host = setup(source);
    const controller = new AbortController();
    controller.abort();
    const result = await runMountedPageTestCase(
      host.context,
      testCase([{ type: 'assertState', value: 'loaded', expected: true }]),
      { ...options, root: host.root, signal: controller.signal },
    );
    expect(result.pageRuntime).toMatchObject({
      mounted: false,
      limitationCodes: ['page-run-cancelled'],
    });
    expect(host.executeFile).not.toHaveBeenCalled();
  });

  it('preserves cancellation while an actual native request remains pending, without replay or late log mutation', async () => {
    const source = page();
    source.lifecycle = { onLoad: [{ type: 'callGateway', gatewayFileId: 'api-node' }] };
    const host = setup(source);
    let acknowledge!: (value: PluginFileExecutionResult) => void;
    const controller = new AbortController();
    host.executeFile.mockImplementationOnce(async () => {
      controller.abort();
      return await new Promise<PluginFileExecutionResult>((resolve) => {
        acknowledge = resolve;
      });
    });
    const result = await runMountedPageTestCase(
      host.context,
      testCase([{ type: 'assertVisible', locator: { nodeId: 'increment' } }]),
      { ...options, root: host.root, signal: controller.signal },
    );
    expect(result.status).toBe('failed');
    expect(result.pageRuntime?.limitationCodes).toContain('page-run-cancelled');
    expect(result.requestLogs[0]).not.toHaveProperty('status');
    acknowledge({ status: 202, data: {}, logs: [], duration: 1 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(host.executeFile).toHaveBeenCalledTimes(1);
    expect(result.requestLogs[0]).not.toHaveProperty('status');
  });

  it('does not derive a native owner from authored IDs or case metadata', async () => {
    const host = setup();
    host.listTree.mockResolvedValueOnce([]);
    const result = await runMountedPageTestCase(
      host.context,
      testCase([{ type: 'assertState', value: 'loaded', expected: true }]),
      { ...options, root: host.root },
    );
    expect(result.status).toBe('passed');
    expect(result.pageRuntime).not.toHaveProperty('nativeFileId');
    expect(result.pageRuntime?.executedTargetFileIds).toEqual([]);
    expect(result.pageRuntime?.limitationCodes).toContain('native-page-owner-unavailable');
  });
});
