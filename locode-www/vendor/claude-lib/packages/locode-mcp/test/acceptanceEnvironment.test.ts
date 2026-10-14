import assert from 'node:assert/strict';
import test from 'node:test';
import {
  acceptanceAccount,
  acceptanceBaseUrl,
  acceptanceUserCode,
} from './acceptanceEnvironment.js';

test('historical acceptance rejects absent private configuration before any request', () => {
  const names = [
    'LOCODE_ACCEPTANCE_D_USERNAME',
    'LOCODE_ACCEPTANCE_D_PASSWORD',
    'LOCODE_ACCEPTANCE_B_USER_CODE',
    'LOCODE_ACCEPTANCE_BASE_URL',
  ];
  const previous = names.map((name) => process.env[name]);
  try {
    names.forEach((name) => delete process.env[name]);
    assert.throws(() => acceptanceAccount('D'), /LOCODE_ACCEPTANCE_D_USERNAME/);
    assert.throws(() => acceptanceUserCode('B'), /LOCODE_ACCEPTANCE_B_USER_CODE/);
    assert.throws(() => acceptanceBaseUrl(), /LOCODE_ACCEPTANCE_BASE_URL/);
    process.env.LOCODE_ACCEPTANCE_D_USERNAME = 'fixture-developer';
    assert.throws(() => acceptanceAccount('D'), /LOCODE_ACCEPTANCE_D_PASSWORD/);
    process.env.LOCODE_ACCEPTANCE_D_PASSWORD = 'fixture-password';
    assert.deepEqual(acceptanceAccount('D'), ['D', 'fixture-developer', 'fixture-password']);
    process.env.LOCODE_ACCEPTANCE_BASE_URL = 'https://fixture.example';
    assert.equal(acceptanceBaseUrl(), 'https://fixture.example');
    process.env.LOCODE_ACCEPTANCE_BASE_URL = 'https://user:password@fixture.example';
    assert.throws(() => acceptanceBaseUrl(), /without credentials/);
    assert.throws(() => acceptanceAccount('../'), /Unknown acceptance role/);
  } finally {
    names.forEach((name, index) => {
      if (previous[index] === undefined) delete process.env[name];
      else process.env[name] = previous[index];
    });
  }
});
