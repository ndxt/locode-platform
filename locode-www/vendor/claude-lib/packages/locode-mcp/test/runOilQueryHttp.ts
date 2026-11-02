import { acceptanceAccount, acceptanceBaseUrl } from './acceptanceEnvironment.js';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { validateGateway } from '@shenbi/schema';
import { generateOntologyQueryApiDraft } from '../src/ontologyQueryDraft.js';
import {
  gatewayDocumentToBackendFlow,
  buildGatewaySchemaProps,
  buildGatewayExtProps,
} from '../src/gatewayDraft.js';
import { isRecord } from '../src/utils.js';

interface HttpResult {
  http: number;
  code?: unknown;
  message?: unknown;
  data?: unknown;
}

interface QueryHttpReport {
  createdAt: string;
  applicationId: string;
  apply: boolean;
  source: string;
  steps: Array<{
    operation: string;
    verified?: boolean;
    count?: number;
    keys?: string[];
    code?: unknown;
  }>;
  trace?: ReturnType<typeof generateOntologyQueryApiDraft>['trace'];
  passed?: boolean;
  error?: string;
}

const acceptanceOrigin = acceptanceBaseUrl();
const root = new URL('../../../../../../', import.meta.url);
const output = new URL('locode-platform-core/target/ontology-generation/oil-outbound/', root);
const model = JSON.parse(
  await readFile(
    new URL(
      'locode-platform-core/src/test/resources/ontology/acceptance/oil-outbound-candidate.ontology.json',
      root,
    ),
    'utf8',
  ),
);
const apply = process.argv.includes('--apply');
const report: QueryHttpReport = {
  createdAt: new Date().toISOString(),
  applicationId: 'TestOnt01',
  apply,
  steps: [],
  source: 'candidate projection; not a saved-model approval or M5 runtime execute receipt',
};
const runId = Date.now();
const checkpoint = async () => {
  await writeFile(new URL(`query-http-${runId}.json`, output), JSON.stringify(report, null, 2));
  await writeFile(new URL('query-http.json', output), JSON.stringify(report, null, 2));
};
async function login(role: string) {
  const account = acceptanceAccount(role);
  assert.ok(account);
  let token: string | null = null;
  const request = async (path: string, method = 'GET', body?: unknown): Promise<HttpResult> => {
    const response = await fetch(`${acceptanceOrigin}/apis${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Origin: acceptanceOrigin,
        ...(token ? { 'x-auth-token': token } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(30000),
    });
    if (path.endsWith('/testLogin')) token = response.headers.get('x-auth-token');
    const payload: unknown = await response.json();
    assert.ok(isRecord(payload), 'Expected an object HTTP response envelope.');
    return { http: response.status, ...payload };
  };
  assert.equal(
    (
      await request('/sys/auth/testLogin', 'POST', {
        username: account[1],
        password: account[2]!.trim(),
        topUnit: 'Toftxj8v',
        loginSource: 'ontology-query-http',
      })
    ).code,
    0,
  );
  assert.ok(token);
  return request;
}
function data(result: HttpResult): unknown {
  assert.equal(result.code, 0, `HTTP ${result.http}, code ${result.code}: ${result.message}`);
  return result.data;
}
try {
  const result = generateOntologyQueryApiDraft(model, {
    objectId: 'outboundRequest',
    binding: {
      serviceId: 'Pczof9e0:H2',
      tableId: 'jtZcFDT1SZuZgXm5IBgb0Q',
      tableName: 'ont_test_outbound_request',
    },
    properties: ['requestId', 'requestNo', 'reviewState', 'requestedAt'],
    ownerProperty: 'applicantId',
    timeProperty: 'requestedAt',
    pageSize: 20,
    apiId: 'ontOilQueryV1',
    routeUrl: '/ontology-test/outbound/requests',
    timeContract: 'server-local-calendar-date',
  });
  assert.equal(!validateGateway(result.document).some((issue) => issue.level === 'error'), true);
  await writeFile(
    new URL('ontOilQueryV1.api.json', output),
    JSON.stringify(result.document, null, 2),
  );
  report.trace = result.trace;
  if (apply) {
    const developer = await login('D');
    const before = data(await developer('/dde/info/draft/ontOilQueryV1'));
    assert.ok(isRecord(before));
    assert.equal(before.applicationId, 'TestOnt01');
    assert.equal(before.optDesc, 'ontology-oil-acceptance-v1:ontOilQueryV1');
    await writeFile(
      new URL(`ontOilQueryV1-before-${runId}.json`, output),
      JSON.stringify(before, null, 2),
    );
    const graph = gatewayDocumentToBackendFlow(result.document);
    data(
      await developer('/dde/info/draft', 'PUT', {
        ...before,
        dataOptDescJson: graph,
        schemaProps: buildGatewaySchemaProps(result.document),
        extProps: buildGatewayExtProps(result.document),
        taskType: 'G',
        routeUrl: result.document.meta.routeUrl,
        exitWhenError: true,
      }),
    );
    const after = data(await developer('/dde/info/draft/ontOilQueryV1'));
    assert.ok(isRecord(after));
    assert.deepEqual(
      typeof after.dataOptDescJson === 'string'
        ? JSON.parse(after.dataOptDescJson)
        : after.dataOptDescJson,
      graph,
    );
    data(await developer('/dde/info/publish/ontOilQueryV1', 'POST', {}));
    const role = data(await developer('/sys/power/role/Rt1nu6k7tu?topUnit=Toftxj8v'));
    assert.ok(isRecord(role));
    assert.equal(role.applicationId, 'TestOnt01');
    data(
      await developer('/sys/power/rolePower?topUnit=Toftxj8v', 'POST', {
        roleCode: 'Rt1nu6k7tu',
        optApiId: 'ontOilQueryV1',
      }),
    );
    report.steps.push({ operation: 'publish-owner-query', verified: true });
    await checkpoint();
    const applicant = await login('A'),
      reviewer = await login('B');
    const path = '/dde/run/ontOilQueryV1?fromDate=2026-01-01&toDate=2027-01-01';
    const rows = data(await applicant(path));
    assert.ok(Array.isArray(rows) && rows.length > 0 && rows.length <= 20);
    assert.ok(rows.every(isRecord));
    report.steps.push({
      operation: 'read-own-first-page',
      count: rows.length,
      keys: Object.keys(rows[0]!),
    });
    await checkpoint();
    for (const row of rows)
      assert.deepEqual(
        Object.keys(row).sort(),
        ['requestId', 'requestNo', 'requestedAt', 'reviewState'].sort(),
      );
    assert.deepEqual(
      data(await applicant(`${path}&queryOwner=Uscubjwi&pageSize=-1&pageNo=2`)),
      rows,
    );
    const denied = await reviewer(path);
    assert.equal(denied.code, 403);
    report.steps.push({ operation: 'reviewer-query-denied', code: denied.code });
    for (const dates of [
      'fromDate=2026-02-30&toDate=2027-01-01',
      'fromDate=2027-01-01&toDate=2026-01-01',
      'toDate=2027-01-01',
    ])
      assert.notEqual((await applicant(`/dde/run/ontOilQueryV1?${dates}`)).code, 0);
    report.steps.push({ operation: 'forged-owner-pagination-and-invalid-dates', verified: true });
  }
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
}
await checkpoint();
console.log(JSON.stringify(report));
