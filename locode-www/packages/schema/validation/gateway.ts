import { gatewayContractByKind } from '../contracts/gateway';
import type { ComponentContract, ContractPort, PortDataType } from '../types/contract';
import { isMissingValue, isRecord, missingContractProps, pointer } from './shared';
import type { ValidationIssue } from './types';
import { GATEWAY_API_ID_MAX_LENGTH, normalizeGatewayApiId } from '../types/gateway-api-identity';

type GatewayRecord = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export function areGatewayPortTypesCompatible(source: PortDataType, target: PortDataType): boolean {
  return source === 'any' || target === 'any' || source === target;
}

function issue(
  name: string,
  target: ValidationIssue['target'],
  params?: ValidationIssue['params'],
  level: ValidationIssue['level'] = 'error',
): ValidationIssue {
  return {
    code: `gateway.${name}`,
    level,
    messageKey: `validation.gateway.${name}`,
    ...(params ? { params } : {}),
    target,
  };
}

/** The same port definitions are used by the canvas and by document checks. */
export function getGatewayPorts(
  kind: string,
  config: GatewayRecord | undefined,
  direction: 'inputs' | 'outputs',
  contract: ComponentContract | undefined = gatewayContractByKind[kind],
): ContractPort[] {
  const ports = contract?.ports?.[direction] ?? [];
  if (kind !== 'branch' || direction !== 'outputs') return ports;
  const conditions = Array.isArray(config?.conditions) ? config.conditions.filter(isRecord) : [];
  const outputs: ContractPort[] = conditions.length
    ? conditions
        .filter((condition) => Boolean(text(condition.id).trim()))
        .map((condition) => ({
          id: text(condition.id),
          label: text(condition.name) || text(condition.id),
          dataType: 'any',
        }))
    : [...ports];
  return config?.elseBranch === false
    ? outputs
    : [...outputs, { id: 'else', label: 'else', dataType: 'any' }];
}

/** Connection checks also serve the canvas drag interaction; no second rule set lives there. */
export function validateGatewayConnection(
  nodes: readonly GatewayRecord[],
  edges: readonly GatewayRecord[],
  edge: GatewayRecord,
  path: string,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const edgeId = text(edge.id);
  const source = nodes.find((node) => node.id === edge.source);
  const target = nodes.find((node) => node.id === edge.target);
  const anchor = { path, ...(edgeId ? { edgeId } : {}) };
  for (const [key, node] of [
    ['source', source],
    ['target', target],
  ] as const) {
    if (!node) {
      issues.push(
        issue('edgeNodeMissing', { ...anchor, path: pointer(path, key) }, { field: key }),
      );
    }
  }
  if (!source || !target) return issues;
  if (edge.source === edge.target) {
    issues.push(issue('edgeSelfLoop', anchor));
    return issues;
  }
  const sourceKind = text(source.kind);
  const targetKind = text(target.kind);
  if (!gatewayContractByKind[sourceKind] || !gatewayContractByKind[targetKind]) return issues;
  const sourcePorts = getGatewayPorts(
    sourceKind,
    isRecord(source.config) ? source.config : undefined,
    'outputs',
  );
  const targetPorts = getGatewayPorts(
    targetKind,
    isRecord(target.config) ? target.config : undefined,
    'inputs',
  );
  const sourcePort = sourcePorts.find((port) => port.id === edge.sourceHandle);
  const targetPort = targetPorts.find((port) => port.id === edge.targetHandle);
  for (const [key, port, node, available] of [
    ['sourceHandle', sourcePort, source, sourcePorts],
    ['targetHandle', targetPort, target, targetPorts],
  ] as const) {
    if (!port) {
      issues.push(
        issue(
          'edgePortMissing',
          { ...anchor, path: pointer(path, key), nodeId: text(node.id), fieldKey: key },
          {
            field: key,
            actualPort: text(edge[key]),
            availablePorts: available.map((item) => item.id).join(', '),
          },
        ),
      );
    }
  }
  if (sourcePort && targetPort) {
    if (!areGatewayPortTypesCompatible(sourcePort.dataType, targetPort.dataType)) {
      issues.push(issue('edgePortTypeMismatch', anchor));
    }
    const previous = edges.find(
      (other) =>
        other !== edge &&
        other.source === edge.source &&
        other.sourceHandle === edge.sourceHandle &&
        other.target === edge.target &&
        other.targetHandle === edge.targetHandle,
    );
    if (previous) issues.push(issue('edgeDuplicate', anchor));
  }
  return issues;
}

/** Pure checks of the current canonical Gateway definition. Results never gate persistence. */
export function validateGateway(content: unknown): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!isRecord(content)) return [issue('documentObjectRequired', { path: '' })];
  if (!text(content.name).trim()) {
    issues.push(
      issue('documentFieldRequired', { path: '/name', fieldKey: 'name' }, { field: 'name' }),
    );
  }
  try {
    normalizeGatewayApiId(content.id);
  } catch {
    issues.push(
      issue(
        'apiIdInvalid',
        { path: '/id', fieldKey: 'id' },
        { maxLength: GATEWAY_API_ID_MAX_LENGTH },
      ),
    );
  }
  if (content.type !== 'api-gateway') {
    issues.push(issue('documentTypeInvalid', { path: '/type', fieldKey: 'type' }));
  }
  for (const field of ['nodes', 'edges']) {
    if (!Array.isArray(content[field])) {
      issues.push(issue('arrayRequired', { path: pointer('', field), fieldKey: field }, { field }));
    }
  }
  if (!Array.isArray(content.nodes) || !Array.isArray(content.edges)) return issues;
  const nodes: GatewayRecord[] = [];
  const nodeIds = new Set<string>();
  let graphValid = true;
  content.nodes.forEach((raw, index) => {
    const path = `/nodes/${index}`;
    if (!isRecord(raw)) {
      issues.push(issue('nodeObjectRequired', { path }));
      graphValid = false;
      return;
    }
    nodes.push(raw);
    const id = text(raw.id);
    const kind = text(raw.kind);
    const anchor = { path, ...(id ? { nodeId: id } : {}) };
    for (const field of ['id', 'kind']) {
      if (!text(raw[field]).trim()) {
        issues.push(
          issue(
            'nodeFieldRequired',
            { ...anchor, path: pointer(path, field), fieldKey: field },
            { field },
          ),
        );
        graphValid = false;
      }
    }
    if (id && nodeIds.has(id)) {
      issues.push(
        issue('nodeIdDuplicate', { ...anchor, path: pointer(path, 'id'), fieldKey: 'id' }, { id }),
      );
      graphValid = false;
    }
    nodeIds.add(id);
    const contract = gatewayContractByKind[kind];
    if (kind && !contract) {
      issues.push(
        issue(
          'nodeKindUnknown',
          { ...anchor, path: pointer(path, 'kind'), fieldKey: 'kind' },
          { kind },
        ),
      );
      graphValid = false;
    }
    if (!isRecord(raw.config)) {
      issues.push(issue('nodeConfigObjectRequired', { ...anchor, path: pointer(path, 'config') }));
    } else if (contract) {
      for (const field of missingContractProps(contract, raw.config)) {
        issues.push(
          issue(
            'nodeConfigRequired',
            { ...anchor, path: pointer(pointer(path, 'config'), field), fieldKey: field },
            { node: text(raw.label) || id, field },
          ),
        );
      }
    }
  });

  const edges: GatewayRecord[] = [];
  const edgeIds = new Set<string>();
  content.edges.forEach((raw, index) => {
    const path = `/edges/${index}`;
    if (!isRecord(raw)) {
      issues.push(issue('edgeObjectRequired', { path }));
      graphValid = false;
      return;
    }
    const id = text(raw.id);
    const anchor = { path, ...(id ? { edgeId: id } : {}) };
    for (const field of ['id', 'source', 'target', 'sourceHandle', 'targetHandle']) {
      if (!text(raw[field]).trim()) {
        issues.push(
          issue(
            'edgeFieldRequired',
            { ...anchor, path: pointer(path, field), fieldKey: field },
            { field },
          ),
        );
        graphValid = false;
      }
    }
    if (id && edgeIds.has(id)) {
      issues.push(
        issue('edgeIdDuplicate', { ...anchor, path: pointer(path, 'id'), fieldKey: 'id' }, { id }),
      );
      graphValid = false;
    }
    edgeIds.add(id);
    const connectionIssues = validateGatewayConnection(nodes, edges, raw, path);
    issues.push(...connectionIssues);
    if (connectionIssues.length) graphValid = false;
    edges.push(raw);
  });

  const starts = nodes.filter((node) => node.kind === 'start');
  if (starts.length !== 1) {
    issues.push(issue('startCountInvalid', { path: '/nodes' }, { count: starts.length }));
  }
  if (!nodes.some((node) => node.kind === 'end')) {
    issues.push(issue('endRequired', { path: '/nodes' }));
  }
  const meta = isRecord(content.meta) ? content.meta : {};
  const taskType = text(meta.taskType);
  if (isMissingValue(taskType)) {
    issues.push(
      issue(
        'metaFieldRequired',
        { path: '/meta/taskType', fieldKey: 'taskType' },
        { field: 'taskType' },
      ),
    );
  }
  if (['G', 'P', 'U', 'D'].includes(taskType) && isMissingValue(meta.routeUrl)) {
    issues.push(
      issue(
        'metaFieldRequired',
        { path: '/meta/routeUrl', fieldKey: 'routeUrl' },
        { field: 'routeUrl' },
      ),
    );
  }
  if (starts.length === 1 && graphValid) {
    const byId = new Map(nodes.map((node) => [text(node.id), node]));
    const outgoing = new Map<string, string[]>();
    edges.forEach((edge) => {
      const source = text(edge.source);
      const list = outgoing.get(source) ?? [];
      list.push(text(edge.target));
      outgoing.set(source, list);
    });
    const reachable = new Set([text(starts[0]?.id)]);
    const pending = [...reachable];
    for (let index = 0; index < pending.length; index++) {
      const id = pending[index]!;
      if (byId.get(id)?.kind === 'end') continue;
      for (const target of outgoing.get(id) ?? []) {
        if (reachable.has(target)) continue;
        reachable.add(target);
        pending.push(target);
      }
    }
    content.nodes.forEach((node, index) => {
      if (isRecord(node) && !reachable.has(text(node.id))) {
        issues.push(
          issue(
            'nodeUnreachable',
            { path: `/nodes/${index}`, nodeId: text(node.id) },
            { node: text(node.label) || text(node.id) },
            'warning',
          ),
        );
      }
    });
  }
  return issues;
}
