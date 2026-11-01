import { i18n } from '@shenbi/i18n';
import { createFileSaveConflict } from '@shenbi/editor-core';
import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { ERCanvasRenderer } from '../test/ErCanvasWithDesignPanel';
import { normalizeDatabaseDocument } from '../document';
import { serializeDesignDocument } from '../design-document-save';
import { useDatabaseErStore } from '../store';
import type { DatabaseERDocument } from '../types';

type DocumentContext = NonNullable<CanvasRendererRenderContext['document']>;
type WorkingHandlers = Parameters<
  NonNullable<DocumentContext['registerWorkingDocumentHandlers']>
>[0];
type HistorySnapshot = NonNullable<ReturnType<NonNullable<DocumentContext['getHistorySnapshot']>>>;
const canvas = vi.hoisted(() => ({
  props: undefined as Record<string, unknown> | undefined,
  tools: undefined as Record<string, unknown> | undefined,
}));

vi.mock('@xyflow/react', async () => ({
  ...(await vi.importActual<typeof import('@xyflow/react')>('@xyflow/react')),
  ReactFlow: (props: Record<string, unknown>) => {
    canvas.props = props;
    return <div data-testid="er-canvas" />;
  },
}));
vi.mock('@shenbi/editor-ui', () => ({
  CanvasToolRail: (props: Record<string, unknown>) => {
    canvas.tools = props;
    return null;
  },
  CanvasZoomHud: () => null,
  TooltipButton: () => null,
  exportElementAsPng: vi.fn(),
  useBackgroundTaskStore: (selector: (state: { tasks: Record<string, unknown> }) => unknown) =>
    selector({ tasks: {} }),
}));
vi.mock('./er-canvas-startup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./er-canvas-startup')>()),
  // This suite verifies working-document state, independently of browser frame scheduling.
  waitForErCanvasPaint: () => Promise.resolve(),
}));

function design(fileId = 'file'): DatabaseERDocument {
  const body = normalizeDatabaseDocument({
    type: 'database-er-module-table-design',
    format: 'unified',
    version: 2,
    resources: [{ resourceId: 'resource', resourceName: '测试数据库' }],
    tables: [
      {
        id: 'users',
        resourceId: 'resource',
        tableName: 'USERS',
        sources: { draft: { id: 'shared-users', columns: [{ name: 'ID', type: 'identity' }] } },
      },
    ],
    graph: {
      id: fileId,
      name: fileId,
      groups: [],
      tables: [{ id: 'users', position: { x: 20, y: 30 }, groupIds: [] }],
      relations: [],
    },
  });
  return { ...body, docId: `doc-${fileId}`, localRevision: 7, protectionScope: 'working-test' };
}

function host(document: DatabaseERDocument, snapshots = new Map<string, HistorySnapshot>()) {
  let working: WorkingHandlers | undefined;
  let undo: (() => void) | undefined;
  let redo: (() => void) | undefined;
  let save: (() => void | Promise<void>) | undefined;
  const execute = vi.fn();
  const warning = vi.fn();
  const context: CanvasRendererRenderContext = {
    file: { id: document.id, name: document.name, type: 'db' },
    content: serializeDesignDocument(document),
    environment: {
      pluginContext: { commands: { execute }, notifications: { warning } },
    } as CanvasRendererRenderContext['environment'],
    canvasHost: { selection: {}, editing: {}, overlay: {}, interaction: {} },
    surface: {},
    document: {
      markDirty: vi.fn(),
      replaceDocument: vi.fn(),
      reportUndoRedoState: vi.fn(),
      getHistorySnapshot: () => snapshots.get(document.id),
      setHistorySnapshot: (snapshot) => snapshots.set(document.id, snapshot),
      registerWorkingDocumentHandlers: (handlers) => {
        working = handlers;
        return () => {
          if (working === handlers) working = undefined;
        };
      },
      onUndoRequest: (callback) => {
        undo = callback;
        return () => {
          undo = undefined;
        };
      },
      onRedoRequest: (callback) => {
        redo = callback;
        return () => {
          redo = undefined;
        };
      },
      onSaveRequest: (callback) => {
        save = callback;
        return () => {
          save = undefined;
        };
      },
    },
  };
  return {
    context,
    execute,
    warning,
    snapshots,
    get working() {
      return working!;
    },
    undo: () => undo!(),
    redo: () => redo!(),
    save: () => save!(),
  };
}

beforeEach(() => {
  canvas.props = undefined;
  canvas.tools = undefined;
  localStorage.clear();
  useDatabaseErStore.setState({ documentsByFileId: {}, compareResultsByFileId: {} });
});
afterEach(cleanup);

describe('ER working document bridge', () => {
  it('adopts recovered server content despite a delayed canvas viewport callback', async () => {
    const source = design();
    useDatabaseErStore.getState().setDocument('file', source);
    const bridge = host(source);
    const view = render(<ERCanvasRenderer context={bridge.context} />);
    await waitFor(() => expect(canvas.props?.nodes as unknown[]).toHaveLength(1));
    const oldMoveEnd = canvas.props?.onMoveEnd as (event: null, viewport: object) => void;
    const recovered = serializeDesignDocument({
      ...source,
      groups: [{ id: 'server', name: '服务器分组', order: 0 }],
      viewport: { x: 300, y: 400, zoom: 0.7 },
    });
    view.rerender(<ERCanvasRenderer context={{ ...bridge.context, content: recovered }} />);
    act(() => oldMoveEnd(null, { x: 12, y: 34, zoom: 0.8 }));
    await waitFor(() =>
      expect(normalizeDatabaseDocument(bridge.working.get()).groups).toEqual([
        { id: 'server', name: '服务器分组', order: 0 },
      ]),
    );
    expect(normalizeDatabaseDocument(bridge.working.get()).viewport).toEqual({
      x: 300,
      y: 400,
      zoom: 0.7,
    });
    expect(bridge.context.document?.replaceDocument).not.toHaveBeenCalled();
  });

  it('updates the host working content after moving a table in a persisted design', async () => {
    const source = design();
    useDatabaseErStore.getState().setDocument('file', source);
    const bridge = host(source);
    render(<ERCanvasRenderer context={bridge.context} />);
    await waitFor(() => expect(canvas.props?.nodes as unknown[]).toHaveLength(1));
    bridge.execute.mockClear();
    act(() => {
      (canvas.props?.onNodesChange as (changes: unknown[]) => void)([
        { id: 'users', type: 'position', position: { x: 300, y: 400 }, dragging: false },
      ]);
    });
    expect(bridge.context.document?.replaceDocument).toHaveBeenLastCalledWith(bridge.working.get());
    expect(bridge.context.document?.markDirty).toHaveBeenLastCalledWith(true);
    expect(bridge.execute).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'propagates save errors and leaves conflict feedback to the shared dialog (conflict: %s)',
    async (isConflict) => {
      const source = design();
      useDatabaseErStore.getState().setDocument('file', source);
      const bridge = host(source);
      const failure = isConflict
        ? createFileSaveConflict('file', '测试数据库')
        : new Error('database request failed');
      bridge.execute.mockImplementation((command: string) =>
        command === 'locode.database.persistTableDesign' ? Promise.reject(failure) : undefined,
      );
      render(<ERCanvasRenderer context={bridge.context} />);
      await waitFor(() => expect(canvas.props?.nodes as unknown[]).toHaveLength(1));
      await act(async () => {
        await expect(bridge.save()).rejects.toBe(failure);
      });
      expect(bridge.warning).toHaveBeenCalledTimes(isConflict ? 0 : 1);
    },
  );

  it.each([false, true])(
    'only retains dirty state for persisted content changed during save (content changed: %s)',
    async (contentChanged) => {
      const source = design();
      useDatabaseErStore.getState().setDocument('file', source);
      const bridge = host(source);
      let finishSave!: (result: { localRevision: number }) => void;
      bridge.execute.mockImplementation((command: string) =>
        command === 'locode.database.persistTableDesign'
          ? new Promise<{ localRevision: number }>((resolve) => {
              finishSave = resolve;
            })
          : undefined,
      );
      render(<ERCanvasRenderer context={bridge.context} />);
      await waitFor(() => expect(canvas.props?.nodes as unknown[]).toHaveLength(1));
      let saving: void | Promise<void>;
      act(() => {
        saving = bridge.save();
      });
      act(() => {
        const current = useDatabaseErStore.getState().documentsByFileId.file!;
        useDatabaseErStore.getState().setDocument('file', {
          ...current,
          localRevision: current.localRevision! + 1,
          ...(contentChanged ? { groups: [{ id: 'new', name: '新分组', order: 0 }] } : {}),
        });
      });
      await act(async () => {
        finishSave({ localRevision: 9 });
        await saving;
      });
      expect(bridge.context.document?.markDirty).toHaveBeenLastCalledWith(contentChanged);
      expect(useDatabaseErStore.getState().documentsByFileId.file?.localRevision).toBe(9);
      if (contentChanged) {
        expect(normalizeDatabaseDocument(bridge.working.get()).groups).toEqual([
          { id: 'new', name: '新分组', order: 0 },
        ]);
      }
    },
  );

  it('shows the adopted newer design after a save without restoring stale canvas positions', async () => {
    const source = design();
    useDatabaseErStore.getState().setDocument('file', source);
    const bridge = host(source);
    const current = serializeDesignDocument({
      ...source,
      nodes: source.nodes.map((node) => ({ ...node, position: { x: 120, y: 160 } })),
      viewport: { x: 8, y: 9, zoom: 0.6 },
    });
    bridge.execute.mockImplementation((command: string) =>
      command === 'locode.database.persistTableDesign'
        ? { localRevision: 9, content: current, adoptedCurrent: true }
        : undefined,
    );
    render(<ERCanvasRenderer context={bridge.context} />);
    await waitFor(() => expect(canvas.props?.nodes as unknown[]).toHaveLength(1));
    await act(async () => {
      await bridge.save();
    });
    expect(useDatabaseErStore.getState().documentsByFileId.file).toMatchObject({
      docId: source.docId,
      localRevision: 9,
      protectionScope: source.protectionScope,
      nodes: [{ position: { x: 120, y: 160 } }],
      viewport: { x: 8, y: 9, zoom: 0.6 },
    });
    expect(normalizeDatabaseDocument(bridge.working.get()).nodes[0]?.position).toEqual({
      x: 120,
      y: 160,
    });
    expect(bridge.context.document?.markDirty).toHaveBeenLastCalledWith(false);
  });

  it('reads the fitted live viewport before the deferred move-end event without changing source fields', async () => {
    const source = design();
    useDatabaseErStore.getState().setDocument('file', source);
    const bridge = host(source);
    render(<ERCanvasRenderer context={bridge.context} />);
    await waitFor(() => expect(canvas.props?.nodes as unknown[]).toHaveLength(1));
    let liveViewport = { x: 0, y: 0, zoom: 1 };
    const fitted = { x: 31.5, y: -92, zoom: 0.88 };
    const instance = {
      setViewport: vi.fn(async (next: typeof liveViewport) => {
        liveViewport = next;
        return true;
      }),
      fitView: vi.fn(async () => {
        liveViewport = fitted;
        (canvas.props?.onMove as (event: null, viewport: typeof fitted) => void)(null, fitted);
        // The installed SDK resolves fitView before its deferred onMoveEnd callback.
        return true;
      }),
      toObject: () => ({ viewport: liveViewport }),
    };
    act(() => (canvas.props?.onInit as (instance: unknown) => void)(instance));
    await waitFor(() => expect(instance.setViewport).toHaveBeenCalled());
    await act(async () => (canvas.tools?.onFit as () => void)());
    expect(instance.fitView).toHaveBeenCalledOnce();
    expect(useDatabaseErStore.getState().documentsByFileId.file?.viewport).toEqual(source.viewport);
    bridge.execute.mockClear();
    const snapshot = bridge.working.get();
    expect(normalizeDatabaseDocument(snapshot).viewport).toEqual(fitted);
    expect(bridge.execute).not.toHaveBeenCalled();
    expect(normalizeDatabaseDocument(snapshot).nodes[0]?.data).toEqual(source.nodes[0]?.data);
    await act(async () => {
      await bridge.save();
    });
    const saved = bridge.execute.mock.calls.find(
      ([name]) => name === 'locode.database.persistTableDesign',
    );
    expect((saved![1] as { document: DatabaseERDocument }).document.viewport).toEqual(fitted);
    expect(
      serializeDesignDocument((saved![1] as { document: DatabaseERDocument }).document),
    ).toEqual(snapshot);
  });

  it('reads pending canvas positions with the same payload as save, without writing', async () => {
    const source = design();
    useDatabaseErStore.getState().setDocument('file', source);
    const bridge = host(source);
    render(<ERCanvasRenderer context={bridge.context} />);
    await waitFor(() => expect(canvas.props?.nodes as unknown[]).toHaveLength(1));
    act(() => {
      (canvas.props?.onNodesChange as (changes: unknown[]) => void)([
        { id: 'users', type: 'position', position: { x: 333, y: 444 }, dragging: true },
      ]);
    });
    bridge.execute.mockClear();
    const content = bridge.working.get();
    const normalized = normalizeDatabaseDocument(content);
    expect(normalized.nodes[0]?.position).toEqual({ x: 333, y: 444 });
    expect(bridge.execute).not.toHaveBeenCalled();
    await act(async () => {
      await bridge.save();
    });
    const saved = bridge.execute.mock.calls.find(
      ([command]) => command === 'locode.database.persistTableDesign',
    );
    expect(saved).toBeDefined();
    expect(
      serializeDesignDocument((saved![1] as { document: DatabaseERDocument }).document),
    ).toEqual(content);
  });

  it('keeps imported and history viewports before the canvas applies them, then reads later moves', async () => {
    const source = design();
    useDatabaseErStore.getState().setDocument('file', source);
    const bridge = host(source);
    render(<ERCanvasRenderer context={bridge.context} />);
    await waitFor(() => expect(canvas.props?.nodes as unknown[]).toHaveLength(1));
    let liveViewport = { x: 0, y: 0, zoom: 1 };
    const instance = {
      setViewport: vi.fn(async (next: typeof liveViewport) => {
        liveViewport = next;
        return true;
      }),
      toObject: () => ({ viewport: liveViewport }),
    };
    act(() => (canvas.props?.onInit as (instance: unknown) => void)(instance));
    await waitFor(() => expect(instance.setViewport).toHaveBeenCalled());
    const importedViewport = { x: 55, y: -123, zoom: 0.67 };
    let immediate: object | string | undefined;
    bridge.execute.mockClear();
    await act(async () => {
      bridge.working.replace(serializeDesignDocument({ ...source, viewport: importedViewport }));
      expect(normalizeDatabaseDocument(bridge.working.get()).viewport).toEqual(importedViewport);
      await bridge.save();
      immediate = bridge.working.get();
    });
    expect(normalizeDatabaseDocument(immediate).viewport).toEqual(importedViewport);
    act(() => {
      bridge.undo();
      immediate = bridge.working.get();
    });
    expect(normalizeDatabaseDocument(immediate).viewport).toEqual(source.viewport);
    act(() => {
      bridge.redo();
      immediate = bridge.working.get();
    });
    expect(normalizeDatabaseDocument(immediate).viewport).toEqual(importedViewport);
    const movedViewport = { x: 71, y: -142, zoom: 0.48 };
    act(() => {
      liveViewport = movedViewport;
      (canvas.props?.onMove as (event: null, viewport: typeof movedViewport) => void)(
        null,
        movedViewport,
      );
      immediate = bridge.working.get();
    });
    expect(normalizeDatabaseDocument(immediate).viewport).toEqual(movedViewport);
    expect(normalizeDatabaseDocument(immediate).nodes[0]?.data).toEqual(source.nodes[0]?.data);
    expect(bridge.execute).toHaveBeenCalledOnce();
    expect(bridge.execute).toHaveBeenCalledWith(
      'locode.database.persistTableDesign',
      expect.objectContaining({
        document: expect.objectContaining({ viewport: importedViewport }),
      }),
    );
  });

  it('imports without saving, retains target identity, and keeps undo after host content echoes', async () => {
    const source = design();
    useDatabaseErStore.getState().setDocument('file', source);
    const bridge = host(source);
    const view = render(<ERCanvasRenderer context={bridge.context} />);
    await waitFor(() => expect(canvas.props?.nodes as unknown[]).toHaveLength(1));
    const original = bridge.working.get();
    const imported = serializeDesignDocument({
      ...source,
      nodes: source.nodes.map((node) => ({ ...node, position: { x: 700, y: 800 } })),
    });
    bridge.execute.mockClear();
    let immediateContent: object | string | undefined;
    act(() => {
      bridge.working.replace(imported);
      immediateContent = bridge.working.get();
    });
    expect(normalizeDatabaseDocument(immediateContent).nodes[0]?.position).toEqual({
      x: 700,
      y: 800,
    });
    expect(bridge.context.document?.markDirty).toHaveBeenCalledWith(true);
    expect(
      bridge.execute.mock.calls.some(([command]) => /persist|publish|save/i.test(command)),
    ).toBe(false);
    expect(useDatabaseErStore.getState().documentsByFileId.file).toMatchObject({
      docId: 'doc-file',
      localRevision: 7,
      protectionScope: 'working-test',
    });
    const echoed = bridge.context.document?.replaceDocument as ReturnType<typeof vi.fn>;
    view.rerender(
      <ERCanvasRenderer context={{ ...bridge.context, content: echoed.mock.calls.at(-1)![0] }} />,
    );
    await waitFor(() =>
      expect(bridge.context.document?.reportUndoRedoState).toHaveBeenLastCalledWith({
        canUndo: true,
        canRedo: false,
      }),
    );
    const workingBeforeLocale = bridge.working.get();
    const storedBeforeLocale = useDatabaseErStore.getState().documentsByFileId.file;
    const canvasElement = view.container.querySelector('[data-testid="er-canvas"]');
    bridge.execute.mockClear();
    (bridge.context.document!.markDirty as ReturnType<typeof vi.fn>).mockClear();
    await act(async () => {
      await i18n.changeLanguage('en-US');
    });
    expect(view.container.querySelector('[data-testid="er-canvas"]')).toBe(canvasElement);
    expect(bridge.working.get()).toEqual(workingBeforeLocale);
    expect(useDatabaseErStore.getState().documentsByFileId.file).toBe(storedBeforeLocale);
    expect(bridge.execute).not.toHaveBeenCalled();
    expect(bridge.context.document!.markDirty).not.toHaveBeenCalled();
    await act(async () => {
      await i18n.changeLanguage('zh-CN');
    });
    act(() => bridge.undo());
    expect(bridge.working.get()).toEqual(original);
    act(() => bridge.redo());
    expect(normalizeDatabaseDocument(bridge.working.get()).nodes[0]?.position).toEqual({
      x: 700,
      y: 800,
    });
  });

  it('unregisters stale handlers and restores imported undo from the host when switching tabs', async () => {
    const source = design();
    useDatabaseErStore.getState().setDocument('file', source);
    const snapshots = new Map<string, HistorySnapshot>();
    const first = host(source, snapshots);
    const view = render(<ERCanvasRenderer context={first.context} />);
    await waitFor(() => expect(canvas.props?.nodes as unknown[]).toHaveLength(1));
    const original = first.working.get();
    act(() =>
      first.working.replace(
        serializeDesignDocument({ ...source, groups: [{ id: 'new', name: '导入分组', order: 0 }] }),
      ),
    );
    const stale = first.working;
    const other = design('other');
    useDatabaseErStore.getState().setDocument('other', other);
    const second = host(other, snapshots);
    view.rerender(<ERCanvasRenderer context={second.context} />);
    expect(() => stale.replace(serializeDesignDocument(source))).toThrow('已切换');
    expect(normalizeDatabaseDocument(second.working.get()).name).toBe('other');
    await waitFor(() =>
      expect(second.context.document?.reportUndoRedoState).toHaveBeenLastCalledWith({
        canUndo: false,
        canRedo: false,
      }),
    );
    const current = useDatabaseErStore.getState().documentsByFileId.file!;
    const restored = host(current, snapshots);
    view.rerender(<ERCanvasRenderer context={restored.context} />);
    await waitFor(() =>
      expect(restored.context.document?.reportUndoRedoState).toHaveBeenLastCalledWith({
        canUndo: true,
        canRedo: false,
      }),
    );
    act(() => restored.undo());
    expect(restored.working.get()).toEqual(original);
  });

  it('blocks readonly and workspace maintenance replacements without touching the document', async () => {
    const source = design();
    useDatabaseErStore.getState().setDocument('file', source);
    const bridge = host(source);
    bridge.context.surface.readOnly = true;
    const view = render(<ERCanvasRenderer context={bridge.context} />);
    await waitFor(() => expect(canvas.props?.nodes as unknown[]).toHaveLength(1));
    const before = bridge.working.get();
    expect(() => bridge.working.replace(before)).toThrow('只读');
    expect(bridge.context.document?.replaceDocument).not.toHaveBeenCalled();
    view.rerender(
      <ERCanvasRenderer context={{ ...bridge.context, surface: { readOnly: false } }} />,
    );
    localStorage.setItem(
      'locode-maintenance:working-test:repair',
      JSON.stringify({ id: 'repair', files: ['file'] }),
    );
    expect(() => bridge.working.replace(before)).toThrow('核对目录');
    expect(bridge.working.get()).toEqual(before);
    expect(bridge.context.document?.replaceDocument).not.toHaveBeenCalled();
  });

  it('rejects import while the current design save is in flight', async () => {
    const source = design();
    useDatabaseErStore.getState().setDocument('file', source);
    const bridge = host(source);
    let finishSave!: () => void;
    bridge.execute.mockImplementation((command: string) =>
      command === 'locode.database.persistTableDesign'
        ? new Promise<void>((resolve) => {
            finishSave = resolve;
          })
        : undefined,
    );
    render(<ERCanvasRenderer context={bridge.context} />);
    await waitFor(() => expect(canvas.props?.nodes as unknown[]).toHaveLength(1));
    const original = bridge.working.get();
    let saving: void | Promise<void>;
    act(() => {
      saving = bridge.save();
    });
    expect(() => bridge.working.replace(original)).toThrow('正在保存');
    expect(bridge.working.get()).toEqual(original);
    await act(async () => {
      finishSave();
      await saving;
    });
  });
});
