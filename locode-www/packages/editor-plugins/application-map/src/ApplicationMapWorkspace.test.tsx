import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cloneApplicationMapValue,
  createEmptyApplicationMapGraph,
  createEmptyApplicationMapNodeSpec,
  type ApplicationMapState,
} from '@shenbi/application-map';
import type {
  CanvasRendererHostRuntime,
  PluginContext,
  WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';

const flowInstance = vi.hoisted(() => ({
  getZoom: vi.fn(() => 1),
  fitView: vi.fn(async () => true),
  zoomIn: vi.fn(async () => true),
  zoomOut: vi.fn(async () => true),
  zoomTo: vi.fn(async () => true),
  setCenter: vi.fn(async () => true),
  screenToFlowPosition: vi.fn(({ x, y }: { x: number; y: number }) => ({ x, y })),
}));

vi.mock('@xyflow/react', async () => {
  const ReactModule = await import('react');
  return {
    ReactFlowProvider: ({ children }: { children?: React.ReactNode }) =>
      ReactModule.createElement(ReactModule.Fragment, null, children),
    ReactFlow: ({
      children,
      onInit,
    }: {
      children?: React.ReactNode;
      onInit?: (value: unknown) => void;
    }) => {
      ReactModule.useEffect(() => {
        onInit?.(flowInstance);
      }, [onInit]);
      return ReactModule.createElement('div', { 'data-testid': 'application-map-flow' }, children);
    },
    Background: () => null,
    Controls: () => null,
    Handle: () => null,
    BackgroundVariant: { Lines: 'lines' },
    MarkerType: { ArrowClosed: 'arrow-closed' },
    Position: { Left: 'left', Right: 'right' },
  };
});

vi.mock('@shenbi/editor-ui', async () => {
  const ReactModule = await import('react');
  return {
    CanvasToolRail: () => ReactModule.createElement('div', { 'data-testid': 'tool-rail' }),
    CanvasZoomHud: () => ReactModule.createElement('div', { 'data-testid': 'zoom-hud' }),
    exportElementAsPng: vi.fn(async () => undefined),
  };
});

import { ApplicationMapWorkspace } from './ApplicationMapWorkspace';
import {
  clearApplicationMapEditorSnapshot,
  getApplicationMapEditorSnapshot,
  useApplicationMapEditorSnapshot,
} from './store';

function createState(): ApplicationMapState {
  const draft = createEmptyApplicationMapGraph('app-1', '示例应用 · 应用地图');
  draft.nodes.push({
    id: 'application',
    kind: 'application',
    title: '示例应用',
    position: { x: 0, y: 0 },
    spec: createEmptyApplicationMapNodeSpec(),
    observed: {
      fingerprint: 'observed-application',
      scannedAt: '2026-08-10T00:00:00.000Z',
    },
    syncStatus: 'in-sync',
  });
  return {
    schemaVersion: 1,
    revision: 2,
    draft,
    baseline: {
      version: 1,
      confirmedAt: '2026-08-10T00:00:00.000Z',
      confirmedBy: 'tester',
      graph: cloneApplicationMapValue(draft),
    },
  };
}

function createHarness(options: { conflictOnSave?: boolean } = {}) {
  let state = createState();
  const request = vi.fn(
    async (path: string, requestOptions?: { method?: string; body?: unknown }) => {
      const method = requestOptions?.method ?? 'GET';
      if (path === '/app/module/applicationMap/app-1' && method === 'GET') {
        return cloneApplicationMapValue(state);
      }
      if (path === '/app/module/applicationMap/app-1' && method === 'PUT') {
        if (options.conflictOnSave) {
          throw Object.assign(new Error('APPLICATION_MAP_REVISION_CONFLICT'), { status: 409 });
        }
        const body = requestOptions?.body as {
          expectedRevision: number;
          draft: ApplicationMapState['draft'];
        };
        expect(body.expectedRevision).toBe(state.revision);
        state = {
          ...state,
          revision: state.revision + 1,
          draft: cloneApplicationMapValue(body.draft),
        };
        return cloneApplicationMapValue(state);
      }
      if (path === '/app/module/applicationMap/app-1/baseline' && method === 'POST') {
        state = {
          ...state,
          revision: state.revision + 1,
          baseline: {
            version: (state.baseline?.version ?? 0) + 1,
            confirmedAt: '2026-08-10T01:00:00.000Z',
            confirmedBy: 'tester',
            graph: cloneApplicationMapValue(state.draft),
          },
        };
        return cloneApplicationMapValue(state);
      }
      throw new Error(`Unexpected request: ${method} ${path}`);
    },
  );
  const execute = vi.fn(async () => ({ accepted: true }));
  const context: PluginContext = {
    backend: { applicationId: 'app-1', request: request as never },
    commands: { execute },
    dialogs: { confirm: vi.fn(async () => true) },
    notifications: {
      info: vi.fn(),
      success: vi.fn(),
      warning: vi.fn(),
      error: vi.fn(),
    },
  };
  const tab: WorkbenchViewRenderContext = {
    fileId: 'workbench:application-map.workspace:app-1',
    fileName: '网站地图',
    viewId: 'application-map.workspace',
    instanceId: 'app-1',
    requestInspectorTab: vi.fn(),
  };
  return { context, execute, request, tab };
}

afterEach(() => {
  cleanup();
  clearApplicationMapEditorSnapshot();
  vi.clearAllMocks();
});

describe('ApplicationMapWorkspace', () => {
  it('does not re-register the canvas runtime when the host recreates the tab context', async () => {
    const harness = createHarness();
    const onRuntimeReady = vi.fn();

    function RuntimeHost() {
      const [, setRuntime] = React.useState<CanvasRendererHostRuntime | null>(null);
      const handleRuntimeReady = React.useCallback((runtime: CanvasRendererHostRuntime | null) => {
        onRuntimeReady(runtime);
        setRuntime(runtime);
      }, []);
      const tab = { ...harness.tab, onCanvasRuntimeReady: handleRuntimeReady };

      return <ApplicationMapWorkspace pluginContext={harness.context} tab={tab} />;
    }

    render(<RuntimeHost />);

    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));
    expect(onRuntimeReady).toHaveBeenCalledTimes(1);
    expect(onRuntimeReady).toHaveBeenLastCalledWith(
      expect.objectContaining({ getScale: expect.any(Function) }),
    );
  });

  it('does not republish the editor snapshot when a subscribed host recreates the tab context', async () => {
    const harness = createHarness();

    function SnapshotHost() {
      const snapshot = useApplicationMapEditorSnapshot();
      const tab = { ...harness.tab };

      return (
        <>
          <span data-testid="application-map-host-status">{snapshot.statusText}</span>
          <ApplicationMapWorkspace pluginContext={harness.context} tab={tab} />
        </>
      );
    }

    render(<SnapshotHost />);

    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));
    expect(getApplicationMapEditorSnapshot().statusText).toBe('已保存 · r2');
  });

  it('does not turn an in-sync scanned node into drift when only its specification changes', async () => {
    const harness = createHarness();
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    act(() => {
      getApplicationMapEditorSnapshot().controller?.updateNode('application', (node) => ({
        ...node,
        spec: { ...node.spec, summaryMarkdown: '人工维护的业务说明' },
      }));
    });

    expect(
      getApplicationMapEditorSnapshot().graph?.nodes.find((node) => node.id === 'application')
        ?.syncStatus,
    ).toBe('in-sync');
  });

  it('supports CRUD, undo/redo, save, baseline, AI prefill and safe remote refresh', async () => {
    const harness = createHarness();
    render(
      <ApplicationMapWorkspace
        pluginContext={harness.context}
        tab={harness.tab}
        applicationName="示例应用"
      />,
    );

    await waitFor(() => expect(getApplicationMapEditorSnapshot().statusText).toBe('已保存 · r2'));
    const initialGetCount = harness.request.mock.calls.filter(
      ([path, options]) => path === '/app/module/applicationMap/app-1' && !options?.method,
    ).length;

    act(() => {
      getApplicationMapEditorSnapshot().controller?.addNode(
        'page',
        { x: 320, y: 0 },
        'application',
      );
    });
    await waitFor(() => expect(getApplicationMapEditorSnapshot().graph?.nodes).toHaveLength(2));
    const pageId = getApplicationMapEditorSnapshot().selectedNodeId!;
    expect(getApplicationMapEditorSnapshot().graph?.edges[0]).toMatchObject({
      source: 'application',
      target: pageId,
      relation: 'contains',
    });
    expect(getApplicationMapEditorSnapshot().canUndo).toBe(true);

    act(() => {
      getApplicationMapEditorSnapshot().controller?.updateNode(pageId, (node) => ({
        ...node,
        title: '会议列表',
      }));
      getApplicationMapEditorSnapshot().controller?.undo();
    });
    await waitFor(() => {
      expect(
        getApplicationMapEditorSnapshot().graph?.nodes.find((node) => node.id === pageId)?.title,
      ).toBe('新页面');
    });
    act(() => getApplicationMapEditorSnapshot().controller?.redo());
    await waitFor(() => {
      expect(
        getApplicationMapEditorSnapshot().graph?.nodes.find((node) => node.id === pageId)?.title,
      ).toBe('会议列表');
    });

    await act(async () => {
      await getApplicationMapEditorSnapshot().controller?.save();
    });
    await waitFor(() => expect(getApplicationMapEditorSnapshot().statusText).toBe('已保存 · r3'));

    await act(async () => {
      await getApplicationMapEditorSnapshot().controller?.confirmBaseline();
    });
    await waitFor(() => expect(getApplicationMapEditorSnapshot().state?.baseline?.version).toBe(2));

    await act(async () => {
      await getApplicationMapEditorSnapshot().controller?.askAi('selection');
    });
    expect(harness.execute).toHaveBeenNthCalledWith(1, 'workbench.openAuxiliaryPanel', {
      panelId: 'locode-ai-agents',
    });
    expect(harness.execute).toHaveBeenNthCalledWith(
      2,
      'locode.aiAgents.compose',
      expect.objectContaining({
        applicationId: 'app-1',
        applicationMapRevision: 4,
        selectedNodeIds: [pageId],
      }),
    );

    act(() => {
      window.dispatchEvent(
        new CustomEvent('application-map-updated', { detail: { applicationId: 'app-1' } }),
      );
    });
    await waitFor(() => {
      const getCount = harness.request.mock.calls.filter(
        ([path, options]) => path === '/app/module/applicationMap/app-1' && !options?.method,
      ).length;
      expect(getCount).toBe(initialGetCount + 1);
    });

    act(() => getApplicationMapEditorSnapshot().controller?.addNode('module'));
    const getCountBeforeDirtyEvent = harness.request.mock.calls.filter(
      ([path, options]) => path === '/app/module/applicationMap/app-1' && !options?.method,
    ).length;
    act(() => {
      window.dispatchEvent(
        new CustomEvent('application-map-updated', { detail: { applicationId: 'app-1' } }),
      );
    });
    await waitFor(() => expect(getApplicationMapEditorSnapshot().remoteUpdateAvailable).toBe(true));
    expect(
      harness.request.mock.calls.filter(
        ([path, options]) => path === '/app/module/applicationMap/app-1' && !options?.method,
      ),
    ).toHaveLength(getCountBeforeDirtyEvent);
  });

  it('keeps the local draft and pauses saving after a 409 conflict', async () => {
    const harness = createHarness({ conflictOnSave: true });
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    act(() => getApplicationMapEditorSnapshot().controller?.addNode('page'));
    const localNodeCount = getApplicationMapEditorSnapshot().graph?.nodes.length;
    await act(async () => {
      await getApplicationMapEditorSnapshot().controller?.save();
    });

    await waitFor(() => expect(getApplicationMapEditorSnapshot().conflict).toBe(true));
    expect(getApplicationMapEditorSnapshot().dirty).toBe(true);
    expect(getApplicationMapEditorSnapshot().graph?.nodes).toHaveLength(localNodeCount ?? 0);
  });
});
