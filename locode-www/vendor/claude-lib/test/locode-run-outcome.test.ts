import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import {
  locodeRunOutcome,
  readLocodeRunOutcome,
} from '../packages/locode-bridge/src/locodeRunOutcome.js';
import { ResultCard, RuntimeErrorCard } from '../packages/web-ui/src/chat/TimelineStatusCards.js';
import { ChatTimeline } from '../packages/web-ui/src/chat/ChatTimeline.js';
import { transcriptToTimelineItems } from '../packages/web-ui/src/chat/transcriptTimeline.js';
import type {
  WebAgentTraceEventRecord,
  WebAgentTraceRunRecord,
} from '../packages/web/src/database.js';

const run: WebAgentTraceRunRecord = {
  id: 'trace:root',
  traceId: 'trace',
  runId: 'root',
  rootRunId: 'root',
  sessionId: 'session',
  rootSessionId: 'session',
  projectId: 'project',
  level: 'detailed',
  status: 'completed',
  eventCount: 10,
  startedAt: '2026-10-15T03:00:01Z',
  endedAt: '2026-10-15T03:01:00Z',
  updatedAt: '2026-10-15T03:01:00Z',
};
function terminal(overrides: Partial<WebAgentTraceEventRecord> = {}): WebAgentTraceEventRecord {
  return {
    id: 'terminal',
    traceId: 'trace',
    runId: 'root',
    timestamp: run.endedAt!,
    source: 'core.runtime',
    sourceSequence: 10,
    level: 'info',
    event: 'agent.run.completed',
    terminal: true,
    sizeBytes: 100,
    data: { data: { stopReason: 'task_verified' }, durationMs: 59000 },
    ...overrides,
  };
}
beforeEach(async () => {
  await changeLanguage('zh-CN');
});
describe('Real current root-run outcome presentation', () => {
  it.each([terminal(), terminal({ source: 'pi-runtime', event: 'run.completed' })])(
    'restores a result only from a real engine root terminal',
    (event) => {
      const result = locodeRunOutcome(run, [event])!;
      expect(result).toMatchObject({
        isError: false,
        stopReason: 'task_verified',
        runId: 'root',
      });
      const html = renderToStaticMarkup(React.createElement(ResultCard, { item: result }));
      expect(html).toContain('运行完成');
      expect(html).not.toContain('等待你继续');
      expect(html).toContain('当前运行结果');
    },
  );
  it('does not derive a run result from tool success or model prose', () => {
    expect(
      locodeRunOutcome(run, [
        terminal({ source: 'locode.mcp', event: 'tool.execution.completed' }),
      ]),
    ).toBeUndefined();
    expect(
      locodeRunOutcome(run, [terminal({ data: { data: { text: 'task_verified completed' } } })]),
    ).toBeUndefined();
    expect(locodeRunOutcome(run, [terminal({ runId: 'other' })])).toBeUndefined();
    expect(locodeRunOutcome({ ...run, parentRunId: 'parent' }, [terminal()])).toBeUndefined();
    expect(locodeRunOutcome({ ...run, status: 'error' }, [terminal()])).toMatchObject({
      isError: true,
    });
    expect(locodeRunOutcome({ ...run, status: 'running' }, [terminal()])).toBeUndefined();
  });
  it('retains a historical interruption and its actual error details', () => {
    const item = {
      ...locodeRunOutcome(run, [terminal()])!,
      isError: true,
      stopReason: 'aborted',
      errors: ['CLIENT_ABORTED'],
    };
    const html = renderToStaticMarkup(React.createElement(ResultCard, { item, historical: true }));
    expect(html).toContain('先前运行记录');
    expect(html).toContain('本轮运行已中断');
    expect(html).toContain('CLIENT_ABORTED');
    expect(html).not.toContain('当前运行结果');
  });
  it.each([
    {
      event: 'run.aborted',
      stopReason: 'aborted',
      code: 'PI_ABORTED',
      message: 'ShenBi Mini interrupted.',
    },
    {
      event: 'run.incomplete',
      stopReason: 'incomplete',
      code: 'MODEL_STREAM_INCOMPLETE',
      message: 'Provider stream ended without a terminal frame',
    },
    {
      event: 'run.failed',
      stopReason: 'unsupported_execution_policy',
      code: 'unsupported_execution_policy',
      message: 'Execution policy is unsupported',
    },
    {
      event: 'run.failed',
      stopReason: 'task_stalled',
      code: 'AGENT_TASK_STALLED',
      message: 'The task stopped making progress',
    },
    {
      event: 'run.failed',
      stopReason: 'error',
      code: 'MODEL_NETWORK_ERROR',
      message: 'Model fetch failed',
    },
  ])(
    'restores Mini $event with its exact structured result fields',
    ({ event, stopReason, code, message }) => {
      const result = locodeRunOutcome({ ...run, status: 'error' }, [
        terminal({
          source: 'pi-runtime',
          event,
          level: stopReason === 'aborted' ? 'warn' : 'error',
          data: {
            data: {
              code,
              stopReason,
              errors: [message],
              transportEnd: 'closed',
              protocolOutcome: 'missing_terminal',
            },
            error: { name: 'Error', message },
            durationMs: 59000,
          },
        }),
      ])!;
      expect(result).toMatchObject({
        isError: true,
        stopReason,
        errors: [message],
        runId: 'root',
        durationMs: 59000,
      });
      const html = renderToStaticMarkup(React.createElement(ResultCard, { item: result }));
      expect(html).toContain(message);
      expect(html).not.toContain('本轮已由你停止');
      if (stopReason === 'aborted') expect(html).toContain('本轮运行已中断');
      // Structured diagnostics or human-readable error text cannot replace a
      // missing real result stopReason or turn an unknown abort into user Stop.
      expect(
        locodeRunOutcome({ ...run, status: 'error' }, [
          terminal({
            source: 'pi-runtime',
            event,
            data: {
              data: { code, protocolOutcome: 'missing_terminal' },
              error: { name: 'Error', message },
            },
          }),
        ]),
      ).toBeUndefined();
    },
  );
  it('recognizes the exact manual Stop receipt without relabeling every abort as a user stop', () => {
    const manual = {
      ...locodeRunOutcome(run, [terminal()])!,
      isError: true,
      stopReason: 'error',
      errors: ['Stopped by user.'],
    };
    const html = renderToStaticMarkup(React.createElement(ResultCard, { item: manual }));
    expect(html).toContain('本轮已由你停止');
    expect(html).toContain('Stopped by user.');
    expect(html).not.toContain('运行完成但有错误');
    const reload = renderToStaticMarkup(
      React.createElement(ResultCard, {
        item: { ...manual, stopReason: 'aborted', errors: ['CLIENT_ABORTED'] },
      }),
    );
    expect(reload).toContain('本轮运行已中断');
    expect(reload).not.toContain('本轮已由你停止');
  });
  it('keeps a historical platform error visible', () => {
    const item = {
      type: 'runtime_error' as const,
      id: 'old',
      message: '真实网络错误',
      code: 'MODEL_NETWORK_ERROR',
      createdAt: 1,
      updatedAt: 1,
    };
    const html = renderToStaticMarkup(
      React.createElement(RuntimeErrorCard, { item, historical: true }),
    );
    expect(html).toContain('先前运行记录');
    expect(html).toContain('真实网络错误');
    expect(html).toContain('MODEL_NETWORK_ERROR');
  });
  it('distinguishes a current result from an older failed run without offering that old retry', () => {
    const old = {
      ...locodeRunOutcome(run, [terminal()])!,
      id: 'old',
      isError: true,
      stopReason: 'aborted',
      errors: ['OLD_ABORT'],
      createdAt: 1,
      updatedAt: 1,
    };
    const user = {
      type: 'user' as const,
      id: 'new-user',
      text: '继续原计划',
      attachments: [],
      createdAt: 2,
      updatedAt: 2,
    };
    const current = locodeRunOutcome(run, [terminal()])!;
    const html = renderToStaticMarkup(
      React.createElement(ChatTimeline, {
        items: [old, user, current],
        running: false,
        pendingPermissions: [],
        canRetryLastError: true,
        onResolvePermission() {},
        onRetryLastError() {},
        onOpenFile() {},
      }),
    );
    expect(html).toContain('OLD_ABORT');
    expect(html).toContain('先前运行记录');
    expect(html).toContain('当前运行结果');
    expect(html).toContain('运行完成');
    expect(html).not.toContain('timeline-retry-button');
  });
  it('reads the current session/project and ignores outcomes predating its latest user message', async () => {
    const recorder = {
      listRuns: vi.fn(async () => [run]),
      listEvents: vi.fn(async () => [terminal()]),
    };
    const messages = [
      {
        id: 'user',
        role: 'user' as const,
        content: '继续',
        createdAt: Date.parse('2026-10-15T03:00:00Z'),
      },
    ];
    expect(
      await readLocodeRunOutcome(recorder as never, 'session', 'project', messages),
    ).toMatchObject({ stopReason: 'task_verified' });
    expect(recorder.listRuns).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 'session', projectId: 'project' }),
    );
    recorder.listEvents.mockClear();
    expect(
      await readLocodeRunOutcome(recorder as never, 'session', 'project', [
        { ...messages[0]!, createdAt: Date.parse('2026-10-15T03:02:00Z') },
      ]),
    ).toBeUndefined();
    expect(recorder.listEvents).not.toHaveBeenCalled();
  });
  it('keeps queued supplements and runtime reminders inside their initiating root run', async () => {
    const recorder = {
      listRuns: vi.fn(async () => [run]),
      listEvents: vi.fn(async () => [terminal()]),
    };
    const messages = [
      {
        id: 'user',
        role: 'user' as const,
        content: '继续原计划',
        createdAt: Date.parse('2026-10-15T03:00:00Z'),
      },
      ...[
        'queued_user_input',
        'first_write_required',
        'no_progress_reminder',
        'batch_continuation',
        'subagent_barrier',
        'pi_compaction',
      ].map((runtime, i) => ({
        id: runtime,
        role: 'user' as const,
        content: runtime,
        createdAt: Date.parse('2026-10-15T03:00:20Z') + i,
        metadata: {
          runtime,
          ...(runtime === 'queued_user_input' ? { queuedUserInputId: 'supplement' } : {}),
        },
      })),
    ];
    const outcome = await readLocodeRunOutcome(recorder as never, 'session', 'project', messages);
    expect(outcome).toMatchObject({ runId: 'root', stopReason: 'task_verified' });
    const userItems = transcriptToTimelineItems(messages);
    expect(userItems.filter((item) => item.type === 'user' && !item.inputKind)).toHaveLength(1);
    const currentError = {
      type: 'runtime_error' as const,
      id: 'in-current-run',
      message: '已自行恢复的工具错误',
      createdAt: Date.parse('2026-10-15T03:00:10Z'),
      updatedAt: 3,
    };
    const html = renderToStaticMarkup(
      React.createElement(ChatTimeline, {
        items: [userItems[0]!, currentError, ...userItems.slice(1), outcome!],
        running: false,
        pendingPermissions: [],
        canRetryLastError: true,
        onResolvePermission() {},
        onRetryLastError() {},
        onOpenFile() {},
      }),
    );
    expect(html).toContain('已自行恢复的工具错误');
    expect(html).not.toContain('先前运行记录');
    expect(html).toContain('运行完成');
    expect(html).not.toContain('timeline-retry-button');
  });
  it.each(['completed', 'error', 'running'] as const)(
    'restores the owner outcome after an overlapping tab was refused (%s)',
    async (status) => {
      const owner = {
        ...run,
        status,
        ...(status === 'running' ? { endedAt: undefined } : {}),
      };
      const refused = {
        ...run,
        id: 'refused:refused',
        traceId: 'refused',
        runId: 'refused',
        rootRunId: 'refused',
        status: 'error' as const,
        startedAt: '2026-10-15T03:00:02Z',
        endedAt: '2026-10-15T03:00:05Z',
      };
      const recorder = {
        listRuns: vi.fn(async () => [refused, owner]),
        listEvents: vi.fn(async ({ runId }: { runId: string }) =>
          runId === owner.runId
            ? [terminal({ event: status === 'error' ? 'agent.run.failed' : 'agent.run.completed' })]
            : [
                terminal({
                  source: 'locode.bridge',
                  event: 'locode.run.preflight_failed',
                  traceId: refused.traceId,
                  runId: refused.runId,
                  rootRunId: refused.runId,
                  sessionId: 'session',
                  rootSessionId: 'session',
                  timestamp: refused.endedAt,
                  data: {
                    data: {
                      phase: 'preflight',
                      stopReason: 'error',
                      errors: ['Session is running'],
                    },
                  },
                }),
              ],
        ),
      };
      const outcome = await readLocodeRunOutcome(recorder as never, 'session', 'project', [
        { id: 'user', role: 'user', content: 'Continue', createdAt: Date.parse(run.startedAt) },
      ]);
      if (status === 'running') {
        expect(outcome).toBeUndefined();
        expect(recorder.listEvents).not.toHaveBeenCalled();
      } else {
        expect(outcome).toMatchObject({ runId: owner.runId, isError: status === 'error' });
      }
    },
  );
  it('still restores a genuinely later failure after the previous run finished', async () => {
    const failed = {
      ...run,
      id: 'later:later',
      traceId: 'later',
      runId: 'later',
      rootRunId: 'later',
      status: 'error' as const,
      startedAt: '2026-10-15T03:02:00Z',
      endedAt: '2026-10-15T03:02:01Z',
    };
    const recorder = {
      listRuns: vi.fn(async () => [failed, run]),
      listEvents: vi.fn(async () => [
        terminal({
          source: 'locode.bridge',
          event: 'locode.run.preflight_failed',
          traceId: failed.traceId,
          runId: failed.runId,
          rootRunId: failed.runId,
          sessionId: 'session',
          rootSessionId: 'session',
          timestamp: failed.endedAt,
          data: { data: { phase: 'preflight', stopReason: 'error', errors: ['Prepare failed'] } },
        }),
      ]),
    };
    expect(
      await readLocodeRunOutcome(recorder as never, 'session', 'project', [
        { id: 'user', role: 'user', content: 'Continue', createdAt: Date.parse(run.startedAt) },
      ]),
    ).toMatchObject({ runId: failed.runId, isError: true, errors: ['Prepare failed'] });
  });
  it('does not replace real failures with a positive result caption', () => {
    const item = {
      ...locodeRunOutcome(run, [terminal()])!,
      isError: true,
      errors: ['WRITE_FAILED'],
    };
    const html = renderToStaticMarkup(React.createElement(ResultCard, { item }));
    expect(html).toContain('WRITE_FAILED');
    expect(html).toContain('运行完成但有错误');
    expect(html).not.toContain('本轮已在计划断点暂停');
  });
});
