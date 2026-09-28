import test from 'node:test';
import assert from 'node:assert/strict';
import { LocodeBackendError } from '../src/client.js';
import { workspaceCommitFailure } from '../src/workspaceCommitFailure.js';

const request = { operationId: 'op1', transactionId: 'tx1', baseRevision: '5', operations: [] };

test('confirmed CAS rejection instructs restaging and preserves revision and conflict identity', () => {
  const error = workspaceCommitFailure(
    new LocodeBackendError('版本变化', 409, {
      code: 409,
      data: {
        object: {
          code: 'WORKSPACE_CONFLICT',
          status: 'conflict',
          currentRevision: '7',
          conflicts: [
            {
              nodeId: 'n1',
              field: 'contentRevision',
              expected: '5',
              actual: '7',
              draft: 'private',
            },
          ],
        },
      },
    }),
    'stage1',
    'app1',
    request,
  );
  assert.equal(error.diagnostic.code, 'WORKSPACE_STAGE_STALE');
  assert.equal(error.diagnostic.recovery, 'read-diff-restage');
  assert.equal(error.diagnostic.outcome, 'rejected');
  assert.equal(error.diagnostic.baseRevision, '5');
  assert.equal(error.diagnostic.currentRevision, '7');
  assert.deepEqual(error.diagnostic.conflicts, [
    { nodeId: 'n1', field: 'contentRevision', expected: '5', actual: '7' },
  ]);
  assert.equal(JSON.stringify(error.diagnostic).includes('private'), false);
});

test('wrapped business rejection preserves file/module identity and gives module recovery', () => {
  const error = workspaceCommitFailure(
    new LocodeBackendError(
      '模块无效',
      200,
      {
        code: 611,
        data: {
          object: {
            status: 'rejected',
            code: 'WORKSPACE_ARTIFACT_VALIDATION_FAILED',
            nodeId: 'node-api',
            remoteId: 'api1',
            fileType: 'api',
            currentRevision: '5',
            businessCode: 611,
            cause: {
              code: 'ARTIFACT_MODULE_INVALID',
              moduleId: 'foreign',
              field: 'moduleId',
              sql: 'private',
            },
          },
        },
      },
      611,
      'business',
    ),
    'stage1',
    'app1',
    request,
  );
  assert.equal(error.diagnostic.recovery, 'select-module-restage');
  assert.equal(error.diagnostic.remoteId, 'api1');
  assert.equal(error.diagnostic.nodeId, 'node-api');
  assert.equal(error.diagnostic.moduleId, 'foreign');
  assert.equal(error.diagnostic.causeCode, 'ARTIFACT_MODULE_INVALID');
  assert.equal(JSON.stringify(error.diagnostic).includes('private'), false);
});

test('lost transport and server failure never claim rollback and retry the same stage', () => {
  for (const failure of [
    new Error('connection lost'),
    new LocodeBackendError('Bad gateway', 502),
    new LocodeBackendError('Upstream failure with a business code', 502, { code: 611 }, 611),
  ]) {
    const error = workspaceCommitFailure(failure, 'stage1', 'app1', request);
    assert.equal(error.diagnostic.code, 'WORKSPACE_COMMIT_UNCERTAIN');
    assert.equal(error.diagnostic.outcome, 'unknown');
    assert.equal(error.diagnostic.recovery, 'retry-same-stage');
    assert.equal(error.diagnostic.operationId, 'op1');
    assert.equal(error.diagnostic.stageId, 'stage1');
  }
});

test('HTTP 200 business conflict keeps the original stage identity and requires fresh readback', () => {
  const error = workspaceCommitFailure(
    new LocodeBackendError('Conflict', 200, { code: 409 }, 409, 'business'),
    'stage1',
    'app1',
    request,
  );
  assert.equal(error.diagnostic.code, 'WORKSPACE_STAGE_STALE');
  assert.equal(error.diagnostic.recovery, 'read-diff-restage');
  assert.equal(error.diagnostic.stageId, 'stage1');
});

test('idempotency mismatch is not reported as an ordinary stale content stage', () => {
  const error = workspaceCommitFailure(
    new LocodeBackendError('operation ID reused', 409, {
      data: { object: { code: 'WORKSPACE_IDEMPOTENCY_MISMATCH', status: 'conflict' } },
    }),
    'stage1',
    'app1',
    request,
  );
  assert.equal(error.diagnostic.code, 'WORKSPACE_IDEMPOTENCY_MISMATCH');
  assert.equal(error.diagnostic.recovery, 'repair-artifact-restage');
});
