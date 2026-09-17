import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

// Deterministic artifacts; no server mutation. Publishing is a separate explicit step.
const expression = value => ({ __type__: 'template', value });
const node = (id, type, callParams = {}) => ({ id, type, name: id, callParams });
const edge = (sourceNodeId, targetNodeId, expression, stepOrder = '1') => ({
  id: `${sourceNodeId}-${targetNodeId}`, sourceNodeId, targetNodeId, stepOrder, edgeType: 'T',
  ...(expression ? { expression } : {}),
});
const dateBindings = {
  fromTime: expression("=toDate(__request_params.fromDate, 'yyyy-MM-dd')"),
  toTime: expression("=toDate(__request_params.toDate, 'yyyy-MM-dd')"),
};
const commonBindings = { ...dateBindings, queryOwner: expression('=__session_user.userCode'),
  reviewState: expression('=__request_params.reviewState') };
const where = "h.applicant_id = :queryOwner and h.requested_at >= :fromTime and h.requested_at < :toTime and (:reviewState = 'all' or h.review_state = :reviewState)";
const definitions = [
  { key: 'status', name: '我的申请单状态分布（P0统计）', dimension: 'reviewState', unit: '单', limit: 20,
    sql: `select h.review_state as groupkey, count(*) as metricvalue from p2_purpose_request h where ${where} group by h.review_state order by h.review_state`,
    meaning: '按申请时间筛选本人申请，以主表单据为粒度按审批状态计数，不关联明细重复计单。' },
  { key: 'daily', name: '我的每日申请量（P0统计）', dimension: 'requestDate', unit: '升', limit: 366,
    sql: `select formatdatetime(h.requested_at, 'yyyy-MM-dd') as groupkey, sum(l.quantity) as metricvalue from p2_purpose_request h join p2_purpose_line l on l.request_id = h.request_id where ${where} group by formatdatetime(h.requested_at, 'yyyy-MM-dd') order by groupkey`,
    meaning: '按申请日汇总本人申请明细数量；无申请的日期不补零。申请量不代表实际出库量，approved 也不代表实际出库。' },
  { key: 'dimension', name: '我的部门或产品申请量（P0统计）', dimension: '=__request_params.dimension', unit: '升', limit: 20,
    sql: `select groupkey, sum(linequantity) as metricvalue from (select case when :dimension = 'department' then h.department else l.product_name end as groupkey, l.quantity as linequantity from p2_purpose_request h join p2_purpose_line l on l.request_id = h.request_id where ${where}) scoped group by groupkey order by metricvalue desc, groupkey`,
    meaning: '按部门或产品原始文本汇总本人申请明细量，名称变体不自动合并，最多20组并返回总组数和截断标记。申请量不代表实际出库量。' },
];
const dateParam = name => ({ paramName: name, name, paramIn: 'query', type: 'string', format: 'date',
  pattern: '^\\d{4}-\\d{2}-\\d{2}$', required: true, description: `${name === 'fromDate' ? '含起日' : '不含止日'}；yyyy-MM-dd，Asia/Shanghai，跨度最多366天` });
const artifacts = definitions.map(def => {
  const id = createHash('sha256').update(`locode:TestOnt01:opt-agent-p0-statistics:${def.key}:v1`).digest('hex').slice(0, 22);
  const params = [dateParam('fromDate'), dateParam('toDate'), { paramName: 'reviewState', name: 'reviewState',
    paramIn: 'query', type: 'string', enum: ['all', 'draft', 'pending', 'approved', 'rejected'], required: true,
    description: '显式选择审批状态，all表示全部；不是实际出库状态' }];
  if (def.key === 'dimension') params.push({ paramName: 'dimension', name: 'dimension', paramIn: 'query',
    type: 'string', enum: ['department', 'product'], required: true, description: '部门或产品原始文本，不自动合并名称变体' });
  const nodes = [node('start', 'start'), node('sessionGate', 'branch'), node('inputGate', 'branch'),
    node('sessionError', 'results', { resultType: 'error', returnData: { code: 403, message: 'Login required' } }),
    node('inputError', 'results', { resultType: 'error', returnData: { code: 701, message: 'Invalid dates, state or dimension; expected a range of 1 to 366 days' } }),
    node('rangeQuery', 'sqlQuery', { databaseId: 'TestOnt01:H2', querySql: "select datediff('DAY', cast(:fromTime as date), cast(:toTime as date)) as dayspan",
      queryParams: dateBindings, isAppendRequestParams: false, firstRowAsObject: true, timeoutSeconds: 10, limit: 1 }),
    node('rangeGate', 'branch'),
    node('query', 'sqlQuery', { databaseId: 'TestOnt01:H2', querySql: def.sql,
      queryParams: { ...commonBindings, ...(def.key === 'dimension' ? { dimension: expression('=__request_params.dimension') } : {}) },
      isAppendRequestParams: false, firstRowAsObject: false, isPaging: true, pageNo: 1, pageSize: def.limit,
      isReturnPageInfo: true, offlineFile: false, timeoutSeconds: 10, limit: def.limit }),
    node('end', 'results', { resultType: 'data', returnData: expression({
      rows: { '#query.objList': { dimensionValue: '=groupkey', value: '=metricvalue' } },
      totalGroups: '=query.pageDesc.totalRows', truncated: `=query.pageDesc.totalRows > ${def.limit}`,
      unit: def.unit, metric: def.key === 'status' ? 'requestCount' : 'requestedQuantity', dimension: def.dimension,
      fromDate: '=__request_params.fromDate', toDate: '=__request_params.toDate', reviewState: '=__request_params.reviewState',
      scope: 'current-user', timeZone: 'Asia/Shanghai', dateBasis: 'requestedAt', maxRows: def.limit,
      meaning: def.meaning,
    }) }),
  ];
  nodes.forEach((item, i) => item.position = { x: i * 180, y: 120 });
  const validDates = "isnotempty(__request_params.fromDate) && isnotempty(__request_params.toDate) && formatdate(toDate(__request_params.fromDate, 'yyyy-MM-dd'), 'yyyy-MM-dd') == __request_params.fromDate && formatdate(toDate(__request_params.toDate, 'yyyy-MM-dd'), 'yyyy-MM-dd') == __request_params.toDate";
  const validState = "(__request_params.reviewState == 'all' || __request_params.reviewState == 'draft' || __request_params.reviewState == 'pending' || __request_params.reviewState == 'approved' || __request_params.reviewState == 'rejected')";
  const validDimension = def.key === 'dimension' ? " && (__request_params.dimension == 'department' || __request_params.dimension == 'product')" : '';
  const dataSchema = { type: 'object', additionalProperties: false, required: ['rows', 'totalGroups', 'truncated', 'unit', 'metric', 'dimension', 'fromDate', 'toDate', 'reviewState', 'scope', 'timeZone', 'dateBasis', 'maxRows', 'meaning'], properties: {
    rows: { type: 'array', maxItems: def.limit, items: { type: 'object', additionalProperties: false, required: ['dimensionValue', 'value'], properties: { dimensionValue: { type: 'string' }, value: { type: def.key === 'status' ? 'integer' : 'number', minimum: 0 } } } },
    totalGroups: { type: 'integer', minimum: 0 }, truncated: { type: 'boolean' }, unit: { type: 'string', const: def.unit },
    metric: { type: 'string' }, dimension: { type: 'string' }, fromDate: { type: 'string' }, toDate: { type: 'string' },
    reviewState: { type: 'string' }, scope: { type: 'string', const: 'current-user' }, timeZone: { type: 'string', const: 'Asia/Shanghai' },
    dateBasis: { type: 'string', const: 'requestedAt' }, maxRows: { type: 'integer', const: def.limit }, meaning: { type: 'string' },
  } };
  return { key: def.key, optApiId: id, optName: def.name, optDesc: def.meaning, topUnit: 'Toftxj8v', applicationId: 'TestOnt01',
    moduleId: 'Mq37gdbdS4-vEr7jxWFGBw', taskType: 'G', routeUrl: `/opt-agent/p0/statistics/${def.key}`,
    optStatus: 'N', deleted: false, asyncRun: false, exitWhenError: true, bufferFreshPeriod: 0, bufferFreshPeriodType: -1, logLevel: 1, requestBodyType: 'obj',
    extProps: { type: 'api-gateway', name: def.name, transactionErrorPolicy: 'rollbackOnError', params,
      responses: [{ statusCode: '200', description: 'HTTP与code均成功后读取data；truncated指分组结果截断', schema: { type: 'object', required: ['code', 'data'], properties: { code: { type: 'integer', const: 0 }, message: { type: 'string' }, data: dataSchema } } }],
      'x-agent': { execution: { effect: 'read', idempotent: true, openWorld: false, autoRetry: false,
        success: { httpStatus: 200, codePath: '$.code', codeEquals: 0, dataPath: '$.data' } },
        analytics: { metric: def.key === 'status' ? 'requestCount' : 'requestedQuantity', unit: def.unit, scope: 'current-user', timeZone: 'Asia/Shanghai', meaning: def.meaning } } },
    dataOptDescJson: { description: def.name, nodes, edges: [edge('start', 'sessionGate'),
      edge('sessionGate', 'inputGate', 'isnotempty(__session_user.userCode)'), edge('sessionGate', 'sessionError', 'else', '2'),
      edge('inputGate', 'rangeQuery', `${validDates} && ${validState}${validDimension}`), edge('inputGate', 'inputError', 'else', '2'),
      edge('rangeQuery', 'rangeGate'), edge('rangeGate', 'query', 'rangeQuery.dayspan >= 1 && rangeQuery.dayspan <= 366'),
      edge('rangeGate', 'inputError', 'else', '2'), edge('query', 'end') ] },
  };
});
await writeFile(new URL('../p0-statistics-apis.json', import.meta.url), JSON.stringify({ schemaVersion: 1, status: 'prepared-not-published',
  scope: { topUnit: 'Toftxj8v', applicationId: 'TestOnt01' }, artifacts }, null, 2) + '\n');
console.log(JSON.stringify(artifacts.map(({ key, optApiId }) => ({ key, optApiId }))));
