import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarizeMetadataEvents } from './summarize-cost.mjs';

const binding = { traceIds: ['trace_test'], sessionId: 'session_test' };
const event = (name, id, data = {}, sequence = 1) => ({
  name, timestamp: `2026-10-03T00:00:${String(sequence).padStart(2, '0')}.000Z`,
  source: 'core.runtime', sourceSequence: sequence,
  context: { traceId: 'trace_test', sessionId: 'session_test', modelRequestId: id }, data,
});

test('repeated shards and repeated request-state events do not double-count cost', () => {
  const start = event('model.turn.started', 'model_one');
  const completed = event('model.turn.completed', 'model_one',
    { usage: { input_tokens: 10, output_tokens: 2, cache_read_input_tokens: 0 } }, 2);
  const duplicateState = { ...completed, timestamp: '2026-10-03T00:00:03.000Z', sourceSequence: 3 };
  const summary = summarizeMetadataEvents([start, completed, start, completed, duplicateState], binding);
  assert.equal(summary.startedModelRequests, 1);
  assert.equal(summary.completedModelRequests, 1);
  assert.equal(summary.duplicateMetadataEvents, 2);
  assert.equal(summary.modelRequests.repeatedStateEvents, 1);
  assert.equal(summary.completeCompletedUsage.input_tokens, 10);
  assert.equal(summary.completeCompletedUsage.cache_read_input_tokens, 0);
});

test('failed requests terminate; missing identities and missing starts remain distinct', () => {
  const summary = summarizeMetadataEvents([
    event('model.turn.started', 'model_failed'), event('model.turn.failed', 'model_failed', {}, 2),
    event('model.turn.started', 'model_open', {}, 3),
    event('model.turn.completed', 'model_no_start', { usage: { input_tokens: 4 } }, 4),
    event('model.turn.started', null, {}, 5),
  ], binding);
  assert.equal(summary.failedModelRequests, 1);
  assert.equal(summary.unterminatedModelRequests, 1);
  assert.equal(summary.modelRequests.terminalWithoutStarted, 1);
  assert.equal(summary.modelRequests.missingIdentityEvents.started, 1);
});

test('field coverage cannot turn a missing provider field or failed usage into zero', () => {
  const summary = summarizeMetadataEvents([
    event('model.turn.completed', 'model_one', { usage: { input_tokens: 10, output_tokens: 2 } }),
    event('model.turn.completed', 'model_two', { usage: { input_tokens: 5 } }, 2),
    event('model.turn.failed', 'model_failed', { usage: { input_tokens: 999 } }, 3),
    event('agent.run.completed', null, { usage: { input_tokens: 9999 } }, 4),
  ], binding);
  assert.equal(summary.completeCompletedUsage.input_tokens, 15);
  assert.equal(summary.observedCompletedUsage.output_tokens, 2);
  assert.equal(summary.completeCompletedUsage.output_tokens, null);
  assert.equal(summary.completeCompletedUsage.cache_creation_input_tokens, null);
  assert.equal(summary.usageFieldCoverage.find((field) => field.field === 'output_tokens').missingCompletedEvents, 1);
  assert.equal(summary.engineReportedCumulativeUsage[0].usage.input_tokens, 9999);
  assert.equal(summary.failedAndOpenUsage, null);
});

test('rejected or deferred tool attempts are separate from terminal executed=true', () => {
  const toolEvent = (name, toolUseId, data, sequence) => {
    const row = event(name, 'model_one', data, sequence);
    row.context.toolUseId = toolUseId;
    return row;
  };
  const summary = summarizeMetadataEvents([
    toolEvent('tool.execution.started', 'tool_deferred', { toolName: 'Read' }, 1),
    toolEvent('tool.execution.failed', 'tool_deferred', { toolName: 'Read', executed: false, errorCode: 'TOOL_READ_BACKOFF' }, 2),
    toolEvent('tool.execution.started', 'tool_unavailable', { toolName: 'Removed' }, 3),
    toolEvent('tool.execution.failed', 'tool_unavailable', { toolName: 'Removed', reason: 'unavailable' }, 4),
    toolEvent('tool.execution.started', 'tool_run', { toolName: 'TodoWrite' }, 5),
    toolEvent('tool.execution.completed', 'tool_run', { toolName: 'TodoWrite', executed: true }, 6),
    toolEvent('permission.resolved', 'tool_deferred', { behavior: 'deny' }, 7),
  ], binding);
  assert.equal(summary.tools.executionAttempts, 3);
  assert.equal(summary.tools.terminalExecutedTrue, 1);
  assert.equal(summary.tools.terminalExecutedFalse, 1);
  assert.equal(summary.tools.deferred, 1);
  assert.equal(summary.tools.rejectedOrDeferred, 1);
  assert.equal(summary.tools.unavailable, 1);
  assert.equal(summary.tools.permissionDenied, 1);
  assert.equal(summary.tools.backendRoundTrips, null);
  assert.equal(summary.requestedToolCalls, null);
});

test('conflicting usage for one completion stays incomplete; an empty run has zero requests', () => {
  const summary = summarizeMetadataEvents([
    event('model.turn.completed', 'model_one', { usage: { input_tokens: 10 } }),
    event('model.turn.completed', 'model_one', { usage: { input_tokens: 20 } }, 2),
  ], binding);
  assert.equal(summary.completedModelRequests, 1);
  assert.equal(summary.modelRequests.completionUsageConflicts, 1);
  assert.equal(summary.completeCompletedUsage.input_tokens, null);
  const empty = summarizeMetadataEvents([], { sessionId: null, traceIds: [] });
  assert.equal(empty.startedModelRequests, 0);
  assert.equal(empty.failedModelRequests, 0);
  assert.equal(empty.requestedToolCalls, 0);
  assert.equal(empty.completeCompletedUsage.input_tokens, null);
});

test('native trace and session mismatches fail before producing a summary', () => {
  assert.throws(() => summarizeMetadataEvents([event('model.turn.started', 'model_one')],
    { ...binding, traceIds: ['trace_another'] }), /unregistered native traceId/);
  assert.throws(() => summarizeMetadataEvents([event('model.turn.started', 'model_one')],
    { ...binding, sessionId: 'session_another' }), /sessionId differs/);
});
