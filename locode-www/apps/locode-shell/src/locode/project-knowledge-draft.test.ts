import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SubmissionDraft } from '../../../../packages/editor-plugins/app-settings/src/submission-draft';

const draft: SubmissionDraft = {
  submissionId: 'reserve',
  releaseId: 'v1',
  revision: 0,
  notes: 'note',
  permission: 'public',
  items: [],
  checked: [],
};

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.resetModules();
});

afterEach(() => vi.unstubAllGlobals());

it('keeps one current draft per project and clears only that project after submission', async () => {
  const { submissionDrafts } =
    await import('../../../../packages/editor-plugins/app-settings/src/submission-draft');
  const listener = vi.fn();
  const unsubscribe = submissionDrafts.subscribe('app', listener);
  await submissionDrafts.save('other-app', draft);
  expect(listener).not.toHaveBeenCalled();
  await submissionDrafts.save('app', draft);
  await Promise.all([
    submissionDrafts.update('app', (d) => ({ ...d, releaseId: 'v2', notes: 'edited' })),
    submissionDrafts.update('app', (d) => ({ ...d, permission: 'confirmed' })),
  ]);
  expect(await submissionDrafts.get('app')).toEqual({
    ...draft,
    releaseId: 'v2',
    notes: 'edited',
    permission: 'confirmed',
  });
  expect(listener).toHaveBeenCalledTimes(3);
  unsubscribe();
  await submissionDrafts.clear('app');
  expect(await submissionDrafts.get('app')).toBeUndefined();
  await expect(submissionDrafts.update('app', (d) => d)).rejects.toThrow();
  expect(await submissionDrafts.get('other-app')).toEqual(draft);
  expect(listener).toHaveBeenCalledTimes(3);
});

it('upgrades existing drafts in place and preserves extra release copies', async () => {
  const request = indexedDB.open('locode-project-knowledge', 1);
  const oldDraft = {
    submissionId: 'reserve',
    revision: 0,
    notes: 'existing edits',
    permission: 'public',
    items: [{ itemId: 'existing' }],
    checked: ['existing'],
  };
  const scope = ['first-user', 'project', 'update:published-round'];
  await new Promise<void>((resolve, reject) => {
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('drafts');
      store.put('v2', scope);
      store.put({ ...oldDraft, notes: 'other release copy' }, [...scope, 'v1']);
      store.put(oldDraft, [...scope, 'v2']);
      store.put(oldDraft, ['second-user', 'other-project', 'first', 'v3']);
    };
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
    request.onerror = () => reject(request.error);
  });
  const { submissionDrafts } =
    await import('../../../../packages/editor-plugins/app-settings/src/submission-draft');
  expect(await submissionDrafts.get('project')).toEqual({
    ...oldDraft,
    releaseId: 'v2',
    baseSubmissionId: 'published-round',
  });
  expect(await submissionDrafts.get('other-project')).toEqual({ ...oldDraft, releaseId: 'v3' });
  await submissionDrafts.clear('project');

  const inspect = indexedDB.open('locode-project-knowledge');
  const stored = await new Promise<unknown[]>((resolve, reject) => {
    inspect.onsuccess = () => {
      const rows = inspect.result.transaction('drafts').objectStore('drafts').getAll();
      rows.onsuccess = () => {
        inspect.result.close();
        resolve(rows.result);
      };
      rows.onerror = () => reject(rows.error);
    };
    inspect.onerror = () => reject(inspect.error);
  });
  expect(stored).toEqual([
    { ...oldDraft, releaseId: 'v3' },
    { ...oldDraft, notes: 'other release copy' },
  ]);
});
