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
    const unrelated = report(14, { file: { ...file, path: '/reference.api.json' } });
    for (let i = 0; i < 13; i++) observe(guard, i, unrelated);
    expect(guard.continuation()?.message).toContain('target=not_registered');
  });
});
