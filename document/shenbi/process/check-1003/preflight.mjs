import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const manifestPath = resolve(process.argv[2] ?? '');
assert.ok(process.argv[2], 'Explicit run manifest required');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
assert.equal(manifest.kind, 'local_acceptance_manifest');
const runDirectory = dirname(manifestPath);
const repositoryRoot = resolve(manifest.referencePolicy.actualRepositoryRoot);
assert.equal(runDirectory, resolve(manifest.referencePolicy.actualRunDirectory));
assert.equal(manifest.batchPolicy.nextPhase, 'A00');
assert.equal(manifest.environment.backendOrigin, 'http://localhost:8080');
const configurationPath = 'C:/Users/codef/.locode/version-work/2026-10-02-local-mysql/runtime-private.yaml';
const configuration = JSON.parse(await readFile(configurationPath, 'utf8'));
const jdbc = new URL(configuration.framework.jdbc.url.replace(/^jdbc:/, ''));
assert.equal(jdbc.hostname, '127.0.0.1');
assert.equal(jdbc.pathname, '/locotest');
const observedAt = new Date().toISOString();
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const evidenceRoot = resolve(manifest.evidenceStorage.persistentEvidenceRoot);
await mkdir(evidenceRoot, { recursive: true });
const privateRoot = join('C:/Users/codef/.locode/agent-acceptance-private', manifest.runId);
await mkdir(privateRoot, { recursive: true });
const sessionFile = join(privateRoot, 'sessions.json');
let sessions;
try { sessions = JSON.parse(await readFile(sessionFile, 'utf8')); } catch (error) {
  if (error.code !== 'ENOENT') throw error;
  sessions = {};
}
// Tokens are only stored in the controlled private session directory, never evidence.
const accountSource = await readFile(join(repositoryRoot, manifest.credentialSourceRepoRef), 'utf8');
const checks = [];
async function request(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(30000) });
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch { body = null; }
  return { response, body, text };
}
const pick = (object, keys) => Object.fromEntries(keys.filter(k => object?.[k] !== undefined).map(k => [k, object[k]]));
for (const actor of manifest.actors) {
  const username = actor.role === 'developer' ? 'codefan' : actor.usernameCandidate;
  const account = username === 'codefan'
    ? accountSource.match(/username：([^\s]+) password：([^\s。]+)/)
    : accountSource.match(new RegExp(`^\\| [ABU] \\| (${username}) \\| ([^|]+) \\|`, 'm'));
  assert.ok(account && account[1] === username, 'Documented account missing');
  if (sessions[actor.role] && !sessions[actor.role].topUnit) {
    const priorInfo = await request(manifest.environment.backendOrigin + '/apis/sys/auth/loginInfo', { headers: { 'x-auth-token': sessions[actor.role].token } });
    const priorTenants = await request(manifest.environment.backendOrigin + '/apis/sys/auth/userTenants', { headers: { 'x-auth-token': sessions[actor.role].token } });
    assert.equal(priorInfo.body?.code, 0);
    assert.ok(priorTenants.body?.data.some(t => t.topUnit === manifest.environment.observedTenantOn20261003), 'Expected local tenant unavailable');
    if (priorInfo.body.data.topUnit === 'system') {
      checks.push({ id: 'initial-login-tenant-repair', result: 'failed', username, originalTopUnit: 'system', reason: 'Initial testLogin omitted topUnit; no application or business dispatch occurred', recovery: 'Verified membership before one login to actual local tenant' });
      delete sessions[actor.role];
    }
  }
  if (!sessions[actor.role]) {
    const login = await request(manifest.environment.backendOrigin + '/apis/sys/auth/testLogin', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: manifest.environment.backendOrigin },
      body: JSON.stringify({ username, password: account[2].trim(), topUnit: manifest.environment.observedTenantOn20261003, loginSource: 'web-check1003-' + manifest.runId }),
    });
    assert.equal(login.response.status, 200, `Login HTTP failure: ${username}`);
    assert.equal(login.body?.code, 0, `Login rejected: ${username}`);
    const token = login.response.headers.get('x-auth-token');
    assert.ok(token, 'Session token missing');
    sessions[actor.role] = { token, username };
    await writeFile(sessionFile, JSON.stringify(sessions), { mode: 0o600 });
  }
  const session = sessions[actor.role];
  const headers = { 'x-auth-token': session.token };
  const current = await request(manifest.environment.backendOrigin + '/apis/sys/auth/currentUser', { headers });
  const loginInfo = await request(manifest.environment.backendOrigin + '/apis/sys/auth/loginInfo', { headers });
  const tenants = await request(manifest.environment.backendOrigin + '/apis/sys/auth/userTenants', { headers });
  assert.equal(current.body?.code, 0, `currentUser rejected: ${username}`);
  assert.equal(loginInfo.body?.code, 0, `loginInfo rejected: ${username}`);
  assert.equal(tenants.body?.code, 0, `userTenants rejected: ${username}`);
  const currentData = current.body.data;
  const loginData = loginInfo.body.data;
  const userCode = currentData.userCode;
  const topUnit = loginData.topUnit;
  assert.ok(userCode && topUnit, 'Actual user/tenant identity missing');
  assert.ok(!manifest.environment.actualTopUnit || manifest.environment.actualTopUnit === topUnit, 'Actor tenant mismatch');
  manifest.environment.actualTopUnit = topUnit;
  const power = await request(manifest.environment.backendOrigin + '/apis/sys/auth/userPower/' + encodeURIComponent(topUnit), { headers });
  assert.equal(power.body?.code, 0, `userPower rejected: ${username}`);
  Object.assign(session, { userCode, topUnit });
  Object.assign(actor, { username, userCode, topUnit, loginResult: 'passed', permissionResult: 'unverified', evidenceRefs: ['preflight.json'] });
  checks.push({ id: 'actor-' + actor.role, result: 'passed', username, userCode, topUnit,
    currentUser: pick(currentData, ['userCode', 'loginName', 'userName']),
    loginInfo: pick(loginData, ['topUnit', 'applicationId', 'loginSource', 'userCode']),
    userTenants: tenants.body.data, userPower: power.body.data });
}
await writeFile(sessionFile, JSON.stringify(sessions), { mode: 0o600 });
for (const origin of [manifest.environment.ideOrigin, manifest.environment.portalOrigin]) {
  const auth = await request(origin + '/apis/locode/sys/auth/currentUser', { headers: { 'x-auth-token': sessions.developer.token } });
  assert.equal(auth.body?.code, 0, 'Authenticated frontend proxy failed');
  assert.equal(auth.body.data.userCode, sessions.developer.userCode);
  checks.push({ id: 'proxy-' + new URL(origin).port, result: 'passed', origin, businessCode: auth.body.code, userCode: auth.body.data.userCode });
}
for (const origin of [manifest.environment.agentOrigin, manifest.environment.ideOrigin]) {
  for (const path of ['/api/agent/health', '/api/agent/model/options']) {
    const result = await request(origin + path);
    assert.equal(result.response.status, 200, 'Agent health/options unavailable');
    assert.ok(result.body, 'Expected JSON response');
    const safe = JSON.parse(JSON.stringify(result.body, (key, value) => /secret|token|password|apiKey|authorization/i.test(key) ? undefined : value));
    checks.push({ id: new URL(origin).port + path, result: 'passed', response: safe });
    if (path.endsWith('/options') && origin === manifest.environment.agentOrigin) {
      await writeFile(join(runDirectory, 'model-options.json'), JSON.stringify(safe, null, 2) + '\n');
      manifest.model.liveOptionsEvidenceRef = 'model-options.json';
    }
  }
}
const modules = [
  [manifest.environment.ideOrigin, '/src/main.tsx'],
  [manifest.environment.ideOrigin, '/src/locode/useLocodePreviewHost.tsx'],
  [manifest.environment.portalOrigin, '/src/main.tsx'],
];
for (const [origin, path] of modules) {
  const result = await request(origin + path);
  assert.equal(result.response.status, 200, 'Frontend module failed: ' + path);
  assert.ok(!result.text.includes('vite-error-overlay'), 'Module returned error overlay');
  checks.push({ id: 'module-' + new URL(origin).port + path, result: 'passed', sha256: sha(result.text), bytes: Buffer.byteLength(result.text) });
}
const preflight = { runId: manifest.runId, observedAt, result: 'passed', freshness: 'current',
  metadataDatabase: { host: jdbc.hostname, port: jdbc.port, schema: jdbc.pathname.slice(1), driver: configuration.framework.jdbc.driver },
  appHome: configuration.framework.app.home, checks, boundaries: ['API/proxy/module readiness only; actual editor and portal runtime still require UI observation', 'No model probe or business capability claimed'] };
await writeFile(join(runDirectory, 'preflight.json'), JSON.stringify(preflight, null, 2) + '\n');
const versionRoots = ['locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts', 'locode-www/vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts', 'locode-www/packages/schema/package.json'];
const versions = [];
for (const path of versionRoots) versions.push({ path, sha256: sha(await readFile(join(repositoryRoot, path))) });
const sourceVersion = { runId: manifest.runId, observedAt,
  gitHead: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repositoryRoot, encoding: 'utf8' }).trim(),
  gitStatus: execFileSync('git', ['status', '--short'], { cwd: repositoryRoot, encoding: 'utf8' }).trim().split(/\r?\n/),
  sourceFiles: versions, backendJarSha256: sha(await readFile(join(repositoryRoot, 'locode-background-apis/target/locode-background-apis-1.0-SNAPSHOT.jar'))),
  coreJarSha256: sha(await readFile(join(repositoryRoot, 'locode-platform-core/target/locode-platform-core-1.0-SNAPSHOT.jar'))),
  buildLogs: ['core-install.log', 'backend-package.log', 'pnpm-install.log'].map(name => join(evidenceRoot, name)),
  testsSkipped: true, secretEnvironmentFilesExcluded: true };
await writeFile(join(runDirectory, 'source-version.json'), JSON.stringify(sourceVersion, null, 2) + '\n');
Object.assign(manifest.environment, { actualBackendProfile: 'local-mysql', actualMetadataDatabaseHost: jdbc.hostname, actualMetadataDatabaseSchema: jdbc.pathname.slice(1), preflightResult: 'passed' });
manifest.sourceVersion.gitHead = sourceVersion.gitHead;
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({ runId: manifest.runId, preflight: preflight.result, topUnit: manifest.environment.actualTopUnit, actors: manifest.actors.map(a => pick(a, ['role','username','userCode','topUnit'])), checks: checks.length }, null, 2));
