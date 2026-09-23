// Local TestOnt01 acceptance helpers; never imported by runtime code.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
export const root = new URL('../../../../../', import.meta.url);
export const origin = 'http://127.0.0.1:8890';
export const { token } = JSON.parse(await readFile(new URL(process.env.LOCODE_ACCEPTANCE_AUTH_FILE || 'locode-platform-core/target/p2-0922-auth.json', root)));
export const headers = { 'content-type': 'application/json', 'x-auth-token': token };
export async function request(path, method = 'GET', body) {
  const response = await fetch(origin + path, { method, headers, signal: AbortSignal.timeout(240000),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await response.json();
  assert.equal(response.status, 200, `${path}: ${JSON.stringify(data).slice(0, 300)}`);
  return data;
}
export async function api(path, method = 'GET', body) {
  const payload = await request('/apis/locode' + path, method, body);
  assert.equal(payload.code, 0, `${path}: ${payload.message}`);
  return payload.data;
}
export const id = () => randomUUID().replaceAll('-', '');
export const node = (id, type, callParams = {}) => ({ id, type, name: id, exceptionAsError: false, callParams });
export const variable = value => ({ __type__: 'variable', value });
export const template = value => ({ __type__: 'template', value });
export const edge = (a, b, expression) => ({ id: a + '_' + b, sourceNodeId: a, targetNodeId: b, edgeType: 'T', stepOrder: expression === 'else' ? '2' : '1', ...(expression ? { expression } : {}) });
export const graph = nodes => ({ nodes, edges: nodes.slice(1).map((n, i) => edge(nodes[i].id, n.id)) });
export const draft = (optApiId, optName, nodes, extProps = {}, taskType = 'P') => ({
  optApiId, optName, topUnit: 'Toftxj8v', applicationId: 'TestOnt01', moduleId: 'TestOnt01_common',
  taskType, requestBodyType: 'obj', asyncRun: false, routeUrl: '/p2-fixture-' + optApiId, logLevel: 0,
  extProps: { transactionErrorPolicy: 'rollbackOnError', ...extProps }, dataOptDescJson: graph(nodes),
});
export const sql = (id, text, runParams = { unused: 1 }) => node(id, 'sqlRun', { databaseId: 'TestOnt01:H2', runSql: text, runParams, isBatch: false });
export const query = (id, text, queryParams = { unused: 1 }) => node(id, 'sqlQuery', { databaseId: 'TestOnt01:H2', querySql: text, queryParams, firstRowAsObject: false, isPaging: false, limit: 20 });
export async function publish(value, report, roleCode) {
  await api('/dde/info/draft', 'POST', value); report.created.push(value.optApiId);
  const status = (await api('/dde/info/publication-status?applicationId=TestOnt01')).find(s => s.optApiId === value.optApiId);
  await api('/dde/info/publish/' + value.optApiId, 'POST', { expectedDraftDigest: status.draftDigest });
  await api('/sys/power/rolePower?topUnit=Toftxj8v', 'POST', { roleCode, optApiId: value.optApiId, powerType: 'A' });
  report.grants.push({ roleCode, id: value.optApiId });
}
export async function cleanup(report) {
  for (const grant of report.grants) await api(`/sys/power/rolePower/${grant.roleCode}/A/${grant.id}`, 'DELETE');
  for (const item of report.created) await api('/dde/info/recycle/' + item, 'POST');
  report.recycled = true;
}
