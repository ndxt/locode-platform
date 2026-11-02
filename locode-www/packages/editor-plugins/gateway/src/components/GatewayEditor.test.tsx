import { GatewayHistoryStore } from '../hooks/useGatewayHistory';
import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GatewayHostAdapter } from '../gateway-host-adapter';
import { GatewayEditor } from './GatewayEditor';
import { RendererDocumentProvider } from '@shenbi/editor-core';
import { i18n } from '@shenbi/i18n';

const gatewayCanvasSpy = vi.fn();

vi.mock('./GatewayCanvas', () => ({
  GatewayCanvas: (props: unknown) => {
    gatewayCanvasSpy(props);
    return <div data-testid="gateway-canvas" />;
  },
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function createHostAdapter(overrides?: Partial<GatewayHostAdapter>): GatewayHostAdapter {
  return {
    fileId: 'api-1',
    fileName: 'Billing API',
    loadDocument: vi.fn(async () => ({
      id: 'api-1',
      name: 'Billing API',
      type: 'api-gateway',
      nodes: [],
      edges: [],
    })),
    saveDocument: vi.fn(async () => undefined),
    notifyError: vi.fn(),
    ...overrides,
  };
}

describe('GatewayEditor', () => {
  const initialDocument = {
    id: 'api-1',
    name: 'Billing API',
    type: 'api-gateway' as const,
    nodes: [],
    edges: [],
  };

  it('uses the host saved state when returning after a save completed in another tab', async () => {
    const fileId = 'api-save-while-inactive';
    const historyStore = new GatewayHistoryStore(() => new Set([fileId]));
    const hostAdapter = createHostAdapter({ fileId });
    const provider = new RendererDocumentProvider({ fileId, docType: 'api' });
    const app = render(
      <GatewayEditor
        documentSchema={initialDocument}
        historyStore={historyStore}
        hostAdapter={hostAdapter}
        documentContext={provider}
        isDirty={false}
      />,
    );
    await waitFor(() => expect(provider.getWorkingDocument()).toMatchObject({ nodes: [] }));
    await act(async () =>
      provider.replaceWorkingDocument({
        ...(provider.getWorkingDocument() as object),
        params: { savedWhileInactive: true },
      }),
    );
    await act(async () => provider.save());
    const saved = structuredClone(provider.getDocument()!);
    expect(provider.getState().isDirty).toBe(true);
    app.unmount();
    const resumed = new RendererDocumentProvider({ fileId, docType: 'api', initialContent: saved });
    const markDirty = vi.spyOn(resumed, 'markDirty');
    render(
      <GatewayEditor
        documentSchema={saved as typeof initialDocument}
        historyStore={historyStore}
        hostAdapter={hostAdapter}
        documentContext={resumed}
        isDirty={false}
      />,
    );
    await waitFor(() =>
      expect(resumed.getWorkingDocument()).toMatchObject({ params: { savedWhileInactive: true } }),
    );
    expect(resumed.getState().isDirty).toBe(false);
    expect(markDirty.mock.calls.some(([dirty]) => dirty)).toBe(false);
    expect(resumed.getState().canUndo).toBe(true);
    act(() => resumed.undo());
    expect(resumed.getState().isDirty).toBe(true);
    act(() => resumed.redo());
    expect(resumed.getState().isDirty).toBe(false);
  });

  it('replaces through the live document bridge as an unsaved undoable edit, then saves explicitly', async () => {
    const provider = new RendererDocumentProvider({ fileId: 'api-version-host', docType: 'api' });
    const onSave = vi.fn();
    const adapter = createHostAdapter({ fileId: 'api-version-host' });
    render(
      <GatewayEditor
        hostAdapter={adapter}
        documentSchema={initialDocument}
        documentContext={provider}
        onSave={onSave}
      />,
    );
    await waitFor(() => expect(provider.getWorkingDocument()).toMatchObject({ nodes: [] }));
    const replacement = {
      ...(provider.getWorkingDocument() as object),
      id: 'api-1',
      name: 'Billing API',
      type: 'api-gateway',
      nodes: [
        {
          id: 'history-node',
          kind: 'script',
          label: 'Historical script',
          position: { x: 10, y: 20 },
          config: { script: 'return "history";' },
        },
      ],
      edges: [],
    };
    await act(async () => provider.replaceWorkingDocument(replacement));
    await waitFor(() => {
      expect(provider.getWorkingDocument()).toMatchObject({ nodes: [{ id: 'history-node' }] });
      expect(provider.getState()).toMatchObject({ isDirty: true, canUndo: true });
    });
    expect(onSave).not.toHaveBeenCalled();
    expect(adapter.saveDocument).not.toHaveBeenCalled();
    const workingDocument = provider.getWorkingDocument();
    const canvasElement = screen.getByTestId('gateway-canvas');
    await act(async () => {
      await i18n.changeLanguage('en-US');
    });
    expect(provider.getWorkingDocument()).toEqual(workingDocument);
    expect(provider.getState()).toMatchObject({ isDirty: true, canUndo: true });
    expect(screen.getByTestId('gateway-canvas')).toBe(canvasElement);
    expect(adapter.saveDocument).not.toHaveBeenCalled();
    await act(async () => {
      await i18n.changeLanguage('zh-CN');
    });
    expect(provider.getWorkingDocument()).toEqual(workingDocument);
    expect(provider.getState()).toMatchObject({ isDirty: true, canUndo: true });
    await act(async () => provider.undo());
    await waitFor(() => expect(provider.getWorkingDocument()).toMatchObject({ nodes: [] }));
    expect(provider.getDocument()).toMatchObject({ nodes: [] });
    expect(provider.getState()).toMatchObject({ isDirty: false, canRedo: true });
    await act(async () => provider.redo());
    await waitFor(() => expect(provider.getState().isDirty).toBe(true));
    expect(provider.getDocument()).toMatchObject({ nodes: [{ id: 'history-node' }] });
    await act(async () => provider.save());
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ nodes: [expect.objectContaining({ id: 'history-node' })] }),
    );
    expect(provider.getState().isDirty).toBe(true);
    const savedDocument = structuredClone(provider.getDocument()!);
    act(() => provider.notifySaved(savedDocument));
    await waitFor(() => expect(provider.getState().isDirty).toBe(false));
    await act(async () =>
      provider.replaceWorkingDocument({
        ...(savedDocument as object),
        params: { changedAfterSave: true },
      }),
    );
    act(() => provider.notifySaved(savedDocument));
    expect(provider.getState().isDirty).toBe(true);
    expect(provider.getWorkingDocument()).toMatchObject({ params: { changedAfterSave: true } });
  });

  it('does not auto-save gateway documents after canvas edits', async () => {
    gatewayCanvasSpy.mockClear();
    const saveDocument = vi.fn(async () => undefined);
    const hostAdapter = createHostAdapter({ saveDocument });

    render(<GatewayEditor hostAdapter={hostAdapter} documentSchema={initialDocument} />);

    await waitFor(() => {
      expect(gatewayCanvasSpy).toHaveBeenCalled();
    });

    const latestProps = gatewayCanvasSpy.mock.calls.at(-1)?.[0] as {
      onDocumentChange?: (document: Record<string, unknown>) => void;
    };
    expect(latestProps.onDocumentChange).toBeTypeOf('function');

    latestProps.onDocumentChange?.({
      id: 'api-1',
      name: 'Billing API',
      type: 'api-gateway',
      nodes: [
        {
          id: 'start-1',
          kind: 'start',
          label: '开始',
          position: { x: 120, y: 200 },
          config: {},
        },
      ],
      edges: [],
      viewport: { x: 10, y: 20, zoom: 1.1 },
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(saveDocument).not.toHaveBeenCalled();
  });

  it('does not reset the canvas document when hostAdapter identity changes for the same file', async () => {
    gatewayCanvasSpy.mockClear();
    const firstAdapter = createHostAdapter();
    const { rerender } = render(
      <GatewayEditor hostAdapter={firstAdapter} documentSchema={initialDocument} />,
    );
    expect(screen.getAllByTestId('gateway-canvas').length).toBeGreaterThan(0);

    const secondAdapter = createHostAdapter({
      loadDocument: vi.fn(async () => ({
        id: 'api-1',
        name: 'Billing API',
        type: 'api-gateway',
        nodes: [],
        edges: [],
      })),
    });

    const resetBeforeRerender = gatewayCanvasSpy.mock.calls.length;
    rerender(<GatewayEditor hostAdapter={secondAdapter} documentSchema={initialDocument} />);
    expect(gatewayCanvasSpy.mock.calls.length).toBeGreaterThanOrEqual(resetBeforeRerender);
    expect(secondAdapter.loadDocument).not.toHaveBeenCalled();
  });

  it('replaces the working document when the host points at a different file', async () => {
    gatewayCanvasSpy.mockClear();
    const firstAdapter = createHostAdapter();
    const replaceDocument = vi.fn();
    const documentContext = {
      markDirty: vi.fn(),
      replaceDocument,
      syncSchema: replaceDocument,
      reportUndoRedoState: vi.fn(),
      onSaveRequest: vi.fn(() => () => undefined),
      onUndoRequest: vi.fn(() => () => undefined),
      onRedoRequest: vi.fn(() => () => undefined),
    };
    const { rerender } = render(
      <GatewayEditor
        hostAdapter={firstAdapter}
        documentSchema={initialDocument}
        documentContext={documentContext}
      />,
    );

    const secondDocument = {
      id: 'api-2',
      name: 'Orders API',
      type: 'api-gateway' as const,
      nodes: [] as typeof initialDocument.nodes,
      edges: [] as typeof initialDocument.edges,
    };

    const secondAdapter = createHostAdapter({
      fileId: 'api-2',
      fileName: 'Orders API',
      loadDocument: vi.fn(async () => secondDocument),
    });

    rerender(
      <GatewayEditor
        hostAdapter={secondAdapter}
        documentSchema={secondDocument}
        documentContext={documentContext}
      />,
    );

    // After switching files, markDirty(false) should be called via
    // the history.isDirty useEffect because history.reset clears dirty state.
    await waitFor(() => {
      expect(documentContext.markDirty).toHaveBeenCalledWith(false);
    });
  });

  it('does not auto-save pending edits when switching tabs', async () => {
    gatewayCanvasSpy.mockClear();
    const firstSaveDocument = vi.fn(async () => undefined);
    const firstAdapter = createHostAdapter({ saveDocument: firstSaveDocument });
    const { rerender } = render(
      <GatewayEditor hostAdapter={firstAdapter} documentSchema={initialDocument} />,
    );

    await act(async () => {
      await Promise.resolve();
    });

    let latestProps = gatewayCanvasSpy.mock.calls.at(-1)?.[0] as {
      onDocumentChange?: (document: Record<string, unknown>) => void;
    };
    latestProps.onDocumentChange?.({
      id: 'api-1',
      name: 'Billing API',
      type: 'api-gateway',
      nodes: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
    });

    const secondAdapter = createHostAdapter({
      fileId: 'api-2',
      fileName: 'Orders API',
      loadDocument: vi.fn(async () => ({
        id: 'api-2',
        name: 'Orders API',
        type: 'api-gateway',
        nodes: [],
        edges: [],
      })),
      saveDocument: vi.fn(async () => undefined),
    });

    rerender(
      <GatewayEditor
        hostAdapter={secondAdapter}
        documentSchema={{
          id: 'api-2',
          name: 'Orders API',
          type: 'api-gateway',
          nodes: [],
          edges: [],
        }}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(firstSaveDocument).not.toHaveBeenCalled();
    expect(secondAdapter.saveDocument).not.toHaveBeenCalled();
  });

  it('preserves unknown document extensions through canvas edits and explicit saves', async () => {
    gatewayCanvasSpy.mockClear();
    const extProps = {
      responses: [{ statusCode: '200', schema: { type: 'object' } }],
      'x-agent': { execution: { effect: 'read' } },
    };
    const annotations = [{ id: 'original', labels: ['retained'], metadata: { owner: 'author' } }];
    const sourceDocument = {
      ...initialDocument,
      extProps,
      annotations,
      viewport: { x: 25, y: 40, zoom: 1.25 },
    };
    const saveDocument = vi.fn(async () => undefined);
    const syncSchema = vi.fn();
    const saveHandlers: Array<() => void> = [];
    const documentContext = {
      markDirty: vi.fn(),
      getDocument: vi.fn(),
      replaceDocument: syncSchema,
      syncSchema,
      reportUndoRedoState: vi.fn(),
      onSaveRequest: vi.fn((handler: () => void) => {
        saveHandlers.push(handler);
        return () => undefined;
      }),
      onUndoRequest: vi.fn(() => () => undefined),
      onRedoRequest: vi.fn(() => () => undefined),
    };

    render(
      <GatewayEditor
        documentSchema={sourceDocument}
        hostAdapter={createHostAdapter({ saveDocument })}
        documentContext={documentContext}
      />,
    );

    await waitFor(() => {
      expect(gatewayCanvasSpy).toHaveBeenCalled();
    });

    // Switch to fake timers AFTER waitFor so polling uses real timers
    vi.useFakeTimers();

    const latestProps = gatewayCanvasSpy.mock.calls.at(-1)?.[0] as {
      onDocumentChange?: (document: Record<string, unknown>) => void;
    };
    latestProps.onDocumentChange?.({
      id: 'api-1',
      name: 'Billing API',
      type: 'api-gateway',
      nodes: [
        {
          id: 'start-1',
          kind: 'start',
          label: '开始',
          position: { x: 120, y: 200 },
          config: {},
        },
      ],
      edges: [],
      viewport: { x: 10, y: 20, zoom: 1.1 },
    });

    // replaceDocument is now deferred to the 180ms commit timer
    await act(async () => {
      vi.advanceTimersByTime(200);
    });

    expect(syncSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'api-1',
        name: 'Billing API',
        type: 'api-gateway',
        meta: expect.objectContaining({
          taskType: 'G',
          routeUrl: '/',
        }),
        nodes: [
          expect.objectContaining({
            id: 'start-1',
            kind: 'start',
            label: '开始',
            position: { x: 120, y: 200 },
            config: expect.objectContaining({
              path: '/',
              httpMethod: 'GET',
            }),
          }),
        ],
        edges: [],
      }),
    );
    expect(syncSchema.mock.calls.at(-1)?.[0]).not.toHaveProperty('viewport');
    expect(syncSchema.mock.calls.at(-1)?.[0].extProps).toEqual(extProps);
    expect(syncSchema.mock.calls.at(-1)?.[0].annotations).toEqual(annotations);
    expect(saveHandlers.length).toBeGreaterThan(0);

    syncSchema.mockClear();
    await act(async () => {
      saveHandlers.at(-1)?.();
      await Promise.resolve();
    });

    expect(syncSchema).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'api-1',
        name: 'Billing API',
        type: 'api-gateway',
        meta: expect.objectContaining({
          taskType: 'G',
          routeUrl: '/',
        }),
        nodes: [
          expect.objectContaining({
            id: 'start-1',
            kind: 'start',
            label: '开始',
            position: { x: 120, y: 200 },
            config: expect.objectContaining({
              path: '/',
              httpMethod: 'GET',
            }),
          }),
        ],
        edges: [],
      }),
    );
    expect(syncSchema.mock.calls.at(-1)?.[0]).not.toHaveProperty('viewport');
    expect(syncSchema.mock.calls.at(-1)?.[0].annotations).toEqual(annotations);
  });

  it('does not register local Ctrl+S handling when host document context is present', async () => {
    gatewayCanvasSpy.mockClear();
    const onSave = vi.fn();
    const replaceDocument = vi.fn();
    const documentContext = {
      markDirty: vi.fn(),
      getDocument: vi.fn(),
      replaceDocument,
      syncSchema: replaceDocument,
      reportUndoRedoState: vi.fn(),
      onSaveRequest: vi.fn(() => () => undefined),
      onUndoRequest: vi.fn(() => () => undefined),
      onRedoRequest: vi.fn(() => () => undefined),
    };

    render(
      <GatewayEditor
        documentSchema={initialDocument}
        hostAdapter={createHostAdapter()}
        documentContext={documentContext}
        onSave={onSave}
      />,
    );

    await waitFor(() => {
      expect(gatewayCanvasSpy).toHaveBeenCalled();
    });

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
    });

    expect(onSave).not.toHaveBeenCalled();
    expect(replaceDocument).not.toHaveBeenCalled();
  });

  it('syncs the latest gateway document to the host immediately after canvas edits', async () => {
    gatewayCanvasSpy.mockClear();
    const replaceDocument = vi.fn();
    const documentContext = {
      markDirty: vi.fn(),
      getDocument: vi.fn(),
      replaceDocument,
      syncSchema: replaceDocument,
      reportUndoRedoState: vi.fn(),
      onSaveRequest: vi.fn(() => () => undefined),
      onUndoRequest: vi.fn(() => () => undefined),
      onRedoRequest: vi.fn(() => () => undefined),
    };

    render(
      <GatewayEditor
        documentSchema={initialDocument}
        hostAdapter={createHostAdapter()}
        documentContext={documentContext}
      />,
    );

    await waitFor(() => {
      expect(gatewayCanvasSpy).toHaveBeenCalled();
    });

    const latestProps = gatewayCanvasSpy.mock.calls.at(-1)?.[0] as {
      onDocumentChange?: (document: Record<string, unknown>) => void;
    };

    latestProps.onDocumentChange?.({
      id: 'api-1',
      name: 'Billing API',
      type: 'api-gateway',
      nodes: [
        {
          id: 'start-1',
          kind: 'start',
          label: '开始',
          position: { x: 120, y: 200 },
          config: {},
        },
      ],
      edges: [],
      viewport: { x: 10, y: 20, zoom: 1.1 },
    });

    expect(replaceDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'api-1',
        name: 'Billing API',
        type: 'api-gateway',
        meta: expect.objectContaining({
          taskType: 'G',
          routeUrl: '/',
        }),
        nodes: [
          expect.objectContaining({
            id: 'start-1',
            kind: 'start',
            label: '开始',
            position: { x: 120, y: 200 },
            config: expect.objectContaining({
              path: '/',
              httpMethod: 'GET',
            }),
          }),
        ],
        edges: [],
      }),
    );
    expect(replaceDocument.mock.calls.at(-1)?.[0]).not.toHaveProperty('viewport');
  });

  it('preserves undo history after switching away from and back to the same gateway tab', async () => {
    const historyStore = new GatewayHistoryStore(() => new Set(['api-1']));
    gatewayCanvasSpy.mockClear();
    const undoHandlers: Array<() => void> = [];
    const documentContext = {
      markDirty: vi.fn(),
      getDocument: vi.fn(),
      replaceDocument: vi.fn(),
      syncSchema: vi.fn(),
      reportUndoRedoState: vi.fn(),
      onSaveRequest: vi.fn(() => () => undefined),
      onUndoRequest: vi.fn((handler: () => void) => {
        undoHandlers.push(handler);
        return () => undefined;
      }),
      onRedoRequest: vi.fn(() => () => undefined),
    };

    const modifiedDocument = {
      id: 'api-1',
      name: 'Billing API',
      type: 'api-gateway' as const,
      nodes: [
        {
          id: 'start-1',
          kind: 'start' as const,
          label: '开始',
          position: { x: 120, y: 200 },
          config: {},
        },
      ],
      edges: [],
      viewport: { x: 10, y: 20, zoom: 1.1 },
    };

    const firstRender = render(
      <GatewayEditor
        historyStore={historyStore}
        documentSchema={initialDocument}
        hostAdapter={createHostAdapter()}
        documentContext={documentContext}
      />,
    );

    await waitFor(() => {
      expect(gatewayCanvasSpy).toHaveBeenCalled();
    });

    let latestProps = gatewayCanvasSpy.mock.calls.at(-1)?.[0] as {
      onDocumentChange?: (document: Record<string, unknown>) => void;
      onInteractionEnd?: () => void;
    };

    latestProps.onDocumentChange?.(modifiedDocument);
    latestProps.onInteractionEnd?.();

    await waitFor(() => {
      expect(documentContext.reportUndoRedoState).toHaveBeenLastCalledWith({
        canUndo: true,
        canRedo: false,
      });
    });

    firstRender.unmount();

    gatewayCanvasSpy.mockClear();
    render(
      <GatewayEditor
        historyStore={historyStore}
        documentSchema={modifiedDocument}
        hostAdapter={createHostAdapter()}
        documentContext={documentContext}
      />,
    );

    await waitFor(() => {
      expect(gatewayCanvasSpy).toHaveBeenCalled();
      expect(documentContext.reportUndoRedoState).toHaveBeenLastCalledWith({
        canUndo: true,
        canRedo: false,
      });
    });

    await act(async () => {
      undoHandlers.at(-1)?.();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(documentContext.reportUndoRedoState).toHaveBeenLastCalledWith({
        canUndo: false,
        canRedo: true,
      });
    });
  });
});
