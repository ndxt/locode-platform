import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryStorageAdapter,
  type LoadedSkill,
  type ModelRequest,
  type SkillProvider,
} from '@local/claude-code-agent-runtime/browser';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from '../../../vendor/claude-lib/test/browserHarness.ts';
import { createPiAgentRuntime } from '../src/index.ts';

const base: LoadedSkill = {
  name: 'guide',
  description: 'Current task guidance.',
  content: 'Preserve the complete scope and verify saved results. '.repeat(80),
  source: 'project',
  loadedFrom: '/skills/guide/SKILL.md',
  version: '1',
};
const done = () =>
  browserStreamEvents([
    { type: 'text_delta', text: 'done' },
    { type: 'message_stop', stopReason: 'stop' },
  ]);
function invoke(args: Array<string | undefined>) {
  return browserStreamEvents([
    ...args.map((arg, index) => ({
      type: 'tool_use_delta' as const,
      index,
      toolUseId: `skill-${index}`,
      name: 'Skill',
      inputDelta: JSON.stringify({ skill: 'guide', args: arg }),
    })),
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);
}
const instructions = (request: ModelRequest) =>
  request.messages.filter((message) => message.metadata?.runtime === 'skill');

test('Pi deduplicates same-batch Skill instructions while applying the latest context patch', async () => {
  let loads = 0;
  let turns = 0;
  const model = new ScriptedBrowserModel(async () => (turns++ === 0 ? invoke(['x', 'x']) : done()));
  const workspace = createMemoryWorkspaceAdapter();
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      skills: {
        listSkills: async () => [base],
        loadSkill: async () => ({
          ...base,
          model: `model-${++loads}`,
          allowedTools: loads === 1 ? ['Read', 'Write'] : ['Read'],
        }),
      },
    },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    await collectBrowserEvents(session.send('load the guide twice'));
    const request = model.requests[1]!;
    assert.equal(loads, 2);
    assert.equal(instructions(request).length, 1);
    assert.equal(request.model, 'model-2');
    assert.deepEqual(
      request.tools.map((tool) => tool.name),
      ['Read', 'ToolSearch'],
    );
    assert.deepEqual(
      request.messages.map((message) => message.role),
      ['user', 'assistant', 'tool', 'tool', 'user'],
    );
    assert.match(request.messages[3]!.content, /already in context/);
  } finally {
    await runtime.dispose();
  }
});

for (const field of ['version', 'source', 'loadedFrom', 'content'] as const) {
  test(`Pi reapplies ${field} changes including A -> B -> A`, async () => {
    let loads = 0;
    let turns = 0;
    const model = new ScriptedBrowserModel(async () =>
      turns++ === 0 ? invoke(['x', 'x', 'x']) : done(),
    );
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createPiAgentRuntime({
      adapters: {
        model,
        workspace,
        permissions: browserAutoPermission(),
        skills: {
          listSkills: async () => [base],
          loadSkill: async () => ({
            ...base,
            [field]: ++loads === 2 ? `${base[field]} changed` : base[field],
          }),
        },
      },
    });
    try {
      const session = await runtime.createSession({ cwd: workspace.cwd() });
      await collectBrowserEvents(session.send('load each revision'));
      assert.equal(loads, 3);
      assert.equal(instructions(model.requests[1]!).length, 3);
    } finally {
      await runtime.dispose();
    }
  });
}

test('Pi uses invocation arguments even when expanded instructions are identical', async () => {
  let turns = 0;
  const argsSeen: Array<string | undefined> = [];
  const model = new ScriptedBrowserModel(async () =>
    turns++ === 0 ? invoke(['x', 'y', 'x', 'x']) : done(),
  );
  const workspace = createMemoryWorkspaceAdapter();
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      skills: {
        listSkills: async () => [base],
        loadSkill: async (_name, context) => {
          argsSeen.push(context.args);
          return base;
        },
      },
    },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    await collectBrowserEvents(session.send('load different targets'));
    assert.deepEqual(argsSeen, ['x', 'y', 'x', 'x']);
    assert.equal(instructions(model.requests[1]!).length, 3);
  } finally {
    await runtime.dispose();
  }
});

test('Pi shares retained identity across preload, slash and model Skill calls', async () => {
  let loads = 0;
  let turns = 0;
  const model = new ScriptedBrowserModel(async () =>
    ++turns === 3 ? invoke([undefined]) : done(),
  );
  const workspace = createMemoryWorkspaceAdapter();
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      skills: {
        listSkills: async () => [base],
        loadSkill: async () => {
          loads++;
          return base;
        },
      },
    },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    await collectBrowserEvents(
      session.send({ text: 'preload', executionPolicy: { preloadSkills: ['guide'] } }),
    );
    await collectBrowserEvents(session.send('/guide'));
    await collectBrowserEvents(session.send('invoke again'));
    assert.equal(loads, 3);
    for (const request of model.requests) assert.equal(instructions(request).length, 1);
    await collectBrowserEvents(session.send('/guide changed-target'));
    assert.equal(instructions(model.requests.at(-1)!).length, 2);
  } finally {
    await runtime.dispose();
  }
});

test('Pi resume reuses retained instructions but compaction summaries cannot satisfy a reload', async () => {
  let loads = 0;
  const storage = createMemoryStorageAdapter();
  const workspace = createMemoryWorkspaceAdapter();
  const model = new ScriptedBrowserModel(async () => done());
  const skills: SkillProvider = {
    listSkills: async () => [base],
    loadSkill: async () => {
      loads++;
      return base;
    },
  };
  const options = {
    adapters: { model, workspace, storage, skills, permissions: browserAutoPermission() },
  };
  const original = await createPiAgentRuntime(options);
  const session = await original.createSession({
    cwd: workspace.cwd(),
    sessionId: 'pi-skill-resume',
  });
  await collectBrowserEvents(session.send('/guide'));
  await original.dispose();
  const runtime = await createPiAgentRuntime(options);
  try {
    const resumed = await runtime.createSession({ cwd: workspace.cwd(), sessionId: session.id });
    await collectBrowserEvents(resumed.send('/guide'));
    assert.equal(instructions(model.requests.at(-1)!).length, 1);
    await collectBrowserEvents(resumed.send('unrelated later step'));
    await resumed.compact({ keepLastMessages: 2 });
    assert.equal(
      (await resumed.getMessages()).filter((message) => message.metadata?.runtime === 'skill')
        .length,
      0,
    );
    await collectBrowserEvents(resumed.send('/guide'));
    assert.equal(loads, 3);
    assert.equal(instructions(model.requests.at(-1)!).length, 1);
    assert.equal(instructions(model.requests.at(-1)!)[0]!.content, base.content);
  } finally {
    await runtime.dispose();
  }
});

test('Pi repeated fork Skills execute each isolated child rather than reusing parent instructions', async () => {
  let loads = 0;
  const workspace = createMemoryWorkspaceAdapter();
  const model = new ScriptedBrowserModel(async () => done());
  const runtime = await createPiAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      skills: {
        listSkills: async () => [base],
        loadSkill: async () => {
          loads++;
          return { ...base, context: 'fork' };
        },
      },
    },
  });
  try {
    const session = await runtime.createSession({ cwd: workspace.cwd() });
    const first = await collectBrowserEvents(session.send('/guide'));
    const second = await collectBrowserEvents(session.send('/guide'));
    const firstChild = first.find((event) => event.type === 'subagent_start');
    const secondChild = second.find((event) => event.type === 'subagent_start');
    assert.ok(firstChild && secondChild);
    assert.notEqual(firstChild.agentId, secondChild.agentId);
    assert.equal(loads, 2);
    assert.equal(model.requests.length, 2);
    for (const request of model.requests)
      assert.ok(request.messages.some((message) => message.content.includes(base.content)));
  } finally {
    await runtime.dispose();
  }
});
