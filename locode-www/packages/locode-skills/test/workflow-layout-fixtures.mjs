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
    name: 'valid element ownership retains geometry',
    document: {
      ...valid,
      nodes: nodes.map((node) => ({
        ...node,
        layout: { version: 1, mode: 'manual', fixed: true },
      })),
      groups: [
        { id: 'g', x: -30, y: -30, width: 230, height: 360, layout: { version: 1, mode: 'auto' } },
      ],
      stages: [{ stageCode: 'stage-1', layout: { version: 1, mode: 'manual', fixed: false } }],
    },
    codes: [],
  },
  ...[
    { name: 'missing element metadata version', layout: { mode: 'auto' } },
    { name: 'unknown element metadata mode', layout: { version: 1, mode: 'free' } },
    { name: 'array element metadata mode', layout: { version: 1, mode: ['auto'] } },
    { name: 'nonboolean element fixed flag', layout: { version: 1, mode: 'auto', fixed: 'false' } },
    { name: 'unknown element metadata key', layout: { version: 1, mode: 'auto', nodeId: 's' } },
    { name: 'null element metadata', layout: null },
  ].flatMap(({ name, layout: elementLayout }) =>
    ['node', 'group', 'stage'].map((kind) => ({
      name: `${kind}: ${name}`,
      document: {
        ...valid,
        ...(kind === 'node'
          ? {
              nodes: nodes.map((node) =>
                node.id === 's' ? { ...node, layout: elementLayout } : node,
              ),
            }
          : kind === 'group'
            ? {
                groups: [
                  { id: 'g', x: -30, y: -30, width: 230, height: 360, layout: elementLayout },
                ],
              }
            : { stages: [{ stageCode: 'stage-1', layout: elementLayout }] }),
      },
      codes: ['FLOW_LAYOUT_INVALID_ELEMENT_METADATA'],
    })),
  ),
  {
    name: 'overlapping bodies',
    document: {
      ...valid,
      nodes: nodes.map((node) => (node.id === 'a' ? { ...node, y: 10 } : node)),
    },
    codes: [
      'FLOW_LAYOUT_NODE_OVERLAP',
      'FLOW_LAYOUT_LABEL_COLLISION',
      'FLOW_LAYOUT_INVALID_ROUTE',
      'FLOW_LAYOUT_EDGE_NODE_HIT',
    ],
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
    name: 'route returns through its own circular source',
    document: {
      ...valid,
      edges: [
        {
          ...valid.edges[0],
          layout: {
            ...valid.edges[0].layout,
            points: [
              { x: 68, y: 32 },
              { x: 68, y: 60 },
              { x: -100, y: 60 },
              { x: -100, y: -10 },
              { x: 68, y: -10 },
              { x: 68, y: 100 },
            ],
          },
        },
      ],
    },
    codes: ['FLOW_LAYOUT_EDGE_NODE_HIT'],
  },
  {
    name: 'route crosses its own rectangular target before reaching its port',
    document: {
      ...valid,
      edges: [
        {
          ...valid.edges[0],
          layout: {
            ...valid.edges[0].layout,
            points: [
              { x: 68, y: 32 },
              { x: 68, y: 60 },
              { x: -100, y: 60 },
              { x: -100, y: 200 },
              { x: 68, y: 200 },
              { x: 68, y: 100 },
            ],
          },
        },
      ],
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
