import { describe, expect, it } from 'vitest';
import { isValidConnection } from './validation';
import { getGatewayPorts } from '@shenbi/schema';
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

  it('allows start and prior query nodes to schedule define-data through its explicit input', () => {
    expect(
      isValidConnection(
        { source: 'start-1', target: 'dd-1', sourceHandle: 'request', targetHandle: 'input' },
        [startNode, dataDefNode],
        [],
      ),
    ).toBe(true);
    expect(
      isValidConnection(
        { source: 'sql-1', target: 'dd-1', sourceHandle: 'rows', targetHandle: 'input' },
        [sqlNode, dataDefNode],
        [],
      ),
    ).toBe(true);
  });

  it.each([
    { value: [{ id: 1 }], targetKind: 'loop-start', targetHandle: 'items' },
    { value: { pageNo: 1 }, targetKind: 'sql-query', targetHandle: 'params' },
    { value: 7, targetKind: 'assignment', targetHandle: 'input' },
  ])(
    'connects define-data value $value to $targetKind without claiming an object output',
    ({ value, targetKind, targetHandle }) => {
      const definition = makeNode('definition', 'define-data');
      definition.data.config = { jsonValue: value };
      const target = makeNode('target', targetKind);
      if (targetKind === 'loop-start') {
        target.data.config = { cycleType: 'forEach', loopObject: 'definition' };
      }
      expect(getGatewayPorts('define-data', definition.data.config, 'outputs')).toEqual([
        expect.objectContaining({ id: 'output', dataType: 'any' }),
      ]);
      expect(
        isValidConnection(
          { source: definition.id, target: target.id, sourceHandle: 'output', targetHandle },
          [definition, target],
          [],
        ),
      ).toBe(true);
    },
  );

  it.each([
    {},
    { firstRowAsObject: true },
    { isPaging: true, isReturnPageInfo: true },
    { offlineFile: true },
  ])('describes the SQL result union for config %j without forcing an array', (config) => {
    expect(getGatewayPorts('sql-query', config, 'outputs')).toEqual([
      expect.objectContaining({ id: 'rows', dataType: 'any' }),
    ]);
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

  it('allows distinct predecessors to converge on the same target handle', () => {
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
    expect(result).toBe(true);
  });

  it('rejects the same connection twice, even with a different edge id', () => {
    const connection = {
      source: 'start-1',
      target: 'sql-1',
      sourceHandle: 'request',
      targetHandle: 'params',
    };
    expect(
      isValidConnection(connection, [startNode, sqlNode], [{ id: 'existing', ...connection }]),
    ).toBe(false);
  });

  it('allows different condition ports of one branch to share a target input', () => {
    const branch = makeNode('choice', 'branch');
    branch.data.config = { conditions: [{ id: 'selected', expression: '=true' }] };
    expect(
      isValidConnection(
        { source: branch.id, sourceHandle: 'else', target: endNode.id, targetHandle: 'result' },
        [branch, endNode],
        [
          {
            id: 'selected-end',
            source: branch.id,
            sourceHandle: 'selected',
            target: endNode.id,
            targetHandle: 'result',
          },
        ],
      ),
    ).toBe(true);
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
