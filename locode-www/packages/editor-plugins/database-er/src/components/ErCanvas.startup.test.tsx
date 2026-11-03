import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CanvasRendererHostRuntime,
  CanvasRendererRenderContext,
  PluginFileSystemService,
  PluginPersistenceService,
  SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { ERCanvasRenderer } from '../test/ErCanvasWithDesignPanel';
import { findVisibleButton, getVisibleButton } from '../test/queries';
import { waitForErCanvasPaint } from './er-canvas-startup';
import { DatabaseGroupPanel } from '../panels/DatabaseGroupPanel';
import { useDatabaseErStore } from '../store';
import { createEmptyDatabaseDocument } from '../document';
import { createDatabaseSchemaBundle } from '../adapters';
import { compareDatabaseSchemas, computePhysicalDrift } from '../compare';
import { serializeDesignDocument } from '../design-document-save';
import { normalizeDatabaseDocument } from '../document';
import { aggregateResourceBundles } from '../resource-partitions';
import { buildTableOperationRows } from '../table-operations';
import type {
  DatabaseDraftTableCreateInput,
  DatabaseDraftTableColumnsSaveInput,
  DatabaseERDocument,
  DatabaseResourceDraftOpenResult,
  DatabaseSchemaBundle,
  DatabaseSchemaBundleReadInput,
} from '../types';

if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = vi.fn();
if (!globalThis.IntersectionObserver) {
  globalThis.IntersectionObserver = class {
    readonly root = null;
    readonly rootMargin = '0px';
    readonly thresholds = [];
    disconnect() {}
    observe() {}
    takeRecords() {
      return [];
    }
    unobserve() {}
  };
}

const flowEvents = vi.hoisted(() => ({
  moveEnd: undefined as
    | ((event: unknown, viewport: { x: number; y: number; zoom: number }) => void)
    | undefined,
}));
vi.mock('@xyflow/react', async () => ({
  ...(await vi.importActual<typeof import('@xyflow/react')>('@xyflow/react')),
  ReactFlow: ({
    nodes,
    onMoveEnd,
  }: {
    nodes: Array<{ id: string; data: { onEditTable?: () => void } }>;
    onMoveEnd?: typeof flowEvents.moveEnd;
  }) => {
    flowEvents.moveEnd = onMoveEnd;
    return (
      <div data-testid="canvas-nodes">
        {nodes.map((node) => (
          <button key={node.id} aria-label={`编辑 ${node.id}`} onClick={node.data.onEditTable}>
            {node.id}
          </button>
        ))}
      </div>
    );
  },
}));
vi.mock('@shenbi/editor-ui', () => ({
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
  }) => (
    <button {...props} type={props.type ?? 'button'} aria-label={props['aria-label'] ?? label} />
  ),
  CanvasToolRail: () => null,
  CanvasZoomHud: () => null,
  exportElementAsPng: vi.fn(),
  useBackgroundTaskStore: Object.assign(
    (selector: (state: { tasks: Record<string, unknown> }) => unknown) => selector({ tasks: {} }),
    { getState: () => ({ tasks: {}, removeTask: vi.fn() }) },
  ),
}));

function document(name = '大型数据库'): DatabaseERDocument {
  return {
    ...createEmptyDatabaseDocument(name, 'mysql'),
    locodeResource: {
      applicationId: 'app',
      serviceId: 'resource',
      moduleId: 'module',
      serviceName: name,
    },
    nodes: [
      {
        id: 'users',
        type: 'table',
        position: { x: 0, y: 0 },
        data: { tableName: 'users', columns: [{ name: 'id', type: 'BIGINT' }] },
      },
    ],
  };
}
function loaded(doc: DatabaseERDocument, fileId = 'file'): DatabaseResourceDraftOpenResult {
  const snapshot = {
    id: 'schema',
    name: doc.name,
    tables: doc.nodes.map((node) => ({
      id: node.id,
      tableName: node.data.tableName,
      columns: node.data.columns,
    })),
  };
  return {
    fileId,
    resource: { serviceId: 'resource', serviceName: doc.name },
    document: doc,
    schemaBundle: createDatabaseSchemaBundle({
      draft: snapshot,
      metadata: snapshot,
      physical: snapshot,
      physicalDrift: computePhysicalDrift(snapshot, snapshot),
    }),
  };
}
function context(
  doc: DatabaseERDocument,
  execute: ReturnType<typeof vi.fn> | undefined,
  fileId = 'file',
): CanvasRendererRenderContext {
  return {
    file: { id: fileId, name: doc.name, type: 'db' },
    content: doc,
    environment: execute
      ? {
          pluginContext: {
            commands: { execute },
            notifications: { warning: vi.fn(), error: vi.fn() },
          },
        }
      : {},
    surface: {},
    canvasHost: { selection: {}, editing: {}, overlay: {}, interaction: {} },
    document: { markDirty: vi.fn(), replaceDocument: vi.fn(), reportUndoRedoState: vi.fn() },
  } as unknown as CanvasRendererRenderContext;
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

async function waitForUsersTable() {
  // Resource hydration deliberately yields to paint before and after its read.
  // Wait for its result before querying controls in the full canvas.
  await act(waitForErCanvasPaint);
  await waitFor(() => {
    expect(useDatabaseErStore.getState().compareResultsByFileId.file).toBeDefined();
    expect(screen.queryByText('正在加载数据库结构')).not.toBeInTheDocument();
  });
  return findVisibleButton('编辑 users');
}

const designPanel = () => within(screen.getByTestId('host-bottom-panel'));

function seedNewTableDesign() {
  const source: DatabaseERDocument = {
    ...document('表结构设计'),
    docId: 'design-file',
    localRevision: 5,
    resources: [{ resourceId: 'resource', resourceName: '数据库一' }],
    groups: [{ id: 'business', name: '业务组', order: 10 }],
    nodes: document().nodes.map((node) => ({
      ...node,
      data: {
        ...node.data,
        resourceId: 'resource',
        tableName: 'USERS',
        draftTableId: 'shared-users',
        groupIds: ['business'],
      },
    })),
  };
  const initial = {
    ...normalizeDatabaseDocument(serializeDesignDocument(source)),
    docId: 'design-file',
    localRevision: 5,
    locodeResource: source.locodeResource!,
  };
  const bundle = createDatabaseSchemaBundle({
    draft: {
      id: 'resource',
      name: initial.name,
      tables: initial.nodes.map((node) => ({
        id: 'shared-users',
        resourceId: 'resource',
        tableName: node.data.tableName,
        position: node.position,
        columns: node.data.columns,
        publishStatus: 'N',
      })),
    },
    metadata: { id: 'resource', name: initial.name, tables: [] },
    physical: { id: 'resource', name: initial.name, tables: [] },
    physicalDrift: computePhysicalDrift(
      { id: 'resource', name: initial.name, tables: [] },
      { tables: [] },
    ),
  });
  useDatabaseErStore.getState().setDocument('file', initial);
  useDatabaseErStore.getState().setSelectedGroup('file', 'business');
  useDatabaseErStore.getState().setCompareResult(
    'file',
    compareDatabaseSchemas(initial, bundle.metadata, {
      draftSnapshot: bundle.draft,
      physicalDrift: bundle.physicalDrift,
    }),
  );
  return { initial, bundle };
}
function seedMissingSharedDraft() {
  const { initial } = seedNewTableDesign();
  const node = initial.nodes[0]!;
  node.position = { x: 352, y: 208 };
  node.data = {
    ...node.data,
    tableLabelName: '缺失草稿引用',
    tableComment: '原文件说明',
    draftFingerprint: 'missing-old-fingerprint',
    deleteTagField: '',
    checkVersionField: '',
    fulltextSearch: 'F',
    writeOptLog: 'F',
  };
  const bundle = createDatabaseSchemaBundle({
    draft: { id: 'resource', name: initial.name, tables: [] },
    metadata: { id: 'resource', name: initial.name, tables: [] },
    physical: { id: 'resource', name: initial.name, tables: [] },
    physicalDrift: computePhysicalDrift(
      { id: 'resource', name: initial.name, tables: [] },
      { tables: [] },
    ),
  });
  useDatabaseErStore.getState().setDocument('file', initial);
  useDatabaseErStore.getState().setCompareResult(
    'file',
    compareDatabaseSchemas(initial, bundle.metadata, {
      draftSnapshot: bundle.draft,
      physicalDrift: bundle.physicalDrift,
    }),
  );
  const opened = { ...loaded(initial), schemaBundle: bundle };
  return { initial, bundle, opened };
}
beforeEach(() => {
  flowEvents.moveEnd = undefined;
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
afterEach(cleanup);

describe('ER canvas startup feedback', () => {
  it('retains a recovered design pan without persisting hydrated source values', async () => {
    const { initial: base } = seedNewTableDesign();
    const initial: DatabaseERDocument = {
      ...base,
      docId: 'recovered-design-file',
      name: '表结构设计（恢复副本）',
      localRevision: 17,
    };
    // Shared-schema reads preserve source field order, explicit false values and extensions.
    const columns = [
      { name: 'ID', type: 'identity', isPrimaryKey: true, notNull: true },
      {
        name: 'TITLE',
        type: 'string',
        comment: '字段注释',
        label: '中文标题',
        fieldType: 'string',
        isPrimaryKey: false,
        isForeignKey: false,
        autoIncrement: false,
        propertyName: 'title',
        defaultValue: '',
        dictCode: 'TITLE_KIND',
        raw: { columnName: 'TITLE', fieldLabelName: '中文标题' },
      },
      { name: 'EMPTY_LABEL', type: 'string', label: '', comment: '', notNull: false },
    ];
    const hydrated: DatabaseERDocument = {
      ...initial,
      nodes: initial.nodes.map((node) => ({ ...node, data: { ...node.data, columns } })),
    };
    const opened = loaded(hydrated);
    useDatabaseErStore.getState().setDocument('file', initial);
    const execute = vi.fn((command: string) =>
      command === 'locode.database.openResourceDraft' ? opened : undefined,
    );
    const renderContext = {
      ...context(initial, execute),
      content: serializeDesignDocument(initial),
    };
    const view = render(<ERCanvasRenderer context={renderContext} />);
    await waitFor(() =>
      expect(useDatabaseErStore.getState().documentsByFileId.file?.nodes[0]?.data.columns).toEqual(
        columns,
      ),
    );
    const viewport = { x: 245.794, y: 190.336, zoom: 0.83 };
    act(() => flowEvents.moveEnd!(new MouseEvent('mouseup'), viewport));
    const echo = vi.mocked(renderContext.document!.replaceDocument!).mock.calls.at(-1)![0];
    const persisted = echo as ReturnType<typeof serializeDesignDocument>;
    expect(persisted.graph.viewport).toEqual(viewport);
    expect(persisted.tables[0]!.sources).toEqual(
      serializeDesignDocument(initial).tables[0]!.sources,
    );
    expect(normalizeDatabaseDocument(echo).nodes[0]!.data.columns).not.toEqual(columns);
    view.rerender(
      <ERCanvasRenderer
        context={{ ...renderContext, content: JSON.parse(JSON.stringify(echo)) }}
      />,
    );
    await act(waitForErCanvasPaint);
    expect(
      execute.mock.calls.filter(([command]) => command === 'locode.database.openResourceDraft'),
    ).toHaveLength(1);
    expect(useDatabaseErStore.getState().documentsByFileId.file).toMatchObject({
      docId: 'recovered-design-file',
      localRevision: 17,
      viewport,
    });
    expect(useDatabaseErStore.getState().documentsByFileId.file?.nodes[0]?.data.columns).toEqual(
      columns,
    );
    expect(renderContext.document!.markDirty).not.toHaveBeenCalled();

    const external = {
      ...persisted,
      graph: { ...persisted.graph, viewport: { x: 90, y: 130, zoom: 0.75 } },
    };
    view.rerender(<ERCanvasRenderer context={{ ...renderContext, content: external }} />);
    await waitFor(() =>
      expect(
        execute.mock.calls.filter(([command]) => command === 'locode.database.openResourceDraft'),
      ).toHaveLength(2),
    );
    expect(
      execute.mock.calls.some(([command]) => command === 'locode.database.refreshTables'),
    ).toBe(false);
  });

  it('ignores its viewport echo while still refreshing different external design content', async () => {
    const { initial, bundle } = seedNewTableDesign();
    const cachedComparison = useDatabaseErStore.getState().compareResultsByFileId.file;
    const opened = { ...loaded(initial), schemaBundle: bundle };
    const execute = vi.fn((command: string) =>
      command === 'locode.database.openResourceDraft' ? opened : undefined,
    );
    const renderContext = context(initial, execute);
    const view = render(<ERCanvasRenderer context={renderContext} />);
    await waitForUsersTable();
    await waitFor(() =>
      expect(useDatabaseErStore.getState().compareResultsByFileId.file).not.toBe(cachedComparison),
    );
    const viewport = { x: 90, y: 239.64577039274926, zoom: 0.68202416918429 };
    act(() => flowEvents.moveEnd!(new MouseEvent('mouseup'), viewport));
    const echo = vi.mocked(renderContext.document!.replaceDocument!).mock.calls.at(-1)![0];
    expect(echo).toMatchObject({ graph: { viewport } });
    view.rerender(<ERCanvasRenderer context={{ ...renderContext, content: echo }} />);
    await act(waitForErCanvasPaint);
    expect(
      execute.mock.calls.filter(([command]) => command === 'locode.database.openResourceDraft'),
    ).toHaveLength(1);
    expect(useDatabaseErStore.getState().documentsByFileId.file!.viewport).toEqual(viewport);
    const external = {
      ...(echo as Record<string, unknown>),
      graph: {
        ...(echo as { graph: Record<string, unknown> }).graph,
        viewport: { x: 120, y: 300, zoom: 0.75 },
      },
    };
    view.rerender(<ERCanvasRenderer context={{ ...renderContext, content: external }} />);
    await waitFor(() =>
      expect(
        execute.mock.calls.filter(([command]) => command === 'locode.database.openResourceDraft'),
      ).toHaveLength(2),
    );
    expect(
      execute.mock.calls.some(([command]) => command === 'locode.database.refreshTables'),
    ).toBe(false);
  });

  it('keeps group creation, rename and membership deletion local across sidebar host echoes', async () => {
    const { initial: seeded, bundle } = seedNewTableDesign();
    const initial = { ...seeded };
    delete initial.locodeResource;
    useDatabaseErStore.getState().setDocument('file', initial);
    useDatabaseErStore.setState({ compareResultsByFileId: {} });
    const hydrated = {
      ...initial,
      nodes: initial.nodes.map((node) => ({
        ...node,
        data: {
          ...node.data,
          draftFingerprint: 'latest-shared-fingerprint',
          columns: [...node.data.columns, { name: 'TITLE', type: 'VARCHAR', label: '最新标题' }],
        },
      })),
    };
    const opened = {
      ...loaded(hydrated),
      schemaBundle: {
        ...bundle,
        draft: {
          ...bundle.draft,
          tables: bundle.draft.tables.map((table) => ({
            ...table,
            draftFingerprint: 'latest-shared-fingerprint',
            columns: hydrated.nodes[0]!.data.columns,
          })),
        },
      },
    };
    let echoContent: (content: object) => void = () => undefined;
    let latestContent: object = serializeDesignDocument(initial);
    const execute = vi.fn((command: string, payload?: unknown) => {
      if (command === 'locode.database.openResourceDraft') return opened;
      if (command === 'tab.syncState') {
        echoContent((payload as { schema: object }).schema);
        return { synced: true };
      }
      return undefined;
    });
    const renderContext = context(initial, execute);
    const setHistorySnapshot = vi.fn();
    let undo: (() => void) | undefined;
    let redo: (() => void) | undefined;
    Object.assign(renderContext.document, {
      setHistorySnapshot,
      onUndoRequest: (handler: () => void) => {
        undo = handler;
        return () => undefined;
      },
      onRedoRequest: (handler: () => void) => {
        redo = handler;
        return () => undefined;
      },
    });
    vi.mocked(renderContext.document!.replaceDocument).mockImplementation((content) => {
      echoContent(content as object);
    });
    const sidebarContext: SidebarTabRenderContext = {
      file: renderContext.file,
      selection: {},
      commands: {},
      environment: renderContext.environment,
    };
    function HostEcho() {
      const [content, setContent] = React.useState<object>(serializeDesignDocument(initial));
      echoContent = (next) => {
        latestContent = next;
        setContent(next);
      };
      return (
        <>
          <DatabaseGroupPanel context={sidebarContext} />
          <ERCanvasRenderer context={{ ...renderContext, content }} />
        </>
      );
    }
    render(<HostEcho />);
    await waitForUsersTable();
    await waitFor(() =>
      expect(useDatabaseErStore.getState().documentsByFileId.file!.nodes[0]!.data.columns).toEqual(
        hydrated.nodes[0]!.data.columns,
      ),
    );
    const originalNode = useDatabaseErStore.getState().documentsByFileId.file!.nodes[0]!;
    expect(originalNode.data.draftFingerprint).toBe('latest-shared-fingerprint');
    const comparison = useDatabaseErStore.getState().compareResultsByFileId.file;
    const assertLocalUpdate = async () => {
      await act(waitForErCanvasPaint);
      expect(
        execute.mock.calls.filter(([command]) => command === 'locode.database.openResourceDraft'),
      ).toHaveLength(1);
      expect(
        execute.mock.calls.some(([command]) => command === 'locode.database.refreshTables'),
      ).toBe(false);
      expect(useDatabaseErStore.getState().compareResultsByFileId.file).toBe(comparison);
      expect(screen.queryByText(/加载数据库结构/)).not.toBeInTheDocument();
      expect(setHistorySnapshot.mock.calls.at(-1)![0].current).toBe(JSON.stringify(latestContent));
      expect(
        (latestContent as ReturnType<typeof serializeDesignDocument>).tables[0]!.sources,
      ).toEqual(serializeDesignDocument(initial).tables[0]!.sources);
    };

    fireEvent.click(screen.getByTitle('新增分组'));
    fireEvent.change(screen.getByRole('textbox', { name: '分组名称' }), {
      target: { value: '空业务组' },
    });
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));
    await screen.findByRole('button', { name: '空业务组', exact: true });
    await assertLocalUpdate();
    const created = useDatabaseErStore.getState().documentsByFileId.file!.groups.at(-1)!;
    expect(useDatabaseErStore.getState().selectedGroupByFileId.file).toBe(created.id);
    expect(screen.queryByRole('button', { name: '编辑 users' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '重命名分组「空业务组」' }));
    fireEvent.change(screen.getByRole('textbox', { name: '分组名称' }), {
      target: { value: '重命名空组' },
    });
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));
    await screen.findByRole('button', { name: '重命名空组', exact: true });
    await assertLocalUpdate();
    expect(useDatabaseErStore.getState().documentsByFileId.file!.groups.at(-1)!.id).toBe(
      created.id,
    );

    fireEvent.click(screen.getByRole('button', { name: '删除分组「业务组」' }));
    fireEvent.click(screen.getByRole('button', { name: /^删\s*除$/ }));
    await waitFor(() =>
      expect(useDatabaseErStore.getState().documentsByFileId.file!.groups).toEqual([
        { ...created, name: '重命名空组' },
      ]),
    );
    await assertLocalUpdate();
    const retained = useDatabaseErStore.getState().documentsByFileId.file!.nodes[0]!;
    expect(retained).toMatchObject({
      id: originalNode.id,
      position: originalNode.position,
      data: { draftTableId: 'shared-users', columns: originalNode.data.columns, groupIds: [] },
    });
    const changes = execute.mock.calls.filter(([command]) => command === 'tab.syncState');
    expect(changes).toHaveLength(3);
    for (const [, payload] of changes)
      expect(payload).toMatchObject({ fileId: 'file', isDirty: true });

    act(() => undo!());
    await waitFor(() =>
      expect(useDatabaseErStore.getState().documentsByFileId.file!.groups).toHaveLength(2),
    );
    await assertLocalUpdate();
    expect(useDatabaseErStore.getState().documentsByFileId.file!.nodes[0]!.data).toMatchObject({
      draftFingerprint: 'latest-shared-fingerprint',
      columns: originalNode.data.columns,
      groupIds: ['business'],
    });
    act(() => redo!());
    await waitFor(() =>
      expect(useDatabaseErStore.getState().documentsByFileId.file!.groups).toHaveLength(1),
    );
    await assertLocalUpdate();
    expect(useDatabaseErStore.getState().documentsByFileId.file!.nodes[0]!.data).toMatchObject({
      draftFingerprint: 'latest-shared-fingerprint',
      columns: originalNode.data.columns,
      groupIds: [],
    });
  });

  it.each(['scan', 'cache'] as const)(
    'preserves the comparison after a failed Diff %s and retries only the original scan',
    async (failure) => {
      const doc = {
        ...document(),
        resources: [{ resourceId: 'resource', resourceName: '数据库' }],
      };
      const opened = loaded(doc);
      let scanCount = 0;
      const execute = vi.fn((command: string) => {
        if (command === 'locode.database.openResourceDraft') return opened;
        if (command === 'locode.database.refreshTables') {
          if (++scanCount === 1 && failure === 'scan') throw new Error('扫描连接超时');
          if (scanCount === 1 && failure === 'cache') throw new Error('比较结果读取失败');
          return opened.schemaBundle;
        }
        return undefined;
      });
      render(<ERCanvasRenderer context={context(doc, execute)} />);
      await waitForUsersTable();
      await waitFor(() =>
        expect(useDatabaseErStore.getState().compareResultsByFileId.file).toBeDefined(),
      );
      const before = useDatabaseErStore.getState().compareResultsByFileId.file;
      fireEvent.click(getVisibleButton('Diff'));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        failure === 'scan' ? '扫描连接超时' : '比较结果读取失败',
      );
      expect(useDatabaseErStore.getState().compareResultsByFileId.file).toBe(before);
      await act(async () => {
        await Promise.resolve();
      });
      expect(scanCount).toBe(1);
      fireEvent.click(screen.getByRole('button', { name: '重试' }));
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
      expect(scanCount).toBe(2);
      expect(
        execute.mock.calls.filter(([command]) => command === 'locode.database.openResourceDraft'),
      ).toHaveLength(1);
      const scans = execute.mock.calls.filter(
        ([command]) => command === 'locode.database.refreshTables',
      );
      expect(scans[1]).toEqual(scans[0]);
      expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('users');
    },
  );

  it('does not reload members or interrupt an in-flight Diff on window focus', async () => {
    const doc = { ...document(), resources: [{ resourceId: 'resource', resourceName: '数据库' }] };
    const opened = loaded(doc);
    const scan = deferred<DatabaseSchemaBundle>();
    const execute = vi.fn((command: string) => {
      if (command === 'locode.database.openResourceDraft') return opened;
      if (command === 'locode.database.refreshTables') return scan.promise;
      return undefined;
    });
    render(<ERCanvasRenderer context={context(doc, execute)} />);
    await waitForUsersTable();
    fireEvent.click(getVisibleButton('Diff'));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.database.refreshTables', {
        fileId: 'file',
        targets: [{ resourceId: 'resource', tableName: 'users' }],
        resourceIds: ['resource'],
      }),
    );
    fireEvent(window, new Event('focus'));
    await act(waitForErCanvasPaint);
    expect(
      execute.mock.calls.filter(([command]) => command === 'locode.database.openResourceDraft'),
    ).toHaveLength(1);
    await act(async () => scan.resolve(opened.schemaBundle!));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      execute.mock.calls.filter(([command]) => command === 'locode.database.refreshTables'),
    ).toHaveLength(1);
  });

  it.each(['scan error', 'incomplete result'] as const)(
    'retains the original Diff retry scope after a passive member refresh: %s',
    async (failure) => {
      const doc = {
        ...document(),
        resources: [{ resourceId: 'resource', resourceName: '数据库' }],
      };
      const opened = loaded(doc);
      const incomplete = createDatabaseSchemaBundle({
        ...opened.schemaBundle!,
        physical: { ...opened.schemaBundle!.physical, readStatus: 'incomplete' },
      });
      let scans = 0;
      let reads = 0;
      const execute = vi.fn((command: string) => {
        if (command === 'locode.database.openResourceDraft') {
          ++reads;
          return opened;
        }
        if (command === 'locode.database.refreshTables') {
          if (++scans === 1 && failure === 'scan error') throw new Error('视图读取失败');
          return scans === 1 ? incomplete : opened.schemaBundle;
        }
        return undefined;
      });
      render(<ERCanvasRenderer context={context(doc, execute)} />);
      await waitForUsersTable();
      fireEvent.click(getVisibleButton('Diff'));
      const warning = (await screen.findByRole('alert')).textContent;
      const comparison = useDatabaseErStore.getState().compareResultsByFileId.file;
      fireEvent(window, new Event('focus'));
      await act(waitForErCanvasPaint);
      expect(reads).toBe(1);
      expect(screen.getByRole('alert').textContent).toBe(warning);
      expect(useDatabaseErStore.getState().compareResultsByFileId.file).toBe(comparison);
      expect(scans).toBe(1);
      fireEvent.click(screen.getByRole('button', { name: '重试' }));
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
      expect(scans).toBe(2);
      expect(reads).toBe(1);
      const requests = execute.mock.calls.filter(
        ([command]) => command === 'locode.database.refreshTables',
      );
      expect(requests).toEqual([
        [
          'locode.database.refreshTables',
          {
            fileId: 'file',
            targets: [{ resourceId: 'resource', tableName: 'users' }],
            resourceIds: ['resource'],
          },
        ],
        [
          'locode.database.refreshTables',
          {
            fileId: 'file',
            targets: [{ resourceId: 'resource', tableName: 'users' }],
            resourceIds: ['resource'],
          },
        ],
      ]);
      // Focus does not invalidate a successfully verified view.
      const recovered = useDatabaseErStore.getState().compareResultsByFileId.file;
      fireEvent(window, new Event('focus'));
      await act(waitForErCanvasPaint);
      expect(reads).toBe(1);
      expect(useDatabaseErStore.getState().compareResultsByFileId.file).toBe(recovered);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(scans).toBe(2);
    },
  );

  it('refreshes a revealed draft after a failed Diff without losing its retry scope or dirty layout', async () => {
    const doc = {
      ...document(),
      resources: [{ resourceId: 'resource', resourceName: '数据库' }],
    };
    doc.nodes[0]!.position = { x: 555, y: 666 };
    const opened = loaded(doc);
    const updated = loaded(doc);
    updated.schemaBundle!.draft.tables[0]!.draftFingerprint = 'external-save-fingerprint';
    let reads = 0;
    let scans = 0;
    const execute = vi.fn((command: string) => {
      if (command === 'locode.database.openResourceDraft') return ++reads === 1 ? opened : updated;
      if (command === 'locode.database.refreshTables') {
        if (++scans === 1) throw new Error('原范围扫描失败');
        return updated.schemaBundle;
      }
      return undefined;
    });
    const renderContext = context(doc, execute);
    renderContext.file.isDirty = true;
    const runtimeReady = vi.fn<(runtime: CanvasRendererHostRuntime | null) => void>();
    renderContext.canvasHost.interaction.onRuntimeReady = runtimeReady;
    render(<ERCanvasRenderer context={renderContext} />);
    await waitForUsersTable();
    fireEvent.click(getVisibleButton('Diff'));
    expect(await screen.findByRole('alert')).toHaveTextContent('原范围扫描失败');
    const runtime = runtimeReady.mock.calls
      .map(([value]) => value)
      .filter((value): value is CanvasRendererHostRuntime => value !== null)
      .at(-1)!;
    await act(async () => {
      await runtime.revealTarget!({ kind: 'database-table', tableName: 'users' });
    });
    expect(reads).toBe(2);
    expect(scans).toBe(1);
    expect(
      useDatabaseErStore.getState().compareResultsByFileId.file!.draftSnapshot.tables[0]
        ?.draftFingerprint,
    ).toBe('external-save-fingerprint');
    expect(screen.getByRole('alert')).toHaveTextContent('原范围扫描失败');
    expect(useDatabaseErStore.getState().documentsByFileId.file!.nodes[0]!.position).toEqual({
      x: 555,
      y: 666,
    });
    expect(renderContext.document!.markDirty).not.toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(reads).toBe(2);
    expect(scans).toBe(2);
    const requests = execute.mock.calls.filter(
      ([command]) => command === 'locode.database.refreshTables',
    );
    expect(requests[1]).toEqual(requests[0]);
  });

  it('discards an old Diff after switching away and reopening the same file', async () => {
    const first = document();
    const second = { ...document('第二个库'), id: 'second' };
    const firstOpened = loaded(first);
    firstOpened.schemaBundle!.draft.source = 'shared';
    const pending = deferred<DatabaseSchemaBundle>();
    const execute = vi.fn((command: string, args?: { fileId: string }) => {
      if (command === 'locode.database.openResourceDraft')
        return args?.fileId === 'second' ? loaded(second, args.fileId) : firstOpened;
      if (command === 'locode.database.refreshTables') return pending.promise;
      return undefined;
    });
    const view = render(<ERCanvasRenderer context={context(first, execute)} />);
    await waitForUsersTable();
    fireEvent.click(getVisibleButton('Diff'));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.database.refreshTables', expect.anything()),
    );
    view.rerender(<ERCanvasRenderer context={context(second, execute, 'second')} />);
    await waitFor(() =>
      expect(useDatabaseErStore.getState().compareResultsByFileId.second).toBeDefined(),
    );
    view.rerender(<ERCanvasRenderer context={context(first, execute)} />);
    await waitFor(() =>
      expect(
        execute.mock.calls.filter(
          ([command, args]) =>
            command === 'locode.database.openResourceDraft' && args?.fileId === 'file',
        ),
      ).toHaveLength(1),
    );
    await act(waitForErCanvasPaint);
    const comparison = useDatabaseErStore.getState().compareResultsByFileId.file;
    await act(async () => pending.resolve(loaded(first).schemaBundle!));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(useDatabaseErStore.getState().compareResultsByFileId.file).toBe(comparison);
    expect(
      execute.mock.calls.some(([command]) => command === 'locode.database.readCachedSchemaBundle'),
    ).toBe(false);
  });

  it('ignores a late Diff failure after another design has loaded', async () => {
    const first = document();
    const second = { ...document('第二个库'), id: 'second' };
    const pending = deferred<DatabaseSchemaBundle>();
    const execute = vi.fn((command: string, args?: { fileId: string }) => {
      if (command === 'locode.database.openResourceDraft')
        return loaded(args?.fileId === 'second' ? second : first, args?.fileId);
      if (command === 'locode.database.refreshTables') return pending.promise;
      return undefined;
    });
    const view = render(<ERCanvasRenderer context={context(first, execute)} />);
    await waitForUsersTable();
    fireEvent.click(getVisibleButton('Diff'));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.database.refreshTables', expect.anything()),
    );
    view.rerender(<ERCanvasRenderer context={context(second, execute, 'second')} />);
    await waitFor(() =>
      expect(useDatabaseErStore.getState().compareResultsByFileId.second).toBeDefined(),
    );
    const comparison = useDatabaseErStore.getState().compareResultsByFileId.second;
    await act(async () => pending.reject(new Error('旧设计扫描超时')));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(useDatabaseErStore.getState().compareResultsByFileId.second).toBe(comparison);
  });

  it('refreshes a design view directly without rereading all file members', async () => {
    const doc = {
      ...document(),
      docId: 'design',
      resources: [{ resourceId: 'resource', resourceName: '数据库' }],
    };
    delete doc.locodeResource;
    const opened = loaded(doc);
    const execute = vi.fn((command: string) => {
      if (command === 'locode.database.openResourceDraft') return opened;
      if (command === 'locode.database.refreshTables') return opened.schemaBundle;
      return undefined;
    });
    render(<ERCanvasRenderer context={context(doc, execute)} />);
    await waitForUsersTable();
    fireEvent.click(getVisibleButton('Diff'));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.database.refreshTables', {
        fileId: 'file',
        targets: [{ resourceId: 'resource', tableName: 'users' }],
        resourceIds: ['resource'],
      }),
    );
    expect(
      execute.mock.calls.filter(([command]) => command === 'locode.database.openResourceDraft'),
    ).toHaveLength(1);
  });

  it('keeps the original single-resource retry scope after the current design adds a resource', async () => {
    const doc = document();
    const opened = loaded(doc);
    let scans = 0;
    const execute = vi.fn((command: string) => {
      if (command === 'locode.database.openResourceDraft') return opened;
      if (command === 'locode.database.refreshTables') {
        if (++scans === 1) throw new Error('扫描超时');
        return opened.schemaBundle;
      }
      return undefined;
    });
    render(<ERCanvasRenderer context={context(doc, execute)} />);
    await waitFor(() =>
      expect(useDatabaseErStore.getState().compareResultsByFileId.file).toBeDefined(),
    );
    fireEvent.click(getVisibleButton('Diff'));
    await screen.findByRole('alert');
    act(() => {
      const current = useDatabaseErStore.getState().documentsByFileId.file!;
      useDatabaseErStore.getState().setDocument('file', {
        ...current,
        resources: [
          { resourceId: 'resource', resourceName: '原数据库' },
          { resourceId: 'added', resourceName: '新增数据库' },
        ],
      });
    });
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.database.refreshTables', {
        fileId: 'file',
        targets: [{ resourceId: 'resource', tableName: 'users' }],
        resourceIds: ['resource'],
      }),
    );
    expect(scans).toBe(2);
    expect(
      execute.mock.calls.filter(([command]) => command === 'locode.database.openResourceDraft'),
    ).toHaveLength(1);
  });

  it.each(['absent', 'command-not-found'] as const)(
    'keeps bound documents unverified on startup and Diff when the resource bridge is %s',
    async (bridge) => {
      const initial = { ...document('本地 PostgreSQL'), mockResourceKey: 'local-postgresql' };
      const execute = vi.fn((_command: string) => {
        throw new Error('Command not found: locode.database.openResourceDraft');
      });
      useDatabaseErStore.getState().setDocument('file', initial);
      render(
        <ERCanvasRenderer context={context(initial, bridge === 'absent' ? undefined : execute)} />,
      );
      const assertUnverified = () => {
        const comparison = useDatabaseErStore.getState().compareResultsByFileId.file!;
        expect(comparison.tables[0]?.structureStatus).toBe('unverified');
        expect(comparison.physicalDrift.source).toBe('unverified');
        expect(comparison.metadataSnapshot.tables).toEqual([]);
        expect(buildTableOperationRows(comparison, 'publish').some((row) => row.eligible)).toBe(
          false,
        );
        expect(useDatabaseErStore.getState().documentsByFileId.file!.nodes).toEqual(
          normalizeDatabaseDocument(initial).nodes,
        );
        return comparison;
      };
      await waitFor(assertUnverified);
      expect(await waitForUsersTable()).toBeInTheDocument();
      const beforeDiff = assertUnverified();
      await act(async () => fireEvent.click(getVisibleButton('Diff')));
      assertUnverified();
      expect(beforeDiff.tables[0]?.structureStatus).toBe('unverified');
      expect(screen.getByRole('button', { name: '发布', exact: true })).toBeDisabled();
      expect(screen.getByRole('button', { name: '反向工程', exact: true })).toBeDisabled();
      expect(
        execute.mock.calls.some(([command]) => command === 'locode.database.publishTable'),
      ).toBe(false);
    },
  );

  it.each([undefined, 'local-postgresql'])(
    'hydrates a real resource with a preset name without resetting its graph (marker: %s)',
    async (mockResourceKey) => {
      const initial: DatabaseERDocument = {
        ...document('本地 PostgreSQL'),
        databaseType: 'postgresql',
        ...(mockResourceKey ? { mockResourceKey } : {}),
      };
      const pending = deferred<DatabaseResourceDraftOpenResult>();
      const execute = vi.fn((command: string) =>
        command === 'locode.database.openResourceDraft' ? pending.promise : undefined,
      );
      useDatabaseErStore.getState().setDocument('file', initial);
      render(<ERCanvasRenderer context={context(initial, execute)} />);

      await waitFor(() =>
        expect(execute).toHaveBeenCalledWith(
          'locode.database.openResourceDraft',
          expect.objectContaining({ fileId: 'file' }),
        ),
      );
      expect(useDatabaseErStore.getState().documentsByFileId.file!.nodes).toEqual(
        normalizeDatabaseDocument(initial).nodes,
      );
      await act(async () => pending.resolve(loaded(initial)));
      expect(await waitForUsersTable()).toBeInTheDocument();
      expect(useDatabaseErStore.getState().documentsByFileId.file!.locodeResource).toEqual(
        initial.locodeResource,
      );
      expect(useDatabaseErStore.getState().documentsByFileId.file!.nodes).toHaveLength(1);
    },
  );

  it('uses fresh resource dialects for forced Diff without replacing dirty fields or layout', async () => {
    const savedComment = 'string字段类型验收；外部改类型后保存草稿';
    const columns = [
      { name: 'ID', type: 'identity', isPrimaryKey: true, notNull: true },
      { name: 'STRING_VALUE', type: 'string', length: 100, comment: savedComment },
    ];
    const initial: DatabaseERDocument = {
      ...document('字段类型验证'),
      docId: 'types-design',
      resources: [
        { resourceId: 'resource', resourceName: '数据库一', databaseType: 'generic' },
        { resourceId: 'resource-2', resourceName: '数据库二', databaseType: 'h2' },
      ],
      nodes: ['resource', 'resource-2'].map((resourceId, index) => ({
        id: `types-${index}`,
        type: 'table',
        position: { x: 555 + index * 400, y: 666 },
        data: {
          resourceId,
          tableName: index === 0 ? 'TYPES_ALL' : 'TYPES_GUARD',
          columns: columns.map((column) =>
            column.name === 'STRING_VALUE'
              ? { ...column, length: 190, comment: '未保存字段编辑' }
              : { ...column },
          ),
        },
      })),
    };
    const combined = aggregateResourceBundles(
      initial.id,
      initial.name,
      Object.fromEntries(
        initial.nodes.map((node) => {
          const resourceId = node.data.resourceId!;
          const draft = {
            id: resourceId,
            name: resourceId,
            databaseType: 'h2' as const,
            tables: [
              {
                id: `draft-${resourceId}`,
                tableName: node.data.tableName,
                columns,
                publishStatus: 'S' as const,
              },
            ],
          };
          const metadata = {
            ...draft,
            tables: draft.tables.map((table) => ({
              ...table,
              id: `metadata-${resourceId}`,
              columns: [
                {
                  name: 'ID',
                  type: 'BIGINT',
                  isPrimaryKey: true,
                  notNull: true,
                  autoIncrement: true,
                },
                { name: 'STRING_VALUE', type: 'VARCHAR', length: 100, comment: savedComment },
              ],
            })),
          };
          const physical = {
            ...metadata,
            tables: metadata.tables.map((table) => ({
              ...table,
              id: `physical-${resourceId}`,
              columns: table.columns.map((column) => ({ ...column, comment: '原物理字段备注' })),
            })),
          };
          return [resourceId, createDatabaseSchemaBundle({ draft, metadata, physical })];
        }),
      ),
    );
    useDatabaseErStore.getState().setDocument('file', initial);
    const execute = vi.fn(async (command: string) => {
      if (command === 'locode.database.openResourceDraft')
        return { ...loaded(initial), schemaBundle: combined };
      if (command === 'locode.database.refreshTables') return combined;
      return undefined;
    });
    const renderContext = context(initial, execute);
    renderContext.file.isDirty = true;
    render(<ERCanvasRenderer context={renderContext} />);
    await waitFor(() =>
      expect(useDatabaseErStore.getState().compareResultsByFileId.file).toBeDefined(),
    );
    const beforeDiff = useDatabaseErStore.getState().documentsByFileId.file!;
    fireEvent.click(getVisibleButton('Diff'));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.database.refreshTables', {
        fileId: 'file',
        targets: initial.nodes.map((node) => ({
          resourceId: node.data.resourceId!,
          tableName: node.data.tableName,
        })),
        resourceIds: ['resource', 'resource-2'],
      }),
    );
    await waitFor(() =>
      expect(
        useDatabaseErStore
          .getState()
          .compareResultsByFileId.file!.tables.map((table) => table.compareKind),
      ).toEqual(['synced', 'synced']),
    );
    expect(useDatabaseErStore.getState().documentsByFileId.file!.nodes).toEqual(beforeDiff.nodes);
    expect(
      useDatabaseErStore.getState().documentsByFileId.file!.nodes.map((node) => ({
        columns: node.data.columns,
        position: node.position,
      })),
    ).toEqual(
      initial.nodes.map((node) => ({ columns: node.data.columns, position: node.position })),
    );
    expect(
      useDatabaseErStore.getState().compareResultsByFileId.file!.physicalDrift.driftedColumnCount,
    ).toBe(0);
    expect(renderContext.document!.markDirty).not.toHaveBeenCalledWith(false);
  });

  it('missing shared draft removes only the current file reference and incident edges', async () => {
    const { initial, opened } = seedMissingSharedDraft();
    expect(useDatabaseErStore.getState().compareResultsByFileId.file!.tables[0]).toMatchObject({
      structureStatus: 'reference_missing',
      hasDraftTable: false,
    });
    initial.edges = [{ id: 'orphan-edge', source: 'users', target: 'other' }];
    useDatabaseErStore.getState().setDocument('other-file', initial);
    const execute = vi.fn((command: string) =>
      command === 'locode.database.openResourceDraft' ? opened : undefined,
    );
    const renderContext = context(initial, execute);
    render(<ERCanvasRenderer context={renderContext} />);
    fireEvent.click(await waitForUsersTable());
    await screen.findByText('共享草稿不存在，当前表仅可查看。创建草稿后才能修改。');
    fireEvent.click(screen.getByRole('tab', { name: '属性' }));
    expect(screen.getByLabelText('中文名')).toBeDisabled();
    expect(designPanel().getByRole('button', { name: '保存属性' })).toBeDisabled();
    fireEvent.click(designPanel().getByRole('button', { name: '移除当前文件引用' }));
    await waitFor(() =>
      expect(useDatabaseErStore.getState().documentsByFileId.file!.nodes).toEqual([]),
    );
    expect(useDatabaseErStore.getState().documentsByFileId.file!.edges).toEqual([]);
    expect(useDatabaseErStore.getState().documentsByFileId['other-file']!.nodes).toHaveLength(1);
    expect(renderContext.document.markDirty).toHaveBeenCalled();
    expect(execute.mock.calls.some(([command]) => /delete|createDraftTable/.test(command))).toBe(
      false,
    );
  });

  it('missing shared draft retains its snapshot on failed explicit creation and does not replay', async () => {
    const { initial, opened } = seedMissingSharedDraft();
    const pending = deferred<DatabaseSchemaBundle>();
    const execute = vi.fn((command: string) => {
      if (command === 'locode.database.openResourceDraft') return opened;
      if (command === 'locode.database.createDraftTable') return pending.promise;
      return undefined;
    });
    render(<ERCanvasRenderer context={context(initial, execute)} />);
    fireEvent.click(await waitForUsersTable());
    fireEvent.click(await designPanel().findByRole('button', { name: '创建共享草稿' }));
    expect(designPanel().getByRole('button', { name: '移除当前文件引用' })).toBeDisabled();
    expect(designPanel().getByRole('button', { name: /创建共享草稿/ })).toBeDisabled();
    fireEvent.click(designPanel().getByRole('button', { name: /创建共享草稿/ }));
    await act(async () => pending.reject(new Error('实时读取失败，没有创建')));
    await screen.findByText('实时读取失败，没有创建');
    const retained = useDatabaseErStore.getState().documentsByFileId.file!.nodes[0]!;
    expect(retained.position).toEqual({ x: 352, y: 208 });
    expect(retained.data.draftTableId).toBe('shared-users');
    expect(retained.data.groupIds).toEqual(['business']);
    expect(retained.data.tableComment).toBe('原文件说明');
    expect(
      execute.mock.calls.filter(([command]) => command === 'locode.database.createDraftTable'),
    ).toHaveLength(1);
    fireEvent.click(screen.getByRole('tab', { name: '属性' }));
    expect(screen.getByLabelText('中文名')).toBeDisabled();
  });

  it('missing shared draft keeps creation busy across selected table switches', async () => {
    const { initial, opened } = seedMissingSharedDraft();
    initial.nodes.push({
      ...initial.nodes[0]!,
      id: 'orders',
      data: { ...initial.nodes[0]!.data, tableName: 'ORDERS' },
    });
    const pending = deferred<DatabaseSchemaBundle>();
    const execute = vi.fn((command: string) => {
      if (command === 'locode.database.openResourceDraft') return opened;
      if (command === 'locode.database.createDraftTable') return pending.promise;
      return undefined;
    });
    render(<ERCanvasRenderer context={context(initial, execute)} />);
    fireEvent.click(await waitForUsersTable());
    fireEvent.click(await designPanel().findByRole('button', { name: '创建共享草稿' }));
    fireEvent.click(getVisibleButton('编辑 orders'));
    const secondCreate = await designPanel().findByRole('button', { name: /创建共享草稿/ });
    expect(secondCreate).toBeDisabled();
    expect(designPanel().getByRole('button', { name: '移除当前文件引用' })).toBeDisabled();
    fireEvent.click(secondCreate);
    expect(
      execute.mock.calls.filter(([command]) => command === 'locode.database.createDraftTable'),
    ).toHaveLength(1);
    fireEvent.click(getVisibleButton('编辑 users'));
    expect(designPanel().getByRole('button', { name: /创建共享草稿/ })).toBeDisabled();
    await act(async () => pending.reject(new Error('创建读取未确认')));
    await screen.findByText('创建读取未确认');
    fireEvent.click(getVisibleButton('编辑 orders'));
    await waitFor(() =>
      expect(designPanel().getByRole('button', { name: '创建共享草稿' })).toBeEnabled(),
    );
    expect(
      execute.mock.calls.filter(([command]) => command === 'locode.database.createDraftTable'),
    ).toHaveLength(1);
    expect(
      useDatabaseErStore.getState().documentsByFileId.file!.nodes.map((node) => node.id),
    ).toEqual(['users', 'orders']);
  });

  it('missing shared draft refuses creation for an existing physical table only in its owner database', async () => {
    const { initial, bundle, opened } = seedMissingSharedDraft();
    const node = initial.nodes[0]!;
    initial.resources!.push({ resourceId: 'other-resource', resourceName: '数据库二' });
    initial.nodes.push({
      ...node,
      id: 'other-users',
      data: { ...node.data, resourceId: 'other-resource' },
    });
    const physical = {
      ...bundle.physical,
      tables: [
        {
          id: 'physical-users',
          tableName: 'USERS',
          position: node.position,
          columns: node.data.columns,
        },
      ],
    };
    const ownerBundle = createDatabaseSchemaBundle({
      draft: bundle.draft,
      metadata: bundle.metadata,
      physical,
      physicalDrift: computePhysicalDrift(bundle.metadata, physical),
    });
    const otherBundle = createDatabaseSchemaBundle({
      draft: { id: 'other-resource', name: '数据库二', tables: [] },
      metadata: { id: 'other-resource', name: '数据库二', tables: [] },
      physical: { id: 'other-resource', name: '数据库二', tables: [] },
      physicalDrift: computePhysicalDrift(
        { id: 'other-resource', name: '数据库二', tables: [] },
        { tables: [] },
      ),
    });
    const complete = aggregateResourceBundles(initial.id, initial.name, {
      resource: ownerBundle,
      'other-resource': otherBundle,
    });
    useDatabaseErStore.getState().setCompareResult(
      'file',
      compareDatabaseSchemas(initial, complete.metadata, {
        draftSnapshot: complete.draft,
        physicalDrift: complete.physicalDrift,
      }),
    );
    const execute = vi.fn((command: string) => {
      if (command === 'locode.database.openResourceDraft')
        return { ...opened, schemaBundle: complete };
      if (command === 'locode.database.readCachedSchemaBundle') return complete;
      return undefined;
    });
    render(<ERCanvasRenderer context={context(initial, execute)} />);
    fireEvent.click(await waitForUsersTable());
    const create = await designPanel().findByRole('button', { name: '创建共享草稿' });
    expect(create).toBeDisabled();
    expect(designPanel().getByRole('button', { name: '移除当前文件引用' })).toBeEnabled();
    fireEvent.click(create);
    expect(
      execute.mock.calls.some(([command]) => command === 'locode.database.createDraftTable'),
    ).toBe(false);
    fireEvent.click(getVisibleButton('编辑 other-users'));
    await waitFor(() =>
      expect(designPanel().getByRole('button', { name: '创建共享草稿' })).toBeEnabled(),
    );
    expect(
      useDatabaseErStore.getState().documentsByFileId.file!.nodes.map((item) => item.id),
    ).toEqual(['users', 'other-users']);
    expect(
      execute.mock.calls.some(([command]) => command === 'locode.database.createDraftTable'),
    ).toBe(false);
  });

  it('missing shared draft creates status N and then saves with the new server identity', async () => {
    const { initial, opened, bundle } = seedMissingSharedDraft();
    const node = initial.nodes[0]!;
    const created = createDatabaseSchemaBundle({
      draft: {
        ...bundle.draft,
        tables: [
          {
            ...node.data,
            id: 'new-server-draft',
            resourceId: undefined,
            draftFingerprint: 'new-server-fingerprint',
            publishStatus: 'N',
          },
        ],
      },
      metadata: bundle.metadata,
      physical: bundle.physical!,
    });
    const execute = vi.fn((command: string) => {
      if (command === 'locode.database.openResourceDraft') return opened;
      if (
        command === 'locode.database.createDraftTable' ||
        command === 'locode.database.saveTableProperties'
      )
        return created;
      return undefined;
    });
    render(<ERCanvasRenderer context={context(initial, execute)} />);
    fireEvent.click(await waitForUsersTable());
    fireEvent.click(await designPanel().findByRole('button', { name: '创建共享草稿' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: '创建共享草稿' })).not.toBeInTheDocument(),
    );
    expect(execute).toHaveBeenCalledWith(
      'locode.database.createDraftTable',
      expect.objectContaining({
        tableName: 'USERS',
        tableLabelName: '缺失草稿引用',
        tableComment: '原文件说明',
        position: { x: 352, y: 208 },
        deleteTagField: '',
        checkVersionField: '',
        fulltextSearch: 'F',
        writeOptLog: 'F',
      }),
    );
    const createInput = execute.mock.calls.find(
      ([command]) => command === 'locode.database.createDraftTable',
    )![1];
    expect(createInput).not.toHaveProperty('draftTableId');
    expect(createInput).not.toHaveProperty('publishStatus');
    const freshNode = useDatabaseErStore.getState().documentsByFileId.file!.nodes[0]!;
    expect(freshNode.id).toBe(node.id);
    expect(freshNode.position).toEqual(node.position);
    expect(freshNode.data.groupIds).toEqual(['business']);
    expect(freshNode.data.draftTableId).toBe('new-server-draft');
    expect(
      useDatabaseErStore.getState().compareResultsByFileId.file!.draftSnapshot.tables[0]!
        .publishStatus,
    ).toBe('N');
    fireEvent.click(screen.getByRole('tab', { name: '属性' }));
    expect(screen.getByLabelText('中文名')).toBeEnabled();
    fireEvent.change(screen.getByLabelText('中文名'), { target: { value: '创建后修改' } });
    fireEvent.click(designPanel().getByRole('button', { name: '保存属性' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        'locode.database.saveTableProperties',
        expect.objectContaining({
          draftTableId: 'new-server-draft',
          expectedFingerprint: 'new-server-fingerprint',
          values: expect.objectContaining({ tableLabelName: '创建后修改' }),
        }),
      ),
    );
  });

  it('preserves edits made while reading the unsaved database partition', async () => {
    const { initial, bundle } = seedNewTableDesign();
    delete initial.locodeResource;
    const secondBundle = createDatabaseSchemaBundle({
      draft: {
        id: 'resource-2',
        name: '数据库二',
        tables: [
          {
            ...bundle.draft.tables[0]!,
            id: 'shared-second-users',
            resourceId: 'resource-2',
            draftFingerprint: 'second-start',
          },
        ],
      },
      metadata: { id: 'resource-2', name: '数据库二', tables: [] },
      physical: { id: 'resource-2', name: '数据库二', tables: [] },
    });
    initial.resources!.push({ resourceId: 'resource-2', resourceName: '数据库二' });
    initial.nodes.push({
      ...initial.nodes[0]!,
      id: 'second-users',
      data: {
        ...initial.nodes[0]!.data,
        resourceId: 'resource-2',
        draftTableId: 'shared-second-users',
      },
    });
    const complete = aggregateResourceBundles(initial.id, initial.name, {
      resource: bundle,
      'resource-2': secondBundle,
    });
    const comparison = compareDatabaseSchemas(initial, complete.metadata, {
      draftSnapshot: complete.draft,
    });
    useDatabaseErStore.getState().setCompareResult('file', comparison);
    const pending = deferred<DatabaseSchemaBundle>();
    const execute = vi.fn((command: string) => {
      if (command === 'locode.database.openResourceDraft')
        return {
          ...loaded(initial),
          schemaBundle: aggregateResourceBundles(initial.id, initial.name, { resource: bundle }),
        };
      if (command === 'locode.database.readCachedSchemaBundle') return pending.promise;
      return undefined;
    });
    const renderContext = context(initial, execute);
    renderContext.file.isDirty = true;
    render(<ERCanvasRenderer context={renderContext} />);
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.database.readCachedSchemaBundle', {
        fileId: 'file',
        resourceIds: ['resource', 'resource-2'],
      }),
    );
    const latest = {
      ...useDatabaseErStore.getState().documentsByFileId.file!,
      nodes: initial.nodes.map((node) => ({ ...node, position: { x: 900, y: 800 } })),
    };
    await act(async () => {
      useDatabaseErStore.getState().setDocument('file', latest);
    });
    await act(async () => pending.resolve(complete));
    expect(useDatabaseErStore.getState().documentsByFileId.file).toBe(latest);
    expect(useDatabaseErStore.getState().compareResultsByFileId.file).toBe(comparison);
    expect(screen.queryByText('正在加载数据库结构')).not.toBeInTheDocument();
  });
  it.each([
    { emptySource: false, predeclared: false },
    { emptySource: true, predeclared: false },
    { emptySource: true, predeclared: true },
  ])(
    'keeps a new cross-database draft saveable after focus reads the old saved membership (empty source: $emptySource, predeclared target: $predeclared)',
    async ({ emptySource, predeclared }) => {
      const {
        createLocodeDatabaseDraftTable,
        openLocodeDatabaseResourceDraft,
        readCachedLocodeDatabaseSchemaBundle,
        saveLocodeDatabaseDraftTableColumns,
      } = await import('../../../../../apps/locode-shell/src/locode/database-resource-host');
      const {
        createLocodeDatabaseModuleTableDesignContent,
        parseLocodeDatabaseModuleTableDesignContent,
      } = await import('../../../../../apps/locode-shell/src/locode/database-resources');
      type ResourceApi =
        import('../../../../../apps/locode-shell/src/locode/database-resources').LocodeDatabaseResourceApi;
      const { initial, bundle } = seedNewTableDesign();
      delete initial.locodeResource;
      if (emptySource) {
        initial.nodes = [];
        bundle.draft.tables = [];
        useDatabaseErStore
          .getState()
          .setCompareResult(
            'file',
            compareDatabaseSchemas(initial, bundle.metadata, { draftSnapshot: bundle.draft }),
          );
      } else {
        bundle.draft.tables[0]!.draftFingerprint = 'original-start';
        initial.nodes[0]!.position = { x: 555, y: 666 };
      }
      const resources = [
        { serviceId: 'resource', serviceName: '数据库一' },
        { serviceId: 'resource-2', serviceName: '数据库二' },
      ];
      const empty = createDatabaseSchemaBundle({
        draft: { id: 'resource-2', name: '数据库二', tables: [] },
        metadata: { id: 'resource-2', name: '数据库二', tables: [] },
        physical: { id: 'resource-2', name: '数据库二', tables: [] },
      });
      const shared = new Map([
        ['resource', bundle],
        ['resource-2', empty],
      ]);
      if (predeclared)
        initial.resources!.push({ resourceId: 'resource-2', resourceName: '数据库二' });
      const savedContent = createLocodeDatabaseModuleTableDesignContent(
        resources[0]!,
        predeclared
          ? aggregateResourceBundles(initial.id, initial.name, {
              resource: bundle,
              'resource-2': empty,
            })
          : bundle,
        initial,
      );
      expect(savedContent.version).toBe(2);
      const files = new Map<string, { name: string; content: Record<string, unknown> }>([
        [
          'file',
          { name: 'design.db.json', content: savedContent as unknown as Record<string, unknown> },
        ],
      ]);
      const filesystem: PluginFileSystemService = {
        queryFileOptions: () =>
          [...files].map(([rawValue, file]) => ({ rawValue, label: file.name })),
        readFile: async (fileId) => files.get(fileId)!.content,
        writeFile: async (fileId, content) => {
          files.get(fileId)!.content = content;
        },
        createFile: async (name, _type, content) => {
          const fileId = `context-${files.size}`;
          files.set(fileId, { name, content });
          return fileId;
        },
        deleteFile: async (fileId) => {
          files.delete(fileId);
        },
      };
      const persistenceValues = new Map<string, unknown>();
      const persistence: PluginPersistenceService = {
        getJSON: async <T,>(namespace: string, key: string) =>
          persistenceValues.get(`${namespace}:${key}`) as T | undefined,
        setJSON: async (namespace, key, value) => {
          persistenceValues.set(`${namespace}:${key}`, value);
        },
        remove: async (namespace, key) => {
          persistenceValues.delete(`${namespace}:${key}`);
        },
      };
      const hostContext = {
        applicationId: `cross-database-focus-regression-${emptySource}-${predeclared}`,
        filesystem,
        persistence,
      };
      const api = {
        listResources: vi.fn(async () => resources),
        readResourceSchemaSnapshot: vi.fn(
          async ({ resource }) =>
            parseLocodeDatabaseModuleTableDesignContent(
              createLocodeDatabaseModuleTableDesignContent(
                resource,
                shared.get(resource.serviceId)!,
              ),
            )!,
        ),
        readSingleTableSchema: vi.fn(async (resource, { tableName }) => ({
          draft: shared
            .get(resource.serviceId)!
            .draft.tables.find((table) => table.tableName === tableName),
        })),
        createDraftTable: vi.fn(async (input) => {
          const created = {
            id: 'shared-second-users',
            tableName: input.tableName,
            tableLabelName: input.tableLabelName,
            columns: input.columns,
            position: input.position!,
            publishStatus: 'N' as const,
            draftFingerprint: 'second-start',
          };
          shared.get(input.databaseId)!.draft.tables.push(created);
          return created;
        }),
        saveDraftTableColumns: vi.fn(async (input) => {
          const draft = shared.get('resource-2')!.draft.tables[0]!;
          expect(input.tableId).toBe(draft.id);
          expect(input.expectedFingerprint).toBe('second-start');
          const saved = { ...draft, columns: input.columns, draftFingerprint: 'second-saved' };
          shared.get('resource-2')!.draft.tables[0] = saved;
          return saved;
        }),
      } satisfies Partial<ResourceApi>;
      const execute = vi.fn(async (command: string, args: unknown) => {
        switch (command) {
          case 'locode.database.listResources':
            return { resources };
          case 'locode.database.openResourceDraft':
            return openLocodeDatabaseResourceDraft(
              hostContext,
              api as ResourceApi,
              args as { fileId: string; openTab: boolean },
            );
          case 'locode.database.createDraftTable':
            return createLocodeDatabaseDraftTable(
              hostContext,
              api as ResourceApi,
              args as DatabaseDraftTableCreateInput,
            );
          case 'locode.database.readCachedSchemaBundle':
            return readCachedLocodeDatabaseSchemaBundle(
              hostContext,
              api as ResourceApi,
              args as DatabaseSchemaBundleReadInput,
            );
          case 'locode.database.saveDraftTableColumns':
            return saveLocodeDatabaseDraftTableColumns(
              hostContext,
              api as ResourceApi,
              args as DatabaseDraftTableColumnsSaveInput,
            );
          default:
            return undefined;
        }
      });
      const renderContext = context(initial, execute);
      function EchoingCanvas() {
        const [hostContent, setHostContent] =
          React.useState<CanvasRendererRenderContext['content']>(savedContent);
        const [isDirty, setIsDirty] = React.useState(false);
        const documentBridge = React.useMemo<CanvasRendererRenderContext['document']>(
          () => ({
            ...renderContext.document!,
            replaceDocument: (content) => {
              renderContext.document!.replaceDocument?.(content);
              setHostContent(content);
            },
            markDirty: (dirty) => {
              renderContext.document!.markDirty(dirty);
              setIsDirty(dirty);
            },
          }),
          [],
        );
        return (
          <ERCanvasRenderer
            context={{
              ...renderContext,
              content: hostContent,
              file: { ...renderContext.file, isDirty },
              document: documentBridge,
            }}
          />
        );
      }
      render(<EchoingCanvas />);
      await waitFor(() =>
        expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
          fileId: 'file',
          openTab: false,
        }),
      );
      await waitFor(() => expect(screen.queryByText('正在加载数据库结构')).not.toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: '新建表' }));
      const modal = await screen.findByRole('dialog', { name: '新建表结构草稿' });
      await within(modal).findByRole('option', { name: '数据库二' });
      fireEvent.change(within(modal).getByRole('combobox', { name: '新表所属数据库' }), {
        target: { value: 'resource-2' },
      });
      fireEvent.change(within(modal).getByRole('textbox', { name: '表名' }), {
        target: { value: 'users' },
      });
      fireEvent.change(within(modal).getByRole('textbox', { name: '中文名' }), {
        target: { value: '第二库用户' },
      });
      fireEvent.click(within(modal).getByRole('button', { name: '创建草稿' }));
      await waitFor(() =>
        expect(useDatabaseErStore.getState().documentsByFileId.file!.nodes).toHaveLength(
          emptySource ? 1 : 2,
        ),
      );
      await waitFor(() => expect(renderContext.document!.replaceDocument).toHaveBeenCalled());
      await act(waitForErCanvasPaint);
      expect(
        execute.mock.calls.filter(([command]) => command === 'locode.database.openResourceDraft'),
      ).toHaveLength(1);
      await waitFor(() => expect(screen.queryByText('正在加载数据库结构')).not.toBeInTheDocument());
      await act(waitForErCanvasPaint);
      expect(
        parseLocodeDatabaseModuleTableDesignContent(files.get('file')!.content)!.resources,
      ).toHaveLength(predeclared ? 2 : 1);
      const beforeFocus = useDatabaseErStore.getState().documentsByFileId.file!;
      const comparedBeforeFocus = useDatabaseErStore.getState().compareResultsByFileId.file!;
      expect(
        comparedBeforeFocus.tables.find((table) => table.resourceId === 'resource-2'),
      ).toMatchObject({ draftTableId: 'shared-second-users', structureStatus: 'draft_new' });
      expect(
        comparedBeforeFocus.draftSnapshot.tables.find((table) => table.resourceId === 'resource-2'),
      ).toMatchObject({ id: 'shared-second-users', draftFingerprint: 'second-start' });
      expect(
        beforeFocus.nodes.map((node) => ({
          id: node.id,
          resourceId: node.data.resourceId,
          tableName: node.data.tableName,
        })),
      ).toEqual([
        ...(emptySource
          ? []
          : [expect.objectContaining({ resourceId: 'resource', tableName: 'USERS' })]),
        expect.objectContaining({ resourceId: 'resource-2', tableName: 'USERS' }),
      ]);
      const openedBeforeFocus = execute.mock.calls.filter(
        ([command]) => command === 'locode.database.openResourceDraft',
      ).length;
      fireEvent(window, new Event('focus'));
      await waitFor(() =>
        expect(
          execute.mock.calls.filter(([command]) => command === 'locode.database.openResourceDraft'),
        ).toHaveLength(openedBeforeFocus),
      );
      await waitFor(() =>
        expect(
          useDatabaseErStore
            .getState()
            .compareResultsByFileId.file!.tables.find((table) => table.resourceId === 'resource-2')
            ?.draftTableId,
        ).toBe('shared-second-users'),
      );
      expect(
        useDatabaseErStore.getState().documentsByFileId.file!.nodes.map((node) => ({
          id: node.id,
          position: node.position,
          groupIds: node.data.groupIds,
        })),
      ).toEqual(
        beforeFocus.nodes.map((node) => ({
          id: node.id,
          position: node.position,
          groupIds: node.data.groupIds,
        })),
      );
      if (!emptySource) {
        expect(useDatabaseErStore.getState().documentsByFileId.file!.nodes[0]!.position).toEqual({
          x: 555,
          y: 666,
        });
      }
      const secondNode = beforeFocus.nodes.find((node) => node.data.resourceId === 'resource-2')!;
      fireEvent.click(screen.getByRole('button', { name: `编辑 ${secondNode.id}`, exact: true }));
      expect(await screen.findByRole('button', { name: '发布', exact: true })).not.toBeDisabled();
      fireEvent.click(getVisibleButton('新增字段'));
      expect(await screen.findByDisplayValue('NEW_COLUMN')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '保存', exact: true })).not.toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: '保存', exact: true }));
      await waitFor(() => expect(api.saveDraftTableColumns).toHaveBeenCalledTimes(1));
      expect(execute).toHaveBeenCalledWith(
        'locode.database.saveDraftTableColumns',
        expect.objectContaining({
          resourceId: 'resource-2',
          tableName: 'USERS',
          expectedFingerprint: 'second-start',
        }),
      );
      if (emptySource) expect(shared.get('resource')!.draft.tables).toHaveLength(0);
      else expect(shared.get('resource')!.draft.tables[0]!.columns).toHaveLength(1);
      expect(shared.get('resource-2')!.draft.tables[0]!.columns).toHaveLength(2);
      expect(renderContext.document!.markDirty).not.toHaveBeenCalledWith(false);
    },
  );
  it('switches an existing sidebar group and the canvas together using the ordinary file id', async () => {
    const doc = document();
    doc.docId = 'layout-document-id';
    doc.groups = [
      { id: 'business', name: '已有业务组', order: 10 },
      { id: 'other', name: '其他组', order: 20 },
    ];
    doc.nodes[0]!.data.groupIds = ['business'];
    doc.nodes.push({
      ...doc.nodes[0]!,
      id: 'other-table',
      data: { ...doc.nodes[0]!.data, tableName: 'OTHER', groupIds: ['other'] },
    });
    const fileId = 'ordinary-file-id';
    const execute = vi.fn(async (command: string) =>
      command === 'locode.database.openResourceDraft' ? loaded(doc, fileId) : undefined,
    );
    const renderContext = context(doc, execute, fileId);
    const sidebarContext: SidebarTabRenderContext = {
      file: renderContext.file,
      selection: {},
      commands: {},
      environment: renderContext.environment,
    };
    render(
      <>
        <DatabaseGroupPanel context={sidebarContext} />
        <ERCanvasRenderer context={renderContext} />
      </>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('other-table'),
    );
    fireEvent.click(screen.getByRole('button', { name: '已有业务组', exact: true }));
    expect(screen.getByText('当前分组：已有业务组')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('users');
    expect(screen.getByTestId('canvas-nodes')).not.toHaveTextContent('other-table');
    expect(useDatabaseErStore.getState().selectedGroupByFileId[fileId]).toBe('business');
    expect(useDatabaseErStore.getState().selectedGroupByFileId[doc.docId]).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: '全部表', exact: true }));
    expect(screen.getByText('当前分组：全部表')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('other-table');
  });
  it('refreshes an unverified activated draft once and preserves it on window focus', async () => {
    const doc = document();
    doc.docId = 'shared-design';
    useDatabaseErStore.getState().setDocument('file', doc);
    useDatabaseErStore
      .getState()
      .setCompareResult('file', compareDatabaseSchemas(doc, loaded(doc).schemaBundle!.metadata));
    let opened = 0;
    const execute = vi.fn(async (command: string) => {
      if (command !== 'locode.database.openResourceDraft') return undefined;
      opened++;
      const next = loaded(doc);
      next.schemaBundle!.draft.tables[0]!.draftFingerprint = `read-${opened}`;
      next.schemaBundle!.draft.tables[0]!.columns = [
        ...doc.nodes[0]!.data.columns,
        { name: `EXTERNAL_${opened}`, type: 'INT' },
      ];
      return next;
    });
    const renderContext = context(doc, execute);
    renderContext.file.isDirty = true;
    doc.nodes[0]!.position = { x: 555, y: 666 };
    render(<ERCanvasRenderer context={renderContext} />);
    await waitFor(() =>
      expect(
        useDatabaseErStore.getState().compareResultsByFileId.file!.draftSnapshot.tables[0]
          ?.draftFingerprint,
      ).toBe('read-1'),
    );
    fireEvent(window, new Event('focus'));
    await act(waitForErCanvasPaint);
    expect(opened).toBe(1);
    expect(
      useDatabaseErStore.getState().compareResultsByFileId.file!.draftSnapshot.tables[0]
        ?.draftFingerprint,
    ).toBe('read-1');
    const refreshed = useDatabaseErStore.getState().documentsByFileId.file!;
    expect(refreshed.nodes[0]?.position).toEqual({ x: 555, y: 666 });
    expect(refreshed.nodes[0]?.data.columns.map((column) => column.name)).toEqual(['ID']);
    expect(renderContext.document!.markDirty).not.toHaveBeenCalledWith(false);
  });
  it.each(['resource', 'resource-2'])(
    'creates a shared draft in application database %s and registers its design membership',
    async (resourceId) => {
      const { initial, bundle } = seedNewTableDesign();
      let created: DatabaseSchemaBundle | undefined;
      const execute = vi.fn(async (command: string, args: unknown) => {
        if (command === 'locode.database.listResources')
          return {
            resources: [
              { serviceId: 'resource', serviceName: '数据库一' },
              { serviceId: 'resource-2', serviceName: '数据库二' },
            ],
          };
        if (command === 'locode.database.createDraftTable') {
          const input = args as DatabaseDraftTableCreateInput;
          created = createDatabaseSchemaBundle({
            draft: {
              id: resourceId,
              name: resourceId,
              tables: [
                ...(resourceId === 'resource' ? bundle.draft.tables : []),
                {
                  id: 'shared-new-table',
                  resourceId,
                  tableName: input.tableName,
                  tableLabelName: input.tableLabelName,
                  tableComment: input.tableComment,
                  columns: input.columns,
                  position: input.position!,
                  publishStatus: 'N',
                },
              ],
            },
            metadata: { id: resourceId, name: resourceId, tables: [] },
            physical: { id: resourceId, name: resourceId, tables: [] },
          });
          return created;
        }
        if (command === 'locode.database.readCachedSchemaBundle')
          return {
            ...bundle,
            draft: { ...bundle.draft, tables: [...bundle.draft.tables, ...created!.draft.tables] },
            byResource: { resource: bundle, 'resource-2': created! },
          };
        return undefined;
      });
      const renderContext = context(initial, execute);
      render(<ERCanvasRenderer context={renderContext} />);
      fireEvent.click(screen.getByRole('button', { name: '新建表' }));
      const modal = await screen.findByRole('dialog', { name: '新建表结构草稿' });
      expect(await within(modal).findByRole('option', { name: '数据库二' })).toBeInTheDocument();
      fireEvent.change(within(modal).getByRole('combobox', { name: '新表所属数据库' }), {
        target: { value: resourceId },
      });
      const tableName = resourceId === 'resource' ? 'MiXeDorders' : 'users';
      fireEvent.change(within(modal).getByRole('textbox', { name: '表名' }), {
        target: { value: tableName },
      });
      fireEvent.change(within(modal).getByRole('textbox', { name: '中文名' }), {
        target: { value: '  MiXeD中文名  ' },
      });
      fireEvent.change(within(modal).getByRole('textbox', { name: '备注' }), {
        target: { value: '  MiXeD说明  ' },
      });
      fireEvent.click(within(modal).getByRole('button', { name: '创建草稿' }));
      await waitFor(() =>
        expect(useDatabaseErStore.getState().documentsByFileId.file!.nodes).toHaveLength(2),
      );
      expect(execute).toHaveBeenCalledWith(
        'locode.database.createDraftTable',
        expect.objectContaining({
          fileId: 'file',
          resourceId,
          tableName: tableName.toUpperCase(),
          tableLabelName: 'MiXeD中文名',
          tableComment: 'MiXeD说明',
          columns: [expect.objectContaining({ name: 'ID', isPrimaryKey: true })],
        }),
      );
      const next = useDatabaseErStore.getState().documentsByFileId.file!;
      expect(next.nodes.find((node) => node.data.draftTableId === 'shared-users')).toEqual(
        initial.nodes[0],
      );
      expect(
        next.nodes.find((node) => node.data.draftTableId === 'shared-new-table')?.data,
      ).toMatchObject({
        resourceId,
        tableName: tableName.toUpperCase(),
        tableLabelName: 'MiXeD中文名',
        tableComment: 'MiXeD说明',
        groupIds: ['business'],
      });
      expect(next.resources).toEqual(
        resourceId === 'resource'
          ? initial.resources
          : [...initial.resources!, { resourceId: 'resource-2', resourceName: '数据库二' }],
      );
      if (resourceId === 'resource-2')
        expect(execute).toHaveBeenCalledWith('locode.database.readCachedSchemaBundle', {
          fileId: 'file',
          resourceIds: ['resource', 'resource-2'],
        });
      const content = vi.mocked(renderContext.document!.replaceDocument).mock.calls.at(-1)![0];
      expect(
        normalizeDatabaseDocument(content).nodes.find(
          (node) => node.data.draftTableId === 'shared-new-table',
        )?.data.resourceId,
      ).toBe(resourceId);
      expect(
        execute.mock.calls.filter(([command]) => command === 'locode.database.createDraftTable'),
      ).toHaveLength(1);
      expect(
        execute.mock.calls.some(([command]) => command === 'locode.database.publishTable'),
      ).toBe(false);
    },
  );

  it('does not associate a late-created draft with a newly active design file', async () => {
    const { initial, bundle } = seedNewTableDesign();
    const pending = deferred<DatabaseSchemaBundle>();
    const execute = vi.fn((command: string) => {
      if (command === 'locode.database.listResources')
        return { resources: [{ serviceId: 'resource-2', serviceName: '数据库二' }] };
      if (command === 'locode.database.createDraftTable') return pending.promise;
      return undefined;
    });
    const view = render(<ERCanvasRenderer context={context(initial, execute)} />);
    fireEvent.click(screen.getByRole('button', { name: '新建表' }));
    const modal = await screen.findByRole('dialog', { name: '新建表结构草稿' });
    await within(modal).findByRole('option', { name: '数据库二' });
    fireEvent.change(within(modal).getByRole('combobox', { name: '新表所属数据库' }), {
      target: { value: 'resource-2' },
    });
    fireEvent.change(within(modal).getByRole('textbox', { name: '表名' }), {
      target: { value: 'new_orders' },
    });
    fireEvent.change(within(modal).getByRole('textbox', { name: '中文名' }), {
      target: { value: '订单' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: '创建草稿' }));
    expect(
      execute.mock.calls.some(([command]) => command === 'locode.database.createDraftTable'),
    ).toBe(true);
    const other = { ...initial, id: 'other-design', docId: 'other-design', name: '其他设计' };
    useDatabaseErStore.getState().setDocument('other-file', other);
    useDatabaseErStore
      .getState()
      .setCompareResult(
        'other-file',
        compareDatabaseSchemas(other, bundle.metadata, { draftSnapshot: bundle.draft }),
      );
    view.rerender(<ERCanvasRenderer context={context(other, execute, 'other-file')} />);
    await act(async () => pending.resolve(bundle));
    expect(useDatabaseErStore.getState().documentsByFileId['other-file']!.nodes).toEqual(
      other.nodes,
    );
    expect(useDatabaseErStore.getState().documentsByFileId.file!.nodes).toHaveLength(1);
    expect(screen.queryByRole('dialog', { name: '新建表结构草稿' })).not.toBeInTheDocument();
  });

  it.each([undefined, 7])(
    'reads the shared draft once on first open when file identity exists but comparison and version %s are not ready',
    async (existingVersion) => {
      const stored = {
        ...document(),
        docId: 'backend-file',
        ...(existingVersion !== undefined ? { localRevision: existingVersion } : {}),
      };
      const refreshed = {
        ...stored,
        localRevision: 11,
        nodes: stored.nodes.map((node) => ({
          ...node,
          data: {
            ...node.data,
            draftTableId: 'shared-users',
            columns: [...node.data.columns, { name: 'display_name', type: 'VARCHAR', length: 100 }],
          },
        })),
      };
      const execute = vi.fn((command: string) =>
        command === 'locode.database.openResourceDraft' ? loaded(refreshed) : undefined,
      );
      render(<ERCanvasRenderer context={context(stored, execute)} />);
      await waitFor(() =>
        expect(
          useDatabaseErStore.getState().documentsByFileId.file?.nodes[0]?.data.columns,
        ).toHaveLength(2),
      );
      await waitFor(() =>
        expect(useDatabaseErStore.getState().compareResultsByFileId.file).toBeDefined(),
      );
      expect(useDatabaseErStore.getState().documentsByFileId.file).toMatchObject({
        docId: 'backend-file',
        localRevision: 11,
      });
      expect(
        execute.mock.calls.filter(([command]) => command === 'locode.database.openResourceDraft'),
      ).toHaveLength(1);
    },
  );

  it.each([undefined, 7])(
    'hydrates missing file identity while keeping dirty members and existing CAS version %s',
    async (existingVersion) => {
      const source: DatabaseERDocument = {
        ...document(),
        resources: [{ resourceId: 'resource', resourceName: '数据库' }],
        nodes: document().nodes.map((node) => ({
          ...node,
          position: { x: 500, y: 600 },
          data: { ...node.data, resourceId: 'resource', draftTableId: 'shared-users' },
        })),
      };
      const body = serializeDesignDocument(source);
      const dirty = {
        ...normalizeDatabaseDocument(body),
        ...(existingVersion !== undefined ? { localRevision: existingVersion } : {}),
      };
      useDatabaseErStore.setState({ documentsByFileId: { file: dirty } });
      const hydrated = {
        ...normalizeDatabaseDocument(body),
        nodes: [],
        docId: 'backend-file',
        localRevision: 11,
      };
      const execute = vi.fn((command: string) =>
        command === 'locode.database.openResourceDraft' ? loaded(hydrated) : undefined,
      );
      const renderContext = context(dirty, execute);
      render(
        <ERCanvasRenderer
          context={{
            ...renderContext,
            content: body,
            file: { ...renderContext.file, isDirty: true },
          }}
        />,
      );
      await waitFor(() =>
        expect(useDatabaseErStore.getState().documentsByFileId.file?.docId).toBe('backend-file'),
      );
      const actual = useDatabaseErStore.getState().documentsByFileId.file!;
      expect(actual.localRevision).toBe(existingVersion ?? 11);
      expect(actual.nodes).toHaveLength(1);
      expect(actual.nodes[0]?.position).toEqual({ x: 500, y: 600 });
      expect(actual.nodes[0]?.data.draftTableId).toBe('shared-users');
    },
  );

  it.each([0, 1])(
    'hydrates a standard design with %s members on first open without adding cached directory tables',
    async (memberCount) => {
      const doc: DatabaseERDocument = {
        ...document(),
        resources: [{ resourceId: 'resource', resourceName: '数据库' }],
        nodes: document()
          .nodes.slice(0, memberCount)
          .map((node) => ({
            ...node,
            data: { ...node.data, resourceId: 'resource', draftTableId: 'shared-users' },
          })),
      };
      const body = serializeDesignDocument(doc);
      const hydrated = {
        ...normalizeDatabaseDocument(body),
        docId: 'backend-file',
        localRevision: 3,
      };
      const result = loaded(hydrated);
      const directory = {
        id: 'resource',
        name: '数据库',
        tables: ['users', 'outside', 'another'].map((tableName) => ({
          id: `shared-${tableName}`,
          resourceId: 'resource',
          tableName,
          position: { x: 0, y: 0 },
          columns: [{ name: 'id', type: 'BIGINT' }],
        })),
      };
      result.schemaBundle = createDatabaseSchemaBundle({
        draft: directory,
        metadata: directory,
        physical: directory,
      });
      const execute = vi.fn((command: string) =>
        command === 'locode.database.openResourceDraft' ? result : undefined,
      );
      render(<ERCanvasRenderer context={{ ...context(doc, execute), content: body }} />);
      await waitFor(() =>
        expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
          fileId: 'file',
          openTab: false,
        }),
      );
      expect(await screen.findByRole('button', { name: /添加数据库/ })).toBeInTheDocument();
      expect(useDatabaseErStore.getState().documentsByFileId.file).toMatchObject({
        docId: 'backend-file',
        localRevision: 3,
      });
      expect(useDatabaseErStore.getState().documentsByFileId.file?.nodes).toHaveLength(memberCount);
    },
  );

  it('hydrates a standard design when the host command channel becomes ready after its first probe', async () => {
    const doc: DatabaseERDocument = {
      ...document(),
      resources: [{ resourceId: 'resource', resourceName: '数据库' }],
      nodes: document().nodes.map((node) => ({
        ...node,
        data: { ...node.data, resourceId: 'resource', draftTableId: 'shared-users' },
      })),
    };
    const body = serializeDesignDocument(doc);
    const unavailable = vi.fn((command: string) => {
      throw new Error(`Command not found: ${command}`);
    });
    const view = render(
      <ERCanvasRenderer context={{ ...context(doc, unavailable), content: body }} />,
    );
    await waitFor(() =>
      expect(unavailable).toHaveBeenCalledWith('locode.database.openResourceDraft', {
        fileId: 'file',
        openTab: false,
      }),
    );
    await waitFor(() => expect(screen.queryByText('正在加载数据库结构')).not.toBeInTheDocument());
    const hydrated = {
      ...normalizeDatabaseDocument(body),
      docId: 'backend-file',
      localRevision: 3,
    };
    const execute = vi.fn((command: string) =>
      command === 'locode.database.openResourceDraft' ? loaded(hydrated) : undefined,
    );
    view.rerender(<ERCanvasRenderer context={{ ...context(doc, execute), content: body }} />);
    expect(await screen.findByRole('button', { name: /添加数据库/ })).toBeInTheDocument();
    expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
      fileId: 'file',
      openTab: false,
    });
    expect(useDatabaseErStore.getState().documentsByFileId.file?.nodes).toHaveLength(1);
  });

  it('keeps the hydrated file identity and CAS revision when standard design content echoes back', async () => {
    const doc: DatabaseERDocument = {
      ...document(),
      docId: 'backend-design',
      localRevision: 7,
      protectionScope: 'application-scope',
      resources: [{ resourceId: 'resource', resourceName: '数据库' }],
      nodes: document().nodes.map((node) => ({
        ...node,
        data: { ...node.data, resourceId: 'resource' },
      })),
    };
    const result = loaded(doc);
    useDatabaseErStore.setState({
      documentsByFileId: { file: doc },
      compareResultsByFileId: { file: compareDatabaseSchemas(doc, result.schemaBundle!.metadata) },
    });
    const echo = serializeDesignDocument(doc);
    expect(echo.docId).toBeUndefined();
    expect(echo.localRevision).toBeUndefined();
    const execute = vi.fn((command: string) =>
      command === 'locode.database.openResourceDraft' ? loaded(doc) : undefined,
    );
    const view = render(<ERCanvasRenderer context={context(doc, execute)} />);
    await waitFor(() => expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('users'));
    view.rerender(<ERCanvasRenderer context={{ ...context(doc, execute), content: echo }} />);
    await waitFor(() =>
      expect(useDatabaseErStore.getState().documentsByFileId.file?.tableDesignSource).toEqual(echo),
    );
    expect(useDatabaseErStore.getState().documentsByFileId.file).toMatchObject({
      docId: 'backend-design',
      localRevision: 7,
      protectionScope: 'application-scope',
    });
  });

  it('paints the cached graph and revalidates its shared draft on activation', async () => {
    const doc = document();
    const result = loaded(doc);
    useDatabaseErStore.setState({
      documentsByFileId: { file: doc },
      compareResultsByFileId: { file: compareDatabaseSchemas(doc, result.schemaBundle!.metadata) },
    });
    const execute = vi.fn(async (command: string) =>
      command === 'locode.database.openResourceDraft' ? result : undefined,
    );
    render(<ERCanvasRenderer context={context(doc, execute)} />);
    expect(screen.getByText('正在加载数据库结构')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-nodes')).not.toHaveTextContent('users');
    await waitFor(() => expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('users'));
    expect(screen.queryByText('正在加载数据库结构')).not.toBeInTheDocument();
    expect(
      execute.mock.calls.some(([command]) => command === 'locode.database.openResourceDraft'),
    ).toBe(true);
  });

  it('shows loading before requesting the resource and keeps it until the graph is ready', async () => {
    const pending = deferred<DatabaseResourceDraftOpenResult>();
    const execute = vi.fn((command: string) =>
      command === 'locode.database.openResourceDraft' ? pending.promise : undefined,
    );
    const doc = document();
    render(<ERCanvasRenderer context={context(doc, execute)} />);
    expect(screen.getByText('正在加载数据库结构')).toBeInTheDocument();
    expect(
      execute.mock.calls.some(([command]) => command === 'locode.database.openResourceDraft'),
    ).toBe(false);
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
        fileId: 'file',
        openTab: false,
      }),
    );
    expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('');
    await act(async () => pending.resolve(loaded(doc)));
    await waitFor(() => expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('users'));
    expect(screen.queryByText('正在加载数据库结构')).not.toBeInTheDocument();
  });

  it('keeps a failed initial load distinct from an empty database and supports retry', async () => {
    const doc = { ...document(), nodes: [] };
    let attempts = 0;
    const execute = vi.fn(async (command: string) => {
      if (command !== 'locode.database.openResourceDraft') return undefined;
      if (attempts++ === 0) throw new Error('连接超时');
      return loaded(doc);
    });
    render(<ERCanvasRenderer context={context(doc, execute)} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('连接超时');
    expect(screen.queryByText('当前设计文档尚未关联表')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByText('当前设计文档尚未关联表')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('retains the existing graph when a refreshed resource scan fails', async () => {
    const doc = document();
    const initial = loaded(doc);
    useDatabaseErStore.setState({
      documentsByFileId: { file: doc },
      compareResultsByFileId: { file: compareDatabaseSchemas(doc, initial.schemaBundle!.metadata) },
    });
    const pending = deferred<DatabaseResourceDraftOpenResult>();
    const execute = vi.fn((command: string) =>
      command === 'locode.database.openResourceDraft' ? pending.promise : undefined,
    );
    const view = render(<ERCanvasRenderer context={context(doc, execute)} />);
    view.rerender(<ERCanvasRenderer context={context({ ...doc, name: '刷新资源' }, execute)} />);
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
        fileId: 'file',
        openTab: false,
      }),
    );
    await waitFor(() => expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('users'));
    await act(async () =>
      pending.resolve({
        ...initial,
        document: { ...doc, nodes: [] },
        schemaBundle: undefined,
        scanError: '无法读取表结构',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('无法读取表结构');
    expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('users');
    expect(useDatabaseErStore.getState().documentsByFileId.file?.nodes).toHaveLength(1);
  });

  it('ignores a previous file response after switching while it is loading', async () => {
    const first = deferred<DatabaseResourceDraftOpenResult>();
    const second = deferred<DatabaseResourceDraftOpenResult>();
    const execute = vi.fn((command: string, args?: { fileId: string }) =>
      command === 'locode.database.openResourceDraft'
        ? args?.fileId === 'first'
          ? first.promise
          : second.promise
        : undefined,
    );
    const doc = document();
    const view = render(<ERCanvasRenderer context={context(doc, execute, 'first')} />);
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
        fileId: 'first',
        openTab: false,
      }),
    );
    view.rerender(
      <ERCanvasRenderer
        context={context({ ...doc, nodes: [], name: '第二个库' }, execute, 'second')}
      />,
    );
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
        fileId: 'second',
        openTab: false,
      }),
    );
    await act(async () => first.reject(new Error('旧请求失败')));
    expect(screen.queryByText('旧请求失败')).not.toBeInTheDocument();
    await act(async () => second.resolve(loaded({ ...doc, nodes: [] }, 'second')));
    expect(await screen.findByText('当前设计文档尚未关联表')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-nodes')).not.toHaveTextContent('users');
  });

  it('starts a fresh load when reopening a file before its old request completes', async () => {
    const oldFirst = deferred<DatabaseResourceDraftOpenResult>();
    const reopened = deferred<DatabaseResourceDraftOpenResult>();
    let firstRequests = 0;
    const doc = document();
    const execute = vi.fn((command: string, args?: { fileId: string }) => {
      if (command !== 'locode.database.openResourceDraft') return undefined;
      if (args?.fileId === 'second') return loaded({ ...doc, nodes: [] }, 'second');
      return firstRequests++ === 0 ? oldFirst.promise : reopened.promise;
    });
    const view = render(<ERCanvasRenderer context={context(doc, execute, 'first')} />);
    await waitFor(() => expect(firstRequests).toBe(1));
    view.rerender(<ERCanvasRenderer context={context({ ...doc, nodes: [] }, execute, 'second')} />);
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.database.openResourceDraft', {
        fileId: 'second',
        openTab: false,
      }),
    );
    view.rerender(<ERCanvasRenderer context={context(doc, execute, 'first')} />);
    await waitFor(() => expect(firstRequests).toBe(2));
    await act(async () => oldFirst.reject(new Error('已失效的请求')));
    expect(screen.queryByText('已失效的请求')).not.toBeInTheDocument();
    await act(async () => reopened.resolve(loaded(doc, 'first')));
    await waitFor(() => expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('users'));
  });
});
