import { describe, expect, it, vi } from 'vitest';
import type { AssistantPageInstance, AssistantPageReceipt } from '@shenbi/engine';
import { AssistantPageWorkspace } from './assistant-page-workspace';
import { runAssistantPageAction } from './run-assistant-page-action';
import type {
  AgentNavigationTarget,
  AgentRuntimeClient,
  PageActionFilters,
} from './agent-runtime-client';

function fixture(mode: 'current' | 'open' = 'current') {
  const workspace = new AssistantPageWorkspace();
  let revision = 0;
  const fields: PageActionFilters = mode === 'current' ? { section: 'entered', period: 2025 } : {};
  const instance: AssistantPageInstance = {
    get revision() {
      return revision;
    },
    snapshot: () => ({ ...fields }),
    execute: vi.fn<AssistantPageInstance['execute']>(async (request, query) => {
      revision++;
      Object.assign(fields, request.values);
      const response = await query('statistics', {
        method: 'GET',
        path: '',
        query: {},
        params: {},
        headers: {},
        body: undefined,
      });
      expect(response.data).toEqual({ count: 0 });
      return { status: 'success', calls: [{ gatewayFileId: 'statistics', status: 'success' }] };
    }),
  };
  const page = {
    pageId: 'report',
    definitionDigest: 'a'.repeat(64),
    actions: ['filter'],
    instance,
  };
  workspace.register('tab-a', page);
  workspace.select('tab-a');
  const bound = workspace.capture()!;
  const target: AgentNavigationTarget = {
    source: 'page',
    id: 'report',
    pageId: 'report',
    applicationId: 'app',
    title: 'Report',
    definitionDigest: page.definitionDigest,
    navigationId: 'operation',
    params: {},
    pageAction: {
      actionId: 'filter',
      mode,
      values: { period: 2026 },
      gateways: [
        {
          gatewayFileId: 'statistics',
          bindings: { p: 'period', q: 'section' },
          definitionDigest: 'b'.repeat(64),
        },
      ],
      ...(mode === 'current' ? { bindingId: bound.bindingId } : {}),
    },
  };
  const realClient = {
    resolveNavigation: vi.fn(async () => target),
    resolvePageAction: vi.fn(async () => ({
      ...target,
      pageAction: { ...target.pageAction!, bindingId: bound.bindingId },
    })),
    queryPageAction: vi.fn(async () => ({ data: { count: 0 }, answer: '0 items' })),
    completePageAction: vi.fn(async () => ({
      status: 'success' as const,
      message: 'Completed',
      displayAnswer: true,
    })),
  };
  const open = vi.fn(async () => ({ target: bound, created: mode === 'open' }));
  const run = (current = () => true) =>
    runAssistantPageAction(
      realClient as unknown as AgentRuntimeClient,
      workspace,
      open,
      's1',
      target,
      current,
    );
  return {
    workspace,
    page,
    fields,
    instance,
    bound,
    target,
    client: realClient,
    open,
    run,
    edit: () => revision++,
  };
}

describe('assistant formal page actions', () => {
  it('compares only same-binding current proposals with equivalent effective filters and verified sources', () => {
    const f = fixture();
    const nav = (id: string, patch: Partial<NonNullable<AgentNavigationTarget['pageAction']>>) => ({
      ...f.target,
      navigationId: id,
      pageAction: { ...f.target.pageAction!, ...patch },
    });
    const repeat = nav('same-query', { values: { section: 'entered', period: 2026 } });
    const ordinary = { ...f.target, navigationId: 'ordinary' };
    delete ordinary.pageAction;
    const keep = [
      nav('other-section', { values: { section: 'other', period: 2026 } }),
      nav('unchanged-period', { values: { section: 'entered' } }),
      nav('null-section', { values: { section: null, period: 2026 } }),
      nav('new-binding', { bindingId: f.workspace.capture()!.bindingId }),
      nav('new-source', {
        gateways: [{ ...f.target.pageAction!.gateways![0]!, definitionDigest: 'c'.repeat(64) }],
      }),
      nav('unknown-source', { gateways: [] }),
      nav('open-report', { mode: 'open' }),
      nav('completed', { receipt: { status: 'success', completedAt: 'now' } }),
      ordinary,
      { ...f.target, definitionDigest: 'd'.repeat(64), navigationId: 'new-page-version' },
      { ...f.target, pageId: 'other-page', navigationId: 'other-page' },
    ];
    const all = [f.target, repeat, ...keep];
    expect(f.workspace.distinctCurrentQueries(all)).toEqual([f.target, ...keep]);
    f.fields.section = 'intervening edit';
    expect(f.workspace.distinctCurrentQueries(all)).toEqual(all);
    f.workspace.select('other-tab');
    expect(f.workspace.distinctCurrentQueries(all)).toEqual(all);
  });
  it('keeps a manual filter and forwards one server query to the page and a confirmed zero to chat', async () => {
    const f = fixture();
    f.target.pageAction!.values.section = 'entered';
    expect(await f.run()).toEqual({ status: 'success', message: '0 items Completed' });
    expect(f.open).not.toHaveBeenCalled();
    expect(f.instance.execute).toHaveBeenCalledWith(
      { actionId: 'filter', values: { period: 2026 }, requestId: 'operation' },
      expect.any(Function),
      expect.any(Function),
    );
    expect(f.client.queryPageAction).toHaveBeenCalledExactlyOnceWith(
      's1',
      'operation',
      f.bound.bindingId,
      'statistics',
      { section: 'entered', period: 2026 },
    );
    expect(f.client.completePageAction).toHaveBeenCalledExactlyOnceWith(
      's1',
      'operation',
      f.bound.bindingId,
      'success',
    );
  });
  it('reauthorizes navigation before using the exact opened instance and suppresses an unconfirmed answer', async () => {
    const f = fixture('open');
    f.client.completePageAction.mockResolvedValue({
      status: 'success',
      message: 'Completed',
      displayAnswer: false,
    });
    expect((await f.run()).message).toBe('Completed');
    expect(f.open).toHaveBeenCalledWith(f.target);
    expect(f.client.resolvePageAction).toHaveBeenCalledWith('s1', 'operation', f.bound.bindingId);
  });
  it.each(['edit', 'focus', 'remount', 'temporary', 'version'])(
    'rejects a stale current-page card after %s',
    async (reason) => {
      const f = fixture();
      if (reason === 'edit') {
        f.edit();
        f.edit();
      }
      if (reason === 'focus') {
        f.workspace.select('tab-b');
        f.workspace.select('tab-a');
      }
      if (reason === 'temporary') f.workspace.select(undefined, true);
      if (reason === 'remount') f.workspace.register('tab-a', { ...f.page });
      if (reason === 'version') f.target.definitionDigest = 'c'.repeat(64);
      await expect(f.run()).rejects.toThrow();
      expect(f.client.queryPageAction).not.toHaveBeenCalled();
      expect(f.instance.execute).not.toHaveBeenCalled();
    },
  );
  it('does not automatically leave a form edited through its instance after sending', () => {
    const f = fixture();
    expect(f.workspace.unchanged(f.bound.bindingId)).toBe(true);
    f.fields.section = 'another value';
    expect(f.workspace.unchanged(f.bound.bindingId)).toBe(false);
  });
  it('cannot overwrite edits made while authorizing a proposal', async () => {
    const f = fixture();
    f.client.resolvePageAction.mockImplementation(async () => {
      f.edit();
      return { ...f.target, pageAction: { ...f.target.pageAction!, bindingId: f.bound.bindingId } };
    });
    await expect(f.run()).rejects.toThrow();
    expect(f.instance.execute).not.toHaveBeenCalled();
  });
  it('stops on a warm report that carries extra effective filters', async () => {
    const f = fixture('open');
    f.fields.section = 'unexpected';
    const bound = f.workspace.capture()!;
    f.open.mockResolvedValue({ target: bound, created: false });
    f.client.resolvePageAction.mockResolvedValue({
      ...f.target,
      pageAction: { ...f.target.pageAction!, bindingId: bound.bindingId },
    });
    await expect(f.run()).rejects.toThrow();
    expect(f.client.queryPageAction).not.toHaveBeenCalled();
  });
  it('discards a value if the user changes the page during completion', async () => {
    const f = fixture();
    f.client.completePageAction.mockImplementation(async () => {
      f.edit();
      return { status: 'success', message: 'Completed', displayAnswer: true };
    });
    expect((await f.run()).message).toBe('Completed');
  });
  it('suppresses a scalar after the form values change programmatically during completion', async () => {
    const f = fixture();
    f.client.completePageAction.mockImplementation(async () => {
      f.fields.section = 'changed';
      return { status: 'success', message: 'Completed', displayAnswer: true };
    });
    expect((await f.run()).message).toBe('Completed');
  });
  it('requires the answer source to have succeeded in the page executor', async () => {
    const f = fixture();
    const original = f.instance.execute;
    f.instance.execute = async (...args) => {
      await original(...args);
      return {
        status: 'partial',
        calls: [{ gatewayFileId: 'statistics', status: 'failed' }],
      } satisfies AssistantPageReceipt;
    };
    expect((await f.run()).message).toBe('Completed');
  });
  it('waits for late-mounted forms and stops waiting when a different tab is selected', async () => {
    const workspace = new AssistantPageWorkspace();
    const f = fixture();
    let ready = false,
      selected = true;
    workspace.select('new');
    const first = workspace.whenReady('new', 'report', f.page.definitionDigest, () => selected);
    workspace.register('new', {
      ...f.page,
      instance: {
        ...f.instance,
        snapshot: () => {
          if (!ready) throw Error('loading');
          return { period: 2026 };
        },
      },
    });
    ready = true;
    expect((await first).pageId).toBe('report');
    const pending = workspace.whenReady(
      'another',
      'report',
      f.page.definitionDigest,
      () => selected,
    );
    selected = false;
    workspace.select(undefined, true);
    await expect(pending).rejects.toThrow();
    expect(workspace.allowsAutomaticOpen).toBe(false);
  });
});
