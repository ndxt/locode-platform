// Generated from shared workflow geometry and schema layout contracts. Do not edit by hand.
// packages/schema/types/workflow-layout.ts
function normalizeWorkflowElementLayout(value) {
  const item = record(value);
  if (
    !item ||
    item.version !== 1 ||
    typeof item.mode !== 'string' ||
    !['auto', 'manual'].includes(item.mode)
  )
    return void 0;
  return {
    version: 1,
    mode: item.mode,
    ...(typeof item.fixed === 'boolean' ? { fixed: item.fixed } : {}),
  };
}
function isWorkflowElementLayout(value) {
  const item = record(value);
  return Boolean(
    item &&
    normalizeWorkflowElementLayout(item) &&
    Object.keys(item).every((key) => ['version', 'mode', 'fixed'].includes(key)) &&
    (!Object.prototype.hasOwnProperty.call(item, 'fixed') || typeof item.fixed === 'boolean'),
  );
}
function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : void 0;
}

// packages/workflow-layout/src/geometry.ts
var WORKFLOW_NODE_WIDTH = 136;
var WORKFLOW_NODE_HEIGHT = 58;
var WORKFLOW_COMPACT_DIAMETER = 32;
var WORKFLOW_COMPACT_LABEL_WIDTH = 120;
var WORKFLOW_COMPACT_LABEL_HEIGHT = 32;
var compact = /* @__PURE__ */ new Set([
  'start',
  'end',
  'branch',
  'parallel',
  'instance',
  'converge',
  'youli',
]);
var epsilon = 0.01;
function isCompactWorkflowNode(node) {
  return compact.has(typeof node === 'string' ? node : node.type);
}
function getWorkflowNodeSize(node) {
  if (node.type === 'group')
    return {
      width: positiveNumber(node.properties?.width, 360),
      height: positiveNumber(node.properties?.height, 220),
    };
  return isCompactWorkflowNode(node)
    ? { width: WORKFLOW_COMPACT_DIAMETER, height: WORKFLOW_COMPACT_DIAMETER }
    : { width: WORKFLOW_NODE_WIDTH, height: WORKFLOW_NODE_HEIGHT };
}
function positiveNumber(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}
function getWorkflowNodeLabelBounds(node, direction) {
  if (!isCompactWorkflowNode(node)) return void 0;
  return direction === 'vertical'
    ? {
        x: node.x + 40,
        y: node.y,
        width: WORKFLOW_COMPACT_LABEL_WIDTH,
        height: WORKFLOW_COMPACT_LABEL_HEIGHT,
      }
    : {
        x: node.x + 16 - WORKFLOW_COMPACT_LABEL_WIDTH / 2,
        y: node.y + 40,
        width: WORKFLOW_COMPACT_LABEL_WIDTH,
        height: WORKFLOW_COMPACT_LABEL_HEIGHT,
      };
}
function getWorkflowNodeBounds(node, direction = 'vertical') {
  const size = getWorkflowNodeSize(node);
  const body = { x: node.x - 6, y: node.y - 6, width: size.width + 12, height: size.height + 12 };
  const label = getWorkflowNodeLabelBounds(node, direction);
  return label ? unionBounds([body, label]) : body;
}
function getWorkflowPortAnchor(node, port) {
  const { width, height } = getWorkflowNodeSize(node);
  const offset = Math.max(0.08, Math.min(0.92, Number.isFinite(port.offset) ? port.offset : 0.5));
  if (isCompactWorkflowNode(node)) {
    const r = width / 2;
    const across = (offset - 0.5) * width;
    const reach = Math.sqrt(Math.max(0, r * r - across * across));
    if (port.side === 'top' || port.side === 'bottom')
      return {
        x: node.x + r + across,
        y: node.y + r + (port.side === 'top' ? -reach : reach),
      };
    return { x: node.x + r + (port.side === 'left' ? -reach : reach), y: node.y + r + across };
  }
  return port.side === 'top' || port.side === 'bottom'
    ? { x: node.x + width * offset, y: node.y + (port.side === 'top' ? 0 : height) }
    : { x: node.x + (port.side === 'left' ? 0 : width), y: node.y + height * offset };
}
function workflowLayoutDirection(document) {
  return (
    document.layout?.direction ??
    (document.attrs?.layoutDirection === 'horizontal' ? 'horizontal' : 'vertical')
  );
}
function workflowEdgeLabel(edge) {
  return typeof edge.properties?.transName === 'string' ? edge.properties.transName : '';
}
function workflowTextWidth(text) {
  return Math.min(
    180,
    Math.max(
      24,
      Array.from(text).reduce((sum, char) => sum + (char.codePointAt(0) > 255 ? 12 : 6), 0) + 12,
    ),
  );
}
function getWorkflowEdgeLabelBounds(edge) {
  const label = workflowEdgeLabel(edge);
  const point = edge.layout?.labelPoint;
  if (!label || !point) return void 0;
  const width = workflowTextWidth(label);
  return { x: point.x - width / 2, y: point.y - 11, width, height: 22 };
}
function unionBounds(rects) {
  if (!rects.length) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...rects.map((r) => r.x + r.width)) - x,
    height: Math.max(...rects.map((r) => r.y + r.height)) - y,
  };
}
function rectanglesOverlap(a, b, padding = 0) {
  return (
    a.x + a.width > b.x - padding + epsilon &&
    b.x + b.width > a.x - padding + epsilon &&
    a.y + a.height > b.y - padding + epsilon &&
    b.y + b.height > a.y - padding + epsilon
  );
}
function segmentHitsRect(a, b, rect, padding = 0) {
  const left = rect.x - padding + epsilon,
    right = rect.x + rect.width + padding - epsilon;
  const top = rect.y - padding + epsilon,
    bottom = rect.y + rect.height + padding - epsilon;
  if (Math.abs(a.x - b.x) < epsilon)
    return a.x > left && a.x < right && Math.max(a.y, b.y) > top && Math.min(a.y, b.y) < bottom;
  if (Math.abs(a.y - b.y) < epsilon)
    return a.y > top && a.y < bottom && Math.max(a.x, b.x) > left && Math.min(a.x, b.x) < right;
  let lo = 0,
    hi = 1;
  for (const [start, delta, min, max] of [
    [a.x, b.x - a.x, left, right],
    [a.y, b.y - a.y, top, bottom],
  ]) {
    if (Math.abs(delta) < epsilon) {
      if (start <= min || start >= max) return false;
      continue;
    }
    const t1 = (min - start) / delta,
      t2 = (max - start) / delta;
    lo = Math.max(lo, Math.min(t1, t2));
    hi = Math.min(hi, Math.max(t1, t2));
  }
  return lo < hi;
}
function segmentHitsWorkflowNode(a, b, node) {
  const size = getWorkflowNodeSize(node);
  if (!isCompactWorkflowNode(node)) return segmentHitsRect(a, b, { x: node.x, y: node.y, ...size });
  const center = { x: node.x + size.width / 2, y: node.y + size.height / 2 },
    dx = b.x - a.x,
    dy = b.y - a.y;
  const denominator = dx * dx + dy * dy;
  const t = denominator
    ? Math.max(0, Math.min(1, ((center.x - a.x) * dx + (center.y - a.y) * dy) / denominator))
    : 0;
  return Math.hypot(a.x + t * dx - center.x, a.y + t * dy - center.y) < size.width / 2 - epsilon;
}
function routeSegments(points) {
  return points.slice(1).map((point, index) => [points[index], point]);
}
function segmentsCross(a, b, c, d) {
  const av = Math.abs(a.x - b.x) < epsilon,
    cv = Math.abs(c.x - d.x) < epsilon;
  if (av === cv) return false;
  const v1 = av ? a : c,
    v2 = av ? b : d,
    h1 = av ? c : a,
    h2 = av ? d : b;
  return (
    v1.x > Math.min(h1.x, h2.x) + epsilon &&
    v1.x < Math.max(h1.x, h2.x) - epsilon &&
    h1.y > Math.min(v1.y, v2.y) + epsilon &&
    h1.y < Math.max(v1.y, v2.y) - epsilon
  );
}
function simplifyWorkflowPoints(points) {
  const result = [];
  for (const point of points) {
    const last = result.at(-1);
    if (last && Math.abs(last.x - point.x) < epsilon && Math.abs(last.y - point.y) < epsilon)
      continue;
    const before = result.at(-2);
    if (
      before &&
      last &&
      ((Math.abs(before.x - last.x) < epsilon &&
        Math.abs(last.x - point.x) < epsilon &&
        (last.y - before.y) * (point.y - last.y) >= 0) ||
        (Math.abs(before.y - last.y) < epsilon &&
          Math.abs(last.y - point.y) < epsilon &&
          (last.x - before.x) * (point.x - last.x) >= 0))
    )
      result.pop();
    result.push({ x: point.x, y: point.y });
  }
  return result;
}
function inspectWorkflowLayout(document) {
  const direction = workflowLayoutDirection(document);
  const issues = [];
  const quality = {
    nodeOverlaps: 0,
    edgeNodeHits: 0,
    labelCollisions: 0,
    crossings: 0,
    bends: 0,
    totalLength: 0,
    bounds: { x: 0, y: 0, width: 0, height: 0 },
    issues,
  };
  for (const element of [
    ...document.nodes,
    ...(document.groups ?? []),
    ...(document.stages ?? []),
  ]) {
    if (element.layout !== void 0 && !isWorkflowElementLayout(element.layout))
      issues.push({
        code: 'FLOW_LAYOUT_INVALID_ELEMENT_METADATA',
        severity: 'error',
        nodeIds: 'id' in element ? [element.id] : element.stageCode ? [element.stageCode] : [],
        edgeIds: [],
        message:
          '\u8282\u70B9\u3001\u5206\u7EC4\u6216\u6CF3\u9053\u7684 layout \u5FC5\u987B\u4E3A version:1\u3001mode:auto/manual \u548C\u53EF\u9009\u5E03\u5C14 fixed\uFF0C\u4E0D\u63A5\u53D7\u5176\u4ED6\u5B57\u6BB5\u3002',
      });
  }
  if (
    document.nodes.length > 250 ||
    document.edges.length > 600 ||
    document.edges.reduce(
      (sum, edge) => sum + (Array.isArray(edge.layout?.points) ? edge.layout.points.length : 0),
      0,
    ) > 2e4
  ) {
    quality.bounds = unionBounds(
      document.nodes.map((node) => getWorkflowNodeBounds(node, direction)),
    );
    issues.push({
      code: 'FLOW_LAYOUT_BUDGET',
      severity: 'error',
      nodeIds: [],
      edgeIds: [],
      message:
        '\u51E0\u4F55\u68C0\u67E5\u8D85\u8FC7250\u4E2A\u8282\u70B9\u3001600\u6761\u8FDE\u7EBF\u621620000\u4E2A\u8DEF\u5F84\u70B9\u7684\u8BA1\u7B97\u9884\u7B97\uFF0C\u672A\u6267\u884C\u6210\u5BF9\u78B0\u649E\u68C0\u67E5\u3002',
    });
    return quality;
  }
  const nodes = document.nodes.filter((node) => node.type !== 'group');
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const groups = new Map((document.groups ?? []).map((group) => [group.id, group]));
  const rects = nodes.map((node) => ({ ...getWorkflowNodeSize(node), x: node.x, y: node.y }));
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      if (rectanglesOverlap(rects[i], rects[j])) {
        quality.nodeOverlaps++;
        issues.push({
          code: 'FLOW_LAYOUT_NODE_OVERLAP',
          severity: 'error',
          nodeIds: [nodes[i].id, nodes[j].id],
          edgeIds: [],
          message: '\u8282\u70B9\u76F8\u4E92\u91CD\u53E0\u3002',
        });
      }
    }
  const labels = [
    ...nodes.flatMap((node) => {
      const rect = getWorkflowNodeLabelBounds(node, direction);
      return rect ? [{ rect, nodeIds: [node.id], edgeIds: [] }] : [];
    }),
    ...document.edges.flatMap((edge) => {
      const rect = getWorkflowEdgeLabelBounds(edge);
      return rect ? [{ rect, nodeIds: [], edgeIds: [edge.id] }] : [];
    }),
  ];
  const collision = (nodeIds, edgeIds, message) => {
    quality.labelCollisions++;
    issues.push({
      code: 'FLOW_LAYOUT_LABEL_COLLISION',
      severity: 'warning',
      nodeIds,
      edgeIds,
      message,
    });
  };
  for (let i = 0; i < labels.length; i++) {
    const label = labels[i];
    for (let j = 0; j < nodes.length; j++)
      if (!label.nodeIds.includes(nodes[j].id) && rectanglesOverlap(label.rect, rects[j]))
        collision(
          [...label.nodeIds, nodes[j].id],
          label.edgeIds,
          '\u6807\u7B7E\u8986\u76D6\u8282\u70B9\u3002',
        );
    for (let j = i + 1; j < labels.length; j++)
      if (rectanglesOverlap(label.rect, labels[j].rect))
        collision(
          [...label.nodeIds, ...labels[j].nodeIds],
          [...label.edgeIds, ...labels[j].edgeIds],
          '\u6807\u7B7E\u76F8\u4E92\u91CD\u53E0\u3002',
        );
  }
  const paths = document.edges.map((edge) => ({
    edge,
    segments: routeSegments(
      Array.isArray(edge.layout?.points)
        ? edge.layout.points.filter(
            (point) => Number.isFinite(point?.x) && Number.isFinite(point?.y),
          )
        : [],
    ),
  }));
  for (const { edge, segments } of paths) {
    if (!segments.length)
      issues.push({
        code: 'FLOW_LAYOUT_UNROUTED_EDGE',
        severity: 'warning',
        nodeIds: [],
        edgeIds: [edge.id],
        message:
          '\u8FDE\u7EBF\u5C1A\u65E0\u53EF\u68C0\u67E5\u7684\u6298\u7EBF\u8DEF\u5F84\uFF0C\u8BF7\u5148\u8BA1\u7B97\u5E03\u5C40\u3002',
      });
    else if (edge.layout) {
      const sourceGroup = groups.get(edge.startNodeId),
        targetGroup = groups.get(edge.endNodeId);
      const exit =
        sourceGroup?.exits?.find(
          (item) => item.id === edge.sourceHandle?.replace(/^group-exit-/, ''),
        ) ?? sourceGroup?.exits?.[0];
      const source = nodeById.get(exit?.nodeId ?? edge.startNodeId),
        target = nodeById.get(targetGroup?.entryNodeId ?? edge.endNodeId);
      const validPort = (value) =>
        value &&
        ['top', 'right', 'bottom', 'left'].includes(value.side) &&
        Number.isFinite(value.offset);
      const first = segments[0][0],
        last = segments.at(-1)[1];
      const sourceAnchor =
        source && validPort(edge.layout.sourcePort)
          ? getWorkflowPortAnchor(source, edge.layout.sourcePort)
          : void 0;
      const targetAnchor =
        target && validPort(edge.layout.targetPort)
          ? getWorkflowPortAnchor(target, edge.layout.targetPort)
          : void 0;
      if (
        !sourceAnchor ||
        !targetAnchor ||
        Math.hypot(first.x - sourceAnchor.x, first.y - sourceAnchor.y) > 0.1 ||
        Math.hypot(last.x - targetAnchor.x, last.y - targetAnchor.y) > 0.1 ||
        segments.some(([a, b]) => Math.abs(a.x - b.x) > epsilon && Math.abs(a.y - b.y) > epsilon) ||
        segments.length !== edge.layout.points.length - 1
      ) {
        issues.push({
          code: 'FLOW_LAYOUT_INVALID_ROUTE',
          severity: 'error',
          nodeIds: [edge.startNodeId, edge.endNodeId],
          edgeIds: [edge.id],
          message:
            '\u6298\u7EBF\u8DEF\u5F84\u5FC5\u987B\u8FDE\u63A5\u5B9E\u9645\u7AEF\u53E3\u4E14\u4FDD\u6301\u6B63\u4EA4\uFF0C\u4E0D\u80FD\u4F7F\u7528\u65E0\u6548\u5750\u6807\u7ED5\u8FC7\u51E0\u4F55\u68C0\u67E5\u3002',
        });
      }
    }
    quality.bends += Math.max(0, segments.length - 1);
    quality.totalLength += segments.reduce(
      (sum, [a, b]) => sum + Math.abs(a.x - b.x) + Math.abs(a.y - b.y),
      0,
    );
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (segments.some(([a, b]) => segmentHitsWorkflowNode(a, b, node))) {
        quality.edgeNodeHits++;
        issues.push({
          code: 'FLOW_LAYOUT_EDGE_NODE_HIT',
          severity: 'error',
          nodeIds: [node.id],
          edgeIds: [edge.id],
          message: '\u8FDE\u7EBF\u7A7F\u8FC7\u8282\u70B9\u5185\u90E8\u3002',
        });
      }
    }
    for (const label of labels)
      if (
        !label.edgeIds.includes(edge.id) &&
        segments.some(([a, b]) => segmentHitsRect(a, b, label.rect))
      )
        collision(
          label.nodeIds,
          [edge.id, ...label.edgeIds],
          '\u8FDE\u7EBF\u7A7F\u8FC7\u5176\u4ED6\u6807\u7B7E\u3002',
        );
  }
  for (let i = 0; i < paths.length; i++)
    for (let j = i + 1; j < paths.length; j++) {
      const a = paths[i],
        b = paths[j];
      if (a.segments.some(([p, q]) => b.segments.some(([r, s]) => segmentsCross(p, q, r, s)))) {
        quality.crossings++;
        issues.push({
          code: 'FLOW_LAYOUT_EDGE_CROSSING',
          severity: 'warning',
          nodeIds: [],
          edgeIds: [a.edge.id, b.edge.id],
          message:
            '\u8FDE\u7EBF\u4EA4\u53C9\uFF0C\u53EF\u8C03\u6574\u5206\u652F\u4F4D\u7F6E\u6216\u5916\u56F4\u901A\u9053\u3002',
        });
      }
    }
  quality.bounds = unionBounds([
    ...nodes.map((node) => getWorkflowNodeBounds(node, direction)),
    ...labels.map((label) => label.rect),
    ...paths.flatMap(({ segments }) =>
      segments.flatMap(([a, b]) => [a, b]).map((point) => ({ ...point, width: 0, height: 0 })),
    ),
  ]);
  quality.totalLength = Math.round(quality.totalLength);
  return quality;
}
export {
  WORKFLOW_COMPACT_DIAMETER,
  WORKFLOW_COMPACT_LABEL_HEIGHT,
  WORKFLOW_COMPACT_LABEL_WIDTH,
  WORKFLOW_NODE_HEIGHT,
  WORKFLOW_NODE_WIDTH,
  getWorkflowEdgeLabelBounds,
  getWorkflowNodeBounds,
  getWorkflowNodeLabelBounds,
  getWorkflowNodeSize,
  getWorkflowPortAnchor,
  inspectWorkflowLayout,
  isCompactWorkflowNode,
  rectanglesOverlap,
  routeSegments,
  segmentHitsRect,
  segmentHitsWorkflowNode,
  segmentsCross,
  simplifyWorkflowPoints,
  unionBounds,
  workflowEdgeLabel,
  workflowLayoutDirection,
  workflowTextWidth,
};
