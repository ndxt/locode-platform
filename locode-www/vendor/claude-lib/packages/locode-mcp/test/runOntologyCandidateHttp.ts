import { acceptanceAccount, acceptanceBaseUrl } from './acceptanceEnvironment.js';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const acceptanceOrigin = acceptanceBaseUrl();
const root = new URL('../../../../../../', import.meta.url);
const app = 'TestOnt01',
  moduleId = 'ijMR5mihToOJWwyoEmzkPA';
const base = '/app/ontology/candidates/' + app + '/' + moduleId;
const checks: string[] = [];
async function session(role: string) {
  const account = acceptanceAccount(role);
  assert.ok(account, 'Missing test account');
  let token: string | null = null;
  let expectedGeneration: string | undefined;
  const request = async (path: string, method = 'GET', body?: unknown) => {
    const response = await fetch(`${acceptanceOrigin}/apis` + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Origin: acceptanceOrigin,
        ...(token ? { 'x-auth-token': token } : {}),
        ...(method !== 'GET' && path !== '/sys/auth/testLogin'
          ? { 'X-Project-Generation': expectedGeneration! }
          : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30000),
    });
    if (path.endsWith('/testLogin')) token = response.headers.get('x-auth-token');
    return { http: response.status, ...(await response.json()) };
  };
  const login = await request('/sys/auth/testLogin', 'POST', {
    username: account[1],
    password: account[2].trim(),
    topUnit: 'Toftxj8v',
    loginSource: 'ontology-candidate-http',
  });
  assert.equal(login.code, 0);
  assert.ok(token);
  if (role === 'D') {
    const workspace = await request(`/app/workspace/${app}/snapshot`);
    assert.equal(workspace.code, 0);
    assert.ok(
      typeof workspace.data?.generation === 'string' &&
        /^(0|[1-9]\d*)$/.test(workspace.data.generation),
    );
    expectedGeneration = workspace.data.generation;
  }
  return request;
}
const developer = await session('D');
const applicant = await session('A');
const id = 'technical-http-review-fixture';
const existing = await developer(`${base}/${id}`);
assert.equal(existing.code, 0);
const version = existing.data?.revision ?? 0;
const saved = await developer(`${base}/${id}`, 'PUT', {
  baseVersion: version,
  category: 'actions',
  content: {
    id: 'technicalFixture',
    description: 'HTTP persistence test only; not a business action',
    iteration: version + 1,
  },
  evidence: { purpose: 'isolated technical regression; never select for business generation' },
});
assert.equal(saved.code, 0);
assert.equal(saved.data.status, 'pending');
checks.push('developer-save-pending');
const conflict = await developer(`${base}/${id}`, 'PUT', {
  baseVersion: version,
  category: 'actions',
  content: { id: 'technicalFixture' },
  evidence: { purpose: 'stale revision test' },
});
assert.notEqual(conflict.code, 0);
checks.push('stale-save-rejected');
const deferred = await developer(`${base}/${id}/decision`, 'POST', {
  baseVersion: saved.data.revision,
  contentHash: saved.data.contentHash,
  decision: 'deferred',
  reason: 'Technical HTTP fixture; excluded from business generation',
});
assert.equal(deferred.code, 0);
assert.equal(deferred.data.status, 'deferred');
checks.push('deferred-review-persisted');
const listing = await developer(`${base}?limit=200`);
assert.equal(listing.code, 0);
assert.ok(
  listing.data.candidates.some(
    (item: any) => item.candidateId === id && item.status === 'deferred',
  ),
);
assert.ok(
  listing.data.candidates.every((item: any) => !('content' in item) && !('history' in item)),
);
checks.push('list-summary-only');
assert.notEqual((await applicant(base)).code, 0);
checks.push('applicant-list-denied');
assert.notEqual((await applicant(`${base}/${id}`)).code, 0);
checks.push('applicant-detail-denied');
const generation = await developer(`/app/ontology/draft/generation-context/${app}/${moduleId}`);
assert.notEqual(generation.code, 0);
assert.ok(JSON.stringify(generation).includes('ONT-REV-702'));
checks.push('unreviewed-generation-denied');
const report = {
  createdAt: new Date().toISOString(),
  applicationId: app,
  moduleId,
  candidateId: id,
  passed: true,
  checks,
  note: 'Real HTTP; no business approval, publication or execution performed.',
};
await writeFile(
  new URL('locode-platform-core/target/ontology-candidate-http.json', root),
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report));
