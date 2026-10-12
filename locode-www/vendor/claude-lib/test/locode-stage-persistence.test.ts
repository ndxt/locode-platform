import 'fake-indexeddb/auto';
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { IndexedDbStageRepository } from '../packages/locode-bridge/src/indexedDbStageRepository.js';
import { createStageRecord } from '../packages/locode-mcp/src/stageRepository.js';

test('browser expiry preserves permission and workspace unknown-write evidence across instances', async () => {
  const repository = new IndexedDbStageRepository();
  const ids: string[] = [];
  for (const kind of ['permission', 'artifact', 'ordinary'] as const) {
    const id = `expiry-${kind}-${Date.now()}`;
    ids.push(id);
    const record = createStageRecord({
      id,
      kind: kind === 'ordinary' ? 'artifact' : kind,
      applicationId: 'app1',
      payload: { original: kind },
    });
    record.expiresAt = new Date(0).toISOString();
    if (kind === 'permission') record.permissionWritePending = true;
    if (kind === 'artifact') record.workspaceCommitPending = true;
    await repository.put(record);
  }
  await repository.cleanup();
  const restarted = new IndexedDbStageRepository();
  assert.equal((await restarted.get(ids[0]))?.permissionWritePending, true);
  assert.equal((await restarted.get(ids[1]))?.workspaceCommitPending, true);
  assert.equal(await restarted.get(ids[2]), undefined);
  for (const id of ids) await restarted.delete(id);
});
