import { describe, expect, it } from 'vitest';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/runtime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import type { SubagentResult, SubagentRun } from '../packages/core/src/protocol/subagents.js';
import {
  formatSubagentResultForTool,
  formatSubagentResultsForParent,
  formatSubagentRunsForTool,
} from '../packages/core/src/protocol/subagents.js';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import {
  resolveSubagentBudget,
  SubagentCoordinator,
} from '../packages/core/src/runtime/SubagentCoordinator.js';
import {
  createAgentTool,
  createAgentListTool,
  createAgentWaitTool,
} from '../packages/core/src/tools/agent/createAgentTool.js';
import type { RuntimeTool, ToolExecutionContext } from '../packages/core/src/tools/types.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

let serial = 0;
function call(name: string, input: unknown) {
  return browserStreamEvents([
    { type: 'message_start', messageId: `budget-${++serial}` },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: `budget-call-${serial}`,
      name,
      inputDelta: JSON.stringify(input),
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);
}
function answer(text: string) {
  return browserStreamEvents([
    { type: 'message_start', messageId: `budget-answer-${++serial}` },
    { type: 'text_delta', text },
    { type: 'message_stop', stopReason: 'end_turn' },
  ]);
}
async function invoke(tool: RuntimeTool, input: unknown, context: ToolExecutionContext) {
  const iterator = tool.execute(input, context);
  while (true) {
    const step = await iterator.next();
    if (step.done) return step.value;
  }
}

for (const engine of ['Max', 'Mini'] as const) {
  it(`${engine} exposes actual default/override budgets and preserves an incomplete child report`, async () => {
    let parentTurns = 0;
    let childRequests = 0;
    let parentCatalog = '';
    let receipt: Record<string, unknown> | undefined;
    const model = new ScriptedBrowserModel((request) => {
      if (request.metadata?.subagent === true) {
        childRequests++;
        return call('Read', { file_path: '/workspace/facts.md' });
      }
      if (++parentTurns === 1) {
        parentCatalog = request.system;
        return call('Agent', {
          subagent_type: 'analyze',
          description: 'Read bounded facts',
          prompt: 'Read facts.md.',
          access: 'read',
          maxTurns: 2,
        });
      }
      receipt = request.messages.filter((message) => message.role === 'tool').at(-1)?.metadata
        ?.data as Record<string, unknown>;
      return answer(
        'The child reached its turn budget; the parent retains its actual read evidence.',
      );
    });
    const options = {
      adapters: {
        model,
        storage: createMemoryStorageAdapter(),
        workspace: createMemoryWorkspaceAdapter({ '/workspace/facts.md': 'Known facts.' }),
        permissions: browserAutoPermission(),
        agents: {
          listAgents: async () => [
            {
              name: 'analyze',
              description: 'Bounded facts',
              prompt: 'Read only.',
              access: 'read' as const,
              maxTurns: 3,
              maxRunMs: 45_000,
            },
          ],
        },
      },
      maxTurns: 4,
      subagents: { enabled: true, maxRunMs: 90_000 },
    };
    const runtime =
      engine === 'Max' ? new ClaudeCodeRuntime(options) : await createPiAgentRuntime(options);
    try {
      const catalog = await runtime.listAgents('/workspace');
      expect(catalog.find((agent) => agent.name === 'analyze')?.budget).toEqual({
        maxTurns: 3,
        maxRunMs: 45_000,
        defaults: { maxTurns: 3, maxRunMs: 45_000 },
        overridden: [],
      });
      expect(catalog.find((agent) => agent.name === 'implement')?.budget?.maxTurns).toBe(16);
      expect(catalog.find((agent) => agent.name === 'verify')?.budget?.maxTurns).toBe(12);
      const session = await runtime.createSession({ cwd: '/workspace' });
      await collectBrowserEvents(session.send('Delegate one bounded read task.'));
      const run = session.listSubagents()[0]!;
      expect(parentCatalog).toContain('3 model turns; 45000ms');
      expect(childRequests).toBe(2);
      expect(run.budget).toEqual({
        maxTurns: 2,
        maxRunMs: 45_000,
        defaults: { maxTurns: 3, maxRunMs: 45_000 },
        overridden: ['maxTurns'],
      });
      expect(receipt).toMatchObject({
        runId: run.runId,
        status: 'incomplete',
        budget: run.budget,
        errorCode: 'AGENT_MAX_TURNS',
        filesRead: ['/workspace/facts.md'],
      });
      expect(receipt?.stopReason).toBe(run.result?.stopReason);
      expect(receipt).not.toHaveProperty('result');
      expect(run.result?.budget).toEqual(run.budget);
      expect(run.result?.summary).toBe(receipt?.summary);
    } finally {
      await runtime.dispose();
    }
  });
}

function run(result: SubagentResult): SubagentRun {
  return {
    runId: result.runId,
    rootRunId: 'parent',
    traceId: 'trace',
    agentId: 'agent',
    agentType: 'implement',
    displayName: 'Curie',
    description: 'Bounded change',
    access: 'write',
    writeScopes: ['/workspace/a.api.json'],
    state: result.status,
    background: false,
    depth: 1,
    createdAt: '2026-10-26T00:00:00.000Z',
    budget: result.budget,
    result,
  };
}
function contextFor(snapshot: SubagentRun, maxChars = 16_000): ToolExecutionContext {
  return {
    rootRunId: 'parent',
    toolResultMaxChars: maxChars,
    subagents: {
      list: () => [snapshot],
      wait: async () => [snapshot],
      cancel: () => false,
      cancelAll: () => 0,
      subscribe: () => () => {},
    },
    runSubagent: async function* () {
      yield {
        type: 'subagent_start',
        runId: snapshot.runId,
        agentId: snapshot.agentId,
        agentType: snapshot.agentType,
      };
      yield {
        type: 'subagent_result',
        runId: snapshot.runId,
        agentId: snapshot.agentId,
        result: snapshot.result!.summary,
        state: snapshot.state,
        isError: snapshot.state !== 'completed',
        errorCode: snapshot.result?.errorCode,
      };
      return snapshot.result!.summary;
    },
  } as ToolExecutionContext;
}

describe('one bounded sub-agent result projection', () => {
  it.each(['completed', 'incomplete'] as const)(
    'keeps %s facts across foreground/background/List/Wait without changing the original',
    async (status) => {
      const result: SubagentResult = {
        runId: 'child',
        traceId: 'trace',
        status,
        summary: 'Actual findings.',
        budget: resolveSubagentBudget({ maxTurns: 5, maxRunMs: 40_000 }),
        stopReason: status === 'incomplete' ? 'max_turns' : 'end_turn',
        ...(status === 'incomplete' ? { errorCode: 'AGENT_MAX_TURNS' } : {}),
        evidence: ['Read revision 5.'],
        filesChanged: ['/workspace/a.api.json'],
        blockers: ['Native saving is not verified.'],
        nextSteps: ['Parent reads the native artifact.'],
        tests: [],
      };
      const original = structuredClone(result);
      const snapshot = run(result);
      const context = contextFor(snapshot);
      const foreground = await invoke(
        createAgentTool(),
        {
          subagent_type: 'implement',
          description: 'Bounded change',
          prompt: 'Change a.',
          access: 'write',
          write_scopes: ['/workspace/a.api.json'],
        },
        context,
      );
      const list = await invoke(createAgentListTool(), {}, context);
      const wait = await invoke(createAgentWaitTool(), { run_ids: ['child'] }, context);
      const background = JSON.parse(
        formatSubagentResultsForParent([result]).split('\n').at(-1)!,
      )[0];
      const previews = [
        foreground.data,
        (list.data as { runs: unknown[] }).runs[0],
        (wait.data as { runs: unknown[] }).runs[0],
        background,
      ];
      for (const preview of previews) {
        expect(preview).toMatchObject({
          runId: result.runId,
          status,
          budget: result.budget,
          stopReason: result.stopReason,
          evidence: result.evidence,
          filesChanged: result.filesChanged,
          blockers: result.blockers,
          nextSteps: result.nextSteps,
          tests: [],
        });
        expect(preview).not.toHaveProperty('nativeSaved');
        if (status === 'incomplete') expect(preview).toHaveProperty('errorCode', 'AGENT_MAX_TURNS');
      }
      expect(result).toEqual(original);
      expect(foreground.isError === true).toBe(status === 'incomplete');
    },
  );

  it('reads an explicitly omitted structured field with the same Unicode pages and no delegation or I/O', async () => {
    const result: SubagentResult = {
      runId: 'child',
      traceId: 'trace',
      status: 'incomplete',
      summary: 'Native acceptance pending.',
      errorCode: 'AGENT_MAX_TURNS',
      stopReason: 'max_turns',
      evidence: Array.from(
        { length: 100 },
        (_, i) => `Evidence ${i}: \u{1f680} "quoted"\n${'a'.repeat(150)}`,
      ),
    };
    const original = structuredClone(result);
    const snapshot = run(result);
    const list = formatSubagentRunsForTool([snapshot]);
    const foreground = formatSubagentResultForTool(result);
    expect(list.runs[0]).toMatchObject({ detailsTruncated: true, omittedFields: ['evidence'] });
    expect(foreground).toMatchObject({ detailsTruncated: true, omittedFields: ['evidence'] });
    let delegations = 0;
    const context = contextFor(snapshot, 700);
    context.runSubagent = async function* () {
      yield* [];
      delegations++;
      return '';
    };
    const parts: string[] = [];
    let offset = 0;
    for (let pageNumber = 0; pageNumber < 150; pageNumber++) {
      const response = await invoke(
        createAgentWaitTool(),
        {
          run_ids: ['child'],
          result_field: 'evidence',
          result_offset: offset,
          result_limit: 2048,
        },
        context,
      );
      expect(response.isError).not.toBe(true);
      expect(response.content.length).toBeLessThanOrEqual(700);
      const page = response.data as { text: string; nextOffset: number | null; complete: boolean };
      expect(response.data).toMatchObject({
        status: 'incomplete',
        errorCode: 'AGENT_MAX_TURNS',
        stopReason: 'max_turns',
        field: 'evidence',
        offset,
      });
      expect(/\p{Surrogate}/u.test(page.text)).toBe(false);
      parts.push(page.text);
      if (page.complete) break;
      expect(page.nextOffset).toBeGreaterThan(offset);
      offset = page.nextOffset!;
    }
    expect(JSON.parse(parts.join(''))).toEqual(result.evidence);
    expect(delegations).toBe(0);
    expect(result).toEqual(original);
  });

  it('distinguishes a field not provided from an explicit empty array', async () => {
    const result: SubagentResult = {
      runId: 'child',
      traceId: 'trace',
      status: 'completed',
      summary: 'Read only.',
      tests: [],
    };
    const context = contextFor(run(result));
    const missing = await invoke(
      createAgentWaitTool(),
      { run_ids: ['child'], result_field: 'filesChanged' },
      context,
    );
    expect(missing).toMatchObject({ isError: true, errorCode: 'AGENT_RESULT_FIELD_UNAVAILABLE' });
    const empty = await invoke(
      createAgentWaitTool(),
      { run_ids: ['child'], result_field: 'tests' },
      context,
    );
    expect(empty).toMatchObject({ data: { text: '[]', total: 2, complete: true } });
  });

  it('uses the same resolver for actual context/deadline settings and reports explicit overrides', async () => {
    const coordinator = new SubagentCoordinator({ maxRunMs: 90_000 });
    const handle = coordinator.start(
      {
        traceId: 'trace',
        rootRunId: 'parent',
        agentType: 'analyze',
        description: 'Facts',
        prompt: 'Read.',
        cwd: '/workspace',
        agentBudget: { maxTurns: 3, maxRunMs: 45_000 },
        maxTurns: 7,
        maxRunMs: 20_000,
      },
      async ({ context, run }) => {
        expect(context.maxTurns).toBe(7);
        expect(run.budget?.maxRunMs).toBe(20_000);
        return { status: 'completed', summary: 'Read.' };
      },
    );
    const result = await handle.completion;
    expect(result.budget).toEqual({
      maxTurns: 7,
      maxRunMs: 20_000,
      defaults: { maxTurns: 3, maxRunMs: 45_000 },
      overridden: ['maxTurns', 'maxRunMs'],
    });
    expect(resolveSubagentBudget({}, 90_000).maxRunMs).toBe(90_000);
    expect(resolveSubagentBudget().maxRunMs).toBe(600_000);
  });
});
