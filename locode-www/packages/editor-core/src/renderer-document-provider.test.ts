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
});
