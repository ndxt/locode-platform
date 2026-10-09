import { describe, expect, it, vi } from 'vitest';
import {
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
} from '../packages/core/src/core.js';
import type {
  AgentTraceEvent,
  PermissionAdapter,
  SkillProvider,
} from '../packages/core/src/core.js';
import type { LoadedSkill } from '../packages/core/src/protocol/skills.js';
import type { RuntimeTool, ToolExecutionResult } from '../packages/core/src/tools/types.js';
import {
  toolObservationKey,
  UnchangedToolResultGuard,
  type ToolResultObservation,
} from '../packages/core/src/runtime/unchangedToolResults.js';
import { createSkillTool } from '../packages/core/src/tools/skill/createSkillTool.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

const skill: LoadedSkill = {
  name: 'locode',
  description: 'Coordinate a focused workspace task.',
  content: 'Retain these exact instructions.',
  version: '1',
};
const skillProvider = (value = skill): SkillProvider => ({
  listSkills: async () => [value],
  loadSkill: async () => value,
});
const finish = () => browserStreamEvents([{ type: 'message_stop', stopReason: 'end_turn' }]);
const call = (step: number, calls = [{ name: 'Skill', input: { skill: 'locode' } as unknown }]) =>
  browserStreamEvents([
    ...calls.map((entry, index) => ({
      type: 'tool_use_delta' as const,
      index,
      toolUseId: `call-${step}-${index}`,
      name: entry.name,
      inputDelta: JSON.stringify(entry.input),
    })),
    { type: 'message_stop' as const, stopReason: 'tool_calls', usage: { inputTokens: 1 } },
  ]);

async function fixture(
  model: ScriptedBrowserModel,
  options: { skills?: SkillProvider; tools?: RuntimeTool[]; permissions?: PermissionAdapter } = {},
) {
  const storage = createMemoryStorageAdapter();
  const workspace = createMemoryWorkspaceAdapter({ 'same.txt': 'Known saved body' });
  const traces: AgentTraceEvent[] = [];
  const runtime = await createClaudeCodeAgentRuntime({
    maxTurns: 20,
    adapters: {
      model,
      workspace,
      storage,
      skills: options.skills,
      permissions: options.permissions ?? browserAutoPermission(),
      trace: { emit: (event) => void traces.push(event) },
    },
    ...(options.tools ? { toolRegistry: { createTools: () => options.tools! } } : {}),
  });
  const session = await runtime.createSession({ cwd: '/workspace' });
  return { runtime, session, storage, workspace, traces };
}

describe('optional consecutive provably unchanged tool results', () => {
  it('uses the real stable Skill pool, persists the third repeat, and resets on the next send', async () => {
    let loads = 0;
    const provider = skillProvider();
    provider.loadSkill = async () => {
      loads++;
      return skill;
    };
    const model = new ScriptedBrowserModel(() =>
      model.requests.length <= 7 ? call(model.requests.length) : finish(),
    );
    const f = await fixture(model, { skills: provider });
    try {
      const events = await collectBrowserEvents(
        f.session.send({
          text: 'Bound one focused task',
          executionPolicy: { preloadSkills: ['locode'], maxConsecutiveUnchangedToolResults: 3 },
        }),
      );
      // First observed invocation is a baseline, then three genuine unchanged results.
      expect(model.requests).toHaveLength(4);
      expect(loads).toBe(5); // One real preload plus four actual tool executions.
      expect(events.at(-1)).toMatchObject({ isError: true, stopReason: 'budget_exceeded' });
      expect(
        f.traces.find((event) => event.name === 'agent.execution_budget.exhausted')?.data,
      ).toMatchObject({ dimension: 'unchanged_tool_results', consecutiveUnchangedToolResults: 3 });
      const transcript = await f.storage.readTranscript?.(f.session.id);
      expect(transcript?.filter((message) => message.role === 'tool')).toHaveLength(4);
      expect(
        transcript?.find((message) => message.toolCallId === 'call-4-0')?.metadata?.data,
      ).toMatchObject({ alreadyInContext: true });
      expect(JSON.stringify(f.traces)).not.toContain('Retain these exact instructions.');
      expect(
        (
          await collectBrowserEvents(
            f.session.send({
              text: 'New independent send',
              executionPolicy: { maxConsecutiveUnchangedToolResults: 3 },
            }),
          )
        ).at(-1),
      ).toMatchObject({ isError: false });
      expect(model.requests).toHaveLength(8);
    } finally {
      await f.runtime.dispose();
    }
  });

  it('leaves ordinary sends unchanged without the policy', async () => {
    const model = new ScriptedBrowserModel(() =>
      model.requests.length <= 6 ? call(model.requests.length) : finish(),
    );
    const f = await fixture(model, { skills: skillProvider() });
    try {
      expect((await collectBrowserEvents(f.session.send('Normal send'))).at(-1)).toMatchObject({
        isError: false,
      });
      expect(model.requests).toHaveLength(7);
    } finally {
      await f.runtime.dispose();
    }
  });

  it('executes a later real Write in the same accepted response and resets the repeat chain', async () => {
    const model = new ScriptedBrowserModel(() =>
      model.requests.length === 1
        ? call(1, [
            ...Array.from({ length: 4 }, () => ({ name: 'Skill', input: { skill: 'locode' } })),
            { name: 'Write', input: { file_path: 'saved.txt', content: 'Actual write retained' } },
          ])
        : finish(),
    );
    const f = await fixture(model, { skills: skillProvider() });
    try {
      expect(
        (
          await collectBrowserEvents(
            f.session.send({
              text: 'Retain all accepted results',
              executionPolicy: { preloadSkills: ['locode'], maxConsecutiveUnchangedToolResults: 3 },
            }),
          )
        ).at(-1),
      ).toMatchObject({ isError: false });
      expect(model.requests).toHaveLength(2);
      expect((await f.workspace.readTextWithMetadata('saved.txt')).content).toBe(
        'Actual write retained',
      );
      const transcript = await f.storage.readTranscript?.(f.session.id);
      expect(transcript?.filter((message) => message.role === 'tool')).toHaveLength(5);
    } finally {
      await f.runtime.dispose();
    }
  });

  it('retains both parallel tool receipts and resets a preceding unchanged chain', async () => {
    let parallelCalls = 0;
    const agent: RuntimeTool = {
      name: 'Agent',
      description: 'Observe parallel execution',
      inputSchema: { type: 'object' },
      effects: { workspace: 'none' },
      async *execute() {
        parallelCalls++;
        yield* [];
        return { content: 'Actual parallel result' };
      },
    };
    const model = new ScriptedBrowserModel(() =>
      model.requests.length === 1
        ? call(1, [
            ...Array.from({ length: 4 }, () => ({ name: 'Skill', input: { skill: 'locode' } })),
            { name: 'Agent', input: {} },
            { name: 'Agent', input: {} },
          ])
        : finish(),
    );
    const f = await fixture(model, { skills: skillProvider(), tools: [createSkillTool(), agent] });
    try {
      expect(
        (
          await collectBrowserEvents(
            f.session.send({
              text: 'Preserve accepted parallel work',
              executionPolicy: { preloadSkills: ['locode'], maxConsecutiveUnchangedToolResults: 3 },
            }),
          )
        ).at(-1),
      ).toMatchObject({ isError: false });
      expect(parallelCalls).toBe(2);
      expect(model.requests).toHaveLength(2);
      const transcript = await f.storage.readTranscript?.(f.session.id);
      expect(transcript?.filter((message) => message.role === 'tool')).toHaveLength(6);
    } finally {
      await f.runtime.dispose();
    }
  });

  it.each(['model', 'effort', 'allowedTools', 'tools'] as const)(
    'does not stop actual Skill %s context updates or regenerated tool pools',
    async (field) => {
      let loads = 0;
      const provider = skillProvider();
      provider.loadSkill = async () => {
        loads++;
        return {
          ...skill,
          ...(field === 'model' ? { model: `model-${loads}` } : {}),
          ...(field === 'effort' ? { effort: loads } : {}),
          ...(field === 'allowedTools' ? { allowedTools: ['Skill', `permission-${loads}`] } : {}),
          ...(field === 'tools'
            ? {
                tools: [
                  {
                    skillName: 'locode',
                    name: 'freshId',
                    description: 'Generate an id',
                    inputSchema: { type: 'object' as const },
                    runner: { kind: 'uuidV4' as const },
                  },
                ],
              }
            : {}),
        };
      };
      const model = new ScriptedBrowserModel(() =>
        model.requests.length <= 5 ? call(model.requests.length) : finish(),
      );
      const f = await fixture(model, { skills: provider });
      try {
        expect(
          (
            await collectBrowserEvents(
              f.session.send({
                text: 'Keep genuine context changes',
                executionPolicy: { maxConsecutiveUnchangedToolResults: 3 },
              }),
            )
          ).at(-1),
        ).toMatchObject({ isError: false });
        expect(model.requests).toHaveLength(6);
        const tools = (await f.session.getMessages()).filter((message) => message.role === 'tool');
        expect(tools).toHaveLength(5);
        expect(tools.every((message) => message.metadata?.isError !== true)).toBe(true);
        expect(
          tools
            .slice(1)
            .every(
              (message) =>
                (message.metadata?.data as { alreadyInContext?: boolean }).alreadyInContext ===
                true,
            ),
        ).toBe(true);
      } finally {
        await f.runtime.dispose();
      }
    },
  );

  it('excludes real permission events even when the following Skill reports alreadyInContext', async () => {
    const native = createSkillTool();
    const permitted: RuntimeTool = {
      ...native,
      async *execute(input, context) {
        yield* context.services.permissionChannel.request({
          requestId: `permission-${context.toolUseId}`,
          toolName: 'Skill',
          input,
          message: 'Observe permission boundary',
        });
        return yield* native.execute(input, context);
      },
    };
    const model = new ScriptedBrowserModel(() =>
      model.requests.length <= 5 ? call(model.requests.length) : finish(),
    );
    const f = await fixture(model, { skills: skillProvider(), tools: [permitted] });
    try {
      const events = await collectBrowserEvents(
        f.session.send({
          text: 'Do not stop permission progress',
          executionPolicy: { preloadSkills: ['locode'], maxConsecutiveUnchangedToolResults: 3 },
        }),
      );
      expect(events.at(-1)).toMatchObject({ isError: false });
      expect(events.filter((event) => event.type === 'permission_request')).toHaveLength(5);
      expect(model.requests).toHaveLength(6);
    } finally {
      await f.runtime.dispose();
    }
  });

  it('closes the observed inner tool iterator when the deadline cancels permission waiting', async () => {
    let closed = 0;
    const native = createSkillTool();
    const waiting: RuntimeTool = {
      ...native,
      async *execute(input, context) {
        try {
          yield* context.services.permissionChannel.request({
            requestId: 'wait',
            toolName: 'Skill',
            input,
            message: 'Wait for permission',
          });
          return yield* native.execute(input, context);
        } finally {
          closed++;
        }
      },
    };
    const model = new ScriptedBrowserModel(() => call(model.requests.length));
    const f = await fixture(model, {
      skills: skillProvider(),
      tools: [waiting],
      permissions: browserAutoPermission({ behavior: 'ask', message: 'Wait' }),
    });
    try {
      expect(
        (
          await collectBrowserEvents(
            f.session.send({
              text: 'Bound a waiting tool',
              executionPolicy: { maxRunMs: 20, maxConsecutiveUnchangedToolResults: 3 },
            }),
          )
        ).at(-1),
      ).toMatchObject({ isError: true, stopReason: 'budget_exceeded' });
      expect(closed).toBe(1);
      expect(model.requests).toHaveLength(1);
      expect(
        f.traces.find((event) => event.name === 'agent.execution_budget.exhausted')?.data,
      ).toMatchObject({ dimension: 'deadline' });
    } finally {
      await f.runtime.dispose();
    }
  });

  it('retains the original output-limit terminal instead of executing a further Skill', async () => {
    const model = new ScriptedBrowserModel(() =>
      model.requests.length <= 3
        ? call(model.requests.length)
        : browserStreamEvents([
            { type: 'text_delta', text: 'Unfinished original text' },
            { type: 'message_stop', stopReason: 'max_tokens' },
          ]),
    );
    const f = await fixture(model, { skills: skillProvider() });
    try {
      expect(
        (
          await collectBrowserEvents(
            f.session.send({
              text: 'Retain output-limit evidence',
              executionPolicy: {
                preloadSkills: ['locode'],
                stopOnOutputTokenLimit: true,
                maxConsecutiveUnchangedToolResults: 3,
              },
            }),
          )
        ).at(-1),
      ).toMatchObject({
        isError: true,
        stopReason: 'max_tokens',
        text: 'Unfinished original text',
      });
      expect(model.requests).toHaveLength(4);
      expect(
        (await f.session.getMessages()).filter((message) => message.role === 'tool'),
      ).toHaveLength(3);
    } finally {
      await f.runtime.dispose();
    }
  });

  it.each([false, true])(
    'counts typed full reads only with observable Skill availability (%s)',
    async (withSkills) => {
      const model = new ScriptedBrowserModel(() =>
        model.requests.length <= 5
          ? call(model.requests.length, [{ name: 'Read', input: { file_path: 'same.txt' } }])
          : finish(),
      );
      const f = await fixture(model, withSkills ? { skills: skillProvider() } : {});
      try {
        const events = await collectBrowserEvents(
          f.session.send({
            text: 'Read exact versions',
            executionPolicy: { maxConsecutiveUnchangedToolResults: 3 },
          }),
        );
        expect(events.at(-1)).toMatchObject({
          isError: !withSkills,
          ...(withSkills ? {} : { stopReason: 'budget_exceeded' }),
        });
        expect(model.requests).toHaveLength(withSkills ? 6 : 4);
      } finally {
        await f.runtime.dispose();
      }
    },
  );

  it('resets typed Read when a genuine new version has the same bytes', async () => {
    const model = new ScriptedBrowserModel(async () => {
      if (model.requests.length === 3)
        await f.workspace.writeTextAtomic('same.txt', 'Known saved body', {});
      return model.requests.length <= 4
        ? call(model.requests.length, [{ name: 'Read', input: { file_path: 'same.txt' } }])
        : finish();
    });
    const f = await fixture(model);
    try {
      expect(
        (
          await collectBrowserEvents(
            f.session.send({
              text: 'Read current saved revisions',
              executionPolicy: { maxConsecutiveUnchangedToolResults: 2 },
            }),
          )
        ).at(-1),
      ).toMatchObject({ isError: false });
      expect(model.requests).toHaveLength(5);
      const reads = (await f.session.getMessages()).filter((message) => message.role === 'tool');
      expect(reads[1]?.metadata?.data).not.toMatchObject({
        version: (reads[2]?.metadata?.data as { version: string }).version,
      });
    } finally {
      await f.runtime.dispose();
    }
  });

  it('prioritizes an elapsed deadline before its timer callback despite three unchanged results', async () => {
    let clock = 1_700_000_000_000;
    const now = vi.spyOn(Date, 'now').mockImplementation(() => clock);
    let loads = 0;
    const provider = skillProvider();
    provider.loadSkill = async () => {
      if (++loads === 5) clock += 1_001;
      return skill;
    };
    const model = new ScriptedBrowserModel(() => call(model.requests.length));
    const f = await fixture(model, { skills: provider });
    try {
      expect(
        (
          await collectBrowserEvents(
            f.session.send({
              text: 'Retain deadline priority',
              executionPolicy: {
                preloadSkills: ['locode'],
                maxRunMs: 1_000,
                maxConsecutiveUnchangedToolResults: 3,
              },
            }),
          )
        ).at(-1),
      ).toMatchObject({ isError: true, stopReason: 'budget_exceeded' });
      expect(model.requests).toHaveLength(4);
      expect(
        f.traces.find((event) => event.name === 'agent.execution_budget.exhausted')?.data,
      ).toMatchObject({ dimension: 'deadline', consecutiveUnchangedToolResults: 3 });
      expect(
        (await f.session.getMessages()).filter((message) => message.role === 'tool'),
      ).toHaveLength(4);
    } finally {
      now.mockRestore();
      await f.runtime.dispose();
    }
  });

  it.each([0, -1, 1.5, Number.NaN])(
    'rejects invalid limit %s before any request',
    async (limit) => {
      const model = new ScriptedBrowserModel(finish);
      const f = await fixture(model);
      try {
        expect(
          (
            await collectBrowserEvents(
              f.session.send({
                text: 'Invalid policy',
                executionPolicy: { maxConsecutiveUnchangedToolResults: limit },
              }),
            )
          ).at(-1),
        ).toMatchObject({ isError: true, stopReason: 'invalid_execution_policy' });
        expect(model.requests).toHaveLength(0);
        expect(await f.session.getMessages()).toEqual([]);
      } finally {
        await f.runtime.dispose();
      }
    },
  );
});

describe('unchanged evidence exclusions', () => {
  const native = createSkillTool();
  const observation = (context = 'known'): ToolResultObservation => ({
    context,
    tools: [native],
    toolCallbacks: [native.execute],
  });
  const result: ToolExecutionResult = {
    content: 'Skill already in context',
    data: { alreadyInContext: true, skill },
  };
  const candidate = () => ({
    toolCall: { id: 'actual', name: 'Skill', input: { skill: 'locode' } },
    result,
    before: observation(),
    after: observation(),
    disrupted: false,
  });

  it.each(['context', 'newMessages', 'fork', 'parallel', 'error', 'toolPool', 'callback'])(
    'resets on %s without inventing unchanged evidence',
    (change) => {
      const guard = new UnchangedToolResultGuard();
      for (let count = 0; count < 3; count++) guard.observe(candidate());
      expect(guard.count).toBe(2);
      const next = candidate();
      if (change === 'context')
        next.after = observation('Changed model/allowedTools/effort/Skills');
      if (change === 'newMessages')
        next.result = {
          ...result,
          newMessages: [{ id: 'new', role: 'user', content: 'New instructions' }],
        };
      if (change === 'fork')
        next.result = {
          ...result,
          data: { alreadyInContext: true, skill: { ...skill, context: 'fork' } },
        };
      if (change === 'parallel') next.before = undefined as never;
      if (change === 'error') next.result = { ...result, isError: true };
      if (change === 'toolPool') next.after = { ...observation(), tools: [createSkillTool()] };
      if (change === 'callback')
        next.after = { ...observation(), toolCallbacks: [createSkillTool().execute] };
      guard.observe(next);
      expect(guard.count).toBe(0);
    },
  );

  it('preserves type/presence identity and rejects unknown or oversized snapshots', () => {
    expect(toolObservationKey(undefined)).not.toBe(toolObservationKey(['undefined']));
    expect(toolObservationKey({})).not.toBe(toolObservationKey({ field: undefined }));
    expect(toolObservationKey({ run: () => {} })).toBeUndefined();
    expect(toolObservationKey('x'.repeat(262_145))).toBeUndefined();
  });
});
