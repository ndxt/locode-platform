/** @vitest-environment jsdom */
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  invalidateShellRootBootstrap,
  bootstrapShellRoot,
  type ShellRootBootstrapState,
} from './root-bootstrap';

vi.mock('react-dom/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-dom/client')>();
  return { ...actual, createRoot: vi.fn(actual.createRoot) };
});

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe('shell root bootstrap lifecycle', () => {
  let container: HTMLDivElement;
  let state: ShellRootBootstrapState;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.mocked(createRoot).mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    state = { generation: 0 };
  });

  afterEach(async () => {
    await act(async () => state.root?.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it('retains the public root and unsaved state without an entry update replacing the tree', async () => {
    function EditorProbe() {
      const [draft, setDraft] = useState('initial');
      return (
        <>
          <input aria-label="draft" value={draft} readOnly />
          <button onClick={() => setDraft('unsaved draft')}>Edit</button>
        </>
      );
    }

    await act(async () => bootstrapShellRoot(state, container, async () => {}, <EditorProbe />));
    const originalRoot = state.root;
    await act(async () => container.querySelector('button')!.click());

    invalidateShellRootBootstrap(state);
    const repeatPrepare = vi.fn(async () => {});
    await act(async () =>
      bootstrapShellRoot(state, container, repeatPrepare, <p>new entry component type</p>),
    );

    expect(state.root).toBe(originalRoot);
    expect(createRoot).toHaveBeenCalledTimes(1);
    expect(repeatPrepare).not.toHaveBeenCalled();
    expect(container.querySelector('input')!.value).toBe('unsaved draft');
  });

  it.each(['resolve', 'reject'] as const)(
    'does not let an older locale bootstrap %s render over the current app',
    async (outcome) => {
      const older = deferred();
      const oldStart = bootstrapShellRoot(state, container, () => older.promise, <p>stale</p>);
      await act(async () => bootstrapShellRoot(state, container, async () => {}, <p>current</p>));

      await act(async () => {
        if (outcome === 'resolve') older.resolve();
        else older.reject(new Error('Old locale read failed'));
        await oldStart;
      });

      expect(createRoot).toHaveBeenCalledTimes(1);
      expect(container.textContent).toBe('current');
    },
  );

  it('does not mount a disposed asynchronous initial bootstrap', async () => {
    const pending = deferred();
    const start = bootstrapShellRoot(state, container, () => pending.promise, <p>disposed</p>);
    invalidateShellRootBootstrap(state);
    await act(async () => {
      pending.resolve();
      await start;
    });

    expect(createRoot).not.toHaveBeenCalled();
    expect(container.childNodes).toHaveLength(0);
  });

  it('still mounts when the current locale bootstrap uses its failure fallback', async () => {
    await act(async () =>
      bootstrapShellRoot(
        state,
        container,
        async () => {
          throw new Error('Locale read failed');
        },
        <p>fallback app</p>,
      ),
    );

    expect(createRoot).toHaveBeenCalledTimes(1);
    expect(container.textContent).toBe('fallback app');
  });
});
