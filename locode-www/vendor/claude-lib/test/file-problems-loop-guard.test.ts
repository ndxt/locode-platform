import { describe, expect, it } from 'vitest';
import { ToolLoopGuard } from '../packages/core/src/runtime/toolLoopGuard.js';
import { pageFileProblems } from '../../../packages/editor-ui/src/diagnostics/file-problems.js';

const name = 'mcp__locode_file__problems';
const tool = { effects: { workspace: 'read', external: 'read' } } as const;
const file = { id: 'api-one', path: '/one.api.json', type: 'api' };
const issue = { code: 'API_TARGET', level: 'warning', target: { path: '/nodes/0' } } as const;
const report = (navigation: number, overrides: Record<string, unknown> = {}) => ({
  ...pageFileProblems(
    file,
    {
      source: 'saved',
      report: { status: 'ready', revision: `read-${navigation}`, issues: [issue] },
    },
    { fileId: file.id },
    { scope: 'project-one', navigationVersion: navigation, opened: false, activated: false },
  ),
  ...overrides,
});
const call = (i: number) => ({ id: `read-${i}`, name, input: { path: file.path } });
const observe = (guard: ToolLoopGuard, i: number, data = report(i)) =>
  guard.after(call(i), { content: JSON.stringify(data), data }, tool);

describe('native file problems and loop progress', () => {
  it('bounds unchanged problems despite report/navigation/open state changes, retaining raw evidence', () => {
    const guard = new ToolLoopGuard();
    for (let i = 0; i < 13; i++) {
      const data = report(i, { opened: i % 2 === 0, activated: i % 2 === 1 });
      const before = structuredClone(data);
      const result = observe(guard, i, data).result;
      expect(result.data).toBe(data);
      expect(data).toEqual(before);
    }
    expect(guard.continuation()?.action).toBe('diagnose');
    for (let i = 13; i < 25; i++) observe(guard, i);
    expect(guard.continuation()?.action).toBe('stalled');
  });

  it('defers the sixth identical read even when the host report version changes', () => {
    const guard = new ToolLoopGuard();
    for (let i = 0; i < 5; i++) observe(guard, i);
    expect(guard.before(call(5), tool)?.result.errorCode).toBe('TOOL_READ_BACKOFF');
  });

  it('preserves nonempty page progress, including identical issues on different pages', () => {
    const guard = new ToolLoopGuard();
    for (let i = 0; i < 40; i++) {
      observe(guard, i, report(i, { total: 40, offset: i, hasMore: i < 39, complete: i === 39 }));
      expect(guard.continuation()).toBeUndefined();
    }
  });

  it('does not count changing empty-page offsets as progress', () => {
    const guard = new ToolLoopGuard();
    for (let i = 0; i < 13; i++)
      observe(
        guard,
        i,
        report(i, { issues: [], total: 50, offset: i, hasMore: true, complete: false }),
      );
    expect(guard.continuation()?.action).toBe('diagnose');
  });

  it('preserves real issue, status, source and target changes', () => {
    for (const change of [
      { issues: [], total: 0 },
      { status: 'incomplete', complete: false },
      { source: 'working' },
      { details: { contentVersion: 'changed-body' } },
      { file: { ...file, id: 'api-two', path: '/two.api.json' } },
    ]) {
      const guard = new ToolLoopGuard();
      for (let i = 0; i < 13; i++) observe(guard, i, report(0));
      expect(guard.continuation()?.action).toBe('diagnose');
      observe(guard, 13, report(13, change));
      expect(guard.continuation()).toBeUndefined();
    }
  });

  it('retains business fields inside issue details and unrelated tool outputs', () => {
    for (const toolName of [name, 'BusinessRead']) {
      const guard = new ToolLoopGuard();
      for (let i = 0; i < 30; i++) {
        const data = report(i, {
          issues: [{ ...issue, params: { reportVersion: `business-${i}` } }],
        });
        guard.after({ ...call(i), name: toolName }, { content: JSON.stringify(data), data }, tool);
        expect(guard.continuation()).toBeUndefined();
      }
    }
  });

  it('reports registered targets/dependencies and missing capabilities without changing permission or evidence', () => {
    const guard = new ToolLoopGuard();
    guard.observeTaskProgress({
      id: 'current',
      objective: 'finish current target',
      scopes: [{ id: 'current', objective: 'finish current target', targets: [file.path] }],
      items: [
        { path: file.path, dependencies: ['/upstream.db.json'], status: 'in_progress', checks: [] },
      ],
    });
    for (let i = 0; i < 13; i++) observe(guard, i, report(0));
    expect(guard.continuation()?.message).toContain('target=registered');
    const unavailable = {
      content: 'No host reader',
      isError: true,
      errorCode: 'FILE_PROBLEMS_UNAVAILABLE',
    };
    let result;
    for (let i = 0; i < 3; i++)
      result = guard.after({ ...call(i), input: { path: '/upstream.db.json' } }, unavailable, tool);
    expect(result?.diagnostic?.observation).toMatchObject({
      kind: 'failure',
      targetRelation: 'registered',
      errorCode: 'FILE_PROBLEMS_UNAVAILABLE',
    });
    expect(unavailable.content).toBe('No host reader');
    const unrelated = report(14, {
      file: { ...file, id: 'reference-api', path: '/reference.api.json' },
    });
    for (let i = 0; i < 13; i++) observe(guard, i, unrelated);
    expect(guard.continuation()?.message).toContain('target=not_registered');
  });
});

describe('passive per-run progress observations', () => {
  const readTool = { effects: { workspace: 'read' } } as const;
  const writeTool = {
    effects: {
      workspace: 'write',
      workspaceWriteTargets: (input: unknown) => [(input as { file_path: string }).file_path],
    },
  } as const;
  const context = { toolInvoked: true };
  const result = (data: unknown) => ({ content: JSON.stringify(data), data });

  it('does not infer a goal from Read, then correlates an exact operation target and trusted native ID without rewriting old counts', () => {
    const guard = new ToolLoopGuard();
    guard.after(
      { id: 'r0', name: 'Read', input: { file_path: 'reference.md' } },
      result({ filePath: 'reference.md' }),
      readTool,
      context,
    );
    expect(guard.getObservations().relation.unscoped).toBe(1);
    guard.recordWorkspaceEvent({
      type: 'file_edit_applied',
      toolUseId: 'w1',
      filePath: 'target[id].api.json',
      structuredPatch: [],
      userModified: false,
    });
    guard.after(
      { id: 'w1', name: 'Edit', input: { file_path: 'target[id].api.json' } },
      result({ filePath: 'target[id].api.json' }),
      writeTool,
      context,
    );
    guard.after(
      { id: 'r1', name: 'Read', input: { file_path: 'target[id].api.json' } },
      result({ filePath: 'target[id].api.json' }),
      readTool,
      context,
    );
    guard.after(
      { id: 'n1', name: 'NativeRead', input: { fileId: 'remote-one' } },
      result({ ref: { fileId: 'remote-one', path: 'target[id].api.json' } }),
      readTool,
      context,
    );
    guard.after(
      { id: 'n2', name: 'NativeRead', input: { fileId: 'remote-one' } },
      result({ value: 1 }),
      readTool,
      context,
    );
    const stats = guard.getObservations();
    expect(stats.relation).toEqual({ registered: 4, not_registered: 0, unknown: 0, unscoped: 1 });
    expect(stats.last?.targetSources).toEqual(['operation-target']);
    expect(stats.calls).toBe(5);
  });

  it('does not register directories, globs, preview-only calls or rejected write attempts as operation targets', () => {
    const guard = new ToolLoopGuard();
    guard.recordWorkspaceEvent({
      type: 'directory_create_applied',
      toolUseId: 'dir',
      path: 'directory',
      recursive: true,
    });
    guard.recordWorkspaceEvent({
      type: 'file_delete_applied',
      toolUseId: 'dir-delete',
      filePath: 'directory',
      isDirectory: true,
      recursive: true,
    });
    guard.recordWorkspaceEvent({
      type: 'file_move_applied',
      toolUseId: 'dir-move',
      sourcePath: 'directory',
      destinationPath: 'other-directory',
      sourceIsDirectory: true,
    });
    for (const path of ['directory', '*.api.json'])
      guard.after(
        { id: path, name: 'Write', input: { file_path: path } },
        result({ filePath: path }),
        writeTool,
        context,
      );
    guard.after(
      { id: 'preview', name: 'Write', input: { file_path: 'preview.api.json' } },
      result({}),
      { effects: { ...writeTool.effects, observationOnly: () => true } },
      context,
    );
    guard.after(
      { id: 'rejected', name: 'Write', input: { file_path: 'rejected.api.json' } },
      { content: 'bad input', isError: true, errorCode: 'TOOL_INPUT_SCHEMA_INVALID' },
      writeTool,
      { ...context, toolInvoked: false },
    );
    expect(guard.getObservations().relation.unscoped).toBe(4);
    expect(guard.getObservations().failures.parameter).toBe(1);
  });

  it('seeds only explicit context dependencies and never trusts a failure echo as a native ID alias', () => {
    const guard = new ToolLoopGuard();
    guard.declareObservationDependencies(['upstream.db.json']);
    guard.after(
      { id: 'r', name: 'Read', input: { file_path: 'upstream.db.json' } },
      result({ filePath: 'upstream.db.json' }),
      readTool,
      context,
    );
    expect(guard.getObservations().last?.targetSources).toEqual(['dependency']);
    guard.after(
      { id: 'bad', name: 'NativeRead', input: { fileId: 'untrusted-id' } },
      { ...result({ ref: { fileId: 'untrusted-id', path: 'upstream.db.json' } }), isError: true },
      readTool,
      context,
    );
    guard.after(
      { id: 'again', name: 'NativeRead', input: { fileId: 'untrusted-id' } },
      result({ value: 1 }),
      readTool,
      context,
    );
    expect(guard.getObservations().last?.targetRelation).toBe('unknown');
  });

  it('separates unchanged evidence, technical-only report changes, real pages and nonexecuted backoff while preserving raw data', () => {
    const guard = new ToolLoopGuard();
    const reports = [
      report(1),
      report(1),
      report(2),
      report(3, { offset: 1, issues: [{ ...issue, code: 'PAGE_TWO' }] }),
    ];
    for (let i = 0; i < reports.length; i++) {
      const original = structuredClone(reports[i]);
      guard.after(call(i), result(reports[i]), tool, context);
      expect(reports[i]).toEqual(original);
    }
    const stats = guard.getObservations();
    expect(stats.evidence).toMatchObject({ new: 2, repeated: 1, technicalOnly: 1, none: 0 });
    expect(stats.activity).toMatchObject({ read: 4, deferred: 0 });
    expect(stats.notInvoked).toBe(0);
    const backoff = new ToolLoopGuard();
    for (let i = 0; i < 5; i++) backoff.after(call(i), result(report(0)), tool);
    const deferred = backoff.before(call(5), tool);
    expect(deferred?.result.errorCode).toBe('TOOL_READ_BACKOFF');
    expect(backoff.getObservations()).toMatchObject({
      calls: 6,
      toolInvoked: 5,
      notInvoked: 1,
      activity: { read: 5, deferred: 1 },
      evidence: { none: 1 },
    });
    expect(deferred?.diagnostic?.observation).toEqual(backoff.getObservations().last);
    expect(stats.failures.unknown).toBe(0);
  });

  it('retains cumulative counters across progress and idle resets; only a new run starts empty', () => {
    const guard = new ToolLoopGuard();
    guard.after(call(0), result(report(0)), tool, context);
    guard.resetContinuation();
    guard.after(
      call(1),
      result(report(1, { issues: [{ ...issue, code: 'ACTUAL_CHANGE' }] })),
      tool,
    );
    expect(guard.getObservations().calls).toBe(2);
    const snapshot = guard.getObservations();
    snapshot.activity.read = 999;
    expect(guard.getObservations().activity.read).toBe(2);
    expect(new ToolLoopGuard().getObservations().calls).toBe(0);
  });

  it('uses structural failure evidence and leaves unknown causes and pending writes unclassified as unknown receipts', () => {
    const guard = new ToolLoopGuard();
    for (const [code, expected] of [
      ['FILE_PROBLEMS_UNAVAILABLE', 'capability'],
      ['FILE_PROBLEMS_INPUT_INVALID', 'parameter'],
      ['AGENT_WRITE_SCOPE_VIOLATION', 'permission'],
      ['FILE_PROBLEMS_NOT_FOUND', 'context'],
      ['FILE_PROBLEMS_READ_FAILED', 'source_read'],
      ['UNRECOGNIZED', 'unknown'],
    ] as const) {
      guard.after(
        { id: code, name, input: {} },
        { content: 'original', isError: true, errorCode: code },
        undefined,
        { toolInvoked: false },
      );
      expect(guard.getObservations().failures[expected]).toBe(1);
    }
    guard.after(
      { id: 'pending', name: 'Write', input: {} },
      result({
        persistence: { nativeSaved: false, operations: [{ state: 'pending', attempts: 0 }] },
      }),
      { effects: { workspace: 'write' } },
      context,
    );
    expect(guard.getObservations().failures.unknown_receipt).toBe(0);
  });
});

describe('observation source and unknown-receipt boundaries', () => {
  it('preserves a declared target over operation activity and performs no diagnostic filesystem calls', () => {
    const guard = new ToolLoopGuard();
    guard.observeTaskProgress({
      id: 'x',
      objective: 'work',
      scopes: [{ id: 'x', objective: 'work', targets: ['target.api.json'] }],
      items: [{ path: 'target.api.json', status: 'in_progress', checks: [] }],
    });
    guard.recordWorkspaceEvent({
      type: 'file_edit_applied',
      toolUseId: 'edit',
      filePath: 'target.api.json',
      structuredPatch: [],
      userModified: false,
    });
    guard.after(
      { id: 'read', name: 'Read', input: { file_path: 'target.api.json' } },
      { content: 'actual', data: { filePath: 'target.api.json' } },
      { effects: { workspace: 'read' } },
    );
    expect(guard.getObservations().last?.targetSources).toEqual(['declared-target']);
    expect(guard.getObservations().targetSources['operation-target']).toBe(0);
  });

  it('does not mistake a business unknown status or pending0 for an unknown write receipt', () => {
    const guard = new ToolLoopGuard();
    guard.after(
      { id: 'business', name: 'Read', input: {} },
      { content: 'business state', isError: true, data: { status: 'unknown' } },
      { effects: { workspace: 'read' } },
    );
    expect(guard.getObservations().failures.unknown).toBe(1);
    expect(guard.getObservations().failures.unknown_receipt).toBe(0);
    guard.after(
      { id: 'uncertain', name: 'Commit', input: {} },
      {
        content: 'original uncertain receipt',
        isError: true,
        data: {
          error: { outcome: 'unknown', operationId: 'original', recovery: 'read-before-retry' },
        },
      },
      { effects: { workspace: 'none', external: 'write' } },
    );
    expect(guard.getObservations().failures.unknown_receipt).toBe(1);
    expect(guard.continuation()).toBeUndefined();
  });
});

it('uses returned native identity instead of an ignored request path when establishing aliases', () => {
  const guard = new ToolLoopGuard();
  guard.declareObservationDependencies(['known.api.json']);
  guard.after(
    { id: 'conflict', name: 'NativeRead', input: { fileId: 'native-B', path: 'known.api.json' } },
    { content: 'actual B', data: { ref: { fileId: 'native-B', path: 'other.api.json' } } },
    { effects: { workspace: 'read' } },
  );
  expect(guard.getObservations().last?.targetRelation).toBe('not_registered');
  guard.after(
    { id: 'later', name: 'NativeRead', input: { fileId: 'native-B' } },
    { content: 'actual B', data: { value: 2 } },
    { effects: { workspace: 'read' } },
  );
  expect(guard.getObservations().last?.targetRelation).toBe('unknown');
});

it('keeps an unresolved native ID unknown rather than labeling its object unrelated', () => {
  const guard = new ToolLoopGuard();
  guard.declareObservationDependencies(['known.api.json']);
  guard.after(
    { id: 'unknown-id', name: 'NativeRead', input: { fileId: 'native-C' } },
    { content: 'metadata', data: { value: 3 } },
    { effects: { workspace: 'read' } },
  );
  expect(guard.getObservations().last?.targetRelation).toBe('unknown');
});

it('uses one association for no-Todo continuation, loop diagnostics and cumulative observations', () => {
  const guard = new ToolLoopGuard();
  guard.recordWorkspaceEvent({
    type: 'file_write_applied',
    toolUseId: 'write',
    filePath: file.path,
    mode: 'update',
    structuredPatch: [],
  });
  let decision;
  for (let i = 0; i < 13; i++) {
    const data = report(i);
    decision = guard.after(call(i), { content: JSON.stringify(data), data }, tool);
  }
  expect(guard.getObservations().last?.targetRelation).toBe('registered');
  expect(guard.continuation()?.message).toContain('target=registered');
  expect(decision?.diagnostic?.observation).toEqual(guard.getObservations().last);
  expect(decision?.diagnostic?.observation?.kind).toBe('unchanged_evidence');
  expect(guard.getObservations().calls).toBe(13);
});

it('records input rejection and unavailable early returns once without changing their idle policy', () => {
  const guard = new ToolLoopGuard();
  guard.declareObservationDependencies([file.path]);
  const rejected = {
    id: 'bad',
    name: 'Read',
    input: { code: 'TOOL_INPUT_SCHEMA_INVALID', issues: [] },
  };
  guard.after(
    rejected,
    { isError: true, errorCode: 'TOOL_INPUT_SCHEMA_INVALID', content: 'raw rejection' },
    { effects: { workspace: 'none' } },
    { toolInvoked: false, reason: 'input', input: { file_path: file.path } },
  );
  expect(guard.getObservations()).toMatchObject({
    calls: 1,
    notInvoked: 1,
    relation: { registered: 1 },
    failures: { parameter: 1 },
  });
  for (let i = 0; i < 25; i++)
    guard.recordUnavailable(
      { id: String(i), name: 'Unavailable', input: {} },
      { isError: true, errorCode: 'MISSING_TOOL', content: 'raw unavailable' },
    );
  expect(guard.getObservations()).toMatchObject({
    calls: 26,
    notInvoked: 26,
    failures: { capability: 25, parameter: 1 },
  });
  expect(guard.continuation()).toBeUndefined();
});
