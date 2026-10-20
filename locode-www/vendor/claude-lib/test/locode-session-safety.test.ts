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
import { withUncertainArtifactWriteProtection } from '../packages/locode-bridge/src/nativeWriteProtection.js';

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

  it('never reads SOP history or native stages for task registration and non-file calls', async () => {
    const f = await uncertainFixture();
    const before = await f.storage.readAgentMetadata(f.key);
    const history = vi.spyOn(f.storage, 'readAgentMetadata');
    const native = vi
      .spyOn(f.repository, 'findUncertainWrites')
      .mockRejectedValue(new Error('stage storage unavailable'));
    const execute = vi.fn();
    for (const name of ['TodoWrite', 'Read', 'BusinessGateway']) {
      const tool: RuntimeTool = {
        name,
        description: '',
        inputSchema: {},
        effects: { workspace: name === 'TodoWrite' ? 'write' : 'none', external: 'write' },
        async *execute() {
          execute();
          return { content: 'ok' };
        },
      };
      const guarded = withUncertainArtifactWriteProtection(tool, {
        locodeArtifactService: f.service,
      });
      const context = {
        agentId: 'new-session',
        trace: { rootSessionId: 'new-root' },
        services: { sessionId: 'new-session' },
      };
      expect(await guarded.execute({}, context as never).next()).toMatchObject({
        done: true,
        value: { content: 'ok' },
      });
    }
    expect(execute).toHaveBeenCalledTimes(3);
    expect(native).not.toHaveBeenCalled();
    expect(history).not.toHaveBeenCalled();
    expect(await f.storage.readAgentMetadata(f.key)).toEqual(before);
    expect(f.fetchImpl).not.toHaveBeenCalled();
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
    service,
  };
}
