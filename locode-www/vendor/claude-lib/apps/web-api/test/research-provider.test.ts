import assert from 'node:assert/strict';
import test from 'node:test';
import { Hono } from 'hono';
import {
  createResearchSearchHandler,
  createResearchMcpTraceObserver,
  selectResearchSearchProvider,
} from '../src/researchSearch.js';
import type { AgentTraceRequestContext, AgentTraceStore } from '../src/agentTrace.js';
import { RuntimeIdentityError } from '../src/runtimeIdentity.js';
import { RuntimeScopeError } from '../src/runtimeScope.js';

const scope = {
  applicationId: 'app-fixture',
  topUnit: 'tenant-fixture',
  sessionId: 'session-fixture',
  ownerFingerprint: 'a'.repeat(64),
};
const providerInput = { query: 'fixture only', maxResults: 2, scope };

test('explicit independent mode never evaluates the model provider or falls back for an unknown mode', async () => {
  for (const mode of ['zhipu_mcp', 'model', 'unknown-mode', undefined]) {
    let models = 0,
      mcps = 0;
    const resolved = selectResearchSearchProvider({
      mode,
      modelProvider() {
        models += 1;
        return async () => ({ status: 'ok', sources: [] });
      },
      zhipuProvider() {
        mcps += 1;
        return async () => ({ status: 'not_configured', reason: 'fixture missing key' });
      },
    });
    assert.equal(typeof resolved, 'function');
    if (typeof resolved !== 'function') throw new Error('expected selected provider');
    const result = await resolved(providerInput);
    assert.equal(models, mode === 'model' || mode === undefined ? 1 : 0);
    assert.equal(mcps, mode === 'zhipu_mcp' ? 1 : 0);
    assert.equal(
      result.status,
      mode === 'zhipu_mcp' ? 'not_configured' : mode === 'unknown-mode' ? 'unsupported' : 'ok',
    );
  }
});

test('native identity, developer authorization and tenant agreement precede independent provider selection', async () => {
  for (const failure of ['identity', 'access', 'tenant'] as const) {
    let providers = 0;
    const app = new Hono();
    app.post(
      '/research',
      createResearchSearchHandler({
        async authenticate() {
          if (failure === 'identity') throw new RuntimeIdentityError(401);
          return { userId: 'verified-user' };
        },
        async authorizeScope(input) {
          assert.equal(input.manage, true);
          if (failure === 'access') throw new RuntimeScopeError(403);
          return { applicationId: scope.applicationId, topUnit: 'other-tenant' };
        },
        resolveProvider() {
          return selectResearchSearchProvider({
            mode: 'zhipu_mcp',
            modelProvider() {
              throw new Error('must never select model');
            },
            zhipuProvider() {
              providers += 1;
              return undefined;
            },
          });
        },
      }),
    );
    const response = await app.request('/research', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        query: 'fixture only',
        applicationId: scope.applicationId,
        topUnit: scope.topUnit,
        sessionId: scope.sessionId,
      }),
    });
    assert.equal(response.status, failure === 'identity' ? 401 : 403);
    assert.equal(providers, 0);
  }
});

test('independent trace respects capture-off and projects only native scope and safe counters', () => {
  for (const captureLevel of ['off', 'metadata'] as const) {
    const records: unknown[] = [];
    let builds = 0;
    const traceStore = {
      append(record: unknown) {
        records.push(record);
      },
      createEvent(event: unknown) {
        builds += 1;
        return event;
      },
    } as unknown as AgentTraceStore;
    const traceRequest = {
      captureLevel,
      context: {},
      responseHeaders: {},
    } as AgentTraceRequestContext;
    const observer = createResearchMcpTraceObserver({ traceStore, traceRequest, scope });
    observer({
      phase: 'completed',
      httpExchanges: 5,
      toolCalls: 1,
      responseBytes: 1000,
      durationMs: 5,
      query: 'must not log query',
      headers: 'must not log headers',
      rawResult: 'must not log raw source',
    } as never);
    assert.equal(records.length, captureLevel === 'off' ? 0 : 1);
    assert.equal(builds, captureLevel === 'off' ? 0 : 1);
    if (records.length) {
      const raw = JSON.stringify(records[0]);
      assert.equal(raw.includes('must not log'), false);
      assert.equal(raw.includes('zhipu_mcp'), true);
      const event = records[0] as { data: Record<string, unknown> };
      assert.deepEqual(
        Object.keys(event.data).sort(),
        [
          'provider',
          'route',
          'applicationId',
          'topUnit',
          'ownerFingerprint',
          'phase',
          'httpExchanges',
          'toolCalls',
          'responseBytes',
          'durationMs',
        ].sort(),
      );
    }
  }
});
