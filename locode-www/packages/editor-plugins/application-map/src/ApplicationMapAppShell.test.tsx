import React from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cloneApplicationMapValue,
  createEmptyApplicationMapGraph,
  type ApplicationMapState,
} from '@shenbi/application-map';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { AppShell } from '@shenbi/editor-ui';

const flowInstance = vi.hoisted(() => ({
  getZoom: vi.fn(() => 1),
  getViewport: vi.fn(() => ({ x: 0, y: 0, zoom: 1 })),
  fitBounds: vi.fn(async () => true),
  fitView: vi.fn(async () => true),
  zoomIn: vi.fn(async () => true),
  zoomOut: vi.fn(async () => true),
  zoomTo: vi.fn(async () => true),
  setCenter: vi.fn(async () => true),
  setViewport: vi.fn(async () => true),
  screenToFlowPosition: vi.fn(({ x, y }: { x: number; y: number }) => ({ x, y })),
}));
const reactFlowStore = vi.hoisted(() => ({
  state: {
    nodes: [],
    nodeLookup: new Map(),
    elevateNodesOnSelect: true,
  },
  setState(partial: Record<string, unknown>) {
    Object.assign(this.state, partial);
  },
}));

vi.mock('@xyflow/react', async () => {
  const ReactModule = await import('react');
  const actual = await vi.importActual<typeof import('@xyflow/react')>('@xyflow/react');
  return {
    ...actual,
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
    useStoreApi: () => ({
      getState: () => reactFlowStore.state,
      setState: (partial: Record<string, unknown>) => reactFlowStore.setState(partial),
    }),
  };
});

import { APPLICATION_MAP_WORKBENCH_VIEW_ID } from './constants';
import { createApplicationMapPlugin } from './plugin';
import { clearApplicationMapEditorSnapshot, getApplicationMapEditorSnapshot } from './store';

function createState(): ApplicationMapState {
  return {
    schemaVersion: 2,
    revision: 2,
    draft: createEmptyApplicationMapGraph('app-1', '示例应用 · 应用地图'),
  };
}

afterEach(() => {
  cleanup();
  clearApplicationMapEditorSnapshot();
  vi.clearAllMocks();
});

describe('Application Map AppShell integration', () => {
  it('opens inside the real AppShell without canvas-runtime or snapshot update loops', async () => {
    const state = createState();
    const request = vi.fn(async (path: string, options?: { method?: string }) => {
      if (path === '/app/module/applicationMap/app-1' && (options?.method ?? 'GET') === 'GET') {
        return cloneApplicationMapValue(state);
      }
      throw new Error(`Unexpected request: ${options?.method ?? 'GET'} ${path}`);
    });
    const pluginContext: PluginContext = {
      backend: { applicationId: 'app-1', request: request as never },
    };
    const tab = {
      kind: 'workbench' as const,
      fileId: 'workbench:application-map.workspace:app-1',
      fileName: '网站地图',
      viewId: APPLICATION_MAP_WORKBENCH_VIEW_ID,
      instanceId: 'app-1',
      isDirty: false,
    };

    render(
      <AppShell
        workspaceId="application-map-shell-test"
        tabs={[tab]}
        activeTabId={tab.fileId}
        plugins={[createApplicationMapPlugin({ applicationName: '示例应用' })]}
        pluginContext={pluginContext}
      >
        <div>Canvas fallback</div>
      </AppShell>,
    );

    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));
    expect(getApplicationMapEditorSnapshot()).toMatchObject({
      applicationId: 'app-1',
      statusText: '已保存 · r2',
    });
    expect(request).toHaveBeenCalled();
    expect(request.mock.calls.length).toBeLessThanOrEqual(2);
  });
});
