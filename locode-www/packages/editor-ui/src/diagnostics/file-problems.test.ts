import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FileProblem, FileProblemsReport } from '@shenbi/editor-plugin-api';
import type { FileTabState } from '@shenbi/editor-core';
import {
  createFileProblemsReader,
  fileProblemsInputVersion,
  pageFileProblems,
  type FileProblemsHost,
  type FileProblemsHostState,
  type FileProblemsSnapshot,
} from './file-problems';

const tab = (id: string): FileTabState => ({
  kind: 'file',
  fileId: id,
  fileType: 'page',
  filePath: `/${id}.page.json`,
  fileName: id,
  isDirty: false,
});
const issue = (index: number): FileProblem => ({
  code: `problem.${index}`,
  level: (['error', 'warning', 'info'] as const)[index % 3]!,
  messageKey: 'validation.reportText',
  message: `Problem ${index}`,
  target: { path: `/body/children/${index}/props/value` },
});
const report = (
  status: FileProblemsReport['status'] = 'ready',
  count = 1,
): FileProblemsSnapshot => ({
  source: 'saved',
  report: {
    status,
    revision: '1',
    issues: Array.from({ length: count }, (_, index) => issue(index)),
  },
});
const pageContext = { scope: 'workspace', opened: false, activated: false };
const pageFile = { id: 'a', path: '/a.page.json', type: 'page' };

function fixture(timeoutMs = 1000) {
  const listeners = new Set<() => void>();
  let state: FileProblemsHostState = {
    scope: 'workspace',
    activeTabId: 'a',
    navigationVersion: 1,
    tabs: [tab('a'), tab('b'), tab('c')],
  };
  const reports = new Map<string, FileProblemsSnapshot>();
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  const update = (patch: Partial<FileProblemsHostState>) => {
    state = { ...state, ...patch };
    notify();
  };
  const host: FileProblemsHost = {
    getState: () => state,
    readReport: (id) => reports.get(id),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    execute: vi.fn(async (_command, payload) => {
      const id = String(payload.fileId);
      update({
        activeTabId: id,
        navigationVersion: state.navigationVersion + 1,
        tabs: state.tabs.some((item) => item.fileId === id) ? state.tabs : [...state.tabs, tab(id)],
      });
    }),
  };
  const reader = createFileProblemsReader(host, timeoutMs);
  return { host, reader, reports, notify, update, state: () => state, listeners };
}

afterEach(() => vi.useRealTimers());

describe('file problem pages', () => {
  it('returns every level through stable continuation pages without dropping items', () => {
    const snapshot = report('ready', 45);
    const first = pageFileProblems(pageFile, snapshot, { fileId: 'a' }, pageContext);
    const second = pageFileProblems(
      pageFile,
      snapshot,
      { fileId: 'a', offset: first.nextOffset, reportVersion: first.reportVersion },
      pageContext,
    );
    const last = pageFileProblems(
      pageFile,
      snapshot,
      { fileId: 'a', offset: second.nextOffset, reportVersion: first.reportVersion },
      pageContext,
    );
    expect([first.issues.length, second.issues.length, last.issues.length]).toEqual([20, 20, 5]);
    expect([...first.issues, ...second.issues, ...last.issues]).toEqual(snapshot.report.issues);
    expect(first).toMatchObject({ total: 45, complete: false, hasMore: true });
    expect(last).toMatchObject({ total: 45, complete: true, hasMore: false });
  });

  it('honors the requested count when the report fits the output budget', () => {
    const snapshot = report();
    snapshot.report.issues = Array.from({ length: 101 }, () => ({
      code: 'c',
      level: 'info',
      messageKey: 'x',
      target: { path: '' },
    }));
    const page = pageFileProblems(pageFile, snapshot, { fileId: 'a', limit: 1000 }, pageContext);
    expect(page.issues).toHaveLength(101);
    expect(page).toMatchObject({ hasMore: false, complete: true });
    expect(JSON.stringify(page).length).toBeLessThan(12_000);
  });

  it('reports a single oversized problem as incomplete instead of silently omitting it', () => {
    const snapshot = report();
    snapshot.report.issues = [{ ...issue(0), message: 'x'.repeat(20_000) }];
    const page = pageFileProblems(pageFile, snapshot, { fileId: 'a' }, pageContext);
    expect(page).toMatchObject({
      status: 'incomplete',
      total: 1,
      issues: [],
      complete: false,
      hasMore: true,
      details: { reason: 'issue-exceeds-output-budget', issueOffset: 0 },
    });
    expect(page.nextOffset).toBeUndefined();
    expect(JSON.stringify(page).length).toBeLessThan(12_000);
  });

  it('keeps a complete report whose metadata fits the actual output budget', () => {
    const snapshot = report();
    snapshot.report.details = { explanation: 'x'.repeat(7_000) };
    const page = pageFileProblems(pageFile, snapshot, { fileId: 'a' }, pageContext);
    expect(page).toMatchObject({ status: 'ready', complete: true, hasMore: false });
    expect(page.details).toEqual(snapshot.report.details);
    expect(page.issues).toEqual(snapshot.report.issues);
    expect(JSON.stringify(page).length).toBeLessThan(12_000);
  });

  it('still bounds metadata that cannot fit the output budget', () => {
    const snapshot = report();
    snapshot.report.details = { explanation: 'x'.repeat(13_000) };
    const page = pageFileProblems(pageFile, snapshot, { fileId: 'a' }, pageContext);
    expect(page).toMatchObject({
      status: 'incomplete',
      complete: false,
      details: { reason: 'report-metadata-exceeds-output-budget' },
    });
    expect(JSON.stringify(page).length).toBeLessThan(12_000);
  });

  it('changes the input identity when the actual body changes', () => {
    expect(fileProblemsInputVersion('w', 'a', { body: [] })).toBe(
      fileProblemsInputVersion('w', 'a', { body: [] }),
    );
    expect(fileProblemsInputVersion('w', 'a', { body: [] })).not.toBe(
      fileProblemsInputVersion('w', 'a', { body: { component: 'Input' } }),
    );
  });
});

describe('existing host problem reading', () => {
  it('reads a current open-tab report without opening, activating or changing the document', async () => {
    const f = fixture();
    f.reports.set('b', report());
    const result = await f.reader.read({ fileId: 'b' });
    expect(result).toMatchObject({
      status: 'ready',
      complete: true,
      opened: false,
      activated: false,
      total: 1,
    });
    expect(f.host.execute).not.toHaveBeenCalled();
    expect(f.state().activeTabId).toBe('a');
    expect(f.listeners.size).toBe(0);
  });

  it('activates an open inactive tab and waits for its own report', async () => {
    const f = fixture();
    const pending = f.reader.read({ fileId: 'b' });
    await vi.waitFor(() =>
      expect(f.host.execute).toHaveBeenCalledExactlyOnceWith('tab.activate', { fileId: 'b' }),
    );
    f.reports.set('b', report());
    f.notify();
    expect(await pending).toMatchObject({
      file: { id: 'b' },
      activated: true,
      opened: false,
      complete: true,
    });
  });

  it.each(['incomplete', 'stale'] as const)(
    'reactivates an inactive %s native report and waits past its unmounted version',
    async (status) => {
      const f = fixture();
      f.reports.set('b', report(status, 0));
      let settled = false;
      const pending = f.reader.read({ fileId: 'b' }).then((page) => {
        settled = true;
        return page;
      });
      await vi.waitFor(() =>
        expect(f.host.execute).toHaveBeenCalledExactlyOnceWith('tab.activate', { fileId: 'b' }),
      );
      expect(settled).toBe(false);
      const mounted = report('ready', 2);
      mounted.report.revision = 'mounted-2';
      f.reports.set('b', mounted);
      f.notify();
      expect(await pending).toMatchObject({ status: 'ready', activated: true, total: 2 });
    },
  );

  it('returns an active native incomplete report without starting extra checks', async () => {
    const f = fixture();
    f.reports.set('a', report('incomplete'));
    expect(await f.reader.read({ fileId: 'a' })).toMatchObject({
      status: 'incomplete',
      complete: false,
      total: 1,
    });
    expect(f.host.execute).not.toHaveBeenCalled();
  });

  it('opens an unopened file as a pinned normal tab without saving or replacing a preview', async () => {
    const f = fixture();
    const pending = f.reader.read({ fileId: 'new' });
    await vi.waitFor(() =>
      expect(f.host.execute).toHaveBeenCalledExactlyOnceWith('tab.open', {
        fileId: 'new',
        activate: true,
        preview: false,
      }),
    );
    f.reports.set('new', report());
    f.notify();
    expect(await pending).toMatchObject({
      file: { id: 'new' },
      activated: true,
      opened: true,
      complete: true,
    });
  });

  it('returns an explicit checking state at the deadline and keeps known issues', async () => {
    vi.useFakeTimers();
    const f = fixture(25);
    f.reports.set('a', report('checking'));
    const pending = f.reader.read({ fileId: 'a' });
    await vi.advanceTimersByTimeAsync(26);
    expect(await pending).toMatchObject({
      status: 'checking',
      complete: false,
      total: 1,
      details: { reason: 'report-not-ready' },
    });
    expect(f.listeners.size).toBe(0);
  });

  it('does not navigate again for a continuation after the user has left the report context', async () => {
    const f = fixture();
    f.reports.set('a', report('ready', 25));
    const first = await f.reader.read({ fileId: 'a' });
    f.update({ activeTabId: 'c', navigationVersion: 2 });
    const next = await f.reader.read({
      fileId: 'a',
      offset: first.nextOffset,
      reportVersion: first.reportVersion,
    });
    expect(next).toMatchObject({ status: 'ready', complete: true });
    expect(next.issues).toEqual(report('ready', 25).report.issues.slice(20));
    expect(next.reportVersion).toBe(first.reportVersion);
    expect(f.host.execute).not.toHaveBeenCalled();
  });

  it('still rejects continuation when the report itself changes', async () => {
    const f = fixture();
    f.reports.set('a', report('ready', 25));
    const first = await f.reader.read({ fileId: 'a' });
    const changed = report('ready', 25);
    changed.report.revision = '2';
    f.reports.set('a', changed);
    const next = await f.reader.read({
      fileId: 'a',
      offset: first.nextOffset,
      reportVersion: first.reportVersion,
    });
    expect(next).toMatchObject({ status: 'stale', complete: false, issues: [] });
  });

  it('serializes ordinary requests but cancels the queued batch when the user navigates elsewhere', async () => {
    const f = fixture();
    f.reports.set('a', report('checking'));
    const first = f.reader.read({ fileId: 'a' });
    const second = f.reader.read({ fileId: 'b' });
    const firstRejected = expect(first).rejects.toMatchObject({ name: 'AbortError' });
    const secondRejected = expect(second).rejects.toMatchObject({ name: 'AbortError' });
    await Promise.resolve();
    f.update({ activeTabId: 'c', navigationVersion: 2 });
    await Promise.all([firstRejected, secondRejected]);
    expect(f.host.execute).not.toHaveBeenCalled();
    expect(f.state().activeTabId).toBe('c');
  });

  it('rejects queued aborted work immediately and never activates its file', async () => {
    const f = fixture();
    f.reports.set('a', report('checking'));
    const first = f.reader.read({ fileId: 'a' });
    const controller = new AbortController();
    const second = f.reader.read({ fileId: 'b', signal: controller.signal });
    const aborted = expect(second).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await aborted;
    f.reports.set('a', report());
    f.notify();
    await first;
    await Promise.resolve();
    expect(f.host.execute).not.toHaveBeenCalled();
  });

  it('uses identical origin-path enrichment for first and continuation pages', async () => {
    const f = fixture();
    const snapshot = report('ready', 2);
    snapshot.report.issues = snapshot.report.issues.map((item) => ({
      ...item,
      origin: { fileId: 'source' },
    }));
    f.reports.set('a', snapshot);
    f.host.resolvePaths = vi.fn(async () => new Map([['source', '/models/source.ontology.json']]));
    const first = await f.reader.read({ fileId: 'a', limit: 1 });
    const next = await f.reader.read({
      fileId: 'a',
      offset: 1,
      limit: 1,
      reportVersion: first.reportVersion,
    });
    expect(next.status).toBe('ready');
    expect(next.reportVersion).toBe(first.reportVersion);
    expect(next.issues[0]?.origin?.path).toBe('/models/source.ontology.json');
    expect(next.complete).toBe(true);
  });

  it('cancels if an inactive target closes while origin metadata is being read', async () => {
    const f = fixture();
    const snapshot = report();
    snapshot.report.issues = [{ ...issue(0), origin: { fileId: 'source' } }];
    f.reports.set('b', snapshot);
    let finish!: (value: ReadonlyMap<string, string>) => void;
    f.host.resolvePaths = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = f.reader.read({ fileId: 'b' });
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(f.host.resolvePaths).toHaveBeenCalled());
    f.reports.delete('b');
    f.update({ tabs: f.state().tabs.filter((item) => item.fileId !== 'b') });
    finish(new Map());
    await rejected;
  });
});
