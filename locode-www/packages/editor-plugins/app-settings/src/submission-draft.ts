import type { SubmissionItem } from '@locode/specialty/submission-types';
import { submissionText as t } from './specialty-submission';

export interface SubmissionDraft {
  releaseId: string;
  baseSubmissionId?: string | undefined;
  revision: number;
  submissionId: string;
  notes: string;
  permission: string;
  noKnowledgeReason?: string | undefined;
  items: SubmissionItem[];
  checked: string[];
}

const store = 'drafts';
const changes = new EventTarget();
let opening: Promise<IDBDatabase> | undefined;

// V1 stored a preferred release per account/project/round and a draft per release.
// Move the preferred draft to the project key. If several drafts existed, keep the other
// original records intact: V1 recorded no edit times to determine or merge the latest work.
function moveExistingDrafts(rows: IDBObjectStore) {
  const preferred = new Map<string, string>();
  const projects = new Map<string, { key: string[]; draft: SubmissionDraft; preferred: boolean }>();
  const request = rows.openCursor();
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor) {
      for (const [applicationId, { key, draft }] of projects) {
        rows.put(draft, applicationId);
        rows.delete(key);
      }
      return;
    }
    const key = cursor.key as string[];
    // IndexedDB sorts a scope's shorter preference key before its release keys.
    const scope = JSON.stringify(key.slice(0, 3));
    if (key.length === 3) {
      preferred.set(scope, cursor.value as string);
      cursor.delete();
    } else if (key.length === 4) {
      const [, applicationId, round, releaseId] = key as [string, string, string, string];
      const selected = preferred.get(scope) === releaseId;
      const previous = projects.get(applicationId);
      if (!previous || (selected && !previous.preferred)) {
        const draft: SubmissionDraft = { ...cursor.value, releaseId };
        if (round.startsWith('update:')) draft.baseSubmissionId = round.slice('update:'.length);
        projects.set(applicationId, { key, draft, preferred: selected });
      }
    }
    cursor.continue();
  };
}

function database() {
  if (!opening) {
    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('locode-project-knowledge', 2);
      request.onupgradeneeded = (event) => {
        if (event.oldVersion === 0) request.result.createObjectStore(store);
        else moveExistingDrafts(request.transaction!.objectStore(store));
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opening = undefined;
        };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      opening = undefined;
      throw error;
    });
  }
  return opening;
}

async function write<T extends SubmissionDraft | undefined>(
  applicationId: string,
  change: (current?: SubmissionDraft) => T,
) {
  const db = await database();
  const saved = await new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    const rows = tx.objectStore(store);
    const request = rows.get(applicationId);
    let next: T;
    request.onsuccess = () => {
      try {
        next = change(request.result);
        if (next === undefined) rows.delete(applicationId);
        else rows.put(next, applicationId);
      } catch (err) {
        tx.abort();
        reject(err);
      }
    };
    tx.oncomplete = () => resolve(next);
    tx.onabort = () => reject(tx.error);
  });
  changes.dispatchEvent(new Event(applicationId));
  return saved;
}

export const submissionDrafts = {
  async get(applicationId: string): Promise<SubmissionDraft | undefined> {
    const db = await database();
    return new Promise((resolve, reject) => {
      const request = db.transaction(store).objectStore(store).get(applicationId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  },
  save: (applicationId: string, draft: SubmissionDraft) => write(applicationId, () => draft),
  update: (applicationId: string, change: (draft: SubmissionDraft) => SubmissionDraft) =>
    write(applicationId, (saved) => {
      if (!saved) throw new Error(t('draftUnavailable'));
      return change(saved);
    }),
  clear: (applicationId: string) => write(applicationId, () => undefined),
  subscribe(applicationId: string, callback: () => void) {
    changes.addEventListener(applicationId, callback);
    return () => changes.removeEventListener(applicationId, callback);
  },
};
