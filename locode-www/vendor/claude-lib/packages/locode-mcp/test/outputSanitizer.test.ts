import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeLocodeMcpMessage, sanitizeLocodeMcpOutput } from '../src/outputSanitizer.js';

test('sanitizeLocodeMcpOutput recursively removes credentials without removing userName', () => {
  const output = sanitizeLocodeMcpOutput({
    serviceId: 'db1',
    username: 'database-user',
    password: 'database-password',
    userName: '张凯',
    nested: {
      accessToken: 'database-token',
      secret: 'database-secret',
      connectionString: 'Server=database.internal;Password=unsafe',
    },
    rows: [
      {
        authorization: 'Bearer unsafe-token',
        jdbcUrl: 'jdbc:mysql://database.internal/business',
        description: '业务数据库',
      },
    ],
  });

  assert.deepEqual(output, {
    serviceId: 'db1',
    userName: '张凯',
    nested: {},
    rows: [{ description: '业务数据库' }],
  });
});

test('sanitizeLocodeMcpMessage redacts PAT, bearer credentials, and embedded connection strings', () => {
  const message = sanitizeLocodeMcpMessage(
    'Authorization: Bearer abc.def; token=loc_pat_token.secret; url=mysql://db-user:db-pass@db.internal/app',
  );

  assert.equal(message.includes('abc.def'), false);
  assert.equal(message.includes('loc_pat_token.secret'), false);
  assert.equal(message.includes('db-user:db-pass'), false);
  assert.match(message, /Bearer \[REDACTED\]/);
  assert.match(message, /loc_pat_\[REDACTED\]/);
});
