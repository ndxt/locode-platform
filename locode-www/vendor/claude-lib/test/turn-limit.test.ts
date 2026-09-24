import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { changeLanguage } from '@shenbi/i18n';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { PermissionChannel } from '../packages/core/src/runtime/permissionChannel.js';
import {
  AGENT_TURN_LIMIT_PERMISSION_NAME,
  requestTurnLimitExtension,
} from '../packages/core/src/runtime/turnLimit.js';
import {
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
  browserStreamEvents,
  browserAutoPermission,
} from './browserHarness.js';
import { PermissionPanel } from '../packages/web-ui/src/chat/PermissionCard.js';
import type {
  AgentStreamEvent,
  PermissionDecision,
  RuntimeTool,
} from '../packages/core/src/core.js';

describe('turn limit continuation', () => {
  async function fixture(maxTurns: number, toolCalls = 4) {
    let modelCalls = 0;
    let remainingCalls = toolCalls;
    let writes = 0;
    const storage = createMemoryStorageAdapter();
    const model = new ScriptedBrowserModel(async () => {
      const turn = ++modelCalls;
      return browserStreamEvents(
        remainingCalls-- > 0
          ? [
              { type: 'message_start', messageId: `message-${turn}` },
              {
                type: 'tool_use_delta',
                index: 0,
                toolUseId: `call-${turn}`,
                name: 'Record',
                inputDelta: '{}',
              },
              { type: 'message_stop', stopReason: 'tool_calls' },
            ]
          : [
              { type: 'message_start', messageId: 'done' },
              { type: 'text_delta', text: 'done' },
              { type: 'message_stop', stopReason: 'end_turn' },
            ],
      );
    });
    const tool: RuntimeTool = {
      name: 'Record',
      description: 'Record one write',
      inputSchema: { type: 'object' },
      // RuntimeTool requires an async generator, even without intermediate events.
      // eslint-disable-next-line require-yield
      async *execute() {
        writes++;
        return { content: `saved-${writes}` };
      },
    };
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = new ClaudeCodeRuntime({
      maxTurns,
      adapters: { model, storage, workspace, permissions: browserAutoPermission() },
      toolRegistry: { createTools: () => [tool] },
    });
    const session = await runtime.createSession({
      cwd: workspace.cwd(),
      sessionId: 'turn-limit-test',
    });
    return {
      runtime,
      session,
      storage,
      model,
      writes: () => writes,
      rearm: () => {
        remainingCalls = toolCalls;
      },
    };
  }

  it('waits at the boundary and continues with a fresh allowance without replaying writes', async () => {
    const f = await fixture(2);
    const prompts: unknown[] = [];
    const events: AgentStreamEvent[] = [];
    for await (const event of f.session.send('finish all items')) {
      events.push(event);
      if (event.type === 'permission_request') {
        expect(event.toolName).toBe(AGENT_TURN_LIMIT_PERMISSION_NAME);
        expect(f.writes()).toBe(prompts.length === 0 ? 2 : 3);
        expect(JSON.stringify(await f.storage.readTranscript('turn-limit-test'))).toContain(
          'saved-',
        );
        prompts.push(event.input);
        await f.session.resolvePermission(event.requestId, {
          behavior: 'allow',
          updatedInput: { mode: 'reset', additionalTurns: prompts.length === 1 ? 1 : 2 },
        });
      }
    }
    expect(prompts).toEqual([
      { completedTurns: 2, segmentTurns: 2 },
      { completedTurns: 3, segmentTurns: 1 },
    ]);
    expect(f.writes()).toBe(4);
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: false });
    expect(JSON.stringify(f.model.requests.at(-1)?.messages)).toContain('saved-4');
  });

  it('unlimited applies to this run only and still stops when work ends', async () => {
    const f = await fixture(1, 5);
    let prompts = 0;
    for await (const event of f.session.send('finish')) {
      if (event.type === 'permission_request') {
        prompts++;
        await f.session.resolvePermission(event.requestId, {
          behavior: 'allow',
          updatedInput: { mode: 'unlimited' },
        });
      }
    }
    expect(prompts).toBe(1);
    expect(f.writes()).toBe(5);
    f.rearm();
    const events = [];
    for await (const event of f.session.send('another task')) {
      events.push(event);
      if (event.type === 'permission_request') {
        prompts++;
        await f.session.resolvePermission(event.requestId, { behavior: 'deny' });
      }
    }
    expect(prompts).toBe(2);
    expect(f.writes()).toBe(6);
    expect(events.at(-1)).toMatchObject({ type: 'result', stopReason: 'max_turns' });
  });

  it('denying continuation leaves the checkpoint and makes no further model call', async () => {
    const f = await fixture(1);
    const events = [];
    for await (const event of f.session.send('finish')) {
      events.push(event);
      if (event.type === 'permission_request')
        await f.session.resolvePermission(event.requestId, { behavior: 'deny' });
    }
    expect(f.writes()).toBe(1);
    expect(events.at(-1)).toMatchObject({ type: 'result', stopReason: 'max_turns' });
  });

  it('still honors Stop after unlimited approval', async () => {
    const f = await fixture(1, 20);
    const events = [];
    for await (const event of f.session.send('finish')) {
      events.push(event);
      if (event.type === 'permission_request') {
        await f.session.resolvePermission(event.requestId, {
          behavior: 'allow',
          updatedInput: { mode: 'unlimited' },
        });
      }
      if (f.writes() >= 3) f.session.interrupt('user stopped');
    }
    expect(f.writes()).toBe(3);
    expect(events.at(-1)).toMatchObject({ type: 'result', isError: true });
  });

  it('forces a separate choice despite a saved session-wide tool grant', async () => {
    const storage = createMemoryStorageAdapter();
    await storage.writeAgentMetadata('permission-grants-s', { version: 1, scopes: ['*'] }, 's');
    const channel = new PermissionChannel(browserAutoPermission(), 's', storage);
    const controller = new AbortController();
    const stream = requestTurnLimitExtension({
      channel,
      completedTurns: 80,
      segmentTurns: 80,
      signal: controller.signal,
    });
    const event = (await stream.next()).value!;
    expect(event).toMatchObject({
      type: 'permission_request',
      toolName: AGENT_TURN_LIMIT_PERMISSION_NAME,
    });
    controller.abort(new Error('user stopped'));
    await expect(stream.next()).rejects.toThrow('user stopped');
  });

  it.each([0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER])(
    'rejects invalid additional turns %s',
    async (additionalTurns) => {
      const channel = new PermissionChannel(browserAutoPermission(), 'invalid');
      const stream = requestTurnLimitExtension({ channel, completedTurns: 80, segmentTurns: 80 });
      const event = (await stream.next()).value as Extract<
        AgentStreamEvent,
        { type: 'permission_request' }
      >;
      await channel.resolve(event.requestId, {
        behavior: 'allow',
        updatedInput: { mode: 'reset', additionalTurns },
      });
      await stream.next();
      await expect(stream.next()).rejects.toThrow('positive safe integer');
    },
  );

  it('renders continuation choices and their resolved state separately from tool approvals', async () => {
    await changeLanguage('zh-CN');
    const item = {
      id: 'limit',
      type: 'permission' as const,
      requestId: 'limit',
      toolName: AGENT_TURN_LIMIT_PERMISSION_NAME,
      input: { completedTurns: 80, segmentTurns: 80 },
      message: '',
      createdAt: 1,
      updatedAt: 1,
      status: 'pending' as const,
    };
    const render = (decision?: PermissionDecision) =>
      renderToString(
        React.createElement(PermissionPanel, {
          item: { ...item, ...(decision ? { decision, status: decision.behavior } : {}) },
          active: !decision,
          onResolvePermission() {},
        }),
      );
    const pending = render();
    expect(pending).toContain('重新计算');
    expect(pending).toContain('不受限制');
    expect(pending).toContain('value="80"');
    expect(pending).not.toContain('允许类似');
    expect(render({ behavior: 'allow', updatedInput: { mode: 'unlimited' } })).toContain(
      '已授权本次运行不受轮数限制',
    );
    expect(
      render({ behavior: 'allow', updatedInput: { mode: 'reset', additionalTurns: 20 } }),
    ).toContain('已授权再运行 20 轮');
  });
});
