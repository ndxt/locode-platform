import 'fake-indexeddb/auto';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import type { AgentTraceEvent } from '../packages/core/src/browser.js';
import { ClaudeWebDatabase, createBrowserAgentTraceRecorder } from '../packages/web/src/index.js';
import { DebugEventDrawer } from '../packages/web-ui/src/chat/DebugEventDrawer.js';
import type { AgentDebugSnapshot } from '../packages/web-ui/src/chat/chatPanelTypes.js';

const databases: ClaudeWebDatabase[] = [];
afterEach(async () => {
  for (const db of databases.splice(0)) {
    db.close();
    await db.delete();
  }
});

it.each([
  ['zh-CN', 'agent.run.failed', 'error', 'max_turns', '诊断码（可能早于停止）'],
  ['en-US', 'agent.run.failed', 'error', 'max_turns', 'Diagnostic code (may precede the stop)'],
  ['zh-CN', 'agent.run.completed', 'completed', 'end_turn', '诊断码（可能早于停止）'],
  [
    'en-US',
    'agent.run.completed',
    'completed',
    'end_turn',
    'Diagnostic code (may precede the stop)',
  ],
] as const)(
  '%s labels the retained tool diagnostic separately from %s',
  async (locale, terminal, status, stopReason, caption) => {
    await changeLanguage(locale);
    const db = new ClaudeWebDatabase(`debug-diagnostic-${crypto.randomUUID()}`);
    databases.push(db);
    const recorder = createBrowserAgentTraceRecorder({
      db,
      level: 'metadata',
      // The fixture never sends diagnostics or requests to an actual sidecar.
      fetchImpl: async () => new Response(null, { status: 404 }),
    });
    const started = Date.now();
    const emit = async (
      sequence: number,
      name: string,
      category: AgentTraceEvent['category'],
      data?: Record<string, unknown>,
      level: AgentTraceEvent['level'] = 'info',
    ) =>
      recorder.emit({
        schemaVersion: 1,
        source: 'core.runtime',
        sourceSequence: sequence,
        timestamp: new Date(started + sequence).toISOString(),
        level,
        category,
        name,
        context: {
          traceId: 'diagnostic-trace',
          runId: 'diagnostic-run',
          rootRunId: 'diagnostic-run',
          sessionId: 'diagnostic-session',
          rootSessionId: 'diagnostic-session',
          agentId: 'main',
          level: 'metadata',
        },
        data,
      });
    try {
      await emit(1, 'agent.run.started', 'run');
      await emit(
        2,
        'tool.execution.failed',
        'tool',
        { toolName: 'Edit', errorCode: 'AGENT_FILE_READ_INCOMPLETE', isError: true },
        'error',
      );
      await emit(3, 'tool.execution.completed', 'tool', { toolName: 'Read', isError: false });
      await recorder.flush();
      expect(await recorder.listRuns({ traceId: 'diagnostic-trace' })).toEqual([
        expect.objectContaining({ status: 'running', errorCode: 'AGENT_FILE_READ_INCOMPLETE' }),
      ]);

      await emit(4, terminal, 'run', { stopReason }, status === 'error' ? 'error' : 'info');
      await recorder.flush();
      const [run] = await recorder.listRuns({ traceId: 'diagnostic-trace' });
      expect(run).toMatchObject({ status, errorCode: 'AGENT_FILE_READ_INCOMPLETE' });
      const events = await recorder.listEvents({ traceId: 'diagnostic-trace' });
      expect(events.find((event) => event.event === terminal)?.data?.data).toMatchObject({
        stopReason,
      });
      const debug: AgentDebugSnapshot = {
        openToken: 1,
        level: 'metadata',
        consoleMirror: false,
        selectedTraceId: run!.traceId,
        selectedRunId: run!.runId,
        runs: [{ ...run!, status: status === 'completed' ? 'success' : status }],
        events: [],
      };
      const html = renderToStaticMarkup(
        React.createElement(DebugEventDrawer, {
          events: [],
          debug,
          open: true,
          onClose() {},
          onLevelChange() {},
          onConsoleMirrorChange() {},
          onTraceSelect() {},
          onExport() {},
          onClear() {},
        }),
      );
      expect(html).toContain(caption);
      expect(html).toContain('AGENT_FILE_READ_INCOMPLETE');
      expect(html).toContain(`trace-status-${status === 'completed' ? 'success' : status}`);
    } finally {
      await recorder.close();
    }
  },
);
