import { describe, expect, it } from 'vitest';
import { getRelationEndpointLabels, resolveRelationMarkers } from './RelationEdge';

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
});
