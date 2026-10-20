import { describe, expect, it, vi } from 'vitest';
import { createMemoryStorageAdapter } from '../packages/core/src/browser.js';
import type { AgentSession } from '../../../packages/agent-runtime/src/index.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { LocodeArtifactService } from '../packages/locode-mcp/src/artifactService.js';
import {
  createStageRecord,
  MemoryStageRepository,
} from '../packages/locode-mcp/src/stageRepository.js';
import { withSessionRunOwnership } from '../packages/locode-bridge/src/sessionRunOwnership.js';
import { readUncertainArtifactWrite } from '../packages/locode-bridge/src/uncertainArtifactWrite.js';
import { withUncertainArtifactWriteProtection } from '../packages/locode-bridge/src/runtimeHost.js';

const owner = { applicationId: 'app', topUnit: 'tenant', userCode: 'user' };

describe('session safety independent of SOP scheduling', () => {
  it('rejects concurrent sends on the same owned session without altering input or choosing a plan', async () => {
    const inputs: unknown[] = [];
    const session = {
      id: 'same-session',
      async *send(input: unknown) {
        inputs.push(input);
        yield { type: 'test-event' };
      },
    } as unknown as AgentSession;
    const first = withSessionRunOwnership(session, 'owner');
    const second = withSessionRunOwnership(session, 'owner');
    const input = { text: 'Continue', attachments: [{ id: 'original-attachment' }] };
    const run = first.send(input as never);
    await run.next();
    await expect(second.send('duplicate').next()).rejects.toThrow('already running');
    expect(inputs).toEqual([input]);
    expect(inputs[0]).toBe(input);
    await run.return(undefined as never);
    const next = second.send('next');
    await expect(next.next()).resolves.toMatchObject({ done: false });
    await next.return(undefined as never);
  });

  it('releases send ownership after errors and keeps unrelated sessions independent', async () => {
    const make = (id: string) =>
      ({
        id,
        async *send() {
          yield { type: 'test-event' };
          throw new Error('model failed');
        },
      }) as unknown as AgentSession;
    const first = withSessionRunOwnership(make('first'), 'owner');
    const other = withSessionRunOwnership(make('other'), 'owner');
    const run = first.send('first');
    await run.next();
    const parallel = other.send('other');
    await expect(parallel.next()).resolves.toMatchObject({ done: false });
    await parallel.return(undefined as never);
    await expect(run.next()).rejects.toThrow('model failed');
    const retry = first.send('manual retry');
    await expect(retry.next()).resolves.toMatchObject({ done: false });
    await retry.return(undefined as never);
  });

  it('uses only the retained original reference and actual stage target without changing old metadata', async () => {
    const f = await uncertainFixture();
    const before = await f.storage.readAgentMetadata(f.key);
    const pending = await readUncertainArtifactWrite(f.options);
    expect(pending).toEqual({ stageId: 'original', fileId: 'native-plan' });
    expect(await f.storage.readAgentMetadata(f.key)).toEqual(before);
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it.each(['not-dispatched', 'committed', 'foreign-owner', 'other-engine', 'no-pending'])(
    'does not turn %s history into a plan admission gate',
    async (kind) => {
      const f = await uncertainFixture();
      const metadata = await f.storage.readAgentMetadata(f.key);
      const binding = metadata!.binding as Record<string, unknown>;
      if (kind === 'foreign-owner') binding.owner = { ...owner, userCode: 'other' };
      if (kind === 'other-engine') binding.engineId = 'pi';
      if (kind === 'no-pending') delete binding.pendingPlanSync;
      await f.storage.writeAgentMetadata(f.key, metadata!, 'session');
      const stage = (await f.repository.get('original'))!;
      if (kind === 'not-dispatched') {
        stage.workspaceCommitPending = undefined;
        stage.state = 'failed';
      }
      if (kind === 'committed') {
        stage.state = 'completed';
        stage.result = { committed: [] };
      }
      await f.repository.update(stage);
      const before = await f.storage.readAgentMetadata(f.key);
      expect(await readUncertainArtifactWrite(f.options)).toBeUndefined();
      expect(await f.storage.readAgentMetadata(f.key)).toEqual(before);
      expect(f.fetchImpl).not.toHaveBeenCalled();
    },
  );

  it('lets TodoWrite and observation tools run without reading SOP metadata or synchronizing Markdown', async () => {
    const read = vi.fn(async () => {
      throw new Error('SOP history is unavailable');
    });
    const execute = vi.fn();
    for (const name of ['TodoWrite', 'Read']) {
      const tool: RuntimeTool = {
        name,
        description: '',
        inputSchema: {},
        effects: { workspace: name === 'TodoWrite' ? 'write' : 'read' },
        async *execute() {
          execute();
          return { content: 'ok' };
        },
      };
      const guarded = withUncertainArtifactWriteProtection(tool, { readUncertainWrite: read });
      expect(await guarded.execute({ updates: [] }, {} as never).next()).toMatchObject({
        done: true,
        value: { content: 'ok' },
      });
    }
    expect(execute).toHaveBeenCalledTimes(2);
    expect(read).not.toHaveBeenCalled();
  });

  it('checks child writes against their original root reference, without post-tool plan work', async () => {
    const read = vi.fn(async () => undefined);
    const tool: RuntimeTool = {
      name: 'IndependentWrite',
      description: '',
      inputSchema: {},
      effects: { external: 'write' },
      async *execute() {
        return { content: 'ok' };
      },
    };
    const guarded = withUncertainArtifactWriteProtection(tool, { readUncertainWrite: read });
    const context = {
      agentId: 'child',
      trace: { rootSessionId: 'root' },
      services: { sessionId: 'child' },
    };
    expect(await guarded.execute({}, context as never).next()).toMatchObject({
      value: { content: 'ok' },
    });
    expect(read).toHaveBeenCalledExactlyOnceWith('root');
  });
});

async function uncertainFixture() {
  const storage = createMemoryStorageAdapter();
  const repository = new MemoryStageRepository();
  const fetchImpl = vi.fn(async () => {
    throw new Error('No remote I/O expected');
  });
  const service = new LocodeArtifactService({
    applicationId: 'app',
    stageRepository: repository,
    fetchImpl,
  });
  const stage = createStageRecord({
    id: 'original',
    applicationId: 'app',
    kind: 'artifact',
    payload: [{ fileId: 'native-plan', input: { fileType: 'md', docType: 'plan' } }],
  });
  stage.state = 'failed';
  stage.workspaceCommitPending = true;
  await repository.put(stage);
  const key = 'locode-plan-binding-session';
  await storage.writeAgentMetadata(
    key,
    {
      version: 1,
      binding: {
        owner,
        engineId: 'claude',
        state: 'unknown',
        identity: { planDocId: 'do-not-trust-this-title' },
        pendingPlanSync: { stageId: 'original', projectionDigest: 'retained' },
      },
    },
    'session',
  );
  return {
    storage,
    repository,
    fetchImpl,
    key,
    options: { storage, service, sessionId: 'session', engineId: 'claude', owner },
  };
}
