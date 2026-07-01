import { describe, expect, it } from 'vitest';
import {
  RELATION_EDGE_MOTION_PATH_LENGTH,
  RELATION_EDGE_RUNNER_DASH_ARRAY,
  getRelationEndpointLabels,
  isRelationEdgeEmphasized,
  resolveRelationMarkers,
} from './RelationEdge';

describe('relation edge helpers', () => {
  it('maps markers for each supported relation type', () => {
    expect(resolveRelationMarkers('1:1')).toEqual({ start: 'one', end: 'one' });
    expect(resolveRelationMarkers('1:N')).toEqual({ start: 'one', end: 'many' });
    expect(resolveRelationMarkers('N:1')).toEqual({ start: 'many', end: 'one' });
    expect(resolveRelationMarkers('N:N')).toEqual({ start: 'many', end: 'many' });
  });

  it('returns endpoint labels that match marker cardinality', () => {
    expect(getRelationEndpointLabels('1:1')).toEqual({ source: '1', target: '1' });
    expect(getRelationEndpointLabels('1:N')).toEqual({ source: '1', target: 'N' });
    expect(getRelationEndpointLabels('N:1')).toEqual({ source: 'N', target: '1' });
    expect(getRelationEndpointLabels('N:N')).toEqual({ source: 'N', target: 'N' });
  });

  it('treats clicked selection the same as hover emphasis for animation', () => {
    expect(isRelationEdgeEmphasized(true, undefined)).toBe(true);
    expect(isRelationEdgeEmphasized(false, { isEmphasized: true })).toBe(true);
    expect(isRelationEdgeEmphasized(false, { isEmphasized: false })).toBe(false);
  });

  it('uses a normalized single moving segment instead of repeated dashes', () => {
    expect(RELATION_EDGE_MOTION_PATH_LENGTH).toBe(1);
    expect(RELATION_EDGE_RUNNER_DASH_ARRAY).toBe('0.06 0.94');
  });
});
