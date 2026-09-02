import { cloneApplicationMapValue } from './factory';
import type {
  ApplicationMapBaselineV2,
  ApplicationMapGraph,
  ApplicationMapPresentation,
  ApplicationMapState,
} from './types';

/**
 * Presents legacy v2 modal/drawer surfaces as logical pages without changing ids or bindings.
 * The transformation is idempotent and is safe for draft and baseline graphs alike.
 */
export function normalizeApplicationMapGraph(graph: ApplicationMapGraph): ApplicationMapGraph {
  const next = cloneApplicationMapValue(graph);
  const legacyPresentationByNodeId = new Map<string, ApplicationMapPresentation>();
  next.nodes = next.nodes.map((node) => {
    if (node.kind !== 'surface' || node.surfaceKind === 'page') return node;
    legacyPresentationByNodeId.set(node.id, node.surfaceKind);
    return { ...node, surfaceKind: 'page' };
  });
  if (legacyPresentationByNodeId.size > 0) {
    next.edges = next.edges.map((edge) => {
      if (edge.presentation) return edge;
      const presentation = legacyPresentationByNodeId.get(edge.target);
      return presentation ? { ...edge, presentation } : edge;
    });
  }
  return next;
}

export function normalizeApplicationMapState(state: ApplicationMapState): ApplicationMapState {
  const draft = normalizeApplicationMapGraph(state.draft);
  const baseline: ApplicationMapBaselineV2 | undefined = state.baseline
    ? { ...state.baseline, graph: normalizeApplicationMapGraph(state.baseline.graph) }
    : undefined;
  return { ...state, draft, ...(baseline ? { baseline } : {}) };
}
