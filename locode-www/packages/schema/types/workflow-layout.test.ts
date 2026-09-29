import { describe, expect, it } from 'vitest';
import {
  normalizeWorkflowDocumentLayout,
  normalizeWorkflowEdgeLayout,
  normalizeWorkflowElementLayout,
  isWorkflowElementLayout,
} from './workflow-layout';

describe('workflow visual metadata', () => {
  it('normalizes explicit element provenance without backfilling legacy positions', () => {
    expect(normalizeWorkflowElementLayout(undefined)).toBeUndefined();
    expect(normalizeWorkflowElementLayout({ mode: 'auto', fixed: true })).toBeUndefined();
    expect(normalizeWorkflowElementLayout({ version: 2, mode: 'auto' })).toBeUndefined();
    expect(normalizeWorkflowElementLayout({ version: 1, mode: 'unknown' })).toBeUndefined();
    expect(normalizeWorkflowElementLayout({ version: 1, mode: ['auto'] })).toBeUndefined();
    expect(isWorkflowElementLayout({ version: 1, mode: ['auto'] })).toBe(false);
    expect(
      normalizeWorkflowElementLayout({
        version: 1,
        mode: 'manual',
        fixed: false,
        nodeId: 'private',
      }),
    ).toEqual({ version: 1, mode: 'manual', fixed: false });
    expect(normalizeWorkflowElementLayout({ version: 1, mode: 'auto', fixed: true })).toEqual({
      version: 1,
      mode: 'auto',
      fixed: true,
    });
    expect(isWorkflowElementLayout({ version: 1, mode: 'auto', extra: true })).toBe(false);
    expect(isWorkflowElementLayout({ version: 1, mode: 'auto', fixed: 'true' })).toBe(false);
    expect(isWorkflowElementLayout({ version: 1, mode: 'manual', fixed: false })).toBe(true);
  });
  it('normalizes a complete path without embedding business IDs', () => {
    const input = {
      version: 1,
      mode: 'manual',
      points: [
        { x: 1, y: 2 },
        { x: 1, y: 20 },
      ],
      sourcePort: { side: 'bottom', offset: 0.5, mode: 'manual' },
      targetPort: { side: 'top', offset: 0.5, mode: 'auto' },
      labelPoint: { x: 8, y: 11 },
      edgeId: 'must-not-be-persisted',
    };
    expect(normalizeWorkflowEdgeLayout(input)).toEqual({
      version: 1,
      mode: 'manual',
      points: input.points,
      sourcePort: input.sourcePort,
      targetPort: input.targetPort,
      labelPoint: input.labelPoint,
    });
  });
  it('ignores unknown versions, malformed or unbounded metadata', () => {
    expect(normalizeWorkflowEdgeLayout({ version: 2 })).toBeUndefined();
    expect(
      normalizeWorkflowEdgeLayout({
        version: 1,
        mode: 'auto',
        points: [
          { x: NaN, y: 2 },
          { x: 1, y: 2 },
        ],
      }),
    ).toBeUndefined();
    expect(
      normalizeWorkflowDocumentLayout({ version: 1, direction: 'diagonal', engineVersion: '1' }),
    ).toBeUndefined();
    expect(normalizeWorkflowEdgeLayout(undefined)).toBeUndefined();
  });
  it('shares the root direction/engine contract between canonical and backend codecs', () => {
    expect(
      normalizeWorkflowDocumentLayout({
        version: 1,
        direction: 'horizontal',
        engineVersion: '1.0.0',
        ignored: true,
      }),
    ).toEqual({ version: 1, direction: 'horizontal', engineVersion: '1.0.0' });
  });
});
