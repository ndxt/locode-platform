import type { StorageAdapter } from '../adapters/types.js';
import type {
  EnqueueUserInput,
  QueuedUserInput,
  RuntimeMessage,
  UserInputStatusEvent,
} from '../protocol/events.js';
import type { AgentTraceContext } from '../protocol/trace.js';
import { fingerprint } from './batchValues.js';

interface QueueEntry extends QueuedUserInput {
  inputDigest: string;
}

/** Session-owned inbox. Transcript checkpoints and compaction never replace this record. */
export class DurableUserInputQueue {
  private entries?: QueueEntry[];
  private serial = Promise.resolve();

  constructor(
    private readonly options: {
      sessionId: string;
      engineId: 'claude' | 'pi';
      storage?: StorageAdapter;
      prepare(input: EnqueueUserInput): Promise<RuntimeMessage>;
    },
  ) {}

  async enqueue(input: EnqueueUserInput): Promise<QueuedUserInput> {
    const captured = captureInput(input);
    return this.run(async () => {
      const digest = await inputDigest(captured);
      const entries = await this.load();
      const existing = entries.find((entry) => entry.id === captured.clientMessageId);
      if (existing) {
        if (existing.inputDigest !== digest)
          throw new Error('Queued user input ID already belongs to different content.');
        return receipt(existing);
      }
      const prepared = await this.options.prepare(captured);
      const queuedAt = Date.now();
      const entry: QueueEntry = {
        id: captured.clientMessageId,
        sessionId: this.options.sessionId,
        engineId: this.options.engineId,
        status: 'queued',
        queuedAt,
        inputDigest: digest,
        message: {
          ...prepared,
          id: `queued_user_${captured.clientMessageId}`,
          createdAt: captured.createdAt ?? queuedAt,
          engineId: this.options.engineId,
          role: 'user',
          metadata: {
            ...prepared.metadata,
            runtime: 'queued_user_input',
            queuedUserInputId: captured.clientMessageId,
          },
        },
      };
      await this.save([...entries, entry]);
      return receipt(entry);
    });
  }

  list(): Promise<QueuedUserInput[]> {
    return this.run(async () => (await this.load()).map(receipt));
  }

  waitForIdle(): Promise<void> {
    return this.serial;
  }

  async hasPending(): Promise<boolean> {
    return (await this.list()).some((entry) => entry.status === 'queued');
  }

  async protectedMessageIds(): Promise<Set<string>> {
    return new Set(
      (await this.list())
        .filter((entry) => entry.status === 'queued')
        .map((entry) => entry.message.id),
    );
  }

  /** Persist before requesting a model. An uncertain save never confirms application. */
  prepareRequest(
    messages: RuntimeMessage[],
    persist: () => Promise<void>,
    signal: AbortSignal,
  ): Promise<string[]> {
    return this.run(async () => {
      signal.throwIfAborted();
      const pending = (await this.load()).filter((entry) => entry.status === 'queued');
      const added = new Set<string>();
      for (const entry of pending) {
        const existing = messages.find((message) => message.id === entry.message.id);
        if (existing && JSON.stringify(existing) !== JSON.stringify(entry.message))
          throw new Error('Queued user input transcript identity changed; preserve and review it.');
        if (!existing) {
          messages.push(structuredClone(entry.message));
          added.add(entry.message.id);
        }
      }
      try {
        if (added.size > 0) await persist();
        signal.throwIfAborted();
      } catch (error) {
        // If persistence committed but the reply was lost, the durable queue still
        // owns the same ID. A refresh or manual send can reconcile without replay.
        for (let index = messages.length - 1; index >= 0; index--)
          if (added.has(messages[index]!.id)) messages.splice(index, 1);
        throw error;
      }
      return pending.map((entry) => entry.id);
    });
  }

  /** Called only after this actual model request starts emitting adapter events. */
  confirmRequest(ids: string[], trace: AgentTraceContext): Promise<UserInputStatusEvent[]> {
    return this.run(async () => {
      if (ids.length === 0) return [];
      if (!trace.runId || !trace.modelRequestId || trace.sessionId !== this.options.sessionId)
        throw new Error('Queued user input requires the actual owning model request identity.');
      const selected = new Set(ids);
      const changed: QueueEntry[] = [];
      const next = (await this.load()).map((entry) => {
        if (entry.status !== 'queued' || !selected.has(entry.id)) return entry;
        const applied: QueueEntry = {
          ...entry,
          status: 'applied',
          appliedAt: Date.now(),
          appliedRunId: trace.runId,
          appliedModelRequestId: trace.modelRequestId,
        };
        changed.push(applied);
        return applied;
      });
      if (changed.length > 0) await this.save(next);
      return changed.map((entry) => ({ type: 'user_input_status', ...receipt(entry) }));
    });
  }

  private async load(): Promise<QueueEntry[]> {
    if (this.entries) return this.entries;
    const saved = await this.options.storage?.readAgentMetadata(this.key());
    if (!saved) return (this.entries = []);
    if (
      saved.version !== 1 ||
      saved.sessionId !== this.options.sessionId ||
      saved.engineId !== this.options.engineId ||
      !Array.isArray(saved.entries) ||
      !saved.entries.every((value) => validEntry(value, this.options)) ||
      new Set(saved.entries.map((entry: QueueEntry) => entry.id)).size !== saved.entries.length
    )
      throw new Error('Invalid user input queue; preserve the original session record.');
    return (this.entries = structuredClone(saved.entries) as QueueEntry[]);
  }

  private async save(entries: QueueEntry[]): Promise<void> {
    const storage = this.options.storage;
    if (!storage) throw new Error('User input queue storage is unavailable.');
    try {
      await storage.writeAgentMetadata(
        this.key(),
        {
          version: 1,
          sessionId: this.options.sessionId,
          engineId: this.options.engineId,
          entries: structuredClone(entries),
        },
        this.options.sessionId,
      );
      this.entries = entries;
    } catch (error) {
      this.entries = undefined;
      throw error;
    }
  }

  private key(): string {
    return `user-input-queue-${this.options.sessionId}`;
  }

  private run<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.serial.then(operation);
    this.serial = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}

function receipt({ inputDigest: _digest, ...entry }: QueueEntry): QueuedUserInput {
  return structuredClone(entry);
}

function captureInput(input: EnqueueUserInput): EnqueueUserInput {
  const allowed = new Set(['clientMessageId', 'text', 'createdAt', 'attachments', 'metadata']);
  if (!input || typeof input !== 'object' || Object.keys(input).some((key) => !allowed.has(key)))
    throw new Error('Queued input cannot change run configuration.');
  if (
    typeof input.clientMessageId !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(input.clientMessageId) ||
    typeof input.text !== 'string' ||
    (!input.text.trim() && !input.attachments?.length) ||
    (input.createdAt !== undefined && !Number.isFinite(input.createdAt)) ||
    (input.attachments !== undefined && !Array.isArray(input.attachments)) ||
    (input.metadata !== undefined &&
      (!input.metadata || typeof input.metadata !== 'object' || Array.isArray(input.metadata)))
  )
    throw new Error('Invalid queued user input.');
  if (/^\s*\/[A-Za-z][A-Za-z0-9_-]*(?:\s|$)/.test(input.text))
    throw new Error('Slash controls must wait until the current run has stopped.');
  return structuredClone(input);
}

async function inputDigest(input: EnqueueUserInput): Promise<string> {
  return fingerprint(
    JSON.parse(
      JSON.stringify(input, (_key, value) =>
        value instanceof Uint8Array ? Array.from(value) : value,
      ),
    ),
  );
}

function validEntry(
  value: unknown,
  scope: { sessionId: string; engineId: string },
): value is QueueEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as QueueEntry;
  return (
    typeof entry.id === 'string' &&
    /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(entry.id) &&
    typeof entry.inputDigest === 'string' &&
    /^[a-f0-9]{64}$/.test(entry.inputDigest) &&
    entry.sessionId === scope.sessionId &&
    entry.engineId === scope.engineId &&
    (entry.status === 'queued' || entry.status === 'applied') &&
    Number.isFinite(entry.queuedAt) &&
    entry.message?.id === `queued_user_${entry.id}` &&
    entry.message.role === 'user' &&
    entry.message.engineId === scope.engineId &&
    typeof entry.message.content === 'string' &&
    entry.message.metadata?.queuedUserInputId === entry.id &&
    entry.message.metadata.runtime === 'queued_user_input' &&
    (entry.status !== 'applied' ||
      (Number.isFinite(entry.appliedAt) &&
        typeof entry.appliedRunId === 'string' &&
        typeof entry.appliedModelRequestId === 'string'))
  );
}
