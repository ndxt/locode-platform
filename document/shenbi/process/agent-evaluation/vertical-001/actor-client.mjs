import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { LocodeBackendClient } = await import(
  new URL(
    '../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/dist/index.js',
    import.meta.url,
  )
);
const users = { A: 'Urlk7ejo', B: 'Uscubjwi', U: 'U5qoqkot' };

// Existing documented development accounts only. Passwords/tokens never leave memory.
export async function connectActor(role) {
  assert.ok(Object.hasOwn(users, role), 'Unsupported evaluation actor');
  const text = await readFile(
    new URL('../../../../model-design/process/test-ontplogy-case.md', import.meta.url),
    'utf8',
  );
  const account = text.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
  assert.ok(account, 'Documented evaluation account is missing');
  const baseUrl = 'http://localhost:8080';
  const response = await fetch(`${baseUrl}/apis/sys/auth/testLogin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({
      username: account[1],
      password: account[2].trim(),
      topUnit: 'Toftxj8v',
      loginSource: 'vertical-evaluation',
    }),
    signal: AbortSignal.timeout(45000),
  });
  const login = await response.json();
  const token = response.headers.get('x-auth-token');
  assert.ok(response.ok && login.code === 0 && token, 'Evaluation login was not successful');
  assert.equal(login.data?.userCode, users[role], 'Evaluation actor identity does not match');
  const client = new LocodeBackendClient({
    baseUrl,
    apiPrefix: '/apis',
    auth: { kind: 'session', token },
  });
  return { userCode: users[role], client };
}
