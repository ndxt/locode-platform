import dagre from 'dagre';
import { cloneApplicationMapValue, type ApplicationMapGraph } from '@shenbi/application-map';

const NODE_WIDTH = 248;
const NODE_HEIGHT = 104;

export function layoutApplicationMapGraph(
  graph: ApplicationMapGraph,
  direction: 'horizontal' | 'vertical' = graph.layoutDirection,
): ApplicationMapGraph {
  const layout = new dagre.graphlib.Graph({ multigraph: true });
  layout.setDefaultEdgeLabel(() => ({}));
  layout.setGraph({
    rankdir: direction === 'horizontal' ? 'LR' : 'TB',
    ranksep: direction === 'horizontal' ? 110 : 90,
    nodesep: 44,
    edgesep: 24,
    marginx: 48,
    marginy: 48,
    ranker: 'network-simplex',
  });
  for (const node of graph.nodes) {
    layout.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  for (const edge of graph.edges) {
    if (layout.hasNode(edge.source) && layout.hasNode(edge.target) && edge.source !== edge.target) {
      layout.setEdge(edge.source, edge.target, {}, edge.id);
    }
  }
  dagre.layout(layout);
  const next = cloneApplicationMapValue(graph);
  next.layoutDirection = direction;
  next.nodes = next.nodes.map((node) => {
    const position = layout.node(node.id) as { x?: number; y?: number } | undefined;
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return node;
    return {
      ...node,
      position: { x: position.x! - NODE_WIDTH / 2, y: position.y! - NODE_HEIGHT / 2 },
    };
  });
  return next;
}
