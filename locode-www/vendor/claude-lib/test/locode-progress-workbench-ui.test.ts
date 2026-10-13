import { act, createElement, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { createLocodeAgentPlugin } from '../packages/locode-bridge/src/plugin.js';
import { BusinessProgressWorkbench } from '../packages/locode-bridge/src/BusinessProgressWorkbench.js';
import { IndexedDbStageRepository } from '../packages/locode-bridge/src/indexedDbStageRepository.js';
import { progressMessage as t } from '../packages/locode-bridge/src/progressWorkbenchMessages.js';
import { progressFixture } from '../packages/locode-bridge/test/fixtures/progressWorkbenchFixture.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
beforeEach(() => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/' });
  vi.stubGlobal('window', dom.window);
  vi.stubGlobal('document', dom.window.document);
  vi.stubGlobal('localStorage', dom.window.localStorage);
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function mounted(
  options: { missingDirtyGetter?: boolean; strict?: boolean; ready?: boolean } = {},
) {
  const f = await progressFixture();
  window.fetch = f.fetchImpl as typeof fetch;
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  let dirty: string[] = [],
    owner = f.owner,
    ready = options.ready ?? true;
  const pull = vi.fn(async (_project: string, input: unknown) => {
    expect(input).toEqual({ fresh: true, readOnly: true });
  });
  const reconcile = vi.fn(async (_project: string, ids: readonly string[]) => [...ids]);
  const vfs = {
    initialize: async () => {},
    listTree: async () =>
      f.nodes.map((node) => ({
        ...node,
        path: node.type === 'directory' ? '/Phase' : `/Phase/${node.name}.md`,
        syncStatus: 'clean',
        localRevision: 1,
        remoteNodeRevision: node.nodeRevision ?? '5',
        remoteContentRevision: node.contentRevision,
      })),
    requestRemotePull: pull,
    reconcileRemoteCopies: reconcile,
  } as unknown as VirtualFileSystemAdapter;
  const settings = {
    vfs,
    getProjectId: () => 'vfs-project1',
    getLocodeContext: () => owner,
    isWorkspaceReady: () => ready,
    ...(!options.missingDirtyGetter ? { getDirtyFileIds: () => dirty } : {}),
  };
  const plugin = createLocodeAgentPlugin(settings);
  let opened: unknown;
  const context = {
    backend: f.backend,
    persistence: f.persistence,
    commands: {
      execute: vi.fn(async (id: string, payload: unknown) => {
        expect(id).toBe('workbench.openView');
        opened = payload;
      }),
    },
  } as unknown as PluginContext;
  const command = plugin.contributes!.commands!.find(
    (item) => item.id === 'locode.businessProgress.open',
  )!;
  const view = plugin.contributes!.workbenchViews!.find(
    (item) => item.id === 'locode.businessProgress',
  )!;
  await command.execute(context);
  expect(opened).toEqual({ viewId: view.id, activate: true });
  const render = async () => {
    await act(async () =>
      root!.render(
        options.strict
          ? createElement(StrictMode, null, view.render(context))
          : view.render(context),
      ),
    );
  };
  await render();
  const wait = async (predicate: () => boolean) => {
    for (let n = 0; n < 150 && !predicate(); n++)
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 3));
      });
    expect(predicate()).toBe(true);
  };
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((el) => el.textContent === label)!;
  const click = async (label: string) => {
    await act(async () => button(label).click());
    await wait(() => !container.querySelector('[role=status]')?.textContent?.startsWith(t('busy')));
  };
  const select = async () => {
    await wait(() => container.querySelector('option[value=plan1]') !== null);
    const el = container.querySelector('select')!;
    await act(async () => {
      el.value = 'plan1';
      el.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    await wait(
      () =>
        container.querySelector('input[type=checkbox]') !== null ||
        container.querySelector('[role=alert]') !== null,
    );
  };
  return {
    f,
    container,
    context,
    pull,
    reconcile,
    render,
    wait,
    button,
    click,
    select,
    setDirty(ids: string[]) {
      dirty = ids;
    },
    setReady(value: boolean) {
      ready = value;
    },
    setOwner(value: typeof owner) {
      owner = value;
      context.backend = { ...f.backend, ...value };
    },
    async churnContext() {
      await act(async () =>
        root!.render(
          createElement(BusinessProgressWorkbench, {
            context: {
              ...context,
              backend: { ...context.backend! },
              persistence: { ...context.persistence! },
            },
            options: { ...settings },
          }),
        ),
      );
    },
  };
}

test('normal public command and StrictMode view use the browser factory, native service, durable stage and single-target reconcile without a model', async () => {
  const ui = await mounted({ strict: true });
  await ui.select();
  expect(ui.container.textContent).toContain('developer1');
  const selected = ui.container.querySelector(
    `input[aria-label="${ui.f.paths.output}"]`,
  ) as HTMLInputElement;
  await act(async () => selected.click());
  await ui.click(t('review'));
  await ui.wait(() => !ui.button(t('verify')).disabled);
  expect(ui.container.textContent).toContain('reviewedTargets');
  await ui.click(t('verify'));
  await ui.wait(() => !!ui.button(t('commit')) && !ui.button(t('commit')).disabled);
  expect(ui.f.calls.filter((call) => call.path.endsWith('/commit')).length).toBe(0);
  await ui.click(t('commit'));
  await ui.wait(() => !ui.button(t('finish')).disabled);
  expect(ui.f.calls.filter((call) => call.path.endsWith('/commit')).length).toBe(1);
  expect(ui.reconcile).toHaveBeenCalledTimes(1);
  expect(ui.reconcile).toHaveBeenCalledWith('vfs-project1', ['plan1']);
  expect(
    ui.f.calls.every(
      (call) =>
        !call.path.includes('/api/agent/') &&
        !call.path.includes('gateway') &&
        !call.path.includes('/test-stats/'),
    ),
  ).toBe(true);
});

test('the public host guards an inactive dirty plan while unrelated dirty tabs remain usable', async () => {
  const ui = await mounted();
  ui.setDirty(['node-plan1']);
  await ui.select();
  expect(ui.container.querySelector('[role=alert]')!.textContent).toMatch(/unsaved editor/);
  expect(ui.pull).not.toHaveBeenCalled();
  ui.setDirty(['node-out1']);
  await ui.select();
  expect(ui.container.querySelectorAll('input[type=checkbox]')).toHaveLength(3);
  expect(ui.pull).toHaveBeenCalled();
  expect(ui.f.calls.filter((call) => call.path.endsWith('/commit'))).toHaveLength(0);
});

test('a host without a dirty-buffer getter fails closed before native plan verification or commit', async () => {
  const ui = await mounted({ missingDirtyGetter: true });
  await ui.select();
  expect(ui.container.querySelector('[role=alert]')!.textContent).toMatch(
    /inactive unsaved buffers/,
  );
  expect(ui.pull).not.toHaveBeenCalled();
  expect(ui.f.calls.filter((call) => call.path.endsWith('/commit'))).toHaveLength(0);
});

test('public workspace readiness transition initializes once ready and owner change clears prior plan/review', async () => {
  const ui = await mounted({ ready: false });
  expect(ui.container.querySelector('select')).toBeNull();
  ui.setReady(true);
  await ui.render();
  await ui.select();
  expect(ui.container.textContent).toContain('Development plan');
  ui.setOwner({ ...ui.f.owner, userCode: 'developer2' });
  await ui.render();
  await ui.wait(() => ui.container.textContent!.includes('developer2'));
  expect(ui.container.querySelector('select')!.value).toBe('');
  expect(ui.container.querySelectorAll('input[type=checkbox]')).toHaveLength(0);
  expect(ui.f.calls.filter((call) => call.path.endsWith('/commit'))).toHaveLength(0);
});

test('same-owner host context and options replacement preserves review without native reload loops', async () => {
  const ui = await mounted();
  await ui.select();
  const input = ui.container.querySelector(
    `input[aria-label="${ui.f.paths.output}"]`,
  ) as HTMLInputElement;
  await act(async () => input.click());
  await ui.click(t('review'));
  const reads = ui.f.calls.length;
  await ui.churnContext();
  expect(ui.container.querySelector('select')!.value).toBe('plan1');
  expect(ui.button(t('verify')).disabled).toBe(false);
  expect(ui.f.calls.length).toBe(reads);
});

test('an owner change while the genuine native commit awaits its durable stage marker prevents the later POST', async () => {
  const ui = await mounted();
  await ui.select();
  const input = ui.container.querySelector(
    `input[aria-label="${ui.f.paths.output}"]`,
  ) as HTMLInputElement;
  await act(async () => input.click());
  await ui.click(t('review'));
  await ui.click(t('verify'));
  await ui.wait(() => !!ui.button(t('commit')) && !ui.button(t('commit')).disabled);
  let release!: () => void,
    reached = false,
    completed = false;
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  const original = IndexedDbStageRepository.prototype.update;
  vi.spyOn(IndexedDbStageRepository.prototype, 'update').mockImplementation(
    async function (record) {
      await original.call(this, record);
      if (record.workspaceCommitPending && !reached) {
        reached = true;
        await barrier;
      }
      if (reached && record.state === 'failed') completed = true;
    },
  );
  await act(async () => ui.button(t('commit')).click());
  await ui.wait(() => reached);
  ui.setOwner({ ...ui.f.owner, userCode: 'developer2' });
  await ui.render();
  await act(async () => release());
  await ui.wait(() => completed);
  expect(ui.f.calls.filter((call) => call.path.endsWith('/commit'))).toHaveLength(0);
  expect(ui.f.journal.size).toBe(1); // Original owner retains the conservative unknown intent.
  expect([...ui.f.journal.values()][0]).toMatchObject({ owner: ui.f.owner, dispatched: true });
  expect(ui.reconcile).not.toHaveBeenCalled();
});
