import { describe, expect, it, vi } from 'vitest';
import type { ModelStreamEvent, SkillProvider } from '../packages/core/src/adapters/types.js';
import type { RuntimeMessage } from '../packages/core/src/protocol/events.js';
import type { LoadedSkill } from '../packages/core/src/protocol/skills.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createClaudeCodeAgentRuntime } from '../packages/core/src/runtime/createRuntime.js';
import {
  hasSkillInstructions,
  skillInstructionMetadata,
} from '../packages/core/src/runtime/skillInstructions.js';
import { createSkillTool } from '../packages/core/src/tools/skill/createSkillTool.js';
import type { ToolExecutionContext } from '../packages/core/src/tools/types.js';
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js';
import {
  autoPermission,
  collect,
  createTempWorkspace,
  createTestContainer,
  ScriptedModel,
  streamEvents,
} from './helpers.js';

const skill: LoadedSkill = {
  name: 'reviewer',
  description: 'Review the current target.',
  content: 'Keep these exact review instructions in context. '.repeat(100),
  version: '1',
  source: '/skills/reviewer/SKILL.md',
  allowedTools: ['Read'],
  tools: [],
  model: 'review-model',
  effort: 'high',
};

function instructions(value = skill, args?: string): RuntimeMessage {
  return {
    id: 'instructions',
    role: 'user',
    content: value.content,
    metadata: skillInstructionMetadata(value, args),
  };
}

async function invoke(
  value: LoadedSkill,
  messages: RuntimeMessage[],
  args?: string,
  supportsContext = true,
) {
  const container = createTestContainer({ cwd: process.cwd() });
  const loadSkill = vi.fn(async () => value);
  let forks = 0;
  const context: ToolExecutionContext = {
    toolUseId: 'skill-call',
    services: {
      sessionId: container.sessionId,
      cwd: container.cwd,
      currentDirectory: container.currentDirectory,
      workspace: container.adapters.workspace,
      permissionChannel: container.permissionChannel,
      appState: container.appState,
      fileState: container.fileState,
      abortSignal: container.abortController.signal,
      planMode: container.planMode,
      skillsProvider: { listSkills: async () => [value], loadSkill },
    },
    ...(supportsContext
      ? {
          hasSkillInstructions: (loaded: LoadedSkill, invocationArgs?: string) =>
            hasSkillInstructions(messages, loaded, invocationArgs),
        }
      : {}),
    runSubagent: async function* () {
      forks += 1;
      return 'fork completed';
    },
  };
  const iterator = createSkillTool().execute({ name: value.name, args }, context);
  while (true) {
    const step = await iterator.next();
    if (step.done) return { result: step.value, loadSkill, forks };
  }
}

function calls(...args: Array<string | undefined>): ModelStreamEvent[] {
  return [
    { type: 'message_start', messageId: 'skill-turn' },
    ...args.map(
      (arg, index): ModelStreamEvent => ({
        type: 'tool_use_delta',
        index,
        toolUseId: `skill-${index}`,
        name: 'Skill',
        inputDelta: JSON.stringify({
          name: skill.name,
          ...(arg === undefined ? {} : { args: arg }),
        }),
      }),
    ),
    { type: 'message_stop', stopReason: 'tool_calls' },
  ];
}

const done: ModelStreamEvent[] = [
  { type: 'text_delta', text: 'Done.' },
  { type: 'message_stop', stopReason: 'stop' },
];

describe('inline Skill context deduplication', () => {
  it('omits an identical body but reloads provider metadata and reapplies every context patch', async () => {
    const updatedPolicy = {
      ...skill,
      allowedTools: ['Read', 'Write'],
      model: 'new-model',
      effort: 'max' as const,
    };
    const { result, loadSkill } = await invoke(updatedPolicy, [instructions()], undefined);
    expect(loadSkill).toHaveBeenCalledOnce();
    expect(result.newMessages).toBeUndefined();
    expect(result.content).toContain('already in context');
    expect(result.content.length).toBeLessThan(150);
    expect(result.data).toMatchObject({ alreadyInContext: true });
    expect(result.contextPatch).toEqual({
      allowedTools: updatedPolicy.allowedTools,
      activeSkillTools: updatedPolicy.tools,
      model: updatedPolicy.model,
      effort: updatedPolicy.effort,
    });
  });

  it.each([
    ['version', { ...skill, version: '2' }, undefined],
    ['body without a version bump', { ...skill, content: `${skill.content}Revised.` }, undefined],
    ['source', { ...skill, source: '/other/reviewer/SKILL.md' }, undefined],
    ['provider origin', { ...skill, loadedFrom: 'remote' }, undefined],
    ['args even when the body is unchanged', skill, 'new-target'],
  ] as const)('reloads after a changed %s', async (_label, value, args) => {
    const { result } = await invoke(value, [instructions()], args);
    expect(result.newMessages).toHaveLength(1);
    expect(result.newMessages![0]!.content).toBe(value.content);
    expect(result.data).toMatchObject({ alreadyInContext: false });
  });

  it('treats missing, summarized, truncated and legacy instructions as needing a full reload', async () => {
    const legacy = instructions();
    delete legacy.metadata!.skillInvocationKey;
    for (const messages of [
      [],
      [{ ...instructions(), metadata: { runtime: 'compact_summary' } }],
      [{ ...instructions(), content: 'Partial review instructions.' }],
      [legacy],
    ]) {
      expect((await invoke(skill, messages)).result.newMessages).toHaveLength(1);
    }
  });

  it('uses the newest invocation for A -> B -> A, including queued instructions', async () => {
    const a = instructions(skill, 'A');
    const b = instructions(skill, 'B');
    expect((await invoke(skill, [a, b], 'A')).result.newMessages).toHaveLength(1);
    expect(hasSkillInstructions([a], skill, 'A', [b])).toBe(false);
    expect(hasSkillInstructions([b], skill, 'A', [a])).toBe(true);
    const v2 = { ...skill, version: '2' };
    expect(
      (await invoke(skill, [instructions(), instructions(v2)])).result.newMessages,
    ).toHaveLength(1);
  });

  it('keeps independent forks executing and disabled model invocation rejected', async () => {
    const fork = { ...skill, context: 'fork' as const };
    expect((await invoke(fork, [instructions(fork)])).forks).toBe(1);
    expect((await invoke(fork, [instructions(fork)])).forks).toBe(1);
    const disabled = { ...skill, disableModelInvocation: true };
    expect((await invoke(disabled, [instructions(disabled)])).result.isError).toBe(true);
  });

  it('conservatively injects for hosts without the retained-context contract', async () => {
    expect(
      (await invoke(skill, [instructions()], undefined, false)).result.newMessages,
    ).toHaveLength(1);
  });

  it('delivers one full body for repeated calls within and across model turns', async () => {
    const workspace = await createTempWorkspace();
    let turn = 0;
    const provider: SkillProvider = {
      listSkills: async () => [skill],
      loadSkill: vi.fn(async () => skill),
    };
    const model = new ScriptedModel(async (request) => {
      turn += 1;
      if (turn === 1) return streamEvents(calls(undefined, undefined));
      const bodies = request.messages.filter((message) => message.metadata?.runtime === 'skill');
      expect(bodies).toHaveLength(1);
      expect(bodies[0]!.content).toBe(skill.content);
      if (turn === 2) return streamEvents(calls(undefined));
      return streamEvents(done);
    });
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        skills: provider,
        workspace: createNodeWorkspaceAdapter(workspace.cwd),
        permissions: autoPermission(),
        storage: createMemoryStorageAdapter(),
      },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd });
    try {
      await collect(session.send('Review the target.'));
      expect(turn).toBe(3);
      expect(provider.loadSkill).toHaveBeenCalledTimes(3);
      const messages = await session.getMessages();
      expect(messages.filter((message) => message.metadata?.runtime === 'skill')).toHaveLength(1);
      // All tool results stay contiguous before the one hidden user instruction.
      expect(messages.slice(0, 5).map((message) => message.role)).toEqual([
        'user',
        'assistant',
        'tool',
        'tool',
        'user',
      ]);
    } finally {
      await session.dispose();
      await runtime.dispose();
      await workspace.cleanup();
    }
  });

  it('preserves A -> B -> A order within a single assistant tool group', async () => {
    const workspace = await createTempWorkspace();
    let turn = 0;
    const model = new ScriptedModel(async (request) => {
      turn += 1;
      if (turn === 1) return streamEvents(calls('A', 'B', 'A'));
      expect(
        request.messages.filter((message) => message.metadata?.runtime === 'skill'),
      ).toHaveLength(3);
      return streamEvents(done);
    });
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        skills: { listSkills: async () => [skill], loadSkill: async () => skill },
        workspace: createNodeWorkspaceAdapter(workspace.cwd),
        permissions: autoPermission(),
        storage: createMemoryStorageAdapter(),
      },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd });
    try {
      await collect(session.send('Review A, then B, then A.'));
      expect(turn).toBe(2);
    } finally {
      await session.dispose();
      await runtime.dispose();
      await workspace.cleanup();
    }
  });

  it('shares the contract with repeated preloads and retains it through compaction', async () => {
    const workspace = await createTempWorkspace();
    let turn = 0;
    const model = new ScriptedModel(async (request) => {
      turn += 1;
      expect(
        request.messages.filter((message) => message.metadata?.runtime === 'skill'),
      ).toHaveLength(1);
      expect(request.model).toBe(skill.model);
      if (turn === 1)
        return streamEvents([
          { type: 'text_delta', text: 'Earlier review details no longer needed. '.repeat(500) },
          { type: 'message_stop', stopReason: 'stop' },
        ]);
      return streamEvents(turn === 2 ? calls(undefined) : done);
    });
    const runtime = await createClaudeCodeAgentRuntime({
      adapters: {
        model,
        skills: { listSkills: async () => [skill], loadSkill: async () => skill },
        workspace: createNodeWorkspaceAdapter(workspace.cwd),
        permissions: autoPermission(),
        storage: createMemoryStorageAdapter(),
      },
    });
    const session = await runtime.createSession({ cwd: workspace.cwd });
    try {
      const request = { text: 'Review again.', executionPolicy: { preloadSkills: [skill.name] } };
      await collect(session.send(request));
      await collect(session.send(request));
      const boundary = await session.compact({ keepLastMessages: 2, summaryMode: 'local' });
      expect(boundary).toMatchObject({ metadata: { compacted: true } });
      await collect(session.send(request));
      expect(turn).toBe(4);
      expect(
        (await session.getMessages()).filter((message) => message.metadata?.runtime === 'skill'),
      ).toHaveLength(1);
    } finally {
      await session.dispose();
      await runtime.dispose();
      await workspace.cleanup();
    }
  });
});
