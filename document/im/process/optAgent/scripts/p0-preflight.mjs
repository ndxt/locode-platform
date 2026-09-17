import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Authenticated metadata checks only: no business execution, publication or role changes.
const root = new URL('../../../../../', import.meta.url);
if (process.argv.includes('--help')) {
  console.log('node document/im/process/optAgent/scripts/p0-preflight.mjs\nUses OPT_AGENT_HTTP_BASE (default http://127.0.0.1:8080/apis). Report: locode-platform-core/target/opt-agent-p0-preflight.json.');
  process.exit(0);
}
if (process.argv.length > 2) throw new Error('Unsupported argument; use --help');
const inventory = JSON.parse(await readFile(new URL('../p0-testont01-resources.json', import.meta.url), 'utf8'));
const accounts = await readFile(new URL(inventory.sourceDocuments[0], root), 'utf8');
const base = process.env.OPT_AGENT_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const targetUrl = new URL(base);
let sourceCommit = process.env.OPT_AGENT_SOURCE_COMMIT ?? null;
try {
  sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: fileURLToPath(root), encoding: 'utf8' }).trim();
} catch { /* A restricted runner may not permit child processes; do not guess a version. */ }
const report = {
  at: new Date().toISOString(),
  sourceCommit,
  deploymentCommit: null,
  target: { protocol: targetUrl.protocol, hostname: targetUrl.hostname, port: targetUrl.port, path: targetUrl.pathname },
  scope: inventory.scope,
  businessWrites: false,
  checks: [],
};
function check(name, passed, evidence = {}) {
  report.checks.push({ name, passed, ...evidence });
}
function successful(result) { return result.http === 200 && result.code === 0; }
function denied(result) { return [401, 403, 404].includes(result.http) || [302, 401, 403, 404].includes(result.code); }
function status(result) { return { http: result.http, code: result.code ?? null }; }
const query = values => new URLSearchParams(values).toString();
async function client(identity) {
  const role = identity.login.slice(-1);
  const match = accounts.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
  if (!match) throw new Error(`Missing documented account ${identity.login}`);
  let token;
  async function request(path, body) {
    if (body !== undefined && path !== '/sys/auth/testLogin') throw new Error('Preflight forbids mutations');
    if (path.startsWith('/dde/run/') || path.includes('/publish/')) throw new Error('Preflight forbids execution');
    const response = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', Origin: new URL(base).origin, ...(token ? { 'x-auth-token': token } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
    if (path === '/sys/auth/testLogin') token = response.headers.get('x-auth-token');
    const json = await response.json().catch(() => ({}));
    return { http: response.status, code: json.code, data: json.data };
  }
  const topUnit = role === 'O' ? inventory.negativeScopes[1].topUnit : inventory.scope.topUnit;
  const login = await request('/sys/auth/testLogin', {
    username: match[1], password: match[2].trim(), topUnit, loginSource: 'web-opt-agent-p0-preflight',
  });
  check(`${identity.login}: login`, successful(login) && Boolean(token), status(login));
  if (!successful(login) || !token) return null;
  const current = await request('/sys/auth/currentUser');
  check(`${identity.login}: identity`, successful(current) && current.data?.userCode === identity.userCode, {
    ...status(current), userCode: current.data?.userCode ?? null,
  });
  if (!successful(current) || current.data?.userCode !== identity.userCode) return null;
  const powers = await request(`/sys/auth/userPower/${topUnit}`);
  check(`${identity.login}: roles readable`, successful(powers), {
    ...status(powers), roleCodes: Array.isArray(powers.data?.userRoles) ? powers.data.userRoles : [],
  });
  return request;
}

try {
  for (const identity of inventory.identities.filter(i => ['UserA', 'UserB', 'UserU', 'UserO'].includes(i.login))) {
    const request = await client(identity);
    if (!request) continue;
    const scope = { topUnit: inventory.scope.topUnit, applicationId: inventory.scope.applicationId, moduleId: inventory.scope.moduleId };
    const expected = new Set(identity.expectedAllowedApiIdsWithinPilot ?? []);
    const list = await request('/dde/meta/mcp-tools?' + query({ ...scope, detail: 'full', limit: '2' }));
    const first = list.data?.tools;
    if (identity.login === 'UserO') {
      check('UserO: cross-tenant list denied', denied(list), status(list));
    } else {
      check(`${identity.login}: bounded list`, successful(list) && Array.isArray(first) && first.length <= 2, {
        ...status(list), returnedCount: Array.isArray(first) ? first.length : null,
      });
      const seen = new Set();
      let page = list;
      const cursors = new Set();
      let exhausted = false;
      let validPages = true;
      for (let n = 0; n < 20 && successful(page) && Array.isArray(page.data?.tools); n++) {
        if (page.data.tools.length > 2 || page.data.totalCount !== list.data.totalCount) validPages = false;
        for (const tool of page.data.tools) if (tool._meta?.optApiId) seen.add(tool._meta.optApiId);
        const cursor = page.data.nextCursor;
        if (!cursor) { exhausted = true; break; }
        if (cursors.has(cursor)) { check(`${identity.login}: cursor advances`, false); break; }
        cursors.add(cursor);
        page = await request('/dde/meta/mcp-tools?' + query({ ...scope, detail: 'full', limit: '2', cursor }));
      }
      check(`${identity.login}: pagination completes`, exhausted && validPages);
      const actual = inventory.apis.filter(api => seen.has(api.optApiId)).map(api => api.optApiId).sort();
      check(`${identity.login}: pilot tool set`, successful(list) && JSON.stringify(actual) === JSON.stringify([...expected].sort()), { actual });
    }
    for (const api of inventory.apis) {
      const result = await request(`/dde/meta/mcp-tools/${api.optApiId}?` + query({ ...scope, detail: 'full' }));
      if (!expected.has(api.optApiId)) {
        check(`${identity.login}: deny ${api.optApiId}`, denied(result), status(result));
        continue;
      }
      const tool = result.data;
      check(`${identity.login}: allow ${api.optApiId}`, successful(result) && tool?._meta?.optApiId === api.optApiId, status(result));
      const input = tool?.inputSchema?.properties;
      const fields = api.inputLocation === 'body' && input?.body ? input.body.properties : input;
      const missing = api.inputFields.filter(name => !Object.hasOwn(fields ?? {}, name));
      check(`${identity.login}: schema ${api.optApiId}`, successful(result) && missing.length === 0 && Boolean(tool?.outputSchema), {
        missingFields: missing, outputSchemaDefined: Boolean(tool?.outputSchema),
      });
      if (api.lineInputFields) {
        const lineFields = fields?.lines?.items?.properties;
        check(`${identity.login}: nested lines`, api.lineInputFields.every(name => Object.hasOwn(lineFields ?? {}, name)));
      }
      if (api.businessEffect === 'read') check(`${identity.login}: read effect ${api.optApiId}`, tool?.annotations?.readOnlyHint === true);
    }
    const hidden = inventory.excludedResources.find(item => item.optApiId).optApiId;
    const probe = await request(`/dde/meta/mcp-tools/${hidden}?` + query(scope));
    check(`${identity.login}: unpublished probe hidden`, denied(probe), status(probe));
    if (identity.login !== 'UserO') {
      const mismatch = await request(`/dde/meta/mcp-tools/${inventory.apis[0].optApiId}?` + query({ topUnit: scope.topUnit, applicationId: 'TestOnt02' }));
      check(`${identity.login}: wrong application denied`, denied(mismatch), status(mismatch));
    }
    console.log(JSON.stringify({ user: identity.login, completed: true }));
  }
} catch (error) {
  // Never serialize server bodies, credentials or authentication headers.
  report.error = error instanceof Error ? error.name : 'PreflightError';
  check('preflight completed', false, { error: report.error });
} finally {
  report.passed = report.checks.length > 0 && report.checks.every(c => c.passed);
  const output = new URL('locode-platform-core/target/', root);
  await mkdir(output, { recursive: true });
  await writeFile(new URL('opt-agent-p0-preflight.json', output), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, failed: report.checks.filter(c => !c.passed).map(c => c.name) }));
  if (!report.passed) process.exitCode = 1;
}
