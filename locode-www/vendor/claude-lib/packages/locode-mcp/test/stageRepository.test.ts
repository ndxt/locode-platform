import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileStageRepository } from '../src/fileStageRepository.js';
import {
  createStageAuthContextHash,
  createStageRecord,
  MemoryStageRepository,
} from '../src/stageRepository.js';
import { sha256Hex } from '../src/sha256.js';

test('browser-safe SHA-256 implementation matches standard vectors', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  assert.equal(
    sha256Hex('The quick brown fox jumps over the lazy dog'),
    'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592',
  );
});

test('stage auth context hashes isolate tokens and status scopes without persisting secrets', () => {
  const first = createStageAuthContextHash('app-1', 'secret-token', 'scope-a');
  const second = createStageAuthContextHash('app-1', 'other-token', 'scope-a');
  const third = createStageAuthContextHash('app-1', 'secret-token', 'scope-b');

  assert.notEqual(first, second);
  assert.notEqual(first, third);
  assert.equal(first.includes('secret-token'), false);
});

test('bearer stage ownership is domain-separated while session hashes stay compatible', () => {
  const legacySession = createStageAuthContextHash('app-1', 'secret-token', 'scope-a');
  const explicitSession = createStageAuthContextHash('app-1', 'secret-token', 'scope-a', 'session');
  const bearer = createStageAuthContextHash('app-1', 'secret-token', 'scope-a', 'bearer');

  assert.equal(explicitSession, legacySession);
  assert.notEqual(bearer, legacySession);
});

test('FileStageRepository persists stages across instances and serializes leases', async () => {
  const root = await mkdtemp(join(tmpdir(), 'locode-stage-repository-'));
  try {
    const first = new FileStageRepository(root);
    const record = createStageRecord({
      id: 'stage-1',
      kind: 'artifact',
      applicationId: 'app-1',
      payload: { value: 1 },
      stepIds: ['write'],
    });
    await first.put(record);

    const second = new FileStageRepository(root);
    assert.deepEqual(await second.get('stage-1'), record);
    const updatedRecord = {
      ...record,
      payload: { value: 2 },
      updatedAt: new Date(Date.parse(record.updatedAt) + 1_000).toISOString(),
    };
    await first.update(updatedRecord);
    assert.deepEqual(await second.get('stage-1'), updatedRecord);

    const order: string[] = [];
    let active = 0;
    let maxActive = 0;
    const enter = () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
    };
    const leave = () => {
      active -= 1;
    };
    await Promise.all([
      first.withLease('stage-1', async () => {
        enter();
        order.push('first:start');
        await new Promise((resolve) => setTimeout(resolve, 20));
        order.push('first:end');
        leave();
      }),
      second.withLease('stage-1', async () => {
        enter();
        order.push('second');
        leave();
      }),
    ]);
    assert.equal(maxActive, 1);
    assert.equal(order.includes('first:start'), true);
    assert.equal(order.includes('first:end'), true);
    assert.equal(order.includes('second'), true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

for (const repositoryKind of ['memory', 'file']) {
  test(`${repositoryKind} cleanup preserves expired uncertain/fenced evidence and expires ordinary stages`, async () => {
    const root = await mkdtemp(join(tmpdir(), 'locode-stage-expiry-'));
    try {
      const repository =
        repositoryKind === 'file' ? new FileStageRepository(root) : new MemoryStageRepository();
      for (const state of ['pending', 'failed', 'closed-not-committed', 'completed'] as const) {
        const record = createStageRecord({
          id: state,
          kind: 'artifact',
          applicationId: 'app1',
          payload: [],
          stepIds: [],
        });
        record.state = state;
        record.expiresAt = '2000-01-01T00:00:00Z';
        if (state === 'failed' || state === 'closed-not-committed') {
          record.workspaceCommitPending = true;
          record.preparedRequest = { original: 'unchanged' };
        }
        await repository.put(record);
      }
      await repository.cleanup();
      assert.equal(await repository.get('pending'), undefined);
      assert.equal(await repository.get('completed'), undefined);
      for (const state of ['failed', 'closed-not-committed']) {
        const retained = await repository.get(state);
        assert.equal(retained?.workspaceCommitPending, true);
        assert.deepEqual(retained?.preparedRequest, { original: 'unchanged' });
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
}

test('file cleanup shares the dispatch lease before deciding whether evidence can expire', async () => {
  const root = await mkdtemp(join(tmpdir(), 'locode-stage-expiry-lease-'));
  try {
    const repository = new FileStageRepository(root);
    const record = createStageRecord({
      id: 'dispatch',
      kind: 'artifact',
      applicationId: 'app1',
      payload: [],
      stepIds: [],
    });
    record.expiresAt = '2000-01-01T00:00:00Z';
    await repository.put(record);
    let entered!: () => void;
    const enter = new Promise<void>((resolve) => {
      entered = resolve;
    });
    let continueDispatch!: () => void;
    const resume = new Promise<void>((resolve) => {
      continueDispatch = resolve;
    });
    const dispatch = repository.withLease('dispatch', async () => {
      entered();
      await resume;
      record.workspaceCommitPending = true;
      await repository.update(record);
    });
    await enter;
    const cleanup = new FileStageRepository(root).cleanup();
    continueDispatch();
    await Promise.all([dispatch, cleanup]);
    assert.equal((await repository.get('dispatch'))?.workspaceCommitPending, true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

for (const kind of ['memory', 'file']) {
  test(`${kind} native uncertain-write query uses only frozen identities and preserves records`, async () => {
    const root = await mkdtemp(join(tmpdir(), 'locode-native-query-'));
    try {
      const repository =
        kind === 'memory' ? new MemoryStageRepository() : new FileStageRepository(root);
      const record = createStageRecord({
        id: 'original',
        kind: 'artifact',
        applicationId: 'app',
        payload: [{ fileId: 'file1', path: 'Folder/File.md', input: { content: 'private body' } }],
      });
      record.state = 'failed';
      record.workspaceCommitPending = true;
      record.preparedRequest = {
        operationId: 'original-operation',
        operations: [
          {
            nodeId: 'node1',
            node: { id: 'node1', parentId: 'folder1', remoteId: 'file1' },
            draft: { private: 'body' },
          },
        ],
      };
      await repository.put(record);
      const restarted = kind === 'file' ? new FileStageRepository(root) : repository;
      assert.equal(
        (await restarted.findUncertainWrites({ applicationId: 'app', fileIds: ['file1'] })).length,
        1,
      );
      assert.equal(
        (await restarted.findUncertainWrites({ applicationId: 'app', nodeIds: ['folder1'] }))
          .length,
        1,
      );
      assert.equal(
        (await restarted.findUncertainWrites({ applicationId: 'app', paths: ['Folder'] })).length,
        1,
      );
      assert.deepEqual(
        await restarted.findUncertainWrites({ applicationId: 'app', fileIds: ['unrelated'] }),
        [],
      );
      assert.deepEqual(await restarted.findUncertainWrites({ applicationId: 'other-app' }), []);
      const scopes = await restarted.findUncertainWrites({ applicationId: 'app' });
      assert.equal(JSON.stringify(scopes).includes('private body'), false);
      assert.deepEqual(await restarted.get(record.id), record);
      record.workspaceCommitPending = undefined;
      await repository.update(record);
      assert.deepEqual(await restarted.findUncertainWrites({ applicationId: 'app' }), []);
      await repository.delete(record.id);
      assert.deepEqual(await restarted.findUncertainWrites({ applicationId: 'app' }), []);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
}
