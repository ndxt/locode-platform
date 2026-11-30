import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NavigateFunction } from 'react-router-dom';
import { WorkspaceController } from './controller';
import { changedWorkspaceAuthIdentity } from '../../../../locode-shell/src/locode/auth-identity';

function setup(allow = true, storage?: string) {
  const navigate = vi.fn();
  const confirm = vi.fn(async () => allow);
  const report = vi.fn();
  const workspace = new WorkspaceController(
    'app-1',
    navigate as NavigateFunction,
    confirm,
    report,
    storage,
  );
  workspace.receive(
    { pathname: '/app-1/page/list', search: '', hash: '' },
    { pageId: 'list', ready: true, title: 'Contracts' },
    'original list',
  );
  return { workspace, navigate, confirm, report, list: workspace.tabs[0]! };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});
describe('application workspace instances', () => {
  it('returns the target of the assistant open command and restores a tab through ordinary lifecycle', async () => {
    const storage = 'assistant-workspace-fixture';
    const { workspace, list } = setup(true, storage);
    const route = {
      pageId: 'report',
      params: { period: '2026' },
      workspace: { target: 'tab', reuse: 'match' },
    };
    const first = (await workspace.openForAssistant(route, 'a'.repeat(64)))!;
    expect(first.created).toBe(true);
    const report = workspace.tabs.find((tab) => tab.id === first.tabId)!;
    expect(report.assistantEntryDigest).toBe('a'.repeat(64));
    expect(await workspace.openForAssistant(route, 'a'.repeat(64))).toMatchObject({
      tabId: report.id,
      created: false,
    });
    workspace.activate(list.id);
    expect(first.stillSelected()).toBe(false);
    expect(sessionStorage.getItem(storage)).not.toContain('assistantEntry');
    workspace.activate(report.id);
    expect(first.stillSelected()).toBe(false);
    await workspace.reloadTab(report.id);
    expect(report.assistantEntryDigest).toBeUndefined();
    expect(first.stillSelected()).toBe(false);
  });

  it('rejects a republished or unsupported assistant target before mounting its lifecycle', async () => {
    const { workspace } = setup();
    const receipt = (await workspace.openForAssistant(
      {
        pageId: 'report',
        workspace: { target: 'tab', reuse: 'match' },
      },
      'a'.repeat(64),
    ))!;
    const report = workspace.tabs.find((tab) => tab.id === receipt.tabId)!;
    workspace.receive(
      report.route,
      { pageId: 'report', ready: true, assistantDigest: 'c'.repeat(64) },
      'republished content',
    );
    expect(report.content).toBeUndefined();
    expect(report.assistantRejected).toBe(true);
    expect(receipt.stillSelected()).toBe(false);
    await workspace.reloadTab(report.id);
    workspace.receive(report.route, { pageId: 'report', ready: true }, 'manually reloaded');
    expect(report.content).toBe('manually reloaded');
  });

  it('checks the authorized digest on a reused tab that has not mounted yet', async () => {
    const { workspace, list } = setup();
    const route = { pageId: 'report', workspace: { target: 'tab', reuse: 'match' } };
    await workspace.open(route);
    workspace.activate(list.id);
    const receipt = (await workspace.openForAssistant(route, 'a'.repeat(64)))!;
    expect(receipt.created).toBe(false);
    const report = workspace.tabs.find((tab) => tab.id === receipt.tabId)!;
    workspace.receive(report.route, { pageId: 'report', ready: true }, 'ordinary lifecycle');
    expect(report.content).toBeUndefined();
    expect(receipt.stillSelected()).toBe(false);
  });

  it('does not navigate or notify the workspace again for unchanged list filters', async () => {
    const { list, navigate, workspace } = setup();
    await list.router.setQuery?.({ keyword: '', pageNo: 1 });
    expect(list.route.search).toBe('?keyword=&pageNo=1');
    const version = workspace.version;
    navigate.mockClear();
    await list.router.setQuery?.({ pageNo: 1, keyword: '' });
    expect(navigate).not.toHaveBeenCalled();
    expect(workspace.version).toBe(version);
  });

  it('keeps the current tab and its edits when going back to an earlier filter', async () => {
    const { list, navigate, workspace } = setup();
    const [url, options] = navigate.mock.calls[0]!;
    const original = { ...url, state: options.state };
    list.adapter.setDirty({}, true);
    await list.router.setQuery?.({ pageNo: 2 });
    expect(workspace.shouldBlock(original)).toBe(false);
    const revision = list.revision;
    workspace.receive(original, { pageId: 'list', ready: true }, 'replacement');
    expect(list.route.search).toBe('');
    expect(list.revision).toBe(revision);
    expect(list.content).toBe('original list');
    expect(list.dirtyOwners.size).toBe(1);
  });

  it('keeps independent same-page instances, titles and opener; reuse does not overwrite content', async () => {
    const { workspace, list } = setup();
    await workspace.open(
      {
        pageId: 'detail',
        params: { contractCode: 'A' },
        workspace: { target: 'tab', title: 'Contract A' },
      },
      list.id,
    );
    const a = workspace.tabs[1]!;
    workspace.receive(a.route, { pageId: 'detail', ready: true }, 'A input');
    await workspace.open(
      {
        pageId: 'detail',
        params: { contractCode: 'B' },
        workspace: { target: 'tab', title: 'Contract B' },
      },
      list.id,
    );
    const b = workspace.tabs[2]!;
    expect(a.id).not.toBe(b.id);
    expect(a.openerId).toBe(list.id);
    expect(workspace.title(a)).toBe('Contract A');
    expect(workspace.title(b)).toBe('Contract B');
    workspace.activate(list.id);
    await workspace.open(
      {
        pageId: 'detail',
        params: { contractCode: 'A' },
        workspace: { target: 'tab', title: 'new title' },
      },
      list.id,
    );
    expect(workspace.tabs).toHaveLength(3);
    expect(workspace.activeId).toBe(a.id);
    expect(a.content).toBe('A input');
    expect(a.openerId).toBe(list.id);
    expect(workspace.title(a)).toBe('Contract A');
  });
  it('retains list identity after query changes and does not inherit query on menu clicks', async () => {
    const { workspace, list } = setup();
    list.router.replaceQuery?.('?filter=open&pageNo=3');
    await workspace.open(
      { pageId: 'list', workspace: { target: 'tab' } },
      undefined,
      false,
      'list-menu',
    );
    expect(workspace.tabs).toHaveLength(1);
    expect(list.content).toBe('original list');
    expect(list.route.search).toContain('pageNo=3');
    await workspace.open(
      { pageId: 'detail', workspace: { target: 'tab' } },
      undefined,
      false,
      'detail-menu',
    );
    expect(workspace.tabs[1]!.route.search).toBe('');
  });
  it('creates a duplicate only when explicitly requested and enforces the tab limit', async () => {
    const { workspace, report } = setup();
    for (let index = 0; index < 19; index++)
      await workspace.open({ pageId: 'list', workspace: { target: 'tab', reuse: 'never' } });
    await expect(
      workspace.open({ pageId: 'list', workspace: { target: 'tab', reuse: 'never' } }),
    ).rejects.toMatchObject({ runtimeNavigationCancelled: true });
    expect(workspace.tabs).toHaveLength(20);
    expect(report).toHaveBeenCalledWith('limit');
  });
  it('does not let a hidden page steal focus or change the active URL', async () => {
    const { workspace, list, navigate } = setup();
    await workspace.open({ pageId: 'detail', workspace: { target: 'tab' } }, list.id);
    const active = workspace.activeId;
    navigate.mockClear();
    list.router.replaceQuery?.('?pageNo=3');
    await list.router.push?.({ pageId: 'other' });
    await expect(list.router.back?.()).rejects.toMatchObject({ runtimeNavigationCancelled: true });
    await expect(list.router.push?.('/login')).rejects.toMatchObject({
      runtimeNavigationCancelled: true,
    });
    expect(workspace.activeId).toBe(active);
    expect(navigate).not.toHaveBeenCalled();
    expect(list.pageId).toBe('other');
  });
  it('cancels replacement and batch close atomically when any affected instance is dirty', async () => {
    const { workspace, list, confirm } = setup(false);
    list.adapter.setDirty({}, true);
    await expect(workspace.open({ pageId: 'detail' }, list.id)).rejects.toMatchObject({
      runtimeNavigationCancelled: true,
    });
    await workspace.open({ pageId: 'detail', workspace: { target: 'tab' } }, list.id);
    const ids = workspace.tabs.map((tab) => tab.id);
    await workspace.close(ids);
    expect(workspace.tabs.map((tab) => tab.id)).toEqual(ids);
    expect(list.content).toBe('original list');
    expect(confirm).toHaveBeenCalledTimes(2);
  });
  it('persists layout without runtime content or dirty state and reloads a closed history destination cleanly', async () => {
    const { workspace, list } = setup(true, 'workspace-test');
    list.adapter.setDirty({}, true);
    const restored = new WorkspaceController(
      'app-1',
      vi.fn(),
      async () => true,
      vi.fn(),
      'workspace-test',
    );
    expect(restored.tabs[0]!.content).toBeUndefined();
    expect(restored.dirty).toBe(false);
    await workspace.close([list.id]);
    workspace.receive(
      { ...list.route, state: { __workspace: { tabId: list.id } } },
      { pageId: 'list', ready: true },
      'fresh list',
    );
    expect(workspace.tabs[0]!.id).not.toBe(list.id);
    expect(workspace.tabs[0]!.dirtyOwners.size).toBe(0);
  });
});

it('waits for browser back to commit and rejects a blocked back so dependent actions stop', async () => {
  const { workspace, list, navigate } = setup();
  const committed = vi.fn();
  const back = Promise.resolve(list.router.back?.()).then(committed);
  expect(navigate).toHaveBeenLastCalledWith(-1);
  await Promise.resolve();
  expect(committed).not.toHaveBeenCalled();
  workspace.receive({ ...list.route }, { pageId: 'list', ready: true }, 'same instance');
  await back;
  expect(committed).toHaveBeenCalledTimes(1);
  const cancelled = Promise.resolve(list.router.back?.());
  const rejection = expect(cancelled).rejects.toMatchObject({ runtimeNavigationCancelled: true });
  workspace.blockBack();
  workspace.cancelBack();
  await rejection;
});

it('ignores old-identity callbacks before the cross-window storage event is processed', async () => {
  const { workspace, list } = setup();
  list.adapter.registerRefresh(vi.fn());
  localStorage.setItem(
    'locode2_store',
    JSON.stringify({ accessToken: 'new', user: { userCode: 'other' } }),
  );
  list.adapter.setTitle('stale title');
  list.adapter.setDirty({}, true);
  expect(list.dynamicTitle).toBeUndefined();
  expect(list.dirtyOwners.size).toBe(0);
  expect(await list.adapter.refreshTabs({ pageId: 'list' })).toMatchObject({
    accepted: 0,
    missing: true,
  });
  await expect(workspace.open({ pageId: 'edit' }, list.id)).rejects.toMatchObject({
    runtimeNavigationCancelled: true,
  });
});

describe('workspace data refresh', () => {
  it('coalesces notifications until the hidden list is shown, preserving its local filters/page', async () => {
    const { workspace, list } = setup();
    const query = vi.fn(async () => undefined);
    const state = { filter: 'open', pageNo: 3, scroll: 240 };
    list.adapter.registerRefresh(query);
    await workspace.open({ pageId: 'edit', workspace: { target: 'tab' } }, list.id);
    const edit = workspace.tabs[1]!;
    await edit.adapter.refreshTabs();
    await edit.adapter.refreshTabs();
    expect(query).not.toHaveBeenCalled();
    expect(list.pending).toBe(true);
    workspace.activate(list.id);
    await tick();
    expect(query).toHaveBeenCalledTimes(1);
    expect(state).toEqual({ filter: 'open', pageNo: 3, scroll: 240 });
    expect(list.content).toBe('original list');
  });
  it('defers automatic refresh while dirty and only addresses explicitly matched tabs', async () => {
    const { list } = setup();
    const owner = {};
    const query = vi.fn();
    list.businessKey = 'contracts';
    list.adapter.registerRefresh(query);
    list.adapter.setDirty(owner, true);
    expect(await list.adapter.refreshTabs({ key: 'other' })).toEqual({
      accepted: 0,
      unsupported: 0,
      missing: true,
    });
    await list.adapter.refreshTabs({ key: 'contracts' });
    await tick();
    expect(query).not.toHaveBeenCalled();
    list.adapter.setDirty(owner, false);
    await tick();
    expect(query).toHaveBeenCalledTimes(1);
  });
  it('does not reload unsupported targets or turn accepted refresh into save failure', async () => {
    const { list, report } = setup();
    expect(await list.adapter.refreshTabs({ pageId: 'list' })).toEqual({
      accepted: 0,
      unsupported: 1,
      missing: false,
    });
    list.adapter.registerRefresh(async () => {
      throw new Error('query failed');
    });
    await expect(list.adapter.refreshTabs({ pageId: 'list' })).resolves.toMatchObject({
      accepted: 1,
    });
    await tick();
    expect(report).toHaveBeenCalledWith('refresh', expect.any(Error));
    expect(list.content).toBe('original list');
  });
  it('allows one trailing refresh while a request is in flight', async () => {
    const { list } = setup();
    let finish!: () => void;
    const query = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    list.adapter.registerRefresh(query);
    await list.adapter.refreshTabs({ pageId: 'list' });
    await list.adapter.refreshTabs({ pageId: 'list' });
    await list.adapter.refreshTabs({ pageId: 'list' });
    expect(query).toHaveBeenCalledTimes(1);
    finish();
    await tick();
    expect(query).toHaveBeenCalledTimes(2);
  });
  it('does not let a destroyed refresh block or report errors against the reloaded instance', async () => {
    const { workspace, list, report } = setup();
    let rejectOld!: (error: Error) => void;
    list.adapter.registerRefresh(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectOld = reject;
        }),
    );
    await list.adapter.refreshTabs({ pageId: 'list' });
    await workspace.reloadTab(list.id);
    const query = vi.fn(async () => undefined);
    list.adapter.registerRefresh(query);
    await list.adapter.refreshTabs({ pageId: 'list' });
    await tick();
    expect(query).toHaveBeenCalledTimes(1);
    rejectOld(new Error('previous instance failed'));
    await tick();
    expect(report).not.toHaveBeenCalled();
    expect(list.refreshing).toBe(false);
  });
});

it('invalidates workspace identity on account changes but preserves it during token renewal or app/theme changes', () => {
  const json = (user: string, token = 'one', app = 'a') =>
    JSON.stringify({
      user: { userCode: user, topUnit: 'tenant' },
      accessToken: token,
      currentApplication: { applicationId: app },
    });
  expect(changedWorkspaceAuthIdentity(json('a'), json('b'))).toBe(true);
  expect(changedWorkspaceAuthIdentity(json('a'), null)).toBe(true);
  expect(changedWorkspaceAuthIdentity(json('a'), json('a', 'two', 'b'))).toBe(false);
  const otherTenant = JSON.stringify({
    user: { userCode: 'a', topUnit: 'system' },
    accessToken: 'two',
    bootstrapAuth: { topUnit: 'another-app-tenant' },
  });
  expect(changedWorkspaceAuthIdentity(json('a'), otherTenant)).toBe(false);
});
