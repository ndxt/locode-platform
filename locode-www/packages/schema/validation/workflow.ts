import { getFlowNodeMaxOutgoing, resolveFlowTopologyEdges } from '../types/workflow-topology';
import type { ValidationIssue } from './types';
import { isRecord, isMissingValue } from './shared';

type Row = Record<string, unknown>;
const record = (value: unknown): Row => (isRecord(value) ? value : {});
const rows = (value: unknown): Row[] => (Array.isArray(value) ? value.map(record) : []);
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const roleTypes = new Set(['GW', 'XZ', 'BJ', 'RO', 'EN', 'SF', 'NO']);
const nodeTypes = new Set([
  'start',
  'end',
  'commonly',
  'auto',
  'child',
  'synchro',
  'branch',
  'parallel',
  'instance',
  'converge',
  'youli',
]);

/** Shared by definition reminders and the corresponding canvas port interaction. */
export function getWorkflowConnectionViolation(
  nodeType: string,
  direction: 'incoming' | 'outgoing',
  count: number,
): 'startIncoming' | 'endOutgoing' | 'outgoingLimit' | undefined {
  if (direction === 'incoming') {
    return nodeType === 'start' && count > 0 ? 'startIncoming' : undefined;
  }
  if (count > getFlowNodeMaxOutgoing(nodeType)) {
    return nodeType === 'end' ? 'endOutgoing' : 'outgoingLimit';
  }
  return undefined;
}

/** All definition diagnostics are read-only reminders, including errors. */
export function validateWorkflow(content: unknown): ValidationIssue[] {
  const document = record(content);
  const issues: ValidationIssue[] = [];
  const add = (
    code: string,
    message: string,
    target: ValidationIssue['target'],
    params?: ValidationIssue['params'],
    level: ValidationIssue['level'] = 'error',
  ) =>
    issues.push({
      code,
      level,
      messageKey: `validation.workflow.${message}`,
      target,
      ...(params ? { params } : {}),
    });
  if (
    document.type !== 'workflow-flow' ||
    !Array.isArray(document.nodes) ||
    !Array.isArray(document.edges)
  ) {
    add('FLOW_DOCUMENT_STRUCTURE', 'structure', { path: '' });
    return issues;
  }
  const nodes = rows(document.nodes);
  const edges = rows(document.edges);
  const groups = rows(document.groups);
  const nodeById = new Map(nodes.map((node) => [text(node.id), node]));
  const edgeIndex = new Map(edges.map((edge, index) => [text(edge.id), index]));
  let graphValid = true;
  const nodeTarget = (index: number, field?: string): ValidationIssue['target'] => ({
    path: `/nodes/${index}${field ? `/properties/${field}` : ''}`,
    ...(text(nodes[index]?.id) ? { nodeId: text(nodes[index]?.id) } : {}),
    ...(field ? { fieldKey: field } : {}),
  });
  const edgeTarget = (index: number, field?: string): ValidationIssue['target'] => ({
    path: `/edges/${index}${field ? `/properties/${field}` : ''}`,
    ...(text(edges[index]?.id) ? { edgeId: text(edges[index]?.id) } : {}),
    ...(field ? { fieldKey: field } : {}),
  });
  const requireFields = (
    properties: Row,
    fields: string[],
    target: (field: string) => ValidationIssue['target'],
  ) => {
    for (const field of fields)
      if (isMissingValue(properties[field])) {
        add('FLOW_REQUIRED_PROPERTY', 'required', target(field), { field });
      }
  };
  const deadline = (
    properties: Row,
    target: (field: string) => ValidationIssue['target'],
    edge = false,
  ) => {
    const limitType = text(properties.limitType) || (edge ? 'I' : 'N');
    requireFields(properties, limitType !== 'N' && limitType !== 'I' ? ['timeLimit'] : [], target);
    if (properties.inheritType === '2') requireFields(properties, ['inheritNodeCode'], target);
    const expireOpt = text(properties.expireOpt);
    if (expireOpt && expireOpt !== 'O') {
      requireFields(
        properties,
        ['warningParam', ...(expireOpt === 'A' ? ['expireCallApi'] : [])],
        target,
      );
    }
  };
  const role = (properties: Row, target: (field: string) => ValidationIssue['target']) => {
    requireFields(properties, ['roleType'], target);
    const roleType = text(properties.roleType);
    if (roleType && !roleTypes.has(roleType)) {
      add('FLOW_ROLE_TYPE', 'roleType', target('roleType'), { roleType });
      return;
    }
    if (roleType && roleType !== 'NO')
      requireFields(properties, [roleType === 'EN' ? 'powerExp' : 'roleCode'], target);
  };
  const uniqueIds = (items: Row[], kind: 'nodes' | 'edges' | 'groups') => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      const id = text(item.id);
      if (!id || seen.has(id)) {
        graphValid = false;
        add(
          id ? 'FLOW_ID_DUPLICATE' : 'FLOW_ID_REQUIRED',
          id ? 'duplicateId' : 'idRequired',
          { path: `/${kind}/${index}/id`, fieldKey: 'id' },
          { id, kind },
        );
      }
      seen.add(id);
    });
  };
  uniqueIds(nodes, 'nodes');
  uniqueIds(edges, 'edges');
  uniqueIds(groups, 'groups');
  groups.forEach((group, index) => {
    const groupId = text(group.id);
    const incoming = edges.some((edge) => edge.endNodeId === groupId);
    const outgoing = edges.filter((edge) => edge.startNodeId === groupId);
    if (incoming && !nodeById.has(text(group.entryNodeId))) {
      graphValid = false;
      add('FLOW_GROUP_ENTRY', 'groupEntry', {
        path: `/groups/${index}/entryNodeId`,
        groupId,
        fieldKey: 'entryNodeId',
      });
    }
    const exits = rows(group.exits);
    for (const edge of outgoing) {
      const exitId = text(edge.sourceHandle).replace(/^group-exit-/, '');
      const exit = exitId ? exits.find((item) => item.id === exitId) : exits[0];
      if (!exit || !nodeById.has(text(exit.nodeId))) {
        graphValid = false;
        add('FLOW_GROUP_EXIT', 'groupExit', {
          path: `/groups/${index}/exits`,
          groupId,
          fieldKey: 'exits',
        });
        break;
      }
    }
  });
  const expandedEdges = resolveFlowTopologyEdges(document);
  expandedEdges.forEach((edge, index) => {
    if (!nodeById.has(edge.startNodeId) || !nodeById.has(edge.endNodeId)) {
      graphValid = false;
      add('FLOW_EDGE_ENDPOINT', 'endpoint', edgeTarget(index));
    }
    const properties = record(edge.properties);
    if (nodeById.get(edge.startNodeId)?.type === 'parallel')
      requireFields(properties, ['transCondition'], (field) => edgeTarget(index, field));
    deadline(properties, (field) => edgeTarget(index, field), true);
  });
  const attrs = record(document.attrs);
  requireFields(attrs, ['moduleId'], (field) => ({
    path: `/attrs/${field}`,
    fieldKey: field,
  }));
  const expireOpt = text(attrs.expireOpt);
  if (expireOpt && expireOpt !== 'O')
    requireFields(
      attrs,
      ['warningParam', ...(expireOpt === 'A' ? ['expireCallApi'] : [])],
      (field) => ({ path: `/attrs/${field}`, fieldKey: field }),
    );
  nodes.forEach((node, index) => {
    const id = text(node.id);
    const type = text(node.type);
    const properties = record(node.properties);
    const target = (field: string) => nodeTarget(index, field);
    if (!nodeTypes.has(type)) {
      graphValid = false;
      add('FLOW_NODE_TYPE', 'nodeType', {
        ...nodeTarget(index),
        path: `/nodes/${index}/type`,
        fieldKey: 'type',
      });
      return;
    }
    const outgoing = expandedEdges.filter((edge) => edge.startNodeId === id);
    const incoming = expandedEdges.filter((edge) => edge.endNodeId === id);
    for (const direction of ['outgoing', 'incoming'] as const) {
      const violation = getWorkflowConnectionViolation(
        type,
        direction,
        direction === 'outgoing' ? outgoing.length : incoming.length,
      );
      if (violation)
        add(
          direction === 'outgoing' ? 'FLOW_OUTGOING_LIMIT' : 'FLOW_START_INCOMING',
          violation,
          nodeTarget(index),
        );
    }
    if (type === 'commonly') {
      requireFields(properties, ['optCode', 'optType'], target);
      role(properties, target);
      deadline(properties, target);
    } else if (type === 'auto') {
      const optType = text(properties.optType);
      requireFields(properties, ['optType'], target);
      const field = (
        { M: 'messageCode', C: 'optCode', B: 'optBean', S: 'optParam' } as Record<string, string>
      )[optType];
      if (field) requireFields(properties, [field], target);
      if (
        optType &&
        optType !== 'N' &&
        optType !== 'S' &&
        (optType !== 'C' || text(properties.optCode) !== 'NO')
      )
        requireFields(properties, ['optParam'], target);
    } else if (type === 'synchro') {
      const optType = text(properties.optType);
      requireFields(properties, ['optType'], target);
      if (optType === 'T') requireFields(properties, ['syncTimeDesc'], target);
      if (optType === 'M') requireFields(properties, ['messageCode'], target);
      if (optType) requireFields(properties, ['optParam'], target);
    } else if (type === 'child') {
      requireFields(properties, ['subFlowCode'], target);
      if (text(properties.subFlowCode) && text(properties.subFlowCode) !== 'NO')
        requireFields(properties, ['optParam'], target);
      deadline(properties, target);
    } else if (type === 'instance') {
      requireFields(properties, ['multiInstType'], target);
      if (properties.multiInstType === 'D' || properties.multiInstType === 'U')
        requireFields(properties, ['unitExp'], target);
      if (properties.multiInstType === 'U') role(properties, target);
      if (properties.multiInstType === 'V') requireFields(properties, ['multiInstParam'], target);
    } else if (type === 'converge') {
      requireFields(properties, ['convergeType'], target);
      if (properties.convergeType && properties.convergeType !== 'A')
        requireFields(properties, ['convergeParam'], target);
    }
    if (type === 'branch') {
      const elseEdges = outgoing.filter(
        (edge) => text(record(edge.properties).transCondition).toLowerCase() === 'else',
      );
      if (elseEdges.length > 1) add('FLOW_BRANCH_ELSE', 'branchElse', nodeTarget(index));
      for (const edge of outgoing) {
        const condition = text(record(edge.properties).transCondition);
        const targetEdge = edgeTarget(edgeIndex.get(text(edge.id)) ?? 0, 'transCondition');
        if (!condition) add('FLOW_BRANCH_CONDITION', 'branchCondition', targetEdge);
        if (/\b_approveResult\b|\b_approvals\b/.test(condition))
          add('FLOW_APPROVAL_TRANSIENT', 'approvalTransient', targetEdge);
      }
    }
    if (type !== 'commonly') return;
    const optParam = properties.optParam;
    let binding: Row = {};
    if (typeof optParam === 'string' && optParam.trim().startsWith('{')) {
      try {
        binding = record(JSON.parse(optParam));
      } catch {
        add('FLOW_PAGE_BINDING_JSON', 'bindingJson', target('optParam'));
      }
    } else if (optParam && typeof optParam === 'object') binding = record(optParam);
    if (rows(binding.params).some((param) => !text(param.name)))
      add('FLOW_PAGE_BINDING_NAME', 'bindingName', target('optParam'));
    const approve = record(binding.approve);
    if (!Object.keys(approve).length) return;
    requireFields(properties, ['nodeCode'], target);
    const next = outgoing.length === 1 ? nodeById.get(outgoing[0]!.endNodeId) : undefined;
    const resultEdges =
      next?.type === 'branch'
        ? expandedEdges.filter((edge) => edge.startNodeId === next.id)
        : outgoing;
    if (approve.reject === 'route' && (next?.type !== 'branch' || resultEdges.length < 2))
      add('FLOW_APPROVAL_ROUTE', 'approvalRoute', nodeTarget(index));
    const nodeCode = text(properties.nodeCode);
    if (nodeCode)
      for (const edge of resultEdges)
        for (const match of text(record(edge.properties).transCondition).matchAll(
          /_approveResult_([A-Za-z0-9_]+)/g,
        )) {
          if (match[1] !== nodeCode)
            add(
              'FLOW_APPROVAL_CODE',
              'approvalCode',
              edgeTarget(edgeIndex.get(text(edge.id)) ?? 0, 'transCondition'),
              { nodeCode, actual: match[1]! },
            );
        }
  });
  const starts = nodes.filter((node) => node.type === 'start');
  if (starts.length !== 1)
    add('FLOW_START_COUNT', 'startCount', { path: '/nodes' }, { count: starts.length });
  if (!nodes.some((node) => node.type === 'end'))
    add('FLOW_END_REQUIRED', 'endRequired', { path: '/nodes' });
  if (graphValid && starts.length === 1) {
    const outgoing = new Map<string, string[]>();
    for (const edge of expandedEdges) {
      if (nodeById.get(edge.startNodeId)?.type === 'end') continue;
      const next = outgoing.get(edge.startNodeId) ?? [];
      next.push(edge.endNodeId);
      outgoing.set(edge.startNodeId, next);
    }
    const visited = new Set([text(starts[0]!.id)]);
    const queue = [...visited];
    for (let index = 0; index < queue.length; index++)
      for (const id of outgoing.get(queue[index]!) ?? []) {
        if (!visited.has(id)) {
          visited.add(id);
          queue.push(id);
        }
      }
    nodes.forEach((node, index) => {
      if (!visited.has(text(node.id)))
        add('FLOW_NODE_UNREACHABLE', 'unreachable', nodeTarget(index), undefined, 'warning');
    });
  }
  return issues;
}
