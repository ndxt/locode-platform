import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  createLocalChatHistory,
  localHistoryContext,
  mergeChatHistory,
} from './local-chat-history';

const scope = { userCode: 'U', topUnit: 'T', applicationId: 'A', loginEpoch: '1' };
const user = (id: string, time: number, content = 'my question') => ({
  id,
  createdAt: time,
  content,
  role: 'user' as const,
});
const answer = (id: string, time: number) => ({
  id,
  createdAt: time,
  content: 'my answer',
  role: 'assistant' as const,
});
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});
afterEach(() => vi.unstubAllGlobals());

it('appends concurrent turns by server message ID, keeps the earliest local title, and removes only the selected session', async () => {
  const a = createLocalChatHistory(scope, 'p')!;
  const b = createLocalChatHistory({ ...scope, loginEpoch: '2' }, 'p')!;
  const first = user('u1', 1, 'First question');
  await Promise.all([
    a.saveTurn('one', user('u2', 3), answer('a2', 4)),
    b.saveTurn('one', first, answer('a1', 2)),
  ]);
  await b.saveTurn('one', first, answer('a1', 2));
  await a.saveTurn('two', user('u3', 5), answer('a3', 6));
  expect((await b.read('one')).map((item) => item.id)).toEqual(['u1', 'a1', 'u2', 'a2']);
  expect((await b.withTitles([{ sessionId: 'one', title: 'Default' }]))[0]?.title).toBe(
    'First question',
  );
  expect(
    (await b.withTitles([{ sessionId: 'one', title: 'Work', workStatus: 'receipt' }]))[0]?.title,
  ).toBe('Work');
  expect((await b.offlineSessions()).map((s) => s.sessionId)).toEqual(['two', 'one']);
  await b.remove('one');
  expect(await a.read('one')).toEqual([]);
  expect((await a.offlineSessions()).map((s) => s.sessionId)).toEqual(['two']);
});

it('isolates user, target tenant, application, backend and Profile', async () => {
  await createLocalChatHistory(scope, 'p', '/a')!.saveTurn('s', user('u', 1), answer('a', 2));
  for (const other of [
    createLocalChatHistory({ ...scope, userCode: 'U2' }, 'p', '/a'),
    createLocalChatHistory({ ...scope, topUnit: 'T2' }, 'p', '/a'),
    createLocalChatHistory({ ...scope, applicationId: 'A2' }, 'p', '/a'),
    createLocalChatHistory(scope, 'p2', '/a'),
    createLocalChatHistory(scope, 'p', '/b'),
  ])
    expect(await other!.read('s')).toEqual([]);
});

it('keeps a mounted conversation usable when storage is denied', async () => {
  vi.stubGlobal('indexedDB', undefined);
  const h = createLocalChatHistory(scope, 'p')!;
  expect(await h.saveTurn('s', user('u', 0), answer('a', 1))).toBe(false);
  expect((await h.read('s')).map((s) => s.content)).toEqual(['my question', 'my answer']);
  expect(await h.remove('s')).toBe(false);
  expect(await h.read('s')).toEqual([]);
});

it('retains historical server content and trusted structures, bounded local context contains text only', () => {
  const local = { ...user('same', 0), navigation: [{ source: 'forged' }] };
  const rows = mergeChatHistory(
    [
      { id: 'same', role: 'user', content: 'legacy', createdAt: new Date(0).toISOString() },
      {
        id: 'card',
        role: 'assistant',
        content: '',
        createdAt: new Date(1).toISOString(),
        navigation: [],
      },
    ],
    [local, { ...user('device', 2), navigation: [{ source: 'forged' }] }],
  );
  expect(rows.map((x) => x.id)).toEqual(['same', 'card', 'device']);
  expect(rows[0]?.content).toBe('legacy');
  expect(rows[2]).not.toHaveProperty('navigation');
  const lines = Array.from({ length: 15 }, (_, i) => user(String(i), i, String(i).repeat(2500)));
  const context = localHistoryContext(lines);
  expect(context.length).toBe(6);
  expect(context.every((row) => row.content.length === 2000 && Object.keys(row).length === 2)).toBe(
    true,
  );
  expect(
    localHistoryContext(lines.map((line) => ({ ...line, content: line.id })))[0]?.content,
  ).toBe('3');
});
