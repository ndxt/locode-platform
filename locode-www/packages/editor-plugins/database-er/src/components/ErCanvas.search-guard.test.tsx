import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CanvasRendererHostRuntime,
  CanvasRendererRenderContext,
} from '@shenbi/editor-plugin-api';
import { ERCanvasRenderer } from '../test/ErCanvasWithDesignPanel';
import { getVisibleButton } from '../test/queries';
import { compareDatabaseSchemas, computePhysicalDrift, createMockRemoteSnapshot } from '../compare';
import { createDatabaseSchemaBundle } from '../adapters';
import { useDatabaseErStore } from '../store';
import { serializeDesignDocument } from '../design-document-save';
import { DatabaseEditSessions } from '../edit-sessions';
import { EDITOR_UNSAVED_TAB_REASON, readWorkspaceProtection } from '@shenbi/editor-core';
import type { DatabaseERDocument, MetadataRelationSnapshot } from '../types';

type SaveRequestCallback = () => void | Promise<void>;

const reactFlowMockState = vi.hoisted(() => ({
  props: undefined as Record<string, unknown> | undefined,
  instance: {
    fitView: vi.fn(),
    setViewport: vi.fn(),
    getNode: vi.fn(),
    getNodesBounds: vi.fn(),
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
    TooltipButton: ({
      label,
      tooltipLabel: _tooltipLabel,
      tooltipPlacement: _tooltipPlacement,
      wrapperClassName: _wrapperClassName,
      ...props
    }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
      label: string;
      tooltipLabel?: React.ReactNode;
      tooltipPlacement?: string;
      wrapperClassName?: string;
    }) =>
      ReactModule.createElement('button', {
        ...props,
        type: props.type ?? 'button',
        'aria-label': props['aria-label'] ?? label,
      }),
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

function seedLocodeResourceStore(
  document: DatabaseERDocument,
  bundle?: ReturnType<typeof createPublishedBlankCertSchemaBundle>,
) {
  useDatabaseErStore.setState({
    documentsByFileId: {
      'db-search-guard-file': document,
    },
    compareResultsByFileId: {
      'db-search-guard-file': bundle
        ? compareDatabaseSchemas(document, bundle.metadata, {
            draftSnapshot: bundle.draft,
            physicalDrift: bundle.physicalDrift,
            scannedAt: bundle.scannedAt,
          })
        : compareDatabaseSchemas(document, createMockRemoteSnapshot(document)),
    },
  });
}

function createPublishedBlankCertSchemaBundle(
  document: DatabaseERDocument,
  tableNames: string[] = ['BLANK_CERT'],
) {
  const tableNameSet = new Set(tableNames);
  const tables = document.nodes.filter((node) => tableNameSet.has(node.data.tableName));
  if (tables.length !== tableNames.length) {
    throw new Error('missing published test table');
  }
  const metadata = {
    id: 'metadata-resource-1',
    name: 'metadata-resource-1',
    tables: tables.map((table) => ({
      id: `metadata-${table.id}`,
      tableName: table.data.tableName,
      tableLabelName: table.data.tableLabelName,
      position: { ...table.position },
      columns: table.data.columns.map((column) => ({ ...column })),
    })),
  };
  const physical = {
    id: 'physical-resource-1',
    name: 'physical-resource-1',
    tables: tables.map((table) => ({
      id: `physical-${table.id}`,
      tableName: table.data.tableName,
      tableLabelName: table.data.tableLabelName,
      position: { ...table.position },
      columns: table.data.columns.map((column) => ({ ...column })),
    })),
  };

  return createDatabaseSchemaBundle({
    scannedAt: '2026-06-30T05:00:00.000Z',
    draft: {
      id: 'draft-resource-1',
      name: 'draft-resource-1',
      source: 'shared',
      tables: tables.map((table) => ({
        id: `draft-${table.id}`,
        tableName: table.data.tableName,
        tableLabelName: table.data.tableLabelName,
        publishStatus: 'P',
        position: { ...table.position },
        columns: table.data.columns.map((column) => ({ ...column })),
      })),
    },
    metadata,
    physical,
    physicalDrift: computePhysicalDrift(metadata, physical),
  });
}

function createDraftOnlyBlankCertSchemaBundle(
  document: DatabaseERDocument,
  tableNames: string[] = ['BLANK_CERT'],
) {
  const tableNameSet = new Set(tableNames);
  const tables = document.nodes.filter((node) => tableNameSet.has(node.data.tableName));
  if (tables.length !== tableNames.length) {
    throw new Error('missing draft-only test table');
  }
  const metadata = {
    id: 'metadata-resource-1',
    name: 'metadata-resource-1',
    tables: [],
  };
  const physical = {
    id: 'physical-resource-1',
    name: 'physical-resource-1',
    tables: [],
  };

  return createDatabaseSchemaBundle({
    scannedAt: '2026-06-30T04:59:00.000Z',
    draft: {
      id: 'draft-resource-1',
      name: 'draft-resource-1',
      source: 'shared',
      tables: tables.map((table) => ({
        id: `draft-${table.id}`,
        tableName: table.data.tableName,
        tableLabelName: table.data.tableLabelName,
        publishStatus: 'N',
        position: { ...table.position },
        columns: table.data.columns.map((column) => ({ ...column })),
      })),
    },
    metadata,
    physical,
    physicalDrift: computePhysicalDrift(metadata, physical),
  });
}

function createDifferentBlankCertSchemaBundle(document: DatabaseERDocument) {
  const publishedBundle = createPublishedBlankCertSchemaBundle(document);
  return createDatabaseSchemaBundle({
    ...publishedBundle,
    scannedAt: '2026-06-30T04:59:30.000Z',
    draft: {
      ...publishedBundle.draft,
      tables: publishedBundle.draft.tables.map((table) => ({
        ...table,
        columns: [...table.columns, { name: 'DRAFT_ONLY_COLUMN', type: 'VARCHAR2', length: 32 }],
      })),
    },
  });
}

function createResourceOpenResult(
  document: DatabaseERDocument,
  schemaBundle = createPublishedBlankCertSchemaBundle(
    document,
    document.nodes.map((node) => node.data.tableName),
  ),
) {
  return {
    resource: { serviceId: 'resource-1', serviceName: document.name },
    fileId: 'db-search-guard-file',
    document,
    schemaBundle,
    schemaBundleSource: 'module',
  };
}

function seedPublishedRelationFixture() {
  const source = createLocodeResourceDocument(createRelationHighlightDocument());
  const document = {
    ...source,
    resources: [{ resourceId: 'resource-1', resourceName: source.name }],
    nodes: source.nodes.map((node) => ({
      ...node,
      data: { ...node.data, resourceId: 'resource-1' },
    })),
  };
  const bundle = createPublishedBlankCertSchemaBundle(
    document,
    document.nodes.map((node) => node.data.tableName),
  );
  bundle.draft.tables.forEach((table) => {
    table.publishStatus = 'S';
  });
  seedLocodeResourceStore(document);
  useDatabaseErStore.getState().setCompareResult(
    'db-search-guard-file',
    compareDatabaseSchemas(document, bundle.metadata, {
      draftSnapshot: bundle.draft,
      physicalDrift: bundle.physicalDrift,
    }),
  );
  const relation: MetadataRelationSnapshot = {
    relationId: 'published-blank-application-cert',
    relationName: 'fk_blank_application_cert',
    parentTableId: 'metadata-table-blank-cert',
    childTableId: 'metadata-table-blank-application',
    relationDetail: { ID: 'blank_cert_id' },
  };
  return { document, bundle, relation };
}

async function selectCanvasRelation() {
  await waitFor(() => expect(reactFlowMockState.props?.edges as unknown[]).toHaveLength(1));
  const edge = (reactFlowMockState.props?.edges as Array<{ id: string }>)[0];
  expect(edge).toBeDefined();
  act(() => {
    (
      reactFlowMockState.props?.onEdgeClick as (
        event: { stopPropagation(): void },
        edge: unknown,
      ) => void
    )?.({ stopPropagation: vi.fn() }, edge);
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
    fileId?: string;
    isDirty?: boolean;
  },
): CanvasRendererRenderContext {
  return {
    file: {
      id: overrides?.fileId ?? 'db-search-guard-file',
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
  const canvas = view.container.querySelector<HTMLElement>('.er-canvas');
  if (canvas) {
    canvas.getBoundingClientRect = vi.fn(() => ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 1200,
      bottom: 900,
      width: 1200,
      height: 900,
      toJSON: () => ({}),
    }));
  }
  return { ...view, context, document, markDirty, replaceDocument, commands, saveCallbacks };
}

function getAutoLayoutAction() {
  const autoLayoutAction = toolRailMockState.props?.actions?.find(
    (action) => action.id === 'auto-layout',
  );
  expect(autoLayoutAction).toBeDefined();
  return autoLayoutAction!;
}

function initializeReactFlow() {
  act(() => {
    (reactFlowMockState.props?.onInit as (instance: unknown) => void)?.(
      reactFlowMockState.instance,
    );
  });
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
    expect(screen.getByText('2/3')).toBeTruthy();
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
  reactFlowMockState.instance.getNode.mockReset();
  reactFlowMockState.instance.getNode.mockImplementation((nodeId: string) => {
    const nodes = (reactFlowMockState.props?.nodes ?? []) as Array<{
      id: string;
      position: { x: number; y: number };
      width?: number;
      height?: number;
      measured?: { width?: number; height?: number };
    }>;
    const node = nodes.find((item) => item.id === nodeId);
    return node
      ? {
          ...node,
          measured: {
            width: node.measured?.width ?? node.width ?? 380,
            height: node.measured?.height ?? node.height ?? 160,
          },
        }
      : undefined;
  });
  reactFlowMockState.instance.getNodesBounds.mockReset();
  reactFlowMockState.instance.getNodesBounds.mockImplementation(
    (
      nodes: Array<{
        position: { x: number; y: number };
        measured?: { width?: number; height?: number };
      }>,
    ) => {
      const node = nodes[0];
      return node
        ? {
            x: node.position.x,
            y: node.position.y,
            width: node.measured?.width ?? 380,
            height: node.measured?.height ?? 160,
          }
        : { x: 0, y: 0, width: 0, height: 0 };
    },
  );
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
  cleanup();
  vi.unstubAllGlobals();
});

describe('ER canvas search guard', () => {
  it('keeps dirty design protection separate from a pending shared table buffer', async () => {
    const fileId = 'db-search-guard-file';
    const scope = 'canvas-dirty-design-table-protection';
    const source = createDocument();
    const document = {
      ...source,
      protectionScope: scope,
      resources: [{ resourceId: 'resource-1', resourceName: source.name }],
      nodes: source.nodes.map((node) => ({
        ...node,
        data: { ...node.data, resourceId: 'resource-1' },
      })),
    };
    const sessions = new DatabaseEditSessions(
      () => new Set([fileId]),
      vi.fn(),
      () => true,
    );
    const disposeSessions = sessions.connect(() => () => {});
    sessions.trackDesign(fileId, document);
    const buffer = sessions.acquire(fileId, 'resource-1', 'BLANK_CERT', scope);
    buffer.report('structure', { dirty: true, saving: false });
    const view = render(
      <ERCanvasRenderer
        context={createContext(document, { isDirty: true })}
        editSessions={sessions}
      />,
    );
    const inspect = async () => {
      let protection: Record<string, string> = {};
      await act(async () => {
        protection = await readWorkspaceProtection(scope);
      });
      return protection;
    };
    try {
      expect(await inspect()).toEqual({
        [fileId]: EDITOR_UNSAVED_TAB_REASON,
        'dbresource:resource-1': EDITOR_UNSAVED_TAB_REASON,
        'dbtable:["resource-1","BLANK_CERT"]': '表编辑器有未保存或保存中的修改，已跳过',
      });
      act(() => buffer.report('structure', { dirty: false, saving: false }));
      expect(await inspect()).toEqual({
        [fileId]: EDITOR_UNSAVED_TAB_REASON,
        'dbresource:resource-1': EDITOR_UNSAVED_TAB_REASON,
      });
    } finally {
      view.unmount();
      disposeSessions();
    }
  });

  it('keeps toolbar actions accessible and hides database filtering for a single database', () => {
    const { document } = seedPublishedRelationFixture();
    renderCanvas({ document });

    const toolbar = screen.getByRole('toolbar', { name: '表结构操作' });
    for (const name of ['Diff', '新建表', '撤销变更', '添加数据库 / 表']) {
      expect(within(toolbar).getByRole('button', { name, exact: true })).toBeEnabled();
    }
    expect(within(toolbar).getByRole('button', { name: /^发布(?: \(\d+\))?$/ })).toBeEnabled();
    expect(within(toolbar).getByRole('button', { name: /^反向工程(?: \(\d+\))?$/ })).toBeEnabled();
    expect(screen.queryByRole('button', { name: '数据库筛选' })).not.toBeInTheDocument();
    expect(
      screen.getByRole('search').contains(screen.getByRole('textbox', { name: '搜索表' })),
    ).toBe(true);
  });

  it('filters a multi-database view by resource identity and preserves group membership and search', async () => {
    const source = createDocument();
    const document: DatabaseERDocument = {
      ...createLocodeResourceDocument(source),
      resources: [
        { resourceId: 'resource-1', resourceName: '数据库一' },
        { resourceId: 'resource-2', resourceName: '数据库二' },
      ],
      nodes: source.nodes.map((node, index) => ({
        ...node,
        data: {
          ...node.data,
          tableName: 'ORDERS',
          resourceId: index === 1 ? 'resource-2' : 'resource-1',
          groupIds: index === 2 ? ['group-other'] : ['group-business'],
        },
      })),
      groups: [
        { id: 'group-business', name: '业务组', order: 10 },
        { id: 'group-other', name: '其他组', order: 20 },
      ],
    };
    seedLocodeResourceStore(document);
    useDatabaseErStore.getState().setSelectedGroup('db-search-guard-file', 'group-business');
    renderCanvas({ document });
    await waitFor(() => expect(reactFlowMockState.props?.nodes as unknown[]).toHaveLength(2));
    const workingDocument = useDatabaseErStore.getState().documentsByFileId['db-search-guard-file'];

    fireEvent.change(screen.getByRole('textbox', { name: '搜索表' }), {
      target: { value: 'ORDERS' },
    });
    fireEvent.click(screen.getByRole('button', { name: '数据库筛选' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: '数据库二' }));
    await waitFor(() =>
      expect(
        (reactFlowMockState.props?.nodes as Array<{ id: string }>).map((node) => node.id),
      ).toEqual(['table-blank-application']),
    );
    expect(reactFlowMockState.props?.edges).toEqual([]);
    expect(screen.getByRole('textbox', { name: '搜索表' })).toHaveValue('ORDERS');
    expect(screen.getByText('1/1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '数据库筛选' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: '全部数据库' }));
    await waitFor(() => expect(reactFlowMockState.props?.nodes as unknown[]).toHaveLength(2));
    expect(useDatabaseErStore.getState().documentsByFileId['db-search-guard-file']).toBe(
      workingDocument,
    );
    expect(useDatabaseErStore.getState().selectedGroupByFileId['db-search-guard-file']).toBe(
      'group-business',
    );
  });

  it('automatically opens relation design and preserves unsaved input across console tabs', async () => {
    const { document } = seedPublishedRelationFixture();
    const { container } = renderCanvas({ document });
    expect(screen.getByRole('tab', { name: '问题', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await selectCanvasRelation();
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: '设计', exact: true })).toHaveAttribute(
        'aria-selected',
        'true',
      ),
    );
    fireEvent.change(screen.getByRole('textbox', { name: '关联名称' }), {
      target: { value: 'edited_relation' },
    });
    fireEvent.click(screen.getByRole('tab', { name: '问题', exact: true }));
    expect(screen.queryByRole('textbox', { name: '关联名称' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: '设计', exact: true }));
    expect(screen.getByRole('textbox', { name: '关联名称' })).toHaveValue('edited_relation');
    expect(container.querySelectorAll('.er-design-details')).toHaveLength(1);
    expect(container.querySelector('.editor-drawer, .editor-drawer__resize-handle')).toBeNull();
  });

  it('publishes a single selected relationship through the shared host command and preserves the graph', async () => {
    const { document, relation } = seedPublishedRelationFixture();
    const pending = createDeferred<{ relation: MetadataRelationSnapshot }>();
    const commands = {
      execute: vi.fn((command: string) =>
        command === 'locode.database.saveMetadataRelation' ? pending.promise : undefined,
      ),
    };
    const { markDirty } = renderCanvas({ document, commands });
    await selectCanvasRelation();
    const workingDocument =
      useDatabaseErStore.getState().documentsByFileId['db-search-guard-file']!;
    const publish = await screen.findByRole('button', { name: /发布当前关联/ });
    fireEvent.click(publish);
    fireEvent.click(publish);
    expect(commands.execute).toHaveBeenCalledWith('locode.database.saveMetadataRelation', {
      fileId: 'db-search-guard-file',
      resourceId: 'resource-1',
      relationId: undefined,
      parentTableId: relation.parentTableId,
      childTableId: relation.childTableId,
      relationName: relation.relationName,
      relationDetail: relation.relationDetail,
      relationComment: undefined,
    });
    expect(
      commands.execute.mock.calls.filter(
        ([command]) => command === 'locode.database.saveMetadataRelation',
      ),
    ).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: '关联名称' })).toBeDisabled();
    await act(async () => pending.resolve({ relation }));
    expect(await screen.findByText('关联已发布')).toBeInTheDocument();
    const next = useDatabaseErStore.getState().documentsByFileId['db-search-guard-file']!;
    expect(next.nodes).toBe(workingDocument.nodes);
    expect(next.edges[0]).toMatchObject({
      ...workingDocument.edges[0],
      data: { ...workingDocument.edges[0]!.data, metadataRelationId: relation.relationId },
    });
    expect(markDirty).toHaveBeenCalledWith(true);
    expect(
      commands.execute.mock.calls.some(([command]) => command === 'locode.database.publishTable'),
    ).toBe(false);
  });

  it('does not replay a single relation publication when the host reports a committed refresh failure', async () => {
    const { document } = seedPublishedRelationFixture();
    const commands = {
      execute: vi.fn(async (command: string) => {
        if (command === 'locode.database.saveMetadataRelation')
          throw Object.assign(new Error('关系已保存，但刷新失败'), { committed: true });
        return undefined;
      }),
    };
    renderCanvas({ document, commands });
    await selectCanvasRelation();
    fireEvent.click(await screen.findByRole('button', { name: /发布当前关联/ }));
    expect(await screen.findByText(/关联已提交，结果待核对/)).toBeInTheDocument();
    const publish = screen.getByRole('button', { name: /发布当前关联/ });
    expect(publish).toBeDisabled();
    fireEvent.click(publish);
    expect(
      commands.execute.mock.calls.filter(
        ([command]) => command === 'locode.database.saveMetadataRelation',
      ),
    ).toHaveLength(1);
  });

  it('does not apply a late single-relation publication after switching database files', async () => {
    const { document, relation } = seedPublishedRelationFixture();
    const pending = createDeferred<{ relation: MetadataRelationSnapshot }>();
    const commands = {
      execute: vi.fn((command: string) =>
        command === 'locode.database.saveMetadataRelation' ? pending.promise : undefined,
      ),
    };
    const view = renderCanvas({ document, commands });
    await selectCanvasRelation();
    fireEvent.click(await screen.findByRole('button', { name: /发布当前关联/ }));
    const other: DatabaseERDocument = { ...createDocument(), id: 'other-design', name: '其他设计' };
    useDatabaseErStore.getState().setDocument('other-file', other);
    useDatabaseErStore
      .getState()
      .setCompareResult(
        'other-file',
        compareDatabaseSchemas(other, createMockRemoteSnapshot(other)),
      );
    view.rerender(
      <ERCanvasRenderer context={createContext(other, { commands, fileId: 'other-file' })} />,
    );
    await act(async () => pending.resolve({ relation }));
    expect(useDatabaseErStore.getState().documentsByFileId['other-file']!.edges).toEqual(
      other.edges,
    );
    expect(
      useDatabaseErStore.getState().documentsByFileId['db-search-guard-file']!.edges[0]!.data
        ?.metadataRelationId,
    ).toBeUndefined();
    expect(screen.queryByText('关联已发布')).not.toBeInTheDocument();
  });

  it('freezes the current filtered view for the toolbar batch picker and preserves canvas layout', async () => {
    const document = createLocodeResourceDocument();
    const bundle = createPublishedBlankCertSchemaBundle(
      document,
      document.nodes.map((n) => n.data.tableName),
    );
    bundle.draft.tables.forEach((table) => {
      table.publishStatus = 'W';
    });
    seedLocodeResourceStore(document);
    useDatabaseErStore.getState().setCompareResult(
      'db-search-guard-file',
      compareDatabaseSchemas(document, bundle.metadata, {
        draftSnapshot: bundle.draft,
        physicalDrift: bundle.physicalDrift,
      }),
    );
    const commands = {
      execute: vi.fn(async (command: string) => {
        if (command === 'locode.database.refreshTables') return bundle;
        if (command === 'locode.database.listFieldTypeLabels') return {};
        return undefined;
      }),
    };
    renderCanvas({ document, commands });
    initializeReactFlow();
    fireEvent.change(screen.getByRole('textbox', { name: '搜索表' }), {
      target: { value: 'BLANK_CERT' },
    });
    await waitFor(() => expect(reactFlowMockState.instance.fitView).toHaveBeenCalled());
    reactFlowMockState.instance.fitView.mockClear();
    reactFlowMockState.instance.setViewport.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '发布 (3)' }));
    const panel = await screen.findByRole('dialog', { name: '发布' });
    expect(within(panel).getByRole('tab', { name: '发布表' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    fireEvent.click(within(panel).getByRole('tab', { name: '发布关联' }));
    expect(within(panel).getByRole('tab', { name: '发布关联' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(within(panel).getByRole('button', { name: '发布关联信息' })).toBeDisabled();
    fireEvent.click(within(panel).getByRole('tab', { name: '发布表' }));
    expect(within(panel).queryByRole('checkbox', { name: '选择表 APPLY_USERINFO' })).toBeNull();
    fireEvent.change(within(panel).getByRole('combobox', { name: '操作范围' }), {
      target: { value: 'database' },
    });
    expect(within(panel).getByRole('checkbox', { name: '选择表 APPLY_USERINFO' })).toBeChecked();
    expect(within(panel).getByRole('button', { name: '预览变更（3）' })).toBeEnabled();
    expect(screen.getByRole('textbox', { name: '搜索表' })).toHaveValue('BLANK_CERT');
    expect(reactFlowMockState.instance.fitView).not.toHaveBeenCalled();
    expect(reactFlowMockState.instance.setViewport).not.toHaveBeenCalled();
    fireEvent.click(within(panel).getByRole('button', { name: '关闭批量操作', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: '反向工程 (3)' }));
    expect(await screen.findByRole('dialog', { name: '批量反向工程表' })).toBeTruthy();
    expect(
      commands.execute.mock.calls.some(([id]) => id === 'locode.database.syncSingleTableMetadata'),
    ).toBe(false);
    expect(
      commands.execute.mock.calls.some(([id]) =>
        [
          'locode.database.openResourceDraft',
          'locode.database.refreshTables',
          'locode.database.enqueueDiffScan',
        ].includes(id),
      ),
    ).toBe(false);
  });

  it('renders a compact status legend and expands all color meanings', async () => {
    const { container } = renderCanvas();

    const trigger = screen.getByRole('button', { name: '状态颜色图例' });
    expect(trigger.textContent).toContain('图例');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelectorAll('.er-status-legend__preview-dot')).toHaveLength(3);

    fireEvent.click(trigger);

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const legend = screen.getByRole('region', { name: 'ER 状态颜色图例' });
    const expectedItems = [
      ['synced', '已一致', '草稿、元数据与数据库的可比较结构一致，无待发布变化。'],
      ['draft_new', '草稿新增', '仅草稿存在，尚未发布到数据库和元数据。'],
      ['draft_changed', '草稿有变更', '草稿相对元数据有变更，数据库与元数据一致。'],
      ['db_meta_different', '库与元数据不一致', '数据库与元数据的物理结构不一致，请先核对并处理。'],
      ['db_missing', '数据库表缺失', '元数据中有表，数据库中没有该表。'],
      ['metadata_missing', '元数据缺失', '数据库与草稿中有表，尚无正式元数据。'],
    ] as const;

    for (const [status, label, description] of expectedItems) {
      const item = within(legend).getByTestId(`er-status-legend-item-${status}`);
      expect(item.classList.contains(`er-status-legend__item--${status}`)).toBe(true);
      expect(within(item).getByText(label)).toBeTruthy();
      expect(within(item).getByText(description)).toBeTruthy();
    }
  });

  it.each([
    ['BLANK_CERT', ['BLANK_CERT', 'BLANK_CERT_APPLICATION']],
    ['NO_MATCH', []],
  ])('limits Diff to the current search view %s', async (search, tableNames) => {
    const document = createLocodeResourceDocument();
    const bundle = createPublishedBlankCertSchemaBundle(
      document,
      document.nodes.map((node) => node.data.tableName),
    );
    seedLocodeResourceStore(document);
    const commands = {
      execute: vi.fn(async (command: string) =>
        command === 'locode.database.refreshTables' ? bundle : undefined,
      ),
    };
    renderCanvas({ document, commands });
    initializeReactFlow();
    fireEvent.change(screen.getByRole('textbox', { name: '搜索表' }), {
      target: { value: search },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Diff', exact: true }));
    await waitFor(() =>
      expect(commands.execute).toHaveBeenCalledWith('locode.database.refreshTables', {
        fileId: 'db-search-guard-file',
        resourceIds: ['resource-1'],
        targets: tableNames.map((tableName) => ({ resourceId: 'resource-1', tableName })),
      }),
    );
    expect(
      commands.execute.mock.calls.filter(
        ([command]) => command === 'locode.database.refreshTables',
      ),
    ).toHaveLength(1);
    expect(
      commands.execute.mock.calls.some(
        ([command]) => command === 'locode.database.enqueueDiffScan',
      ),
    ).toBe(false);
  });

  it('keeps same-named Diff targets distinct across databases', async () => {
    const base = createLocodeResourceDocument();
    const document: DatabaseERDocument = {
      ...base,
      resources: [
        { resourceId: 'db-a', resourceName: 'A' },
        { resourceId: 'db-b', resourceName: 'B' },
      ],
      nodes: ['db-a', 'db-b'].map((resourceId, index) => ({
        ...base.nodes[0]!,
        id: resourceId,
        position: { x: index * 400, y: 0 },
        data: { ...base.nodes[0]!.data, resourceId, tableName: 'ORDERS' },
      })),
      edges: [],
    };
    seedLocodeResourceStore(document);
    const commands = { execute: vi.fn(async () => undefined) };
    renderCanvas({ document, commands });
    initializeReactFlow();
    fireEvent.click(screen.getByRole('button', { name: 'Diff', exact: true }));
    await waitFor(() =>
      expect(commands.execute).toHaveBeenCalledWith('locode.database.refreshTables', {
        fileId: 'db-search-guard-file',
        resourceIds: ['db-a', 'db-b'],
        targets: [
          { resourceId: 'db-a', tableName: 'ORDERS' },
          { resourceId: 'db-b', tableName: 'ORDERS' },
        ],
      }),
    );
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

  it('reuses a seeded Locode resource on activation and preserves its graph without reading', async () => {
    const document = createLocodeResourceDocument();
    const openResult = createResourceOpenResult(document);
    seedLocodeResourceStore(document, openResult.schemaBundle);
    const commands = {
      execute: vi.fn(async (command: string) =>
        command === 'locode.database.openResourceDraft' ? openResult : undefined,
      ),
    };

    renderCanvas({ document, commands });

    await waitFor(() => {
      expect(reactFlowMockState.props?.nodes as unknown[]).toHaveLength(document.nodes.length);
    });

    expect(
      commands.execute.mock.calls.filter(
        ([command]) => command === 'locode.database.openResourceDraft',
      ),
    ).toHaveLength(0);
    expect(useDatabaseErStore.getState().documentsByFileId['db-search-guard-file']).toMatchObject(
      document,
    );
    expect(reactFlowMockState.props?.nodes).toMatchObject(
      document.nodes.map(({ id, position, data }) => ({
        id,
        position,
        data: { columns: data.columns.map(({ name }) => ({ name })) },
      })),
    );
    expect(reactFlowMockState.props?.edges).toMatchObject(document.edges);
  });

  it('keeps a seeded Locode ER document when the active tab content is hidden AI context', async () => {
    const document = createLocodeResourceDocument();
    const openResult = createResourceOpenResult(document);
    seedLocodeResourceStore(document, openResult.schemaBundle);
    const commands = {
      execute: vi.fn(async (command: string) =>
        command === 'locode.database.openResourceDraft' ? openResult : undefined,
      ),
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
    expect(
      commands.execute.mock.calls.filter(
        ([command]) => command === 'locode.database.openResourceDraft',
      ),
    ).toHaveLength(0);
  });

  it('force scans the latest publish reveal after reusing a stale create hydration', async () => {
    const document = createLocodeResourceDocument();
    seedLocodeResourceStore(document);
    const staleCreateBundle = createDraftOnlyBlankCertSchemaBundle(document);
    const publishedBundle = createPublishedBlankCertSchemaBundle(document);
    const openDeferred = createDeferred<unknown>();
    const commands = {
      execute: vi.fn((command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return openDeferred.promise;
        }
        if (command === 'locode.database.refreshTables') {
          return Promise.resolve(publishedBundle);
        }
        if (command === 'locode.database.listFieldTypeLabels') {
          return Promise.resolve({});
        }
        return Promise.resolve(undefined);
      }),
    };
    const { context } = renderCanvas({ document, commands });
    initializeReactFlow();
    const runtimeReady = context.canvasHost.interaction.onRuntimeReady as unknown as {
      mock: { calls: Array<[CanvasRendererHostRuntime | null]> };
    };
    let runtime: CanvasRendererHostRuntime | undefined;
    await waitFor(() => {
      runtime = runtimeReady.mock.calls
        .map(([candidate]) => candidate)
        .filter((candidate): candidate is CanvasRendererHostRuntime => candidate !== null)
        .at(-1);
      expect(runtime?.revealTarget).toBeTypeOf('function');
    });

    const createReveal = runtime!.revealTarget!({
      kind: 'database-table',
      tableName: 'BLANK_CERT',
    });
    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
        fileId: 'db-search-guard-file',
        openTab: false,
      });
    });
    const publishReveal = runtime!.revealTarget!({
      kind: 'database-table',
      tableName: 'BLANK_CERT',
    });
    expect(
      commands.execute.mock.calls.filter(
        ([command]) => command === 'locode.database.openResourceDraft',
      ),
    ).toHaveLength(1);

    let results: unknown[] = [];
    await act(async () => {
      openDeferred.resolve({
        resource: { serviceId: 'resource-1', serviceName: document.name },
        fileId: 'db-search-guard-file',
        document,
        schemaBundle: staleCreateBundle,
        schemaBundleSource: 'module',
      });
      results = await Promise.all([createReveal, publishReveal]);
    });

    expect(results).toEqual(['revealed', 'revealed']);
    expect(commands.execute).toHaveBeenCalledWith('locode.database.refreshTables', {
      fileId: 'db-search-guard-file',
      resourceIds: ['resource-1'],
      targets: [{ resourceId: 'resource-1', tableName: 'BLANK_CERT' }],
    });
    const table = useDatabaseErStore
      .getState()
      .compareResultsByFileId[
        'db-search-guard-file'
      ]?.tables.find((item) => item.tableName === 'BLANK_CERT');
    expect(table?.compareKind).toBe('synced');
    expect(table?.displayStatus).toBe('synced');
    await waitFor(() => {
      const tableNode = (
        reactFlowMockState.props?.nodes as Array<{
          data: { tableName: string; displayStatus?: string };
        }>
      ).find((node) => node.data.tableName === 'BLANK_CERT');
      expect(tableNode?.data.displayStatus).toBe('synced');
    });
  });

  it('force scans a stale different snapshot after publishing an edited table', async () => {
    const document = createLocodeResourceDocument();
    seedLocodeResourceStore(document);
    const staleDifferentBundle = createDifferentBlankCertSchemaBundle(document);
    const publishedBundle = createPublishedBlankCertSchemaBundle(document);
    const commands = {
      execute: vi.fn(async (command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return {
            resource: { serviceId: 'resource-1', serviceName: document.name },
            fileId: 'db-search-guard-file',
            document,
            schemaBundle: staleDifferentBundle,
            schemaBundleSource: 'module',
          };
        }
        if (command === 'locode.database.refreshTables') {
          return publishedBundle;
        }
        if (command === 'locode.database.listFieldTypeLabels') {
          return {};
        }
        return undefined;
      }),
    };
    const { context } = renderCanvas({ document, commands });
    initializeReactFlow();
    const runtimeReady = context.canvasHost.interaction.onRuntimeReady as unknown as {
      mock: { calls: Array<[CanvasRendererHostRuntime | null]> };
    };
    let runtime: CanvasRendererHostRuntime | undefined;
    await waitFor(() => {
      runtime = runtimeReady.mock.calls
        .map(([candidate]) => candidate)
        .filter((candidate): candidate is CanvasRendererHostRuntime => candidate !== null)
        .at(-1);
      expect(runtime?.revealTarget).toBeTypeOf('function');
    });

    const pendingAnimationFrames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      pendingAnimationFrames.push(callback);
      return pendingAnimationFrames.length;
    });
    let revealSettled = false;
    const revealPromise = Promise.resolve(
      runtime!.revealTarget!({
        kind: 'database-table',
        tableName: 'BLANK_CERT',
      }),
    ).then((value) => {
      revealSettled = true;
      return value;
    });
    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith('locode.database.refreshTables', {
        fileId: 'db-search-guard-file',
        resourceIds: ['resource-1'],
        targets: [{ resourceId: 'resource-1', tableName: 'BLANK_CERT' }],
      });
    });
    for (let frame = 0; frame < 20 && !revealSettled; frame += 1) {
      await act(async () => {
        pendingAnimationFrames.shift()?.(frame);
        await Promise.resolve();
      });
    }
    let result: unknown;
    await act(async () => {
      result = await revealPromise;
    });

    expect(result).toBe('revealed');
    expect(commands.execute).toHaveBeenCalledWith('locode.database.refreshTables', {
      fileId: 'db-search-guard-file',
      resourceIds: ['resource-1'],
      targets: [{ resourceId: 'resource-1', tableName: 'BLANK_CERT' }],
    });
    const table = useDatabaseErStore
      .getState()
      .compareResultsByFileId[
        'db-search-guard-file'
      ]?.tables.find((item) => item.tableName === 'BLANK_CERT');
    expect(table?.compareKind).toBe('synced');
    expect(table?.displayStatus).toBe('synced');
  });

  it('keeps an unpublished table local-only after the silent reveal refresh', async () => {
    const document = createLocodeResourceDocument();
    seedLocodeResourceStore(document);
    const draftOnlyBundle = createDraftOnlyBlankCertSchemaBundle(document);
    const commands = {
      execute: vi.fn(async (command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return {
            resource: { serviceId: 'resource-1', serviceName: document.name },
            fileId: 'db-search-guard-file',
            document,
            schemaBundle: draftOnlyBundle,
            schemaBundleSource: 'module',
          };
        }
        if (command === 'locode.database.refreshTables') {
          return draftOnlyBundle;
        }
        if (command === 'locode.database.listFieldTypeLabels') {
          return {};
        }
        return undefined;
      }),
    };
    const { context } = renderCanvas({ document, commands });
    initializeReactFlow();
    const runtimeReady = context.canvasHost.interaction.onRuntimeReady as unknown as {
      mock: { calls: Array<[CanvasRendererHostRuntime | null]> };
    };
    let runtime: CanvasRendererHostRuntime | undefined;
    await waitFor(() => {
      runtime = runtimeReady.mock.calls
        .map(([candidate]) => candidate)
        .filter((candidate): candidate is CanvasRendererHostRuntime => candidate !== null)
        .at(-1);
      expect(runtime?.revealTarget).toBeTypeOf('function');
    });

    let result: unknown;
    await act(async () => {
      result = await runtime!.revealTarget!({
        kind: 'database-table',
        tableName: 'BLANK_CERT',
      });
    });

    expect(result).toBe('revealed');
    expect(commands.execute).toHaveBeenCalledWith('locode.database.refreshTables', {
      fileId: 'db-search-guard-file',
      resourceIds: ['resource-1'],
      targets: [{ resourceId: 'resource-1', tableName: 'BLANK_CERT' }],
    });
    const table = useDatabaseErStore
      .getState()
      .compareResultsByFileId[
        'db-search-guard-file'
      ]?.tables.find((item) => item.tableName === 'BLANK_CERT');
    expect(table?.compareKind).toBe('draft_only');
    expect(table?.displayStatus).toBe('local_only');
    await waitFor(() => {
      const tableNode = (
        reactFlowMockState.props?.nodes as Array<{
          data: { tableName: string; displayStatus?: string };
        }>
      ).find((node) => node.data.tableName === 'BLANK_CERT');
      expect(tableNode?.data.displayStatus).toBe('local_only');
    });
  });

  it('hydrates a newly published target into a clean document instead of a readonly projection', async () => {
    const publishedDocument = createLocodeResourceDocument();
    const staleDocument: DatabaseERDocument = {
      ...publishedDocument,
      nodes: publishedDocument.nodes.filter((node) => node.data.tableName !== 'BLANK_CERT'),
      edges: [],
    };
    seedLocodeResourceStore(staleDocument);
    const staleBundle = createDraftOnlyBlankCertSchemaBundle(publishedDocument, [
      'BLANK_CERT_APPLICATION',
      'APPLY_USERINFO',
    ]);
    const publishedBundle = createPublishedBlankCertSchemaBundle(publishedDocument, [
      'BLANK_CERT',
      'BLANK_CERT_APPLICATION',
      'APPLY_USERINFO',
    ]);
    const commands = {
      execute: vi.fn(async (command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return {
            resource: { serviceId: 'resource-1', serviceName: staleDocument.name },
            fileId: 'db-search-guard-file',
            document: staleDocument,
            schemaBundle: staleBundle,
            schemaBundleSource: 'module',
          };
        }
        if (command === 'locode.database.refreshTables') {
          return publishedBundle;
        }
        if (command === 'locode.database.listFieldTypeLabels') {
          return {};
        }
        return undefined;
      }),
    };
    const { context } = renderCanvas({ document: staleDocument, commands });
    initializeReactFlow();
    const runtimeReady = context.canvasHost.interaction.onRuntimeReady as unknown as {
      mock: { calls: Array<[CanvasRendererHostRuntime | null]> };
    };
    let runtime: CanvasRendererHostRuntime | undefined;
    await waitFor(() => {
      runtime = runtimeReady.mock.calls
        .map(([candidate]) => candidate)
        .filter((candidate): candidate is CanvasRendererHostRuntime => candidate !== null)
        .at(-1);
      expect(runtime?.revealTarget).toBeTypeOf('function');
    });

    const pendingAnimationFrames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      pendingAnimationFrames.push(callback);
      return pendingAnimationFrames.length;
    });
    let revealSettled = false;
    const revealPromise = Promise.resolve(
      runtime!.revealTarget!({
        kind: 'database-table',
        tableName: 'BLANK_CERT',
      }),
    ).then((value) => {
      revealSettled = true;
      return value;
    });
    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith('locode.database.refreshTables', {
        fileId: 'db-search-guard-file',
        resourceIds: ['resource-1'],
        targets: [{ resourceId: 'resource-1', tableName: 'BLANK_CERT' }],
      });
    });
    for (let frame = 0; frame < 20 && !revealSettled; frame += 1) {
      await act(async () => {
        pendingAnimationFrames.shift()?.(frame);
        await Promise.resolve();
      });
    }
    let result: unknown;
    await act(async () => {
      result = await revealPromise;
    });

    expect(result).toBe('revealed');
    expect(
      useDatabaseErStore
        .getState()
        .documentsByFileId[
          'db-search-guard-file'
        ]?.nodes.some((node) => node.data.tableName === 'BLANK_CERT'),
    ).toBe(true);
    await waitFor(() => {
      const tableNode = (
        reactFlowMockState.props?.nodes as Array<{
          data: {
            tableName: string;
            displayStatus?: string;
            isRemoteProjection?: boolean;
            isReadonly?: boolean;
          };
        }>
      ).find((node) => node.data.tableName === 'BLANK_CERT');
      expect(tableNode?.data.displayStatus).toBe('synced');
      expect(tableNode?.data.isRemoteProjection).not.toBe(true);
      expect(tableNode?.data.isReadonly).not.toBe(true);
    });
  });

  it('does not let a superseded slow refresh override the latest table reveal', async () => {
    const document = createLocodeResourceDocument();
    seedLocodeResourceStore(document);
    const tableNames = ['BLANK_CERT', 'BLANK_CERT_APPLICATION'];
    const staleBundle = createDraftOnlyBlankCertSchemaBundle(document, tableNames);
    const publishedBundle = createPublishedBlankCertSchemaBundle(document, tableNames);
    const firstScan = createDeferred<unknown>();
    let enqueueCount = 0;
    const commands = {
      execute: vi.fn((command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return Promise.resolve({
            resource: { serviceId: 'resource-1', serviceName: document.name },
            fileId: 'db-search-guard-file',
            document,
            schemaBundle: staleBundle,
            schemaBundleSource: 'module',
          });
        }
        if (command === 'locode.database.refreshTables') {
          enqueueCount += 1;
          return enqueueCount === 1 ? firstScan.promise : Promise.resolve(publishedBundle);
        }
        if (command === 'locode.database.listFieldTypeLabels') {
          return Promise.resolve({});
        }
        return Promise.resolve(undefined);
      }),
    };
    const { context } = renderCanvas({ document, commands });
    initializeReactFlow();
    reactFlowMockState.instance.setViewport.mockClear();
    const runtimeReady = context.canvasHost.interaction.onRuntimeReady as unknown as {
      mock: { calls: Array<[CanvasRendererHostRuntime | null]> };
    };
    let runtime: CanvasRendererHostRuntime | undefined;
    await waitFor(() => {
      runtime = runtimeReady.mock.calls
        .map(([candidate]) => candidate)
        .filter((candidate): candidate is CanvasRendererHostRuntime => candidate !== null)
        .at(-1);
      expect(runtime?.revealTarget).toBeTypeOf('function');
    });

    const firstReveal = runtime!.revealTarget!({
      kind: 'database-table',
      tableName: 'BLANK_CERT',
    });
    await waitFor(() => {
      expect(enqueueCount).toBe(1);
    });
    let latestResult: unknown;
    await act(async () => {
      latestResult = await runtime!.revealTarget!({
        kind: 'database-table',
        tableName: 'BLANK_CERT_APPLICATION',
      });
    });
    expect(latestResult).toBe('revealed');
    expect(useDatabaseErStore.getState().focusedCompareTableByFileId['db-search-guard-file']).toBe(
      'BLANK_CERT_APPLICATION',
    );

    let firstResult: unknown;
    await act(async () => {
      firstScan.resolve(staleBundle);
      firstResult = await firstReveal;
    });

    expect(firstResult).toBe('revealed');
    expect(useDatabaseErStore.getState().focusedCompareTableByFileId['db-search-guard-file']).toBe(
      'BLANK_CERT_APPLICATION',
    );
    expect(
      useDatabaseErStore
        .getState()
        .compareResultsByFileId[
          'db-search-guard-file'
        ]?.tables.find((item) => item.tableName === 'BLANK_CERT_APPLICATION')?.displayStatus,
    ).toBe('synced');
    expect(reactFlowMockState.instance.setViewport).toHaveBeenCalledTimes(1);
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
    initializeReactFlow();
    reactFlowMockState.instance.setViewport.mockClear();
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
        tableId: 'metadata-table-blank-cert',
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
    expect(reactFlowMockState.instance.setViewport).toHaveBeenCalledTimes(1);
    expect(reactFlowMockState.instance.setViewport.mock.calls[0]?.[1]).toEqual({ duration: 240 });
  });

  it('preserves edits made while a clean-tab hydration request is in flight', async () => {
    const initialDocument = createLocodeResourceDocument();
    seedLocodeResourceStore(initialDocument);
    const remoteDocument: DatabaseERDocument = {
      ...initialDocument,
      nodes: initialDocument.nodes.map((node) =>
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
    const locallyEditedDocument: DatabaseERDocument = {
      ...initialDocument,
      nodes: initialDocument.nodes.map((node) =>
        node.data.tableName === 'BLANK_CERT'
          ? {
              ...node,
              data: {
                ...node.data,
                columns: [
                  ...node.data.columns,
                  { name: 'LOCAL_EDIT', type: 'VARCHAR2', length: 32 },
                ],
              },
            }
          : node,
      ),
    };
    const openDeferred = createDeferred<unknown>();
    const commands = {
      execute: vi.fn((command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return openDeferred.promise;
        }
        if (command === 'locode.database.listFieldTypeLabels') {
          return Promise.resolve({});
        }
        return Promise.resolve(undefined);
      }),
    };
    const { context, rerender } = renderCanvas({
      document: initialDocument,
      content: initialDocument,
      commands,
    });
    initializeReactFlow();
    const runtimeReady = context.canvasHost.interaction.onRuntimeReady as unknown as {
      mock: { calls: Array<[CanvasRendererHostRuntime | null]> };
    };
    let runtime: CanvasRendererHostRuntime | undefined;
    await waitFor(() => {
      runtime = runtimeReady.mock.calls
        .map(([candidate]) => candidate)
        .filter((candidate): candidate is CanvasRendererHostRuntime => candidate !== null)
        .at(-1);
      expect(runtime?.revealTarget).toBeTypeOf('function');
    });

    const revealPromise = runtime!.revealTarget!({
      kind: 'database-table',
      tableName: 'BLANK_CERT',
    });
    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
        fileId: 'db-search-guard-file',
        openTab: false,
      });
    });

    await act(async () => {
      useDatabaseErStore.getState().setDocument('db-search-guard-file', locallyEditedDocument);
      rerender(
        <ERCanvasRenderer context={{ ...context, file: { ...context.file, isDirty: true } }} />,
      );
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(useDatabaseErStore.getState().documentsByFileId['db-search-guard-file']).toBe(
        locallyEditedDocument,
      );
    });

    let result: unknown;
    await act(async () => {
      openDeferred.resolve({
        resource: { serviceId: 'resource-1', serviceName: remoteDocument.name },
        fileId: 'db-search-guard-file',
        document: remoteDocument,
        schemaBundle: createPublishedBlankCertSchemaBundle(remoteDocument),
        schemaBundleSource: 'module',
      });
      result = await revealPromise;
    });

    expect(result).toBe('revealed');
    const state = useDatabaseErStore.getState();
    const workingColumns = state.documentsByFileId['db-search-guard-file']?.nodes.find(
      (node) => node.data.tableName === 'BLANK_CERT',
    )?.data.columns;
    expect(workingColumns?.some((column) => column.name === 'LOCAL_EDIT')).toBe(true);
    expect(workingColumns?.some((column) => column.name === 'REMOTE_ONLY')).toBe(false);
    const remoteColumns = state.compareResultsByFileId[
      'db-search-guard-file'
    ]?.metadataSnapshot.tables.find((table) => table.tableName === 'BLANK_CERT')?.columns;
    expect(remoteColumns?.some((column) => column.name === 'REMOTE_ONLY')).toBe(true);
  });

  it('cancels a delayed reveal when the renderer switches to another database file', async () => {
    const documentA = createLocodeResourceDocument();
    seedLocodeResourceStore(documentA);
    const openDeferred = createDeferred<unknown>();
    const commands = {
      execute: vi.fn((command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return openDeferred.promise;
        }
        if (command === 'locode.database.listFieldTypeLabels') {
          return Promise.resolve({});
        }
        return Promise.resolve(undefined);
      }),
    };
    const {
      context: contextA,
      container,
      rerender,
    } = renderCanvas({
      document: documentA,
      content: documentA,
      commands,
    });
    initializeReactFlow();
    reactFlowMockState.instance.setViewport.mockClear();
    const runtimeReady = contextA.canvasHost.interaction.onRuntimeReady as unknown as {
      mock: { calls: Array<[CanvasRendererHostRuntime | null]> };
    };
    let runtimeA: CanvasRendererHostRuntime | undefined;
    await waitFor(() => {
      runtimeA = runtimeReady.mock.calls
        .map(([candidate]) => candidate)
        .filter((candidate): candidate is CanvasRendererHostRuntime => candidate !== null)
        .at(-1);
      expect(runtimeA?.revealTarget).toBeTypeOf('function');
    });

    const revealPromise = runtimeA!.revealTarget!({
      kind: 'database-table',
      tableName: 'BLANK_CERT',
    });
    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
        fileId: 'db-search-guard-file',
        openTab: false,
      });
    });

    const documentB = createLocodeResourceDocument({
      ...createDocument(),
      id: 'db-search-guard-b',
      name: '第二数据库',
    });
    const contextB = createContext(documentB, { commands, content: documentB });
    contextB.file.id = 'db-search-guard-file-b';
    useDatabaseErStore.setState((state) => ({
      documentsByFileId: {
        ...state.documentsByFileId,
        'db-search-guard-file-b': documentB,
      },
      compareResultsByFileId: {
        ...state.compareResultsByFileId,
        'db-search-guard-file-b': compareDatabaseSchemas(
          documentB,
          createMockRemoteSnapshot(documentB),
        ),
      },
    }));
    await act(async () => {
      rerender(<ERCanvasRenderer context={contextB} />);
      await Promise.resolve();
    });

    let result: unknown;
    await act(async () => {
      openDeferred.resolve({
        resource: { serviceId: 'resource-1', serviceName: documentA.name },
        fileId: 'db-search-guard-file',
        document: documentA,
        schemaBundle: createPublishedBlankCertSchemaBundle(documentA),
        schemaBundleSource: 'module',
      });
      result = await revealPromise;
    });

    expect(result).toBe('revealed');
    expect(reactFlowMockState.instance.setViewport).not.toHaveBeenCalled();
    expect(container.querySelector('.er-design-details')).toBeNull();
    expect(
      (reactFlowMockState.props?.nodes as Array<{ selected?: boolean }>).some(
        (node) => node.selected,
      ),
    ).toBe(false);
    const activeDocument =
      useDatabaseErStore.getState().documentsByFileId['db-search-guard-file-b'];
    expect(activeDocument?.id).toBe(documentB.id);
    expect(
      activeDocument?.nodes.some((node) =>
        node.data.columns.some((column) => column.name === 'REMOTE_ONLY'),
      ),
    ).toBe(false);
  });

  it('waits for a delayed first resource open from AI context before revealing the table', async () => {
    const remoteDocument = createLocodeResourceDocument();
    const remoteBundle = createPublishedBlankCertSchemaBundle(remoteDocument);
    const openDeferred = createDeferred<unknown>();
    const commands = {
      execute: vi.fn((command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return openDeferred.promise;
        }
        if (command === 'locode.database.listFieldTypeLabels') {
          return Promise.resolve({});
        }
        return Promise.resolve(undefined);
      }),
    };
    const { context, container } = renderCanvas({
      document: remoteDocument,
      content: {
        type: 'database-er-ai-context',
        resourceId: 'resource-1',
        tables: [],
      },
      commands,
    });
    initializeReactFlow();
    reactFlowMockState.instance.setViewport.mockClear();
    const runtimeReady = context.canvasHost.interaction.onRuntimeReady as unknown as {
      mock: { calls: Array<[CanvasRendererHostRuntime | null]> };
    };
    let runtime: CanvasRendererHostRuntime | undefined;
    await waitFor(() => {
      runtime = runtimeReady.mock.calls
        .map(([candidate]) => candidate)
        .filter((candidate): candidate is CanvasRendererHostRuntime => candidate !== null)
        .at(-1);
      expect(runtime?.revealTarget).toBeTypeOf('function');
    });

    const pendingAnimationFrames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      pendingAnimationFrames.push(callback);
      return pendingAnimationFrames.length;
    });
    let revealSettled = false;
    let revealResult: unknown;
    const revealPromise = Promise.resolve(
      runtime!.revealTarget!({ kind: 'database-table', tableName: 'BLANK_CERT' }),
    ).then((result) => {
      revealSettled = true;
      return result;
    });
    await waitFor(() => {
      expect(commands.execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
        fileId: 'db-search-guard-file',
        openTab: false,
      });
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(revealSettled).toBe(false);

    await act(async () => {
      openDeferred.resolve({
        resource: { serviceId: 'resource-1', serviceName: remoteDocument.name },
        fileId: 'db-search-guard-file',
        document: remoteDocument,
        schemaBundle: remoteBundle,
        schemaBundleSource: 'module',
      });
      await Promise.resolve();
      await Promise.resolve();
    });
    for (let frame = 0; frame < 20 && !revealSettled; frame += 1) {
      await act(async () => {
        pendingAnimationFrames.shift()?.(frame);
        await Promise.resolve();
      });
    }
    await act(async () => {
      revealResult = await revealPromise;
    });

    expect(revealResult).toBe('revealed');
    await waitFor(() => {
      const selectedNode = (
        reactFlowMockState.props?.nodes as Array<{
          id: string;
          selected?: boolean;
        }>
      ).find((node) => node.id === 'table-blank-cert');
      expect(selectedNode?.selected).toBe(true);
    });
    expect(container.querySelector('.er-design-details') === null).toBe(false);
    expect(reactFlowMockState.instance.setViewport).toHaveBeenLastCalledWith(expect.any(Object), {
      duration: 240,
    });
  });

  it('forces Locode resource hydration when external tab content changes after AI publish', async () => {
    const document = createLocodeResourceDocument();
    seedLocodeResourceStore(document);
    const refreshedDocument = {
      ...document,
      viewport: { x: 24, y: 36, zoom: 1 },
    };
    const publishedBundle = createPublishedBlankCertSchemaBundle(refreshedDocument);
    const initialBundle = createDraftOnlyBlankCertSchemaBundle(
      document,
      document.nodes.map((node) => node.data.tableName),
    );
    seedLocodeResourceStore(document, initialBundle);
    let externalRefresh = false;
    const commands = {
      execute: vi.fn(async (command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return externalRefresh
            ? createResourceOpenResult(refreshedDocument, publishedBundle)
            : createResourceOpenResult(document, initialBundle);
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
      expect(
        useDatabaseErStore.getState().compareResultsByFileId['db-search-guard-file']?.scannedAt,
      ).toBe(initialBundle.scannedAt);
    });
    expect(
      commands.execute.mock.calls.filter(
        ([command]) => command === 'locode.database.openResourceDraft',
      ),
    ).toHaveLength(0);

    externalRefresh = true;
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
      expect(
        commands.execute.mock.calls.filter(
          ([command]) => command === 'locode.database.openResourceDraft',
        ),
      ).toHaveLength(1);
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
    expect(
      useDatabaseErStore.getState().documentsByFileId['db-search-guard-file']?.viewport,
    ).toEqual(refreshedDocument.viewport);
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
    const initialOpenResult = createResourceOpenResult(initialDocument);
    const refreshedOpenResult = createResourceOpenResult(refreshedDocument);
    seedLocodeResourceStore(initialDocument, initialOpenResult.schemaBundle);
    let externalRefresh = false;
    const commands = {
      execute: vi.fn(async (command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          return externalRefresh ? refreshedOpenResult : initialOpenResult;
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
      expect(
        useDatabaseErStore.getState().compareResultsByFileId['db-search-guard-file']?.scannedAt,
      ).toBe(initialOpenResult.schemaBundle.scannedAt);
    });
    expect(reactFlowMockState.props?.edges).toEqual([]);
    expect(
      commands.execute.mock.calls.filter(
        ([command]) => command === 'locode.database.openResourceDraft',
      ),
    ).toHaveLength(0);
    commands.execute.mockClear();

    externalRefresh = true;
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
    expect(replaceDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        nodes: expect.arrayContaining([
          expect.objectContaining({ id: 'table-1', position: { x: 128, y: 112 } }),
        ]),
      }),
    );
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

    expect(replaceDocument).toHaveBeenCalledOnce();
    replaceDocument.mockClear();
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

    expect(replaceDocument).not.toHaveBeenCalled();
    expect(markDirty).toHaveBeenLastCalledWith(false);
  });

  it('saves the next file independently and keeps its pending save when the previous save finishes', async () => {
    const first = createLocodeResourceDocument({
      ...createDocument(),
      docId: 'doc-first',
      resources: [{ resourceId: 'resource-1' }],
    });
    const second = { ...first, id: 'second-design', docId: 'doc-second', name: '第二个设计' };
    const firstSaved = createDeferred<{
      localRevision: number;
      content: Record<string, unknown>;
    }>();
    const secondSaved = createDeferred<{
      localRevision: number;
      content: Record<string, unknown>;
    }>();
    const commands = {
      execute: vi.fn((command: string, input?: { fileId?: string }) => {
        if (command === 'locode.database.persistTableDesign')
          return input?.fileId === 'first-file' ? firstSaved.promise : secondSaved.promise;
        return undefined;
      }),
    };
    useDatabaseErStore.setState({
      documentsByFileId: { 'first-file': first, 'second-file': second },
      compareResultsByFileId: {
        'first-file': compareDatabaseSchemas(first, createMockRemoteSnapshot(first)),
        'second-file': compareDatabaseSchemas(second, createMockRemoteSnapshot(second)),
      },
    });
    const firstCallbacks: SaveRequestCallback[] = [];
    const secondCallbacks: SaveRequestCallback[] = [];
    const view = render(
      <ERCanvasRenderer
        context={createContext(first, {
          commands,
          fileId: 'first-file',
          saveCallbacks: firstCallbacks,
        })}
      />,
    );
    await waitFor(() => expect(firstCallbacks).toHaveLength(1));
    const firstSave = firstCallbacks[0]!();
    view.rerender(
      <ERCanvasRenderer
        context={createContext(second, {
          commands,
          fileId: 'second-file',
          saveCallbacks: secondCallbacks,
        })}
      />,
    );
    await waitFor(() => expect(secondCallbacks).toHaveLength(1));
    const secondSave = secondCallbacks[0]!();
    expect(
      commands.execute.mock.calls.filter(
        ([command]) => command === 'locode.database.persistTableDesign',
      ),
    ).toHaveLength(2);
    const firstContent = serializeDesignDocument(first);
    const secondContent = serializeDesignDocument(second);
    await act(async () => {
      firstSaved.resolve({ localRevision: 1, content: firstContent });
      await firstSave;
    });
    expect(
      useDatabaseErStore.getState().documentsByFileId['second-file']?.tableDesignSource,
    ).not.toEqual(firstContent);
    expect(secondCallbacks[0]!()).toBe(secondSave);
    expect(
      commands.execute.mock.calls.filter(
        ([command]) => command === 'locode.database.persistTableDesign',
      ),
    ).toHaveLength(2);
    await act(async () => {
      secondSaved.resolve({ localRevision: 2, content: secondContent });
      await secondSave;
    });
    expect(useDatabaseErStore.getState().documentsByFileId['second-file']).toMatchObject({
      docId: 'doc-second',
      localRevision: 2,
      tableDesignSource: secondContent,
    });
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

  it('centers manual table selection and Focus Selected in the actual canvas viewport', async () => {
    const { container } = renderCanvas();
    initializeReactFlow();
    reactFlowMockState.instance.setViewport.mockClear();
    const canvas = container.querySelector<HTMLElement>('.er-canvas');
    await waitFor(() => {
      expect((reactFlowMockState.props?.nodes as unknown[])?.length).toBe(3);
    });
    const node = (reactFlowMockState.props?.nodes as Array<{ id: string }>).find(
      (item) => item.id === 'table-blank-cert',
    );
    expect(canvas === null).toBe(false);
    expect(node).toBeDefined();

    await act(async () => {
      (
        reactFlowMockState.props?.onNodeClick as (
          event: { target: EventTarget },
          selectedNode: { id: string },
        ) => void
      )?.({ target: canvas! }, node!);
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(reactFlowMockState.instance.setViewport.mock.calls.length).toBe(1);
    });
    expect(screen.getByRole('tab', { name: '设计', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(container.querySelector('.er-design-details')).toBeInTheDocument();
    expect(container.querySelector('.editor-drawer')).toBeNull();
    const viewport = reactFlowMockState.instance.setViewport.mock.calls[0]?.[0] as {
      x: number;
      y: number;
      zoom: number;
    };
    const projectedCenterX = viewport.x + (100 + 380 / 2) * viewport.zoom;
    const projectedCenterY = viewport.y + (200 + 160 / 2) * viewport.zoom;
    expect(Math.abs(projectedCenterX - 600)).toBeLessThan(0.001);
    expect(Math.abs(projectedCenterY - (104 + (900 - 104 - 16) / 2))).toBeLessThan(0.001);
    expect(reactFlowMockState.instance.setViewport.mock.calls[0]?.[1]).toEqual({ duration: 240 });

    reactFlowMockState.instance.setViewport.mockClear();
    const focusAction = toolRailMockState.props?.actions?.find(
      (action) => action.id === 'focus-selection',
    );
    expect(focusAction?.disabled).toBe(false);
    await act(async () => {
      focusAction?.onClick?.();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(reactFlowMockState.instance.setViewport.mock.calls.length).toBe(1);
    });
    expect(reactFlowMockState.instance.setViewport.mock.calls[0]?.[1]).toEqual({ duration: 240 });
  });

  it('waits for a measured runtime node and lets the latest table focus win', async () => {
    const { container } = renderCanvas();
    initializeReactFlow();
    reactFlowMockState.instance.setViewport.mockClear();
    const canvas = container.querySelector<HTMLElement>('.er-canvas');
    await waitFor(() => {
      expect((reactFlowMockState.props?.nodes as unknown[])?.length).toBe(3);
    });
    const nodes = reactFlowMockState.props?.nodes as Array<{
      id: string;
      position: { x: number; y: number };
    }>;
    const firstNode = nodes.find((item) => item.id === 'table-blank-cert')!;
    const latestNode = nodes.find((item) => item.id === 'table-blank-application')!;
    let latestMeasurementCalls = 0;
    reactFlowMockState.instance.getNode.mockImplementation((nodeId: string) => {
      const node = (reactFlowMockState.props?.nodes as typeof nodes).find(
        (item) => item.id === nodeId,
      );
      if (!node) return undefined;
      if (nodeId === latestNode.id) {
        latestMeasurementCalls += 1;
      }
      return {
        ...node,
        measured:
          nodeId === latestNode.id && latestMeasurementCalls < 3
            ? { width: 0, height: 0 }
            : { width: 380, height: 160 },
      };
    });

    await act(async () => {
      const onNodeClick = reactFlowMockState.props?.onNodeClick as (
        event: { target: EventTarget },
        selectedNode: { id: string },
      ) => void;
      onNodeClick({ target: canvas! }, firstNode);
      onNodeClick({ target: canvas! }, latestNode);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(reactFlowMockState.instance.setViewport.mock.calls.length).toBe(1);
    });
    expect(latestMeasurementCalls).toBe(3);
    expect(reactFlowMockState.instance.getNodesBounds.mock.calls[0]?.[0]?.[0]?.id).toBe(
      latestNode.id,
    );
  });

  it('cancels a delayed table focus when the user starts moving the canvas', async () => {
    const { container } = renderCanvas();
    initializeReactFlow();
    reactFlowMockState.instance.setViewport.mockClear();
    const canvas = container.querySelector<HTMLElement>('.er-canvas');
    await waitFor(() => {
      expect((reactFlowMockState.props?.nodes as unknown[])?.length).toBe(3);
    });
    const node = (
      reactFlowMockState.props?.nodes as Array<{
        id: string;
        position: { x: number; y: number };
      }>
    ).find((item) => item.id === 'table-blank-cert')!;
    reactFlowMockState.instance.getNode.mockImplementation(() => ({
      ...node,
      measured: { width: 0, height: 0 },
    }));

    await act(async () => {
      (
        reactFlowMockState.props?.onNodeClick as (
          event: { target: EventTarget },
          selectedNode: { id: string },
        ) => void
      )({ target: canvas! }, node);
      (reactFlowMockState.props?.onMoveStart as (event: MouseEvent) => void)?.(
        new MouseEvent('mousedown'),
      );
      await Promise.resolve();
    });

    expect(container.querySelector('.er-design-details') === null).toBe(false);
    expect(reactFlowMockState.instance.setViewport.mock.calls.length).toBe(0);
  });

  it('keeps a delayed table focus when React Flow starts a programmatic move', async () => {
    const { container } = renderCanvas();
    initializeReactFlow();
    reactFlowMockState.instance.setViewport.mockClear();
    const canvas = container.querySelector<HTMLElement>('.er-canvas');
    await waitFor(() => {
      expect((reactFlowMockState.props?.nodes as unknown[])?.length).toBe(3);
    });
    const node = (
      reactFlowMockState.props?.nodes as Array<{
        id: string;
        position: { x: number; y: number };
      }>
    ).find((item) => item.id === 'table-blank-cert')!;
    let measurementCalls = 0;
    reactFlowMockState.instance.getNode.mockImplementation(() => {
      measurementCalls += 1;
      return {
        ...node,
        measured: measurementCalls < 3 ? { width: 0, height: 0 } : { width: 380, height: 160 },
      };
    });

    await act(async () => {
      (
        reactFlowMockState.props?.onNodeClick as (
          event: { target: EventTarget },
          selectedNode: { id: string },
        ) => void
      )({ target: canvas! }, node);
      (reactFlowMockState.props?.onMoveStart as (event: null) => void)?.(null);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(reactFlowMockState.instance.setViewport.mock.calls.length).toBe(1);
    });
    expect(measurementCalls).toBe(3);
  });

  it('does not let a queued relation reveal override a later user move', async () => {
    const { context } = renderCanvas();
    initializeReactFlow();
    reactFlowMockState.instance.fitView.mockClear();
    await waitFor(() => {
      expect((reactFlowMockState.props?.nodes as unknown[])?.length).toBe(3);
    });
    const runtimeReady = context.canvasHost.interaction.onRuntimeReady as unknown as {
      mock: { calls: Array<[CanvasRendererHostRuntime | null]> };
    };
    let runtime: CanvasRendererHostRuntime | undefined;
    await waitFor(() => {
      runtime = runtimeReady.mock.calls
        .map(([candidate]) => candidate)
        .filter((candidate): candidate is CanvasRendererHostRuntime => candidate !== null)
        .at(-1);
      expect(runtime?.revealTarget).toBeTypeOf('function');
    });
    const pendingAnimationFrames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      pendingAnimationFrames.push(callback);
      return pendingAnimationFrames.length;
    });

    let revealResult: unknown;
    const revealPromise = runtime!.revealTarget!({
      kind: 'database-relation',
      sourceTable: 'BLANK_CERT',
      targetTable: 'BLANK_CERT_APPLICATION',
    });
    await act(async () => {
      pendingAnimationFrames.shift()?.(0);
      await Promise.resolve();
      revealResult = await revealPromise;
    });
    expect(revealResult).toBe('revealed');
    expect(pendingAnimationFrames).toHaveLength(1);

    await act(async () => {
      (reactFlowMockState.props?.onMoveStart as (event: MouseEvent) => void)?.(
        new MouseEvent('mousedown'),
      );
      pendingAnimationFrames.shift()?.(1);
      await Promise.resolve();
    });

    expect(reactFlowMockState.instance.fitView).not.toHaveBeenCalled();
  });

  it('consumes a superseded MCP reveal without reporting a false not-found result', async () => {
    const { context } = renderCanvas();
    initializeReactFlow();
    reactFlowMockState.instance.setViewport.mockClear();
    reactFlowMockState.instance.setViewport.mockImplementation(() => new Promise(() => undefined));
    await waitFor(() => {
      expect((reactFlowMockState.props?.nodes as unknown[])?.length).toBe(3);
    });
    const runtimeReady = context.canvasHost.interaction.onRuntimeReady as unknown as {
      mock: { calls: Array<[CanvasRendererHostRuntime | null]> };
    };
    let runtime: CanvasRendererHostRuntime | undefined;
    await waitFor(() => {
      runtime = runtimeReady.mock.calls
        .map(([candidate]) => candidate)
        .filter((candidate): candidate is CanvasRendererHostRuntime => candidate !== null)
        .at(-1);
      expect(runtime?.revealTarget).toBeTypeOf('function');
    });
    let results: unknown[] = [];
    await act(async () => {
      results = await Promise.all([
        runtime!.revealTarget!({ kind: 'database-table', tableName: 'BLANK_CERT' }),
        runtime!.revealTarget!({
          kind: 'database-table',
          tableName: 'BLANK_CERT_APPLICATION',
        }),
      ]);
    });

    expect(results).toEqual(['revealed', 'revealed']);
    expect(reactFlowMockState.instance.setViewport.mock.calls.length).toBe(1);
    expect(reactFlowMockState.instance.getNodesBounds.mock.calls[0]?.[0]?.[0]?.id).toBe(
      'table-blank-application',
    );
  });

  it('places table selection in the shared console without a second drawer or resize handle', async () => {
    const { container } = renderCanvas();
    initializeReactFlow();
    reactFlowMockState.instance.setViewport.mockClear();
    const canvas = container.querySelector<HTMLElement>('.er-canvas');
    await waitFor(() => {
      expect((reactFlowMockState.props?.nodes as unknown[])?.length).toBe(3);
    });
    const nodes = reactFlowMockState.props?.nodes as Array<{ id: string }>;
    const firstNode = nodes.find((item) => item.id === 'table-blank-cert')!;
    const secondNode = nodes.find((item) => item.id === 'table-blank-application')!;
    const selectNode = async (node: { id: string }) => {
      await act(async () => {
        (
          reactFlowMockState.props?.onNodeClick as (
            event: { target: EventTarget },
            selectedNode: { id: string },
          ) => void
        )({ target: canvas! }, node);
        await Promise.resolve();
      });
    };

    await selectNode(firstNode);
    await waitFor(() => {
      expect(reactFlowMockState.instance.setViewport.mock.calls.length).toBe(1);
    });
    const hostConsole = screen.getByTestId('host-bottom-panel');
    expect(hostConsole.querySelector('.er-design-details')).toBeInTheDocument();
    expect(container.querySelector('.editor-drawer')).toBeNull();
    expect(container.querySelector('.editor-drawer__resize-handle')).toBeNull();
    expect(container.querySelector('.er-design-details__header')).toBeNull();
    const focusCallsBeforeSwitch = reactFlowMockState.instance.setViewport.mock.calls.length;
    fireEvent.click(screen.getByRole('tab', { name: '问题', exact: true }));
    expect(hostConsole.querySelector('.er-design-details')).toBeNull();

    await selectNode(secondNode);
    await waitFor(() => {
      expect(reactFlowMockState.instance.setViewport.mock.calls.length).toBe(
        focusCallsBeforeSwitch + 1,
      );
    });
    expect(screen.getByRole('tab', { name: '设计', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(hostConsole.querySelectorAll('.er-design-details')).toHaveLength(1);
    expect(container.querySelector('.editor-drawer__resize-handle')).toBeNull();
  });
});

describe('ER canvas table removal integration', () => {
  async function setupRemoval(
    status: 'synced' | 'draft_new' | 'db_missing' = 'synced',
    options: { readOnly?: boolean; deleteError?: string; otherReferences?: boolean } = {},
  ) {
    const fixture = seedPublishedRelationFixture();
    const document = { ...fixture.document, docId: 'removal-design' };
    const keepOtherTables = (table: { tableName: string }) => table.tableName !== 'BLANK_CERT';
    const metadata = {
      ...fixture.bundle.metadata,
      tables:
        status === 'draft_new'
          ? fixture.bundle.metadata.tables.filter(keepOtherTables)
          : fixture.bundle.metadata.tables,
    };
    const physical = {
      ...fixture.bundle.physical,
      tables:
        status === 'synced'
          ? fixture.bundle.physical.tables
          : fixture.bundle.physical.tables.filter(keepOtherTables),
    };
    const bundle = createDatabaseSchemaBundle({
      ...fixture.bundle,
      draft: {
        ...fixture.bundle.draft,
        tables: fixture.bundle.draft.tables.map((table) => ({
          ...table,
          publishStatus: status === 'draft_new' && table.tableName === 'BLANK_CERT' ? 'N' : 'S',
        })),
      },
      metadata,
      physical,
      physicalDrift: computePhysicalDrift(metadata, physical),
    });
    useDatabaseErStore.getState().setCompareResult(
      'db-search-guard-file',
      compareDatabaseSchemas(document, bundle.metadata, {
        draftSnapshot: bundle.draft,
        physicalDrift: bundle.physicalDrift,
      }),
    );
    const commands = {
      execute: vi.fn(async (command: string, _payload?: unknown) => {
        if (command === 'locode.database.openResourceDraft')
          return createResourceOpenResult(document, bundle);
        if (command === 'locode.database.readCachedSchemaBundle') return bundle;
        if (command === 'locode.database.listFieldTypeLabels') return {};
        if (command === 'locode.database.previewTableDeletion')
          return options.otherReferences
            ? {
                canDelete: false,
                referencedDocuments: [{ documentId: 'other', docName: '其它设计' }],
              }
            : { canDelete: true, fingerprint: 'fp' };
        if (command === 'locode.database.deleteTableDefinition' && options.deleteError)
          throw new Error(options.deleteError);
        // The host delete command returns no document/bundle; success is an undefined return.
        return undefined;
      }),
    };
    const saveCallbacks: SaveRequestCallback[] = [];
    const context = createContext(document, { commands, saveCallbacks });
    context.surface = { readOnly: Boolean(options.readOnly) };
    const view = render(<ERCanvasRenderer context={context} />);
    await waitFor(() => {
      const nodes = reactFlowMockState.props?.nodes as DatabaseERDocument['nodes'];
      expect(nodes?.find((node) => node.id === 'table-blank-cert')?.data.structureStatus).toBe(
        status,
      );
    });
    const selected = (reactFlowMockState.props?.nodes as DatabaseERDocument['nodes']).find(
      (node) => node.id === 'table-blank-cert',
    );
    await act(async () => {
      (reactFlowMockState.props?.onNodeClick as (event: unknown, node: unknown) => void)(
        { target: view.container.querySelector('.er-canvas') },
        selected,
      );
    });
    await waitFor(() => expect(saveCallbacks).toHaveLength(1));
    const current = () => useDatabaseErStore.getState().documentsByFileId['db-search-guard-file']!;
    const undo = async () => {
      const callback = vi.mocked(context.document!.onUndoRequest!).mock.calls.at(-1)?.[0];
      expect(callback).toBeDefined();
      await act(async () => {
        await callback?.();
      });
    };
    return { ...view, context, commands, saveCallbacks, current, undo };
  }

  it('removes an ordinary table and its relations only from the design, saves that layout and keeps undo', async () => {
    const fixture = await setupRemoval();
    fireEvent.click(screen.getByRole('button', { name: '删除选中对象' }));
    await waitFor(() => expect(fixture.current().nodes).toHaveLength(2));
    expect(fixture.current().edges).toEqual([]);
    expect(fixture.commands.execute).not.toHaveBeenCalledWith(
      'locode.database.previewTableDeletion',
      expect.anything(),
    );
    expect(fixture.commands.execute).not.toHaveBeenCalledWith(
      'locode.database.deleteTableDefinition',
      expect.anything(),
    );
    await act(async () => {
      await fixture.saveCallbacks.at(-1)?.();
    });
    expect(fixture.commands.execute).toHaveBeenCalledWith(
      'locode.database.persistTableDesign',
      expect.objectContaining({
        document: expect.objectContaining({
          nodes: expect.arrayContaining([expect.objectContaining({ id: 'table-users' })]),
          edges: [],
        }),
      }),
    );
    const persisted = fixture.commands.execute.mock.calls.find(
      ([command]) => command === 'locode.database.persistTableDesign',
    )?.[1] as { document: DatabaseERDocument };
    expect(persisted.document.nodes).toHaveLength(2);
    await fixture.undo();
    expect(fixture.current().nodes).toHaveLength(3);
    expect(fixture.current().edges).toHaveLength(1);
  });

  it.each(['Delete', 'Backspace'])(
    'routes canvas %s through removal while ignoring text inputs',
    async (key) => {
      const fixture = await setupRemoval();
      const flow = screen.getByTestId('react-flow');
      const input = window.document.createElement('input');
      flow.append(input);
      fireEvent.keyDown(input, { key });
      expect(fixture.current().nodes).toHaveLength(3);
      fireEvent.keyDown(flow, { key });
      await waitFor(() => expect(fixture.current().nodes).toHaveLength(2));
      expect(fixture.current().edges).toEqual([]);
    },
  );

  it.each(['search', 'readonly'] as const)(
    'blocks toolbar and keyboard deletion in %s mode',
    async (mode) => {
      const fixture = await setupRemoval('draft_new', { readOnly: mode === 'readonly' });
      if (mode === 'search') await activateSearch();
      expect(screen.getByRole('button', { name: '删除选中对象' })).toBeDisabled();
      fireEvent.keyDown(screen.getByTestId('react-flow'), { key: 'Delete' });
      await act(async () => {
        await Promise.resolve();
      });
      expect(fixture.current().nodes).toHaveLength(3);
      expect(fixture.commands.execute).not.toHaveBeenCalledWith(
        'locode.database.previewTableDeletion',
        expect.anything(),
      );
    },
  );

  it.each(['draft_new', 'db_missing'] as const)(
    'confirms %s deletion, preserves cancellation and clears undo only after success',
    async (status) => {
      const fixture = await setupRemoval(status);
      const open = async () => {
        fireEvent.click(screen.getByRole('button', { name: '删除选中对象' }));
        const dialog = await screen.findByRole('dialog', { name: '彻底删除表 BLANK_CERT？' });
        await waitFor(() =>
          expect(within(dialog).getByRole('button', { name: '彻底删除' })).toBeEnabled(),
        );
        return dialog;
      };
      const first = await open();
      fireEvent.click(within(first).getByRole('button', { name: /取\s*消/ }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(fixture.current().nodes).toHaveLength(3);
      expect(fixture.commands.execute).not.toHaveBeenCalledWith(
        'locode.database.deleteTableDefinition',
        expect.anything(),
      );
      const second = await open();
      fireEvent.click(within(second).getByRole('button', { name: '彻底删除' }));
      await waitFor(() => expect(fixture.current().nodes).toHaveLength(2));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(fixture.current().edges).toEqual([]);
      expect(fixture.commands.execute).toHaveBeenCalledWith(
        'locode.database.deleteTableDefinition',
        expect.objectContaining({
          fileId: 'db-search-guard-file',
          documentId: 'removal-design',
          resourceId: 'resource-1',
          tableName: 'BLANK_CERT',
          expectedFingerprint: 'fp',
        }),
      );
      const writes = fixture.commands.execute.mock.calls.filter(([command]) =>
        ['locode.database.deleteTableDefinition', 'locode.database.persistTableDesign'].includes(
          command,
        ),
      );
      expect(writes.map(([command]) => command)).toEqual([
        'locode.database.deleteTableDefinition',
        'locode.database.persistTableDesign',
      ]);
      expect((writes[1]?.[1] as { document: DatabaseERDocument }).document.nodes).toHaveLength(2);
      expect(fixture.context.document?.reportUndoRedoState).toHaveBeenLastCalledWith(
        expect.objectContaining({ canUndo: false, canRedo: false }),
      );
      await fixture.undo();
      expect(fixture.current().nodes).toHaveLength(2);
    },
  );

  it('keeps the member and relations when shared deletion fails and does not persist a removed layout', async () => {
    const fixture = await setupRemoval('db_missing', { deleteError: '删除版本已变化' });
    fireEvent.click(screen.getByRole('button', { name: '删除选中对象' }));
    const dialog = await screen.findByRole('dialog', { name: '彻底删除表 BLANK_CERT？' });
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: '彻底删除' })).toBeEnabled(),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: '彻底删除' }));
    expect(await within(dialog).findByText('删除版本已变化')).toBeInTheDocument();
    expect(fixture.current().nodes).toHaveLength(3);
    expect(fixture.current().edges).toHaveLength(1);
    expect(fixture.commands.execute).not.toHaveBeenCalledWith(
      'locode.database.persistTableDesign',
      expect.anything(),
    );
  });

  it('offers only reversible removal when another design still references the shared table', async () => {
    const fixture = await setupRemoval('draft_new', { otherReferences: true });
    fireEvent.click(screen.getByRole('button', { name: '删除选中对象' }));
    const dialog = await screen.findByRole('dialog', { name: '彻底删除表 BLANK_CERT？' });
    await within(dialog).findByText(/其它设计/);
    expect(within(dialog).getByRole('button', { name: '彻底删除' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: '仅移出当前设计' }));
    await waitFor(() => expect(fixture.current().nodes).toHaveLength(2));
    expect(fixture.commands.execute).not.toHaveBeenCalledWith(
      'locode.database.deleteTableDefinition',
      expect.anything(),
    );
    await fixture.undo();
    expect(fixture.current().nodes).toHaveLength(3);
  });

  it.each(['draft_new', 'db_missing'] as const)(
    'blocks %s removal when the open confirmation becomes read-only',
    async (status) => {
      const fixture = await setupRemoval(status, { otherReferences: true });
      fireEvent.click(screen.getByRole('button', { name: '删除选中对象' }));
      const dialog = await screen.findByRole('dialog', { name: '彻底删除表 BLANK_CERT？' });
      await within(dialog).findByText(/其它设计/);
      fixture.rerender(
        <ERCanvasRenderer context={{ ...fixture.context, surface: { readOnly: true } }} />,
      );
      const document = fixture.current();
      const commandsBefore = fixture.commands.execute.mock.calls.length;
      const historyBefore = vi.mocked(fixture.context.document!.reportUndoRedoState!).mock.calls
        .length;
      const dirtyBefore = vi.mocked(fixture.context.document!.markDirty!).mock.calls.length;
      await act(async () => {
        fireEvent.click(within(dialog).getByRole('button', { name: '仅移出当前设计' }));
        await Promise.resolve();
      });
      expect(fixture.current()).toBe(document);
      expect(fixture.current().nodes).toHaveLength(3);
      expect(fixture.current().edges).toHaveLength(1);
      expect(fixture.commands.execute).toHaveBeenCalledTimes(commandsBefore);
      expect(fixture.context.document!.reportUndoRedoState).toHaveBeenCalledTimes(historyBefore);
      expect(fixture.context.document!.markDirty).toHaveBeenCalledTimes(dirtyBefore);
      expect(screen.getByRole('dialog', { name: '彻底删除表 BLANK_CERT？' })).toBeInTheDocument();
    },
  );
});

describe('ER table data source integration', () => {
  it.each(['create', 'update', 'delete'] as const)(
    'writes %s using the active document identity and live table identity',
    async (operation) => {
      const doc = { ...createLocodeResourceDocument(), docId: 'design-document' };
      seedLocodeResourceStore(doc);
      const metadata = {
        id: 'actual-published-id',
        tableName: 'APPLY_USERINFO',
        position: { x: 0, y: 0 },
        columns: [
          { name: 'USERID', propertyName: 'userId', type: 'VARCHAR', isPrimaryKey: true },
          { name: 'NAME', propertyName: 'name', type: 'VARCHAR' },
        ],
      };
      const commands = {
        execute: vi.fn((command: string) => {
          if (command === 'locode.database.resolveTableDataSource')
            return Promise.resolve(metadata);
          if (command === 'locode.database.readTableData')
            return Promise.resolve({
              rows: [{ userId: 'u1', name: '原名称' }],
              pageNo: 1,
              pageSize: 20,
              total: 1,
            });
          return Promise.resolve(undefined);
        }),
      };
      const { container } = renderCanvas({ document: doc, commands });
      initializeReactFlow();
      await waitFor(() => expect((reactFlowMockState.props?.nodes as unknown[])?.length).toBe(3));
      const node = (reactFlowMockState.props?.nodes as Array<{ id: string }>).find(
        (item) => item.id === 'table-users',
      );
      await act(async () => {
        (reactFlowMockState.props?.onNodeClick as (event: unknown, node: unknown) => void)(
          { target: container.querySelector('.er-canvas') },
          node,
        );
      });
      fireEvent.click(screen.getByRole('tab', { name: '表数据' }));
      await screen.findByText('原名称');
      if (operation === 'create') {
        fireEvent.click(getVisibleButton('新增记录'));
        fireEvent.change(screen.getByLabelText('userId 值'), { target: { value: 'u2' } });
        fireEvent.keyDown(screen.getByLabelText('userId 值'), { key: 'Enter' });
      } else if (operation === 'update') {
        fireEvent.doubleClick(container.querySelector('[data-data-cell][data-field="name"]')!);
        fireEvent.change(screen.getByLabelText('name 值'), { target: { value: '新名称' } });
        fireEvent.keyDown(screen.getByLabelText('name 值'), { key: 'Enter' });
      } else {
        fireEvent.click(getVisibleButton('删除记录'));
      }
      fireEvent.click(getVisibleButton('保存修改'));
      await waitFor(() =>
        expect(commands.execute).toHaveBeenCalledWith(
          `locode.database.${operation}TableData`,
          expect.objectContaining({
            resourceId: 'resource-1',
            tableId: 'actual-published-id',
            tableName: 'APPLY_USERINFO',
            ...(operation === 'create'
              ? { values: { userId: 'u2' } }
              : { primaryKey: { userId: 'u1' } }),
            ...(operation === 'update' ? { values: { name: '新名称' } } : {}),
          }),
        ),
      );
    },
  );

  it('resolves live metadata for a cached blue table before reading data, without syncing schema', async () => {
    const doc = createLocodeResourceDocument();
    seedLocodeResourceStore(doc);
    const cached = useDatabaseErStore.getState().compareResultsByFileId['db-search-guard-file']!;
    cached.tables = cached.tables.filter((table) => table.tableName !== 'APPLY_USERINFO');
    cached.metadataSnapshot.tables = cached.metadataSnapshot.tables.filter(
      (table) => table.tableName !== 'APPLY_USERINFO',
    );
    const data = createDeferred<{
      rows: Record<string, unknown>[];
      pageNo: number;
      pageSize: number;
      total: number;
    }>();
    const metadata = {
      id: 'actual-published-id',
      tableName: 'apply_userinfo',
      position: { x: 0, y: 0 },
      columns: [
        {
          name: 'USERID',
          propertyName: 'userId',
          label: '用户编号',
          type: 'VARCHAR',
          isPrimaryKey: true,
        },
      ],
    };
    const commands = {
      execute: vi.fn((command: string) => {
        if (command === 'locode.database.resolveTableDataSource') return Promise.resolve(metadata);
        if (command === 'locode.database.readTableData') return data.promise;
        return undefined;
      }),
    };
    const { container } = renderCanvas({ document: doc, commands });
    initializeReactFlow();
    await waitFor(() => expect((reactFlowMockState.props?.nodes as unknown[])?.length).toBe(3));
    const node = (reactFlowMockState.props?.nodes as Array<{ id: string }>).find(
      (item) => item.id === 'table-users',
    );
    await act(async () => {
      (reactFlowMockState.props?.onNodeClick as (event: unknown, node: unknown) => void)(
        { target: container.querySelector('.er-canvas') },
        node,
      );
    });
    fireEvent.click(screen.getByRole('tab', { name: '表数据' }));
    await waitFor(() =>
      expect(commands.execute).toHaveBeenCalledWith(
        'locode.database.readTableData',
        expect.objectContaining({
          tableId: 'actual-published-id',
          tableName: 'apply_userinfo',
          resourceId: 'resource-1',
          pageNo: 1,
        }),
      ),
    );
    expect(screen.queryByText('暂无数据')).not.toBeInTheDocument();
    await act(async () =>
      data.resolve({ rows: [{ userId: 'u1' }], pageNo: 1, pageSize: 20, total: 1 }),
    );
    expect(screen.getByRole('columnheader', { name: /用户编号/ })).toBeInTheDocument();
    expect(screen.getByText('u1')).toBeInTheDocument();
    expect(
      commands.execute.mock.calls
        .map(([command]) => command)
        .some((command) => /sync|publish|persist/i.test(command)),
    ).toBe(false);
  });
});
