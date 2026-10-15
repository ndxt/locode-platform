import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  forgetCurrentSession,
  readCurrentSessionId,
  rememberCurrentSession,
  restoreCurrentSessionId,
  scopedSessionTarget,
  sessionInitializationRequest,
  type CurrentSessionScope,
} from '../packages/locode-bridge/src/currentSessionSelection.js';
import { createLocodeRuntimeHost } from '../packages/locode-bridge/src/runtimeHost.js';
import { ClaudeWebDatabase } from '../packages/web/src/database.js';
import { createIndexedDbStorageAdapter } from '../packages/web/src/storage.js';
import { createMemoryWorkspaceAdapter } from './browserHarness.js';

const databases: ClaudeWebDatabase[] = [];
let values: Map<string, string>;
const scope = (): CurrentSessionScope => ({
  userCode: 'developer',
  projectId: `selection-${crypto.randomUUID()}`,
  engineId: 'claude',
});
beforeEach(() => {
  values = new Map();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ level: 'off', maxLevel: 'off' })),
  );
});
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const db of databases.splice(0)) await db.delete();
});

describe('current Locode session selection', () => {
  it('respects cleared sessionStorage instead of reviving the memory fallback later', () => {
    const owner = scope();
    rememberCurrentSession(owner, 'cleared');
    values.clear();
    expect(readCurrentSessionId(owner)).toBeUndefined();
    vi.stubGlobal('sessionStorage', {
      getItem() {
        throw new Error('disabled');
      },
    });
    expect(readCurrentSessionId(owner)).toBeUndefined();
  });

  it('does not share a current selection with another tab sessionStorage', () => {
    const owner = scope();
    const firstTab = globalThis.sessionStorage;
    rememberCurrentSession(owner, 'first-tab');
    const other = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => other.get(key) ?? null,
      setItem: (key: string, value: string) => other.set(key, value),
    });
    expect(readCurrentSessionId(owner)).toBeUndefined();
    rememberCurrentSession(owner, 'second-tab');
    expect(readCurrentSessionId(owner)).toBe('second-tab');
    vi.stubGlobal('sessionStorage', firstTab);
    expect(readCurrentSessionId(owner)).toBe('first-tab');
  });

  it('clears a blank stored pointer', () => {
    const owner = scope();
    rememberCurrentSession(owner, 'valid');
    const key = [...values.keys()][0]!;
    values.set(key, ' ');
    expect(readCurrentSessionId(owner)).toBeUndefined();
    expect(values.has(key)).toBe(false);
  });

  it.each([{ visibility: 'internal' as const }, { parentSessionId: 'root' }])(
    'does not restore an internal or child session %j',
    async (facts) => {
      const owner = scope();
      rememberCurrentSession(owner, 'child');
      expect(
        await restoreCurrentSessionId(owner, async () => ({
          ...facts,
          engineId: owner.engineId,
          metadata: { locodeProjectId: owner.projectId, userCode: owner.userCode },
        })),
      ).toBeUndefined();
      expect(readCurrentSessionId(owner)).toBeUndefined();
    },
  );

  it('keeps independent exact selections for native user, project and engine', () => {
    const first = scope();
    const scopes: CurrentSessionScope[] = [
      first,
      { ...first, userCode: 'other' },
      { ...first, projectId: 'other-project' },
      { ...first, engineId: 'pi' },
    ];
    scopes.forEach((owner, index) => rememberCurrentSession(owner, `session-${index}`));
    scopes.forEach((owner, index) => expect(readCurrentSessionId(owner)).toBe(`session-${index}`));
    expect(readCurrentSessionId({ ...first, userCode: undefined })).toBeUndefined();
    expect(readCurrentSessionId({ ...first, userCode: 'anonymous' })).toBeUndefined();
  });

  it.each(['userCode', 'projectId', 'engineId'] as const)(
    'does not apply an old target after %s changes',
    (key) => {
      const owner = scope();
      const target = { ...owner, sessionId: 'chosen', resume: true };
      expect(scopedSessionTarget(target, owner)).toBe(target);
      const changed = {
        ...owner,
        [key]: key === 'engineId' ? 'pi' : 'other',
      } as CurrentSessionScope;
      expect(scopedSessionTarget(target, changed).sessionId).toBeUndefined();
    },
  );

  it('consumes explicit New/Clear once, then restores the published session on rebuild', () => {
    for (const target of [{ resume: false }, { sessionId: 'cleared', resume: false }]) {
      expect(sessionInitializationRequest(target)).toEqual({
        sessionId: target.sessionId,
        resume: false,
      });
      expect(sessionInitializationRequest(target, target)).toEqual({ resume: true });
      expect(sessionInitializationRequest({ ...target }, target).resume).toBe(false);
    }
  });

  it('updates selection without deleting a newer selection when an old session is removed', () => {
    const owner = scope();
    rememberCurrentSession(owner, 'old');
    rememberCurrentSession(owner, 'new');
    forgetCurrentSession(owner, 'old');
    expect(readCurrentSessionId(owner)).toBe('new');
    forgetCurrentSession(owner, 'new');
    expect(readCurrentSessionId(owner)).toBeUndefined();
  });

  it('clears a deleted session pointer without reading another transcript', async () => {
    const owner = scope();
    rememberCurrentSession(owner, 'deleted');
    const readRecord = vi.fn(async () => undefined);
    expect(await restoreCurrentSessionId(owner, readRecord)).toBeUndefined();
    expect(readRecord).toHaveBeenCalledWith('deleted');
    expect(readCurrentSessionId(owner)).toBeUndefined();
  });

  it.each(['user', 'project', 'engine'] as const)(
    'rejects and clears a pointer with mismatched %s facts',
    async (mismatch) => {
      const owner = scope();
      rememberCurrentSession(owner, 'wrong');
      const record = {
        engineId: mismatch === 'engine' ? ('pi' as const) : ('claude' as const),
        metadata: {
          userCode: mismatch === 'user' ? 'other-user' : owner.userCode,
          locodeProjectId: mismatch === 'project' ? 'other-project' : owner.projectId,
        },
      };
      expect(await restoreCurrentSessionId(owner, async () => record)).toBeUndefined();
      expect(readCurrentSessionId(owner)).toBeUndefined();
    },
  );

  it('keeps live memory selection when browser preference storage throws', async () => {
    const owner = scope();
    vi.stubGlobal('sessionStorage', {
      getItem() {
        throw new Error('disabled');
      },
      setItem() {
        throw new Error('quota');
      },
      removeItem() {
        throw new Error('disabled');
      },
    });
    expect(() => rememberCurrentSession(owner, 'live')).not.toThrow();
    expect(
      await restoreCurrentSessionId(owner, async () => ({
        engineId: 'claude',
        metadata: { userCode: owner.userCode, locodeProjectId: owner.projectId },
      })),
    ).toBe('live');
    expect(() => forgetCurrentSession(owner, 'live')).not.toThrow();
    expect(readCurrentSessionId(owner)).toBeUndefined();
  });

  it.each(['claude', 'pi'] as const)(
    'reconstructs a real %s host with the selected transcript and no automatic send',
    async (engineId) => {
      const owner = { ...scope(), engineId };
      const db = new ClaudeWebDatabase(`claude-code-agent-locode-${owner.projectId}`);
      databases.push(db);
      const storage = createIndexedDbStorageAdapter({ db });
      await storage.writeTranscript(
        'original',
        [{ id: 'original-message', role: 'user', content: 'Retained history' }],
        {
          engineId,
          userCode: owner.userCode,
          locodeProjectId: owner.projectId,
        },
      );
      rememberCurrentSession(owner, 'original');
      const options = {
        projectId: owner.projectId,
        engineId,
        traceLevel: 'off' as const,
        workspace: createMemoryWorkspaceAdapter() as never,
        locodeContext: {
          applicationId: owner.projectId,
          topUnit: 'tenant',
          userCode: owner.userCode!,
        },
      };
      for (let index = 0; index < 2; index += 1) {
        const host = await createLocodeRuntimeHost(options);
        try {
          expect(host.session.id).toBe('original');
          expect((await db.sessions.get('original'))?.engineId).toBe(engineId);
          expect((await host.session.getMessages()).map((message) => message.content)).toEqual([
            'Retained history',
          ]);
        } finally {
          await host.dispose();
        }
      }
      const fresh = await createLocodeRuntimeHost({ ...options, resume: false });
      try {
        expect(fresh.session.id).not.toBe('original');
        expect(await fresh.session.getMessages()).toEqual([]);
        expect((await storage.readTranscript('original'))[0]?.content).toBe('Retained history');
      } finally {
        await fresh.dispose();
      }
    },
  );
});
