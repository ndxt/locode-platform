/** Standalone workflow definitions only; PageSchema ActionChains use a different contract. */
export const FLOW_ROUTING_NODE_TYPES = [
  'branch',
  'parallel',
  'instance',
  'converge',
  'youli',
] as const;

export interface FlowTopologyIssue {
  code: string;
  nodeId: string;
  edgeIds: string[];
  message: string;
}

export function getFlowNodeMaxOutgoing(nodeType: string): number {
  if (nodeType === 'end') return 0;
  return (FLOW_ROUTING_NODE_TYPES as readonly string[]).includes(nodeType) ? Infinity : 1;
}

type RecordValue = Record<string, unknown>;
function record(value: unknown): RecordValue {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as RecordValue) : {};
}
function rows(value: unknown): RecordValue[] {
  return Array.isArray(value) ? value.map(record) : [];
}
function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Resolve the existing group entry/exit mapping without changing edge properties. */
export function resolveFlowTopologyEdges(
  value: unknown,
): Array<RecordValue & { startNodeId: string; endNodeId: string }> {
  const document = record(value);
  const groups = new Map(rows(document.groups).map((group) => [text(group.id), group]));
  return rows(document.edges).map((edge) => {
    const sourceGroup = groups.get(text(edge.startNodeId));
    const targetGroup = groups.get(text(edge.endNodeId));
    const exits = rows(sourceGroup?.exits);
    const exitId = text(edge.sourceHandle).replace(/^group-exit-/, '');
    const exit = exitId ? exits.find((item) => item.id === exitId) : exits[0];
    return {
      ...edge,
      startNodeId: sourceGroup ? text(exit?.nodeId) : text(edge.startNodeId),
      endNodeId: targetGroup ? text(targetGroup.entryNodeId) : text(edge.endNodeId),
    };
  });
}

/** Read-only validation, including group boundary expansion. Never repairs conditions or IDs. */
export function collectFlowTopologyIssues(value: unknown): FlowTopologyIssue[] {
  const document = record(value);
  const nodes = rows(document.nodes);
  const nodeById = new Map(nodes.map((node) => [text(node.id), node]));
  const issues: FlowTopologyIssue[] = [];
  const add = (code: string, nodeId: string, edges: RecordValue[], message: string) =>
    issues.push({ code, nodeId, edgeIds: edges.map((edge) => text(edge.id)), message });
  const edges = resolveFlowTopologyEdges(document);
  for (const edge of edges) {
    if (!nodeById.has(edge.startNodeId) || !nodeById.has(edge.endNodeId)) {
      add(
        'FLOW_EDGE_ENDPOINT',
        edge.startNodeId,
        [edge],
        `连线“${text(edge.id)}”的起点或终点不存在，请检查分组入口和出口。`,
      );
    }
  }
  const knownTypes = [
    'start',
    'end',
    'commonly',
    'auto',
    'child',
    'synchro',
    ...FLOW_ROUTING_NODE_TYPES,
  ];
  for (const node of nodes) {
    const id = text(node.id);
    const type = text(node.type);
    const properties = record(node.properties);
    const name = text(properties.nodeName) || id;
    const outgoing = edges.filter((edge) => edge.startNodeId === id);
    const incoming = edges.filter((edge) => edge.endNodeId === id);
    if (!knownTypes.includes(type)) {
      add('FLOW_NODE_TYPE', id, [], `节点“${name}”类型无效。`);
      continue;
    }
    if (outgoing.length > getFlowNodeMaxOutgoing(type)) {
      add(
        'FLOW_OUTGOING_LIMIT',
        id,
        outgoing,
        type === 'end'
          ? `结束节点“${name}”不能有出线。`
          : `节点“${name}”最多只能有一条出线，请在节点后添加路由节点进行分流。`,
      );
    }
    if (type === 'start' && incoming.length) {
      add('FLOW_START_INCOMING', id, incoming, `开始节点“${name}”不能有入线。`);
    }
    if (type === 'branch') {
      const otherwise = outgoing.filter(
        (edge) => text(record(edge.properties).transCondition).toLowerCase() === 'else',
      );
      if (otherwise.length > 1)
        add('FLOW_BRANCH_ELSE', id, otherwise, `分支节点“${name}”只能有一个 ELSE 默认出口。`);
      for (const edge of outgoing) {
        const condition = text(record(edge.properties).transCondition);
        if (!condition)
          add('FLOW_BRANCH_CONDITION', id, [edge], `分支节点“${name}”的出口条件不能为空。`);
        if (/\b_approveResult\b|\b_approvals\b/.test(condition)) {
          add(
            'FLOW_APPROVAL_TRANSIENT',
            id,
            [edge],
            `分支节点“${name}”不能使用审批临时变量，请使用 _approveResult_<nodeCode> 等持久化结果。`,
          );
        }
      }
    }
    if (type !== 'commonly') continue;
    let approve: RecordValue = {};
    try {
      approve = record(record(JSON.parse(text(properties.optParam))).approve);
    } catch {
      /* Property validation owns malformed JSON. */
    }
    if (!Object.keys(approve).length) continue;
    const nodeCode = text(properties.nodeCode);
    const next = outgoing.length === 1 ? nodeById.get(outgoing[0]!.endNodeId) : undefined;
    const resultEdges =
      next?.type === 'branch' ? edges.filter((edge) => edge.startNodeId === next.id) : outgoing;
    if (approve.reject === 'route' && (next?.type !== 'branch' || resultEdges.length < 2)) {
      add(
        'FLOW_APPROVAL_ROUTE',
        id,
        outgoing,
        `审批节点“${name}”的 route 否决策略需要连接独立分支节点并配置通过和否决出口。`,
      );
    }
    if (nodeCode) {
      for (const edge of resultEdges) {
        for (const match of text(record(edge.properties).transCondition).matchAll(
          /_approveResult_([A-Za-z0-9_]+)/g,
        )) {
          if (match[1] !== nodeCode)
            add(
              'FLOW_APPROVAL_CODE',
              id,
              [edge],
              `审批节点“${name}”的结果条件引用 _approveResult_${match[1]}，应使用 _approveResult_${nodeCode}。`,
            );
        }
      }
    }
  }
  return issues;
}
