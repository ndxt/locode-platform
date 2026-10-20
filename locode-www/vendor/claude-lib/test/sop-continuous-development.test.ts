import { describe, expect, it, vi } from 'vitest';
import { createClaudeCodeAgentRuntime } from '../packages/core/src/runtime/createRuntime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { restoreBatch } from '../packages/core/src/runtime/batchProgress.js';
import type { ModelStreamEvent } from '../packages/core/src/adapters/types.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/index.js';
import { createLocodeRuntimeToolRegistry } from '../packages/locode-bridge/src/runtimeHost.js';
import { withSessionRunOwnership } from '../packages/locode-bridge/src/sessionRunOwnership.js';
import { LocodeArtifactService } from '../packages/locode-mcp/src/artifactService.js';
import {
  createStageRecord,
  MemoryStageRepository,
} from '../packages/locode-mcp/src/stageRepository.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

const owner = { applicationId: 'app', topUnit: 'tenant', userCode: 'developer' };
const paths = ['data.json', 'api.json', 'page.json'];
const intended = {
  'data.json': { entity: 'leave', version: 1 },
  'api.json': { entity: 'leave', sourceVersion: 1, route: '/leave' },
  'page.json': { entity: 'leave', route: '/leave', name: 'Leave' },
};
const planPath = 'docs/implementation.md';
const planSource = '# Implementation plan\n\n- Prepare data\n- Implement API\n- Implement page\n';

describe.each(['claude', 'pi'] as const)(
  '%s continuous development without SOP admission',
  (engineId) => {
    const createRuntime =
      engineId === 'claude' ? createClaudeCodeAgentRuntime : createPiAgentRuntime;

    it('finishes three dependent work groups after one user send and keeps plan editing ordinary', async () => {
      const storage = createMemoryStorageAdapter();
      const workspace = createMemoryWorkspaceAdapter({ [planPath]: planSource });
      const sessionId = 'continuous-' + engineId;
      const historyKey = 'locode-plan-binding-' + sessionId;
      const history = {
        version: 1,
        binding: {
          owner,
          engineId,
          state: 'unknown',
          pendingPlanSync: { stageId: 'original', projectionDigest: 'retain' },
        },
      };
      await storage.writeAgentMetadata(historyKey, history, sessionId);
      const oldBatch = {
        id: 'older-assignment',
        objective: 'Retain historical work without scheduling it on every send',
        scopes: [
          {
            id: 'older-assignment',
            objective: 'Retain historical work without scheduling it on every send',
            targets: ['history/old.md', 'history/old-page.json'],
          },
        ],
        items: [
          {
            path: 'history/old.md',
            status: 'in_progress',
            checks: [],
            expected: 'Frozen old Markdown',
          },
          {
            path: 'history/old-page.json',
            status: 'blocked',
            checks: [],
            blocker: 'Historical external dependency',
          },
        ],
        requirements: {
          source: 'history/old.md',
          knownIds: ['T01-A01'],
          selectedIds: ['T01-A01'],
          rows: [
            {
              id: 'T01-A01',
              criterion: 'Retain original obligation',
              revision: 'old',
              checks: [{ target: 'history/old-page.json', pointer: '/id', equals: 'original' }],
            },
          ],
        },
        checkpoint: { reason: 'Historical stopping checkpoint', requestedAt: 1 },
        settled: false,
      };
      await storage.writeAgentMetadata(
        'batch-progress-' + sessionId,
        { version: 1, batch: oldBatch },
        sessionId,
      );
      const repository = new MemoryStageRepository();
      const original = createStageRecord({
        id: 'original',
        applicationId: 'app',
        kind: 'artifact',
        payload: [{ fileId: 'old-native-plan', input: { fileType: 'md', docType: 'plan' } }],
      });
      original.state = 'failed';
      original.workspaceCommitPending = true;
      await repository.put(original);
      const remote = vi.fn(async () => {
        throw new Error('No SOP or business network expected');
      });
      const service = new LocodeArtifactService({
        applicationId: 'app',
        stageRepository: repository,
        fetchImpl: remote,
      });
      const registry = createLocodeRuntimeToolRegistry({
        locodeArtifactService: service,
        writeWorkspace: {
          pathForArtifactId: async () => 'history/original-plan.md',
          pathForFileId: async () => undefined,
          nodeIdForPath: async () => undefined,
        },
      });
      const reads: string[] = [];
      const verifier: RuntimeTool = {
        name: 'ReadSavedJson',
        description: 'Independent saved JSON readback for this fixture',
        inputSchema: {},
        effects: { workspace: 'read' },
        taskVerification: {
          supports: (path) => paths.includes(path),
          read: async (path) => {
            reads.push(path);
            const file = await workspace.readTextWithMetadata(path);
            return {
              expected: intended[path as keyof typeof intended],
              actual: file.exists ? JSON.parse(file.content) : undefined,
              valid: file.exists,
              details: [],
            };
          },
        },
        async *execute() {
          return { content: 'Use runtime saved-artifact verification.' };
        },
      };
      const script = developmentScript();
      let turn = 0;
      const model = new ScriptedBrowserModel(async () => {
        const events = script[turn++];
        if (!events) throw new Error('Unexpected extra model request');
        return browserStreamEvents(events);
      });
      const runtime = await createRuntime({
        adapters: { model, storage, workspace, permissions: browserAutoPermission() },
        toolRegistry: { createTools: (context) => [...registry.createTools(context), verifier] },
        maxTurns: 32,
      });
      try {
        const session = withSessionRunOwnership(
          await runtime.createSession({ sessionId, cwd: workspace.cwd(), resume: true }),
          'owned-app-' + engineId,
        );
        const userInput =
          'Implement all three agreed dependent groups, update the ordinary Markdown plan as needed, and continue until all saved outputs verify. Do not stop between groups.';
        const events = await collectBrowserEvents(session.send(userInput));
        expect(
          events.filter((event) => event.type === 'runtime_error'),
          JSON.stringify({
            batch: await restoreBatch(storage, sessionId),
            tools: events.filter((event) => event.type === 'tool_result'),
          }),
        ).toEqual([]);
        expect(events.findLast((event) => event.type === 'result')).toMatchObject({
          isError: false,
          stopReason: 'task_verified',
        });
        expect(events.filter((event) => event.type === 'tool_result' && event.isError)).toEqual([]);
        expect(model.requests).toHaveLength(script.length);
        expect(new Set(model.requests.map((request) => request.trace?.runId)).size).toBe(1);
        expect(events.filter((event) => event.type === 'session_init')).toHaveLength(1);
        const messages = await session.getMessages();
        expect(
          messages.filter((message) => message.role === 'user' && message.content === userInput),
        ).toHaveLength(1);
        expect(
          messages.filter((message) => message.metadata?.runtime === 'batch_continuation'),
        ).toHaveLength(2);
        expect(
          messages.filter(
            (message) => message.role === 'user' && message.metadata?.isMeta !== true,
          ),
        ).toHaveLength(1);
        const batch = (await restoreBatch(storage, sessionId))!;
        expect(batch.items.slice(0, 2)).toEqual(oldBatch.items);
        expect((batch as unknown as typeof oldBatch).requirements).toEqual(oldBatch.requirements);
        expect((batch as unknown as typeof oldBatch).checkpoint).toEqual(oldBatch.checkpoint);
        expect(batch.settled).toBe(false);
        const currentItems = batch.items.filter((item) => paths.includes(item.path));
        expect(currentItems.map((item) => item.path)).toEqual(paths);
        expect(currentItems.map((item) => item.status)).toEqual([
          'completed',
          'completed',
          'completed',
        ]);
        expect(currentItems[1]!.dependencies).toEqual(['data.json']);
        expect(currentItems[2]!.dependencies).toEqual(['api.json']);
        expect(
          currentItems.every(
            (item) =>
              item.verification?.saved && item.verification.valid && item.verification.checksPassed,
          ),
        ).toBe(true);
        expect(currentItems[1]!.verification?.dependencies?.['data.json']).toBe(
          currentItems[0]!.verification!.fingerprint,
        );
        expect(currentItems[2]!.verification?.dependencies?.['api.json']).toBe(
          currentItems[1]!.verification!.fingerprint,
        );
        expect(paths.every((path) => reads.includes(path))).toBe(true);
        for (const path of paths)
          expect(JSON.parse((await workspace.readTextWithMetadata(path)).content)).toEqual(
            intended[path as keyof typeof intended],
          );
        expect((await workspace.readTextWithMetadata(planPath)).content).toBe(
          planSource.replace('- Prepare data', '- Prepare data (scope confirmed)'),
        );
        expect(await storage.readAgentMetadata(historyKey)).toEqual(history);
        expect(await repository.get('original')).toEqual(original);
        expect(remote).not.toHaveBeenCalled();
        await session.dispose();
        const count = model.requests.length;
        const resumed = await runtime.createSession({
          sessionId,
          cwd: workspace.cwd(),
          resume: true,
        });
        expect(model.requests).toHaveLength(count);
        expect((await resumed.getMessages()).map((message) => message.id)).toEqual(
          messages.map((message) => message.id),
        );
        expect((await restoreBatch(storage, sessionId))?.items).toHaveLength(5);
      } finally {
        await runtime.dispose();
      }
    });
  },
);

function developmentScript(): ModelStreamEvent[][] {
  let id = 0;
  const call = (name: string, input: unknown): ModelStreamEvent[] => [
    { type: 'message_start', messageId: 'turn-' + ++id },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: 'tool-' + id,
      name,
      inputDelta: JSON.stringify(input),
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ];
  const done = (text: string): ModelStreamEvent[] => [
    { type: 'message_start', messageId: 'turn-' + ++id },
    { type: 'text_delta', text },
    { type: 'message_stop', stopReason: 'stop' },
  ];
  return [
    call('Read', { file_path: planPath }),
    call('Edit', {
      file_path: planPath,
      old_string: '- Prepare data',
      new_string: '- Prepare data (scope confirmed)',
    }),
    call('TodoWrite', {
      batch: { id: 'delivery', objective: 'Complete all three dependent groups', targets: paths },
      updates: [
        {
          path: 'data.json',
          status: 'in_progress',
          checks: [
            { pointer: '/entity', equals: 'leave' },
            { pointer: '/version', equals: 1 },
          ],
        },
        {
          path: 'api.json',
          dependencies: ['data.json'],
          checks: [
            { pointer: '/entity', equalsFrom: { target: 'data.json', pointer: '/entity' } },
            { pointer: '/sourceVersion', equalsFrom: { target: 'data.json', pointer: '/version' } },
          ],
        },
        {
          path: 'page.json',
          dependencies: ['api.json'],
          checks: [
            { pointer: '/route', equalsFrom: { target: 'api.json', pointer: '/route' } },
            { pointer: '/name', equals: 'Leave' },
          ],
        },
      ],
    }),
    call('Write', { file_path: 'data.json', content: JSON.stringify(intended['data.json']) }),
    call('TodoWrite', { updates: [{ path: 'data.json', status: 'verify' }] }),
    done('The data group is complete.'),
    call('TodoWrite', { updates: [{ path: 'api.json', status: 'in_progress' }] }),
    call('Write', { file_path: 'api.json', content: JSON.stringify(intended['api.json']) }),
    call('TodoWrite', { updates: [{ path: 'api.json', status: 'verify' }] }),
    done('The API group is complete.'),
    call('TodoWrite', { updates: [{ path: 'page.json', status: 'in_progress' }] }),
    call('Write', { file_path: 'page.json', content: JSON.stringify(intended['page.json']) }),
    call('TodoWrite', { updates: [{ path: 'page.json', status: 'verify' }] }),
    done('All three groups are complete.'),
  ];
}
