import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workItemStatus } from '../src/runtimeWorkItems.ts';
const now = '2026-09-22T12:00:00Z';
const future = '2026-09-23T12:00:00Z';
const past = '2026-09-21T12:00:00Z';
test('work status preserves uncertainty, async acceptance and policy/expiry boundaries', () => {
  const status = (work: unknown) => workItemStatus(work, 'current', now);
  assert.equal(status(undefined), 'history');
  assert.equal(status({ form: { executionStatus: 'received' } }), 'unknown');
  assert.equal(status({}), 'conversation');
  assert.equal(status({ form: { expiresAt: future, parameterStatus: 'ready' } }), 'ready');
  assert.equal(
    status({ form: { expiresAt: future, parameterStatus: 'needs_input' } }),
    'needs_input',
  );
  assert.equal(status({ form: { expiresAt: past, parameterStatus: 'ready' } }), 'expired');
  assert.equal(status({ form: { expiresAt: future } }), 'draft');
  assert.equal(status({ turnLeaseUntil: future }), 'responding');
  assert.equal(status({ turnLeaseUntil: past }), 'interrupted');
  assert.equal(status({ policyDigest: 'old' }), 'configuration_changed');
  assert.equal(
    status({ form: { executionStatus: 'received', resultCode: 0, asyncRun: true } }),
    'accepted',
  );
  assert.equal(status({ form: { executionStatus: 'received', resultCode: 0 } }), 'receipt');
  assert.equal(status({ form: { executionStatus: 'received', resultCode: 701 } }), 'rejected');
  assert.equal(
    status({ form: { executionStatus: 'submitting' }, turnLeaseUntil: future }),
    'submitting',
  );
  assert.equal(
    status({ form: { executionStatus: 'submitting' }, turnLeaseUntil: past }),
    'unknown',
  );
  assert.equal(
    status({ form: { executionStatus: 'unknown', expiresAt: past }, policyDigest: 'old' }),
    'unknown',
  );
});
