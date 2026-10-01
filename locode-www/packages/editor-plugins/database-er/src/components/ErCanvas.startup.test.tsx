import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { ERCanvasRenderer } from './ErCanvas';
import { useDatabaseErStore } from '../store';
import { createEmptyDatabaseDocument } from '../document';
import { createDatabaseSchemaBundle } from '../adapters';
import { compareDatabaseSchemas } from '../compare';
import { serializeDesignDocument } from '../design-document-save';
import { normalizeDatabaseDocument } from '../document';
import type { DatabaseERDocument, DatabaseResourceDraftOpenResult } from '../types';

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

  it('paints loading before building a cached graph without downloading it again', async () => {
    const doc = document();
    const result = loaded(doc);
    useDatabaseErStore.setState({
      documentsByFileId: { file: doc },
      compareResultsByFileId: { file: compareDatabaseSchemas(doc, result.schemaBundle!.metadata) },
    });
    const execute = vi.fn();
    render(<ERCanvasRenderer context={context(doc, execute)} />);
    expect(screen.getByText('正在加载数据库结构')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-nodes')).not.toHaveTextContent('users');
    await waitFor(() => expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('users'));
    expect(screen.queryByText('正在加载数据库结构')).not.toBeInTheDocument();
    expect(
      execute.mock.calls.some(([command]) => command === 'locode.database.openResourceDraft'),
    ).toBe(false);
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
    expect(screen.getByTestId('canvas-nodes')).toHaveTextContent('users');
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
