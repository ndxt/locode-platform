import assert from 'node:assert/strict';
import type { AgentRuntime, CreateRuntimeOptions } from '../packages/core/src/runtime/types.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import type { AgentTraceEvent } from '../packages/core/src/protocol/trace.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

export async function verifyContinuousToolLoop(
  createRuntime: (options: CreateRuntimeOptions) => AgentRuntime | Promise<AgentRuntime>,
  mode:
    | 'alternating'
    | 'research'
    | 'unknown-write'
    | 'queued-input'
    | 'artifact-churn'
    | 'artifact-content-change'
    | 'file-problems-churn'
    | 'file-problems-change',
) {
  if (mode === 'artifact-churn' || mode === 'artifact-content-change')
    return verifyArtifactTransportLoop(createRuntime, mode === 'artifact-content-change');
  let turn = 0;
  let writes = 0;
  const fileProblems = mode === 'file-problems-churn' || mode === 'file-problems-change';
  const traces: AgentTraceEvent[] = [];
  let session: Awaited<ReturnType<AgentRuntime['createSession']>>;
  const model = new ScriptedBrowserModel(async (request) => {
    turn++;
    const discoverProblems =
      fileProblems && turn === 1 && request.tools.some((tool) => tool.name === 'ToolSearch');
    assert.ok(turn < 55, 'The continuous loop must terminate before the general turn limit.');
    const hasDiagnosis = request.messages.some((message) =>
      String(message.content).includes('Runtime loop check:'),
    );
    if (mode === 'queued-input' && hasDiagnosis && turn === 14) {
      await session.enqueueUserInput({
        clientMessageId: 'continuous-loop-new-instruction',
        text: 'New instruction: preserve the unknown operation and report the blocker.',
      });
    }
    const queued = request.messages.some((message) =>
      String(message.content).includes('New instruction:'),
    );
    if (
      ((mode === 'research' || mode === 'file-problems-change') && turn === 41) ||
      (mode === 'queued-input' && queued)
    )
      return browserStreamEvents([
        { type: 'text_delta', text: 'Current assignment finished.' },
        { type: 'message_stop', stopReason: 'end_turn' },
      ]);
    return browserStreamEvents([
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `continuous-${turn}`,
        name: fileProblems
          ? discoverProblems
            ? 'ToolSearch'
            : 'mcp__locode_file__problems'
          : mode === 'unknown-write' && turn === 1
            ? 'SaveOnce'
            : turn % 2
              ? 'InspectA'
              : 'InspectB',
        inputDelta: JSON.stringify(
          fileProblems
            ? discoverProblems
              ? { query: 'mcp__locode_file__problems', names: ['mcp__locode_file__problems'] }
              : { path: '/target.api.json', limit: turn }
            : { attempt: turn },
        ),
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]);
  });
  const reads = (fileProblems ? ['mcp__locode_file__problems'] : ['InspectA', 'InspectB']).map(
    (name): RuntimeTool => ({
      name,
      description: 'Inspect selected evidence',
      inputSchema: {
        type: 'object',
        properties: fileProblems
          ? { path: { type: 'string' }, limit: { type: 'integer' } }
          : { attempt: { type: 'number' } },
        additionalProperties: false,
      },
      effects: { workspace: 'none', external: 'read' },
      async *execute() {
        yield* [];
        const data = fileProblems
          ? {
              file: { id: 'target-api', path: '/target.api.json', type: 'api' },
              reportVersion: `navigation-${turn}`,
              source: 'saved',
              status: 'ready',
              issues: [
                {
                  code: 'TARGET',
                  params: { value: mode === 'file-problems-change' && turn >= 18 ? turn : 1 },
                },
              ],
              total: 1,
              offset: 0,
              complete: true,
              hasMore: false,
            }
          : mode === 'research'
            ? {
                sourceId: 'selected-source',
                contentHash: `page-${turn}`,
                text: `New material on page ${turn}`,
                cursor: turn,
              }
            : {
                state: mode === 'unknown-write' ? 'unknown' : 'unchanged',
                checkedAt: turn,
                requestId: `observation-${turn}`,
                operationId: 'original-operation',
              };
        return { content: JSON.stringify(data), data };
      },
    }),
  );
  const save: RuntimeTool = {
    name: 'SaveOnce',
    description: 'One uncertain native write',
    inputSchema: { type: 'object', properties: { attempt: { type: 'number' } } },
    effects: { workspace: 'none', external: 'write' },
    async *execute() {
      yield* [];
      writes++;
      return {
        content: 'Original response lost; read original-operation only.',
        isError: true,
        data: { operationId: 'original-operation', status: 'unknown' },
      };
    },
  };
  const runtime = await createRuntime({
    adapters: {
      model,
      storage: createMemoryStorageAdapter(),
      workspace: createMemoryWorkspaceAdapter(),
      permissions: browserAutoPermission(),
      trace: {
        emit: (event) => {
          traces.push(event);
        },
      },
    },
    maxTurns: 55,
    toolRegistry: { createTools: () => [...reads, save] },
  });
  session = await runtime.createSession({ cwd: '/workspace' });
  try {
    const events = await collectBrowserEvents(
      session.send({
        text: 'Complete the current authorized assignment; retain unknown receipts.',
        executionPolicy: {
          allowedTools: [
            ...reads.map((tool) => tool.name),
            'SaveOnce',
            ...(fileProblems ? ['ToolSearch'] : []),
          ],
        },
      }),
    );
    const final = events.filter((event) => event.type === 'result').at(-1)!;
    const observationSummaries = traces.filter((event) => event.name === 'tool.observations');
    assert.equal(
      observationSummaries.length,
      1,
      'Each run emits one cumulative observation summary.',
    );
    const observationSummary = observationSummaries[0]!.data!;
    assert.equal(
      observationSummary.calls,
      events.filter((event) => event.type === 'tool_result').length,
    );
    assert.equal(
      (observationSummary.relation as { unscoped: number }).unscoped,
      observationSummary.calls,
      'Reads, navigation and new evidence cannot invent a task target.',
    );
    if (mode === 'research' || mode === 'queued-input' || mode === 'file-problems-change') {
      assert.notEqual(final.stopReason, 'task_stalled');
      assert.equal(final.isError, false, JSON.stringify(final));
    } else {
      assert.equal(final.stopReason, 'task_stalled', JSON.stringify(final));
      assert.equal(final.isError, true);
      assert.ok(turn < 40);
    }
    const diagnoses = traces.filter(
      (trace) => trace.name === 'tool.loop.diagnose' || trace.name === 'loop.diagnose',
    );
    assert.equal(diagnoses.length, mode === 'research' ? 0 : 1);
    assert.equal(writes, mode === 'unknown-write' ? 1 : 0);
    if (mode === 'unknown-write') {
      const original = events.find(
        (event) => event.type === 'tool_result' && event.toolName === 'SaveOnce',
      );
      assert.ok(JSON.stringify(original).includes('original-operation'));
    }
    if (mode === 'queued-input')
      assert.ok(
        model.requests.some((request) =>
          request.messages.some((message) => String(message.content).includes('New instruction:')),
        ),
      );
  } finally {
    await session.dispose();
    await runtime.dispose();
  }
}

async function verifyArtifactTransportLoop(
  createRuntime: (options: CreateRuntimeOptions) => AgentRuntime | Promise<AgentRuntime>,
  changeContent: boolean,
) {
  const target = {
    artifactIndex: 0,
    fileType: 'api',
    fileId: 'existing-api',
    name: 'Existing API',
    path: '/existing.api.json',
  };
  const names = [
    'mcp__locode_artifact__diff',
    'mcp__locode_artifact__stage',
    'mcp__locode_artifact__commit',
  ];
  const workspace = createMemoryWorkspaceAdapter({
    'completed.txt': 'previous work',
    'original-receipt.json': '{"operationId":"original-operation","status":"unknown"}',
  });
  const traces: AgentTraceEvent[] = [];
  let turn = 0;
  let saves = 0;
  let commits = 0;
  let invalidExecutions = 0;
  const rawSentinel = 'INVALID_ARTIFACT_RAW_MUST_NOT_EXECUTE';
  const executions: Array<{ name: string; turn: number }> = [];
  const model = new ScriptedBrowserModel(async (request) => {
    turn++;
    assert.ok(turn < 50, 'Transport-only artifact churn must not reach the general turn limit.');
    if (turn === 3) {
      assert.ok(JSON.stringify(request.messages).includes('TOOL_INPUT_SCHEMA_INVALID'));
      assert.ok(!JSON.stringify(request.messages).includes(rawSentinel));
    }
    if (changeContent && turn === 42)
      return browserStreamEvents([
        { type: 'text_delta', text: 'New content completed; original uncertain receipt retained.' },
        { type: 'message_stop', stopReason: 'end_turn' },
      ]);
    const name =
      turn === 1 ? 'SaveOnce' : turn === 2 ? names[0]! : names[(turn - 3) % names.length]!;
    const input =
      turn === 1
        ? {}
        : turn === 2
          ? { _raw: rawSentinel }
          : name === names[2]
            ? { stageId: `stage-${turn - 1}` }
            : { paths: [target.path] };
    return browserStreamEvents([
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `artifact-loop-${turn}`,
        name,
        inputDelta: JSON.stringify(input),
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]);
  });
  const tools: RuntimeTool[] = names.map((name) => ({
    name,
    description: 'Return one native artifact result without a backend request.',
    inputSchema: {
      type: 'object',
      properties: {
        paths: { type: 'array', items: { type: 'string' } },
        stageId: { type: 'string' },
      },
      additionalProperties: false,
    },
    effects: { workspace: 'none', external: name === names[0] ? 'read' : 'write' },
    async *execute(input) {
      yield* [];
      if (input && typeof input === 'object' && '_raw' in input) invalidExecutions++;
      executions.push({ name, turn });
      const version = changeContent && turn >= 18 ? Math.floor((turn - 18) / 3) + 2 : 1;
      let data: unknown;
      if (name === names[0])
        data = [
          {
            ...target,
            operation: 'update',
            changed: true,
            baseReadback: 'observed',
            snapshot: {
              baseDigest: turn.toString(16).padStart(64, '0'),
              proposedDigest: version.toString(16).padStart(64, '0'),
            },
            changePage: { total: 1, offset: 0, limit: 100, returned: 1, nextOffset: null },
            changes: [
              {
                path: '/nodes/0/contentRevision',
                type: 'changed',
                beforeValue: { type: 'number', preview: String(turn) },
                afterValue: { type: 'number', preview: String(version) },
              },
            ],
          },
        ];
      else if (name === names[1])
        data = {
          ok: true,
          issues: [],
          stageId: `stage-${turn}`,
          artifacts: [{ ...target, operation: 'update' }],
        };
      else {
        commits++;
        data = {
          stageId: (input as { stageId: string }).stageId,
          status: 'completed',
          replayed: false,
          expiresAt: new Date(1_800_000_000_000 + turn * 1000).toISOString(),
          revision: String(turn),
          committed: [
            {
              ...target,
              operation: 'update',
              result: {
                status: 'saved',
                revision: turn,
                nodes: [{ contentRevision: turn, updatedAt: turn }],
              },
              published: false,
              publishResult: null,
            },
          ],
        };
        await workspace.writeTextAtomic(
          'existing.api.json',
          JSON.stringify({ proposal: `version-${version}` }),
          {},
        );
      }
      return { content: JSON.stringify(data), data };
    },
  }));
  tools.push({
    name: 'SaveOnce',
    description: 'Keep the original uncertain operation.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    effects: { workspace: 'none', external: 'write' },
    async *execute() {
      yield* [];
      saves++;
      return {
        content: 'Read original-operation only; do not replay.',
        isError: true,
        data: { operationId: 'original-operation', status: 'unknown' },
      };
    },
  });
  const runtime = await createRuntime({
    adapters: {
      model,
      workspace,
      storage: createMemoryStorageAdapter(),
      permissions: browserAutoPermission(),
      trace: { emit: (event) => traces.push(event) },
    },
    maxTurns: 55,
    toolRegistry: { createTools: () => tools },
  });
  const session = await runtime.createSession({ cwd: '/workspace' });
  try {
    const events = await collectBrowserEvents(
      session.send({
        text: 'Finish authorized artifact work and preserve the original uncertain operation.',
        executionPolicy: { allowedTools: tools.map((tool) => tool.name) },
      }),
    );
    const final = events.filter((event) => event.type === 'result').at(-1)!;
    const diagnosis = traces.filter(
      (event) => event.name === 'tool.loop.diagnose' || event.name === 'loop.diagnose',
    );
    assert.equal(diagnosis.length, 1);
    assert.equal(diagnosis[0]!.data?.callsWithoutProgress, 12);
    const summaries = traces.filter((event) => event.name === 'tool.observations');
    assert.equal(summaries.length, 1);
    assert.equal(
      summaries[0]!.data?.calls,
      executions.length + 2,
      'Actual calls and the one schema rejection are counted once.',
    );
    assert.equal(summaries[0]!.data?.toolInvoked, executions.length + 1);
    assert.equal(summaries[0]!.data?.notInvoked, 1);
    assert.equal(invalidExecutions, 0);
    assert.equal(saves, 1);
    assert.ok(commits > 1);
    assert.equal((await workspace.readTextWithMetadata('completed.txt')).content, 'previous work');
    assert.equal(
      (await workspace.readTextWithMetadata('original-receipt.json')).content,
      '{"operationId":"original-operation","status":"unknown"}',
    );
    assert.ok(
      (await session.getMessages()).some(
        (message) =>
          message.role === 'tool' &&
          message.name === names[2] &&
          message.content.includes('expiresAt'),
      ),
    );
    assert.ok(JSON.stringify(events).includes('original-operation'));
    assert.ok(!JSON.stringify(events).includes(rawSentinel));
    assert.equal(
      executions.some((execution) => execution.turn === 2),
      false,
    );
    if (changeContent) {
      assert.equal(final.isError, false, JSON.stringify(final));
      assert.notEqual(final.stopReason, 'task_stalled');
      assert.equal(turn, 42);
      assert.match(
        (await workspace.readTextWithMetadata('existing.api.json')).content,
        /version-9/,
      );
    } else {
      assert.equal(final.isError, true);
      assert.equal(final.stopReason, 'task_stalled');
      const stalled = traces.find(
        (event) => event.name === 'tool.loop.stalled' || event.name === 'loop.stalled',
      );
      assert.equal(stalled?.data?.callsWithoutProgress, 24);
      assert.ok(turn < 40);
    }
  } finally {
    await session.dispose();
    await runtime.dispose();
  }
}
