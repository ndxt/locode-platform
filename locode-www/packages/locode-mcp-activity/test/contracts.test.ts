import assert from 'node:assert/strict';
import test from 'node:test';

import { isMcpActivityEventV1, parseMcpActivityEventV1 } from '../src/index.js';

const validEvent = {
  schemaVersion: 1,
  eventId: 'event-1',
  operationId: 'operation-1',
  phase: 'succeeded',
  applicationId: 'app-1',
  statusScope: 'scope-1',
  occurredAt: '2026-08-12T01:00:00.000Z',
  toolName: 'locode_artifact_commit',
  targets: [
    {
      targetId: 'page-1',
      kind: 'file',
      fileId: 'file-1',
      surface: 'page',
      action: 'updated',
      focus: { kind: 'schema-node', id: 'button-1' },
    },
  ],
  primaryTargetId: 'page-1',
} as const;

test('parses a valid MCP activity event', () => {
  assert.deepEqual(parseMcpActivityEventV1(validEvent), validEvent);
  assert.equal(isMcpActivityEventV1(validEvent), true);
});

test('rejects arbitrary navigation fields and mismatched envelopes', () => {
  assert.throws(() => parseMcpActivityEventV1({ ...validEvent, commandId: 'evil.run' }));
  assert.throws(() =>
    parseMcpActivityEventV1(validEvent, { applicationId: 'another-application' }),
  );
});

test('requires a primary target to be present in targets', () => {
  assert.throws(() => parseMcpActivityEventV1({ ...validEvent, primaryTargetId: 'missing' }));
});

test('requires failure details only on failed events', () => {
  assert.throws(() => parseMcpActivityEventV1({ ...validEvent, phase: 'failed' }));
  assert.throws(() =>
    parseMcpActivityEventV1({
      ...validEvent,
      failure: { message: 'not allowed for success' },
    }),
  );
});
