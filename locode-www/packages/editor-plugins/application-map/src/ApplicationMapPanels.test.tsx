import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cloneApplicationMapValue,
  createEmptyApplicationMapGraph,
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
    addFeature: vi.fn(),
    deleteFeature: vi.fn(),
    updateFeature: vi.fn(),
    moveFeature: vi.fn(),
    deleteNode: vi.fn(),
    duplicateNode: vi.fn(),
    updateNode: vi.fn(),
    acceptObservedNode: vi.fn(),
    selectNode: vi.fn(),
    selectFeature: vi.fn(),
    focusNode: vi.fn(),
    scan: vi.fn(async () => undefined),
    save: vi.fn(async () => undefined),
    confirmBaseline: vi.fn(async () => undefined),
    restoreBaseline: vi.fn(),
    autoLayout: vi.fn(),
    setImplementationExpanded: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    exportDraft: vi.fn(),
    askAi: vi.fn(async () => undefined),
    rebuildLegacy: vi.fn(async () => undefined),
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
      kind: 'surface',
      surfaceKind: 'page',
      title: '事项列表',
      position: { x: 0, y: 0 },
      descriptionMarkdown: '',
      features: [],
      syncStatus: 'in-sync',
    });
    const graph = cloneApplicationMapValue(baselineGraph);
    graph.nodes[0]!.descriptionMarkdown = '草稿中补充的业务说明';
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
        schemaVersion: 2,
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
      implementationExpanded: false,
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
    expect(screen.getByText('1 项变化')).toBeInTheDocument();
  });

  it('keeps the graph-only baseline diff as a compatibility fallback', () => {
    const baselineGraph = createEmptyApplicationMapGraph('legacy');
    baselineGraph.nodes = [
      {
        id: 'legacy-page',
        kind: 'surface',
        surfaceKind: 'page',
        title: '旧页面',
        position: { x: 0, y: 0 },
        descriptionMarkdown: '',
        features: [],
        syncStatus: 'in-sync',
      },
    ];
    const graph = cloneApplicationMapValue(baselineGraph);
    graph.nodes[0]!.title = '旧页面（已修改）';
    setApplicationMapEditorSnapshot({
      applicationId: 'legacy',
      state: {
        schemaVersion: 2,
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
      implementationExpanded: false,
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

    expect(screen.getByText('1 项变化')).toBeInTheDocument();
  });

  it('reorders surface features with one drag transaction', () => {
    const graph = createEmptyApplicationMapGraph('app-1');
    graph.nodes = [
      {
        id: 'page-1',
        kind: 'surface',
        surfaceKind: 'page',
        title: '事项列表',
        position: { x: 0, y: 0 },
        descriptionMarkdown: '',
        features: [
          {
            id: 'feature-a',
            title: '功能 A',
            descriptionMarkdown: '',
            origin: 'manual',
            syncStatus: 'planned',
          },
          {
            id: 'feature-b',
            title: '功能 B',
            descriptionMarkdown: '',
            origin: 'manual',
            syncStatus: 'planned',
          },
        ],
        syncStatus: 'planned',
      },
    ];
    const controller = createController();
    setApplicationMapEditorSnapshot({
      applicationId: 'app-1',
      runtime: createApplicationMapRuntime(graph),
      selectedNodeId: 'page-1',
      implementationExpanded: false,
      loading: false,
      scanning: false,
      saving: false,
      dirty: false,
      conflict: false,
      remoteUpdateAvailable: false,
      canUndo: false,
      canRedo: false,
      statusText: '已保存',
      controller,
    });
    render(<ApplicationMapInspector />);

    const first = screen.getByRole('button', { name: /功能 A/ });
    const second = screen.getByRole('button', { name: /功能 B/ });
    fireEvent.dragStart(first);
    fireEvent.dragOver(second);
    fireEvent.drop(second);

    expect(controller.moveFeature).toHaveBeenCalledOnce();
    expect(controller.moveFeature).toHaveBeenCalledWith('page-1', 'feature-a', 1);
  });
});
