import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { validateGatewayApiStaticDocument } from '@shenbi/schema';
import { gatewayDocumentToBackendFlow } from '../src/gatewayDraft.js';

const root = new URL('../../../../../../', import.meta.url);
const model = JSON.parse(
  await readFile(
    new URL(
      'locode-platform-core/src/test/resources/ontology/acceptance/oil-outbound-candidate.ontology.json',
      root,
    ),
    'utf8',
  ),
);
const header = model.objects.find((item: { id: string }) => item.id === 'outboundRequest');
const line = model.objects.find((item: { id: string }) => item.id === 'outboundLine');
const quantity = line.properties.find((item: { id: string }) => item.id === 'quantity');
if (quantity.scale !== 2 || quantity.unit !== '升' || !header.key.source?.tableId)
  throw new Error('本切片输入契约已变更，需重审映射');
const rule = (field: string, key: string, expression: string, message: string) => ({
  checkField: field,
  ruleKey: key,
  ruleName: message,
  ruleFormula: expression,
  faultMessage: message,
});
const check = (target: string, rules: ReturnType<typeof rule>[]) => ({
  targetData: { __type__: 'leftValue', value: target },
  appendResult: false,
  appendMsg: false,
  checkRules: rules,
});
const node = (id: string, kind: string, config: Record<string, unknown>, x: number, y = 120) => ({
  id,
  kind,
  label: id,
  position: { x, y },
  config,
});
const gate = (id: string, checked: string, x: number) =>
  node(
    id,
    'branch',
    {
      conditions: [{ id: 'valid', name: '校验通过', expression: `isempty(${checked})`, order: 1 }],
      elseBranch: true,
    },
    x,
  );
const edge = (source: string, sourceHandle: string, target: string, targetHandle: string) => ({
  id: `${source}-${target}`,
  source,
  sourceHandle,
  target,
  targetHandle,
});
const save = {
  id: 'ontOilSaveV1',
  name: '保存出库申请（隔离草稿）',
  type: 'api-gateway' as const,
  meta: {
    taskType: 'P',
    routeUrl: '/ontology-test/outbound/requests',
    requestBodyType: 'json',
    exitWhenError: true,
  },
  nodes: [
    node('start', 'start', { httpMethod: 'POST', path: '/ontology-test/outbound/requests' }, 0),
    node(
      'copyInput',
      'assignment',
      {
        targetData: { __type__: 'leftValue', value: 'input' },
        assignType: 'assign',
        data: { __type__: 'variable', value: '__request_body' },
      },
      120,
    ),
    node(
      'checkHeader',
      'check',
      check('input', [
        rule('collector', 'collectorRequired', 'isnotempty(checkValue)', '取货人必填'),
        rule('department', 'departmentRequired', 'isnotempty(checkValue)', '领用部门必填'),
        rule('requestLines', 'linesRequired', 'isnotempty(checkValue)', '至少一条明细'),
      ]),
      240,
    ),
    gate('headerGate', 'checkHeader', 480),
    node(
      'headerError',
      'end',
      { resultType: 'error', returnData: { code: 701, message: '申请单输入校验失败' } },
      480,
      360,
    ),
    node(
      'checkLines',
      'check',
      check('input.requestLines', [
        rule('productName', 'productRequired', 'isnotempty(checkValue)', '产品名称必填'),
        rule('specification', 'specRequired', 'isnotempty(checkValue)', '规格必填'),
        rule('quantity', 'quantityPositive', 'checkValue > 0', '数量必须大于零'),
        rule(
          'quantity',
          'quantityScale',
          `checkValue == round(checkValue, ${quantity.scale})`,
          '数量最多两位小数',
        ),
      ]),
      720,
    ),
    gate('lineGate', 'checkLines', 960),
    node(
      'lineError',
      'end',
      { resultType: 'error', returnData: { code: 701, message: '明细输入校验失败' } },
      960,
      360,
    ),
    node(
      'mapLines',
      'map',
      {
        data: { __type__: 'variable', value: '__request_body.requestLines' },
        fieldMap: {
          lineId: 'uuid()',
          productName: 'productName',
          specification: 'specification',
          quantity: 'quantity',
          unit: "'升'",
        },
      },
      1200,
    ),
    node(
      'mapHeader',
      'map',
      {
        data: { __type__: 'variable', value: '__request_body' },
        fieldMap: {
          requestId: 'uuid()',
          requestNo: 'uuid()',
          collector: 'collector',
          department: 'department',
          applicantId: '__.__session_user.userCode',
          requestedAt: 'currentDate()',
          reviewState: "'draft'",
          requestLines: '__.mapLines',
        },
      },
      1440,
    ),
    node(
      'saveRequest',
      'update',
      {
        tableId: header.key.source.tableId,
        updateType: 'new',
        relations: ['requestLines'],
        data: { __type__: 'variable', value: 'mapHeader' },
      },
      1680,
    ),
    node(
      'end',
      'end',
      { resultType: 'data', returnData: { __type__: 'variable', value: 'mapHeader' } },
      1920,
    ),
  ],
  edges: [
    edge('start', 'request', 'copyInput', 'input'),
    edge('copyInput', 'output', 'checkHeader', 'input'),
    edge('checkHeader', 'output', 'headerGate', 'condition'),
    edge('headerGate', 'valid', 'checkLines', 'input'),
    edge('headerGate', 'else', 'headerError', 'result'),
    edge('checkLines', 'output', 'lineGate', 'condition'),
    edge('lineGate', 'valid', 'mapLines', 'input'),
    edge('lineGate', 'else', 'lineError', 'result'),
    edge('mapLines', 'output', 'mapHeader', 'input'),
    edge('mapHeader', 'output', 'saveRequest', 'data'),
    edge('saveRequest', 'result', 'end', 'result'),
  ],
};
const validation = validateGatewayApiStaticDocument(save);
if (!validation.ok) throw new Error(JSON.stringify(validation));
const output = new URL('locode-platform-core/target/ontology-generation/oil-outbound/', root);
await mkdir(output, { recursive: true });
await writeFile(new URL('ontOilSaveV1.api.json', output), JSON.stringify(save, null, 2));
await writeFile(
  new URL('save-draft-report.json', output),
  JSON.stringify(
    {
      validation,
      deploymentChecked: false,
      backend: gatewayDocumentToBackendFlow(save),
      pending: ['完整输入结构与存储长度约束', '提交/审核链路', '重复请求处理'],
    },
    null,
    2,
  ),
);
console.log(JSON.stringify({ validation, deploymentChecked: false }));
