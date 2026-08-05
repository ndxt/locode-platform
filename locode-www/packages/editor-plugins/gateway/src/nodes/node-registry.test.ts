import { describe, expect, it } from 'vitest';
import { NODE_CONTRACTS } from '../types';
import { BaseNode } from './BaseNode';
import { nodeTypes } from './node-registry';

describe('Gateway node registry', () => {
  it('registers a renderer for every gateway node contract', () => {
    expect(Object.keys(nodeTypes).sort()).toEqual(Object.keys(NODE_CONTRACTS).sort());
  });

  it.each(['schema-inspect', 'sql-analyze', 'record-match'])(
    'renders %s with the shared gateway node shell',
    (kind) => {
      expect(nodeTypes[kind]).toBe(BaseNode);
    },
  );
});
