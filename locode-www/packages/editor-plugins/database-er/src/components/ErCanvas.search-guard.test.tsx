import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CanvasRendererHostRuntime,
  CanvasRendererRenderContext,
} from '@shenbi/editor-plugin-api';
import { ERCanvasRenderer } from './ErCanvas';
import { compareDatabaseSchemas, computePhysicalDrift, createMockRemoteSnapshot } from '../compare';
import { createDatabaseSchemaBundle } from '../adapters';
import { useDatabaseErStore } from '../store';
import type { DatabaseERDocument } from '../types';

type SaveRequestCallback = () => void | Promise<void>;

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

function createManyTablesDocument(tableCount: number): DatabaseERDocument {
  return {
    id: 'db-auto-layout',
    name: '自动布局库',
    nodes: Array.from({ length: tableCount }, (_, index) => ({
      id: `table-${index + 1}`,
      type: 'table',
      position: { x: 96, y: 80 + index * 120 },
      data: {
        tableName: `TABLE_${index + 1}`,
        tableLabelName: `表 ${index + 1}`,
        columns: Array.from({ length: 4 }, (__, columnIndex) => ({
          name: `COL_${columnIndex + 1}`,
          type: 'VARCHAR',
        })),
      },
    })),
    edges: [],
    groups: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

function createRelationHighlightDocument(): DatabaseERDocument {
  const document = createDocument();
  return {
    ...document,
    nodes: document.nodes.map((node) => {
      if (node.id === 'table-blank-cert') {
        return {
          ...node,
          data: {
            ...node.data,
            columns: [
              { name: 'ID', type: 'NUMBER' },
              { name: 'CERT_CODE', displayName: 'certCode', type: 'VARCHAR2' },
            ],
          },
        };
      }
      if (node.id === 'table-blank-application') {
        return {
          ...node,
          data: {
            ...node.data,
            columns: [
              {
                name: 'blank_cert_id',
                displayName: 'blankCertId',
                propertyName: 'blankCertId',
                type: 'NUMBER',
              },
              { name: 'APPLY_ID', type: 'NUMBER' },
            ],
          },
        };
      }
      return node;
    }),
    edges: [
      {
        id: 'edge-blank-cert-application',
        type: 'relation',
        source: 'table-blank-cert',
        target: 'table-blank-application',
        data: {
          relationName: 'fk_blank_application_cert',
          relationDetail: {
            ID: 'blank_cert_id',
          },
        },
      },
    ],
  };
}

function createLocodeResourceDocument(document: DatabaseERDocument = createDocument()) {
  return {
    ...document,
    locodeResource: {
      applicationId: 'app-1',
      serviceId: 'resource-1',
      moduleId: 'app-1_resource-1',
      serviceName: document.name,
    },
  };
}

function seedLocodeResourceStore(document: DatabaseERDocument) {
  useDatabaseErStore.setState({
    documentsByFileId: {
      'db-search-guard-file': document,
    },
    compareResultsByFileId: {
      'db-search-guard-file': compareDatabaseSchemas(document, createMockRemoteSnapshot(document)),
    },
  });
}

function createPublishedBlankCertSchemaBundle(document: DatabaseERDocument) {
  const table = document.nodes.find((node) => node.data.tableName === 'BLANK_CERT');
  if (!table) {
    throw new Error('missing BLANK_CERT table');
  }
  const metadata = {
    id: 'metadata-resource-1',
    name: 'metadata-resource-1',
    tables: [
      {
        id: 'metadata-blank-cert',
        tableName: table.data.tableName,
        tableLabelName: table.data.tableLabelName,
        position: { ...table.position },
        columns: table.data.columns.map((column) => ({ ...column })),
      },
    ],
  };
  const physical = {
    id: 'physical-resource-1',
    name: 'physical-resource-1',
    tables: [
      {
        id: 'physical-blank-cert',
        tableName: table.data.tableName,
        tableLabelName: table.data.tableLabelName,
        position: { ...table.position },
        columns: table.data.columns.map((column) => ({ ...column })),
      },
    ],
  };

  return createDatabaseSchemaBundle({
    scannedAt: '2026-06-30T05:00:00.000Z',
    draft: {
      id: 'draft-resource-1',
      name: 'draft-resource-1',
      tables: [
        {
          id: 'draft-blank-cert',
          tableName: table.data.tableName,
          tableLabelName: table.data.tableLabelName,
          publishStatus: 'P',
          position: { ...table.position },
          columns: table.data.columns.map((column) => ({ ...column })),
        },
      ],
    },
    metadata,
    physical,
    physicalDrift: computePhysicalDrift(metadata, physical),
  });
}

function createContext(
  document: DatabaseERDocument,
  overrides?: {
    commands?: { execute: ReturnType<typeof vi.fn> };
    content?: unknown;
    markDirty?: ReturnType<typeof vi.fn>;
    replaceDocument?: ReturnType<typeof vi.fn>;
    saveCallbacks?: SaveRequestCallback[];
    isDirty?: boolean;
  },
): CanvasRendererRenderContext {
  return {
    file: {
      id: 'db-search-guard-file',
      name: document.name,
      type: 'db',
      ...(overrides?.isDirty !== undefined ? { isDirty: overrides.isDirty } : {}),
    },
    content: (overrides?.content ?? document) as unknown as Record<string, unknown>,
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
      onSaveRequest: vi.fn((callback: SaveRequestCallback) => {
        const callbacks = overrides?.saveCallbacks;
        callbacks?.push(callback);
        return () => {
          const index = callbacks?.indexOf(callback) ?? -1;
          if (callbacks && index >= 0) {
            callbacks.splice(index, 1);
          }
        };
      }),
      onUndoRequest: vi.fn(() => () => undefined),
      onRedoRequest: vi.fn(() => () => undefined),
      reportUndoRedoState: vi.fn(),
    },
  } as unknown as CanvasRendererRenderContext;
}

function renderCanvas(options?: {
  document?: DatabaseERDocument;
  content?: unknown;
  commands?: { execute: ReturnType<typeof vi.fn> };
  markDirty?: ReturnType<typeof vi.fn>;
  replaceDocument?: ReturnType<typeof vi.fn>;
  isDirty?: boolean;
}) {
  const document = options?.document ?? createDocument();
  const markDirty = options?.markDirty ?? vi.fn();
  const replaceDocument = options?.replaceDocument ?? vi.fn();
  const commands = options?.commands ?? { execute: vi.fn() };
  const saveCallbacks: SaveRequestCallback[] = [];
  const context = createContext(document, {
    commands,
    content: options?.content,
    markDirty,
    replaceDocument,
    saveCallbacks,
    ...(options?.isDirty !== undefined ? { isDirty: options.isDirty } : {}),
  });

  const view = render(<ERCanvasRenderer context={context} />);
  return { ...view, context, document, markDirty, replaceDocument, commands, saveCallbacks };
}

function getAutoLayoutAction() {
  const autoLayoutAction = toolRailMockState.props?.actions?.find(
    (action) => action.id === 'auto-layout',
  );
  expect(autoLayoutAction).toBeDefined();
  return autoLayoutAction!;
}

async function waitForAutoLayoutActionEnabled() {
  await waitFor(() => {
    expect(getAutoLayoutAction().disabled).toBe(false);
  });
  return getAutoLayoutAction();
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((innerResolve, innerReject) => {
    resolve = innerResolve;
    reject = innerReject;
  });
  return { promise, resolve, reject };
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
  it('renders a compact status legend and expands all color meanings', async () => {
    const { container } = renderCanvas();

    const trigger = screen.getByRole('button', { name: '状态颜色图例' });
    expect(trigger).toHaveTextContent('图例');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelectorAll('.er-status-legend__preview-dot')).toHaveLength(3);

    fireEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const legend = screen.getByRole('region', { name: 'ER 状态颜色图例' });
    const expectedItems = [
      ['synced', '已一致', '草稿、元数据、真实库已对齐。'],
      ['local_only', '草稿新增', '仅草稿存在，待发布到真实库。'],
      ['different', '有差异', '表或字段结构存在差异。'],
      ['out_of_sync', '未对齐', '真实库或元数据单边存在，需要同步处理。'],
      ['deleted_intent', '删除/缺失', '删除意图或真实库缺失。'],
    ] as const;

    for (const [status, label, description] of expectedItems) {
      const item = within(legend).getByTestId(`er-status-legend-item-${status}`);
      expect(item).toHaveClass(`er-status-legend__item--${status}`);
      expect(within(item).getByText(label)).toBeInTheDocument();
      expect(within(item).getByText(description)).toBeInTheDocument();
    }
  });

  it('emphasizes a clicked relation edge and highlights mapped fields on both tables', async () => {
    const document = createRelationHighlightDocument();
    renderCanvas({ document });

    await waitFor(() => {
      expect(reactFlowMockState.props?.edges as unknown[]).toHaveLength(1);
    });

    const edge = (reactFlowMockState.props?.edges as Array<{ id: string; data?: unknown }>)[0];
    const stopPropagation = vi.fn();
    act(() => {
      (
        reactFlowMockState.props?.onEdgeClick as (
          event: { stopPropagation: () => void },
          edge: unknown,
        ) => void
      )?.({ stopPropagation }, edge);
    });

    await waitFor(() => {
      const edges = reactFlowMockState.props?.edges as Array<{
        id: string;
        data?: { isEmphasized?: boolean };
      }>;
      expect(edges[0]?.data?.isEmphasized).toBe(true);
    });
    expect(stopPropagation).toHaveBeenCalledTimes(1);

    const nodes = reactFlowMockState.props?.nodes as Array<{
      id: string;
      data: {
        isRelationHighlighted?: boolean;
        relationHighlightedColumnNames?: string[];
      };
    }>;
    expect(nodes.find((node) => node.id === 'table-blank-cert')?.data).toMatchObject({
      isRelationHighlighted: true,
      relationHighlightedColumnNames: ['ID'],
    });
    expect(nodes.find((node) => node.id === 'table-blank-application')?.data).toMatchObject({
      isRelationHighlighted: true,
      relationHighlightedColumnNames: ['blank_cert_id'],
    });

    act(() => {
      (reactFlowMockState.props?.onPaneClick as () => void)?.();
    });

    await waitFor(() => {
      const edges = reactFlowMockState.props?.edges as Array<{
        id: string;
        data?: { isEmphasized?: boolean };
      }>;
      expect(edges[0]?.data?.isEmphasized).toBe(false);
    });
  });

  it('emphasizes incident relation edges and mapped fields when selecting a table node', async () => {
    const document = createRelationHighlightDocument();
    renderCanvas({ document });

    await waitFor(() => {
      expect(reactFlowMockState.props?.nodes as unknown[]).toHaveLength(document.nodes.length);
    });

    const warehouseNode = (reactFlowMockState.props?.nodes as Array<{ id: string }>).find(
      (node) => node.id === 'table-blank-cert',
    );
    expect(warehouseNode).toBeDefined();

    act(() => {
      (
        reactFlowMockState.props?.onNodeClick as (
          event: { target: EventTarget | null },
          node: unknown,
        ) => void
      )?.({ target: document.body }, warehouseNode);
    });

    await waitFor(() => {
      const edges = reactFlowMockState.props?.edges as Array<{
        id: string;
        data?: { isEmphasized?: boolean };
      }>;
      expect(edges[0]?.data?.isEmphasized).toBe(true);
    });

    const nodes = reactFlowMockState.props?.nodes as Array<{
      id: string;
      selected?: boolean;
      data: {
        isRelationHighlighted?: boolean;
        relationHighlightedColumnNames?: string[];
      };
    }>;
    expect(nodes.find((node) => node.id === 'table-blank-cert')).toMatchObject({
      selected: true,
      data: {
        isRelationHighlighted: true,
        relationHighlightedColumnNames: ['ID'],
      },
    });
    expect(nodes.find((node) => node.id === 'table-blank-application')?.data).toMatchObject({
      isRelationHighlighted: true,
      relationHighlightedColumnNames: ['blank_cert_id'],
    });
  });

  it('does not reopen a Locode resource when sidebar already seeded document and compare result', async () => {
    const document = createLocodeResourceDocument();
    seedLocodeResourceStore(document);
    const commands = {
      execute: vi.fn(async () => undefined),
    };

    renderCanvas({ document, commands });

    await waitFor(() => {
      expect(reactFlowMockState.props?.nodes as unknown[]).toHaveLength(document.nodes.length);
    });

    expect(commands.execute).not.toHaveBeenCalledWith(
      'locode.database.openResourceDraft',
      expect.anything(),
    );
  });

  it('keeps a seeded Locode ER document when the active tab content is hidden AI context', async () => {
    const document = createLocodeResourceDocument();
    seedLocodeResourceStore(document);
    const commands = {
      execute: vi.fn(async () => undefined),
    };

    renderCanvas({
      document,
      content: {
        type: 'database-er-ai-context',
        resourceId: 'resource-1',
        tables: [],
      },
      commands,
    });

    await waitFor(() => {
      expect(reactFlowMockState.props?.nodes as unknown[]).toHaveLength(document.nodes.length);
    });

    expect(useDatabaseErStore.getState().documentsByFileId['db-search-guard-file']).toBe(document);
    expect(commands.execute).not.toHaveBeenCalledWith(
      'locode.database.openResourceDraft',
      expect.anything(),
    );
  });

  it('refreshes remote ER diff for a dirty tab without replacing its working document', async () => {
    const localDocument = createLocodeResourceDocument();
    seedLocodeResourceStore(localDocument);
    const remoteDocument: DatabaseERDocument = {
      ...localDocument,
      nodes: localDocument.nodes.map((node) =>
        node.data.tableName === 'BLANK_CERT'
          ? {
              ...node,
              data: {
                ...node.data,
                columns: [
                  ...node.data.columns,
                  { name: 'REMOTE_ONLY', type: 'VARCHAR2', length: 64 },
                ],
              },
            }
          : node,
      ),
    };
    const remoteBundle = createPublishedBlankCertSchemaBundle(remoteDocument);
    const commands = {
      execute: vi.fn(async (command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return {
            resource: { serviceId: 'resource-1', serviceName: remoteDocument.name },
            fileId: 'db-search-guard-file',
            document: remoteDocument,
            schemaBundle: remoteBundle,
            schemaBundleSource: 'module',
          };
        }
        if (command === 'locode.database.listFieldTypeLabels') return {};
        return undefined;
      }),
    };

    const { context } = renderCanvas({
      document: localDocument,
      content: localDocument,
      commands,
      isDirty: true,
    });
    const runtimeReady = context.canvasHost.interaction.onRuntimeReady as unknown as {
      mock: { calls: Array<[CanvasRendererHostRuntime | null]> };
    };
    let runtime: CanvasRendererHostRuntime | undefined;
    await waitFor(() => {
      const mountedRuntimes = runtimeReady.mock.calls
        .map(([candidate]) => candidate)
        .filter((candidate): candidate is CanvasRendererHostRuntime => candidate !== null);
      expect(mountedRuntimes.length).toBeGreaterThan(1);
      runtime = mountedRuntimes.at(-1);
      expect(runtime?.revealTarget).toBeTypeOf('function');
    });

    let result: unknown;
    await act(async () => {
      result = await runtime?.revealTarget?.({
        kind: 'database-table',
        tableName: 'BLANK_CERT',
        tableId: 'metadata-blank-cert',
      });
    });

    expect(result).toBe('revealed');
    expect(commands.execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
      fileId: 'db-search-guard-file',
      openTab: false,
    });
    const state = useDatabaseErStore.getState();
    const workingTable = state.documentsByFileId['db-search-guard-file']?.nodes.find(
      (node) => node.data.tableName === 'BLANK_CERT',
    );
    expect(workingTable?.data.columns.some((column) => column.name === 'REMOTE_ONLY')).toBe(false);
    const remoteTable = state.compareResultsByFileId[
      'db-search-guard-file'
    ]?.metadataSnapshot.tables.find((table) => table.tableName === 'BLANK_CERT');
    expect(remoteTable?.columns.some((column) => column.name === 'REMOTE_ONLY')).toBe(true);
    expect(state.focusedCompareTableByFileId['db-search-guard-file']).toBe('BLANK_CERT');
  });

  it('forces Locode resource hydration when external tab content changes after AI publish', async () => {
    const document = createLocodeResourceDocument();
    seedLocodeResourceStore(document);
    const refreshedDocument = {
      ...document,
      viewport: { x: 24, y: 36, zoom: 1 },
    };
    const publishedBundle = createPublishedBlankCertSchemaBundle(refreshedDocument);
    const commands = {
      execute: vi.fn(async (command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return {
            resource: {
              serviceId: 'resource-1',
              serviceName: refreshedDocument.name,
            },
            fileId: 'db-search-guard-file',
            document: refreshedDocument,
            schemaBundle: publishedBundle,
            schemaBundleSource: 'module',
          };
        }
        if (command === 'locode.database.listFieldTypeLabels') {
          return {};
        }
        return undefined;
      }),
    };

    const { markDirty, replaceDocument, rerender, saveCallbacks } = renderCanvas({
      document,
      content: document,
      commands,
    });

    await waitFor(() => {
      expect(reactFlowMockState.props?.nodes as unknown[]).toHaveLength(document.nodes.length);
    });
    expect(commands.execute).not.toHaveBeenCalledWith(
      'locode.database.openResourceDraft',
      expect.anything(),
    );

    const externalContent = {
      ...document,
      viewport: { x: 12, y: 18, zoom: 1 },
    };
    rerender(
      <ERCanvasRenderer
        context={createContext(document, {
          commands,
          content: externalContent,
          markDirty,
          replaceDocument,
          saveCallbacks,
        })}
      />,
    );

    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
        fileId: 'db-search-guard-file',
        openTab: false,
      });
    });
    await waitFor(() => {
      const table = useDatabaseErStore
        .getState()
        .compareResultsByFileId[
          'db-search-guard-file'
        ]?.tables.find((item) => item.tableName === 'BLANK_CERT');
      expect(table?.status).toBe('synced');
      expect(table?.displayStatus).toBe('synced');
    });
    await waitFor(() => {
      const nodes = reactFlowMockState.props?.nodes as Array<{
        data: { tableName: string; schemaStatus?: string; displayStatus?: string };
      }>;
      const tableNode = nodes.find((node) => node.data.tableName === 'BLANK_CERT');
      expect(tableNode?.data.schemaStatus).toBe('synced');
      expect(tableNode?.data.displayStatus).toBe('synced');
    });
  });

  it('applies relation layout and persists positions when external relation refresh adds edges', async () => {
    const initialDocument = createLocodeResourceDocument({
      ...createManyTablesDocument(3),
      edges: [],
    });
    seedLocodeResourceStore(initialDocument);
    const refreshedDocument = {
      ...initialDocument,
      edges: [
        {
          id: 'rel-table-1-table-2',
          type: 'relation' as const,
          source: 'table-1',
          target: 'table-2',
          data: {
            relationName: 'fk_table_2_table_1',
            relationDetail: { COL_1: 'COL_1' },
          },
        },
      ],
    };
    const commands = {
      execute: vi.fn(async (command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return {
            resource: {
              serviceId: 'resource-1',
              serviceName: refreshedDocument.name,
            },
            fileId: 'db-search-guard-file',
            document: refreshedDocument,
          };
        }
        if (command === 'locode.database.listFieldTypeLabels') {
          return {};
        }
        return undefined;
      }),
    };

    const { markDirty, replaceDocument, rerender, saveCallbacks } = renderCanvas({
      document: initialDocument,
      content: initialDocument,
      commands,
    });

    await waitFor(() => {
      expect(reactFlowMockState.props?.nodes as unknown[]).toHaveLength(3);
    });

    rerender(
      <ERCanvasRenderer
        context={createContext(initialDocument, {
          commands,
          content: { ...initialDocument, templateVersion: 'relation-refresh' },
          markDirty,
          replaceDocument,
          saveCallbacks,
        })}
      />,
    );

    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith(
        'locode.database.persistProjectionPositions',
        expect.objectContaining({ fileId: 'db-search-guard-file' }),
      );
    });

    const nodes = reactFlowMockState.props?.nodes as Array<{
      id: string;
      position: { x: number; y: number };
    }>;
    expect(nodes.find((node) => node.id === 'table-1')!.position.x).toBeLessThan(
      nodes.find((node) => node.id === 'table-2')!.position.x,
    );

    const persistCall = commands.execute.mock.calls.find(
      ([command]) => command === 'locode.database.persistProjectionPositions',
    );
    expect(persistCall?.[1]).toMatchObject({
      fileId: 'db-search-guard-file',
      positions: expect.arrayContaining([
        expect.objectContaining({ tableName: 'TABLE_1', source: 'metadata' }),
        expect.objectContaining({ tableName: 'TABLE_2', source: 'metadata' }),
      ]),
    });
  });

  it('lays normal visible tables into multiple columns instead of a single vertical line', async () => {
    const document = createManyTablesDocument(12);
    renderCanvas({ document });

    const autoLayoutAction = await waitForAutoLayoutActionEnabled();

    act(() => {
      autoLayoutAction.onClick?.();
    });

    await waitFor(() => {
      const nodes = reactFlowMockState.props?.nodes as Array<{
        id: string;
        position: { x: number; y: number };
      }>;
      expect(nodes).toHaveLength(12);
      expect(new Set(nodes.map((node) => node.position.x)).size).toBeGreaterThan(1);
      expect(nodes[0].position).toEqual({ x: 128, y: 112 });
      expect(nodes[4].position.x).toBe(128);
      expect(nodes[4].position.y).toBeGreaterThan(nodes[0].position.y);
    });
  });

  it('persists Locode resource positions immediately after auto layout', async () => {
    const document = createManyTablesDocument(12);
    const commands = {
      execute: vi.fn(async (command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return {
            resource: {
              serviceId: 'resource-1',
              serviceName: '自动布局库',
            },
            fileId: 'db-search-guard-file',
            document,
          };
        }
        if (command === 'locode.database.listFieldTypeLabels') {
          return {};
        }
        return undefined;
      }),
    };
    const { markDirty, replaceDocument, saveCallbacks } = renderCanvas({ document, commands });

    await waitFor(() => {
      expect(saveCallbacks).toHaveLength(1);
    });
    await waitFor(() => {
      expect(reactFlowMockState.props?.nodes as unknown[]).toHaveLength(12);
    });
    const autoLayoutAction = await waitForAutoLayoutActionEnabled();

    act(() => {
      autoLayoutAction.onClick?.();
    });

    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith(
        'locode.database.persistProjectionPositions',
        expect.objectContaining({ fileId: 'db-search-guard-file' }),
      );
    });

    const persistCall = commands.execute.mock.calls.find(
      ([command]) => command === 'locode.database.persistProjectionPositions',
    );
    const payload = persistCall?.[1] as
      | {
          fileId: string;
          positions: Array<{
            tableName: string;
            source: string;
            position: { x: number; y: number };
          }>;
        }
      | undefined;
    expect(payload?.positions).toHaveLength(12);
    expect(new Set(payload?.positions.map((item) => item.position.x)).size).toBeGreaterThan(1);
    expect(payload?.positions).toEqual(
      expect.arrayContaining([
        {
          tableName: 'TABLE_1',
          source: 'metadata',
          position: { x: 128, y: 112 },
        },
      ]),
    );
    expect(markDirty).toHaveBeenCalledWith(true);
    expect(replaceDocument).not.toHaveBeenCalled();
  });

  it('persists current canvas positions during explicit Locode save', async () => {
    const document = createManyTablesDocument(12);
    const persistTableDesign = createDeferred();
    const commands = {
      execute: vi.fn((command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return Promise.resolve({
            resource: {
              serviceId: 'resource-1',
              serviceName: '自动布局库',
            },
            fileId: 'db-search-guard-file',
            document,
          });
        }
        if (command === 'locode.database.persistTableDesign') {
          return persistTableDesign.promise;
        }
        if (command === 'locode.database.listFieldTypeLabels') {
          return Promise.resolve({});
        }
        return Promise.resolve(undefined);
      }),
    };
    const { markDirty, replaceDocument, saveCallbacks } = renderCanvas({ document, commands });

    await waitFor(() => {
      expect(saveCallbacks).toHaveLength(1);
    });
    await waitFor(() => {
      expect(reactFlowMockState.props?.nodes as unknown[]).toHaveLength(12);
    });
    const autoLayoutAction = await waitForAutoLayoutActionEnabled();

    act(() => {
      autoLayoutAction.onClick?.();
    });

    await waitFor(() => {
      const nodes = reactFlowMockState.props?.nodes as Array<{
        id: string;
        position: { x: number; y: number };
      }>;
      expect(new Set(nodes.map((node) => node.position.x)).size).toBeGreaterThan(1);
    });

    const saveCallback = saveCallbacks.at(-1);
    expect(saveCallback).toBeDefined();
    const savePromise = Promise.resolve(saveCallback?.());

    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith(
        'locode.database.persistTableDesign',
        expect.objectContaining({ fileId: 'db-search-guard-file' }),
      );
    });

    const persistCall = commands.execute.mock.calls.find(
      ([command]) => command === 'locode.database.persistTableDesign',
    );
    const payload = persistCall?.[1] as
      | {
          document: DatabaseERDocument;
          positions?: Array<{
            tableName: string;
            source: string;
            position: { x: number; y: number };
          }>;
        }
      | undefined;
    expect(payload?.positions).toHaveLength(12);
    expect(new Set(payload?.positions?.map((item) => item.position.x)).size).toBeGreaterThan(1);
    expect(payload?.positions).toEqual(
      expect.arrayContaining([
        {
          tableName: 'TABLE_1',
          source: 'metadata',
          position: { x: 128, y: 112 },
        },
      ]),
    );
    expect(payload?.document.nodes[0].position).toEqual({ x: 128, y: 112 });
    expect(markDirty).not.toHaveBeenCalledWith(false);
    expect(replaceDocument).not.toHaveBeenCalled();

    persistTableDesign.resolve();
    await act(async () => {
      await savePromise;
    });

    expect(replaceDocument).toHaveBeenCalledWith(payload?.document);
    expect(markDirty).toHaveBeenLastCalledWith(false);
  });

  it('does not persist temporary search positions during explicit Locode save', async () => {
    const document = createDocument();
    const commands = {
      execute: vi.fn((command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return Promise.resolve({
            resource: {
              serviceId: 'resource-1',
              serviceName: '搜索保护库',
            },
            fileId: 'db-search-guard-file',
            document,
          });
        }
        if (command === 'locode.database.listFieldTypeLabels') {
          return Promise.resolve({});
        }
        return Promise.resolve(undefined);
      }),
    };
    const { saveCallbacks } = renderCanvas({ document, commands });

    await waitFor(() => {
      expect(saveCallbacks).toHaveLength(1);
    });
    await activateSearch();

    await act(async () => {
      const saveCallback = saveCallbacks.at(-1);
      expect(saveCallback).toBeDefined();
      await Promise.resolve(saveCallback?.());
    });

    const persistCall = commands.execute.mock.calls.find(
      ([command]) => command === 'locode.database.persistTableDesign',
    );
    const payload = persistCall?.[1] as
      | {
          document: DatabaseERDocument;
          positions?: Array<unknown>;
        }
      | undefined;
    expect(payload?.positions).toBeUndefined();
    expect(payload?.document.nodes.map((node) => node.position)).toEqual([
      { x: 100, y: 200 },
      { x: 420, y: 200 },
      { x: 760, y: 200 },
    ]);
  });

  it('uses a temporary search layout and keeps the document unchanged while search is active', async () => {
    const commands = { execute: vi.fn() };
    const { document, markDirty, replaceDocument } = renderCanvas({ commands });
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
    expect(commands.execute).not.toHaveBeenCalledWith(
      'locode.database.persistProjectionPositions',
      expect.anything(),
    );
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
