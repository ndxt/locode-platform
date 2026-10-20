import {
  chmod,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import {
  uncertainWriteScope,
  matchesUncertainWrite,
  type UncertainWriteQuery,
  type UncertainWriteScope,
  type LocodeStageRecord,
  type StageRepository,
} from './stageRepository.js';

const STALE_LOCK_MS = 5 * 60 * 1000;

export class FileStageRepository implements StageRepository {
  private readonly root: string;
  private readonly leases = new Map<string, Promise<unknown>>();
  private readonly writeScopes = new Map<
    string,
    { signature: string; scope?: UncertainWriteScope }
  >();

  constructor(root = defaultStateDirectory()) {
    this.root = resolve(root, 'stages');
  }

  async get<TPayload, TResult>(
    stageId: string,
  ): Promise<LocodeStageRecord<TPayload, TResult> | undefined> {
    try {
      return JSON.parse(await readFile(this.recordPath(stageId), 'utf8')) as LocodeStageRecord<
        TPayload,
        TResult
      >;
    } catch (error) {
      if (isMissing(error)) return undefined;
      throw error;
    }
  }

  async put(record: LocodeStageRecord): Promise<void> {
    await this.writeAtomic(record);
  }

  async update(record: LocodeStageRecord): Promise<void> {
    await this.writeAtomic(record);
  }

  async delete(stageId: string): Promise<void> {
    await rm(this.recordPath(stageId), { force: true });
    this.writeScopes.delete(stageId);
  }

  async findUncertainWrites(query: UncertainWriteQuery): Promise<UncertainWriteScope[]> {
    let names: string[];
    try {
      names = await readdir(this.root);
    } catch (error) {
      if (isMissing(error)) return [];
      throw error;
    }
    const ids = new Set(
      names.filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5)),
    );
    for (const id of this.writeScopes.keys()) if (!ids.has(id)) this.writeScopes.delete(id);
    const result: UncertainWriteScope[] = [];
    for (const id of ids) {
      const metadata = await stat(this.recordPath(id)).catch((error) => {
        if (isMissing(error)) return undefined;
        throw error;
      });
      if (!metadata) {
        this.writeScopes.delete(id);
        continue;
      }
      const signature = `${metadata.ino}:${metadata.size}:${metadata.mtimeMs}:${metadata.ctimeMs}`;
      let cached = this.writeScopes.get(id);
      if (cached?.signature !== signature) {
        const record = await this.get(id);
        const scope = record && uncertainWriteScope(record);
        cached = { signature, ...(scope ? { scope } : {}) };
        this.writeScopes.set(id, cached);
      }
      if (cached.scope && matchesUncertainWrite(cached.scope, query)) result.push(cached.scope);
    }
    return structuredClone(result);
  }

  async cleanup(now = Date.now()): Promise<void> {
    await mkdir(this.root, { recursive: true });
    for (const name of await readdir(this.root)) {
      if (!name.endsWith('.json')) continue;
      const stageId = name.slice(0, -5);
      try {
        await this.withLease(stageId, async () => {
          const record = await this.get(stageId);
          // Read under the same lease as dispatch so cleanup cannot erase a newly pending write.
          if (
            record &&
            record.kind !== 'design-document-slot' &&
            record.preparedRequest?.expectedNoDesignDocuments !== true &&
            record.workspaceCommitPending !== true &&
            record.permissionWritePending !== true &&
            record.menuWritePending !== true &&
            Date.parse(record.expiresAt) <= now
          )
            await this.delete(stageId);
        });
      } catch {
        // A damaged record must not prevent cleanup of the remaining stages.
      }
    }
  }

  async withLease<T>(stageId: string, work: () => Promise<T>): Promise<T> {
    const previous = this.leases.get(stageId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolvePromise) => {
      release = resolvePromise;
    });
    const queued = previous.then(() => current);
    this.leases.set(stageId, queued);
    await previous;
    const lockPath = join(this.root, `${safeStageId(stageId)}.lock`);
    await mkdir(this.root, { recursive: true });
    let lock: Awaited<ReturnType<typeof open>> | undefined;
    let lockHeartbeat: NodeJS.Timeout | undefined;
    try {
      for (let attempt = 0; attempt < 100; attempt += 1) {
        try {
          lock = await open(lockPath, 'wx', 0o600);
          break;
        } catch (error) {
          if (!isAlreadyExists(error)) throw error;
          await removeStaleLock(lockPath);
          await new Promise((resolvePromise) => setTimeout(resolvePromise, 50));
        }
      }
      if (!lock) throw new Error(`Timed out waiting for stage lease: ${stageId}`);
      lockHeartbeat = setInterval(() => {
        const now = new Date();
        void utimes(lockPath, now, now).catch(() => undefined);
      }, 60_000);
      lockHeartbeat.unref?.();
      return await work();
    } finally {
      if (lockHeartbeat) clearInterval(lockHeartbeat);
      if (lock) {
        await lock.close();
        await rm(lockPath, { force: true });
      }
      release();
      if (this.leases.get(stageId) === queued) this.leases.delete(stageId);
    }
  }

  private recordPath(stageId: string): string {
    return join(this.root, `${safeStageId(stageId)}.json`);
  }

  private async writeAtomic(record: LocodeStageRecord): Promise<void> {
    const target = this.recordPath(record.id);
    await mkdir(dirname(target), { recursive: true });
    const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
    try {
      await writeFile(temporary, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 });
      await chmod(temporary, 0o600).catch(() => undefined);
      await rename(temporary, target);
    } finally {
      await rm(temporary, { force: true });
    }
  }
}

async function removeStaleLock(lockPath: string): Promise<void> {
  try {
    const lockStat = await stat(lockPath);
    if (Date.now() - lockStat.mtimeMs > STALE_LOCK_MS) {
      await rm(lockPath, { force: true });
    }
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

export function defaultStateDirectory(): string {
  return (
    process.env.LOCODE_MCP_STATE_DIR?.trim() ||
    (process.platform === 'win32'
      ? join(process.env.LOCALAPPDATA?.trim() || homedir(), 'Locode', 'mcp')
      : join(
          process.env.XDG_STATE_HOME?.trim() || join(homedir(), '.local', 'state'),
          'locode-mcp',
        ))
  );
}

function safeStageId(stageId: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(stageId)) throw new Error('Invalid stage id.');
  return stageId;
}

function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function isAlreadyExists(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'EEXIST';
}
