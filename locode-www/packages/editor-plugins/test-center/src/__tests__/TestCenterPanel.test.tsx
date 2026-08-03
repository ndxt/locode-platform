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
const fileExplorerOrderMock = vi.hoisted(() => ({ value: undefined as string[] | undefined }));

vi.mock('@shenbi/editor-plugin-files', async () => {
  const ReactModule = await import('react');
  type MockTreeNode = {
    id: string;
    type: string;
    name: string;
    children?: MockTreeNode[] | undefined;
  };
  function renderNodes(
    nodes: MockTreeNode[],
    renderNodeMeta?: ((node: MockTreeNode) => React.ReactNode) | undefined,
  ): React.ReactNode {
    return ReactModule.createElement(
      'div',
      { 'data-testid': 'mock-tree' },
      nodes.map((node) =>
        ReactModule.createElement(
          'div',
          { key: node.id, 'data-testid': `tree-node-${node.id}` },
          ReactModule.createElement('span', {}, node.name),
          renderNodeMeta?.(node),
          node.children?.length ? renderNodes(node.children, renderNodeMeta) : null,
        ),
      ),
    );
  }
  return {
    FileExplorer: ({
      tree,
      toolbarExtra,
      onOpenFile,
      activeFileId,
      renderNodeMeta,
      onVisibleFileOrderChange,
    }: {
      tree?: MockTreeNode[] | undefined;
      toolbarExtra?: React.ReactNode;
      onOpenFile: (fileId: string) => void;
      activeFileId?: string | undefined;
      renderNodeMeta?: ((node: MockTreeNode) => React.ReactNode) | undefined;
      onVisibleFileOrderChange?: ((fileIds: string[]) => void) | undefined;
    }) => {
      ReactModule.useEffect(() => {
        if (fileExplorerOrderMock.value) {
          onVisibleFileOrderChange?.(fileExplorerOrderMock.value);
        }
      }, [onVisibleFileOrderChange]);
      return ReactModule.createElement(
        'div',
        {},
        ReactModule.createElement('div', { 'data-testid': 'toolbar-extra' }, toolbarExtra),
        renderNodes(tree ?? [], renderNodeMeta),
        ReactModule.createElement(
          'button',
          { type: 'button', onClick: () => onOpenFile(activeFileId ?? 'api-1') },
          'open',
        ),
      );
    },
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
  fileExplorerOrderMock.value = undefined;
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
    const button = container.querySelector<HTMLButtonElement>(
      'button[aria-label="全部执行测试用例"]',
    );
    expect(button).toBeTruthy();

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
    expect(container.querySelector('button[aria-label="暂停总体执行"]')).not.toBeNull();
    expect(container.querySelector('button[aria-label="停止总体执行"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="tree-node-api-1"]')?.textContent).toContain(
      '正在执行',
    );

    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="暂停总体执行"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });
    expect(store.getState().globalRun.status).toBe('paused');
    expect(container.querySelector('button[aria-label="继续总体执行"]')).not.toBeNull();

    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="继续总体执行"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });
    expect(store.getState().globalRun.status).toBe('running');
  });

  it('starts global run from the selected target and only continues downward', async () => {
    const targets: TestTargetFile[] = [
      { id: 'api-1', name: '接口一', fileType: 'api', path: '/接口一.api.json' },
      { id: 'api-2', name: '接口二', fileType: 'api', path: '/接口二.api.json' },
      { id: 'api-3', name: '接口三', fileType: 'api', path: '/接口三.api.json' },
      { id: 'api-4', name: '接口四', fileType: 'api', path: '/接口四.api.json' },
    ];
    const { container, store } = await renderPanel(targets, {
      'api-1': stats({ total: 2, enabled: 2, notRun: 2 }),
      'api-2': stats({ total: 1, enabled: 1, notRun: 1 }),
      'api-3': stats({ total: 1, enabled: 0 }),
      'api-4': stats({ total: 3, enabled: 3, notRun: 3 }),
    });

    await act(async () => {
      store.selectTarget('api-2');
      await Promise.resolve();
    });
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="全部执行测试用例"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    expect(store.getState().globalRun).toMatchObject({
      status: 'running',
      targetIds: ['api-2', 'api-4'],
      currentTargetId: 'api-2',
      total: 4,
    });
  });

  it('uses the visible file explorer order when starting from the selected target', async () => {
    const targets: TestTargetFile[] = [
      { id: 'api-query', name: '采购批次查询', fileType: 'api', path: '/采购批次查询.api.json' },
      { id: 'page-list', name: '采购批次列表', fileType: 'page', path: '/采购批次列表.page.json' },
      { id: 'api-delete', name: '采购批次删除', fileType: 'api', path: '/采购批次删除.api.json' },
    ];
    fileExplorerOrderMock.value = ['page-list', 'api-query', 'api-delete'];
    const { container, store } = await renderPanel(targets, {
      'api-query': stats({ total: 1, enabled: 1, notRun: 1 }),
      'page-list': stats({ total: 1, enabled: 1, notRun: 1 }),
      'api-delete': stats({ total: 1, enabled: 1, notRun: 1 }),
    });

    await act(async () => {
      store.selectTarget('api-query');
      await Promise.resolve();
    });
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="全部执行测试用例"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    expect(store.getState().globalRun).toMatchObject({
      status: 'running',
      targetIds: ['api-query', 'api-delete'],
      currentTargetId: 'api-query',
      total: 2,
    });
  });

  it('stops a paused global run from the toolbar', async () => {
    const targets: TestTargetFile[] = [
      { id: 'api-1', name: '接口一', fileType: 'api', path: '/接口一.api.json' },
    ];
    const { container, store } = await renderPanel(targets, {
      'api-1': stats({ total: 2, enabled: 2, notRun: 2 }),
    });

    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="全部执行测试用例"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="暂停总体执行"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="停止总体执行"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    expect(store.getState().globalRun).toMatchObject({
      status: 'stopped',
      currentTargetId: undefined,
      total: 2,
    });
    expect(container.querySelector('button[aria-label="全部执行测试用例"]')).not.toBeNull();
  });

  it('starts a new global run after the previous global run completed', async () => {
    const targets: TestTargetFile[] = [
      { id: 'api-1', name: '接口一', fileType: 'api', path: '/接口一.api.json' },
    ];
    const { container, store } = await renderPanel(targets, {
      'api-1': stats({ total: 2, enabled: 2, passed: 2 }),
    });

    await act(async () => {
      store.startGlobalRun({
        targetIds: ['api-1'],
        total: 2,
        targetEnabledCounts: { 'api-1': 2 },
      });
      store.completeGlobalRunCase('api-1:case-1', 'passed');
      store.completeGlobalRunCase('api-1:case-2', 'passed');
      store.completeGlobalRunTarget('api-1');
      await Promise.resolve();
    });
    const completedRunId = store.getState().globalRun.runId;
    const playButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="全部执行测试用例"]',
    );
    expect(playButton).toBeTruthy();
    expect(playButton?.disabled).toBe(false);

    await act(async () => {
      playButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
    });

    expect(store.getState().globalRun).toMatchObject({
      status: 'running',
      currentTargetId: 'api-1',
      total: 2,
    });
    expect(store.getState().globalRun.runId).toBe(completedRunId + 1);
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
    const toolbar = container.querySelector('[data-testid="toolbar-extra"]');
    expect(toolbar?.textContent).toContain('2/2');
    expect(toolbar?.textContent).not.toContain('1/3');
  });
});
