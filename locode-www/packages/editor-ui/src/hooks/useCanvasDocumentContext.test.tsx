import React from 'react';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useCanvasDocumentContext } from './useCanvasDocumentContext';
import { JsonDocumentEditor } from '../ui/JsonDocumentEditor';

type DirtyListener = (dirty: boolean) => void;
type UndoRedoListener = (state: { canUndo: boolean; canRedo: boolean }) => void;

// Mirrors the ontology plugin: the canvas renderer edits through
// useJsonDocumentSession, and toggling busy flips readOnlyReason which
// re-runs the undo/redo effect ("校验已保存草稿" does exactly this).
function Harness({
  content,
  busy,
  onDirtyChange,
  onUndoRedoStateChange,
}: {
  content: object;
  busy: boolean;
  onDirtyChange: DirtyListener;
  onUndoRedoStateChange: UndoRedoListener;
}) {
  const { context, dispatch } = useCanvasDocumentContext({
    fileId: 'file',
    docType: 'ontology',
    onDirtyChange,
    onUndoRedoStateChange,
  });
  return (
    <>
      <JsonDocumentEditor
        content={content}
        document={context}
        readOnlyReason={busy ? '正在核对后台草稿' : undefined}
      />
      <button
        onClick={async () => {
          await dispatch.save();
          const persisted = context.getDocument!()!;
          dispatch.notifySaved(persisted, persisted);
        }}
      >
        保存
      </button>
    </>
  );
}

function edit(value: string) {
  fireEvent.change(screen.getByRole('textbox'), { target: { value } });
}

describe('useCanvasDocumentContext dirty dispatch', () => {
  it('dispatches onDirtyChange per edit intent and stays silent on repeats', () => {
    const onDirtyChange = vi.fn<Parameters<DirtyListener>>();
    render(
      <Harness
        content={{ name: 'A' }}
        busy={false}
        onDirtyChange={onDirtyChange}
        onUndoRedoStateChange={() => {}}
      />,
    );
    expect(onDirtyChange).not.toHaveBeenCalled();

    edit('{"name":"A2"}');
    expect(onDirtyChange).toHaveBeenCalledTimes(1);
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    // Further edits keep the same intent value; no re-dispatch.
    edit('{"name":"A3"}');
    expect(onDirtyChange).toHaveBeenCalledTimes(1);
  });

  it('keeps a saved document clean when the renderer later reports undo/redo state', async () => {
    // Regression for the "保存后再点校验已保存草稿，文档又变为待保存" loop:
    // the busy toggle re-runs the renderer's undo/redo effect, whose
    // reportUndoRedoState fires provider.notify(). The old subscription
    // re-broadcast the stale provider-side dirty mirror (true) with it.
    const onDirtyChange = vi.fn<Parameters<DirtyListener>>();
    const app = render(
      <Harness
        content={{ name: 'A' }}
        busy={false}
        onDirtyChange={onDirtyChange}
        onUndoRedoStateChange={() => {}}
      />,
    );
    edit('{"name":"A2"}');
    expect(onDirtyChange).toHaveBeenCalledTimes(1);

    // Host saves (persistFileTab acknowledges on its side) and then notifies
    // the renderer with the actual persisted body to clear the mirror.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '保存' }));
    });

    // Clicking "校验已保存草稿" flips busy → readOnlyReason → the renderer's
    // undo/redo effect re-runs and reports {canUndo:false}. The state
    // subscription must not turn this into a dirty event.
    app.rerender(
      <Harness
        content={{ name: 'A2' }}
        busy
        onDirtyChange={onDirtyChange}
        onUndoRedoStateChange={() => {}}
      />,
    );
    expect(onDirtyChange).toHaveBeenCalledTimes(1);

    // And back — canUndo flips to true again, still no dirty event.
    app.rerender(
      <Harness
        content={{ name: 'A2' }}
        busy={false}
        onDirtyChange={onDirtyChange}
        onUndoRedoStateChange={() => {}}
      />,
    );
    expect(onDirtyChange).toHaveBeenCalledTimes(1);
  });

  it('re-flags dirtiness for a genuine edit after a save', async () => {
    // Without clearing the mirror after a save, markDirty(true) hits the
    // same-value guard and the host never hears about the next edit.
    const onDirtyChange = vi.fn<Parameters<DirtyListener>>();
    render(
      <Harness
        content={{ name: 'A' }}
        busy={false}
        onDirtyChange={onDirtyChange}
        onUndoRedoStateChange={() => {}}
      />,
    );
    edit('{"name":"A2"}');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '保存' }));
    });
    edit('{"name":"A3"}');
    expect(onDirtyChange).toHaveBeenCalledTimes(2);
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  it('forwards undo/redo availability through the state subscription', () => {
    const onUndoRedoStateChange = vi.fn<Parameters<UndoRedoListener>>();
    render(
      <Harness
        content={{ name: 'A' }}
        busy={false}
        onDirtyChange={() => {}}
        onUndoRedoStateChange={onUndoRedoStateChange}
      />,
    );
    edit('{"name":"A2"}');
    const states = onUndoRedoStateChange.mock.calls.map((call) => call[0]);
    expect(states.some((state) => state.canUndo === true)).toBe(true);
  });
});

describe('useCanvasDocumentContext document isolation', () => {
  it('keeps newer working edits dirty when an earlier save is acknowledged', async () => {
    const onDirtyChange = vi.fn();
    const onSchemaChange = vi.fn();
    const hook = renderHook(() =>
      useCanvasDocumentContext({
        fileId: 'file',
        docType: 'ontology',
        onDirtyChange,
        onSchemaChange,
        onUndoRedoStateChange: () => {},
      }),
    );
    act(() => {
      hook.result.current.context.replaceDocument?.({ name: 'submitted' });
      hook.result.current.context.markDirty(true);
    });
    await act(() => hook.result.current.dispatch.save());
    expect(hook.result.current.provider.getState().isDirty).toBe(true);
    act(() => {
      hook.result.current.context.replaceDocument?.({ name: 'newer' });
      hook.result.current.dispatch.notifySaved({ name: 'submitted' }, { name: 'newer' });
    });
    expect(hook.result.current.provider.getDocument()).toEqual({ name: 'newer' });
    expect(hook.result.current.provider.getState().isDirty).toBe(true);
    expect(onDirtyChange).toHaveBeenCalledTimes(1);
    expect(onSchemaChange).toHaveBeenLastCalledWith({ name: 'newer' });
    act(() => hook.result.current.dispatch.notifySaved({ name: 'newer' }, { name: 'newer' }));
    expect(hook.result.current.provider.getState().isDirty).toBe(false);
    act(() => hook.result.current.context.markDirty(true));
    expect(onDirtyChange).toHaveBeenCalledTimes(2);
  });

  it('reports the first edit after switching from another dirty file', () => {
    const onDirtyChange = vi.fn();
    const hook = renderHook(
      ({ fileId }) =>
        useCanvasDocumentContext({
          fileId,
          docType: 'ontology',
          onDirtyChange,
          onUndoRedoStateChange: () => {},
        }),
      { initialProps: { fileId: 'first' } },
    );
    act(() => hook.result.current.context.markDirty(true));
    expect(onDirtyChange).toHaveBeenCalledTimes(1);
    hook.rerender({ fileId: 'second' });
    // JSON renderers do not issue a redundant clean notification on mount.
    act(() => hook.result.current.context.markDirty(true));
    expect(onDirtyChange).toHaveBeenCalledTimes(2);
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  it('re-arms edit notifications when the host adopts an external document on the same file', () => {
    const onDirtyChange = vi.fn();
    const hook = renderHook(() =>
      useCanvasDocumentContext({
        fileId: 'file',
        docType: 'ontology',
        onDirtyChange,
        onUndoRedoStateChange: () => {},
      }),
    );
    act(() => hook.result.current.context.markDirty(true));
    act(() => {
      hook.result.current.context.replaceDocument?.({ name: 'remote' });
      hook.result.current.context.markClean?.();
    });
    // Adopting remote content has already cleaned the host session.
    expect(onDirtyChange).toHaveBeenCalledTimes(1);
    expect(hook.result.current.provider.getState().isDirty).toBe(false);
    act(() => hook.result.current.context.markDirty(true));
    expect(onDirtyChange).toHaveBeenCalledTimes(2);
  });

  it('does not reset the next file dirty intent when an earlier file save completes late', async () => {
    const onDirtyChange = vi.fn();
    let finishSave!: () => void;
    const hook = renderHook(
      ({ fileId }) =>
        useCanvasDocumentContext({
          fileId,
          docType: 'ontology',
          onDirtyChange,
          onUndoRedoStateChange: () => {},
        }),
      { initialProps: { fileId: 'first' } },
    );
    hook.result.current.context.onSaveRequest(
      () =>
        new Promise<void>((resolve) => {
          finishSave = resolve;
        }),
    );
    act(() => hook.result.current.context.markDirty(true));
    const pendingSave = hook.result.current.dispatch.save();
    hook.rerender({ fileId: 'second' });
    act(() => hook.result.current.context.markDirty(true));
    await act(async () => {
      finishSave();
      await pendingSave;
    });
    act(() => hook.result.current.context.markDirty(true));
    expect(hook.result.current.provider.getState().isDirty).toBe(true);
    expect(onDirtyChange).toHaveBeenCalledTimes(2);
  });
});
