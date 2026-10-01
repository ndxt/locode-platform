import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CanvasRendererRenderContext,
  SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { ERCanvasRenderer } from './ErCanvas';
import { DatabaseGroupPanel } from '../panels/DatabaseGroupPanel';
import { useDatabaseErStore } from '../store';
import { createEmptyDatabaseDocument } from '../document';
import { createDatabaseSchemaBundle } from '../adapters';
import { compareDatabaseSchemas } from '../compare';
import { serializeDesignDocument } from '../design-document-save';
import { normalizeDatabaseDocument } from '../document';
import type {
  DatabaseDraftTableCreateInput,
  DatabaseERDocument,
  DatabaseResourceDraftOpenResult,
  DatabaseSchemaBundle,
} from '../types';

vi.mock('@xyflow/react', async () => ({
  ...(await vi.importActual<typeof import('@xyflow/react')>('@xyflow/react')),
  ReactFlow: ({ nodes }: { nodes: Array<{ id: string }> }) => (
    <div data-testid="canvas-nodes">{nodes.map((node) => node.id).join(',')}</div>
  ),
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
  useBackgroundTaskStore: (selector: (state: { tasks: Record<string, unknown> }) => unknown) =>
    selector({ tasks: {} }),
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
    }),
  };
}
function context(
  doc: DatabaseERDocument,
  execute: ReturnType<typeof vi.fn>,
  fileId = 'file',
): CanvasRendererRenderContext {
  return {
    file: { id: fileId, name: doc.name, type: 'db' },
    content: doc,
    environment: {
      pluginContext: { commands: { execute }, notifications: { warning: vi.fn(), error: vi.fn() } },
    },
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
beforeEach(() => {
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
    fireEvent.click(screen.getByRole('button', { name: '全部', exact: true }));
    expect(screen.getByText('当前分组：全部')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('other-table');
  });
  it('refreshes an activated shared draft and window focus without replacing unsaved layout', async () => {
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
    await waitFor(() =>
      expect(
        useDatabaseErStore.getState().compareResultsByFileId.file!.draftSnapshot.tables[0]
          ?.draftFingerprint,
      ).toBe('read-2'),
    );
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
    expect(screen.queryByText('此数据库暂无表')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByText('此数据库暂无表')).toBeInTheDocument();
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
    expect(await screen.findByText('此数据库暂无表')).toBeInTheDocument();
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
