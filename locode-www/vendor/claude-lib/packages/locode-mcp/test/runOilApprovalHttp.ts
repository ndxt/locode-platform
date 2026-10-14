import { acceptanceAccount, acceptanceBaseUrl } from './acceptanceEnvironment.js';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { LocodeArtifactService } from '../src/artifactService.js';
import { flowDocumentToBackendFormat } from '../src/flowDraft.js';

const acceptanceOrigin = acceptanceBaseUrl();
const root = new URL('../../../../../../', import.meta.url);
const output = new URL('locode-platform-core/target/ontology-generation/oil-outbound/', root);
const mode = process.argv[2];
assert.ok(
  ['provision', 'publish-apis', 'verify', 'inspect', 'recover'].includes(mode ?? ''),
  'Use provision, publish-apis, verify, inspect or recover',
);
const report: any = {
  createdAt: new Date().toISOString(),
  mode,
  applicationId: 'TestOnt01',
  steps: [],
};
const runId = Date.now();
const checkpoint = async () => {
  await writeFile(
    new URL(`approval-http-${mode}-${runId}.json`, output),
    JSON.stringify(report, null, 2),
  );
  await writeFile(new URL(`approval-http-${mode}.json`, output), JSON.stringify(report, null, 2));
};
async function login(role: string) {
  const account = acceptanceAccount(role);
  assert.ok(account);
  assert.ok(account[1] && account[2]);
  if (role === 'admin') assert.equal(account[1], 'codefan');
  let token: string | null = null;
  async function request(path: string, method = 'GET', body?: unknown) {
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
    return { http: response.status, ...(await response.json()) };
  }
  const result = await request('/sys/auth/testLogin', 'POST', {
    username: account[1],
    password: account[2].trim(),
    topUnit: 'Toftxj8v',
    loginSource: 'ontology-approval-http',
  });
  assert.equal(result.code, 0);
  assert.ok(token);
  return {
    request,
    service: new LocodeArtifactService({
      applicationId: 'TestOnt01',
      baseUrl: `${acceptanceOrigin}`,
      apiPrefix: '/apis',
      authToken: token,
    }),
  };
}
function success(result: any, operation: string) {
  if (result.code !== 0)
    throw new Error(
      `${operation}: HTTP ${result.http}, code ${result.code}, ${String(result.message).slice(0, 220)}`,
    );
  return result.data;
}
try {
  const developer = await login('D');
  if (mode === 'recover') {
    const prior = JSON.parse(await readFile(new URL('approval-http-verify.json', output), 'utf8'));
    const step = prior.steps.filter((item: any) => item.operation === 'submit').at(-1);
    assert.ok(step);
    const reviewer = await login('B'),
      auditor = await login('admin');
    const nodes = success(
      await developer.request(`/flow/manager/instance/${step.flowInstId}/nodeList`),
      'read nodes',
    );
    const rejected = nodes.filter(
      (node: any) => node.nodeState === 'C' && node.nodeOptTag === 'reject',
    );
    assert.equal(rejected.length, 1);
    const result = success(
      await reviewer.request('/dde/run/ontOilRejectV1', 'POST', {
        objectKey: step.requestId,
        nodeInstId: rejected[0].nodeInstId,
      }),
      'recover rejected writeback',
    );
    const rows = await auditor.service.readDatabaseTableData({
      resourceId: 'Pczof9e0:H2',
      tableId: 'jtZcFDT1SZuZgXm5IBgb0Q',
      query: { requestId_eq: step.requestId },
      pageSize: 2,
    });
    assert.equal(rows.rows[0]?.reviewState, 'rejected');
    report.steps.push({ operation: 'recover-rejection', result, verified: true });
  } else if (mode === 'inspect') {
    const prior = JSON.parse(await readFile(new URL('approval-http-verify.json', output), 'utf8'));
    for (const step of prior.steps.filter((item: any) => item.operation === 'submit')) {
      const instance = success(
        await developer.request(`/flow/manager/instance/${step.flowInstId}`),
        'read instance',
      );
      const nodes = success(
        await developer.request(`/flow/manager/instance/${step.flowInstId}/nodeList`),
        'read nodes',
      );
      report.steps.push({
        requestId: step.requestId,
        flowInstId: step.flowInstId,
        instState: instance.flowInst.instState,
        nodes: nodes.map((node: any) => ({
          nodeInstId: node.nodeInstId,
          nodeState: node.nodeState,
          nodeOptTag: node.nodeOptTag,
          userCode: node.userCode,
        })),
      });
    }
  } else if (mode === 'provision' || mode === 'publish-apis') {
    if (mode === 'provision') {
      const flow = success(
        await developer.request('/flow/define/draft/ontOilReviewV1'),
        'read flow',
      );
      assert.equal(flow.applicationId, 'TestOnt01');
      const page = success(
        await developer.request('/page/info/draft/ontOilRequestPageV1'),
        'read existing page',
      );
      assert.equal(page.applicationId, 'TestOnt01');
      success(
        await developer.request('/page/info/publish/ontOilRequestPageV1', 'POST', {}),
        'publish existing read-only template',
      );
      const flowDocument = JSON.parse(
        await readFile(new URL('ontOilReviewV1.flow.json', output), 'utf8'),
      );
      assert.equal(
        flowDocument.nodes.find((node: any) => node.id === 'review').properties.optCode,
        page.pageId,
      );
      success(
        await developer.request('/flow/define/draft', 'PUT', {
          ...flow,
          flowJsonDesc: flowDocumentToBackendFormat(flowDocument),
        }),
        'bind existing page to flow',
      );
      const publication = success(
        await developer.request('/flow/define/publication-status/ontOilReviewV1'),
        'preview flow publication',
      );
      report.steps.push({
        operation: 'publish-flow',
        receipt: success(
          await developer.request('/flow/define/publish/ontOilReviewV1', 'POST', {
            expectedDraftDigest: publication.draftDigest,
          }),
          'publish flow',
        ),
      });
      await checkpoint();
    }
    for (const [id, role] of [
      ['ontOilSubmitV1', 'Rt1nu6k7tu'],
      ['ontOilApproveV1', 'Rpw57xz326'],
      ['ontOilRejectV1', 'Rpw57xz326'],
    ]) {
      const draft = success(await developer.request(`/dde/info/draft/${id}`), 'read API');
      assert.equal(draft.applicationId, 'TestOnt01');
      assert.equal(draft.optDesc, `ontology-oil-acceptance-v1:${id}`);
      const roleInfo = success(
        await developer.request(`/sys/power/role/${role}?topUnit=Toftxj8v`),
        'read role',
      );
      assert.equal(roleInfo.applicationId, 'TestOnt01');
      success(await developer.request(`/dde/info/publish/${id}`, 'POST', {}), 'publish API');
      success(
        await developer.request('/sys/power/rolePower?topUnit=Toftxj8v', 'POST', {
          roleCode: role,
          optApiId: id,
        }),
        'grant test role',
      );
      report.steps.push({ operation: 'publish-and-grant', apiId: id, roleCode: role });
      await checkpoint();
    }
  } else {
    const applicant = await login('A'),
      reviewer = await login('B'),
      auditor = await login('admin');
    let previousNodeId: string | undefined;
    for (const decision of ['approve', 'reject']) {
      const saved = success(
        await applicant.request('/dde/run/ontOilSaveV1', 'POST', {
          collector: 'AI_TEST_审批闭环',
          department: 'AI_TEST_本体验收',
          requestLines: [
            { productName: 'AI_TEST_油料', specification: 'AI_TEST_手填', quantity: 2.5 },
          ],
        }),
        'save',
      );
      report.steps.push({ operation: 'save', decision, requestId: saved.requestId });
      await checkpoint();
      const submitted = success(
        await applicant.request('/dde/run/ontOilSubmitV1', 'POST', { requestId: saved.requestId }),
        'submit',
      );
      report.steps.push({ operation: 'submit', ...submitted });
      await checkpoint();
      const nodes = success(
        await developer.request(`/flow/manager/instance/${submitted.flowInstId}/nodeList`),
        'read nodes',
      );
      const active = (Array.isArray(nodes) ? nodes : nodes.objList).filter(
        (node: any) => node.nodeState === 'N',
      );
      assert.equal(active.length, 1, 'Expected exactly one review task');
      const nodeInstId = active[0].nodeInstId;
      const api = decision === 'approve' ? 'ontOilApproveV1' : 'ontOilRejectV1';
      const denied = await applicant.request(`/dde/run/${api}`, 'POST', {
        objectKey: saved.requestId,
        nodeInstId,
      });
      assert.notEqual(denied.code, 0);
      report.steps.push({ operation: 'applicant-review-denied', code: denied.code });
      await checkpoint();
      if (previousNodeId) {
        const mismatch = await reviewer.request(`/dde/run/${api}`, 'POST', {
          objectKey: saved.requestId,
          nodeInstId: previousNodeId,
        });
        assert.equal(mismatch.code, 701);
        report.steps.push({ operation: 'foreign-record-task-denied', code: mismatch.code });
        await checkpoint();
      }
      const result = success(
        await reviewer.request(`/dde/run/${api}`, 'POST', {
          objectKey: saved.requestId,
          nodeInstId,
        }),
        'review',
      );
      const repeated = success(
        await reviewer.request(`/dde/run/${api}`, 'POST', {
          objectKey: saved.requestId,
          nodeInstId,
        }),
        'repeat review',
      );
      assert.deepEqual(repeated, result);
      report.steps.push({ operation: 'review-repeat', decision, nodeInstId, result });
      await checkpoint();
      const rows = await auditor.service.readDatabaseTableData({
        resourceId: 'Pczof9e0:H2',
        tableId: 'jtZcFDT1SZuZgXm5IBgb0Q',
        query: { requestId_eq: saved.requestId },
        pageSize: 2,
      });
      assert.equal(rows.rows.length, 1);
      assert.equal(rows.rows[0]?.reviewState, decision === 'approve' ? 'approved' : 'rejected');
      report.steps.push({
        operation: 'review-readback-repeat',
        decision,
        nodeInstId,
        result,
        verified: true,
      });
      await checkpoint();
      previousNodeId = nodeInstId;
    }
  }
  report.passed = true;
  await checkpoint();
  console.log(JSON.stringify(report));
} catch (error) {
  report.passed = false;
  report.error = error instanceof Error ? error.message : String(error);
  await checkpoint();
  throw error;
}
