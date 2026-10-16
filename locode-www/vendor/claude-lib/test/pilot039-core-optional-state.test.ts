import { describe, expect, it } from 'vitest';
import { ToolCallAccumulator } from '../packages/core/src/adapters/toolCallAccumulator.js';
import {
  createModelStreamDiagnostics,
  createStructuredModelError,
} from '../packages/core/src/adapters/modelErrors.js';
import {
  summarizeSubagentRuns,
  type SubagentRun,
} from '../packages/core/src/protocol/subagents.js';
import {
  createAgentTraceContext,
  createChildAgentTraceContext,
} from '../packages/core/src/protocol/trace.js';
import { reconcileBatchDependencies } from '../packages/core/src/runtime/batchDependencies.js';
import type { BatchItem, BatchProgress } from '../packages/core/src/runtime/batchProgress.js';
import { captureRequirements } from '../packages/core/src/runtime/batchRequirements.js';
import { canonical } from '../packages/core/src/runtime/batchValues.js';
import { projectBusinessProgress } from '../packages/core/src/runtime/businessProgress.js';
import { toolError } from '../packages/core/src/tools/types.js';

describe('PILOT-039 core optional state contracts', () => {
  it('keeps error diagnostics optional without dropping supplied diagnostics', () => {
    const input = { code: 'TEST', message: 'Test', source: 'protocol' as const };
    const absent = createStructuredModelError(input);
    expect(absent.diagnostics).toBeUndefined();
    expect(absent.details).toBeUndefined();
    const diagnostics = createModelStreamDiagnostics('model_1');
    const details = { attempt: 1 };
    const present = createStructuredModelError({ ...input, diagnostics, details });
    expect(present.diagnostics).toBe(diagnostics);
    expect(present.details).toBe(details);
  });

  it('correlates only one exact anonymous snapshot with a later identified snapshot', () => {
    const calls = new ToolCallAccumulator();
    const initial = calls.add({
      name: 'Read',
      inputText: '{"file_path":"a.txt"}',
      inputMode: 'snapshot',
    });
    const identified = calls.add({
      id: 'call_1',
      index: 0,
      name: 'Read',
      inputText: '{"file_path":"a.txt"}',
      inputMode: 'snapshot',
    });
    expect(identified).toBe(initial);
    expect(calls.values()).toHaveLength(1);
    expect(identified.duplicateCount).toBe(1);
    expect(() => calls.assertConsistent()).not.toThrow();
  });

  it('merges ID and index aliases without inventing a missing tool name', () => {
    const calls = new ToolCallAccumulator();
    calls.add({ id: 'call_1', inputText: '{' });
    calls.add({ index: 0 });
    const merged = calls.add({ id: 'call_1', index: 0, inputText: '}' });
    expect(calls.values()).toEqual([merged]);
    expect(merged).toMatchObject({ id: 'call_1', index: 0, inputText: '{}' });
    expect(merged.name).toBeUndefined();
    expect(() => calls.assertConsistent()).not.toThrow();
  });

  it('retains ambiguity when multiple anonymous calls precede an identified snapshot', () => {
    const calls = new ToolCallAccumulator();
    calls.add({ name: 'Read', inputText: '{}', inputMode: 'snapshot' });
    calls.add({ name: 'Read', inputText: '{}', inputMode: 'snapshot' });
    calls.add({ id: 'call_1', name: 'Read', inputText: '{}', inputMode: 'snapshot' });
    expect(calls.values()).toHaveLength(3);
    expect(() => calls.assertConsistent()).toThrow();
  });

  it('omits unavailable summary fields and preserves scheduler and result error precedence', () => {
    const run: SubagentRun = {
      runId: 'child',
      rootRunId: 'root',
      traceId: 'trace',
      agentId: 'agent',
      agentType: 'review',
      displayName: 'Reviewer',
      description: 'Read only',
      access: 'read',
      writeScopes: [],
      state: 'queued',
      background: true,
      depth: 1,
      createdAt: '2026-10-16T00:00:00Z',
    };
    expect(summarizeSubagentRuns([run])).toEqual([
      {
        runId: 'child',
        rootRunId: 'root',
        agentId: 'agent',
        agentType: 'review',
        displayName: 'Reviewer',
        state: 'queued',
        background: true,
      },
    ]);
    run.schedulerErrorCode = 'SCHEDULER';
    run.retryAt = '';
    expect(summarizeSubagentRuns([run])).toMatchObject([{ errorCode: 'SCHEDULER', retryAt: '' }]);
    run.result = {
      status: 'failed',
      summary: 'Failed',
      traceId: 'trace',
      runId: 'child',
      errorCode: 'RESULT',
    };
    expect(summarizeSubagentRuns([run])).toMatchObject([
      { errorCode: 'RESULT', summary: 'Failed' },
    ]);
  });

  it('inherits trace ancestry while clearing the parent operation identifiers', () => {
    const parent = createAgentTraceContext({
      traceId: 'trace',
      runId: 'parent',
      sessionId: 'session',
      spanId: 'parent_span',
      turnId: 'parent_turn',
      modelRequestId: 'parent_request',
      toolUseId: 'parent_tool',
    });
    const child = createChildAgentTraceContext(parent, { runId: 'child' });
    expect(child).toEqual({
      traceId: 'trace',
      runId: 'child',
      rootRunId: 'parent',
      parentRunId: 'parent',
      sessionId: 'session',
      rootSessionId: 'session',
      parentSpanId: 'parent_span',
    });
    expect(
      createChildAgentTraceContext(parent, { spanId: 'child_span', turnId: 'child_turn' }),
    ).toMatchObject({ spanId: 'child_span', turnId: 'child_turn', parentSpanId: 'parent_span' });
    expect(
      createChildAgentTraceContext(createAgentTraceContext(), { rootSessionId: 'unrelated' }),
    ).not.toHaveProperty('rootSessionId');
  });

  it('retains explicit cleared ledger slots and historical verification fingerprints', () => {
    const verification: NonNullable<BatchItem['verification']> = {
      saved: true,
      valid: true,
      checksPassed: true,
      readback: 'matched',
      fingerprint: 'dependent-v1',
      dependencies: { upstream: 'old-upstream' },
      checkedAt: 1,
      details: [],
    };
    const dependent: BatchItem = {
      path: 'dependent',
      status: 'completed',
      checks: [],
      dependencies: ['upstream'],
      verification,
    };
    const batch: BatchProgress = {
      id: 'phase',
      objective: 'Preserve the ledger',
      scopes: [
        { id: 'phase', objective: 'Preserve the ledger', targets: ['upstream', 'dependent'] },
      ],
      items: [{ path: 'upstream', status: 'pending', checks: [] }, dependent],
    };
    reconcileBatchDependencies(batch);
    expect(dependent.status).toBe('in_progress');
    expect(dependent.dependencyWait).toEqual(['upstream']);
    expect(dependent.lastSuccessfulVerification).toEqual(verification);
    expect(Object.hasOwn(dependent, 'verification')).toBe(true);
    expect(canonical(dependent)).toContain('"verification":undefined');
    expect(canonical(structuredClone(dependent))).toBe(canonical(dependent));
  });

  it('clears a stale requirement fingerprint when a valid source has none', async () => {
    const source: BatchItem = {
      path: 'requirements',
      status: 'completed',
      checks: [],
      verification: {
        saved: true,
        valid: true,
        checksPassed: true,
        readback: 'matched',
        checkedAt: 1,
        details: [],
      },
    };
    const requirements = {
      source: 'requirements',
      knownIds: ['REQ-1'],
      rows: [],
      sourceFingerprint: 'stale',
      error: 'stale failure',
    };
    const batch: BatchProgress = {
      id: 'phase',
      objective: 'Read source',
      scopes: [{ id: 'phase', objective: 'Read source', targets: ['requirements'] }],
      items: [source],
      requirements,
    };
    await captureRequirements(batch, source, {
      requirements: [{ id: 'REQ-1', criterion: 'Confirmed', checks: [] }],
    });
    expect(requirements.sourceFingerprint).toBeUndefined();
    expect(requirements.error).toBeUndefined();
    expect(Object.hasOwn(requirements, 'sourceFingerprint')).toBe(true);
    expect(Object.hasOwn(requirements, 'error')).toBe(true);
  });

  it('projects corrected-check evidence without undefined or private verification fields', () => {
    const item: BatchItem = {
      path: 'page',
      status: 'pending',
      checks: [],
      checkRevisions: [
        {
          at: 1,
          reason: 'Confirmed predicate',
          previous: { pointer: '/mode', equals: 'old' },
          replacement: { pointer: '/mode', equals: 'new' },
          verification: {
            saved: true,
            valid: true,
            checksPassed: true,
            readback: 'matched',
            checkedAt: 1,
            details: ['private evidence'],
          },
        },
      ],
    };
    const batch: BatchProgress = {
      id: 'phase',
      objective: 'Review page',
      scopes: [{ id: 'phase', objective: 'Review page', targets: ['page'] }],
      items: [item],
    };
    const progress = projectBusinessProgress(batch, {
      identity: {
        applicationId: 'app',
        planDocId: 'plan',
        generation: '1',
        nodeRevision: '1',
        contentRevision: '1',
      },
    });
    expect(JSON.stringify(progress)).not.toContain('private evidence');
    expect(progress.targets).toMatchObject([
      { checkRevisions: [{ verification: { checkedAt: 1 } }] },
    ]);
  });

  it('omits an absent tool error code while preserving a supplied code and falsy data', () => {
    expect(toolError('Failed', 0)).toEqual({ content: 'Failed', isError: true, data: 0 });
    expect(toolError('Failed', false, 'TEST')).toEqual({
      content: 'Failed',
      isError: true,
      data: false,
      errorCode: 'TEST',
    });
  });
});
