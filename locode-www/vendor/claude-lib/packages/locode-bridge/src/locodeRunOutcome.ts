import type { RuntimeMessage } from '@local/claude-code-agent-runtime/browser';
import type {
  BrowserAgentTraceRecorder,
  WebAgentTraceEventRecord,
  WebAgentTraceRunRecord,
} from '@local/claude-code-agent-web';
import type { TimelineItem } from '@local/claude-code-agent-web-ui';

/** Recover only a real root-run terminal, never an assistant's completion claim. */
export async function readLocodeRunOutcome(
  recorder: Pick<BrowserAgentTraceRecorder, 'listRuns' | 'listEvents'>,
  sessionId: string,
  projectId: string,
  messages: RuntimeMessage[],
): Promise<Extract<TimelineItem, { type: 'result' }> | undefined> {
  const latestUser = [...messages]
    .reverse()
    .find(
      (message) =>
        message.role === 'user' &&
        !message.metadata?.runtime &&
        message.metadata?.isMeta !== true &&
        !message.metadata?.queuedUserInputId,
    );
  if (latestUser && !Number.isFinite(latestUser.createdAt)) return;
  const runs = await recorder.listRuns({ sessionId, projectId, newestFirst: true, limit: 100 });
  const currentRuns = runs.filter(
    (value) =>
      value.sessionId === sessionId &&
      value.projectId === projectId &&
      !value.parentRunId &&
      value.runId === value.rootRunId &&
      (!latestUser || Date.parse(value.startedAt) >= latestUser.createdAt!),
  );
  // A refused concurrent submission can start after the owner but finish before it.
  // Keep an active owner pending; otherwise restore the most recently ended run.
  const run =
    currentRuns.find((value) => value.status === 'running') ??
    currentRuns.sort(
      (left, right) =>
        Date.parse(right.endedAt ?? right.startedAt) - Date.parse(left.endedAt ?? left.startedAt),
    )[0];
  if (!run || run.status === 'running' || !run.endedAt) return;
  const events = await recorder.listEvents({
    runId: run.runId,
    includeDetail: false,
    newestFirst: true,
    limit: 100,
  });
  if (!latestUser && !events.some((event) => isPreflightFailure(run, event))) return;
  return locodeRunOutcome(run, events);
}

export function locodeRunOutcome(
  run: WebAgentTraceRunRecord,
  events: WebAgentTraceEventRecord[],
): Extract<TimelineItem, { type: 'result' }> | undefined {
  if (run.parentRunId || run.runId !== run.rootRunId || run.status === 'running' || !run.endedAt)
    return;
  const terminal = events.find(
    (event) =>
      event.runId === run.runId &&
      event.traceId === run.traceId &&
      !event.detail &&
      ((event.source === 'core.runtime' &&
        ['agent.run.completed', 'agent.run.failed'].includes(event.event)) ||
        (event.source === 'pi-runtime' &&
          ['run.completed', 'run.failed', 'run.aborted', 'run.incomplete'].includes(event.event)) ||
        isPreflightFailure(run, event)),
  );
  const payload = terminal?.data?.data;
  if (!terminal || !payload || typeof payload !== 'object' || Array.isArray(payload)) return;
  const stopReason = (payload as { stopReason?: unknown }).stopReason;
  if (typeof stopReason !== 'string' || !stopReason) return;
  const createdAt = Date.parse(terminal.timestamp);
  if (!Number.isFinite(createdAt)) return;
  const errors = (payload as { errors?: unknown }).errors;
  return {
    type: 'result',
    id: `history_run_${run.runId}`,
    text: '',
    isError: run.status !== 'completed',
    stopReason,
    traceId: run.traceId,
    runId: run.runId,
    createdAt,
    updatedAt: createdAt,
    ...(typeof terminal.data?.durationMs === 'number'
      ? { durationMs: terminal.data.durationMs }
      : {}),
    ...(Array.isArray(errors)
      ? { errors: errors.filter((error): error is string => typeof error === 'string') }
      : {}),
  };
}

function isPreflightFailure(run: WebAgentTraceRunRecord, event: WebAgentTraceEventRecord): boolean {
  const payload = event.data?.data;
  return (
    event.source === 'locode.bridge' &&
    event.event === 'locode.run.preflight_failed' &&
    event.terminal === true &&
    event.runId === run.runId &&
    event.traceId === run.traceId &&
    event.sessionId === run.sessionId &&
    event.rootSessionId === run.rootSessionId &&
    event.rootRunId === run.runId &&
    !event.parentRunId &&
    run.status === 'error' &&
    typeof payload === 'object' &&
    payload !== null &&
    'phase' in payload &&
    payload.phase === 'preflight' &&
    'stopReason' in payload &&
    payload.stopReason === 'error'
  );
}
