import { describe, expect, it } from 'vitest';
import { createFlowCanvasGroupNode, createFlowCanvasNode } from './flow-document';
import {
  changeFlowLayoutProtection,
  getFlowLayoutScope,
  markFlowPositionsManual,
  preserveFlowLayoutProtection,
} from './flow-layout-protection';
import { applyFlowDesignLayout } from './flow-stage-layout';

function fixture() {
  return [
    createFlowCanvasGroupNode({
      id: 'group',
      name: '固定区域',
      x: 100,
      y: 100,
      width: 300,
      height: 240,
      exits: [],
      layout: { version: 1, mode: 'auto', fixed: true },
    }),
    createFlowCanvasNode({
      id: 'inside',
      type: 'commonly',
      position: { x: 130, y: 170 },
      properties: { groupId: 'group', stageCode: 'lane' },
      layout: { version: 1, mode: 'auto', fixed: true },
    }),
    createFlowCanvasNode({ id: 'outside', type: 'commonly', position: { x: 550, y: 130 } }),
  ];
}

describe('workflow layout protection', () => {
  it('marks only actually moved nodes manual without releasing explicit pins', () => {
    const nodes = fixture();
    const moved = markFlowPositionsManual(nodes, new Set(['inside']));
    expect(moved[1]!.data.layout).toEqual({ version: 1, mode: 'manual', fixed: true });
    expect(moved[2]).toBe(nodes[2]);
    expect(nodes[1]!.data.layout?.mode).toBe('auto');
  });

  it('allows a selected region to participate while retaining separately fixed members', () => {
    const nodes = markFlowPositionsManual(fixture(), new Set(['inside', 'outside']));
    const result = changeFlowLayoutProtection(
      nodes,
      [],
      { kind: 'node', id: 'group' },
      'allow-auto',
    );
    expect(result.nodes[0]!.data.layout?.fixed).toBe(true);
    expect(result.nodes[1]!.data.layout).toEqual({ version: 1, mode: 'auto', fixed: true });
    expect(result.nodes[2]!.data.layout?.mode).toBe('manual');
    const unpinned = changeFlowLayoutProtection(
      result.nodes,
      [],
      { kind: 'node', id: 'group' },
      'unfix',
    );
    expect(unpinned.nodes[0]!.data.layout?.fixed).toBe(false);
    expect(unpinned.nodes[1]!.data.layout?.fixed).toBe(true);
  });

  it('does not enlarge fixed frames or displace protected members and legacy positions', () => {
    const nodes = fixture();
    const shifted = nodes.map((node) => ({
      ...node,
      position: { x: node.position.x + 100, y: node.position.y + 100 },
      data: { ...node.data, properties: { ...node.data.properties, width: 1000 } },
    }));
    const stage = {
      stageCode: 'lane',
      laneX: 80,
      laneY: 80,
      laneWidth: 360,
      laneHeight: 300,
      layout: { version: 1 as const, mode: 'auto' as const, fixed: true },
    };
    const result = preserveFlowLayoutProtection(
      nodes,
      shifted,
      [stage],
      [{ ...stage, laneWidth: 1200 }],
    );
    expect(result.nodes.map((node) => node.position)).toEqual(nodes.map((node) => node.position));
    expect(result.nodes[0]!.data.properties.width).toBe(300);
    expect(result.stages).toEqual([stage]);
    // User movement is already present in the input: protection prevents later
    // automatic adjustments, not the gesture itself.
    const manuallyMoved = { ...nodes[1]!, position: { x: 175, y: 190 } };
    expect(
      applyFlowDesignLayout([nodes[0]!, manuallyMoved], [], 'vertical').nodes[1]!.position,
    ).toEqual(manuallyMoved.position);
  });

  it('serializes a mixed selection into separate node, group and stage scopes', () => {
    const nodes = fixture();
    expect(getFlowLayoutScope({ kind: 'nodes', ids: ['group', 'outside'] }, nodes)).toEqual({
      type: 'selection',
      nodeIds: ['outside'],
      groupIds: ['group'],
      stageIds: [],
    });
    expect(getFlowLayoutScope({ kind: 'stage', stageCode: 'lane' }, nodes).stageIds).toEqual([
      'lane',
    ]);
  });
});
