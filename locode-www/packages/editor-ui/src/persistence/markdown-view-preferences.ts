import type { PluginPersistenceService } from '@shenbi/editor-plugin-api';
import { WORKSPACE_PREFERENCES_NAMESPACE } from './workspace-persistence';

export type MarkdownViewMode = 'source' | 'split' | 'preview';

export interface MarkdownViewPreferencesScope {
  topUnit?: string | undefined;
  userCode?: string | undefined;
  applicationId?: string | undefined;
}

export interface MarkdownViewPreferences {
  openDocument(documentId: string): Promise<MarkdownViewMode>;
  setMode(documentId: string, mode: MarkdownViewMode): Promise<void>;
  pruneExpired(): Promise<void>;
}

export const MARKDOWN_VIEW_PREFERENCES_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface StoredMarkdownViewPreference {
  mode: MarkdownViewMode;
  expiresAt: number;
}

type StoredMarkdownViewPreferences = Record<string, StoredMarkdownViewPreference>;

interface PreferenceQueue {
  tail: Promise<void>;
}

const MARKDOWN_VIEW_PREFERENCES_KEY = 'markdown-view-modes';
const preferenceQueues = new WeakMap<PluginPersistenceService, PreferenceQueue>();

function isMarkdownViewMode(value: unknown): value is MarkdownViewMode {
  return value === 'source' || value === 'split' || value === 'preview';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validDocumentId(documentId: string): boolean {
  return typeof documentId === 'string' && documentId.trim().length > 0;
}

function validPreferenceKey(key: string): boolean {
  try {
    const identity: unknown = JSON.parse(key);
    return (
      Array.isArray(identity) &&
      identity.length === 4 &&
      identity.slice(0, 3).every((value) => value === null || typeof value === 'string') &&
      validDocumentId(identity[3]) &&
      JSON.stringify(identity) === key
    );
  } catch {
    return false;
  }
}

function pruneRecords(value: unknown, now: number): StoredMarkdownViewPreferences {
  const records: StoredMarkdownViewPreferences = Object.create(null);
  if (!isRecord(value)) return records;
  for (const [key, preference] of Object.entries(value)) {
    if (
      validPreferenceKey(key) &&
      isRecord(preference) &&
      isMarkdownViewMode(preference.mode) &&
      typeof preference.expiresAt === 'number' &&
      Number.isFinite(preference.expiresAt) &&
      preference.expiresAt > now
    ) {
      records[key] = { mode: preference.mode, expiresAt: preference.expiresAt };
    }
  }
  return records;
}

/** Local document presentation preferences; never writes document contents or shared workspace data. */
export function createMarkdownViewPreferences(
  persistence: PluginPersistenceService,
  scope: MarkdownViewPreferencesScope,
  now: () => number = Date.now,
): MarkdownViewPreferences {
  const identity = [scope.topUnit ?? null, scope.userCode ?? null, scope.applicationId ?? null];
  let queue = preferenceQueues.get(persistence);
  if (!queue) {
    queue = { tail: Promise.resolve() };
    preferenceQueues.set(persistence, queue);
  }
  const sharedQueue = queue;

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const pending = sharedQueue.tail.then(operation);
    // A failed preference write must not prevent the next interaction from trying again.
    sharedQueue.tail = pending.then(
      () => undefined,
      () => undefined,
    );
    return pending;
  }

  async function readRecords(timestamp: number): Promise<StoredMarkdownViewPreferences> {
    return pruneRecords(
      await persistence.getJSON<unknown>(
        WORKSPACE_PREFERENCES_NAMESPACE,
        MARKDOWN_VIEW_PREFERENCES_KEY,
      ),
      timestamp,
    );
  }

  async function saveRecords(records: StoredMarkdownViewPreferences): Promise<void> {
    if (Object.keys(records).length === 0) {
      await persistence.remove(WORKSPACE_PREFERENCES_NAMESPACE, MARKDOWN_VIEW_PREFERENCES_KEY);
    } else {
      await persistence.setJSON(
        WORKSPACE_PREFERENCES_NAMESPACE,
        MARKDOWN_VIEW_PREFERENCES_KEY,
        records,
      );
    }
  }

  return {
    openDocument(documentId) {
      return enqueue(async () => {
        if (!validDocumentId(documentId))
          throw new TypeError('A Markdown document ID is required.');
        const timestamp = now();
        const records = await readRecords(timestamp);
        const key = JSON.stringify([...identity, documentId]);
        const mode = records[key]?.mode ?? 'source';
        records[key] = { mode, expiresAt: timestamp + MARKDOWN_VIEW_PREFERENCES_TTL_MS };
        await saveRecords(records);
        return mode;
      });
    },
    setMode(documentId, mode) {
      return enqueue(async () => {
        if (!validDocumentId(documentId))
          throw new TypeError('A Markdown document ID is required.');
        if (!isMarkdownViewMode(mode)) throw new TypeError('Invalid Markdown view mode.');
        const timestamp = now();
        const records = await readRecords(timestamp);
        records[JSON.stringify([...identity, documentId])] = {
          mode,
          expiresAt: timestamp + MARKDOWN_VIEW_PREFERENCES_TTL_MS,
        };
        await saveRecords(records);
      });
    },
    pruneExpired() {
      return enqueue(async () => saveRecords(await readRecords(now())));
    },
  };
}
