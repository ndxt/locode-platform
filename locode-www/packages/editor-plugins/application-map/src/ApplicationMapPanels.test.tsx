import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cloneApplicationMapValue,
  createEmptyApplicationMapGraph,
  createEmptyApplicationMapNodeSpec,
  diffApplicationMapGraphs,
} from '@shenbi/application-map';
import { ApplicationMapBaselineDiffIndex } from './baseline-diff';
import { ApplicationMapInspector } from './ApplicationMapInspector';
import { ApplicationMapSidePanel } from './ApplicationMapSidePanel';
import { createApplicationMapRuntime } from './runtime';
import {
  clearApplicationMapEditorSnapshot,
  setApplicationMapEditorSnapshot,
  type ApplicationMapEditorController,
} from './store';

function createController(): ApplicationMapEditorController {
  return {
    addNode: vi.fn(),
    deleteNode: vi.fn(),
    duplicateNode: vi.fn(),
    updateNode: vi.fn(),
    acceptObservedNode: vi.fn(),
    selectNode: vi.fn(),
    focusNode: vi.fn(),
    scan: vi.fn(async () => undefined),
    save: vi.fn(async () => undefined),
    confirmBaseline: vi.fn(async () => undefined),
    restoreBaseline: vi.fn(),
    autoLayout: vi.fn(),
    setShowApiNodes: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    exportDraft: vi.fn(),
    askAi: vi.fn(async () => undefined),
  };
}

afterEach(() => {
  cleanup();
  clearApplicationMapEditorSnapshot();
});

describe('application map side panels', () => {
  it('shows unlinked resources and the selected node baseline diff', () => {
    const baselineGraph = createEmptyApplicationMapGraph('app-1', '示例应用 · 应用地图');
    baselineGraph.nodes.push({
      id: 'page-1',
      kind: 'page',
      title: '事项列表',
      position: { x: 0, y: 0 },
      spec: createEmptyApplicationMapNodeSpec(),
      syncStatus: 'in-sync',
    });
    const graph = cloneApplicationMapValue(baselineGraph);
    graph.nodes[0]!.spec.summaryMarkdown = '草稿中补充的业务说明';
    graph.unlinkedResources.push({
      id: 'file-orphan',
      name: '未挂接详情页',
      type: 'page',
      path: '/事项管理/未挂接详情.page.json',
    });
    const runtime = createApplicationMapRuntime(graph, { mutationVersion: 1, savedVersion: 0 });
    const baselineDiff = new ApplicationMapBaselineDiffIndex(
      baselineGraph,
      diffApplicationMapGraphs(baselineGraph, graph),
    ).snapshot();

    setApplicationMapEditorSnapshot({
      applicationId: 'app-1',
      state: {
        schemaVersion: 1,
        revision: 3,
        draft: graph,
        baseline: {
          version: 2,
          confirmedAt: '2026-08-10T00:00:00.000Z',
          confirmedBy: 'tester',
          graph: baselineGraph,
        },
      },
      runtime,
      baselineDiff,
      get graph() {
        throw new Error('runtime inspector must not materialize the compatibility graph');
      },
      selectedNodeId: 'page-1',
      loading: false,
      scanning: false,
      saving: false,
      dirty: true,
      conflict: false,
      remoteUpdateAvailable: false,
      canUndo: true,
      canRedo: false,
      statusText: '有未保存修改',
      controller: createController(),
    });

    render(
      <>
        <ApplicationMapSidePanel />
        <ApplicationMapInspector />
      </>,
    );

    expect(screen.getByText('未挂接资源')).toBeInTheDocument();
    expect(screen.getByText('未挂接详情页')).toBeInTheDocument();
    expect(screen.getByText('基线差异')).toBeInTheDocument();
    expect(screen.getByText('相对基线已修改')).toBeInTheDocument();
    expect(screen.getByText('1 个节点 · 0 条关系')).toBeInTheDocument();
  });

  it('keeps the graph-only baseline diff as a compatibility fallback', () => {
    const baselineGraph = createEmptyApplicationMapGraph('legacy');
    baselineGraph.nodes = [
      {
        id: 'legacy-page',
        kind: 'page',
        title: '旧页面',
        position: { x: 0, y: 0 },
        spec: createEmptyApplicationMapNodeSpec(),
        syncStatus: 'in-sync',
      },
    ];
    const graph = cloneApplicationMapValue(baselineGraph);
    graph.nodes[0]!.title = '旧页面（已修改）';
    setApplicationMapEditorSnapshot({
      applicationId: 'legacy',
      state: {
        schemaVersion: 1,
        revision: 1,
        draft: graph,
        baseline: {
          version: 1,
          confirmedAt: '2026-08-10T00:00:00.000Z',
          confirmedBy: 'tester',
          graph: baselineGraph,
        },
      },
      graph,
      selectedNodeId: 'legacy-page',
      loading: false,
      scanning: false,
      saving: false,
      dirty: true,
      conflict: false,
      remoteUpdateAvailable: false,
      canUndo: false,
      canRedo: false,
      statusText: '有未保存修改',
      controller: createController(),
    });

    render(<ApplicationMapInspector />);

    expect(screen.getByText('相对基线已修改')).toBeInTheDocument();
    expect(screen.getByText('1 个节点 · 0 条关系')).toBeInTheDocument();
  });
});
