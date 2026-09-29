import { describe, expect, it, vi } from 'vitest';
import { RendererDocumentProvider } from './renderer-document-provider';

describe('RendererDocumentProvider', () => {
  it('waits for all async save callbacks before resolving', async () => {
    const provider = new RendererDocumentProvider({
      fileId: 'renderer-1',
      fileType: 'api',
    });
    const calls: string[] = [];
    let resolveFirst: (() => void) | undefined;
    const firstSave = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    const firstCallback = vi.fn(() =>
      firstSave.then(() => {
        calls.push('first');
      }),
    );
    const secondCallback = vi.fn(() => {
      calls.push('second');
    });

    provider.onSaveRequest(firstCallback);
    provider.onSaveRequest(secondCallback);

    let resolved = false;
    const savePromise = provider.save().then(() => {
      resolved = true;
    });

    await Promise.resolve();
    expect(firstCallback).toHaveBeenCalledTimes(1);
    expect(secondCallback).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(['second']);
    expect(resolved).toBe(false);

    resolveFirst?.();
    await savePromise;

    expect(calls).toEqual(['second', 'first']);
    expect(resolved).toBe(true);
  });

  it('markDirty broadcasts only on value change', () => {
    const provider = new RendererDocumentProvider({ fileId: 'r', fileType: 'api' });
    const listener = vi.fn();
    provider.subscribe(listener);

    provider.markDirty(true);
    expect(provider.getState().isDirty).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    // Same-value call stays silent (the guard).
    provider.markDirty(true);
    expect(listener).toHaveBeenCalledTimes(1);

    provider.markDirty(false);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(provider.getState().isDirty).toBe(false);
  });

  it('markClean clears the dirty mirror silently and re-arms markDirty', () => {
    const provider = new RendererDocumentProvider({ fileId: 'r', fileType: 'api' });
    const listener = vi.fn();
    provider.subscribe(listener);

    provider.markDirty(true);
    expect(listener).toHaveBeenCalledTimes(1);

    // The host acknowledged the save; clearing must not broadcast.
    provider.markClean();
    expect(provider.getState().isDirty).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);

    // Without markClean the same-value guard would swallow this and the host
    // would never hear about the next genuine edit.
    provider.markDirty(true);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(provider.getState().isDirty).toBe(true);
  });

  it('markClean keeps an unrelated reportUndoRedoState notify from carrying dirty', () => {
    const provider = new RendererDocumentProvider({ fileId: 'r', fileType: 'api' });
    provider.markDirty(true);
    provider.markClean();

    // The scenario behind the "saved file flips back to unsaved" loop: an
    // undo/redo report fires notify() with a stale-looking mirror.
    provider.reportUndoRedoState({ canUndo: false, canRedo: false });
    expect(provider.getState()).toMatchObject({ isDirty: false, canUndo: false, canRedo: false });
  });
});
