import type { FlowCanvasNode, FlowSelection, FlowStage } from './types';

export type FlowProtectionAction = 'fix' | 'unfix' | 'allow-auto';

export function markFlowPositionsManual(
  nodes: FlowCanvasNode[],
  ids: ReadonlySet<string>,
): FlowCanvasNode[] {
  return nodes.map((node) =>
    ids.has(node.id)
      ? {
          ...node,
          data: { ...node.data, layout: { ...node.data.layout, version: 1, mode: 'manual' } },
        }
      : node,
  );
}

export function getFlowLayoutScope(selection: FlowSelection, nodes: FlowCanvasNode[]) {
  const ids =
    selection.kind === 'node' ? [selection.id] : selection.kind === 'nodes' ? selection.ids : [];
  return {
    type: 'selection' as const,
    nodeIds: ids.filter((id) => nodes.find((node) => node.id === id)?.data.nodeType !== 'group'),
    groupIds: ids.filter((id) => nodes.find((node) => node.id === id)?.data.nodeType === 'group'),
    stageIds: selection.kind === 'stage' ? [selection.stageCode] : [],
  };
}

export function changeFlowLayoutProtection(
  nodes: FlowCanvasNode[],
  stages: FlowStage[],
  selection: FlowSelection,
  action: FlowProtectionAction,
) {
  const scope = getFlowLayoutScope(selection, nodes);
  const nodeIds = new Set(scope.nodeIds),
    groupIds = new Set(scope.groupIds),
    stageIds = new Set(scope.stageIds);
  const change = (layout: FlowCanvasNode['data']['layout']) =>
    action === 'allow-auto'
      ? { ...layout, version: 1 as const, mode: 'auto' as const }
      : { version: 1 as const, mode: layout?.mode ?? ('manual' as const), fixed: action === 'fix' };
  return {
    nodes: nodes.map((node) => {
      const selected = nodeIds.has(node.id) || groupIds.has(node.id);
      const member =
        groupIds.has(String(node.data.properties.groupId ?? '')) ||
        stageIds.has(String(node.data.properties.stageCode ?? ''));
      return selected || (action === 'allow-auto' && member)
        ? { ...node, data: { ...node.data, layout: change(node.data.layout) } }
        : node;
    }),
    stages: stages.map((stage) =>
      stageIds.has(String(stage.stageCode ?? ''))
        ? { ...stage, layout: change(stage.layout) }
        : stage,
    ),
  };
}

/** Gesture post-processing must not silently move hand-positioned neighbours or fixed regions. */
export function preserveFlowLayoutProtection(
  before: FlowCanvasNode[],
  after: FlowCanvasNode[],
  beforeStages: FlowStage[],
  afterStages: FlowStage[],
) {
  const fixedGroups = new Set(
    before
      .filter((node) => node.data.nodeType === 'group' && node.data.layout?.fixed)
      .map((node) => node.id),
  );
  const fixedStages = new Set(
    beforeStages
      .filter((stage) => stage.layout?.fixed)
      .map((stage) => String(stage.stageCode ?? '')),
  );
  const oldNodes = new Map(before.map((node) => [node.id, node]));
  return {
    nodes: after.map((node) => {
      const old = oldNodes.get(node.id);
      if (!old) return node;
      const protectedRegion =
        fixedGroups.has(old.id) ||
        fixedGroups.has(String(old.data.properties.groupId ?? '')) ||
        fixedStages.has(String(old.data.properties.stageCode ?? ''));
      if (!protectedRegion && old.data.layout?.mode === 'auto' && !old.data.layout?.fixed)
        return node;
      return {
        ...node,
        position: old.position,
        data: {
          ...node.data,
          ...(protectedRegion
            ? {
                properties: {
                  ...node.data.properties,
                  groupId: old.data.properties.groupId,
                  stageCode: old.data.properties.stageCode,
                  ...(old.data.nodeType === 'group'
                    ? { width: old.data.properties.width, height: old.data.properties.height }
                    : {}),
                },
              }
            : {}),
        },
      };
    }),
    stages: afterStages.map((stage) =>
      fixedStages.has(String(stage.stageCode ?? ''))
        ? beforeStages.find((old) => old.stageCode === stage.stageCode)!
        : stage,
    ),
  };
}
