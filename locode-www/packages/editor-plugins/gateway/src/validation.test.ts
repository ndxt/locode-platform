import { describe, expect, it } from 'vitest';
import { isValidConnection } from './validation';
import type { GatewayNode, GatewayEdge, GatewayNodeData } from './types';

describe('isValidConnection', () => {
  function makeNode(id: string, kind: string): GatewayNode {
    return {
      id,
      type: kind,
      position: { x: 0, y: 0 },
      data: { kind, label: kind, config: {} } as GatewayNodeData,
    };
  }

  const startNode = makeNode('start-1', 'start');
  const endNode = makeNode('end-1', 'end');
  const sqlNode = makeNode('sql-1', 'sql-query');
  const dataDefNode = makeNode('dd-1', 'define-data');

  it('allows valid connection: start -> sql-query (object -> object)', () => {
    const result = isValidConnection(
      { source: 'start-1', target: 'sql-1', sourceHandle: 'request', targetHandle: 'params' },
      [startNode, sqlNode],
      [],
    );
    expect(result).toBe(true);
  });

  it('allows valid connection: sql-query rows -> end (array -> any)', () => {
    const result = isValidConnection(
      { source: 'sql-1', target: 'end-1', sourceHandle: 'rows', targetHandle: 'result' },
      [sqlNode, endNode],
      [],
    );
    expect(result).toBe(true);
  });

  it('rejects self-loop', () => {
    const result = isValidConnection(
      { source: 'sql-1', target: 'sql-1', sourceHandle: 'rows', targetHandle: 'params' },
      [sqlNode],
      [],
    );
    expect(result).toBe(false);
  });

  it('rejects duplicate input edge on same target handle', () => {
    const existingEdge: GatewayEdge = {
      id: 'e1',
      source: 'start-1',
      target: 'sql-1',
      sourceHandle: 'request',
      targetHandle: 'params',
    };
    const result = isValidConnection(
      { source: 'dd-1', target: 'sql-1', sourceHandle: 'output', targetHandle: 'params' },
      [startNode, sqlNode, dataDefNode],
      [existingEdge],
    );
    expect(result).toBe(false);
  });

  it('rejects invalid port ids', () => {
    const result = isValidConnection(
      { source: 'start-1', target: 'sql-1', sourceHandle: 'nonexistent', targetHandle: 'params' },
      [startNode, sqlNode],
      [],
    );
    expect(result).toBe(false);
  });

  it('rejects incompatible types: sql-query count (number) -> sql-query params (object)', () => {
    const sqlNode2 = makeNode('sql-2', 'sql-query');
    const result = isValidConnection(
      { source: 'sql-1', target: 'sql-2', sourceHandle: 'count', targetHandle: 'params' },
      [sqlNode, sqlNode2],
      [],
    );
    expect(result).toBe(false);
  });
});
