import { describe, expect, it } from 'vitest';
import { buildRoundedPolylinePath, getPolylineLabelPosition } from './flow-edge-path';

describe('rounded workflow edge paths', () => {
  it('keeps empty, single-point and straight routes free of artificial bends', () => {
    expect(buildRoundedPolylinePath([])).toBe('');
    expect(buildRoundedPolylinePath([{ x: 12, y: 24 }])).toBe('M 12,24');
    expect(
      buildRoundedPolylinePath([
        { x: 12, y: 24 },
        { x: 12, y: 84 },
      ]),
    ).toBe('M 12,24 L 12,84');
  });

  it('rounds orthogonal corners while retaining the endpoint anchors', () => {
    expect(
      buildRoundedPolylinePath([
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: 40, y: 40 },
        { x: 80, y: 40 },
      ]),
    ).toBe('M 0,0 L 28,0 Q 40,0 40,12 L 40,28 Q 40,40 52,40 L 80,40');
  });

  it('limits consecutive bends to half the adjacent short segments without overshooting', () => {
    expect(
      buildRoundedPolylinePath([
        { x: 0, y: 0 },
        { x: 8, y: 0 },
        { x: 8, y: 6 },
        { x: 14, y: 6 },
        { x: 14, y: 10 },
      ]),
    ).toBe('M 0,0 L 5,0 Q 8,0 8,3 L 8,3 Q 8,6 11,6 L 12,6 Q 14,6 14,8 L 14,10');
  });

  it('deduplicates consecutive points without introducing bends on collinear or returning segments', () => {
    expect(
      buildRoundedPolylinePath([
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 40, y: 0 },
        { x: 20, y: 0 },
        { x: 20, y: 0 },
      ]),
    ).toBe('M 0,0 L 20,0 L 40,0 L 20,0');
  });

  it('rounds left and upward turns without mutating saved coordinates or moving the route label', () => {
    const points = [
      { x: 80, y: 40 },
      { x: 40, y: 40 },
      { x: 40, y: 0 },
      { x: 0, y: 0 },
    ];
    const savedPoints = structuredClone(points);
    const labelPosition = getPolylineLabelPosition(points);
    for (const point of points) Object.freeze(point);
    Object.freeze(points);

    expect(buildRoundedPolylinePath(points)).toBe(
      'M 80,40 L 52,40 Q 40,40 40,28 L 40,12 Q 40,0 28,0 L 0,0',
    );
    expect(points).toEqual(savedPoints);
    expect(labelPosition).toEqual([40, 20]);
    expect(getPolylineLabelPosition(points)).toEqual(labelPosition);
  });
});
