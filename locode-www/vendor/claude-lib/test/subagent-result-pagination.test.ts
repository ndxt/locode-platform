import { describe, expect, it } from 'vitest';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/runtime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import type { RuntimeMessage } from '../packages/core/src/protocol/events.js';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import type { AgentSession } from '../packages/core/src/runtime/types.js';
import { createToolPool } from '../packages/core/src/tools/createToolPool.js';
import type { ToolRegistry } from '../packages/core/src/tools/types.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

let callNumber = 0;
function call(name: string, input: unknown) {
  const id = `report-pagination-${++callNumber}`;
  return browserStreamEvents([
    { type: 'message_start', messageId: id },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: id,
      name,
      inputDelta: JSON.stringify(input),
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);
}

function answer(text: string) {
  return browserStreamEvents([
    { type: 'message_start', messageId: `report-answer-${++callNumber}` },
    { type: 'text_delta', text },
    { type: 'message_stop', stopReason: 'end_turn' },
  ]);
}

function delegate() {
  return call('Agent', {
    subagent_type: 'analyze',
    description: 'Inspect existing report evidence',
    prompt: 'Return the prepared analysis report. Do not modify workspace files.',
    access: 'read',
  });
}

function latestTool(messages: RuntimeMessage[]) {
  return messages.filter((message) => message.role === 'tool').at(-1);
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function retainedReport(message: RuntimeMessage | undefined): unknown {
  const data = record(message?.metadata?.data);
  const full = message?.metadata?.fullResult;
  return data?.summary ?? record(full)?.summary ?? full;
}

interface ResultPage {
  runId: string;
  status: string;
  unit: string;
  offset: number;
  total: number;
  nextOffset: number | null;
  complete: boolean;
  summary: string;
}

function parsePage(content: string | undefined): ResultPage | undefined {
  try {
    const value = record(JSON.parse(content ?? ''));
    return value && typeof value.summary === 'string' && typeof value.offset === 'number'
      ? (value as unknown as ResultPage)
      : undefined;
  } catch {
    return undefined;
  }
}

for (const engine of ['Max', 'Mini'] as const) {
  describe(`${engine} existing sub-agent report retrieval`, () => {
    async function runtime(model: ScriptedBrowserModel, maxModelChars = 16_000) {
      const toolRegistry: ToolRegistry = {
        createTools(context) {
          // Exercise actual discovery instead of searching for an already visible tool.
          return createToolPool(context).map((tool) =>
            tool.name === 'AgentWait' ? { ...tool, deferLoading: true } : tool,
          );
        },
      };
      const options = {
        adapters: {
          model,
          storage: createMemoryStorageAdapter(),
          workspace: createMemoryWorkspaceAdapter(),
          permissions: browserAutoPermission(),
        },
        subagents: { enabled: true },
        toolRegistry,
        context: { toolResultBudget: { maxModelChars, preserveFullResult: true } },
        maxTurns: 16,
      };
      return engine === 'Max' ? new ClaudeCodeRuntime(options) : createPiAgentRuntime(options);
    }

    it('preserves the tail of a 2474-character report with metrics without a second delegation', async () => {
      const tail = 'R12_FINAL_EVIDENCE: findings are complete; reuse this existing report.';
      const report = '\u6790'.repeat(751) + 'a'.repeat(2474 - 751 - tail.length) + tail;
      expect(report.length).toBe(2474);
      expect(new TextEncoder().encode(report).byteLength).toBe(3976);
      let parentTurns = 0;
      let childRequests = 0;
      let tailVisible = false;
      const model = new ScriptedBrowserModel((request) => {
        if (request.metadata?.subagent === true) {
          childRequests++;
          return answer(report);
        }
        parentTurns++;
        if (parentTurns === 1) return delegate();
        if (parentTurns === 2) {
          tailVisible = latestTool(request.messages)?.content.includes(tail) === true;
          // Reproduce the parent's recovery decision when the retained report loses its tail.
          if (!tailVisible) return delegate();
        }
        return answer('Analysis synthesized from the existing report.');
      });
      const r = await runtime(model);
      try {
        const session = await r.createSession({ cwd: '/workspace' });
        const events = await collectBrowserEvents(
          session.send('Delegate and synthesize one report.'),
        );
        expect(tailVisible).toBe(true);
        expect(childRequests).toBe(1);
        expect(events.filter((event) => event.type === 'subagent_start')).toHaveLength(1);
        const runs = session.listSubagents();
        expect(runs).toHaveLength(1);
        expect(runs[0]?.result?.summary === report).toBe(true);
        expect((runs[0]?.result?.metrics?.modelRequests ?? 0) > 0).toBe(true);
        expect((runs[0]?.result?.metrics?.turns ?? 0) > 0).toBe(true);
        const agentMessage = (await session.getMessages()).find(
          (message) => message.role === 'tool' && message.name === 'Agent',
        );
        expect(retainedReport(agentMessage) === report).toBe(true);
        expect(events.some((event) => event.type === 'result' && event.isError)).toBe(false);
      } finally {
        await r.dispose();
      }
    });

    it('retains a report over 16K and reads its Unicode tail through discovered AgentWait within a 500-character budget', async () => {
      const tail = 'R12_LONG_REPORT_COMPLETE: synthesize this run without another delegation.';
      const report = 'a'.repeat(18_000) + '\u{1f680}"\n'.repeat(180) + tail;
      const points = Array.from(report);
      const initialOffset = points.length - 420;
      const pages: Array<{ content: string; page: ResultPage }> = [];
      let session: AgentSession | undefined;
      let runId = '';
      let parentTurns = 0;
      let childRequests = 0;
      let projection = '';
      let discovered = false;
      let parseFailed = false;
      let requestedOffset = initialOffset;
      const model = new ScriptedBrowserModel((request) => {
        if (request.metadata?.subagent === true) {
          childRequests++;
          return answer(report);
        }
        parentTurns++;
        if (parentTurns === 1) return delegate();
        if (parentTurns === 2) {
          projection = latestTool(request.messages)?.content ?? '';
          runId = session?.listSubagents()[0]?.runId ?? '';
          return call('ToolSearch', {
            query: 'Read an existing sub-agent report',
            names: ['AgentWait'],
          });
        }
        if (parentTurns === 3) {
          discovered = request.tools.some((tool) => tool.name === 'AgentWait');
        } else {
          const content = latestTool(request.messages)?.content ?? '';
          const page = parsePage(content);
          if (!page) {
            parseFailed = true;
            return answer('The existing report page was unavailable.');
          }
          pages.push({ content, page });
          if (page.complete || page.nextOffset === null) {
            return answer('Analysis synthesized from the retrieved report tail.');
          }
          if (page.nextOffset <= requestedOffset || pages.length >= 10) {
            return answer('Report pagination did not make bounded progress.');
          }
          requestedOffset = page.nextOffset;
        }
        return call('AgentWait', {
          run_ids: [runId],
          result_offset: requestedOffset,
          result_limit: 2048,
        });
      });
      const r = await runtime(model, 500);
      try {
        session = await r.createSession({ cwd: '/workspace' });
        const events = await collectBrowserEvents(
          session.send('Delegate once, then read the existing report tail and synthesize it.'),
        );
        expect(report.length > 16_000).toBe(true);
        expect(childRequests).toBe(1);
        expect(events.filter((event) => event.type === 'subagent_start')).toHaveLength(1);
        expect(session.listSubagents()).toHaveLength(1);
        expect(session.listSubagents()[0]?.result?.summary === report).toBe(true);
        expect(runId.length > 0 && projection.includes(runId)).toBe(true);
        expect(projection.includes('AgentWait')).toBe(true);
        expect(projection.includes('run_ids') && projection.includes('result_offset')).toBe(true);
        expect(discovered).toBe(true);
        expect(parseFailed).toBe(false);
        expect(pages.length > 1 && pages.length < 10).toBe(true);
        let expectedOffset = initialOffset;
        for (const { content, page } of pages) {
          const returned = Array.from(page.summary);
          expect(content.length).toBeLessThanOrEqual(500);
          expect(page.runId === runId && page.status === 'completed').toBe(true);
          expect(page.unit).toBe('unicode-codepoints');
          expect(page.offset).toBe(expectedOffset);
          expect(page.total).toBe(points.length);
          expect(
            page.summary ===
              points.slice(expectedOffset, expectedOffset + returned.length).join(''),
          ).toBe(true);
          expect(/\p{Surrogate}/u.test(page.summary)).toBe(false);
          expect(returned.length > 0 && returned.length <= 2048).toBe(true);
          expectedOffset += returned.length;
          expect(page.nextOffset).toBe(expectedOffset === points.length ? null : expectedOffset);
          expect(page.complete).toBe(expectedOffset === points.length);
        }
        expect(expectedOffset).toBe(points.length);
        expect(
          pages.map(({ page }) => page.summary).join('') === points.slice(initialOffset).join(''),
        ).toBe(true);
        expect(
          pages
            .map(({ page }) => page.summary)
            .join('')
            .endsWith(tail),
        ).toBe(true);
        const messages = await session.getMessages();
        const agentMessage = messages.find(
          (message) => message.role === 'tool' && message.name === 'Agent',
        );
        expect(record(agentMessage?.metadata?.data)?.summaryTruncated).toBe(true);
        expect(session.listSubagents()[0]?.result?.summary).toBe(report);
        const pageMessages = messages.filter(
          (message) => message.role === 'tool' && message.name === 'AgentWait',
        );
        expect(pageMessages).toHaveLength(pages.length);
        for (let i = 0; i < pages.length; i++) {
          expect(
            JSON.stringify(pageMessages[i]?.metadata?.data) === JSON.stringify(pages[i]?.page),
          ).toBe(true);
        }
        expect(events.some((event) => event.type === 'result' && event.isError)).toBe(false);
      } finally {
        await r.dispose();
      }
    });
  });
}
