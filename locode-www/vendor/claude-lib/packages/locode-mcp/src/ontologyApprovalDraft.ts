import {
  generateOntologyTransitionDraft,
  type OntologyTransitionInput,
} from './ontologyTransitionDraft.js';

/** Projection for a reviewed single-reviewer, terminal approval workflow.
 * Workflow and business storage may commit separately: retries reconcile a completed
 * matching decision before attempting another workflow submission.
 */
export function generateOntologyApprovalDraft(
  input: OntologyTransitionInput,
  options: {
    apiId: string;
    routeUrl: string;
    lifecycleId: string;
    transitionId: string;
    binding: { serviceId: string; tableId: string; tableName: string };
    applicantProperty: string;
    reviewerUserCode: string;
    flowCode: string;
    nodeCode: string;
    approvalResult: 'agree' | 'reject';
  },
) {
  const lifecycle = input.lifecycles?.find((item) => item.id === options.lifecycleId);
  const object = input.objects.find((item) => item.id === lifecycle?.object);
  if (!lifecycle || !object) throw new Error('Reviewed lifecycle and object are required');
  const key = object.key.properties[0]!;
  const state = lifecycle.stateProperty;
  for (const id of [key, state, options.applicantProperty]) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(id))
      throw new Error('Property needs an explicit expression projection');
  }
  for (const value of [
    options.reviewerUserCode,
    options.flowCode,
    options.nodeCode,
    options.apiId,
  ]) {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid reviewed workflow identity');
  }
  if (!['agree', 'reject'].includes(options.approvalResult) || !options.routeUrl.startsWith('/'))
    throw new Error('Explicit terminal approval outcome and route are required');
  const applicant = object.properties.filter((item) => item.id === options.applicantProperty);
  if (
    applicant.length !== 1 ||
    applicant[0]?.source?.tableId !== options.binding.tableId ||
    applicant[0]?.source?.serviceId !== options.binding.serviceId ||
    options.applicantProperty === key ||
    options.applicantProperty === state
  )
    throw new Error('Applicant must be a distinct persisted property on the bound object');
  const fragment = generateOntologyTransitionDraft(input, {
    ...options,
    storedKeyExpression: `loadRecord.${key}`,
  });
  const applicantColumn = applicant[0]!.source!.column;
  if (
    !applicantColumn ||
    !/^[A-Za-z_][A-Za-z0-9_]*$/.test(applicantColumn) ||
    object.properties.some(
      (item) => (item.id === key || item.id === state) && item.source?.column === applicantColumn,
    )
  )
    throw new Error('Applicant requires a distinct, safe storage column');
  // Preserve the record-to-workflow owner binding across a separate workflow commit.
  // Both initial writeback and recovery must reject concurrent ownership changes.
  fragment.config.runSql += ` and ${applicantColumn} = :expectedApplicant`;
  fragment.config.runParams.expectedApplicant = {
    __type__: 'variable',
    value: `loadRecord.${options.applicantProperty}`,
  };
  const transition = lifecycle.transitions.find((item) => item.id === options.transitionId)!;
  const action = input.actions!.find((item) => item.id === transition.action)!;
  if (
    transition.from.length !== 1 ||
    [...transition.from, transition.to].some((value) => !/^[A-Za-z0-9_-]+$/.test(value))
  )
    throw new Error('This approval projection requires one explicit source state');
  if (
    action.effects?.some(
      (effect) => effect.kind !== 'state' || (effect.property && effect.property !== state),
    )
  )
    throw new Error('Additional action effects need their own reviewed implementation');
  if (lifecycle.transitions.some((item) => item.from.includes(transition.to)))
    throw new Error('Approval result must be terminal for this projection');
  const value = (expression: string) => ({ __type__: 'variable', value: expression });
  const first = (dataset: string, property: string) => `\${${dataset}[0].${property}}`;
  const nodes: any[] = [];
  const edges: any[] = [];
  const add = (id: string, kind: string, config: Record<string, unknown>) => {
    nodes.push({ id, kind, label: id, position: { x: nodes.length * 180, y: 120 }, config });
  };
  const connect = (source: string, port: string, target: string, targetPort: string) => {
    edges.push({
      id: `${source}-${port}-${target}`,
      source,
      sourceHandle: port,
      target,
      targetHandle: targetPort,
    });
  };
  const gate = (id: string, expression: string, message: string) => {
    add(id, 'branch', {
      conditions: [{ id: 'valid', name: '继续', expression, order: 1 }],
      elseBranch: true,
    });
    add(`${id}Error`, 'end', { resultType: 'error', returnData: { code: 701, message } });
    connect(id, 'else', `${id}Error`, 'result');
  };
  const query = (id: string, queryType: string, queryParams: Record<string, unknown>) =>
    add(id, 'flow-query', {
      queryType,
      queryParams,
      pageNo: 1,
      pageSize: 2,
      isReturnPageInfo: false,
    });
  const nodeMatch = (dataset: string) =>
    `size(${dataset}) == 1 && ${first(dataset, 'nodeInstId')} == __request_body.nodeInstId && ${first(dataset, 'nodeCode')} == '${options.nodeCode}' && isnotempty(${first(dataset, 'flowInstId')})`;
  const flowMatch = (dataset: string) =>
    `size(${dataset}) == 1 && ${first(dataset, 'flowInstId')} == ${first('loadNode', 'flowInstId')} && ${first(dataset, 'flowCode')} == '${options.flowCode}' && ${first(dataset, 'flowOptId')} == loadRecord.${key} && ${first(dataset, 'userCode')} == loadRecord.${options.applicantProperty}`;
  // Locode reject=end calls stopInstance (F); an agreed terminal flow ends normally (C).
  // F alone is not proof of rejection: require the completed matching node/tag/actor too.
  const terminalFlowState = options.approvalResult === 'reject' ? 'F' : 'C';
  const completed = (node: string, flow: string) =>
    `${nodeMatch(node)} && ${flowMatch(flow)} && ${first(node, 'nodeState')} == 'C' && ${first(node, 'nodeOptTag')} == '${options.approvalResult}' && ${first(node, 'userCode')} == __session_user.userCode && ${first(flow, 'instState')} == '${terminalFlowState}'`;
  add('start', 'start', { httpMethod: 'POST', path: options.routeUrl });
  gate(
    'inputGate',
    `isnotempty(__request_body.objectKey) && isnotempty(__request_body.nodeInstId) && __session_user.userCode == '${options.reviewerUserCode}'`,
    '缺少业务标识或当前人员不可办理',
  );
  add('loadRecord', 'query', {
    tableId: options.binding.tableId,
    queryType: 'get',
    relations: [],
    isAppendRequestParams: false,
    queryParams: { [key]: value('__request_body.objectKey') },
  });
  gate(
    'recordGate',
    `isnotempty(loadRecord.${key}) && isnotempty(loadRecord.${options.applicantProperty}) && loadRecord.${options.applicantProperty} != __session_user.userCode && (loadRecord.${state} == '${transition.from[0]}' || loadRecord.${state} == '${transition.to}')`,
    '业务记录不可办理或禁止自审',
  );
  query('loadNode', 'node', { nodeInstId: value('__request_body.nodeInstId') });
  gate('nodeGate', nodeMatch('loadNode'), '待办节点不存在或不匹配');
  query('loadFlow', 'flow', { flowInstId: value(first('loadNode', 'flowInstId')) });
  gate('bindingGate', flowMatch('loadFlow'), '流程与业务记录不匹配');
  add('completedGate', 'branch', {
    conditions: [
      {
        id: 'valid',
        name: '恢复已完成结果',
        expression: completed('loadNode', 'loadFlow'),
        order: 1,
      },
    ],
    elseBranch: true,
  });
  gate(
    'activeGate',
    `${first('loadNode', 'nodeState')} == 'N' && ${first('loadFlow', 'instState')} == 'N' && loadRecord.${state} == '${transition.from[0]}'`,
    '流程状态或已有审批结论冲突',
  );
  add('submitReview', 'submit-flow', {
    nodeInstId: value(first('loadNode', 'nodeInstId')),
    userCode: value('__session_user.userCode'),
    approvalResult: options.approvalResult,
  });
  query('readNode', 'node', { nodeInstId: value(first('loadNode', 'nodeInstId')) });
  query('readFlow', 'flow', { flowInstId: value(first('loadNode', 'flowInstId')) });
  gate(
    'outcomeGate',
    completed('readNode', 'readFlow'),
    '未核实流程终态，不回写业务状态；请核查后重试恢复',
  );
  add('alreadyWritten', 'branch', {
    conditions: [
      {
        id: 'valid',
        name: '已同步',
        expression: `loadRecord.${state} == '${transition.to}'`,
        order: 1,
      },
    ],
    elseBranch: true,
  });
  add('writeState', 'sql-run', fragment.config);
  gate(
    'writeGate',
    'writeState.affectedRows == 1',
    '业务状态已变化；流程可能已完成，请刷新后重试恢复',
  );
  add('recoverState', 'sql-run', structuredClone(fragment.config));
  gate('recoverGate', 'recoverState.affectedRows == 1', '恢复回写时业务状态已变化，请刷新核查');
  const result = {
    resultType: 'data',
    returnData: {
      objectKey: value(`loadRecord.${key}`),
      flowInstId: value(first('loadNode', 'flowInstId')),
      nodeInstId: value(first('loadNode', 'nodeInstId')),
      state: transition.to,
      approvalResult: options.approvalResult,
    },
  };
  for (const id of ['end', 'alreadyEnd', 'recoveryEnd']) add(id, 'end', structuredClone(result));
  for (const [a, p, b, q] of [
    ['start', 'request', 'inputGate', 'condition'],
    ['inputGate', 'valid', 'loadRecord', 'params'],
    ['loadRecord', 'result', 'recordGate', 'condition'],
    ['recordGate', 'valid', 'loadNode', 'input'],
    ['loadNode', 'records', 'nodeGate', 'condition'],
    ['nodeGate', 'valid', 'loadFlow', 'input'],
    ['loadFlow', 'records', 'bindingGate', 'condition'],
    ['bindingGate', 'valid', 'completedGate', 'condition'],
    ['completedGate', 'valid', 'alreadyWritten', 'condition'],
    ['completedGate', 'else', 'activeGate', 'condition'],
    ['activeGate', 'valid', 'submitReview', 'input'],
    ['submitReview', 'nextNodeInstIds', 'readNode', 'input'],
    ['readNode', 'records', 'readFlow', 'input'],
    ['readFlow', 'records', 'outcomeGate', 'condition'],
    ['outcomeGate', 'valid', 'writeState', 'params'],
    ['alreadyWritten', 'valid', 'alreadyEnd', 'result'],
    ['alreadyWritten', 'else', 'recoverState', 'params'],
    ['recoverState', 'result', 'recoverGate', 'condition'],
    ['recoverGate', 'valid', 'recoveryEnd', 'result'],
    ['writeState', 'result', 'writeGate', 'condition'],
    ['writeGate', 'valid', 'end', 'result'],
  ])
    connect(a!, p!, b!, q!);
  return {
    document: {
      id: options.apiId,
      name: `${action.id}（审批回写草稿）`,
      type: 'api-gateway' as const,
      meta: {
        taskType: 'P',
        routeUrl: options.routeUrl,
        requestBodyType: 'json',
        exitWhenError: true,
        transactionErrorPolicy: 'rollbackOnError',
      },
      nodes,
      edges,
    },
    trace: {
      ...fragment.trace,
      flowCode: options.flowCode,
      nodeCode: options.nodeCode,
      reviewerUserCode: options.reviewerUserCode,
      applicantProperty: options.applicantProperty,
      approvalResult: options.approvalResult,
      terminalFlowState,
    },
    runnable: false,
    blockers: [
      'Verify published workflow is a single-reviewer terminal flow with dedup disabled',
      'Bind API permissions and verify two-account execution; workflow service must enforce task ownership',
      'Verify cross-resource recovery with real workflow and business storage before publication',
    ],
  };
}
