import { resolveLocodeApiPrefix } from '../../../../locode-shell/src/locode/client';
import {
  resolveAgentRuntimeBasePath,
  type AgentRuntimeConversation,
  type AgentRuntimeSession,
} from './agent-runtime-client';
import type { CapabilityScope } from './capability-store';

export interface LocalChatLine {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
}

interface LocalSummary {
  sessionId: string;
  title: string;
  startedAt: number;
  updatedAt: number;
}

const MESSAGES = 'messages';
const TITLES = 'titles';

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function newest<T>(index: IDBIndex, range: IDBKeyRange | null, limit: number): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const rows: T[] = [];
    const request = index.openCursor(range, 'prev');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return resolve(rows);
      rows.push(cursor.value);
      if (rows.length === limit) resolve(rows);
      else cursor.continue();
    };
  });
}

function openHistory(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => {
      const messages = open.result.createObjectStore(MESSAGES, { keyPath: ['sessionId', 'id'] });
      messages.createIndex('session', 'sessionId');
      messages.createIndex('byTime', ['sessionId', 'createdAt']);
      const titles = open.result.createObjectStore(TITLES, { keyPath: 'sessionId' });
      titles.createIndex('updated', 'updatedAt');
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

export function createLocalChatHistory(
  scope: CapabilityScope | undefined,
  profileId: string | undefined,
  basePath?: string,
): LocalChatHistory | undefined {
  if (!scope?.userCode || !scope.topUnit || !scope.applicationId || !profileId) return;
  const name = JSON.stringify([
    resolveLocodeApiPrefix(),
    (basePath ?? resolveAgentRuntimeBasePath()).replace(/\/+$/, ''),
    scope.userCode,
    scope.topUnit,
    scope.applicationId,
    profileId,
  ]);
  return new LocalChatHistory('locode:agent-chat:' + name);
}

function compareLines(a: LocalChatLine, b: LocalChatLine) {
  return (
    a.createdAt - b.createdAt ||
    (a.role === b.role ? a.id.localeCompare(b.id) : a.role === 'user' ? -1 : 1)
  );
}

/** Read only the fields the browser can own. A local entry can never supply a tool or a card. */
function textLine(value: LocalChatLine): LocalChatLine | undefined {
  if (
    typeof value?.id !== 'string' ||
    !value.id ||
    (value.role !== 'user' && value.role !== 'assistant') ||
    typeof value.content !== 'string' ||
    !Number.isFinite(value.createdAt) ||
    !Number.isFinite(new Date(value.createdAt).getTime())
  )
    return;
  return { id: value.id, role: value.role, content: value.content, createdAt: value.createdAt };
}

function updateTitle(
  prior: LocalSummary | undefined,
  sessionId: string,
  user: LocalChatLine,
  assistant: LocalChatLine,
): LocalSummary {
  const first = !prior || user.createdAt < prior.startedAt;
  return {
    sessionId,
    title: first ? Array.from(user.content).slice(0, 80).join('') : prior.title,
    startedAt: first ? user.createdAt : prior.startedAt,
    updatedAt: Math.max(prior?.updatedAt ?? 0, assistant.createdAt),
  };
}

export class LocalChatHistory {
  // A blocked database or quota failure still permits ordinary follow-ups in this mounted scope.
  private memory = new Map<string, Map<string, LocalChatLine>>();
  private titles = new Map<string, LocalSummary>();

  constructor(private readonly name: string) {}

  private async transaction<T>(
    stores: string[],
    mode: IDBTransactionMode,
    action: (tx: IDBTransaction) => Promise<T>,
  ): Promise<T> {
    const db = await openHistory(this.name);
    try {
      const tx = db.transaction(stores, mode);
      const committed = new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
        tx.onerror = () => reject(tx.error);
      });
      const work = action(tx).catch((error) => {
        try {
          tx.abort();
        } catch {
          /* The request may have already aborted the transaction. */
        }
        throw error;
      });
      const [value] = await Promise.all([work, committed]);
      return value;
    } finally {
      db.close();
    }
  }

  async saveTurn(
    sessionId: string,
    user: LocalChatLine,
    assistant: LocalChatLine,
  ): Promise<boolean> {
    try {
      await this.transaction([MESSAGES, TITLES], 'readwrite', async (tx) => {
        const messages = tx.objectStore(MESSAGES);
        for (const item of [user, assistant]) messages.put({ sessionId, ...textLine(item) });
        const titles = tx.objectStore(TITLES);
        const prior: LocalSummary | undefined = await result(titles.get(sessionId));
        titles.put(updateTitle(prior, sessionId, user, assistant));
      });
      return true;
    } catch {
      const lines = this.memory.get(sessionId) ?? new Map<string, LocalChatLine>();
      for (const item of [user, assistant]) {
        const line = textLine(item);
        if (line) lines.set(line.id, line);
      }
      this.memory.set(sessionId, lines);
      this.titles.set(
        sessionId,
        updateTitle(this.titles.get(sessionId), sessionId, user, assistant),
      );
      return false;
    }
  }

  async read(sessionId: string, limit?: number): Promise<LocalChatLine[]> {
    let stored: LocalChatLine[] = [];
    try {
      stored = await this.transaction([MESSAGES], 'readonly', (tx) => {
        const messages = tx.objectStore(MESSAGES);
        if (limit === undefined) return result(messages.index('session').getAll(sessionId));
        const range = IDBKeyRange.bound([sessionId, -Infinity], [sessionId, Infinity]);
        return newest<LocalChatLine>(messages.index('byTime'), range, limit);
      });
    } catch {
      /* The live view can continue with its in-memory turns. */
    }
    const merged = new Map<string, LocalChatLine>();
    for (const record of [...stored, ...(this.memory.get(sessionId)?.values() ?? [])]) {
      const line = textLine(record);
      if (line) merged.set(line.id, line);
    }
    const ordered = [...merged.values()].sort(compareLines);
    return limit === undefined ? ordered : ordered.slice(-limit);
  }

  async withTitles(sessions: AgentRuntimeSession[]): Promise<AgentRuntimeSession[]> {
    if (!sessions.length) return [];
    let stored: (LocalSummary | undefined)[] = [];
    try {
      stored = await this.transaction([TITLES], 'readonly', (tx) =>
        Promise.all(
          sessions.map((s) =>
            result<LocalSummary | undefined>(tx.objectStore(TITLES).get(s.sessionId)),
          ),
        ),
      );
    } catch {
      /* No persistent titles available. */
    }
    return sessions.map((s, i) => {
      const title = (stored[i] ?? this.titles.get(s.sessionId))?.title;
      return title &&
        !s.formReference &&
        (!s.workStatus || ['history', 'conversation'].includes(s.workStatus))
        ? { ...s, title }
        : s;
    });
  }

  async offlineSessions(): Promise<AgentRuntimeSession[]> {
    const summaries = new Map(this.titles);
    try {
      const recent = await this.transaction([TITLES], 'readonly', (tx) =>
        newest<LocalSummary>(tx.objectStore(TITLES).index('updated'), null, 20),
      );
      for (const s of recent) summaries.set(s.sessionId, s);
    } catch {
      /* Only the mounted copy may be readable. */
    }
    return [...summaries.values()]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 20)
      .map(({ sessionId, title }) => ({ sessionId, title }));
  }

  async remove(sessionId: string): Promise<boolean> {
    this.memory.delete(sessionId);
    this.titles.delete(sessionId);
    try {
      await this.transaction([MESSAGES, TITLES], 'readwrite', async (tx) => {
        const store = tx.objectStore(MESSAGES);
        const keys = await result(store.index('session').getAllKeys(sessionId));
        for (const key of keys) store.delete(key);
        tx.objectStore(TITLES).delete(sessionId);
      });
      return true;
    } catch {
      return false;
    }
  }
}

export function mergeChatHistory(
  server: AgentRuntimeConversation['messages'],
  local: LocalChatLine[],
) {
  type TimelineLine = Omit<AgentRuntimeConversation['messages'][number], 'createdAt'> & {
    createdAt: number;
  };
  const messages = new Map<string, TimelineLine>();
  for (const entry of local) {
    const line = textLine(entry);
    if (line) messages.set(line.id, line);
  }
  for (const entry of server)
    messages.set(entry.id, { ...entry, createdAt: Date.parse(entry.createdAt) });
  return [...messages.values()].sort(compareLines);
}

export function localHistoryContext(
  lines: LocalChatLine[],
): Array<Pick<LocalChatLine, 'role' | 'content'>> {
  const history: Array<Pick<LocalChatLine, 'role' | 'content'>> = [];
  let remaining = 12_000;
  for (let i = lines.length - 1; i >= 0 && history.length < 12 && remaining > 0; i--) {
    const line = textLine(lines[i]!);
    if (!line?.content.trim()) continue;
    const content = line.content
      .slice(0, Math.min(2000, remaining))
      .replace(/[\uD800-\uDBFF]$/, '');
    if (content) {
      history.unshift({ role: line.role, content });
      remaining -= content.length;
    }
  }
  return history;
}
