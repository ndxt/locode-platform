import { PolylineEdge, PolylineEdgeModel, h } from '@logicflow/core';

class EdgeModel extends PolylineEdgeModel {
  initEdgeData(data) {
    const label = data.text?.value || data.properties?.relationsName;
    data.text = label || '';
    super.initEdgeData(data);
    this.offset = 30;
  }

  setProperties(properties) {
    super.setProperties(properties);
    if (properties.relationsName !== undefined) {
      this.updateText(properties.relationsName);
    }
  }

  getEdgeStyle() {
    const style = super.getEdgeStyle();
    if (this.properties.syncToMetadata) {
      style.stroke = '#1668dc';
    }
    // 非 syncToMetadata 时，保留 super.getEdgeStyle 提供的主题自适应颜色字段
    return style;
  }

  getTextStyle() {
    const style = super.getTextStyle();
    style.fontSize = 14;
    return style;
  }
}

const radius = 20;

const buildRoundedPath = (points) => {
  const pts = points.split(' ').map((p) => {
    const [x, y] = p.split(',');
    return { x: parseFloat(x), y: parseFloat(y) };
  });
  if (pts.length < 2) return '';
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1],
      curr = pts[i],
      next = pts[i + 1];
    const dx1 = curr.x - prev.x,
      dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x,
      dy2 = next.y - curr.y;
    const len1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
    const len2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
    const r = Math.min(radius, len1 / 2, len2 / 2);
    const x1 = curr.x - (dx1 / len1) * r;
    const y1 = curr.y - (dy1 / len1) * r;
    const x2 = curr.x + (dx2 / len2) * r;
    const y2 = curr.y + (dy2 / len2) * r;
    d += ` L${x1},${y1} Q${curr.x},${curr.y} ${x2},${y2}`;
  }
  const last = pts[pts.length - 1];
  d += ` L${last.x},${last.y}`;
  return d;
};

class EdgeView extends PolylineEdge {
  getEdge() {
    const { model } = this.props;
    const { points, arrowConfig } = model;
    const style = model.getEdgeStyle();
    const d = buildRoundedPath(points);
    return h('path', { d, fill: 'none', ...style, ...arrowConfig });
  }
}

export { EdgeModel, EdgeView };
