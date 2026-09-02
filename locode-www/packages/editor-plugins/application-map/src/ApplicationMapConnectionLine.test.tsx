import { describe, expect, it } from 'vitest';
import { Position } from '@xyflow/react';
import {
  applicationMapBezierPath,
  getApplicationMapBezierGeometryFromPoints,
} from './edge-geometry';
import { getApplicationMapConnectionLineGeometry } from './ApplicationMapConnectionLine';

describe('ApplicationMapConnectionLine', () => {
  it('从 source handle 新建或重连 target 时复用正式连线几何', () => {
    const source = { x: 248, y: 60 };
    const target = { x: 700, y: 240 };
    const preview = getApplicationMapConnectionLineGeometry(source, target, Position.Right);
    const committed = getApplicationMapBezierGeometryFromPoints(source, target);

    expect(preview).toEqual(committed);
    expect(applicationMapBezierPath(preview)).toBe(applicationMapBezierPath(committed));
  });

  it('重连 source 时反转 React Flow 提供的固定 target 端点', () => {
    const fixedTarget = { x: 700, y: 240 };
    const movingSource = { x: 248, y: 60 };
    const preview = getApplicationMapConnectionLineGeometry(
      fixedTarget,
      movingSource,
      Position.Left,
    );
    const committed = getApplicationMapBezierGeometryFromPoints(movingSource, fixedTarget);

    expect(preview).toEqual(committed);
    expect(preview.source).toEqual(movingSource);
    expect(preview.target).toEqual(fixedTarget);
  });
});
