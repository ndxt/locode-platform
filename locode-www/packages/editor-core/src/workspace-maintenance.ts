import { createEditorCoreDisplayError } from './i18n';
/** Same-origin coordination for manual metadata repairs. Never stores document contents. */
export type WorkspaceProtectedFiles = Record<string, string>;

/**
 * 「编辑器有未保存修改」类保护条目的 reason 文案。此类保护服务于对账/修复防覆盖
 * （覆盖本地文件会丢用户可见或会话内的未保存内容）；但数据库发布/同步等设计操作
 * 读取的是服务器已保存草稿、不触碰本地会话内容，不得被这类条目阻断——否则一个
 * 不可见、无解除入口的脏会话会让发布永远跳过。消费方（如 synced-vfs 的
 * withDatabaseDesignProtection）按本清单过滤。
 */
export const EDITOR_UNSAVED_TAB_REASON = '文件有未保存修改，已跳过';
export const EDITOR_UNSAVED_SESSION_REASON = '编辑会话有未保存修改，已跳过';
export const EDITOR_UNSAVED_REASONS: readonly string[] = [
  EDITOR_UNSAVED_TAB_REASON,
  EDITOR_UNSAVED_SESSION_REASON,
];

export function isEditorUnsavedReason(reason: string | undefined): boolean {
  return reason !== undefined && EDITOR_UNSAVED_REASONS.includes(reason);
}
interface Source {
  files: WorkspaceProtectedFiles;
  ready: boolean;
  repair?: string | undefined;
  disposed?: boolean;
}
interface Repair {
  id: string;
  files: string[];
}
const sources = new Map<string, Map<string, () => void>>();
const memory = new Map<string, string>();
const prefix = (scope: string) => `locode-maintenance:${encodeURIComponent(scope)}:`;
const lockName = (scope: string) => `${prefix(scope)}lock`;
const locks = () => (typeof navigator === 'undefined' ? undefined : navigator.locks);
function storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'> {
  if (typeof window !== 'undefined') return window.localStorage;
  return {
    get length() {
      return memory.size;
    },
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => {
      memory.set(key, value);
    },
    removeItem: (key) => {
      memory.delete(key);
    },
    key: (index) => [...memory.keys()][index] ?? null,
  };
}
const unknown = '无法确认其他标签的编辑状态，已跳过；请关闭无响应的工作区标签后重新检查';
const repair = (scope: string): Repair | undefined => {
  const value = storage().getItem(`${prefix(scope)}repair`);
  return value ? JSON.parse(value) : undefined;
};

export function registerWorkspaceProtection(scope: string, read: () => WorkspaceProtectedFiles) {
  const key = `${prefix(scope)}source:${crypto.randomUUID()}`;
  const readers = sources.get(scope) ?? new Map();
  sources.set(scope, readers);
  let ready = !locks(),
    disposed = false;
  let release: (() => void) | undefined;
  const lifetime = new Promise<void>((resolve) => {
    release = resolve;
  });
  // Storage failures disable maintenance, not ordinary editing. The held source lock
  // without a readable entry makes the maintenance reader fail closed.
  const refresh = () => {
    if (disposed) return;
    try {
      storage().setItem(
        key,
        JSON.stringify({ files: read(), ready, repair: repair(scope)?.id } satisfies Source),
      );
    } catch {
      /* The reader reports an unconfirmed source. */
    }
  };
  readers.set(key, refresh);
  const onStorage = (event: StorageEvent) => {
    if (event.key === `${prefix(scope)}repair`) refresh();
  };
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  refresh();
  if (locks())
    void locks()!
      .request(key, async () => {
        if (disposed) return;
        ready = true;
        refresh();
        await lifetime;
      })
      .catch(() => {
        ready = false;
        refresh();
      });
  return {
    refresh,
    assertWritable: (fileId: string) => assertWorkspaceWritable(scope, fileId),
    dispose: () => {
      disposed = true;
      release?.();
      readers.delete(key);
      if (!readers.size) sources.delete(scope);
      if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
      try {
        if (locks())
          storage().setItem(
            key,
            JSON.stringify({
              files: {},
              ready: true,
              disposed: true,
              repair: repair(scope)?.id,
            } satisfies Source),
          );
        else storage().removeItem(key);
      } catch {
        /* No document data is stored here. */
      }
    },
  };
}

export function assertWorkspaceWritable(scope: string, fileId: string): void {
  let marker: Repair | undefined;
  try {
    marker = repair(scope);
  } catch {
    return;
  }
  if (marker?.files.includes('*') || marker?.files.includes(fileId)) {
    // A crashed repair releases its Web Lock. Clear only that abandoned marker.
    const observed = marker.id;
    if (locks())
      void locks()!
        .request(lockName(scope), { ifAvailable: true }, (lock) => {
          if (lock && repair(scope)?.id === observed)
            storage().removeItem(`${prefix(scope)}repair`);
        })
        .catch(() => undefined);
    throw createEditorCoreDisplayError(
      '该文件正在核对目录，请稍后重试；本地内容未被覆盖',
      'maintenance.fileBusy',
      {},
    );
  }
}

export async function readWorkspaceProtection(
  scope: string,
  options: {
    /** Exclude only this JavaScript context's unsaved edits when their contents are backed up. */
    excludeLocalUnsaved?: boolean;
  } = {},
): Promise<WorkspaceProtectedFiles> {
  try {
    const store = storage();
    const marker = repair(scope);
    const snapshot = await locks()?.query();
    const held = new Set(snapshot?.held?.map((lock) => lock.name));
    const pending = new Set(snapshot?.pending?.map((lock) => lock.name));
    for (const refresh of sources.get(scope)?.values() ?? []) refresh();
    const keys = new Set<string>();
    for (let index = 0; index < store.length; index++) {
      const key = store.key(index);
      if (key?.startsWith(`${prefix(scope)}source:`)) keys.add(key);
    }
    for (const key of held) if (key?.startsWith(`${prefix(scope)}source:`)) keys.add(key);
    // A reload can interrupt registration between advertising the source and
    // acquiring its lifetime lock. Probe that exact lock and CAS its record;
    // absence from an earlier lock snapshot alone is not enough to clear it.
    for (const key of [...keys]) {
      if (!snapshot || held.has(key) || pending.has(key) || sources.get(scope)?.has(key)) continue;
      const value = store.getItem(key);
      const source: Source | undefined = value ? JSON.parse(value) : undefined;
      if (!source || source.ready) continue;
      const removed = await locks()!.request(key, { ifAvailable: true }, (lock) => {
        if (!lock || store.getItem(key) !== value || sources.get(scope)?.has(key)) return false;
        store.removeItem(key);
        return true;
      });
      if (removed) keys.delete(key);
    }
    // Each live tab acknowledges the marker after its previous synchronous edit
    // finishes. Frozen tabs cannot acknowledge and are conservatively skipped.
    const collect = (): WorkspaceProtectedFiles | undefined => {
      const result: WorkspaceProtectedFiles = {};
      for (const key of keys) {
        const value = store.getItem(key);
        const source: Source | undefined = value ? JSON.parse(value) : undefined;
        if (snapshot && !held.has(key) && !pending.has(key) && !sources.get(scope)?.has(key)) {
          if (source?.ready) {
            store.removeItem(key);
            continue;
          }
          return { '*': unknown };
        }
        if (!source) return { '*': unknown };
        if (source.disposed) continue;
        if (marker && source.repair !== marker.id) return undefined;
        for (const [fileId, reason] of Object.entries(source.files)) {
          if (
            options.excludeLocalUnsaved &&
            sources.get(scope)?.has(key) &&
            isEditorUnsavedReason(reason)
          )
            continue;
          result[fileId] = reason;
        }
      }
      return result;
    };
    const initial = collect();
    if (initial) return initial;
    return await new Promise<WorkspaceProtectedFiles>((resolve) => {
      const finish = (result: WorkspaceProtectedFiles) => {
        clearTimeout(timer);
        if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
        resolve(result);
      };
      const onStorage = () => {
        const value = collect();
        if (value) finish(value);
      };
      const timer = setTimeout(() => finish({ '*': unknown }), 1000);
      if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
      onStorage();
    });
  } catch {
    return { '*': unknown };
  }
}

/** Local VFS writes share this lock; repair waits for saves already in progress. */
async function requestWorkspaceLock<T>(
  scope: string,
  mode: 'shared' | 'exclusive',
  task: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  let started = false;
  let timedOut = false;
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => {
    if (!started) {
      timedOut = true;
      controller.abort();
    }
  }, 30_000);
  try {
    return await locks()!.request(
      lockName(scope),
      { mode, signal: controller.signal },
      async () => {
        started = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        return task();
      },
    );
  } catch (error) {
    if (!started && controller.signal.aborted)
      throw Object.assign(
        createEditorCoreDisplayError(
          timedOut
            ? '等待工作区锁超过30秒，请核对占用任务后重试；本次写入尚未开始'
            : '已取消尚未开始的工作区锁等待',
          timedOut ? 'maintenance.lockWaitTimeout' : 'maintenance.lockWaitCancelled',
        ),
        { code: timedOut ? 'WORKSPACE_LOCK_TIMEOUT' : 'WORKSPACE_LOCK_CANCELLED' },
      );
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
export async function withWorkspaceWrite<T>(scope: string, task: () => Promise<T>): Promise<T> {
  // A write started during a whole-project replacement must not wait and then
  // silently use the replacement's new epoch.
  assertWorkspaceWritable(scope, '*');
  return locks() ? requestWorkspaceLock(scope, 'shared', task) : task();
}

export async function withWorkspaceMaintenance<T>(
  scope: string,
  fileIds: string[],
  task: () => Promise<T>,
  options?: { signal?: AbortSignal | undefined },
): Promise<T> {
  const run = async () => {
    const key = `${prefix(scope)}repair`;
    storage().setItem(
      key,
      JSON.stringify({ id: crypto.randomUUID(), files: fileIds } satisfies Repair),
    );
    if (typeof window !== 'undefined')
      window.dispatchEvent(new Event('locode:workspace-maintenance'));
    try {
      return await task();
    } finally {
      storage().removeItem(key);
      if (typeof window !== 'undefined')
        window.dispatchEvent(new Event('locode:workspace-maintenance'));
    }
  };
  if (locks()) return requestWorkspaceLock(scope, 'exclusive', run, options?.signal);
  if (typeof window !== 'undefined')
    throw createEditorCoreDisplayError(
      '当前浏览器无法安全协调跨标签修复，请使用支持 Web Locks 的浏览器',
      'maintenance.webLocksRequired',
      {},
    );
  return run();
}
