import assert from 'node:assert/strict';
import test from 'node:test';
import { LatestWorkspaceRefresh } from '../src/workspaceRefresh.js';

test('a late old list cannot overwrite a newer list or remove its attachments', async () => {
  const refresh = new LatestWorkspaceRefresh();
  let release!: (files: string[]) => void;
  const old = new Promise<string[]>((resolve) => {
    release = resolve;
  });
  let visible: string[] = [];
  let attachments = ['new.api.json'];
  const apply = (files: string[]) => {
    visible = files;
    attachments = attachments.filter((file) => files.includes(file));
  };
  const pending = refresh.run(
    () => true,
    () => old,
    apply,
  );
  await refresh.run(
    () => true,
    async () => ['new.api.json'],
    apply,
  );
  release(['old.api.json']);
  await pending;
  assert.deepEqual(visible, ['new.api.json']);
  assert.deepEqual(attachments, ['new.api.json']);
});

test('switching projects suppresses both a late list and already-running attachment pruning', async () => {
  const refresh = new LatestWorkspaceRefresh();
  let project = 'old';
  let release!: () => void;
  const pruning = new Promise<void>((resolve) => {
    release = resolve;
  });
  let attachments = ['current.page.json'];
  const old = refresh.run(
    () => project === 'old',
    async () => ['old.page.json'],
    async (_, isCurrent) => {
      await pruning;
      if (isCurrent()) attachments = [];
    },
  );
  await Promise.resolve();
  project = 'current';
  release();
  await old;
  assert.deepEqual(attachments, ['current.page.json']);
  let reads = 0;
  await refresh.run(
    () => project === 'old',
    async () => {
      reads += 1;
      return [];
    },
    () => {},
  );
  assert.equal(reads, 0);
});
