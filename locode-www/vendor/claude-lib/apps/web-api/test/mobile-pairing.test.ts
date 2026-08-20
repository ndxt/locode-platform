import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MobileAgentPairingService, MobilePairingError } from '../src/mobilePairing.js';

function createService(nowRef = { value: 1_000 }) {
  return new MobileAgentPairingService({
    ttlMs: 5_000,
    now: () => nowRef.value,
    authValidator: async ({ expectedUserCode }) => ({ userCode: expectedUserCode }),
  });
}

test('creates and claims a pairing once', async () => {
  const service = createService();
  const pairing = service.createPairing({
    baseUrl: 'https://example.test/locode/shenbi',
    projectId: 'project-a',
    sessionId: 'session-a',
    userCode: 'u001',
    userName: 'User 001',
  });

  assert.equal(pairing.qrPayload.type, 'locode-agent-pair');
  assert.equal(pairing.qrPayload.projectId, 'project-a');

  const claimed = await service.claimPairing({
    pairingId: pairing.pairingId,
    pairingCode: pairing.pairingCode,
    token: 'token',
  });

  assert.equal(claimed.projectId, 'project-a');
  assert.equal(claimed.sessionId, 'session-a');
  assert.match(claimed.wsUrl, /^wss:\/\/example\.test\/locode\/shenbi\/api\/agent\/mobile\/ws$/);

  await assert.rejects(
    () =>
      service.claimPairing({
        pairingId: pairing.pairingId,
        pairingCode: pairing.pairingCode,
        token: 'token',
      }),
    (error) => error instanceof MobilePairingError && error.status === 409,
  );
});

test('expires pairings by ttl', async () => {
  const nowRef = { value: 1_000 };
  const service = createService(nowRef);
  const pairing = service.createPairing({
    projectId: 'project-a',
    sessionId: 'session-a',
    userCode: 'u001',
  });

  nowRef.value = 7_000;

  await assert.rejects(
    () =>
      service.claimPairing({
        pairingId: pairing.pairingId,
        pairingCode: pairing.pairingCode,
        token: 'token',
      }),
    (error) => error instanceof MobilePairingError && error.status === 404,
  );
});

test('host disconnect invalidates pairing', async () => {
  const service = createService();
  const pairing = service.createPairing({
    projectId: 'project-a',
    sessionId: 'session-a',
    userCode: 'u001',
  });

  service.disconnectHost(pairing.pairingId);

  assert.equal(service.getPairing(pairing.pairingId), undefined);
});

test('rejects claims from mismatched users', async () => {
  const service = new MobileAgentPairingService({
    authValidator: async () => ({ userCode: 'u002' }),
  });
  const pairing = service.createPairing({
    projectId: 'project-a',
    sessionId: 'session-a',
    userCode: 'u001',
  });

  await assert.rejects(
    () =>
      service.claimPairing({
        pairingId: pairing.pairingId,
        pairingCode: pairing.pairingCode,
        token: 'token',
      }),
    (error) => error instanceof MobilePairingError && error.status === 403,
  );
});
