import type { GatewayNodeContract } from './shared';
import { getContractPropEntries } from '../../types/contract';
import { isContractPropVisible } from '../../types/contract-visibility';
import { mergeGatewayNodeProps } from './shared';
import { gatewayNodeContracts } from './nodes';

export type GatewayApiStaticCheckCategory =
  | 'graph'
  | 'ports'
  | 'control-flow'
  | 'node-config'
  | 'expressions';

export type GatewayApiStaticIssueSeverity = 'error' | 'warning';

export interface GatewayApiStaticIssue {
  ruleId: string;
  category: GatewayApiStaticCheckCategory;
  severity: GatewayApiStaticIssueSeverity;
  message: string;
  target?: string | undefined;
  nodeId?: string | undefined;
  edgeId?: string | undefined;
  expected?: unknown | undefined;
  actual?: unknown | undefined;
}

export interface GatewayApiStaticValidationResult {
  ok: boolean;
  checkedCategories: GatewayApiStaticCheckCategory[];
  issues: GatewayApiStaticIssue[];
}

export interface GatewayApiStaticValidationOptions {
  checks?: GatewayApiStaticCheckCategory[] | undefined;
}

interface StaticGatewayNode {
  id: string;
  kind: string;
  label?: string | undefined;
  config: Record<string, unknown>;
  raw: Record<string, unknown>;
}

interface StaticGatewayEdge {
  id: string;
  source: string;
  sourceHandle?: string | undefined;
  target: string;
  targetHandle?: string | undefined;
  raw: Record<string, unknown>;
}

const DEFAULT_CHECKS: GatewayApiStaticCheckCategory[] = [
  'graph',
  'ports',
  'control-flow',
  'node-config',
  'expressions',
];

const NODE_TYPE_TO_KIND: Record<string, string> = {
  results: 'end',
  cycle: 'loop-start',
  'finish-cycle': 'loop-end',
  defineData: 'define-data',
  sqlQuery: 'sql-query',
  sqlRun: 'sql-run',
};

const CONTRACT_BY_KIND: Record<string, GatewayNodeContract> = Object.fromEntries(
  gatewayNodeContracts.map((contract) => [
    contract.kind ?? NODE_TYPE_TO_KIND[contract.nodeType] ?? contract.nodeType,
    contract,
  ]),
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asObjectArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function readNodeKind(record: Record<string, unknown>): string {
  return typeof record.kind === 'string' ? record.kind : '';
}

function readNodeConfig(record: Record<string, unknown>): Record<string, unknown> {
  const config = record.config ?? {};
  return isRecord(config) ? config : {};
}

/** The saved editor document uses top-level kind/config, never React Flow data or backend aliases. */
export function validateGatewayApiPersistedShape(document: unknown): GatewayApiStaticIssue[] {
  const issues: GatewayApiStaticIssue[] = [];
  const invalid = (target: string, expected: string, actual: unknown) =>
    addIssue(issues, {
      ruleId: 'document-persisted-shape-invalid',
      category: 'graph',
      message: `Persisted Gateway API ${target} must be ${expected}.`,
      target,
      expected,
      actual,
    });
  const nonempty = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
  if (!isRecord(document)) {
    invalid('document', 'an object', document);
    return issues;
  }
  for (const key of ['id', 'name'] as const)
    if (!nonempty(document[key])) invalid(key, 'a nonempty string', document[key]);
  if (document.type !== 'api-gateway') invalid('type', 'api-gateway', document.type);
  if (!Array.isArray(document.nodes)) invalid('nodes', 'an array', document.nodes);
  else
    document.nodes.forEach((node, index) => {
      const target = `nodes[${index}]`;
      if (!isRecord(node)) {
        invalid(target, 'an object', node);
        return;
      }
      for (const key of ['id', 'kind'] as const)
        if (!nonempty(node[key])) invalid(`${target}.${key}`, 'a nonempty string', node[key]);
      if (typeof node.label !== 'string') invalid(`${target}.label`, 'a string', node.label);
      if (
        !isRecord(node.position) ||
        typeof node.position.x !== 'number' ||
        !Number.isFinite(node.position.x) ||
        typeof node.position.y !== 'number' ||
        !Number.isFinite(node.position.y)
      )
        invalid(`${target}.position`, 'finite numeric x and y', node.position);
      if (!isRecord(node.config)) invalid(`${target}.config`, 'an object', node.config);
    });
  if (!Array.isArray(document.edges)) invalid('edges', 'an array', document.edges);
  else
    document.edges.forEach((edge, index) => {
      const target = `edges[${index}]`;
      if (!isRecord(edge)) {
        invalid(target, 'an object', edge);
        return;
      }
      for (const key of ['id', 'source', 'target'] as const)
        if (!nonempty(edge[key])) invalid(`${target}.${key}`, 'a nonempty string', edge[key]);
      for (const key of ['sourceHandle', 'targetHandle'] as const)
        if (typeof edge[key] !== 'string') invalid(`${target}.${key}`, 'a string', edge[key]);
    });
  return issues;
}

function normalizeNodes(value: unknown): StaticGatewayNode[] {
  return asObjectArray(value).flatMap((record, index) => {
    const id =
      typeof record.id === 'string' && record.id.trim() ? record.id.trim() : `__node_${index}`;
    const kind = readNodeKind(record);
    if (!kind) return [];
    return [
      {
        id,
        kind,
        label: typeof record.label === 'string' ? record.label : undefined,
        config: readNodeConfig(record),
        raw: record,
      },
    ];
  });
}

function normalizeEdges(value: unknown): StaticGatewayEdge[] {
  return asObjectArray(value).map((record, index) => ({
    id: typeof record.id === 'string' && record.id.trim() ? record.id.trim() : `__edge_${index}`,
    source: typeof record.source === 'string' ? record.source : '',
    sourceHandle: typeof record.sourceHandle === 'string' ? record.sourceHandle : undefined,
    target: typeof record.target === 'string' ? record.target : '',
    targetHandle: typeof record.targetHandle === 'string' ? record.targetHandle : undefined,
    raw: record,
  }));
}

function addIssue(
  issues: GatewayApiStaticIssue[],
  issue: Omit<GatewayApiStaticIssue, 'severity'> & {
    severity?: GatewayApiStaticIssueSeverity | undefined;
  },
): void {
  const { severity, ...rest } = issue;
  issues.push({ ...rest, severity: severity ?? 'error' });
}

function hasCheck(
  selected: Set<GatewayApiStaticCheckCategory>,
  category: GatewayApiStaticCheckCategory,
): boolean {
  return selected.has(category);
}

function getContract(node: StaticGatewayNode | undefined): GatewayNodeContract | undefined {
  if (!node) return undefined;
  return CONTRACT_BY_KIND[node.kind];
}

function getPortIds(node: StaticGatewayNode, direction: 'inputs' | 'outputs'): string[] {
  const contract = getContract(node);
  const baseIds = (contract?.ports?.[direction] ?? [])
    .map((port) => port.id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);
  if (node.kind !== 'branch' || direction !== 'outputs') {
    return baseIds;
  }

  const conditionIds = asObjectArray(node.config.conditions)
    .map((condition) => condition.id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);
  const ids = new Set([...baseIds, ...conditionIds]);
  if (node.config.elseBranch !== false) {
    ids.add('else');
    ids.add('false');
  }
  return Array.from(ids);
}

function isCompatiblePortHandle(
  node: StaticGatewayNode,
  handle: string | undefined,
  direction: 'inputs' | 'outputs',
): boolean {
  const portIds = getPortIds(node, direction);
  if (handle && portIds.includes(handle)) return true;
  if (handle === 'input' && direction === 'inputs' && portIds.length === 1) return true;
  if (handle === 'output' && direction === 'outputs' && portIds.length === 1) return true;
  return false;
}

function requireConfig(
  issues: GatewayApiStaticIssue[],
  node: StaticGatewayNode,
  keys: string[],
): void {
  for (const key of keys) {
    const value = node.config[key];
    if (value === undefined || value === null || value === '') {
      addIssue(issues, {
        ruleId: 'node-config-required-missing',
        category: 'node-config',
        message: `节点 ${node.id} 缺少必填配置 ${key}`,
        target: `${node.id}.config.${key}`,
        nodeId: node.id,
        expected: '非空',
        actual: value,
      });
    }
  }
}

function validateNodeConfig(issues: GatewayApiStaticIssue[], nodes: StaticGatewayNode[]): void {
  for (const node of nodes) {
    const contract = getContract(node);
    if (!contract) {
      addIssue(issues, {
        ruleId: 'node-kind-unknown',
        category: 'node-config',
        message: `未知 Gateway 节点类型：${node.kind}`,
        target: node.id,
        nodeId: node.id,
        actual: node.kind,
      });
      continue;
    }
    validateContractProps(issues, node, contract);
    if (node.kind === 'start') requireConfig(issues, node, ['httpMethod', 'path']);
    if (node.kind === 'query') requireConfig(issues, node, ['tableId']);
    if (node.kind === 'update') requireConfig(issues, node, ['tableId', 'data']);
    if (node.kind === 'sql-query') requireConfig(issues, node, ['databaseId', 'querySql']);
    if (node.kind === 'sql-run' || node.kind === 'sql-write')
      requireConfig(issues, node, ['databaseId', 'runSql']);
    if (node.kind === 'script') requireConfig(issues, node, ['scriptText']);
    if (node.kind === 'define-data') requireConfig(issues, node, ['jsonValue']);
  }
}

function validateContractProps(
  issues: GatewayApiStaticIssue[],
  node: StaticGatewayNode,
  contract: GatewayNodeContract,
): void {
  const entries = getContractPropEntries({
    props: mergeGatewayNodeProps(contract.props),
  });
  const propsMeta = Object.fromEntries(entries.map(({ key, prop }) => [key, prop]));
  for (const { key, prop } of entries) {
    if (!isContractPropVisible(prop, { props: node.config, propsMeta, defaultScope: 'props' })) {
      continue;
    }
    const value = node.config[key];
    const missing = value === undefined || value === null || value === '';
    if (prop.required && missing) {
      addIssue(issues, {
        ruleId: 'node-contract-required-missing',
        category: 'node-config',
        message: `节点 ${node.id} 缺少契约必填配置 ${key}`,
        target: `${node.id}.config.${key}`,
        nodeId: node.id,
        expected: '非空',
        actual: value,
      });
    }
    if (!missing && prop.enum && prop.enum.length > 0 && !isExpressionValue(value)) {
      const allowed = prop.enum.map((entry) => (typeof entry === 'object' ? entry.value : entry));
      if (!allowed.some((entry) => Object.is(entry, value))) {
        addIssue(issues, {
          ruleId: 'node-contract-enum-invalid',
          category: 'node-config',
          message: `节点 ${node.id} 的 ${key} 不在契约枚举范围内`,
          target: `${node.id}.config.${key}`,
          nodeId: node.id,
          expected: allowed,
          actual: value,
        });
      }
    }
  }
}

function isExpressionValue(value: unknown): boolean {
  return typeof value === 'string' && (value.startsWith('=') || value.includes('${'));
}

function validateGraph(
  issues: GatewayApiStaticIssue[],
  nodes: StaticGatewayNode[],
  edges: StaticGatewayEdge[],
): void {
  const nodeIds = new Set<string>();
  for (const node of nodes) {
    if (nodeIds.has(node.id)) {
      addIssue(issues, {
        ruleId: 'node-id-duplicated',
        category: 'graph',
        message: `节点 ID 重复：${node.id}`,
        target: node.id,
        nodeId: node.id,
      });
    }
    nodeIds.add(node.id);
  }

  const edgeIds = new Set<string>();
  for (const edge of edges) {
    if (edgeIds.has(edge.id)) {
      addIssue(issues, {
        ruleId: 'edge-id-duplicated',
        category: 'graph',
        message: `连线 ID 重复：${edge.id}`,
        target: edge.id,
        edgeId: edge.id,
      });
    }
    edgeIds.add(edge.id);
    if (edge.source && edge.source === edge.target) {
      addIssue(issues, {
        ruleId: 'edge-self-loop',
        category: 'graph',
        message: `连线 ${edge.id} 不能连接自身节点`,
        target: edge.id,
        edgeId: edge.id,
      });
    }
  }

  const startNodes = nodes.filter((node) => node.kind === 'start');
  const endNodes = nodes.filter((node) => node.kind === 'end');
  if (startNodes.length !== 1) {
    addIssue(issues, {
      ruleId: 'start-node-count-invalid',
      category: 'graph',
      message: `接口必须且只能有一个开始节点，当前 ${startNodes.length} 个`,
      target: 'nodes.start',
      expected: 1,
      actual: startNodes.length,
    });
  }
  if (endNodes.length === 0) {
    addIssue(issues, {
      ruleId: 'end-node-count-invalid',
      category: 'graph',
      message: '接口至少需要一个结束节点',
      target: 'nodes.end',
      expected: '>= 1',
      actual: endNodes.length,
    });
  }
}

function validatePorts(
  issues: GatewayApiStaticIssue[],
  nodes: StaticGatewayNode[],
  edges: StaticGatewayEdge[],
): void {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const incomingHandles = new Map<string, string>();
  const outgoingCount = new Map<string, number>();

  for (const edge of edges) {
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    if (!source) {
      addIssue(issues, {
        ruleId: 'edge-source-missing',
        category: 'ports',
        message: `连线 ${edge.id} 的来源节点不存在`,
        target: `${edge.id}.source`,
        edgeId: edge.id,
        expected: 'existing node',
        actual: edge.source,
      });
    } else if (!isCompatiblePortHandle(source, edge.sourceHandle, 'outputs')) {
      addIssue(issues, {
        ruleId: 'edge-source-handle-invalid',
        category: 'ports',
        message: `连线 ${edge.id} 的来源端口无效`,
        target: `${edge.id}.sourceHandle`,
        edgeId: edge.id,
        nodeId: source.id,
        expected: getPortIds(source, 'outputs'),
        actual: edge.sourceHandle,
      });
    }

    if (!target) {
      addIssue(issues, {
        ruleId: 'edge-target-missing',
        category: 'ports',
        message: `连线 ${edge.id} 的目标节点不存在`,
        target: `${edge.id}.target`,
        edgeId: edge.id,
        expected: 'existing node',
        actual: edge.target,
      });
    } else if (!isCompatiblePortHandle(target, edge.targetHandle, 'inputs')) {
      addIssue(issues, {
        ruleId: 'edge-target-handle-invalid',
        category: 'ports',
        message: `连线 ${edge.id} 的目标端口无效`,
        target: `${edge.id}.targetHandle`,
        edgeId: edge.id,
        nodeId: target.id,
        expected: getPortIds(target, 'inputs'),
        actual: edge.targetHandle,
      });
    }

    if (source) {
      outgoingCount.set(source.id, (outgoingCount.get(source.id) ?? 0) + 1);
    }
    if (target) {
      const handleKey = `${target.id}:${edge.targetHandle ?? ''}`;
      const previous = incomingHandles.get(handleKey);
      if (previous) {
        addIssue(issues, {
          ruleId: 'edge-target-handle-multiple',
          category: 'ports',
          message: `节点 ${target.id} 的同一输入端口被多条线连接`,
          target: `${target.id}.${edge.targetHandle ?? 'input'}`,
          edgeId: edge.id,
          nodeId: target.id,
          expected: previous,
          actual: edge.id,
        });
      } else {
        incomingHandles.set(handleKey, edge.id);
      }
    }
  }

  for (const node of nodes) {
    const count = outgoingCount.get(node.id) ?? 0;
    if (count > 1 && node.kind !== 'branch') {
      addIssue(issues, {
        ruleId: 'node-non-branch-multiple-outgoing',
        category: 'ports',
        message: `非分支节点 ${node.id} 不能有多条输出连线`,
        target: node.id,
        nodeId: node.id,
        expected: '0 或 1 条输出',
        actual: count,
      });
    }
  }
}

function collectReachableNodes(
  startId: string | undefined,
  edges: StaticGatewayEdge[],
): Set<string> {
  const reachable = new Set<string>();
  if (!startId) return reachable;
  const outgoing = new Map<string, string[]>();
  for (const edge of edges) {
    if (!edge.source || !edge.target) continue;
    const next = outgoing.get(edge.source) ?? [];
    next.push(edge.target);
    outgoing.set(edge.source, next);
  }
  const queue = [startId];
  reachable.add(startId);
  while (queue.length) {
    const current = queue.shift()!;
    for (const target of outgoing.get(current) ?? []) {
      if (reachable.has(target)) continue;
      reachable.add(target);
      queue.push(target);
    }
  }
  return reachable;
}

function validateControlFlow(
  issues: GatewayApiStaticIssue[],
  nodes: StaticGatewayNode[],
  edges: StaticGatewayEdge[],
): void {
  const startId = nodes.find((node) => node.kind === 'start')?.id;
  const reachable = collectReachableNodes(startId, edges);
  for (const node of nodes) {
    if (startId && !reachable.has(node.id)) {
      addIssue(issues, {
        ruleId: 'node-unreachable-from-start',
        category: 'control-flow',
        message: `节点 ${node.id} 无法从开始节点到达`,
        target: node.id,
        nodeId: node.id,
      });
    }
  }

  const loopStartCount = nodes.filter((node) => node.kind === 'loop-start').length;
  const loopEndCount = nodes.filter((node) => node.kind === 'loop-end').length;
  if (loopStartCount !== loopEndCount) {
    addIssue(issues, {
      ruleId: 'loop-start-end-unpaired',
      category: 'control-flow',
      message: `循环开始与循环结束节点数量不匹配`,
      target: 'loop',
      expected: loopStartCount,
      actual: loopEndCount,
    });
  }
  if (loopStartCount === 0) {
    for (const node of nodes) {
      if (node.kind === 'loop-break' || node.kind === 'loop-continue') {
        addIssue(issues, {
          ruleId: 'loop-jump-without-loop',
          category: 'control-flow',
          message: `节点 ${node.id} 不能在无循环上下文中使用`,
          target: node.id,
          nodeId: node.id,
        });
      }
    }
  }
}

function walkValues(
  value: unknown,
  path: string,
  visit: (path: string, value: unknown) => void,
): void {
  visit(path, value);
  if (Array.isArray(value)) {
    value.forEach((item, index) => walkValues(item, `${path}[${index}]`, visit));
    return;
  }
  if (isRecord(value)) {
    for (const [key, child] of Object.entries(value)) {
      walkValues(child, path ? `${path}.${key}` : key, visit);
    }
  }
}

function validateExpressions(issues: GatewayApiStaticIssue[], nodes: StaticGatewayNode[]): void {
  const nodeIds = new Set(nodes.map((node) => node.id));
  for (const node of nodes) {
    const validateArrayPath = (path: string, expression: string) => {
      // Native VariableFormula treats a bare '[' as an array literal, ending the label.
      // Quoted data and explicit ${path} references have different native token rules.
      const code = expression.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\$\{[^}]*\}/g, '');
      if (!/[A-Za-z_][\w.]*\s*\[/.test(code)) return;
      addIssue(issues, {
        ruleId: 'expression-bare-array-path',
        category: 'expressions',
        message: `表达式 ${path} 的裸数组下标会截断原生公式；用 \${node_query[0].fieldName} 引用完整字段路径`,
        target: path,
        nodeId: node.id,
        actual: expression,
      });
    };
    walkValues(node.config, `${node.id}.config`, (path, value) => {
      if (isRecord(value) && typeof value.value === 'string') {
        if (value.__type__ === 'variable' || value.__type__ === 'variable-template') {
          validateArrayPath(`${path}.value`, value.value);
        } else if (value.__type__ === 'template' && value.value.startsWith('=')) {
          validateArrayPath(`${path}.value`, value.value.slice(1));
        }
      }
      if (
        node.kind === 'branch' &&
        /\.conditions\[\d+\]\.expression$/.test(path) &&
        typeof value === 'string'
      ) {
        validateArrayPath(path, value);
      }
      if (isRecord(value) && value.__type__ === 'constant') {
        addIssue(issues, {
          ruleId: 'expression-unsupported-constant-wrapper',
          category: 'expressions',
          message: `参数 ${path} 使用了不支持的 constant 包装；常量应直接存储，否则运行时会返回包装对象`,
          target: path,
          nodeId: node.id,
          actual: value,
        });
      }
      if (isRecord(value) && value.__type__ === 'function') {
        addIssue(issues, {
          ruleId: 'expression-unsupported-function-wrapper',
          category: 'expressions',
          message: `参数 ${path} 使用了不支持的 function 包装；函数调用应放在 variable.value 或 template.value 的 = 表达式中，否则运行时会返回包装对象`,
          target: path,
          nodeId: node.id,
          actual: value,
        });
      }
      if (typeof value !== 'string') return;
      if (value.includes('{{') || value.includes('}}')) {
        addIssue(issues, {
          ruleId: 'expression-legacy-mustache',
          category: 'expressions',
          message: `表达式 ${path} 使用了旧的 {{ }} 写法`,
          target: path,
          nodeId: node.id,
          actual: value,
        });
      }
      if (/\brequest\.(query|body|params)\b/.test(value)) {
        addIssue(issues, {
          ruleId: 'expression-legacy-request-context',
          category: 'expressions',
          message: `表达式 ${path} 使用了旧 request.* 上下文`,
          target: path,
          nodeId: node.id,
          actual: value,
        });
      }
      if (node.kind === 'end' && /^node_[A-Za-z0-9_]+\.result\b/.test(value)) {
        const referencedNodeId = value.split('.')[0]!;
        if (nodeIds.has(referencedNodeId)) {
          addIssue(issues, {
            ruleId: 'end-return-data-node-path',
            category: 'expressions',
            severity: 'warning',
            message: `结束节点建议直接返回上游节点 id，不追加 .result`,
            target: path,
            nodeId: node.id,
            expected: referencedNodeId,
            actual: value,
          });
        }
      }
    });
  }
}

export function validateGatewayApiStaticDocument(
  document: unknown,
  options: GatewayApiStaticValidationOptions = {},
): GatewayApiStaticValidationResult {
  const selectedChecks = new Set(
    (options.checks?.length ? options.checks : DEFAULT_CHECKS).filter((item) =>
      DEFAULT_CHECKS.includes(item),
    ),
  );
  const checkedCategories = Array.from(selectedChecks);
  const issues: GatewayApiStaticIssue[] = [];
  if (!isRecord(document)) {
    addIssue(issues, {
      ruleId: 'document-invalid',
      category: 'graph',
      message: 'Gateway API 文档必须是对象',
      target: 'document',
      actual: document,
    });
    return { ok: false, checkedCategories, issues };
  }
  if (document.type !== 'api-gateway') {
    addIssue(issues, {
      ruleId: 'document-type-invalid',
      category: 'graph',
      message: 'Gateway API 文档 type 必须是 api-gateway',
      target: 'type',
      expected: 'api-gateway',
      actual: document.type,
    });
  }

  const nodes = normalizeNodes(document.nodes);
  const edges = normalizeEdges(document.edges);
  if (hasCheck(selectedChecks, 'graph')) issues.push(...validateGatewayApiPersistedShape(document));

  // Both OPT_DESC columns are varchar(256); H2 precision counts UTF-16 units.
  const description = isRecord(document.meta) ? document.meta.optDesc : undefined;
  if (
    hasCheck(selectedChecks, 'graph') &&
    typeof description === 'string' &&
    description.length > 256
  ) {
    addIssue(issues, {
      ruleId: 'document-description-too-long',
      category: 'graph',
      message: '接口说明 meta.optDesc 不能超过256个 UTF-16 单元；详细设计请保存在需求或模型文档中',
      target: 'meta.optDesc',
      expected: 256,
      actual: description.length,
    });
  }

  if (hasCheck(selectedChecks, 'graph')) validateGraph(issues, nodes, edges);
  if (hasCheck(selectedChecks, 'ports')) validatePorts(issues, nodes, edges);
  if (hasCheck(selectedChecks, 'control-flow')) validateControlFlow(issues, nodes, edges);
  if (hasCheck(selectedChecks, 'node-config')) validateNodeConfig(issues, nodes);
  if (hasCheck(selectedChecks, 'expressions')) validateExpressions(issues, nodes);

  return {
    ok: !issues.some((issue) => issue.severity === 'error'),
    checkedCategories,
    issues,
  };
}

export const gatewayApiStaticCheckCategories = DEFAULT_CHECKS;
