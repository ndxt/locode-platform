import assert from 'node:assert/strict';
import test from 'node:test';
import type { RuntimeMessage } from '@local/claude-code-agent-runtime/browser';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from '../../../vendor/claude-lib/test/browserHarness.ts';
import { createPiAgentRuntime } from '../src/index.ts';

const uri = 'skill://guide/references/schema.md';
const body = 'EXACT_RESOURCE_BODY '.repeat(120);
const bodies = (messages: RuntimeMessage[]) =>
  messages
    .filter((message) => message.name === 'ReadSkillResource')
    .map((message) => message.content);
const done = () =>
  browserStreamEvents([
    { type: 'text_delta', text: 'done' },
    { type: 'message_stop', stopReason: 'stop' },
  ]);
function read(turn: number) {
  return browserStreamEvents([
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: `read-${turn}`,
      name: 'ReadSkillResource',
      inputDelta: JSON.stringify({ uri }),
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);
}

for (const scenario of [
  'unchanged',
  'changed',
  'failure',
  'object',
  'short',
  'clipped',
  'redirect',
] as const) {
  test(`Pi resource projection preserves real reads and handles ${scenario} results`, async () => {
    let reads = 0;
    const values =
      scenario === 'changed'
        ? [body, `${body}B`, body]
        : scenario === 'failure'
          ? [body, new Error('unavailable'), body]
          : scenario === 'object'
            ? [{ large: body }, { large: body }]
            : scenario === 'short'
              ? ['small', 'small']
              : [body, body];
    const model = new ScriptedBrowserModel(async () =>
      model.requests.length <= values.length ? read(model.requests.length) : done(),
    );
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createPiAgentRuntime({
      adapters: { model, workspace, permissions: browserAutoPermission() },
      context: { toolResultBudget: { maxModelChars: scenario === 'clipped' ? 100 : 10_000 } },
      skillResources: {
        listResources: async () => [{ uri }],
        readResource: async () => {
          const value = values[reads++];
          if (value instanceof Error) throw value;
          return { uri: scenario === 'redirect' ? `${uri}.redirect` : uri, resource: value };
        },
      },
    });
    try {
      const session = await runtime.createSession({ cwd: workspace.cwd() });
      const events = await collectBrowserEvents(session.send('read the same reference'));
      assert.equal(reads, values.length);
      const last = model.requests.at(-1)!;
      const stored = bodies(await session.getMessages());
      const storedTools = (await session.getMessages()).filter(
        (message) => message.name === 'ReadSkillResource',
      );
      for (const [index, message] of storedTools.entries()) {
        const reference =
          scenario !== 'object' &&
          scenario !== 'redirect' &&
          !(scenario === 'failure' && index === 1);
        assert.equal(message.metadata?.contextSource, reference ? 'skill_reference' : undefined);
      }
      const visible = bodies(last.messages);
      if (scenario === 'unchanged') {
        assert.deepEqual(stored, [body, body]);
        assert.equal(visible[0], body);
        assert.match(visible[1]!, /read-1/);
        assert.ok(visible[1]!.length < body.length);
        const chars = visible.reduce((sum, text) => sum + text.length, 0);
        assert.equal(
          (last.metadata?.contextComponents as { toolResultChars: number }).toolResultChars,
          chars,
        );
        const usage = events.filter((event) => event.type === 'context_usage').at(-1);
        assert.equal(usage?.toolResultChars, chars);
      } else {
        assert.deepEqual(visible, stored);
        assert.ok(visible.every((text) => !text.includes('already included in full')));
        if (scenario === 'clipped')
          assert.ok(visible.every((text) => text.includes('Result truncated')));
        if (scenario === 'changed') assert.deepEqual(visible, values);
        if (scenario === 'failure') assert.match(visible[1]!, /unavailable/);
      }
    } finally {
      await runtime.dispose();
    }
  });
}

for (const mode of ['manual', 'auto'] as const)
  test(`Pi ${mode} compaction promotes a retained resource copy to full text after its earlier source disappears`, async () => {
    let reads = 0;
    const model = new ScriptedBrowserModel(async () =>
      model.requests.length <= 2 ? read(model.requests.length) : done(),
    );
    model.countTokens = async () => (mode === 'auto' && model.requests.length === 2 ? 75 : 1);
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = await createPiAgentRuntime({
      adapters: { model, workspace, permissions: browserAutoPermission() },
      context: { maxInputTokens: 100, compact: { keepLastMessages: 2 } },
      skillResources: {
        listResources: async () => [{ uri }],
        readResource: async () => {
          reads++;
          return { uri, resource: body };
        },
      },
    });
    try {
      const session = await runtime.createSession({ cwd: workspace.cwd() });
      await collectBrowserEvents(session.send('read twice'));
      if (mode === 'manual') {
        assert.match(bodies(model.requests.at(-1)!.messages)[1]!, /read-1/);
        await session.compact({ keepLastMessages: 3 });
      } else {
        assert.equal(model.requests.at(-1)!.metadata?.compactionCount, 1);
        assert.deepEqual(bodies(model.requests.at(-1)!.messages), [body]);
      }
      const retained = await session.getMessages();
      assert.equal(
        retained.some((message) => message.toolCallId === 'read-1'),
        false,
      );
      assert.deepEqual(bodies(retained), [body]);
      await collectBrowserEvents(session.send('continue from retained context'));
      assert.deepEqual(bodies(model.requests.at(-1)!.messages), [body]);
      assert.equal(reads, 2);
    } finally {
      await runtime.dispose();
    }
  });
