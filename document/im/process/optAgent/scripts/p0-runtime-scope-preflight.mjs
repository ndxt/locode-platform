// Run from locode-www/vendor/claude-lib/apps/web-api with node --import tsx.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createRuntimeAgentRouter } from '../../../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimeAgent.ts';
import { createLocodeIdentityVerifier } from '../../../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimeIdentity.ts';
import { assertLocodeToolScope, createLocodeScopeAuthorizer } from '../../../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimeScope.ts';
import { parseRuntimePolicy } from '../../../../../locode-www/vendor/claude-lib/apps/web-api/src/runtimePolicy.ts';

const root = new URL('../../../../../', import.meta.url);
const require = createRequire(new URL('locode-www/vendor/claude-lib/apps/web-api/package.json', root));
const { Hono } = require('hono');
const source = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const inventory = JSON.parse(await readFile(new URL('../p0-testont01-resources.json', import.meta.url), 'utf8'));
const pilotPolicy = parseRuntimePolicy(JSON.parse(await readFile(new URL('../p0-assistant-config.json', import.meta.url), 'utf8')));
const base = process.env.OPT_AGENT_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const tokens = {};
const resident = process.env.OPT_AGENT_RUNTIME_BASE;
const sessions = [];
const report = {
  at: new Date().toISOString(), mode: resident ? 'resident Node HTTP with live Java authorization' : 'mounted current-source router with live Java authorization',
  javaBase: base, businessWrites: false, configurationWrites: false, modelCalls: 0,
  nodeServiceRestarted: Boolean(resident), checks: [],
};
const check = (name, passed, actual) => report.checks.push({ name, passed, actual });
try {
  for (const role of ['A', 'B', 'D', 'U', 'O']) {
    const match = source.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
    if (!match) throw new Error(`Missing documented account User${role}`);
    const response = await fetch(`${base}/sys/auth/testLogin`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, redirect: 'error',
      body: JSON.stringify({ username: match[1], password: match[2].trim(),
        topUnit: role === 'O' ? inventory.negativeScopes[1].topUnit : inventory.scope.topUnit,
        loginSource: 'web-opt-agent-p0-scope' }), signal: AbortSignal.timeout(15000),
    });
    tokens[role] = response.headers.get('x-auth-token');
    if ((await response.json()).code !== 0 || !tokens[role]) throw new Error(`User${role} login failed`);
  }
  const app = new Hono().route('/api/agent/runtime', createRuntimeAgentRouter({
    authenticate: createLocodeIdentityVerifier({ baseUrl: () => base }),
    authorizeScope: createLocodeScopeAuthorizer({ baseUrl: () => base }),
    streamModel: async function* () { report.modelCalls++; throw new Error('Model invocation forbidden by preflight'); },
  }));
  const send = (path, init) => resident
    ? fetch(`${resident}${path}`, { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) })
    : app.request(`/api/agent/runtime${path}`, init);
  const call = (role, path, body) => send(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'x-auth-token': tokens[role], 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const applicationId = inventory.scope.applicationId;
  for (const role of ['A', 'B', 'U', 'O']) {
    const response = await call(role, '/sessions', { applicationId });
    check(`${role}: application admission`, response.status === (['A', 'B'].includes(role) ? 200 : 403), response.status);
    if (response.status === 200) {
      const session = await response.json();
      sessions.push({ role, id: session.sessionId });
      if (role !== 'A') continue;
      check('Scope bound from Java', session.applicationId === applicationId && session.topUnit === inventory.scope.topUnit, session.topUnit);
      const cross = await call('A', `/sessions/${session.sessionId}/messages/stream?applicationId=unrelated`, { message: 'must not reach model' });
      check('Bound scope cannot be replaced', cross.status === 404, cross.status);
    }
  }
  for (const headers of [{}, { 'x-user-id': 'Urlk7ejo', 'x-user-code': 'Urlk7ejo' }, { 'x-auth-token': 'invalid-p0-token' }]) {
    const response = await send('/sessions?applicationId=TestOnt01', { headers });
    check('Missing, forged or invalid credentials rejected', response.status === 401, response.status);
  }
  for (const role of ['A', 'B', 'U', 'O', 'D']) {
    for (const path of [`/profiles/default/instructions?applicationId=${applicationId}`, `/tool-sets/options?applicationId=${applicationId}`]) {
      const response = await call(role, path);
      check(`${role}: developer access ${path.split('?')[0]}`, response.status === (role === 'D' ? 200 : 403), response.status);
    }
  }
  const missing = await call('A', '/sessions', {});
  check('Missing application rejected', missing.status === 400, missing.status);
  const forged = await call('A', '/sessions', { applicationId, topUnit: 'forged' });
  check('Forged tenant rejected', forged.status === 403, forged.status);
  for (const [role, scopeApp, expected] of [['A', applicationId, true], ['A', 'unrelated', false], ['O', applicationId, false]]) {
    let allowed = false;
    let status = null;
    try {
      await assertLocodeToolScope({
        scope: { applicationId: scopeApp, topUnit: inventory.scope.topUnit }, toolId: 'b1a109e628c7',
        policyDigest: pilotPolicy.digest,
        headers: new Headers({ 'x-auth-token': tokens[role] }),
      }, { baseUrl: base, fetch });
      allowed = true;
    } catch (error) { status = error.status ?? null; }
    check(`${role}: target API scope ${scopeApp}`, allowed === expected && (expected || status === 403), status);
  }
} catch (error) {
  check('Preflight completed', false, error instanceof Error ? error.message : 'Unknown failure');
} finally {
  if (resident) for (const session of sessions) {
    const response = await fetch(`${resident}/sessions/${encodeURIComponent(session.id)}`, {
      method: 'DELETE', headers: { 'x-auth-token': tokens[session.role] }, signal: AbortSignal.timeout(15000),
    });
    check('Remove preflight session', response.ok, response.status);
  }
}
report.passed = report.checks.every(check => check.passed) && report.modelCalls === 0;
await mkdir(new URL('locode-platform-core/target/', root), { recursive: true });
await writeFile(new URL(`locode-platform-core/target/p0-runtime-${resident ? 'resident' : 'scope'}-preflight.json`, root), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, failed: report.checks.filter(check => !check.passed) }));
if (!report.passed) process.exitCode = 1;
