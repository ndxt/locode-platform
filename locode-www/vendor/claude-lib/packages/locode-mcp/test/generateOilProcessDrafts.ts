import { readFile, writeFile } from 'node:fs/promises';
import { validateGatewayApiStaticDocument } from '@shenbi/schema';
import { gatewayDocumentToBackendFlow } from '../src/gatewayDraft.js';
import { flowDocumentToBackendFormat, type LocodeFlowDocument } from '../src/flowDraft.js';
import { LocodeArtifactService } from '../src/artifactService.js';

const output = new URL(
  '../../../../../../locode-platform-core/target/ontology-generation/oil-outbound/',
  import.meta.url,
);
const model = JSON.parse(
  await readFile(
    new URL(
      '../../../../../../locode-platform-core/src/test/resources/ontology/acceptance/oil-outbound-candidate.ontology.json',
      import.meta.url,
    ),
    'utf8',
  ),
);
const requestTable = model.objects.find((item: { id: string }) => item.id === 'outboundRequest')
  ?.key?.source;
if (!requestTable?.tableId) throw new Error('必须先建立真实隔离表草稿绑定');
const decisions = model['x-acceptance-decisions'];
if (
  decisions?.reviewerLogin !== 'UserB' ||
  decisions.selfReviewAllowed !== false ||
  decisions.rejectionTerminates !== true ||
  model['x-generation-scope']?.approvalDoesNotDeductStock !== true
)
  throw new Error('模型决策已变更，必须重审流程投影');
const query = {
  id: 'ontOilQueryV1',
  name: '出库申请查询（隔离草稿）',
  type: 'api-gateway' as const,
  meta: { taskType: 'G', routeUrl: '/ontology-test/outbound/requests', exitWhenError: true },
  contextSchema: {
    params: {
      requestNo: { kind: 'string' },
      collector: { kind: 'string' },
    },
  },
  nodes: [
    {
      id: 'start',
      kind: 'start',
      label: '请求',
      position: { x: 0, y: 120 },
      config: { httpMethod: 'GET', path: '/ontology-test/outbound/requests' },
    },
    {
      id: 'query',
      kind: 'query',
      label: '查询申请单',
      position: { x: 260, y: 120 },
      config: {
        tableId: requestTable.tableId,
        queryType: 'list',
        isAppendRequestParams: false,
        queryParams: {
          requestNo_eq: { __type__: 'variable', value: '${__request_params.requestNo}' },
          collector_eq: { __type__: 'variable', value: '${__request_params.collector}' },
        },
        pageNo: 1,
        pageSize: 20,
        isReturnPageInfo: true,
      },
    },
    {
      id: 'end',
      kind: 'end',
      label: '结果',
      position: { x: 520, y: 120 },
      config: {
        resultType: 'data',
        returnData: { __type__: 'variable', value: 'query' },
      },
    },
  ],
  edges: [
    {
      id: 'start-query',
      source: 'start',
      sourceHandle: 'request',
      target: 'query',
      targetHandle: 'params',
    },
    {
      id: 'query-end',
      source: 'query',
      sourceHandle: 'result',
      target: 'end',
      targetHandle: 'result',
    },
  ],
};
const flow: LocodeFlowDocument = {
  id: 'ontOilReviewV1',
  name: '出库单据审核（隔离草稿）',
  type: 'workflow-flow',
  nodes: [
    { id: 'start', type: 'start', x: 100, y: 160, properties: { nodeName: '开始' } },
    {
      id: 'review',
      type: 'commonly',
      x: 360,
      y: 160,
      properties: {
        nodeName: '单据审核',
        nodeCode: 'review',
        optCode: 'ontOilRequestPageV1',
        optType: 'A',
        roleType: 'BJ',
        roleCode: 'oilReviewer',
        optParam: JSON.stringify({
          mode: 'view',
          approve: { mode: 'S', dedup: false, reject: 'end' },
        }),
        nodeDesc:
          '创建实例时由受信任 DDE 设置 oilReviewer=UserB；禁止自审须在提交/办理接口验证。审核完成不扣库存。',
      },
    },
    { id: 'end', type: 'end', x: 620, y: 160, properties: { nodeName: '单据审核结束（未出库）' } },
  ],
  edges: [
    {
      id: 'start-review',
      startNodeId: 'start',
      endNodeId: 'review',
      type: 'customLine',
      properties: {},
    },
    {
      id: 'review-end',
      startNodeId: 'review',
      endNodeId: 'end',
      type: 'customLine',
      properties: {},
    },
  ],
};
const queryValidation = validateGatewayApiStaticDocument(query);
if (!queryValidation.ok) throw new Error(JSON.stringify(queryValidation));
const service = new LocodeArtifactService({
  applicationId: 'TestOnt01',
  baseUrl: 'http://localhost',
  fetchImpl: async () => {
    throw new Error('离线禁止网络');
  },
});
const validation = service.validateArtifacts([
  { fileType: 'api', content: query },
  { fileType: 'flow', content: flow },
]);
if (!validation.ok) throw new Error(JSON.stringify(validation));
const report = {
  runnable: false,
  validation,
  queryValidation,
  queryBackend: gatewayDocumentToBackendFlow(query),
  flowBackend: flowDocumentToBackendFormat(flow),
  blockers: [
    '查询 API 的接口权限及数据范围尚未绑定；可保存设计草稿，尚不能开放执行',
    '申请时间查询和明细查询未接入',
    'review.optCode 绑定已有只读模型模板；页面数据加载和办理交互仍待M6方案讨论后接通，后端验收走HTTP',
    '审核办理/回写由独立审批生成器交付；本生成器不代替对应双账号及恢复测试报告',
    '本生成器只校验查询与流程结构；保存/提交的执行证据需引用各自测试报告，完整闭环待验收',
  ],
};
await writeFile(new URL('ontOilQueryV1.api.json', output), JSON.stringify(query, null, 2));
await writeFile(new URL('ontOilReviewV1.flow.json', output), JSON.stringify(flow, null, 2));
await writeFile(new URL('process-draft-report.json', output), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify({
    queryValidation,
    artifactValidation: validation,
    runnable: false,
    blockers: report.blockers,
  }),
);
