/** Pure authored JSON projection. No backend read, business defaults, layout engine or IO. */
export interface FlowIntentIssue {
  code: 'FLOW_INTENT_CONFLICT' | 'FLOW_SAVE_UNREPRESENTABLE' | 'FLOW_JSON_INVALID';
  pointer: string;
  message: string;
}
export interface FlowIntentDerivation {
  pointer: string;
  value: unknown;
  source: string;
}
export const WORKFLOW_FLOW_INTENT_NORMALIZER_ID = 'locode-workflow-flow-intent-v1';
export const WORKFLOW_FLOW_NODE_IDENTITIES = {
  start: { nodeType: 'A', label: '开始' },
  commonly: { nodeType: 'C', label: '交互操作' },
  auto: { nodeType: 'D', label: '自动执行' },
  child: { nodeType: 'S', label: '子流程' },
  synchro: { nodeType: 'E', label: '同步' },
  end: { nodeType: 'F', label: '结束' },
  branch: { nodeType: 'R', routerType: 'D', label: '分支' },
  parallel: { nodeType: 'R', routerType: 'H', label: '并行' },
  instance: { nodeType: 'R', routerType: 'G', label: '多实例' },
  converge: { nodeType: 'R', routerType: 'E', label: '汇聚' },
  youli: { nodeType: 'R', routerType: 'R', label: '游离' },
} as const;
export type WorkflowFlowKind = keyof typeof WORKFLOW_FLOW_NODE_IDENTITIES;
export const WORKFLOW_FLOW_NODE_PROPERTY_KEYS = [
  'nodeName',
  'nodeCode',
  'groupId',
  'stageCode',
  'optType',
  'optCode',
  'optBean',
  'messageCode',
  'optParam',
  'subFlowCode',
  'roleType',
  'roleCode',
  'unitExp',
  'powerExp',
  'multiInstType',
  'multiInstParam',
  'convergeType',
  'convergeParam',
  'limitType',
  'timeLimit',
  'inheritType',
  'inheritNodeCode',
  'expireOpt',
  'expireCallApi',
  'warningParam',
  'noticeType',
  'noticeUserExp',
  'noticeMessage',
  'nodeDesc',
] as const;
export const WORKFLOW_FLOW_EDGE_PROPERTY_KEYS = [
  'label',
  'transName',
  'transCondition',
  'limitType',
  'timeLimit',
  'canIgnore',
  'transDesc',
  'lineAttrs',
] as const;
const record = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (v: object, key: string) => Object.prototype.hasOwnProperty.call(v, key);
const escaped = (key: string) => key.replaceAll('~', '~0').replaceAll('/', '~1');
function cloneJSON(value: unknown, path: string, seen = new Set<object>()): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (!record(value) && !Array.isArray(value)) throw new Error('FLOW_JSON_INVALID ' + path);
  if (seen.has(value)) throw new Error('FLOW_JSON_INVALID ' + path);
  if (
    record(value) &&
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  )
    throw new Error('FLOW_JSON_INVALID ' + path);
  seen.add(value);
  const result = Array.isArray(value)
    ? value.map((item, i) => cloneJSON(item, path + '/' + i, seen))
    : Object.fromEntries(
        Object.entries(value)
          .filter(([, item]) => item !== undefined)
          .map(([key, item]) => [key, cloneJSON(item, path + '/' + escaped(key), seen)]),
      );
  seen.delete(value);
  return result;
}
/** Derive only absent redundant identities. Conflicting supplied values remain intact for validation. */
export function normalizeWorkflowFlowIntent(input: unknown): {
  document: Record<string, unknown>;
  derivations: FlowIntentDerivation[];
} {
  const document = cloneJSON(input, '') as Record<string, unknown>;
  if (!record(document)) throw new Error('FLOW_JSON_INVALID /');
  const derivations: FlowIntentDerivation[] = [];
  const derive = (
    target: Record<string, unknown>,
    key: string,
    value: unknown,
    pointer: string,
    source: string,
  ) => {
    if (own(target, key)) return;
    target[key] = value;
    derivations.push({ pointer, value, source });
  };
  if (!own(document, 'attrs')) document.attrs = {};
  if (record(document.attrs)) {
    if (typeof document.id === 'string')
      derive(document.attrs, 'flowCode', document.id, '/attrs/flowCode', '/id');
    if (typeof document.name === 'string')
      derive(document.attrs, 'flowName', document.name, '/attrs/flowName', '/name');
    if (
      record(document.layout) &&
      ['vertical', 'horizontal'].includes(String(document.layout.direction))
    )
      derive(
        document.attrs,
        'layoutDirection',
        document.layout.direction,
        '/attrs/layoutDirection',
        '/layout/direction',
      );
  }
  if (Array.isArray(document.nodes))
    document.nodes.forEach((node, i) => {
      if (
        !record(node) ||
        typeof node.type !== 'string' ||
        !own(WORKFLOW_FLOW_NODE_IDENTITIES, node.type) ||
        !record(node.properties)
      )
        return;
      const identity = WORKFLOW_FLOW_NODE_IDENTITIES[node.type as WorkflowFlowKind],
        base = '/nodes/' + i + '/properties/';
      derive(node.properties, 'type', node.type, base + 'type', '/nodes/' + i + '/type');
      derive(
        node.properties,
        'nodeType',
        identity.nodeType,
        base + 'nodeType',
        '/nodes/' + i + '/type',
      );
      derive(node.properties, 'label', identity.label, base + 'label', '/nodes/' + i + '/type');
      derive(
        node.properties,
        'nodeName',
        identity.label,
        base + 'nodeName',
        '/nodes/' + i + '/type',
      );
      derive(node.properties, 'nodeCode', node.id, base + 'nodeCode', '/nodes/' + i + '/id');
      if ('routerType' in identity) {
        derive(
          node.properties,
          'routerType',
          identity.routerType,
          base + 'routerType',
          '/nodes/' + i + '/type',
        );
        derive(
          node.properties,
          'optType',
          identity.routerType,
          base + 'optType',
          '/nodes/' + i + '/type',
        );
      }
    });
  if (Array.isArray(document.edges))
    document.edges.forEach((edge, i) => {
      if (record(edge))
        derive(edge, 'type', 'customLine', '/edges/' + i + '/type', 'current transition renderer');
    });
  return { document, derivations };
}
export function resolveWorkflowFlowKind(
  nodeType: unknown,
  routerType?: unknown,
): WorkflowFlowKind | undefined {
  return (
    Object.entries(WORKFLOW_FLOW_NODE_IDENTITIES) as Array<
      [WorkflowFlowKind, { nodeType: string; routerType?: string }]
    >
  ).find(
    ([, identity]) =>
      identity.nodeType === nodeType &&
      (identity.nodeType !== 'R' || identity.routerType === routerType),
  )?.[0];
}
/** Current two-writer save capability, never an input-deletion or roundtrip normalizer. */
export function collectWorkflowFlowSaveIssues(input: unknown): FlowIntentIssue[] {
  const issues: FlowIntentIssue[] = [];
  const issue = (
    pointer: string,
    message: string,
    code: FlowIntentIssue['code'] = 'FLOW_SAVE_UNREPRESENTABLE',
  ) => issues.push({ code, pointer, message });
  let document: Record<string, unknown>;
  try {
    document = normalizeWorkflowFlowIntent(input).document;
  } catch (error) {
    return [
      {
        code: 'FLOW_JSON_INVALID',
        pointer:
          String(error instanceof Error ? error.message : '').replace(/^FLOW_JSON_INVALID /, '') ||
          '/',
        message: 'Flow intent must be finite, plain JSON.',
      },
    ];
  }
  const keys = (value: Record<string, unknown>, allowed: readonly string[], path: string) => {
    for (const key of Object.keys(value))
      if (!allowed.includes(key))
        issue(
          path + '/' + escaped(key),
          'The current flow save transport cannot preserve this authored field.',
        );
  };
  const nonempty = (value: unknown, path: string) => {
    if (typeof value !== 'string' || !value.trim()) issue(path, 'A nonempty string is required.');
  };
  const finite = (value: unknown, path: string) => {
    if (typeof value !== 'number' || !Number.isFinite(value))
      issue(path, 'A finite number is required.');
  };
  const conflict = (value: unknown, expected: unknown, path: string) => {
    if (value !== expected)
      issue(
        path,
        'Supplied identity conflicts with its declared authority.',
        'FLOW_INTENT_CONFLICT',
      );
  };
  const elementLayout = (value: unknown, path: string) => {
    if (!record(value)) {
      issue(path, 'Position provenance must be an object.');
      return;
    }
    keys(value, ['version', 'mode', 'fixed'], path);
    if (
      value.version !== 1 ||
      !['auto', 'manual'].includes(String(value.mode)) ||
      (own(value, 'fixed') && typeof value.fixed !== 'boolean')
    )
      issue(path, 'Invalid position provenance.');
  };
  const port = (value: unknown, path: string, nodePort = false) => {
    if (!record(value)) {
      issue(path, 'A port must be an object.');
      return;
    }
    keys(
      value,
      nodePort ? ['id', 'kind', 'side', 'offset', 'mode'] : ['side', 'offset', 'mode'],
      path,
    );
    if (nodePort) {
      nonempty(value.id, path + '/id');
      if (!['source', 'target'].includes(String(value.kind)))
        issue(path + '/kind', 'Invalid port kind.');
    }
    if (!['top', 'right', 'bottom', 'left'].includes(String(value.side)))
      issue(path + '/side', 'Invalid side.');
    if (typeof value.offset !== 'number' || value.offset < 0 || value.offset > 1)
      issue(path + '/offset', 'Port offset must be between zero and one.');
    if (own(value, 'mode') && !['manual', 'auto'].includes(String(value.mode)))
      issue(path + '/mode', 'Invalid port mode.');
  };
  const point = (value: unknown, path: string) => {
    if (!record(value)) {
      issue(path, 'A point must be an object.');
      return;
    }
    keys(value, ['x', 'y'], path);
    finite(value.x, path + '/x');
    finite(value.y, path + '/y');
  };
  keys(
    document,
    [
      'id',
      'name',
      'type',
      'attrs',
      'nodes',
      'edges',
      'groups',
      'stages',
      'variables',
      'roles',
      'organizes',
      'layout',
      'viewport',
    ],
    '',
  );
  nonempty(document.id, '/id');
  nonempty(document.name, '/name');
  if (document.type !== 'workflow-flow') issue('/type', 'Expected workflow-flow.');
  if (!record(document.attrs)) issue('/attrs', 'Flow attrs must be an object.');
  else {
    if (own(document.attrs, 'moduleId')) nonempty(document.attrs.moduleId, '/attrs/moduleId');
    conflict(document.attrs.flowCode, document.id, '/attrs/flowCode');
    conflict(document.attrs.flowName, document.name, '/attrs/flowName');
    for (const key of ['layoutDirection', 'stageLayoutDirection'])
      if (own(document.attrs, key)) {
        if (!['vertical', 'horizontal'].includes(String(document.attrs[key])))
          issue('/attrs/' + key, 'Invalid layout direction.');
        if (record(document.layout) && own(document.layout, 'direction'))
          conflict(document.attrs[key], document.layout.direction, '/attrs/' + key);
      }
    if (own(document.attrs, 'layoutDirection') && own(document.attrs, 'stageLayoutDirection'))
      conflict(
        document.attrs.stageLayoutDirection,
        document.attrs.layoutDirection,
        '/attrs/stageLayoutDirection',
      );
  }
  if (own(document, 'layout')) {
    const layout = document.layout;
    if (!record(layout)) issue('/layout', 'Document layout must be an object.');
    else {
      keys(layout, ['version', 'direction', 'engineVersion'], '/layout');
      if (
        layout.version !== 1 ||
        !['vertical', 'horizontal'].includes(String(layout.direction)) ||
        typeof layout.engineVersion !== 'string'
      )
        issue('/layout', 'Invalid document layout.');
    }
  }
  if (own(document, 'viewport')) {
    if (!record(document.viewport)) issue('/viewport', 'Viewport must be an object.');
    else {
      keys(document.viewport, ['x', 'y', 'zoom'], '/viewport');
      for (const key of ['x', 'y', 'zoom']) finite(document.viewport[key], '/viewport/' + key);
    }
  }
  for (const key of ['groups', 'stages', 'variables', 'roles', 'organizes'])
    if (own(document, key) && !Array.isArray(document[key]))
      issue('/' + key, 'A declared collection must be an array.');
  for (const key of ['groups', 'stages'])
    if (Array.isArray(document[key]))
      document[key].forEach((value, i) => {
        if (!record(value)) issue('/' + key + '/' + i, 'Container must be an object.');
        else if (own(value, 'layout')) elementLayout(value.layout, '/' + key + '/' + i + '/layout');
      });
  if (!Array.isArray(document.nodes)) issue('/nodes', 'Nodes must be an array.');
  else
    document.nodes.forEach((node, i) => {
      const path = '/nodes/' + i;
      if (!record(node)) {
        issue(path, 'Node must be an object.');
        return;
      }
      keys(node, ['id', 'type', 'x', 'y', 'properties', 'ports', 'layout'], path);
      nonempty(node.id, path + '/id');
      finite(node.x, path + '/x');
      finite(node.y, path + '/y');
      const identity =
        typeof node.type === 'string' && own(WORKFLOW_FLOW_NODE_IDENTITIES, node.type)
          ? WORKFLOW_FLOW_NODE_IDENTITIES[node.type as WorkflowFlowKind]
          : undefined;
      if (!identity)
        issue(path + '/type', 'Unknown current node kind; no implicit commonly/branch mapping.');
      if (!record(node.properties)) {
        issue(path + '/properties', 'Properties must be an object.');
        return;
      }
      const props = node.properties;
      keys(
        props,
        [...WORKFLOW_FLOW_NODE_PROPERTY_KEYS, 'type', 'nodeType', 'routerType', 'label'],
        path + '/properties',
      );
      if (identity) {
        conflict(props.type, node.type, path + '/properties/type');
        conflict(props.nodeType, identity.nodeType, path + '/properties/nodeType');
        if ('routerType' in identity) {
          conflict(props.routerType, identity.routerType, path + '/properties/routerType');
          if (own(props, 'optType'))
            conflict(props.optType, identity.routerType, path + '/properties/optType');
        } else if (own(props, 'routerType'))
          issue(
            path + '/properties/routerType',
            'This node has no routing discriminator.',
            'FLOW_INTENT_CONFLICT',
          );
        if (identity.nodeType === 'C' && own(props, 'optParam') && props.optParam !== null) {
          if (typeof props.optParam === 'string' && props.optParam.trim()) {
            try {
              if (!record(JSON.parse(props.optParam)))
                issue(path + '/properties/optParam', 'PageBinding must describe a JSON object.');
            } catch {
              issue(path + '/properties/optParam', 'PageBinding must describe a JSON object.');
            }
          } else if (typeof props.optParam !== 'string' && !record(props.optParam))
            issue(
              path + '/properties/optParam',
              'PageBinding must be an object or JSON object string.',
            );
        }
      }
      if (own(node, 'layout')) elementLayout(node.layout, path + '/layout');
      if (own(node, 'ports')) {
        if (!Array.isArray(node.ports)) issue(path + '/ports', 'Ports must be an array.');
        else node.ports.forEach((p, j) => port(p, path + '/ports/' + j, true));
      }
    });
  if (!Array.isArray(document.edges)) issue('/edges', 'Edges must be an array.');
  else
    document.edges.forEach((edge, i) => {
      const path = '/edges/' + i;
      if (!record(edge)) {
        issue(path, 'Edge must be an object.');
        return;
      }
      keys(
        edge,
        [
          'id',
          'startNodeId',
          'endNodeId',
          'type',
          'properties',
          'layout',
          'sourceHandle',
          'targetHandle',
        ],
        path,
      );
      for (const key of ['id', 'startNodeId', 'endNodeId']) nonempty(edge[key], path + '/' + key);
      if (own(edge, 'type') && edge.type !== 'customLine')
        issue(path + '/type', 'Current transition renderer is customLine.');
      if (!record(edge.properties))
        issue(path + '/properties', 'Edge properties must be an object.');
      else keys(edge.properties, WORKFLOW_FLOW_EDGE_PROPERTY_KEYS, path + '/properties');
      for (const key of ['sourceHandle', 'targetHandle'])
        if (own(edge, key) && edge[key] !== null && typeof edge[key] !== 'string')
          issue(path + '/' + key, 'Handle must be a string or null.');
      if (own(edge, 'layout')) {
        const layout = edge.layout;
        if (!record(layout)) issue(path + '/layout', 'Edge layout must be an object.');
        else {
          keys(
            layout,
            ['version', 'mode', 'points', 'sourcePort', 'targetPort', 'labelPoint'],
            path + '/layout',
          );
          if (layout.version !== 1 || !['auto', 'manual'].includes(String(layout.mode)))
            issue(path + '/layout', 'Invalid edge layout.');
          if (
            !Array.isArray(layout.points) ||
            layout.points.length < 2 ||
            layout.points.length > 1024
          )
            issue(path + '/layout/points', 'Edge layout needs two through 1024 points.');
          else layout.points.forEach((p, j) => point(p, path + '/layout/points/' + j));
          port(layout.sourcePort, path + '/layout/sourcePort');
          port(layout.targetPort, path + '/layout/targetPort');
          if (own(layout, 'labelPoint')) point(layout.labelPoint, path + '/layout/labelPoint');
        }
      }
    });
  return issues;
}
export function assertWorkflowFlowSaveIntent(input: unknown): Record<string, unknown> {
  const issues = collectWorkflowFlowSaveIssues(input);
  if (issues.length)
    throw new Error(
      issues.map((issue) => issue.code + ' ' + issue.pointer + ': ' + issue.message).join('; '),
    );
  return normalizeWorkflowFlowIntent(input).document;
}

/** Bind an already resolved writer owner; pure codec inputs may omit moduleId. */
export function bindWorkflowFlowSaveIntent(
  input: unknown,
  owner: { id: string; moduleId?: string },
): Record<string, unknown> {
  const document = assertWorkflowFlowSaveIntent(input);
  if (document.id !== owner.id)
    throw new Error('FLOW_INTENT_CONFLICT /id: Writer identity differs from authored identity.');
  const attrs = document.attrs as Record<string, unknown>;
  if (owner.moduleId !== undefined) {
    if (own(attrs, 'moduleId') && attrs.moduleId !== owner.moduleId)
      throw new Error(
        'FLOW_INTENT_CONFLICT /attrs/moduleId: Writer owner differs from authored owner.',
      );
    attrs.moduleId = owner.moduleId;
  }
  return document;
}
/** Current business wrappers, shared by both flow writers. */
export function workflowOptParamToBackend(
  value: unknown,
  nodeType: unknown,
  optType: unknown,
): unknown {
  if (typeof value !== 'string') return value;
  if (nodeType === 'D' && optType === 'S') return { script: value };
  if (optType === 'M') return { eventParam: value };
  if (nodeType === 'D' && optType === 'C') return value;
  if (nodeType === 'C' && !value.trim()) return null;
  // Preserve the existing MCP generic JSONObject semantics for all remaining kinds.
  try {
    const parsed: unknown = JSON.parse(value);
    return record(parsed) ? parsed : value;
  } catch {
    return value;
  }
}
function canonicalJSON(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonicalJSON).join(',') + ']';
  if (record(value))
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map((key) => JSON.stringify(key) + ':' + canonicalJSON(value[key]))
        .join(',') +
      '}'
    );
  return JSON.stringify(value) ?? 'undefined';
}
/** editorOptParam is current draft presentation provenance, never an alternate business value. */
export function workflowOptParamToFrontend(
  value: unknown,
  nodeType: unknown,
  optType: unknown,
  presentation?: { value: unknown },
): unknown {
  if (presentation) {
    if (
      canonicalJSON(workflowOptParamToBackend(presentation.value, nodeType, optType)) !==
      canonicalJSON(value)
    )
      throw new Error(
        'FLOW_INTENT_CONFLICT /properties/optParam: Saved business value differs from its presentation provenance.',
      );
    return presentation.value;
  }
  if (!record(value)) return value;
  if (nodeType === 'D' && optType === 'S') return value.script ?? '';
  if (optType === 'M') return value.eventParam ?? '';
  if (nodeType === 'C' || (nodeType === 'D' && optType === 'C')) return JSON.stringify(value);
  return value;
}
/** Publishing remaps transition IDs; rebind only generated handle IDs, retaining custom ports. */
export function rebindPublishedWorkflowHandles(
  document: Record<string, unknown>,
  origins: Record<string, unknown>,
): void {
  if (!Array.isArray(document.edges) || !Array.isArray(document.nodes)) return;
  for (const edge of document.edges) {
    if (!record(edge) || !record(edge.layout)) continue;
    for (const [key, prefix, nodeKey, kind] of [
      ['sourceHandle', 'source:', 'startNodeId', 'source'],
      ['targetHandle', 'target:', 'endNodeId', 'target'],
    ] as const) {
      const old = edge[key];
      const origin = origins[String(edge.id)];
      if (typeof origin !== 'string' || origin === edge.id || old !== prefix + origin) continue;
      const id = prefix + String(edge.id);
      const node: unknown = document.nodes.find(
        (item) => record(item) && item.id === edge[nodeKey],
      );
      if (!record(node) || !Array.isArray(node.ports)) continue;
      const index = node.ports.findIndex(
        (item) => record(item) && item.id === old && item.kind === kind,
      );
      if (index < 0) continue;
      edge[key] = id;
      node.ports[index] = { ...(node.ports[index] as Record<string, unknown>), id };
    }
  }
}

/** Only declared metadata goes to FlowInfo; open attrs remain in flowJsonDesc.attrs. */
export function workflowFlowAttrsToDraft(document: {
  attrs?: Record<string, unknown>;
}): Record<string, unknown> {
  const attrs = document.attrs ?? {};
  return Object.fromEntries(
    ['moduleId', 'flowName', 'flowTag', 'flowDesc', 'timeLimit', 'expireOpt', 'warningParam']
      .filter((key) => own(attrs, key))
      .map((key) => [key, attrs[key]]),
  );
}

/** Explicit copy/rename command; normalizing or reading never rekeys an authored identity. */
export function rekeyWorkflowFlowIntent(
  input: unknown,
  identity: { id: string; name: string },
): Record<string, unknown> {
  const source = assertWorkflowFlowSaveIntent(input);
  return assertWorkflowFlowSaveIntent({
    ...source,
    ...identity,
    attrs: {
      ...(source.attrs as Record<string, unknown>),
      flowCode: identity.id,
      flowName: identity.name,
    },
  });
}
