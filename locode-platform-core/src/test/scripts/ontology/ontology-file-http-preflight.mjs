import { acceptanceAccount } from './ontology-test-config.mjs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

// Read-only domain checks. Each account owns its own in-memory session.
const root = new URL('../../../../../', import.meta.url);
const base = process.env.ONTOLOGY_HTTP_BASE ?? 'http://127.0.0.1:8080/apis';
const report = { at: new Date().toISOString(), base, accounts: [], models: [], passed: false };
const summary = result => ({ http: result.http, code: result.code });
async function session(role) {
  const account = acceptanceAccount(role);
  if (!account) throw new Error(`Missing account ${role}`);
  let token;
  async function request(path, method = 'GET', body) {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', Origin: new URL(base).origin, ...(token ? { 'x-auth-token': token } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30000),
    }).catch(error => { throw new Error(`${method} ${path}: ${error instanceof Error ? error.message : 'Request failed'}`); });
    if (path === '/sys/auth/testLogin') token = response.headers.get('x-auth-token');
    const json = await response.json();
    return { ...json, http: response.status };
  }
  const topUnit = role === 'O' ? 'Txuy9xgj' : 'Toftxj8v';
  const login = await request('/sys/auth/testLogin', 'POST', {
    username: account[1], password: account[2].trim(), topUnit, loginSource: 'web-ontology-file-preflight',
  });
  const row = { role, login: summary(login), hasSession: Boolean(token) };
  report.accounts.push(row);
  if (login.code !== 0 || !token) throw new Error(`Login failed for ${role}`);
  const current = await request('/sys/auth/currentUser');
  const info = await request('/sys/auth/loginInfo');
  const power = await request(`/sys/auth/userPower/${topUnit}`);
  const workspace = await request('/app/workspace/TestOnt01/snapshot');
  Object.assign(row, { current: summary(current), userCode: current.data?.userCode, loginInfo: summary(info), topUnit: info.data?.topUnit, power: summary(power), workspace: summary(workspace) });
  if (current.code !== 0 || info.code !== 0 || power.code !== 0 || info.data?.topUnit !== topUnit) throw new Error(`Session scope failed for ${role}`);
  console.log(JSON.stringify(row));
  return { request, workspace };
}
try {
  for (const role of ['D', 'A', 'B', 'U', 'M', 'O']) {
    const { request, workspace } = await session(role);
    if (role === 'D') {
      if (workspace.code !== 0) throw new Error('Developer workspace denied');
      const modules = await request('/app/module/list/TestOnt01');
      if (modules.code !== 0 || !Array.isArray(modules.data)) throw new Error('Module list unavailable');
      report.modules = modules.data.map(item => ({ moduleId: item.moduleId, moduleName: item.moduleName }));
      const nodes = workspace.data?.fileTree?.nodes;
      if (!Array.isArray(nodes)) throw new Error('Workspace nodes unavailable');
      for (const node of nodes.filter(item => item.fileType === 'ontology' && !item.deletedAt)) {
        const document = await request(`/app/document/${encodeURIComponent(node.remoteId)}`);
        if (document.code !== 0 || !document.data?.scope?.moduleId) throw new Error('Model document unavailable');
        const model = document.data;
        const suffix = `TestOnt01/${encodeURIComponent(model.scope.moduleId)}`;
        const revisions = await request(`/app/ontology/draft/revisions/${suffix}`);
        const draft = await request(`/app/ontology/draft/${suffix}`);
        const diagnostics = await request(`/app/ontology/draft/validate/${suffix}`, 'POST');
        if (!Array.isArray(diagnostics.data?.diagnostics) || !diagnostics.data.inputHash) throw new Error('Malformed ontology validation report');
        report.models.push({ fileId: node.id, remoteId: node.remoteId, ontologyId: model.ontologyId, moduleId: model.scope.moduleId, revisions: revisions.data, draft: summary(draft), validation: summary(diagnostics), diagnosticCounts: diagnostics.data.diagnostics.reduce((counts, item) => ({ ...counts, [item.severity]: (counts[item.severity] ?? 0) + 1 }), {}) });
        if (revisions.code !== 0 || draft.code !== 0 || diagnostics.code !== 0) throw new Error('Model read/validation failed');
      }
    }
    if (['U', 'O'].includes(role) && workspace.code === 0) throw new Error(`Unexpected workspace access for ${role}`);
  }
  report.passed = true;
} catch (error) {
  // Do not persist backend bodies, credentials or session headers.
  report.error = error instanceof Error ? error.message : 'Preflight failed';
  process.exitCode = 1;
} finally {
  const directory = new URL('locode-platform-core/target/', root);
  await mkdir(directory, { recursive: true });
  await writeFile(new URL('ontology-file-http-preflight.json', directory), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ passed: report.passed, accounts: report.accounts.length, models: report.models, error: report.error }));
}
