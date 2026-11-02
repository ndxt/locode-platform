import { describe, expect, it } from 'vitest';
import type { WebSubagentRunRecord } from '../packages/web/src/database.js';
import { subagentRunView } from '../packages/locode-bridge/src/subagentRunView.js';

describe('subagentRunView', () => {
  it('maps the legacy empty-summary sentinel to an incomplete warning without mutating storage', () => {
    const stored = runRecord({
      state: 'failed',
      summary: 'Sub-agent completed without a summary.',
      latestActivity: 'Failed',
    });

    expect(subagentRunView(stored)).toMatchObject({
      state: 'incomplete',
      errorCode: 'AGENT_EMPTY_SUMMARY',
      summary: undefined,
      latestActivity: undefined,
    });
    expect(stored).toMatchObject({
      state: 'failed',
      summary: 'Sub-agent completed without a summary.',
      latestActivity: 'Failed',
    });
  });

  it('preserves real failures and summaries unchanged', () => {
    const stored = runRecord({
      state: 'failed',
      summary: 'Provider connection failed.',
      errorCode: 'MODEL_PROVIDER_FAILED',
    });

    expect(subagentRunView(stored)).toMatchObject({
      state: 'failed',
      summary: 'Provider connection failed.',
      errorCode: 'MODEL_PROVIDER_FAILED',
    });
  });
});

function runRecord(overrides: Partial<WebSubagentRunRecord>): WebSubagentRunRecord {
  return {
    id: 'run-1',
    runId: 'run-1',
    rootRunId: 'root-1',
    traceId: 'trace-1',
    agentId: 'agent-1',
    displayName: 'Curie',
    colorIndex: 0,
    role: 'implement',
    description: 'Generate an API',
    access: 'write',
    writeScopes: ['/workspace/api.json'],
    background: false,
    state: 'completed',
    createdAt: '2026-08-19T00:00:00.000Z',
    updatedAt: '2026-08-19T00:01:00.000Z',
    ...overrides,
  };
}
