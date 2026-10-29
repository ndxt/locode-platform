import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentSessionManager } from './document-session';
import { TabManager } from './tab-manager';
import {
  assertWorkspaceWritable,
  EDITOR_UNSAVED_SESSION_REASON,
  EDITOR_UNSAVED_TAB_REASON,
  readWorkspaceProtection,
  registerWorkspaceProtection,
  withWorkspaceMaintenance,
  withWorkspaceWrite,
} from './workspace-maintenance';
const registrations: Array<{ dispose(): void }> = [];
afterEach(() => {
  registrations.splice(0).forEach((item) => item.dispose());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
function browser() {
  const data = new Map<string, string>();
  const win = new EventTarget();
  Object.assign(win, {
    localStorage: {
      get length() {
        return data.size;
      },
      key: (i: number) => [...data.keys()][i] ?? null,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value);
      },
      removeItem: (key: string) => {
        data.delete(key);
      },
    },
  });
  const held: Array<{ name: string; mode: string }> = [];
  const queue: Array<{
    name: string;
    mode: string;
    callback: (lock: unknown) => unknown;
    resolve: (v: unknown) => void;
    reject: (e: unknown) => void;
  }> = [];
  const drain = () => {
    for (const job of [...queue]) {
      if (
        held.some(
          (item) =>
            item.name === job.name && (item.mode === 'exclusive' || job.mode === 'exclusive'),
        )
      )
        continue;
      queue.splice(queue.indexOf(job), 1);
      const lock = { name: job.name, mode: job.mode };
      held.push(lock);
      Promise.resolve()
        .then(() => job.callback(lock))
        .then(job.resolve, job.reject)
        .finally(() => {
          held.splice(held.indexOf(lock), 1);
          drain();
        });
    }
  };
  vi.stubGlobal('window', win);
  vi.stubGlobal('navigator', {
    locks: {
      query: async () => ({
        held: [...held],
        pending: queue.map(({ name, mode }) => ({ name, mode })),
      }),
      request: (name: string, options: unknown, callback?: (lock: unknown) => unknown) => {
        const opts =
          typeof options === 'function'
            ? {}
            : (options as { mode?: string; ifAvailable?: boolean; signal?: AbortSignal });
        const run =
          typeof options === 'function' ? (options as (lock: unknown) => unknown) : callback!;
        if (opts.ifAvailable && held.some((item) => item.name === name))
          return Promise.resolve(run(null));
        return new Promise((resolve, reject) => {
          if (opts.signal?.aborted) {
            reject(opts.signal.reason);
            return;
          }
          const job = { name, mode: opts.mode ?? 'exclusive', callback: run, resolve, reject };
          opts.signal?.addEventListener(
            'abort',
            () => {
              const index = queue.indexOf(job);
              if (index >= 0) {
                queue.splice(index, 1);
                reject(opts.signal?.reason);
              }
            },
            { once: true },
          );
          queue.push(job);
          drain();
        });
      },
    },
  });
  return { data, held, win };
}
describe('workspace maintenance', () => {
  it('bounds queued lock waits and never starts a task after timeout', async () => {
    browser();
    vi.useFakeTimers();
    let finish!: () => void;
    const held = withWorkspaceMaintenance(
      'timeout-scope',
      [],
      async () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    await Promise.resolve();
    const task = vi.fn(async () => {});
    const queued = withWorkspaceMaintenance('timeout-scope', [], task);
    const rejected = expect(queued).rejects.toMatchObject({ code: 'WORKSPACE_LOCK_TIMEOUT' });
    await vi.advanceTimersByTimeAsync(30_000);
    await rejected;
    expect(task).not.toHaveBeenCalled();
    finish();
    await held;
    await Promise.resolve();
    expect(task).not.toHaveBeenCalled();
  });

  it('cancels a queued request explicitly without interrupting an acquired task', async () => {
    browser();
    vi.useFakeTimers();
    let finish!: () => void;
    const held = withWorkspaceMaintenance(
      'cancel-scope',
      [],
      async () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    await Promise.resolve();
    const controller = new AbortController();
    const task = vi.fn(async () => {});
    const queued = withWorkspaceMaintenance('cancel-scope', [], task, {
      signal: controller.signal,
    });
    const rejected = expect(queued).rejects.toMatchObject({ code: 'WORKSPACE_LOCK_CANCELLED' });
    controller.abort();
    await rejected;
    await vi.advanceTimersByTimeAsync(31_000);
    expect(task).not.toHaveBeenCalled();
    expect(finish).toBeTypeOf('function');
    finish();
    await held;
  });
  it('freezes the whole project including new files and refuses writes started inside replacement', async () => {
    browser();
    const scope = crypto.randomUUID();
    const write = vi.fn(async () => undefined);
    await withWorkspaceMaintenance(scope, ['*'], async () => {
      expect(() => assertWorkspaceWritable(scope, 'not-in-the-old-tree')).toThrow('核对目录');
      await expect(withWorkspaceWrite(scope, write)).rejects.toThrow('核对目录');
      expect(write).not.toHaveBeenCalled();
      expect(() => assertWorkspaceWritable('unrelated', 'new-file')).not.toThrow();
    });
    await withWorkspaceWrite(scope, write);
    expect(write).toHaveBeenCalledOnce();
  });
  it('rechecks a registration interrupted before its lifetime lock became ready', async () => {
    const b = browser();
    const scope = crypto.randomUUID();
    const key = `locode-maintenance:${encodeURIComponent(scope)}:source:interrupted`;
    b.data.set(key, JSON.stringify({ files: {}, ready: false }));
    expect(await readWorkspaceProtection(scope)).toEqual({});
    expect(b.data.has(key)).toBe(false);
    b.data.set(key, JSON.stringify({ files: { live: 'unsaved' }, ready: false }));
    b.held.push({ name: key, mode: 'exclusive' });
    expect(await readWorkspaceProtection(scope)).toEqual({ live: 'unsaved' });
    expect(b.data.has(key)).toBe(true);
  });
  it('preserves inactive dirty sessions, guards new editing, isolates scopes and disposes', async () => {
    const sessions = new DocumentSessionManager();
    const tabs = new TabManager();
    const scope = crypto.randomUUID();
    const source = registerWorkspaceProtection(scope, () =>
      Object.fromEntries(sessions.getDirtyFileIds().map((id) => [id, '未保存'])),
    );
    registrations.push(source);
    sessions.subscribe(source.refresh);
    sessions.setMutationGuard(source.assertWritable);
    tabs.setMutationGuard(source.assertWritable);
    sessions.ensureSession({
      fileId: 'inactive',
      docType: 'requirement',
      content: 'draft',
      dirty: true,
    });
    expect(await readWorkspaceProtection(scope)).toEqual({ inactive: '未保存' });
    expect(await readWorkspaceProtection('other')).toEqual({});
    await withWorkspaceMaintenance(scope, ['clean'], async () => {
      expect(() =>
        sessions.ensureSession({ fileId: 'clean', docType: 'requirement', content: 'new' }),
      ).toThrow('核对目录');
      expect(() =>
        tabs.openTab('clean', {
          fileName: 'c',
          filePath: '/c.md',
          docType: 'requirement',
          isDirty: false,
        }),
      ).toThrow('核对目录');
      expect(sessions.getSession('inactive')?.workingContent).toBe('draft');
      expect(() => assertWorkspaceWritable(scope, 'unrelated')).not.toThrow();
    });
    expect(() => assertWorkspaceWritable(scope, 'clean')).not.toThrow();
    source.dispose();
    expect(await readWorkspaceProtection(scope)).toEqual({});
  });
  it('waits for saves and releases the repair marker on failure', async () => {
    browser();
    const scope = crypto.randomUUID();
    let finish!: () => void;
    const writes: string[] = [];
    const save = withWorkspaceWrite(scope, async () => {
      writes.push('save');
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
    });
    await vi.waitFor(() => expect(writes).toEqual(['save']));
    const fixing = withWorkspaceMaintenance(scope, ['node'], async () => {
      writes.push('repair');
      throw new Error('offline');
    });
    await Promise.resolve();
    expect(writes).toEqual(['save']);
    finish();
    await save;
    await expect(fixing).rejects.toThrow('offline');
    expect(writes).toEqual(['save', 'repair']);
    expect(() => assertWorkspaceWritable(scope, 'node')).not.toThrow();
  });
  it('cleans crashed sources but fails closed for frozen live tabs', async () => {
    const b = browser();
    const scope = crypto.randomUUID();
    const prefix = `locode-maintenance:${encodeURIComponent(scope)}:`;
    b.data.set(`${prefix}source:crashed`, JSON.stringify({ files: { old: 'dirty' }, ready: true }));
    expect(await readWorkspaceProtection(scope)).toEqual({});
    const key = `${prefix}source:frozen`;
    b.held.push({ name: key, mode: 'exclusive' });
    b.data.set(key, JSON.stringify({ files: { kept: 'dirty' }, ready: true }));
    await withWorkspaceMaintenance(scope, ['kept'], async () => {
      expect(await readWorkspaceProtection(scope)).toHaveProperty('*');
    });
  });
  it('includes edits from another tab acknowledged after the repair marker', async () => {
    const b = browser();
    const scope = crypto.randomUUID();
    const prefix = `locode-maintenance:${encodeURIComponent(scope)}:`;
    const key = `${prefix}source:remote`;
    b.held.push({ name: key, mode: 'exclusive' });
    b.data.set(key, JSON.stringify({ files: {}, ready: true }));
    await withWorkspaceMaintenance(scope, ['node'], async () => {
      const result = readWorkspaceProtection(scope);
      const marker = JSON.parse(b.data.get(`${prefix}repair`)!);
      b.data.set(
        key,
        JSON.stringify({ files: { node: '编辑中' }, ready: true, repair: marker.id }),
      );
      b.win.dispatchEvent(new Event('storage'));
      expect(await result).toEqual({ node: '编辑中' });
    });
  });
  it('excludes only current-context unsaved edits while preserving another tab editing the same file', async () => {
    const b = browser();
    const scope = crypto.randomUUID();
    const prefix = `locode-maintenance:${encodeURIComponent(scope)}:`;
    const foreignKey = `${prefix}source:another-tab`;
    b.held.push({ name: foreignKey, mode: 'exclusive' });
    b.data.set(
      foreignKey,
      JSON.stringify({ files: { shared: EDITOR_UNSAVED_SESSION_REASON }, ready: true }),
    );
    const source = registerWorkspaceProtection(scope, () => ({
      shared: EDITOR_UNSAVED_TAB_REASON,
      localOnly: EDITOR_UNSAVED_SESSION_REASON,
      saving: '文件正在保存',
    }));
    registrations.push(source);
    await withWorkspaceMaintenance(scope, ['*'], async () => {
      const marker = JSON.parse(b.data.get(`${prefix}repair`)!);
      b.data.set(
        foreignKey,
        JSON.stringify({
          files: { shared: EDITOR_UNSAVED_SESSION_REASON },
          ready: true,
          repair: marker.id,
        }),
      );
      expect(await readWorkspaceProtection(scope)).toEqual({
        shared: EDITOR_UNSAVED_TAB_REASON,
        localOnly: EDITOR_UNSAVED_SESSION_REASON,
        saving: '文件正在保存',
      });
      expect(await readWorkspaceProtection(scope, { excludeLocalUnsaved: true })).toEqual({
        shared: EDITOR_UNSAVED_SESSION_REASON,
        saving: '文件正在保存',
      });
      b.data.set(foreignKey, JSON.stringify({ files: {}, ready: true, repair: marker.id }));
      expect(await readWorkspaceProtection(scope, { excludeLocalUnsaved: true })).toEqual({
        saving: '文件正在保存',
      });
    });
  });
  it('keeps unacknowledged foreign tabs blocked when excluding current-context unsaved edits', async () => {
    const b = browser();
    const scope = crypto.randomUUID();
    const key = `locode-maintenance:${encodeURIComponent(scope)}:source:frozen`;
    b.held.push({ name: key, mode: 'exclusive' });
    b.data.set(
      key,
      JSON.stringify({ files: { shared: EDITOR_UNSAVED_SESSION_REASON }, ready: true }),
    );
    await withWorkspaceMaintenance(scope, ['*'], async () => {
      expect(await readWorkspaceProtection(scope, { excludeLocalUnsaved: true })).toHaveProperty(
        '*',
      );
    });
  });
  it('keeps editing usable when storage is unavailable while refusing repair', async () => {
    const b = browser();
    Object.defineProperty(b.win, 'localStorage', {
      get: () => {
        throw new Error('disabled');
      },
    });
    const scope = crypto.randomUUID();
    const source = registerWorkspaceProtection(scope, () => ({ dirty: 'draft' }));
    registrations.push(source);
    expect(() => source.refresh()).not.toThrow();
    expect(() => source.assertWritable('dirty')).not.toThrow();
    expect(await readWorkspaceProtection(scope)).toHaveProperty('*');
    await expect(withWorkspaceMaintenance(scope, ['dirty'], async () => undefined)).rejects.toThrow(
      'disabled',
    );
  });
});
