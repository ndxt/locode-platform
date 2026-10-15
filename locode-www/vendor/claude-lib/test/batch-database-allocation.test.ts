import { expect, it } from 'vitest';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
import { allocateDatabasePlanningTargets } from '../packages/core/src/runtime/batchDatabaseAllocation.js';
import {
  persistBatch,
  restoreBatch,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import type { ToolExecutionContext } from '../packages/core/src/tools/types.js';
import { admitRuntimeToolCall } from '../packages/core/src/tools/toolInputAdmission.js';
import { executeToolCall } from '../packages/core/src/vendor/claude-code-core/toolExecution.js';
import type { RuntimeContainer } from '../packages/core/src/runtime/RuntimeContainer.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';

const workspace = '/workspace/T02.db.json';
const source = '/workspace/requirements.md';
const uri = (layer: string, id: string) => `locode-db://${layer}/db/${id}`;
const planned = ['draft', 'metadata', 'physical'].map((layer) => uri(layer, 'pending'));
const native = [uri('draft', 'draft-1'), uri('metadata', 'meta-1'), uri('physical', 'meta-1')];
const input = {
  workspaceTarget: workspace,
  resourceId: 'db',
  draftTableId: 'draft-1',
  metadataTableId: 'meta-1',
  tableName: 'AI_TABLE',
  reason: 'Actual IDs returned by the native DB create/publish and independently read.',
};

function fixture() {
  const batch: BatchProgress = {
    id: 'all',
    objective: 'Retain all business obligations',
    scopes: [
      {
        id: 'all',
        objective: 'Retain all business obligations',
        targets: [source, workspace, ...planned, 'resource://downstream', 'resource://unrelated'],
      },
      { id: 'table-phase', objective: 'T02 all three layers', targets: [workspace] },
    ],
    requirements: {
      source,
      sourceFingerprint: 'source-v7',
      knownIds: ['R03'],
      rows: [
        {
          id: 'R03',
          criterion: 'All physical fields and three-layer equivalence remain mandatory.',
          checks: [],
          revision: 'r3',
        },
      ],
    },
    items: [
      {
        path: source,
        status: 'completed',
        reviewed: true,
        checks: [],
        verification: {
          saved: true,
          valid: true,
          checksPassed: true,
          readback: 'matched',
          fingerprint: 'source-v7',
          checkedAt: 1,
          details: [],
        },
      },
      {
        path: workspace,
        status: 'blocked',
        checks: [{ pointer: '/columns/0/columnName', equals: 'id' }],
        dependencies: [source],
        blocker: 'No saved-artifact verifier',
        verification: {
          saved: false,
          valid: false,
          checksPassed: false,
          readback: 'unknown',
          unavailable: true,
          checkedAt: 2,
          details: ['No verifier'],
        },
      },
      {
        path: planned[0]!,
        status: 'pending',
        checks: [{ pointer: '/columns', equals: [{ columnName: 'id', fieldType: 'int' }] }],
        dependencies: [source],
      },
      {
        path: planned[1]!,
        status: 'pending',
        checks: [{ pointer: '/relations', equals: [] }],
        dependencies: [planned[0]!],
      },
      {
        path: planned[2]!,
        status: 'pending',
        checks: [{ pointer: '/columns', equals: [{ columnName: 'id', fieldType: 'INTEGER' }] }],
        dependencies: [planned[1]!],
      },
      {
        path: 'resource://downstream',
        status: 'in_progress',
        checks: [
          {
            pointer: '/tableId',
            equalsFrom: { target: planned[1]!, pointer: '/tableId', source: 'identity' },
          },
        ],
        dependencies: [workspace, planned[1]!],
        reviewed: true,
      },
      {
        path: 'resource://unrelated',
        status: 'completed',
        reviewed: true,
        checks: [],
        verification: {
          saved: true,
          valid: true,
          checksPassed: true,
          readback: 'matched',
          fingerprint: 'independent',
          checkedAt: 3,
          details: [],
        },
      },
    ],
  };
  const calls: string[] = [];
  const reader = async (path: string) => {
    calls.push(path);
    const layer = path === native[0] ? 'draft' : 'metadata';
    const identity = { resourceId: 'db', tableId: layer === 'draft' ? 'draft-1' : 'meta-1', layer };
    return {
      identity,
      actual: {
        ...identity,
        target: path,
        tableName: 'AI_TABLE',
        columns: [{ columnName: 'not-the-expected-field' }],
      },
    };
  };
  const signal = new AbortController();
  let state = {
    batchProgress: batch,
    todos: [{ content: 'Keep original todo', status: 'pending' }],
  };
  let reads = reader;
  const context = {
    services: {
      abortSignal: signal.signal,
      readBatchResource: (path: string) => reads(path),
      appState: {
        get: () => state,
        set: (next: typeof state | ((previous: typeof state) => typeof state)) => {
          state = typeof next === 'function' ? next(state) : next;
        },
      },
    },
  } as unknown as ToolExecutionContext;
  const execute = async (args = input) => {
    const generator = createTodoWriteTool().execute({ allocateDatabase: args }, context);
    let next = await generator.next();
    while (!next.done) next = await generator.next();
    return next.value;
  };
  return {
    batch,
    calls,
    reader,
    signal,
    context,
    execute,
    get state() {
      return state;
    },
    setReader: (value: typeof reader) => {
      reads = value;
    },
  };
}

it.each(['shared-table-scopes', 'aggregate-only-scope', 'narrower-scope-does-not-override'])(
  'rejects ambiguous multi-table pending ownership in %s before any native read',
  async (mode) => {
    const f = fixture();
    const other = '/workspace/OTHER_TABLE.db.json';
    f.batch.items.push({ path: other, status: 'pending', checks: [] });
    if (mode === 'shared-table-scopes') {
      f.batch.scopes[1]!.targets.push(...planned);
      f.batch.scopes.push({
        id: 'other-table',
        objective: 'Separate table',
        targets: [other, ...planned],
      });
    } else f.batch.scopes[0]!.targets.push(other);
    if (mode === 'narrower-scope-does-not-override') f.batch.scopes[1]!.targets.push(...planned);
    const before = structuredClone(f.state);
    const result = await f.execute();
    expect(result.isError).toBe(true);
    expect(result.errorCode).toBe('DATABASE_PLANNING_ALLOCATION_REJECTED');
    expect(result.content).toMatch(/ambiguous aggregate ownership/);
    expect(f.calls).toEqual([]);
    expect(f.state).toEqual(before);
  },
);

it('keeps independently scoped plans for another resource unchanged during a single-table allocation', async () => {
  const f = fixture();
  const other = '/workspace/OTHER_TABLE.db.json';
  const otherPending = ['draft', 'metadata', 'physical'].map(
    (layer) => `locode-db://${layer}/other-db/pending`,
  );
  const otherItems = [other, ...otherPending].map((path) => ({
    path,
    status: 'pending' as const,
    checks: [],
  }));
  const otherScope = {
    id: 'other-table',
    objective: 'Separate resource',
    targets: [other, ...otherPending],
  };
  f.batch.items.push(...structuredClone(otherItems));
  f.batch.scopes[1]!.targets.push(...planned);
  f.batch.scopes.push(structuredClone(otherScope));
  const result = await f.execute();
  expect(result.isError).not.toBe(true);
  expect(f.calls).toEqual([native[0], native[1], native[0], native[1]]);
  expect(f.state.batchProgress.scopes.find((scope) => scope.id === otherScope.id)).toEqual(
    otherScope,
  );
  expect(
    f.state.batchProgress.items.filter((item) => otherScope.targets.includes(item.path)),
  ).toEqual(otherItems);
  expect(f.state.batchProgress.databaseAllocations!.at(-1)!.completionAssigned).toBe(false);
});

it('atomically allocates four pure plans to three host-confirmed layers without weakening scope', async () => {
  const f = fixture();
  const before = structuredClone(f.batch);
  const result = await f.execute();
  expect(result.isError).not.toBe(true);
  expect(f.calls).toEqual([native[0], native[1], native[0], native[1]]);
  const after = f.state.batchProgress;
  expect(after.items.length).toBe(before.items.length - 1);
  expect(after.scopes[1]!.targets).toEqual(native);
  expect(after.scopes[0]!.targets).toEqual([
    source,
    ...native,
    'resource://downstream',
    'resource://unrelated',
  ]);
  expect(after.requirements).toEqual(before.requirements);
  expect(after.items.find((i) => i.path === 'resource://unrelated')).toEqual(
    before.items.find((i) => i.path === 'resource://unrelated'),
  );
  expect(after.items.find((i) => i.path === source)).toEqual(
    before.items.find((i) => i.path === source),
  );
  expect(after.items.find((i) => i.path === 'resource://downstream')?.dependencies).toEqual(native);
  expect(
    after.items.find((i) => i.path === 'resource://downstream')?.checks[0]?.equalsFrom?.target,
  ).toBe(native[1]);
  const migrated = after.items.filter((i) => native.includes(i.path));
  expect(migrated).toHaveLength(3);
  expect(
    migrated.every(
      (i) =>
        i.status === 'pending' &&
        i.reviewed === false &&
        i.expected === undefined &&
        i.verification === undefined,
    ),
  ).toBe(true);
  expect(migrated[0]!.checks).toEqual([...before.items[1]!.checks, ...before.items[2]!.checks]);
  expect(migrated[1]!.dependencies).toEqual([native[0]]);
  expect(migrated[2]!.dependencies).toEqual([native[1]]);
  expect(after.settled).toBe(false);
  const audit = after.databaseAllocations![0]!;
  expect(audit.planningItems).toEqual(before.items.slice(1, 5));
  expect(audit.coverage[0]!.nativeTargets).toEqual(native);
  expect(audit.completionAssigned).toBe(false);
  expect(audit.beforeFingerprint).toMatch(/^[a-f0-9]{64}$/);
  expect(audit.afterFingerprint).not.toBe(audit.beforeFingerprint);
  expect(audit.scopesBefore).toEqual(before.scopes);
  const storage = createMemoryStorageAdapter();
  await persistBatch(storage, 'fixture', after);
  expect(await restoreBatch(storage, 'fixture')).toEqual(JSON.parse(JSON.stringify(after)));
});

it.each(['lower', 'upper'] as const)(
  'confirms database-declared %s table folding without capturing structure as intent',
  async (rule) => {
    const f = fixture();
    const logicalName = rule === 'lower' ? 'AI_TABLE' : 'ai_table';
    const nativeName = rule === 'lower' ? 'ai_table' : 'AI_TABLE';
    const before = structuredClone(f.batch);
    f.setReader(async (path) => {
      const value = await f.reader(path);
      const layer = path === native[0] ? 'draft' : path === native[1] ? 'metadata' : 'physical';
      const identity = { ...value.identity, layer };
      return {
        identity,
        actual: {
          ...value.actual,
          ...identity,
          tableName: layer === 'draft' ? logicalName : nativeName,
          ...(layer === 'physical'
            ? {
                physicalIdentity: {
                  requestedTableName: nativeName,
                  tableName: nativeName,
                  unquotedIdentifierCase: rule,
                  identityResolution: 'exact',
                },
              }
            : {}),
        },
      };
    });
    const result = await f.execute({ ...input, tableName: logicalName });
    expect(result.isError).not.toBe(true);
    expect(f.calls).toEqual([...native, ...native]);
    const audit = f.state.batchProgress.databaseAllocations![0]!;
    expect(audit.nativeReads.map((read) => read.tableName)).toEqual([
      logicalName,
      nativeName,
      nativeName,
    ]);
    expect(audit.nativeReads[2]!.physicalIdentity?.unquotedIdentifierCase).toBe(rule);
    expect(f.state.batchProgress.requirements).toEqual(before.requirements);
    expect(f.state.batchProgress.items.filter((item) => native.includes(item.path))).toEqual(
      expect.arrayContaining([expect.objectContaining({ reviewed: false, status: 'pending' })]),
    );
    expect(
      f.state.batchProgress.items
        .filter((item) => native.includes(item.path))
        .every((item) => item.expected === undefined && item.verification === undefined),
    ).toBe(true);
  },
);

it.each([
  'missing-rule',
  'preserved-rule',
  'wrong-resolved',
  'wrong-requested',
  'wrong-id',
  'unstable',
])('rejects %s folding evidence and preserves the entire ledger', async (mode) => {
  const f = fixture();
  const before = structuredClone(f.state);
  let physicalReads = 0;
  f.setReader(async (path) => {
    const value = await f.reader(path);
    const layer = path === native[0] ? 'draft' : path === native[1] ? 'metadata' : 'physical';
    if (layer === 'physical') physicalReads++;
    const identity = { ...value.identity, layer };
    return {
      identity,
      actual: {
        ...value.actual,
        ...identity,
        ...(layer === 'physical' && mode === 'wrong-id' ? { tableId: 'other-meta' } : {}),
        tableName: layer === 'draft' ? 'AI_TABLE' : 'ai_table',
        ...(layer === 'physical'
          ? {
              physicalIdentity: {
                requestedTableName: mode === 'wrong-requested' ? 'another_table' : 'ai_table',
                tableName: mode === 'wrong-resolved' ? 'another_table' : 'ai_table',
                unquotedIdentifierCase:
                  mode === 'missing-rule'
                    ? undefined
                    : mode === 'preserved-rule' || (mode === 'unstable' && physicalReads === 2)
                      ? 'preserved'
                      : 'lower',
                identityResolution: 'exact',
              },
            }
          : {}),
      },
    };
  });
  expect((await f.execute()).isError).toBe(true);
  expect(f.state).toEqual(before);
});

it.each([
  'intent',
  'saved',
  'success',
  'identity',
  'external-blocker',
  'concern',
  'in-progress',
  'reviewed',
])('rejects a non-planning %s without reading or replacing ledger state', async (kind) => {
  const f = fixture();
  const item = f.batch.items[1]!;
  if (kind === 'intent') item.expected = { stillUnsaved: true };
  if (kind === 'saved') item.verification!.saved = true;
  if (kind === 'success')
    item.lastSuccessfulVerification = structuredClone(f.batch.items[0]!.verification);
  if (kind === 'identity') item.verification!.identity = { fileId: 'real-existing' };
  if (kind === 'external-blocker') item.verification!.unavailable = false;
  if (kind === 'concern') item.concern = 'Authoritative decision required';
  if (kind === 'in-progress') item.status = 'in_progress';
  if (kind === 'reviewed') item.reviewed = true;
  const before = structuredClone(f.state);
  expect((await f.execute()).isError).toBe(true);
  expect(f.state).toEqual(before);
  expect(f.calls).toEqual([]);
});

it.each(['resource', 'draft-id', 'metadata-id', 'table-name'])(
  'rejects a native %s mismatch without changing any target',
  async (kind) => {
    const f = fixture();
    const before = structuredClone(f.state);
    f.setReader(async (path) => {
      const read = await f.reader(path);
      if (kind === 'resource') read.identity.resourceId = 'another-db';
      if (kind === 'draft-id' && path === native[0]) read.identity.tableId = 'other-draft';
      if (kind === 'metadata-id' && path === native[1]) read.identity.tableId = 'other-meta';
      if (kind === 'table-name') read.actual.tableName = 'OTHER_TABLE';
      return read;
    });
    expect((await f.execute()).isError).toBe(true);
    expect(f.state).toEqual(before);
  },
);

it('rejects conflicting native identity, unmappable workspace predicates and ambiguous references', async () => {
  for (const mode of ['collision', 'predicate', 'reference']) {
    const f = fixture();
    if (mode === 'collision') {
      f.batch.items.push({
        path: native[0]!,
        status: 'pending',
        checks: [],
        expected: { resourceId: 'another-db' },
      });
      f.batch.scopes[0]!.targets.push(native[0]!);
    }
    if (mode === 'predicate')
      f.batch.items[1]!.checks.push({ pointer: '', contains: 'workspace file' });
    if (mode === 'reference') f.batch.items[5]!.checks[0]!.equalsFrom!.target = workspace;
    const before = structuredClone(f.state);
    expect((await f.execute()).isError).toBe(true);
    expect(f.state).toEqual(before);
    expect(f.calls).toEqual([]);
  }
});

it('merges proven existing native layers, retains intent and historical proof, then requires fresh verification', async () => {
  const f = fixture();
  const canonical: BatchProgress['items'] = native.map((path, index) => ({
    path,
    status: 'completed',
    reviewed: true,
    checks: [{ pointer: '/tableName', equals: 'AI_TABLE' }],
    dependencies: [source],
    expected: {
      resourceId: 'db',
      tableId: index ? 'meta-1' : 'draft-1',
      layer: ['draft', 'metadata', 'physical'][index],
      tableName: 'AI_TABLE',
    },
    checkRevisions: [
      {
        at: 10,
        reason: 'Prior audited correction',
        previous: { pointer: '/tableName', equals: 'OLD' },
        replacement: { pointer: '/tableName', equals: 'AI_TABLE' },
      },
    ],
    verification: {
      saved: true,
      valid: true,
      checksPassed: true,
      readback: 'matched',
      fingerprint: `old-native-${index}`,
      checkedAt: 10,
      details: ['Prior proof'],
      identity: {
        resourceId: 'db',
        tableId: index ? 'meta-1' : 'draft-1',
        layer: ['draft', 'metadata', 'physical'][index]!,
      },
    },
  }));
  f.batch.items.push(...structuredClone(canonical));
  f.batch.scopes[0]!.targets.push(...native);
  f.batch.requirements!.rows[0]!.checks = [
    { target: native[1]!, pointer: '/relations', equals: [] },
  ];
  const before = structuredClone(f.batch);
  expect((await f.execute()).isError).not.toBe(true);
  const after = f.state.batchProgress;
  expect(after.items.length).toBe(before.items.length - 4);
  expect(after.requirements).toEqual(before.requirements);
  for (const [index, previous] of canonical.entries()) {
    const merged = after.items.find((item) => item.path === previous.path)!;
    expect(merged.expected).toEqual(previous.expected);
    expect(merged.lastSuccessfulVerification).toEqual(previous.verification);
    expect(merged.checkRevisions).toEqual(previous.checkRevisions);
    expect(merged.status).toBe('pending');
    expect(merged.reviewed).toBe(false);
    expect(merged.verification).toBeUndefined();
    expect(merged.checks).toContainEqual(previous.checks[0]);
    expect(merged.checks).toContainEqual(before.items[index + 2]!.checks[0]);
  }
  expect(after.databaseAllocations![0]!.nativeItemsBefore).toEqual(canonical);
  expect(after.databaseAllocations![0]!.planningItems).toEqual(before.items.slice(1, 5));
});

it.each(['equal-conflict', 'ancestor-conflict', 'frozen-intent-conflict'])(
  'rejects %s rather than removing either acceptance obligation',
  async (mode) => {
    const f = fixture();
    const real: BatchProgress['items'][number] = {
      path: native[0]!,
      status: 'pending',
      checks: [],
    };
    if (mode === 'equal-conflict') real.checks = [{ pointer: '/columns', equals: [] }];
    if (mode === 'ancestor-conflict')
      real.checks = [{ pointer: '/columns/0/columnName', equals: 'other' }];
    if (mode === 'frozen-intent-conflict')
      real.expected = { columns: [{ columnName: 'different', fieldType: 'int' }] };
    f.batch.items.push(real);
    f.batch.scopes[0]!.targets.push(real.path);
    const before = structuredClone(f.state);
    expect((await f.execute()).isError).toBe(true);
    expect(f.state).toEqual(before);
  },
);

it('admits allocation as an exclusive public operation and rejects mixed or incomplete model inputs', () => {
  const tool = createTodoWriteTool();
  const call = (value: unknown) => ({ id: 'call', name: tool.name, input: value });
  expect(admitRuntimeToolCall(call({ allocateDatabase: input }), [tool]).input).toEqual({
    allocateDatabase: input,
  });
  for (const value of [
    { allocateDatabase: input, updates: [] },
    { allocateDatabase: input, checkpoint: { reason: 'Mixed' } },
    { allocateDatabase: { ...input, metadataTableId: undefined } },
    { allocateDatabase: { ...input, renameAnyTarget: true } },
  ])
    expect(() => admitRuntimeToolCall(call(value), [tool])).toThrow();
});

it('uses deferred host resource read contracts without executing tools or resolving native URIs as files', async () => {
  const f = fixture();
  const tool = createTodoWriteTool();
  const resourceVerifier = {
    name: 'DeferredDBRead',
    taskVerification: {
      targetKind: 'resource',
      supports: (path: string) => path.startsWith('locode-db://'),
      read: async (path: string) => ({
        ...(await f.reader(path)),
        expected: { hostOnly: true },
        valid: false,
        details: ['Identity evidence only'],
      }),
    },
    execute: async function* () {
      throw new Error('Deferred tool execution must not occur');
    },
  } as unknown as RuntimeTool;
  const fileVerifier = {
    name: 'File',
    taskVerification: {
      supports: () => true,
      read: async () => {
        throw new Error('File verification must not handle resource identity');
      },
    },
  } as unknown as RuntimeTool;
  const container = {
    sessionId: 'fixture',
    cwd: '/workspace',
    currentDirectory: '/workspace',
    metadata: {},
    abortController: f.signal,
    appState: f.context.services.appState,
    adapters: {
      workspace: {
        resolvePath: async () => {
          throw new Error('No filesystem resolution');
        },
      },
    },
  } as unknown as RuntimeContainer;
  const generator = executeToolCall({
    toolCall: { id: 'call', name: tool.name, input: { allocateDatabase: input } },
    tools: [tool],
    verificationTools: [fileVerifier, resourceVerifier],
    container,
    runSubagent: async function* () {
      return 'unused';
    },
  });
  let step = await generator.next();
  while (!step.done) step = await generator.next();
  expect(step.value.isError).not.toBe(true);
  expect(f.calls).toEqual([native[0], native[1], native[0], native[1]]);
  expect(
    f.state.batchProgress.items
      .filter((item) => native.includes(item.path))
      .every((item) => item.expected === undefined),
  ).toBe(true);
});

it('keeps authority unchanged and rejects source checks still naming a planning target', async () => {
  const f = fixture();
  f.batch.requirements!.rows[0]!.checks = [
    { target: planned[1]!, pointer: '/columns', equals: [] },
  ];
  const before = structuredClone(f.state);
  expect((await f.execute()).isError).toBe(true);
  expect(f.state).toEqual(before);
  expect(f.calls).toEqual([]);
});

it('rejects stale ledger CAS after host reads without overwriting the concurrent instruction', async () => {
  const f = fixture();
  let first = true;
  f.setReader(async (path) => {
    if (first) {
      first = false;
      f.state.batchProgress.items[1]!.checks.push({
        pointer: '/columns/0/mandatory',
        equals: true,
      });
    }
    return await f.reader(path);
  });
  const result = await f.execute();
  expect(result.isError).toBe(true);
  expect(result.content).toMatch(/ledger changed/i);
  expect(f.state.batchProgress.items[1]!.checks.at(-1)).toEqual({
    pointer: '/columns/0/mandatory',
    equals: true,
  });
  expect(f.state.batchProgress.databaseAllocations).toBeUndefined();
  expect(f.state.batchProgress.items.some((i) => i.path === workspace)).toBe(true);
});

it('preserves unrelated app-state changes and refuses aborted native reads or child agents', async () => {
  const f = fixture();
  f.setReader(async (path) => {
    f.state.todos = [{ content: 'Concurrent todo update', status: 'pending' }];
    return await f.reader(path);
  });
  expect((await f.execute()).isError).not.toBe(true);
  expect(f.state.todos[0]!.content).toBe('Concurrent todo update');
  const aborted = fixture();
  const before = structuredClone(aborted.state);
  aborted.setReader(async (path) => {
    aborted.signal.abort();
    return await aborted.reader(path);
  });
  expect((await aborted.execute()).isError).toBe(true);
  expect(aborted.state).toEqual(before);
  const child = fixture();
  child.context.agentId = 'child';
  expect((await child.execute()).isError).toBe(true);
  expect(child.calls).toEqual([]);
});

it('does not discard internal dependency obligations by forcing an invalid merged graph to pass', async () => {
  const f = fixture();
  f.batch.items[1]!.dependencies = planned;
  const before = structuredClone(f.state);
  expect((await f.execute()).isError).toBe(true);
  expect(f.state).toEqual(before);
});

it('preserves existing folded metadata intent and checks rather than rewriting them to the draft name', async () => {
  const f = fixture();
  const expected = {
    resourceId: 'db',
    tableId: 'meta-1',
    layer: 'metadata',
    tableName: 'ai_table',
  };
  const check = { pointer: '/tableName', equals: 'ai_table' };
  f.batch.items.push({ path: native[1]!, status: 'pending', expected, checks: [check] });
  f.batch.scopes[0]!.targets.push(native[1]!);
  f.setReader(async (path) => {
    const value = await f.reader(path);
    const layer = path === native[0] ? 'draft' : path === native[1] ? 'metadata' : 'physical';
    const identity = { ...value.identity, layer };
    return {
      identity,
      actual: {
        ...value.actual,
        ...identity,
        tableName: layer === 'draft' ? 'AI_TABLE' : 'ai_table',
        ...(layer === 'physical'
          ? {
              physicalIdentity: {
                requestedTableName: 'ai_table',
                tableName: 'ai_table',
                unquotedIdentifierCase: 'lower',
                identityResolution: 'exact',
              },
            }
          : {}),
      },
    };
  });
  expect((await f.execute()).isError).not.toBe(true);
  const item = f.state.batchProgress.items.find((item) => item.path === native[1])!;
  expect(item.expected).toEqual(expected);
  expect(item.checks).toContainEqual(check);
  expect(item.reviewed).toBe(false);
  expect(item.verification).toBeUndefined();
});

it('rejects fake pending identities and changed native rereads even in the isolated helper', async () => {
  const f = fixture();
  await expect(
    allocateDatabasePlanningTargets(
      f.batch,
      { ...input, draftTableId: 'pending' },
      f.reader,
      f.signal.signal,
    ),
  ).rejects.toThrow(/real database identities/);
  let calls = 0;
  await expect(
    allocateDatabasePlanningTargets(
      f.batch,
      input,
      async (path) => {
        const result = await f.reader(path);
        if (++calls === 3) result.actual.tableName = 'changed';
        return result;
      },
      f.signal.signal,
    ),
  ).rejects.toThrow(/Host readback/);
});
