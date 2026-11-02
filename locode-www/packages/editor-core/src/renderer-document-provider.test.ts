import { describe, expect, it, vi } from 'vitest';
import { RendererDocumentProvider } from './renderer-document-provider';

describe('RendererDocumentProvider', () => {
  it('keeps unsaved content on flush failure and acknowledges only the actual saved body', async () => {
    const provider = new RendererDocumentProvider({ fileId: 'A', docType: 'api' });
    const saved = vi.fn();
    provider.onDidSave(saved);
    const flush = vi.fn(() => {
      throw new Error('flush failed');
    });
    const unsubscribe = provider.onSaveRequest(flush);
    provider.replaceDocument({ name: 'local' });
    provider.markDirty(true);
    await expect(provider.save()).rejects.toThrow('flush failed');
    expect(provider.getState().isDirty).toBe(true);
    expect(saved).not.toHaveBeenCalled();
    unsubscribe();
    await provider.save();
    expect(provider.getState().isDirty).toBe(true);
    provider.notifySaved({ name: 'local' });
    expect(provider.getState().isDirty).toBe(false);
    expect(saved).toHaveBeenCalledWith({ name: 'local' });
    provider.replaceDocument({ name: 'new edit' });
    provider.markDirty(true);
    provider.notifySaved({ name: 'local' });
    expect(provider.getDocument()).toEqual({ name: 'new edit' });
    expect(provider.getState().isDirty).toBe(true);
  });

  it('reads and replaces through the current renderer without invoking save, and retires stale callbacks', () => {
    const provider = new RendererDocumentProvider({ fileId: 'A', docType: 'api' });
    const save = vi.fn();
    provider.onSaveRequest(save);
    const first = { get: () => ({ id: 'old' }), replace: vi.fn() };
    const unsubscribeFirst = provider.registerWorkingDocumentHandlers(first);
    const second = { get: () => ({ id: 'live', unsaved: true }), replace: vi.fn() };
    const unsubscribeSecond = provider.registerWorkingDocumentHandlers(second);
    unsubscribeFirst();
    expect(provider.getWorkingDocument()).toEqual({ id: 'live', unsaved: true });
    provider.replaceWorkingDocument({ id: 'replacement' });
    expect(second.replace).toHaveBeenCalledWith({ id: 'replacement' });
    expect(first.replace).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    unsubscribeSecond();
    expect(() => provider.replaceWorkingDocument({})).toThrow('尚未提供正文替换');
  });
  it('waits for all async save callbacks before resolving', async () => {
    const provider = new RendererDocumentProvider({
      fileId: 'renderer-1',
      docType: 'api',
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
    const provider = new RendererDocumentProvider({ fileId: 'r', docType: 'api' });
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
    const provider = new RendererDocumentProvider({ fileId: 'r', docType: 'api' });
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
    const provider = new RendererDocumentProvider({ fileId: 'r', docType: 'api' });
    provider.markDirty(true);
    provider.markClean();

    // The scenario behind the "saved file flips back to unsaved" loop: an
    // undo/redo report fires notify() with a stale-looking mirror.
    provider.reportUndoRedoState({ canUndo: false, canRedo: false });
    expect(provider.getState()).toMatchObject({ isDirty: false, canUndo: false, canRedo: false });
  });
});
