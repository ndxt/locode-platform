import { describe, expect, it } from 'vitest';
import {
  createAgentTraceContext,
  createChildAgentTraceContext,
  emitAgentTrace,
  toAgentTraceError,
  type AgentTraceEvent,
} from '../packages/core/src/protocol/trace.js';
import {
  MODEL_STREAM_INCOMPLETE_CODE,
  createModelStreamDiagnostics,
  createStructuredModelError,
  isStructuredModelError,
} from '../packages/core/src/adapters/modelErrors.js';

describe('agent trace protocol', () => {
  it('creates correlated parent and child runs', () => {
    const parent = createAgentTraceContext({
      traceId: 'trace_1',
      runId: 'run_parent',
      rootRunId: 'run_parent',
      sessionId: 'session_1',
      spanId: 'span_parent',
    });
    const child = createChildAgentTraceContext(parent, {
      runId: 'run_child',
      agentId: 'agent_1',
      spanId: 'span_child',
    });

    expect(child).toMatchObject({
      traceId: 'trace_1',
      runId: 'run_child',
      rootRunId: 'run_parent',
      parentRunId: 'run_parent',
      rootSessionId: 'session_1',
      parentSpanId: 'span_parent',
      agentId: 'agent_1',
    });
  });

  it('assigns monotonically increasing sequences per sink and source', () => {
    const events: AgentTraceEvent[] = [];
    const sink = { emit: (event: AgentTraceEvent) => events.push(event) };
    const context = createAgentTraceContext({ traceId: 'trace_1', runId: 'run_1' });
    for (const source of ['runtime', 'runtime', 'model']) {
      emitAgentTrace(sink, {
        source,
        level: 'info',
        category: 'run',
        name: 'test',
        context,
      });
    }

    expect(events.map((event) => [event.source, event.sourceSequence])).toEqual([
      ['runtime', 1],
      ['runtime', 2],
      ['model', 1],
    ]);
  });

  it('never lets a failing trace sink affect the caller', () => {
    const context = createAgentTraceContext();
    expect(() =>
      emitAgentTrace(
        {
          emit() {
            throw new Error('disk full');
          },
        },
        {
          source: 'runtime',
          level: 'error',
          category: 'checkpoint',
          name: 'checkpoint.failed',
          context,
        },
      ),
    ).not.toThrow();
  });
});

describe('structured model errors', () => {
  it('retains a stable code and stream diagnostics', () => {
    const diagnostics = createModelStreamDiagnostics('request_1', {
      transportEnd: 'done',
      protocolOutcome: 'missing_terminal',
      bytesReceived: 42,
    });
    const error = createStructuredModelError({
      code: MODEL_STREAM_INCOMPLETE_CODE,
      message: 'missing terminal',
      source: 'protocol',
      retryable: true,
      diagnostics,
    });

    expect(isStructuredModelError(error)).toBe(true);
    expect(error).toMatchObject({
      code: MODEL_STREAM_INCOMPLETE_CODE,
      source: 'protocol',
      retryable: true,
      diagnostics: {
        requestId: 'request_1',
        transportEnd: 'done',
        protocolOutcome: 'missing_terminal',
        bytesReceived: 42,
      },
    });
  });

  it('retains only bounded tool-call assembly diagnostics in trace errors', () => {
    const error = createStructuredModelError({
      code: 'MODEL_MALFORMED_TOOL_CALL',
      message: 'malformed tool call',
      source: 'protocol',
      details: {
        toolName: 'mcp__locode_artifact__stage',
        toolCallIdHash: 'fnv1a-deadbeef',
        argumentChars: 65_536,
        argumentHash: 'fnv1a-cafebabe',
        sourceCounts: { delta: 12, message: 1, unexpected: 99 },
        inputUnavailable: false,
        arguments: '{"body":"must not survive"}',
        filePath: 'C:/secret/account.page.json',
        issues: [
          'Invalid content at C:\\Users\\secret\\account.page.json',
          'Fetch https://cloud.example.test/api?id=private-token#secret failed',
          'token=super-secret-token-value',
          'Rejected value {"body":"short private body"}',
        ],
      },
    });

    expect(toAgentTraceError(error)).toMatchObject({
      code: 'MODEL_MALFORMED_TOOL_CALL',
      details: {
        toolName: 'mcp__locode_artifact__stage',
        toolCallIdHash: 'fnv1a-deadbeef',
        argumentChars: 65_536,
        argumentHash: 'fnv1a-cafebabe',
        sourceCounts: { delta: 12, message: 1 },
        inputUnavailable: false,
      },
    });
    expect(JSON.stringify(toAgentTraceError(error))).not.toContain('must not survive');
    expect(JSON.stringify(toAgentTraceError(error))).not.toContain('account.page.json');
    expect(JSON.stringify(toAgentTraceError(error))).not.toContain('private-token');
    expect(JSON.stringify(toAgentTraceError(error))).not.toContain('super-secret-token-value');
    expect(JSON.stringify(toAgentTraceError(error))).not.toContain('short private body');
    expect(toAgentTraceError(error).details?.issues).toEqual([
      'Invalid content at <path>',
      'Fetch https://cloud.example.test/api failed',
      'token=<redacted>',
      'Rejected value <payload>',
    ]);
  });
});
