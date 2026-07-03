/**
 * @vitest-environment jsdom
 */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestCenterPanel } from '../TestCenterPanel';
import { createTestCenterStore } from '../test-center-store';
import type { TestCaseStats, TestTargetFile } from '../types';

const loadTestTargetTreeMock = vi.hoisted(() => vi.fn());
const loadTestCaseStatsIndexMock = vi.hoisted(() => vi.fn());

vi.mock('@shenbi/editor-plugin-files', async () => {
  const ReactModule = await import('react');
  return {
    FileExplorer: ({
      toolbarExtra,
      onOpenFile,
      activeFileId,
    }: {
      toolbarExtra?: React.ReactNode;
      onOpenFile: (fileId: string) => void;
      activeFileId?: string | undefined;
    }) =>
      ReactModule.createElement(
        'div',
        {},
        ReactModule.createElement('div', { 'data-testid': 'toolbar-extra' }, toolbarExtra),
        ReactModule.createElement(
          'button',
          { type: 'button', onClick: () => onOpenFile(activeFileId ?? 'api-1') },
          'open',
        ),
      ),
  };
});

vi.mock('../file-tree', async (importActual) => ({
  ...(await importActual<typeof import('../file-tree')>()),
  loadTestTargetTree: loadTestTargetTreeMock,
}));

vi.mock('../storage', async (importActual) => ({
  ...(await importActual<typeof import('../storage')>()),
  loadTestCaseStatsIndex: loadTestCaseStatsIndexMock,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];

afterEach(() => {
  loadTestTargetTreeMock.mockReset();
  loadTestCaseStatsIndexMock.mockReset();
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.innerHTML = '';
});

function stats(patch: Partial<TestCaseStats>): TestCaseStats {
  return {
    total: 0,
    enabled: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    notRun: 0,
    ...patch,
  };
}

async function renderPanel(targets: TestTargetFile[], statsByTarget: Record<string, TestCaseStats>) {
  loadTestTargetTreeMock.mockResolvedValue({
    tree: [
      {
        id: 'dir-1',
        type: 'directory',
        name: '目录',
        path: '/目录',
        children: targets.map((target) => ({
          id: target.id,
          type: 'file',
          name: `${target.name}.api.json`,
          path: target.path,
          fileType: target.fileType,
        })),
      },
    ],
    targets,
  });
  loadTestCaseStatsIndexMock.mockResolvedValue(statsByTarget);
  const execute = vi.fn(async () => undefined);
  const context = {
    environment: {
      pluginContext: {
        commands: { execute },
      },
    },
  } as unknown as SidebarTabRenderContext;
  const store = createTestCenterStore();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);

  await act(async () => {
    root.render(<TestCenterPanel context={context} store={store} />);
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });

  return { container, execute, store };
}

describe('TestCenterPanel global run toolbar', () => {
  it('shows aggregate stats and opens the first runnable target when starting global run', async () => {
    const targets: TestTargetFile[] = [
      { id: 'api-1', name: '接口一', fileType: 'api', path: '/接口一.api.json' },
      { id: 'api-2', name: '接口二', fileType: 'api', path: '/接口二.api.json' },
    ];
    const { container, execute, store } = await renderPanel(targets, {
      'api-1': stats({ total: 3, enabled: 2, passed: 1, notRun: 1 }),
      'api-2': stats({ total: 1, enabled: 0, passed: 0, notRun: 0 }),
    });

    expect(container.textContent).toContain('1/2');
    const button = container.querySelector<HTMLButtonElement>('.test-center-global-runbar__button');
    expect(button?.textContent).toBe('全部执行');

    await act(async () => {
      button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    expect(store.getState().globalRun).toMatchObject({
      status: 'running',
      targetIds: ['api-1'],
      currentTargetId: 'api-1',
      total: 2,
    });
    expect(execute).toHaveBeenCalledWith(
      'workbench.openView',
      expect.objectContaining({ instanceId: 'api-1' }),
    );
    expect(container.textContent).toContain('暂停');

    await act(async () => {
      button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });
    expect(store.getState().globalRun.status).toBe('paused');
    expect(container.textContent).toContain('继续');

    await act(async () => {
      button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });
    expect(store.getState().globalRun.status).toBe('running');
  });

  it('shows reconciled completed run totals instead of stale indexed totals', async () => {
    const targets: TestTargetFile[] = [
      { id: 'api-1', name: '接口一', fileType: 'api', path: '/接口一.api.json' },
    ];
    const { container, store } = await renderPanel(targets, {
      'api-1': stats({ total: 3, enabled: 3, passed: 1, notRun: 2 }),
    });

    await act(async () => {
      store.startGlobalRun({
        targetIds: ['api-1'],
        total: 3,
        targetEnabledCounts: { 'api-1': 3 },
      });
      store.syncGlobalRunTargetTotal('api-1', 2);
      store.completeGlobalRunCase('api-1:case-1', 'passed');
      store.completeGlobalRunCase('api-1:case-2', 'passed');
      store.completeGlobalRunTarget('api-1');
      await Promise.resolve();
    });

    expect(store.getState().globalRun).toMatchObject({
      status: 'completed',
      total: 2,
      completed: 2,
      passed: 2,
    });
    expect(container.textContent).toContain('2/2');
    expect(container.textContent).not.toContain('1/3');
  });
});
