import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { ERCanvasRenderer } from './ErCanvas';
import { useDatabaseErStore } from '../store';
import type { DatabaseERDocument } from '../types';

const reactFlowMockState = vi.hoisted(() => ({
  props: undefined as Record<string, unknown> | undefined,
  instance: {
    fitView: vi.fn(),
    setViewport: vi.fn(),
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    zoomTo: vi.fn(),
    screenToFlowPosition: vi.fn(() => ({ x: 0, y: 0 })),
    toObject: vi.fn(() => ({ viewport: { x: 0, y: 0, zoom: 1 } })),
  },
}));

const toolRailMockState = vi.hoisted(() => ({
  props: undefined as
    | { actions?: Array<{ id: string; disabled?: boolean; onClick?: () => void }> }
    | undefined,
}));

vi.mock('@xyflow/react', async () => {
  const ReactModule = await import('react');
  const actual = await vi.importActual<typeof import('@xyflow/react')>('@xyflow/react');
  return {
    ...actual,
    ReactFlow: (props: Record<string, unknown>) => {
      reactFlowMockState.props = props;
      return ReactModule.createElement('div', { 'data-testid': 'react-flow' }, props.children);
    },
  };
});

vi.mock('@shenbi/editor-ui', async () => {
  const ReactModule = await import('react');
  return {
    CanvasToolRail: (props: {
      actions?: Array<{ id: string; title: string; disabled?: boolean; onClick?: () => void }>;
    }) => {
      toolRailMockState.props = props;
      return ReactModule.createElement(
        'div',
        { 'data-testid': 'canvas-tool-rail' },
        props.actions?.map((action) =>
          ReactModule.createElement(
            'button',
            {
              key: action.id,
              type: 'button',
              disabled: Boolean(action.disabled),
              onClick: action.onClick,
            },
            action.title,
          ),
        ),
      );
    },
    CanvasZoomHud: (props: { onFit?: () => void }) =>
      ReactModule.createElement('button', { type: 'button', onClick: props.onFit }, 'zoom-fit'),
    exportElementAsPng: vi.fn(),
    useBackgroundTaskStore: (selector: (state: { tasks: Record<string, unknown> }) => unknown) =>
      selector({ tasks: {} }),
  };
});

function createDocument(): DatabaseERDocument {
  return {
    id: 'db-search-guard',
    name: '搜索保护库',
    nodes: [
      {
        id: 'table-blank-cert',
        type: 'table',
        position: { x: 100, y: 200 },
        data: {
          tableName: 'BLANK_CERT',
          tableLabelName: '空白证照',
          columns: [{ name: 'ID', type: 'NUMBER' }],
        },
      },
      {
        id: 'table-blank-application',
        type: 'table',
        position: { x: 420, y: 200 },
        data: {
          tableName: 'BLANK_CERT_APPLICATION',
          columns: [{ name: 'APPLY_ID', type: 'NUMBER' }],
        },
      },
      {
        id: 'table-users',
        type: 'table',
        position: { x: 760, y: 200 },
        data: {
          tableName: 'APPLY_USERINFO',
          tableLabelName: '申请人信息',
          columns: [{ name: 'USERID', type: 'VARCHAR2' }],
        },
      },
    ],
    edges: [
      {
        id: 'edge-blank-cert-application',
        type: 'relation',
        source: 'table-blank-cert',
        target: 'table-blank-application',
      },
    ],
    groups: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

function createContext(
  document: DatabaseERDocument,
  overrides?: {
    commands?: { execute: ReturnType<typeof vi.fn> };
    markDirty?: ReturnType<typeof vi.fn>;
    replaceDocument?: ReturnType<typeof vi.fn>;
  },
): CanvasRendererRenderContext {
  return {
    file: { id: 'db-search-guard-file', name: document.name, type: 'db' },
    content: document as unknown as Record<string, unknown>,
    surface: {},
    environment: {
      pluginContext: {
        commands: overrides?.commands ?? { execute: vi.fn() },
        notifications: {
          warning: vi.fn(),
          error: vi.fn(),
          success: vi.fn(),
        },
      },
    },
    canvasHost: {
      selection: {},
      editing: {},
      overlay: {},
      interaction: { onRuntimeReady: vi.fn() },
    },
    document: {
      markDirty: overrides?.markDirty ?? vi.fn(),
      replaceDocument: overrides?.replaceDocument ?? vi.fn(),
      onSaveRequest: vi.fn(() => () => undefined),
      onUndoRequest: vi.fn(() => () => undefined),
      onRedoRequest: vi.fn(() => () => undefined),
      reportUndoRedoState: vi.fn(),
    },
  } as unknown as CanvasRendererRenderContext;
}

function renderCanvas(options?: {
  document?: DatabaseERDocument;
  commands?: { execute: ReturnType<typeof vi.fn> };
  markDirty?: ReturnType<typeof vi.fn>;
  replaceDocument?: ReturnType<typeof vi.fn>;
}) {
  const document = options?.document ?? createDocument();
  const markDirty = options?.markDirty ?? vi.fn();
  const replaceDocument = options?.replaceDocument ?? vi.fn();
  const commands = options?.commands ?? { execute: vi.fn() };
  const context = createContext(document, { commands, markDirty, replaceDocument });

  const view = render(<ERCanvasRenderer context={context} />);
  return { ...view, context, document, markDirty, replaceDocument, commands };
}

async function activateSearch(text = 'BLANK') {
  fireEvent.change(screen.getByLabelText('搜索表'), { target: { value: text } });
  await waitFor(() => {
    expect(screen.getByText('2/3')).toBeInTheDocument();
  });
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  reactFlowMockState.props = undefined;
  reactFlowMockState.instance.fitView.mockClear();
  reactFlowMockState.instance.setViewport.mockClear();
  reactFlowMockState.instance.zoomIn.mockClear();
  reactFlowMockState.instance.zoomOut.mockClear();
  reactFlowMockState.instance.zoomTo.mockClear();
  reactFlowMockState.instance.toObject.mockClear();
  reactFlowMockState.instance.toObject.mockReturnValue({ viewport: { x: 0, y: 0, zoom: 1 } });
  toolRailMockState.props = undefined;
  useDatabaseErStore.setState({
    activeDatabaseId: undefined,
    documentsByFileId: {},
    selectedGroupByFileId: {},
    compareResultsByFileId: {},
    comparePanelOpenByFileId: {},
    compareFiltersByFileId: {},
    focusedCompareTableByFileId: {},
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ER canvas search guard', () => {
  it('uses a temporary search layout and keeps the document unchanged while search is active', async () => {
    const { document, markDirty, replaceDocument } = renderCanvas();
    act(() => {
      (reactFlowMockState.props?.onInit as (instance: unknown) => void)?.(
        reactFlowMockState.instance,
      );
    });

    await activateSearch();

    await waitFor(() => {
      const nodes = reactFlowMockState.props?.nodes as Array<{
        id: string;
        position: { x: number; y: number };
      }>;
      expect(nodes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'table-blank-cert',
            position: { x: 128, y: 112 },
          }),
        ]),
      );
    });

    const autoLayoutAction = toolRailMockState.props?.actions?.find(
      (action) => action.id === 'auto-layout',
    );
    expect(autoLayoutAction?.disabled).toBe(false);

    act(() => {
      autoLayoutAction?.onClick?.();
    });

    expect(replaceDocument).not.toHaveBeenCalled();
    expect(markDirty).not.toHaveBeenCalled();
    expect(document.nodes.map((node) => node.position)).toEqual([
      { x: 100, y: 200 },
      { x: 420, y: 200 },
      { x: 760, y: 200 },
    ]);
  });

  it('keeps search drags temporary and does not persist structural changes or viewport', async () => {
    const commands = { execute: vi.fn() };
    const { markDirty, replaceDocument } = renderCanvas({ commands });

    await activateSearch();

    expect(reactFlowMockState.props?.nodesDraggable).toBe(true);
    expect(reactFlowMockState.props?.nodesConnectable).toBe(false);
    expect(reactFlowMockState.props?.deleteKeyCode).toBeNull();

    act(() => {
      (reactFlowMockState.props?.onNodesChange as (changes: unknown[]) => void)?.([
        { id: 'table-blank-cert', type: 'position', position: { x: 999, y: 999 } },
      ]);
      (reactFlowMockState.props?.onEdgesChange as (changes: unknown[]) => void)?.([
        { id: 'edge-blank-cert-application', type: 'remove' },
      ]);
      (reactFlowMockState.props?.onConnect as (connection: unknown) => void)?.({
        source: 'table-blank-cert',
        target: 'table-blank-application',
      });
      (reactFlowMockState.props?.onMoveEnd as (event: unknown, viewport: unknown) => void)?.(
        undefined,
        { x: -240, y: -120, zoom: 0.5 },
      );
    });

    await waitFor(() => {
      const nodes = reactFlowMockState.props?.nodes as Array<{
        id: string;
        position: { x: number; y: number };
      }>;
      expect(nodes.find((node) => node.id === 'table-blank-cert')?.position).toEqual({
        x: 999,
        y: 999,
      });
    });

    expect(replaceDocument).not.toHaveBeenCalled();
    expect(markDirty).not.toHaveBeenCalled();
    expect(commands.execute).not.toHaveBeenCalledWith(
      'locode.database.persistProjectionPositions',
      expect.anything(),
    );
  });

  it('restores persisted positions and viewport after clearing search', async () => {
    const { replaceDocument } = renderCanvas();
    act(() => {
      (reactFlowMockState.props?.onInit as (instance: unknown) => void)?.(
        reactFlowMockState.instance,
      );
    });

    await activateSearch();

    act(() => {
      (reactFlowMockState.props?.onMoveEnd as (event: unknown, viewport: unknown) => void)?.(
        undefined,
        { x: -240, y: -120, zoom: 0.5 },
      );
      (reactFlowMockState.props?.onNodesChange as (changes: unknown[]) => void)?.([
        { id: 'table-blank-cert', type: 'position', position: { x: 999, y: 999 } },
      ]);
    });

    fireEvent.change(screen.getByLabelText('搜索表'), { target: { value: '' } });

    await waitFor(() => {
      const nodes = reactFlowMockState.props?.nodes as Array<{
        id: string;
        position: { x: number; y: number };
      }>;
      expect(nodes.map((node) => node.position)).toEqual([
        { x: 100, y: 200 },
        { x: 420, y: 200 },
        { x: 760, y: 200 },
      ]);
    });

    expect(reactFlowMockState.instance.setViewport).toHaveBeenLastCalledWith(
      { x: 0, y: 0, zoom: 1 },
      { duration: 0 },
    );
    expect(replaceDocument).not.toHaveBeenCalled();
  });

  it('fits only the filtered table nodes while search is active', async () => {
    renderCanvas();
    act(() => {
      (reactFlowMockState.props?.onInit as (instance: unknown) => void)?.(
        reactFlowMockState.instance,
      );
    });

    await activateSearch();

    act(() => {
      (
        toolRailMockState.props?.actions?.find((action) => action.id === 'fit')?.onClick ?? vi.fn()
      )();
    });

    expect(reactFlowMockState.instance.fitView).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: [{ id: 'table-blank-cert' }, { id: 'table-blank-application' }],
      }),
    );
  });
});
