import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryStorageAdapter,
  createToolPool,
  type AgentStreamEvent,
  type BatchProgress,
  type RuntimeTool,
} from '@local/claude-code-agent-runtime/browser';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from '../../../vendor/claude-lib/test/browserHarness.ts';
import { ontologyIntentNormalizer } from '../../../vendor/claude-lib/packages/locode-mcp/src/ontologyVerification.ts';
import { createPiAgentRuntime } from '../src/index.ts';

const target = 'model.ontology.json';
const sessionId = 'pi-ontology-intent';
const checkpointKey = `batch-progress-${sessionId}`;
const valuePointer = '/definition/objects/0/properties/0/constraints/0/value';
type ModelEvent = Parameters<typeof browserStreamEvents>[0][number];

// Small isolated authoring intent; no acceptance business data or backend requests.
function definition(value = 0) {
  return {
    ontologyId: 'pi-intent-fixture',
    version: { number: 2, baseVersion: 1, state: 'draft', contentHash: 'business-hash' },
    objects: [
      { id: 'request', properties: [{ id: 'amount', constraints: [{ rule: 'gt', value }] }] },
    ],
    'x-design-review': { status: 'approved', reviewId: 'isolated-review' },
    'x-business-note': 'keep-business-fields',
  };
}

const call = (name: string, input: unknown): ModelEvent[] => [
  { type: 'message_start', messageId: name },
  {
    type: 'tool_use_delta',
    index: 0,
    toolUseId: `fixture-${name}`,
    name,
    inputDelta: JSON.stringify(input),
  },
  { type: 'message_stop', stopReason: 'tool_calls' },
];
const done = (): ModelEvent[] => [
  { type: 'text_delta', text: 'Isolated fixture complete' },
  { type: 'message_stop', stopReason: 'stop' },
];
const interrupted = (): ModelEvent[] => [
  { type: 'error', error: new Error('End isolated fixture') },
];
const register = (targets = [target]) =>
  call('TodoWrite', {
    batch: { id: 'intent-batch', objective: 'Verify isolated intent', targets },
  });
const verify = (value = 0) =>
  call('TodoWrite', {
    updates: [
      { path: target, status: 'verify', checks: [{ pointer: valuePointer, equals: value }] },
    ],
  });

function oldBatch(expected: unknown, value = 0): BatchProgress {
  return {
    id: 'old-intent-batch',
    objective: 'Keep frozen authoring intent',
    scopes: [
      { id: 'old-intent-batch', objective: 'Keep frozen authoring intent', targets: [target] },
    ],
    items: [
      {
        path: target,
        status: 'in_progress',
        reviewed: true,
        expected,
        checks: [{ pointer: valuePointer, equals: value }],
        verification: {
          saved: false,
          valid: true,
          checksPassed: false,
          readback: 'mismatch',
          checkedAt: 1,
          fingerprint: 'prior-fingerprint',
          details: ['Earlier flat-wrapper mismatch'],
        },
      },
    ],
  };
}

async function fixture(
  options: {
    initial?: Record<string, string>;
    intended?: Record<string, unknown>;
    batch?: BatchProgress;
    deferLoading?: boolean;
    normalizationFailure?: boolean;
    persistFailure?: boolean;
  } = {},
) {
  const baseWorkspace = createMemoryWorkspaceAdapter(options.initial);
  const baseStorage = createMemoryStorageAdapter();
  const order: string[] = [];
  const writes: Array<{ path: string; frozen: unknown }> = [];
  let normalizationCalls = 0;
  let savedReads = 0;
  let persistFailures = 0;
  const storage = {
    ...baseStorage,
    async writeAgentMetadata(...args: Parameters<typeof baseStorage.writeAgentMetadata>) {
      const batch = args[1].batch as BatchProgress | undefined;
      if (args[0] === checkpointKey && batch?.items.some((item) => item.expected !== undefined)) {
        order.push('persist-intent');
        if (options.persistFailure) {
          persistFailures += 1;
          throw new Error('Fixture durable checkpoint unavailable');
        }
      }
      return await baseStorage.writeAgentMetadata(...args);
    },
  };
  const ledger = async () =>
    (await baseStorage.readAgentMetadata(checkpointKey))?.batch as BatchProgress | undefined;
  const workspace = {
    ...baseWorkspace,
    async writeTextAtomic(...args: Parameters<typeof baseWorkspace.writeTextAtomic>) {
      const batch = await ledger();
      const item = batch?.items.find((row) => `/workspace/${row.path}` === args[0]);
      writes.push({ path: args[0], frozen: structuredClone(item?.expected) });
      order.push('workspace-write');
      return await baseWorkspace.writeTextAtomic(...args);
    },
  };
  // This independent blueprint is supplied by the test author, never derived from a saved read.
  const intended = options.intended ?? { [target]: definition() };
  const intendedProjection = (path: string) =>
    path.endsWith('.ontology.json')
      ? ontologyIntentNormalizer.normalize(intended[path])
      : structuredClone(intended[path]);
  const verifier: RuntimeTool = {
    name: 'SavedFixtureReader',
    description: 'Offline wrapped saved-content verifier',
    inputSchema: { type: 'object' },
    effects: { workspace: 'read' },
    deferLoading: options.deferLoading,
    taskVerification: {
      supports: (path) => Object.hasOwn(intended, path),
      intentNormalizer: {
        id: ontologyIntentNormalizer.id,
        normalize(intent, path) {
          normalizationCalls += 1;
          if (options.normalizationFailure) throw new Error('Fixture projection rejected');
          return path.endsWith('.ontology.json')
            ? ontologyIntentNormalizer.normalize(intent)
            : intent;
        },
      },
      async prepare() {
        throw new Error('This fixture must not recapture intent from saved content');
      },
      async read(path) {
        savedReads += 1;
        const saved = await workspace.readTextWithMetadata(path);
        if (!saved.exists) throw new Error('Saved fixture is absent');
        const content = path.endsWith('.md') ? saved.content : JSON.parse(saved.content);
        if (!path.endsWith('.ontology.json'))
          return { expected: intendedProjection(path), actual: content, valid: true, details: [] };
        // Emulate only backend-managed fields, with actual readback retaining business content.
        content.version.number = 20;
        content.version.baseVersion = 19;
        content.version.state = 'draft';
        delete content['x-design-review'];
        return {
          expected: intendedProjection(path),
          actual: {
            definition: content,
            revisions: { '': 20 },
            mergedContentSha256: 'isolated-readback-hash',
            diagnostics: [],
          },
          identity: {
            fileId: 'isolated-native-id',
            fileType: 'ontology',
            moduleId: 'fixture-module',
          },
          valid: true,
          details: ['Offline draft readback only'],
        };
      },
    },
    // eslint-disable-next-line require-yield -- The adapter requires an AsyncGenerator; this host-only stub emits no events.
    async *execute() {
      return { content: 'Host-only fixture reader' };
    },
  };
  if (options.batch)
    await baseStorage.writeAgentMetadata(
      checkpointKey,
      { version: 1, batch: options.batch },
      sessionId,
    );
  async function run(script: ModelEvent[][], childScript?: ModelEvent[][]) {
    let index = 0;
    let childIndex = 0;
    const model = new ScriptedBrowserModel(async (request) =>
      browserStreamEvents(
        request.metadata?.subagent === true
          ? (childScript?.[childIndex++] ?? done())
          : (script[index++] ?? interrupted()),
      ),
    );
    const runtime = await createPiAgentRuntime({
      adapters: { model, workspace, storage, permissions: browserAutoPermission() },
      toolRegistry: { createTools: (context) => [...createToolPool(context), verifier] },
      subagents: { enabled: Boolean(childScript) },
      maxTurns: 10,
    });
    const session = await runtime.createSession({ cwd: workspace.cwd(), sessionId, resume: true });
    let events: AgentStreamEvent[] = [];
    let error: unknown;
    try {
      events = await collectBrowserEvents(session.send('Run isolated Pi intent fixture'));
    } catch (caught) {
      error = caught;
    } finally {
      await runtime.dispose();
    }
    return { events, error, model, batch: await ledger(), childRequests: childIndex };
  }
  return {
    run,
    workspace,
    ledger,
    writes,
    order,
    counts: () => ({ normalizationCalls, savedReads, persistFailures }),
  };
}

for (const operation of ['Write', 'Edit'] as const)
  test(`Pi freezes real ${operation} before atomic write and verifies wrapped ontology`, async () => {
    const initial = definition();
    const intended = definition(operation === 'Edit' ? 1 : 0);
    const f = await fixture({
      initial: operation === 'Edit' ? { [target]: JSON.stringify(initial, null, 2) } : undefined,
      intended: { [target]: intended },
    });
    const steps =
      operation === 'Write'
        ? [call('Write', { file_path: target, content: JSON.stringify(intended) })]
        : [
            call('Read', { file_path: target }),
            call('Edit', { file_path: target, old_string: '"value": 0', new_string: '"value": 1' }),
          ];
    const { events, batch } = await f.run([
      register(),
      ...steps,
      verify(operation === 'Edit' ? 1 : 0),
      done(),
    ]);
    assert.equal(f.writes.length, 1);
    assert.deepEqual(f.writes[0]!.frozen, ontologyIntentNormalizer.normalize(intended));
    assert(f.order.indexOf('persist-intent') < f.order.indexOf('workspace-write'));
    assert(
      events.some(
        (event) =>
          event.type === (operation === 'Write' ? 'file_write_applied' : 'file_edit_applied'),
      ),
    );
    assert.equal(batch?.items[0]!.status, 'completed');
    assert.equal(batch?.items[0]!.verification?.readback, 'matched');
    assert.deepEqual(batch?.items[0]!.expected, ontologyIntentNormalizer.normalize(intended));
    assert.equal(batch?.items[0]!.intentNormalizations, undefined);
  });

test('Pi uses a deferred pure normalizer before Write without ToolSearch activation', async () => {
  const intended = definition();
  const f = await fixture({ deferLoading: true });
  const { events, model, batch } = await f.run([
    register(),
    call('Write', { file_path: target, content: JSON.stringify(intended) }),
    verify(),
    done(),
  ]);
  assert(
    model.requests.every(
      (request) => !request.tools.some((tool) => tool.name === 'SavedFixtureReader'),
    ),
  );
  assert(
    !events.some((event) => event.type === 'tool_use_start' && event.toolName === 'ToolSearch'),
  );
  assert.deepEqual(f.writes[0]!.frozen, ontologyIntentNormalizer.normalize(intended));
  assert.equal(batch?.items[0]!.intentNormalizations, undefined);
  assert.equal(batch?.items[0]!.status, 'completed');
});

for (const changed of [false, true])
  test(`Pi preserves legacy intent and normalization audit (business changed: ${changed})`, async () => {
    const original = definition();
    const current = definition(changed ? 1 : 0);
    const f = await fixture({
      initial: { [target]: JSON.stringify(current) },
      intended: { [target]: current },
      batch: oldBatch(original, changed ? 1 : 0),
    });
    const { batch } = await f.run([verify(changed ? 1 : 0), interrupted()]);
    const item = batch!.items[0]!;
    assert.deepEqual(item.expected, ontologyIntentNormalizer.normalize(original));
    assert.equal(item.intentNormalizations?.length, 1);
    assert.deepEqual(item.intentNormalizations![0]!.previous, original);
    assert.deepEqual(item.intentNormalizations![0]!.normalized, item.expected);
    assert.equal(item.intentNormalizations![0]!.normalizerId, ontologyIntentNormalizer.id);
    assert.equal(item.intentNormalizations![0]!.priorFingerprint, 'prior-fingerprint');
    assert.equal(item.verification?.checksPassed, true);
    assert.equal(item.verification?.readback, changed ? 'mismatch' : 'matched');
    assert.equal(item.status, changed ? 'in_progress' : 'completed');
    if (changed)
      assert(item.verification!.details.includes(`Saved content differs at ${valuePointer}`));
    assert.deepEqual(f.writes, []);
  });

for (const operation of ['Write', 'Edit'] as const)
  for (const failure of ['normalizer', 'persist'] as const)
    test(`Pi ${failure} failure prevents real ${operation} workspace mutation`, async () => {
      const originalText = JSON.stringify(definition(), null, 2);
      const f = await fixture({
        initial: { [target]: originalText },
        normalizationFailure: failure === 'normalizer',
        persistFailure: failure === 'persist',
      });
      const mutation =
        operation === 'Write'
          ? { file_path: target, content: JSON.stringify(definition(1)) }
          : { file_path: target, old_string: '"value": 0', new_string: '"value": 1' };
      const { events, error } = await f.run([
        register(),
        call('Read', { file_path: target }),
        call(operation, mutation),
        interrupted(),
      ]);
      assert.deepEqual(f.writes, []);
      assert.equal((await f.workspace.readTextWithMetadata(target)).content, originalText);
      assert(
        !events.some(
          (event) => event.type === 'file_write_applied' || event.type === 'file_edit_applied',
        ),
      );
      assert(f.counts().normalizationCalls > 0);
      if (failure === 'persist') assert(f.counts().persistFailures > 0);
      assert(
        error ||
          events.some(
            (event) => (event.type === 'tool_result' || event.type === 'result') && event.isError,
          ),
      );
      assert.equal((await f.ledger())?.items[0]!.expected, undefined);
    });

test('Pi freezes ordinary JSON as an object and JSON-looking Markdown as complete text', async () => {
  const jsonPath = 'ordinary.api.json';
  const markdownPath = 'notes.md';
  const json = { enabled: false, nested: { limit: 3 } };
  const markdown = '{"enabled":false}\n';
  const f = await fixture({ intended: { [jsonPath]: json, [markdownPath]: markdown } });
  const { batch } = await f.run([
    register([jsonPath, markdownPath]),
    call('Write', { file_path: jsonPath, content: JSON.stringify(json) }),
    call('Write', { file_path: markdownPath, content: markdown }),
    call('TodoWrite', {
      updates: [
        { path: jsonPath, status: 'verify', checks: [{ pointer: '/nested/limit', equals: 3 }] },
        { path: markdownPath, status: 'verify', checks: [{ pointer: '', equals: markdown }] },
      ],
    }),
    done(),
  ]);
  assert.deepEqual(
    f.writes.map((write) => write.frozen),
    [json, markdown],
  );
  assert.deepEqual(
    batch?.items.map((item) => item.expected),
    [json, markdown],
  );
  assert.deepEqual(
    batch?.items.map((item) => item.status),
    ['completed', 'completed'],
  );
});

test('Pi scoped child Write leaves the root ledger frozen intent and denominator untouched', async () => {
  const f = await fixture();
  const { events, batch, childRequests } = await f.run(
    [
      register(),
      call('Agent', {
        subagent_type: 'implement',
        description: 'write isolated child model',
        prompt: `Create ${target}.`,
        access: 'write',
        write_scopes: [target],
        maxTurns: 3,
      }),
      interrupted(),
    ],
    [call('Write', { file_path: target, content: JSON.stringify(definition()) }), done()],
  );
  assert(childRequests > 0);
  assert.equal(f.writes.length, 1);
  assert.equal(f.writes[0]!.frozen, undefined);
  assert.equal(f.counts().normalizationCalls, 0);
  assert.equal(f.counts().savedReads, 0);
  assert(
    events.some(
      (event) => event.type === 'subagent_event' && event.event.type === 'file_write_applied',
    ),
  );
  assert.deepEqual(batch?.scopes[0]!.targets, [target]);
  assert.equal(batch?.items.length, 1);
  assert.equal(batch?.items[0]!.expected, undefined);
  assert.equal(batch?.items[0]!.intentNormalizations, undefined);
  assert.equal(batch?.items[0]!.status, 'pending');
});
