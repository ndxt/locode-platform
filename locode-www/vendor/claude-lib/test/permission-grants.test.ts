import { describe, expect, it, vi } from 'vitest';
import { PermissionChannel } from '../packages/core/src/runtime/permissionChannel.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import type { PermissionAdapter } from '../packages/core/src/adapters/types.js';
import type { ToolPermissionRequest } from '../packages/core/src/protocol/permissions.js';
import { permissionScopeForTool } from '../packages/locode-bridge/src/permissions.js';

const ask: PermissionAdapter = { decide: async () => ({ behavior: 'ask', message: 'approve' }) };
let sequence = 0;
async function request(
  channel: PermissionChannel,
  toolName: string,
  extra: Partial<ToolPermissionRequest> = {},
) {
  const requestId = `request-${++sequence}`;
  const stream = channel.request({ requestId, toolName, input: {}, message: 'approve', ...extra });
  expect((await stream.next()).value).toMatchObject({ type: 'permission_request' });
  return { requestId, stream };
}
async function granted(channel: PermissionChannel, toolName: string) {
  const { stream } = await request(channel, toolName);
  expect((await stream.next()).value).toMatchObject({
    type: 'permission_resolved',
    decision: { behavior: 'allow' },
  });
  expect((await stream.next()).value).toMatchObject({ behavior: 'allow' });
}

describe('session permission grants', () => {
  it.each(['storage', 'adapter'])(
    'stops during pending %s preparation without later opening a prompt',
    async (phase) => {
      let finish!: () => void;
      const delayed = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const decide = vi.fn(async () => {
        if (phase === 'adapter') await delayed;
        return { behavior: 'ask' as const, message: 'approve' };
      });
      const storage = createMemoryStorageAdapter();
      if (phase === 'storage')
        vi.spyOn(storage, 'readAgentMetadata').mockImplementation(async () => {
          await delayed;
          return undefined;
        });
      const channel = new PermissionChannel({ decide }, 'preparation-stop', storage);
      const owner = new AbortController();
      const stream = channel.request(
        { requestId: 'prepare', toolName: 'Write', input: {}, message: 'approve' },
        owner.signal,
      );
      const next = stream.next();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      owner.abort(new DOMException('stopped', 'AbortError'));
      await expect(next).rejects.toMatchObject({ name: 'AbortError' });
      finish();
      await expect(stream.next()).resolves.toMatchObject({ done: true });
      await expect(channel.resolve('prepare', { behavior: 'allow' })).rejects.toThrow('No pending');
      if (phase === 'storage') expect(decide).not.toHaveBeenCalled();
    },
  );

  it('cancels an awaiting permission without approving it', async () => {
    const channel = new PermissionChannel(ask, 'abort');
    const controller = new AbortController();
    const stream = channel.request(
      { requestId: 'abort', toolName: 'Write', input: {}, message: 'approve' },
      controller.signal,
    );
    await stream.next();
    controller.abort(new Error('cancelled'));
    await expect(stream.next()).rejects.toThrow('cancelled');
    await expect(channel.resolve('abort', { behavior: 'allow' })).rejects.toThrow('No pending');
  });
  it('keeps once approvals local to a request', async () => {
    const channel = new PermissionChannel(ask, 'one');
    const first = await request(channel, 'Write');
    await channel.resolve(first.requestId, { behavior: 'allow' });
    const next = await request(channel, 'Write');
    await channel.resolve(next.requestId, { behavior: 'deny' });
    expect((await next.stream.next()).value).toMatchObject({ decision: { behavior: 'deny' } });
  });

  it('groups file writes but keeps deletes and unrelated tools separate', async () => {
    const channel = new PermissionChannel(ask, 'files');
    const first = await request(channel, 'Write');
    await channel.resolve(first.requestId, { behavior: 'allow', scope: 'similar' });
    await granted(channel, 'Edit');
    for (const name of ['Delete', 'Bash']) {
      const other = await request(channel, name);
      await channel.resolve(other.requestId, { behavior: 'deny' });
    }
  });

  it('scopes MCP grants to exact operations and settles queued matching requests', async () => {
    const channel = new PermissionChannel(ask, 'parallel');
    const first = await request(channel, 'mcp__db__create_draft_table');
    const parallel = await request(channel, 'mcp__db__create_draft_table');
    const publish = await request(channel, 'mcp__db__publish_table');
    await channel.resolve(first.requestId, { behavior: 'allow', scope: 'similar' });
    expect((await parallel.stream.next()).value).toMatchObject({ decision: { behavior: 'allow' } });
    await granted(channel, 'mcp__db__create_draft_table');
    await channel.resolve(publish.requestId, { behavior: 'deny' });
    expect(permissionScopeForTool('mcp__db__create_draft_table')).not.toBe(
      permissionScopeForTool('mcp__db__publish_table'),
    );
  });

  it('persists all approvals across resume, isolates sessions, and does not answer questions', async () => {
    const storage = createMemoryStorageAdapter();
    const channel = new PermissionChannel(ask, 'saved', storage);
    const first = await request(channel, 'Write');
    const question = await request(channel, 'AskUserQuestion', { forceAsk: true });
    await channel.resolve(first.requestId, { behavior: 'allow', scope: 'session' });
    await granted(channel, 'Delete');
    await channel.resolve(question.requestId, { behavior: 'deny' });
    const resumed = new PermissionChannel(ask, 'saved', storage);
    await granted(resumed, 'mcp__db__publish_table');
    const explicit = await request(resumed, 'Bash', { forceAsk: true });
    await resumed.resolve(explicit.requestId, { behavior: 'deny' });
    for (const other of [
      new PermissionChannel(ask, 'new', storage),
      new PermissionChannel(ask, 'saved', storage, false),
    ]) {
      const pending = await request(other, 'Write');
      await other.resolve(pending.requestId, { behavior: 'deny' });
    }
  });

  it('preserves host policy denials even with an all grant', async () => {
    const storage = createMemoryStorageAdapter();
    const channel = new PermissionChannel(ask, 'policy', storage);
    const first = await request(channel, 'Write');
    await channel.resolve(first.requestId, { behavior: 'allow', scope: 'session' });
    const denied = new PermissionChannel(
      { decide: async () => ({ behavior: 'deny', message: 'host policy' }) },
      'policy',
      storage,
    );
    const next = await request(denied, 'Write');
    expect((await next.stream.next()).value).toMatchObject({ decision: { behavior: 'deny' } });
  });

  it('does not reuse modified inputs for future operations', async () => {
    const channel = new PermissionChannel(ask, 'modified');
    const first = await request(channel, 'Write');
    await channel.resolve(first.requestId, {
      behavior: 'allow',
      scope: 'similar',
      updatedInput: { content: 'first only' },
    });
    const next = await request(channel, 'Write');
    expect((await next.stream.next()).value).toMatchObject({ decision: { behavior: 'allow' } });
    expect((await next.stream.next()).value).toEqual({ behavior: 'allow' });
  });

  it('leaves permission pending when persistence fails and allows a retry', async () => {
    const storage = createMemoryStorageAdapter();
    vi.spyOn(storage, 'writeAgentMetadata').mockRejectedValueOnce(new Error('storage failed'));
    const channel = new PermissionChannel(ask, 'failed', storage);
    const first = await request(channel, 'Write');
    await expect(
      channel.resolve(first.requestId, { behavior: 'allow', scope: 'session' }),
    ).rejects.toThrow('storage failed');
    await channel.resolve(first.requestId, { behavior: 'allow', scope: 'similar' });
    await granted(channel, 'Edit');
    const other = await request(channel, 'Delete');
    await channel.resolve(other.requestId, { behavior: 'deny' });
  });
});
