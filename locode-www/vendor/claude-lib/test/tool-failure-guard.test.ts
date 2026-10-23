import { describe, expect, it } from 'vitest';
import { ToolLoopGuard } from '../packages/core/src/runtime/toolLoopGuard.js';
import type { RuntimeToolCall } from '../packages/core/src/protocol/tools.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { verifyUnchangedReadDispatch } from './unchanged-read-scenario.js';
import {
  verifyFailedReadAfterMutation,
  verifyGatewayFailureDispatch,
} from './failed-read-mutation-scenario.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

const call = (
  input: unknown = { path: 'target', revision: 1 },
  name = 'Edit',
): RuntimeToolCall => ({ id: 'attempt', name, input });
const failure = { content: 'Validation failed', isError: true, errorCode: 'INVALID' };
const readOnly = { effects: { workspace: 'read' } } satisfies Pick<RuntimeTool, 'effects'>;
const repeat = (guard: ToolLoopGuard, request = call()) => {
  for (let i = 0; i < 3; i++) guard.after({ ...request, id: `attempt-${i}` }, failure);
};

it('Claude bounds unchanged reads, performs uncertain-write readback and resets per user run', async () => {
  await verifyUnchangedReadDispatch((options) => new ClaudeCodeRuntime(options));
});

it('Claude bounds compound-tool previews but allows confirmation and uncertain-write readback', async () => {
  await verifyUnchangedReadDispatch((options) => new ClaudeCodeRuntime(options), 'publication');
});

it('Claude freshly verifies failed reads after mutations without replaying uncertain writes', async () => {
  await verifyFailedReadAfterMutation((options) => new ClaudeCodeRuntime(options));
});

it('Claude defers identical Gateway failures despite timing drift before requesting authorization', async () => {
  await verifyGatewayFailureDispatch((options) => new ClaudeCodeRuntime(options));
});

describe('bounded tool failure evidence', () => {
  it('classifies compound previews by input without suppressing confirmation or its readback', () => {
    const guard = new ToolLoopGuard();
    const tool = {
      effects: {
        workspace: 'none',
        external: 'write',
        observationOnly: (input: unknown) => (input as { confirm?: boolean }).confirm === false,
      },
    } satisfies Pick<RuntimeTool, 'effects'>;
    const preview = call({ confirm: false }, 'Publish');
    for (let i = 0; i < 5; i++) guard.after(preview, { content: 'draft-v1' }, tool);
    expect(guard.before(preview, tool)?.result.errorCode).toBe('TOOL_READ_BACKOFF');
    const confirm = call({ confirm: true }, 'Publish');
    expect(guard.before(confirm, tool)).toBeUndefined();
    guard.after(confirm, { content: 'Response lost', isError: true }, tool);
    expect(guard.before(preview, tool)).toBeUndefined();
    guard.after(preview, { content: 'published-v1' }, tool);
    expect(guard.before(preview, tool)).toBeUndefined();
    expect(tool.effects.external).toBe('write');
  });

  it('requires a trusted strict-true observation classification and handles changed preview evidence', () => {
    const guard = new ToolLoopGuard();
    const preview = call({}, 'Publish');
    const tool = {
      effects: { workspace: 'none', external: 'write', observationOnly: () => true },
    } satisfies Pick<RuntimeTool, 'effects'>;
    for (let i = 0; i < 5; i++) guard.after(preview, { content: 'v1' }, tool);
    guard.after(preview, { content: 'v2' }, tool);
    expect(guard.before(preview, tool)).toBeUndefined();
    for (const classify of [
      () => false,
      () => {
        throw new Error('unknown input');
      },
    ]) {
      const conservative = { effects: { ...tool.effects, observationOnly: classify } };
      for (let i = 0; i < 8; i++) guard.after(preview, { content: 'v2' }, conservative);
      expect(guard.before(preview, conservative)).toBeUndefined();
    }
  });

  it('defers a sixth unchanged read without replaying cached success as fresh evidence', () => {
    const guard = new ToolLoopGuard();
    const request = call({ path: 'a' }, 'Read');
    for (let i = 0; i < 5; i++) {
      expect(guard.before(request, readOnly)).toBeUndefined();
      const result = guard.after(
        { ...request, id: `read-${i}` },
        { content: 'fresh v1' },
        readOnly,
      );
      expect(result.result.isError).toBeUndefined();
      expect(result.result.content).toBe('fresh v1');
    }
    const blocked = guard.before(request, readOnly)!;
    expect(blocked.result).toMatchObject({ isError: true, errorCode: 'TOOL_READ_BACKOFF' });
    expect(blocked.result.content).toContain('NOT executed');
    expect(blocked.diagnostic).toMatchObject({
      kind: 'unchanged_read',
      unchangedReads: 5,
      previousToolUseId: 'read-4',
    });
    expect(guard.before(call({ path: 'b' }, 'Read'), readOnly)).toBeUndefined();
    expect(guard.before(call({ path: 'a' }, 'OtherRead'), readOnly)).toBeUndefined();
  });

  it('never defers successful writes, unknown effects, or non-reading control tools', () => {
    for (const tool of [
      undefined,
      { effects: { workspace: 'write' } },
      { effects: { workspace: 'read', external: 'write' } },
      { effects: { workspace: 'none' } },
    ] as Array<Pick<RuntimeTool, 'effects'> | undefined>) {
      const guard = new ToolLoopGuard();
      for (let i = 0; i < 8; i++) {
        expect(guard.before(call(), tool)).toBeUndefined();
        guard.after(call(), { content: 'same' }, tool);
      }
      expect(guard.before(call(), tool)).toBeUndefined();
    }
  });

  it('invalidates read cooldown after even an uncertain mutation while retaining failure backoff', () => {
    for (const tool of [
      undefined,
      { effects: { workspace: 'write' } },
      { effects: { workspace: 'none', external: 'write' } },
    ] as Array<Pick<RuntimeTool, 'effects'> | undefined>) {
      const guard = new ToolLoopGuard();
      const read = call({}, 'Read');
      for (let i = 0; i < 5; i++) guard.after(read, { content: 'v1' }, readOnly);
      expect(guard.before(read, readOnly)).toBeDefined();
      guard.after(call(), failure, tool);
      expect(guard.before(read, readOnly)).toBeUndefined();
      guard.after(read, { content: 'v1' }, readOnly);
      expect(guard.before(read, readOnly)).toBeUndefined();
      guard.after(call(), failure, tool);
      guard.after(call(), failure, tool);
      expect(guard.before(call(), tool)?.result.errorCode).toBe('TOOL_RETRY_BACKOFF');
    }
  });

  it.each([false, true])(
    'restarts failed read evidence after a mutation (uncertain=%s) without changing write backoff',
    (uncertain) => {
      const guard = new ToolLoopGuard(() => 1000);
      const read = call({ path: 'design.db.json' }, 'Validate');
      const write = call({ path: 'design.db.json', content: 'corrected' }, 'Write');
      const writer = { effects: { workspace: 'write' } } satisfies Pick<RuntimeTool, 'effects'>;
      for (let i = 0; i < 3; i++) guard.after(read, failure, readOnly);
      expect(guard.before(read, readOnly)?.result.errorCode).toBe('TOOL_RETRY_BACKOFF');
      guard.after(write, uncertain ? failure : { content: 'saved' }, writer);
      expect(guard.before(read, readOnly)).toBeUndefined();
      expect(guard.after(read, failure, readOnly).diagnostic).toBeUndefined();
      expect(guard.before(read, readOnly)).toBeUndefined();
      guard.after(read, failure, readOnly);
      guard.after(read, failure, readOnly);
      expect(guard.before(read, readOnly)?.diagnostic?.failures).toBe(3);
      for (let i = 0; i < 3; i++) guard.after(write, failure, writer);
      guard.after(call({ different: 'mutation' }, 'OtherWrite'), failure, writer);
      expect(guard.before(write, writer)?.result.errorCode).toBe('TOOL_RETRY_BACKOFF');
    },
  );

  it('uses trusted input-dependent observation classification for failed read invalidation', () => {
    const guard = new ToolLoopGuard();
    const preview = call({ confirm: false }, 'Publish');
    const tool = {
      effects: {
        workspace: 'none',
        external: 'write',
        observationOnly: (input: unknown) => (input as { confirm: boolean }).confirm === false,
      },
    } satisfies Pick<RuntimeTool, 'effects'>;
    for (let i = 0; i < 3; i++) guard.after(preview, failure, tool);
    expect(guard.before(preview, tool)?.result.errorCode).toBe('TOOL_RETRY_BACKOFF');
    guard.after(call({ confirm: true }, 'Publish'), failure, tool);
    expect(guard.before(preview, tool)).toBeUndefined();
    expect(guard.after(preview, failure, tool).diagnostic).toBeUndefined();
  });

  it('allows a fresh read after cooldown and changed results, without equating them with completion', () => {
    let now = 1000;
    const guard = new ToolLoopGuard(() => now);
    const read = call({}, 'Read');
    const external = { effects: { workspace: 'none', external: 'read' } } satisfies Pick<
      RuntimeTool,
      'effects'
    >;
    for (let i = 0; i < 5; i++) guard.after(read, { content: 'v1' }, external);
    expect(guard.before(read, external)?.diagnostic?.retryAt).toBe(31000);
    now = 31000;
    expect(guard.before(read, external)).toBeUndefined();
    guard.after(read, { content: 'v1' }, external);
    expect(guard.before(read, external)).toBeDefined();
    const other = call({}, 'OtherRead');
    guard.after(other, { content: 'same', data: { revision: 1 } }, readOnly);
    expect(guard.before(read, external)).toBeDefined();
    guard.after(other, { content: 'same', data: { revision: 2 } }, readOnly);
    expect(guard.before(read, external)).toBeUndefined();
    guard.after(read, { content: 'v1' }, external);
    expect(guard.before(read, external)).toBeUndefined();
    expect(new ToolLoopGuard().before(read, external)).toBeUndefined();
  });

  it('matches nested key order but keeps arrays, types, names and versions distinct', () => {
    const guard = new ToolLoopGuard();
    const input = { object: { b: 2, a: 1 }, list: [1, 2], version: 'v1' };
    repeat(guard, call(input));
    expect(
      guard.before(call({ version: 'v1', list: [1, 2], object: { a: 1, b: 2 } }))?.diagnostic
        ?.failures,
    ).toBe(3);
    for (const request of [
      call({ ...input, version: 'v2' }),
      call({ ...input, list: [2, 1] }),
      call({ ...input, version: 1 }),
      call(input, 'Write'),
    ]) {
      expect(guard.before(request)).toBeUndefined();
    }
  });

  it('requires three actual matching errors, including business failure results', () => {
    const guard = new ToolLoopGuard();
    guard.after(call(), failure);
    guard.after(call(), { ...failure, content: 'Different validation field' });
    guard.after(call(), { ...failure, errorCode: 'RATE_LIMIT' });
    guard.after(call(), failure);
    expect(guard.before(call())).toBeUndefined();
    guard.after(call(), failure);
    expect(guard.before(call())).toBeUndefined();
    guard.after(call(), failure);
    for (let i = 0; i < 8; i++) expect(guard.before(call())?.diagnostic?.failures).toBe(3);
    const business = new ToolLoopGuard();
    for (let i = 0; i < 3; i++) business.after(call(), { content: 'bad', data: { ok: false } });
    expect(business.before(call())?.result.errorCode).toBe('TOOL_RETRY_BACKOFF');
  });

  it('compares failed execution evidence without root timing noise or JSON formatting changes', () => {
    const guard = new ToolLoopGuard(() => 1000);
    const request = call({ body: '{"approve":true}' }, 'mcp__locode_gateway__run');
    const durations = [140, 109, 66];
    for (const [index, duration] of durations.entries()) {
      const data = {
        fileId: 'approval',
        method: 'POST',
        mode: 'published',
        status: null,
        duration,
        executionAttempted: false,
        failurePhase: 'input-validation',
        requestValidation: { outcome: 'failed', bodyType: 'string' },
        error: 'body must be object; received string',
      };
      const result = {
        isError: true,
        content: JSON.stringify(data, null, index % 2 ? 2 : undefined),
        data,
      };
      const original = structuredClone(result);
      const decision = guard.after({ ...request, id: `gateway-${index}` }, result);
      expect(result).toEqual(original);
      expect(decision.result.content).toBe(original.content);
      expect(decision.result.data).toBe(data);
      expect(decision.diagnostic?.failures).toBe(index === 2 ? 3 : undefined);
    }
    expect(guard.before(request)?.result.errorCode).toBe('TOOL_RETRY_BACKOFF');
    expect(guard.before(call({ body: { approve: true } }, request.name))).toBeUndefined();
  });

  it('normalizes JSON error content without requiring duplicate structured data', () => {
    const guard = new ToolLoopGuard();
    const texts = ['{"error":"invalid","path":"/body"}', '{ "path": "/body", "error": "invalid" }'];
    for (let index = 0; index < 3; index++) {
      const result = { isError: true, content: texts[index % texts.length]! };
      const decision = guard.after(call(), result);
      expect(decision.result.content).toBe(result.content);
      expect(decision.diagnostic?.failures).toBe(index === 2 ? 3 : undefined);
    }
  });

  it.each([
    'error-code',
    'content-error',
    'data-error',
    'status',
    'failure-phase',
    'business-code',
    'path',
    'business-duration',
    'business-root-duration',
  ])('retains meaningful failure differences: %s', (difference) => {
    const guard = new ToolLoopGuard();
    const data = {
      executionAttempted: true as boolean | undefined,
      failurePhase: 'execution',
      status: 400,
      businessCode: 700,
      duration: 10,
      error: 'invalid value',
      path: '/body',
      data: { duration: 3 },
    };
    const base = {
      isError: true,
      errorCode: 'INVALID',
      content: JSON.stringify(data),
      data,
    };
    if (difference === 'business-root-duration') {
      base.data.executionAttempted = undefined;
      base.content = JSON.stringify(base.data);
    }
    guard.after(call(), base);
    guard.after(call(), base);
    const changed = structuredClone(base);
    if (difference === 'error-code') changed.errorCode = 'DENIED';
    else if (difference === 'content-error') {
      changed.content = JSON.stringify({ ...changed.data, error: 'missing value' });
    } else if (difference === 'data-error') changed.data.error = 'missing value';
    else if (difference === 'status') changed.data.status = 403;
    else if (difference === 'failure-phase') changed.data.failurePhase = 'contract-read';
    else if (difference === 'business-code') changed.data.businessCode = 701;
    else if (difference === 'path') changed.data.path = '/other';
    else if (difference === 'business-duration') changed.data.data.duration = 5;
    else changed.data.duration = 5;
    expect(guard.after(call(), changed).diagnostic).toBeUndefined();
    expect(guard.before(call())).toBeUndefined();
  });

  it('preserves plain text and bypasses oversized or non-JSON error evidence', () => {
    const guard = new ToolLoopGuard();
    for (const content of ['invalid duration=1', 'invalid duration=2', 'invalid duration=3']) {
      expect(guard.after(call(), { isError: true, content }).diagnostic).toBeUndefined();
    }
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    for (const result of [
      { isError: true, content: JSON.stringify({ error: 'x'.repeat(300000) }) },
      { isError: true, content: 'invalid', data: cyclic },
      { isError: true, content: 'invalid', data: new Date() },
    ]) {
      const conservative = new ToolLoopGuard();
      for (let index = 0; index < 3; index++) {
        expect(conservative.after(call(), result).diagnostic).toBeUndefined();
      }
      expect(conservative.before(call())).toBeUndefined();
    }
  });

  it('retains the original uncertain receipt while deferring repeated failures', () => {
    const guard = new ToolLoopGuard();
    const data = { status: 'unknown', stageId: 'retained-stage', error: 'response lost' };
    const result = { isError: true, content: JSON.stringify(data), data };
    const original = structuredClone(result);
    for (let index = 0; index < 3; index++) {
      const decision = guard.after(call(), result);
      expect(decision.result.content).toBe(original.content);
      expect(decision.result.data).toBe(data);
      expect(decision.result.isError).toBe(true);
    }
    expect(result).toEqual(original);
    expect(guard.before(call())?.result.errorCode).toBe('TOOL_RETRY_BACKOFF');
  });

  it('preserves coded but unidentifiable results without evaluating unsafe failure details', () => {
    const guard = new ToolLoopGuard();
    const data = Object.defineProperty({}, 'ok', {
      enumerable: true,
      get() {
        throw new Error('unreadable result');
      },
    });
    const result = { content: 'unreadable result', errorCode: 'INVALID', data };
    expect(guard.after(call(), result).result).toBe(result);
    expect(guard.before(call())).toBeUndefined();
  });

  it('does not treat successful polling or the first observation as changed state', () => {
    const guard = new ToolLoopGuard();
    repeat(guard);
    const read = call({}, 'Read');
    for (let i = 0; i < 5; i++) {
      expect(guard.before(read)).toBeUndefined();
      guard.after(read, { content: 'v1' });
      expect(guard.before(call())).toBeDefined();
    }
    guard.after(read, { content: 'v2' });
    expect(guard.before(call())).toBeUndefined();
    guard.after(call(), failure);
    expect(guard.before(call())).toBeUndefined();
  });

  it('allows a timed probe, clears recovered calls, and expires old evidence', () => {
    let now = 1000;
    const guard = new ToolLoopGuard(() => now);
    repeat(guard);
    expect(guard.before(call())?.diagnostic?.retryAt).toBe(31000);
    now = 31000;
    expect(guard.before(call())).toBeUndefined();
    expect(guard.after(call(), failure).diagnostic?.failures).toBe(4);
    now += 30000;
    guard.after(call(), { content: 'recovered' });
    expect(guard.before(call())).toBeUndefined();
    repeat(guard);
    now += 300000;
    expect(guard.before(call())).toBeUndefined();
    expect(guard.after(call(), failure).diagnostic).toBeUndefined();
  });

  it('bounds retained identities and bypasses unidentifiable values', () => {
    const guard = new ToolLoopGuard();
    repeat(guard);
    for (let i = 0; i < 128; i++) guard.after(call({ i }), failure);
    expect(guard.before(call())).toBeUndefined();
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    for (const input of [
      cyclic,
      { huge: 'x'.repeat(300000) },
      { value: BigInt(3) },
      { date: new Date() },
      new Array(1),
    ]) {
      repeat(guard, call(input));
      expect(guard.before(call(input))).toBeUndefined();
    }
  });

  it('emits only run-scoped fingerprints and preserves full errors outside model projection', () => {
    const one = new ToolLoopGuard();
    const two = new ToolLoopGuard();
    const request = call({ secret: 'private-value' });
    const error = { ...failure, content: 'x'.repeat(10000) };
    for (let i = 0; i < 2; i++) {
      one.after(request, error);
      two.after(request, error);
    }
    const decision = one.after(request, error);
    const second = two.after(request, error);
    expect(decision.result.content).toBe(error.content);
    expect(decision.result.fullResult).toBe(error.content);
    expect(decision.result.modelVisibleContent!.length).toBeLessThan(1200);
    expect(JSON.stringify(decision.diagnostic)).not.toContain('private-value');
    expect(decision.diagnostic!.inputFingerprint).not.toBe(second.diagnostic!.inputFingerprint);
  });
});

it('Claude defers the fourth identical failure, runs a repair and resets on a new user run', async () => {
  let step = 0;
  const dispatched: number[] = [];
  const model = new ScriptedBrowserModel(async () => {
    step++;
    const revision = step === 5 ? 2 : 1;
    return browserStreamEvents(
      step === 6 || step === 8
        ? [
            { type: 'text_delta', text: 'Finished turn' },
            { type: 'message_stop', stopReason: 'end_turn' },
          ]
        : [
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: `call-${step}`,
              name: 'Edit',
              inputDelta: JSON.stringify({ revision }),
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ],
    );
  });
  const trace: unknown[] = [];
  const runtime = new ClaudeCodeRuntime({
    adapters: {
      model,
      storage: createMemoryStorageAdapter(),
      workspace: createMemoryWorkspaceAdapter(),
      permissions: browserAutoPermission(),
      trace: {
        emit: (event) => {
          trace.push(event);
        },
      },
    },
    maxTurns: 10,
    context: { toolResultBudget: { maxModelChars: 1500 } },
    toolRegistry: {
      createTools: () => [
        {
          name: 'Edit',
          description: 'Test edit',
          inputSchema: { type: 'object' },
          async *execute(input) {
            yield* [];
            const revision = (input as { revision: number }).revision;
            dispatched.push(revision);
            return revision === 2
              ? { content: 'repaired' }
              : { ...failure, content: 'long-error '.repeat(1000) };
          },
        },
      ],
    },
  });
  const session = await runtime.createSession({ cwd: '/workspace' });
  try {
    const events = await collectBrowserEvents(session.send('Run and repair'));
    expect(dispatched).toEqual([1, 1, 1, 2]);
    expect(
      events.some(
        (event) => event.type === 'tool_result' && event.errorCode === 'TOOL_RETRY_BACKOFF',
      ),
    ).toBe(true);
    const third = model.requests[3]!.messages.find(
      (message) => message.role === 'tool' && message.toolCallId === 'call-3',
    )!;
    expect(third.content).toContain('Repeated tool failure detected');
    expect(String(third.content).length).toBeLessThan(1200);
    expect(JSON.stringify(trace)).toContain('tool.loop.deferred');
    expect(trace).toContainEqual(
      expect.objectContaining({
        name: 'tool.execution.failed',
        data: expect.objectContaining({ errorCode: 'TOOL_RETRY_BACKOFF', executed: false }),
      }),
    );
    await collectBrowserEvents(session.send('Conditions changed; retry'));
    expect(dispatched).toEqual([1, 1, 1, 2, 1]);
  } finally {
    await runtime.dispose();
  }
});
