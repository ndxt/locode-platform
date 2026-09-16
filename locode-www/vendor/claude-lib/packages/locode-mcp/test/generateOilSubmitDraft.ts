import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { validateGatewayApiStaticDocument } from '@shenbi/schema';
import { gatewayDocumentToBackendFlow, buildGatewayExtProps } from '../src/gatewayDraft.js';

const root = new URL('../../../../../../', import.meta.url);
const model = JSON.parse(
  await readFile(
    new URL('document/model-design/acceptance/oil-outbound-candidate.ontology.json', root),
    'utf8',
  ),
);
const decisions = model['x-acceptance-decisions'];
const header = model.objects.find((item: { id: string }) => item.id === 'outboundRequest');
if (
  !header?.key?.source?.tableId ||
  decisions?.reviewerLogin !== 'UserB' ||
  decisions.selfReviewAllowed !== false ||
  decisions.rejectionTerminates !== true ||
  model['x-generation-scope']?.approvalDoesNotDeductStock !== true ||
  JSON.stringify(decisions.states) !== JSON.stringify(['draft', 'pending', 'approved', 'rejected'])
) {
  throw new Error('Model decisions changed; review the submit projection before regeneration');
}
// Environment identity is separate from the business model. Do not infer a userCode from a login name.
const environment = await readFile(
  new URL('document/model-design/process/test-ontplogy-case.md', root),
  'utf8',
);
const reviewer = environment.match(/^\| UserB \| ([A-Za-z0-9_-]+) \|/m)?.[1];
if (!reviewer)
  throw new Error('Reviewer binding missing or changed; recheck the real UserB identity');
// Reviewed physical binding for this isolated slice; fail closed on resource/schema drift.
const columns = Object.fromEntries(
  header.properties.map((property: { id: string; source?: { column?: string } }) => [
    property.id,
    property.source?.column,
  ]),
);
if (
  header.key.source.tableId !== 'jtZcFDT1SZuZgXm5IBgb0Q' ||
  header.key.source.serviceId !== 'Pczof9e0:H2' ||
  columns.requestId !== 'request_id' ||
  columns.applicantId !== 'applicant_id' ||
  columns.reviewState !== 'review_state'
) {
  throw new Error('Recheck the isolated physical binding before generating conditional SQL');
}
const node = (id: string, kind: string, config: Record<string, unknown>, x: number, y = 120) => ({
  id,
  kind,
  label: id,
  position: { x, y },
  config,
});
const edge = (source: string, sourceHandle: string, target: string, targetHandle: string) => ({
  id: `${source}-${target}`,
  source,
  sourceHandle,
  target,
  targetHandle,
});
const gate = (id: string, expression: string, x: number) =>
  node(
    id,
    'branch',
    {
      conditions: [{ id: 'valid', name: '继续', expression, order: 1 }],
      elseBranch: true,
    },
    x,
  );
const error = (id: string, message: string, x: number) =>
  node(
    id,
    'end',
    {
      resultType: 'error',
      returnData: { code: 701, message },
    },
    x,
    360,
  );
// Return the same business contract for new and recovered instances, without leaking workflow rows.
const submissionResult = (instanceExpression: string) => ({
  requestId: { __type__: 'variable', value: 'loadRequest.requestId' },
  flowInstId: { __type__: 'variable', value: instanceExpression },
  flowCode: 'ontOilReviewV1',
  reviewState: 'pending',
});
const document = {
  id: 'ontOilSubmitV1',
  name: '提交出库单据审核（未发布草稿）',
  type: 'api-gateway' as const,
  meta: {
    taskType: 'P',
    routeUrl: '/ontology-test/outbound/submit',
    requestBodyType: 'json',
    exitWhenError: true,
    transactionErrorPolicy: 'rollbackOnError',
  },
  nodes: [
    node('start', 'start', { httpMethod: 'POST', path: '/ontology-test/outbound/submit' }, 0),
    gate(
      'inputGate',
      'isnotempty(__request_body.requestId) && isnotempty(__session_user.userCode)',
      200,
    ),
    error('inputError', '申请标识或登录信息缺失', 200),
    node(
      'loadRequest',
      'query',
      {
        tableId: header.key.source.tableId,
        queryType: 'get',
        relations: [],
        isAppendRequestParams: false,
        queryParams: { requestId: { __type__: 'variable', value: '__request_body.requestId' } },
      },
      400,
    ),
    gate('existsGate', 'isnotempty(loadRequest)', 600),
    error('requestError', '申请不存在或不可提交', 600),
    gate(
      'ownerGate',
      `isnotempty(loadRequest.applicantId) && loadRequest.applicantId == __session_user.userCode && loadRequest.applicantId != '${reviewer}' && loadRequest.reviewState == 'draft'`,
      800,
    ),
    error('ownerError', '申请不存在或不可提交', 800),
    node(
      'claimRequest',
      'sql-run',
      {
        databaseId: header.key.source.serviceId,
        runSql:
          "update ont_test_outbound_request set review_state = 'pending' where request_id = :requestId and applicant_id = :applicantId and applicant_id <> :reviewer and review_state = 'draft'",
        runParams: {
          requestId: { __type__: 'variable', value: 'loadRequest.requestId' },
          applicantId: { __type__: 'variable', value: '__session_user.userCode' },
          reviewer,
        },
        isAppendRequestParams: false,
      },
      1000,
    ),
    gate('claimGate', 'claimRequest.affectedRows == 1', 1200),
    error('claimError', '申请状态已变化，请刷新后重试', 1200),
    node(
      'findReview',
      'flow-query',
      {
        queryType: 'flow',
        queryParams: {
          flowCode: 'ontOilReviewV1',
          flowOptId: { __type__: 'variable', value: 'loadRequest.requestId' },
        },
        pageNo: 1,
        pageSize: 2,
        isReturnPageInfo: false,
      },
      1400,
    ),
    gate('newReviewGate', 'findReview != null && isempty(findReview)', 1600),
    gate(
      'reuseReviewGate',
      "isnotempty(${findReview[0].flowInstId}) && size(findReview) == 1 && ${findReview[0].instState} == 'N' && ${findReview[0].flowCode} == 'ontOilReviewV1' && ${findReview[0].flowOptId} == loadRequest.requestId && ${findReview[0].userCode} == __session_user.userCode",
      1600,
    ),
    error('reviewConflict', '已有审核实例状态或归属异常，请核查后恢复；本次未新建流程', 1800),
    node(
      'recovered',
      'end',
      {
        resultType: 'data',
        returnData: submissionResult('${findReview[0].flowInstId}'),
      },
      1800,
      600,
    ),
    node(
      'createReview',
      'create-flow',
      {
        flowCode: 'ontOilReviewV1',
        flowOptId: { __type__: 'variable', value: 'loadRequest.requestId' },
        flowOptName: { __type__: 'variable', value: 'loadRequest.requestNo' },
        userCode: { __type__: 'variable', value: '__session_user.userCode' },
        workTeam: { oilReviewer: reviewer },
        variables: {
          requestId: { __type__: 'variable', value: 'loadRequest.requestId' },
          applicantId: { __type__: 'variable', value: 'loadRequest.applicantId' },
        },
      },
      2000,
    ),
    gate('createdGate', 'isnotempty(createReview.flowInstId)', 2200),
    error('createError', '未取得审核流程标识，提交失败', 2200),
    node(
      'end',
      'end',
      { resultType: 'data', returnData: submissionResult('createReview.flowInstId') },
      2400,
    ),
  ],
  edges: [
    edge('start', 'request', 'inputGate', 'condition'),
    edge('inputGate', 'else', 'inputError', 'result'),
    edge('inputGate', 'valid', 'loadRequest', 'params'),
    edge('loadRequest', 'result', 'existsGate', 'condition'),
    edge('existsGate', 'else', 'requestError', 'result'),
    edge('existsGate', 'valid', 'ownerGate', 'condition'),
    edge('ownerGate', 'else', 'ownerError', 'result'),
    edge('ownerGate', 'valid', 'claimRequest', 'params'),
    edge('claimRequest', 'result', 'claimGate', 'condition'),
    edge('claimGate', 'valid', 'findReview', 'params'),
    edge('claimGate', 'else', 'claimError', 'result'),
    edge('findReview', 'records', 'newReviewGate', 'condition'),
    edge('newReviewGate', 'valid', 'createReview', 'params'),
    edge('newReviewGate', 'else', 'reuseReviewGate', 'condition'),
    edge('reuseReviewGate', 'valid', 'recovered', 'result'),
    edge('reuseReviewGate', 'else', 'reviewConflict', 'result'),
    edge('createReview', 'flowId', 'createdGate', 'condition'),
    edge('createdGate', 'else', 'createError', 'result'),
    edge('createdGate', 'valid', 'end', 'result'),
  ],
};
const validation = validateGatewayApiStaticDocument(document);
if (!validation.ok) throw new Error(JSON.stringify(validation));
const output = new URL('locode-platform-core/target/ontology-generation/oil-outbound/', root);
await mkdir(output, { recursive: true });
await writeFile(new URL('ontOilSubmitV1.api.json', output), JSON.stringify(document, null, 2));
await writeFile(
  new URL('submit-draft-report.json', output),
  JSON.stringify(
    {
      validation,
      runnable: false,
      backend: gatewayDocumentToBackendFlow(document),
      extProps: buildGatewayExtProps(document),
      trace: {
        ontologyId: model.ontologyId ?? model.id,
        objectId: header.id,
        decision: 'x-acceptance-decisions',
        reviewerLogin: 'UserB',
        reviewerUserCode: reviewer,
      },
      blockers: [
        'Flow definition and review page are not registered or published',
        'Concurrent claim is projected; real HTTP concurrency and rollback/recovery still require verification',
        'Flow database and business resource atomicity/recovery must be verified before publication',
        'Review result writeback and request/instance binding still need implementation',
        'API role permission and real two-account execution have not been verified',
      ],
    },
    null,
    2,
  ),
);
console.log(JSON.stringify({ validation, runnable: false }));
