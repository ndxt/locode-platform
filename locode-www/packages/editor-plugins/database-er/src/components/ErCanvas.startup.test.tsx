import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { ERCanvasRenderer } from './ErCanvas';
import { useDatabaseErStore } from '../store';
import { createEmptyDatabaseDocument } from '../document';
import { createDatabaseSchemaBundle } from '../adapters';
import { compareDatabaseSchemas } from '../compare';
import type { DatabaseERDocument, DatabaseResourceDraftOpenResult } from '../types';

vi.mock('@xyflow/react', async () => ({
  ...(await vi.importActual<typeof import('@xyflow/react')>('@xyflow/react')),
  ReactFlow: ({ nodes }: { nodes: Array<{ id: string }> }) => (
    <div data-testid="canvas-nodes">{nodes.map((node) => node.id).join(',')}</div>
  ),
}));
vi.mock('@shenbi/editor-ui', () => ({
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
