const nodes = [
  { id: 's', type: 'start', x: 52, y: 0 },
  { id: 'a', type: 'auto', x: 0, y: 100 },
  { id: 'e', type: 'end', x: 52, y: 220 },
];
const layout = (from, to) => ({
  version: 1,
  mode: 'auto',
  sourcePort: { side: 'bottom', offset: 0.5, mode: 'auto' },
  targetPort: { side: 'top', offset: 0.5, mode: 'auto' },
  points: [
    { x: 68, y: from },
    { x: 68, y: to },
  ],
});
const valid = {
  id: 'layout-fixture',
  name: '布局',
  type: 'workflow-flow',
  attrs: { moduleId: 'business' },
  nodes,
  edges: [
    { id: 'sa', startNodeId: 's', endNodeId: 'a', layout: layout(32, 100) },
    { id: 'ae', startNodeId: 'a', endNodeId: 'e', layout: layout(158, 220) },
  ],
};
export const workflowLayoutCases = [
  { name: 'spaced and routed', document: valid, codes: [] },
  {
    name: 'overlapping bodies',
    document: {
      ...valid,
      nodes: nodes.map((node) => (node.id === 'a' ? { ...node, y: 10 } : node)),
    },
    codes: ['FLOW_LAYOUT_NODE_OVERLAP', 'FLOW_LAYOUT_LABEL_COLLISION', 'FLOW_LAYOUT_INVALID_ROUTE'],
  },
  {
    name: 'route passes through third node',
    document: {
      ...valid,
      edges: [valid.edges[0], { ...valid.edges[1], startNodeId: 's', layout: layout(32, 220) }],
    },
    codes: ['FLOW_LAYOUT_EDGE_NODE_HIT'],
  },
  {
    name: 'route cannot be inspected when omitted',
    document: { ...valid, edges: valid.edges.map((edge) => ({ ...edge, layout: undefined })) },
    codes: ['FLOW_LAYOUT_UNROUTED_EDGE'],
  },
  {
    name: 'fake detached path cannot bypass geometry',
    document: {
      ...valid,
      edges: valid.edges.map((edge) => ({
        ...edge,
        layout: {
          ...edge.layout,
          points: edge.layout.points.map((point) => ({ ...point, x: point.x + 500 })),
        },
      })),
    },
    codes: ['FLOW_LAYOUT_INVALID_ROUTE'],
  },
];
