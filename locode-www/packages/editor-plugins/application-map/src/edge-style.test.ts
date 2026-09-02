import { describe, expect, it } from 'vitest';
import { APPLICATION_MAP_RELATION_COLORS } from './edge-style';

describe('Application Map relation styles', () => {
  it('keeps a deterministic color for every persisted v1 relation', () => {
    expect(APPLICATION_MAP_RELATION_COLORS).toEqual({
      contains: '#94a3b8',
      routes: '#3b82f6',
      navigates: '#64748b',
      opens: '#db2777',
      embeds: '#0f766e',
      calls: '#8b5cf6',
      custom: '#64748b',
    });
  });
});
