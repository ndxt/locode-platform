import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { OntologySessionStore } from './session-store';
import { readOntologyLayout, useModelLayout } from './useModelLayout';

it('reads legacy positions and retains per-layer viewports in version 2', () => {
  expect(readOntologyLayout({ a: { x: 42, y: 63 }, broken: { x: 'x', y: 0 } })).toEqual({
    positions: { a: { x: 42, y: 63 } },
    viewports: {},
  });
  expect(
    readOntologyLayout({
      version: 2,
      positions: {},
      viewports: { objects: { x: 1, y: 2, zoom: 0.8 } },
    })?.viewports.objects?.zoom,
  ).toBe(0.8);
});
it('automatically saves scoped coordinates without touching document content', async () => {
  const session = new OntologySessionStore().acquire('file');
  const persistence = {
    getJSON: vi.fn().mockResolvedValue({ a: { x: 42, y: 63 } }),
    setJSON: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn(),
  };
  const { result } = renderHook(() => useModelLayout(session, persistence, 'tenant/app/user/file'));
  await waitFor(() => expect(result.current.loaded).toBe(true));
  expect(session.get().positions.a).toEqual({ x: 42, y: 63 });
  act(() => result.current.changed({ positions: { a: { x: 100, y: 200 } } }));
  await waitFor(() =>
    expect(persistence.setJSON).toHaveBeenCalledWith('ontology-layout', 'tenant/app/user/file', {
      version: 2,
      positions: { a: { x: 100, y: 200 } },
      viewports: {},
    }),
  );
});
it('ignores a late read after a user gesture, and permits retry after storage failure', async () => {
  let resolve!: (value: unknown) => void;
  const persistence = {
    getJSON: vi.fn().mockImplementation(
      () =>
        new Promise((res) => {
          resolve = res;
        }),
    ),
    setJSON: vi.fn().mockRejectedValueOnce(new Error('full')).mockResolvedValue(undefined),
    remove: vi.fn(),
  };
  const session = new OntologySessionStore().acquire('file');
  const { result } = renderHook(() => useModelLayout(session, persistence, 'scope'));
  act(() => {
    result.current.touch();
    result.current.changed({ positions: { a: { x: 8, y: 9 } } });
  });
  await act(async () => resolve({ a: { x: 999, y: 999 } }));
  expect(session.get().positions.a?.x).toBe(8);
  await waitFor(() => expect(result.current.error).toContain('full'));
  act(() => result.current.save());
  await waitFor(() => expect(result.current.error).toBe(''));
});
it('closed file leases cannot restore state after asynchronous work', () => {
  const open = new Set(['a', 'b']);
  const store = new OntologySessionStore(() => open);
  const a = store.acquire('a');
  a.update({
    search: 'name',
    selected: ['objects:0'],
    drawer: { object: 0, property: 2 },
    viewports: { objects: { x: 12, y: 24, zoom: 1.2 } },
  });
  expect(store.acquire('a').get()).toEqual(a.get());
  expect(store.acquire('b').get().search).toBe('');
  open.delete('a');
  store.retainOpenFiles();
  a.update({ search: 'late' });
  open.add('a');
  expect(store.acquire('a').get().search).toBe('');
});

it('selection gestures during a pending layout write do not leave saving status stuck', async () => {
  let finish!: () => void;
  const persistence = {
    getJSON: vi.fn().mockResolvedValue(undefined),
    setJSON: vi.fn().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    ),
    remove: vi.fn(),
  };
  const session = new OntologySessionStore().acquire('file');
  const { result } = renderHook(() => useModelLayout(session, persistence, 'scope'));
  await waitFor(() => expect(result.current.loaded).toBe(true));
  act(() => result.current.changed({ positions: { a: { x: 20, y: 30 } } }));
  await waitFor(() => expect(persistence.setJSON).toHaveBeenCalledOnce());
  act(() => result.current.touch());
  await act(async () => finish());
  expect(result.current.status).toBe('布局已自动保存');
});
