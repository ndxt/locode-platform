import { describe, expect, it } from 'vitest';
import {
  createFlowCanvasGroupNode,
  createFlowCanvasNode,
  flowDocumentToGraph,
  flowGraphToDocument,
  mergeFlowStageContext,
} from './flow-document';
import { flowDocumentToBackendFormat } from './flow-backend-format';
import {
  FLOW_GROUP_INNER_PADDING,
  FLOW_STAGE_INNER_PADDING,
  FLOW_STAGE_LANE_GAP,
  applyFlowDesignLayout,
  applyFlowDesignMembership,
  moveFlowNodesWithStageLayout,
  normalizeFlowStageLayouts,
  reorderFlowStageLayouts,
  resizeFlowStageDividerLayout,
  resizeFlowStageLayout,
} from './flow-stage-layout';
import { buildFlowMinimapModel } from './flow/flow-minimap';
import type { FlowDocumentSchema } from './types';

function createStageDocument(): FlowDocumentSchema {
  return {
    id: 'flow-stage',
    name: '阶段流程',
    type: 'workflow-flow',
    attrs: { flowName: '阶段流程' },
    nodes: [
      {
        id: 'node-a',
        type: 'commonly',
        x: 180,
        y: 120,
        properties: { nodeName: '节点 A', nodeType: 'C', label: '交互操作' },
      },
    ],
    edges: [],
    groups: [],
    variables: [],
    stages: [
      {
        stageCode: 'stage_a',
        stageName: '阶段 A',
        stageColor: '#2563eb',
        laneX: 120,
        laneWidth: 260,
        laneY: 80,
        laneHeight: 260,
        laneOrder: 1,
        stageOrder: 1,
      },
    ],
    roles: [],
    organizes: [],
  };
}

describe('flow stage layout helpers', () => {
  it('packs vertical stages by lane order without overlap', () => {
    const [firstStage, secondStage] = normalizeFlowStageLayouts(
      [
        {
          stageCode: 'stage_a',
          stageName: '阶段 A',
          laneY: 80,
          laneHeight: 300,
          laneOrder: 1,
        },
        {
          stageCode: 'stage_b',
          stageName: '阶段 B',
          laneY: 120,
          laneHeight: 180,
          laneOrder: 2,
        },
      ],
      'vertical',
    );

    expect(firstStage?.laneY).toBe(80);
    expect(secondStage?.laneY).toBe(80 + 300 + FLOW_STAGE_LANE_GAP);
  });

  it('packs horizontal stages by lane order without overlap', () => {
    const [firstStage, secondStage] = normalizeFlowStageLayouts(
      [
        {
          stageCode: 'stage_a',
          stageName: '阶段 A',
          laneX: 120,
          laneWidth: 320,
          laneOrder: 1,
        },
        {
          stageCode: 'stage_b',
          stageName: '阶段 B',
          laneX: 160,
          laneWidth: 200,
          laneOrder: 2,
        },
      ],
      'horizontal',
    );

    expect(firstStage?.laneX).toBe(120);
    expect(secondStage?.laneX).toBe(120 + 320 + FLOW_STAGE_LANE_GAP);
  });

  it('reorders vertical stages by dragged center with snap packing', () => {
    const nextStages = reorderFlowStageLayouts(
      [
        {
          stageCode: 'stage_a',
          stageName: '阶段 A',
          laneY: 80,
          laneHeight: 160,
          laneOrder: 1,
        },
        {
          stageCode: 'stage_b',
          stageName: '阶段 B',
          laneY: 264,
          laneHeight: 120,
          laneOrder: 2,
        },
      ],
      'stage_b',
      120,
      'vertical',
    );

    expect(nextStages.map((stage) => stage.stageCode)).toEqual(['stage_b', 'stage_a']);
    expect(nextStages[0]?.laneY).toBe(80);
    expect(nextStages[1]?.laneY).toBe(80 + 120 + FLOW_STAGE_LANE_GAP);
  });

  it('reorders horizontal stages by dragged center with snap packing', () => {
    const nextStages = reorderFlowStageLayouts(
      [
        {
          stageCode: 'stage_a',
          stageName: '阶段 A',
          laneX: 80,
          laneWidth: 180,
          laneOrder: 1,
        },
        {
          stageCode: 'stage_b',
          stageName: '阶段 B',
          laneX: 284,
          laneWidth: 120,
          laneOrder: 2,
        },
      ],
      'stage_b',
      120,
      'horizontal',
    );

    expect(nextStages.map((stage) => stage.stageCode)).toEqual(['stage_b', 'stage_a']);
    expect(nextStages[0]?.laneX).toBe(80);
    expect(nextStages[1]?.laneX).toBe(80 + 120 + FLOW_STAGE_LANE_GAP);
  });

  it('resizes vertical stages without changing order', () => {
    const nextStages = resizeFlowStageLayout(
      [
        {
          stageCode: 'stage_a',
          stageName: '阶段 A',
          laneY: 80,
          laneHeight: 160,
          laneOrder: 1,
        },
        {
          stageCode: 'stage_b',
          stageName: '阶段 B',
          laneY: 264,
          laneHeight: 120,
          laneOrder: 2,
        },
      ],
      'stage_a',
      { laneHeight: 320 },
      'vertical',
    );

    expect(nextStages.map((stage) => stage.stageCode)).toEqual(['stage_a', 'stage_b']);
    expect(nextStages.map((stage) => stage.laneOrder)).toEqual([1, 2]);
    expect(nextStages[0]?.laneY).toBe(80);
    expect(nextStages[0]?.laneHeight).toBe(320);
    expect(nextStages[1]?.laneY).toBe(80 + 320 + FLOW_STAGE_LANE_GAP);
  });

  it('stabilizes visual order before first vertical resize', () => {
    const nextStages = resizeFlowStageLayout(
      [
        {
          stageCode: 'stage_b',
          stageName: '阶段 B',
          laneY: 340,
          laneHeight: 120,
          laneOrder: 1,
        },
        {
          stageCode: 'stage_a',
          stageName: '阶段 A',
          laneY: 80,
          laneHeight: 160,
          laneOrder: 2,
        },
      ],
      'stage_a',
      { laneHeight: 220 },
      'vertical',
    );

    const stageA = nextStages.find((stage) => stage.stageCode === 'stage_a');
    const stageB = nextStages.find((stage) => stage.stageCode === 'stage_b');
    expect(stageA?.laneOrder).toBe(1);
    expect(stageB?.laneOrder).toBe(2);
    expect(stageA?.laneY).toBe(80);
    expect(stageA?.laneHeight).toBe(220);
    expect(stageB?.laneY).toBe(80 + 220 + FLOW_STAGE_LANE_GAP);
  });

  it('stabilizes missing lane order before first vertical resize', () => {
    const nextStages = resizeFlowStageLayout(
      [
        {
          stageCode: 'stage_b',
          stageName: '阶段 B',
          laneY: 360,
          laneHeight: 120,
        },
        {
          stageCode: 'stage_a',
          stageName: '阶段 A',
          laneY: 100,
          laneHeight: 160,
        },
      ],
      'stage_a',
      { laneHeight: 240 },
      'vertical',
    );

    const stageA = nextStages.find((stage) => stage.stageCode === 'stage_a');
    const stageB = nextStages.find((stage) => stage.stageCode === 'stage_b');
    expect(stageA?.laneOrder).toBe(1);
    expect(stageB?.laneOrder).toBe(2);
    expect(stageA?.laneY).toBe(100);
    expect(stageB?.laneY).toBe(100 + 240 + FLOW_STAGE_LANE_GAP);
  });

  it('shrinks vertical stages without changing order', () => {
    const nextStages = resizeFlowStageLayout(
      [
        {
          stageCode: 'stage_a',
          stageName: '阶段 A',
          laneY: 80,
          laneHeight: 320,
          laneOrder: 1,
        },
        {
          stageCode: 'stage_b',
          stageName: '阶段 B',
          laneY: 424,
          laneHeight: 120,
          laneOrder: 2,
        },
      ],
      'stage_a',
      { laneHeight: 140 },
      'vertical',
    );

    expect(nextStages.map((stage) => stage.stageCode)).toEqual(['stage_a', 'stage_b']);
    expect(nextStages.map((stage) => stage.laneOrder)).toEqual([1, 2]);
    expect(nextStages[1]?.laneY).toBe(80 + 140 + FLOW_STAGE_LANE_GAP);
  });

  it('resizes horizontal stages without changing order', () => {
    const nextStages = resizeFlowStageLayout(
      [
        {
          stageCode: 'stage_a',
          stageName: '阶段 A',
          laneX: 80,
          laneWidth: 180,
          laneOrder: 1,
        },
        {
          stageCode: 'stage_b',
          stageName: '阶段 B',
          laneX: 284,
          laneWidth: 120,
          laneOrder: 2,
        },
      ],
      'stage_a',
      { laneWidth: 280 },
      'horizontal',
    );

    expect(nextStages.map((stage) => stage.stageCode)).toEqual(['stage_a', 'stage_b']);
    expect(nextStages.map((stage) => stage.laneOrder)).toEqual([1, 2]);
    expect(nextStages[0]?.laneX).toBe(80);
    expect(nextStages[1]?.laneX).toBe(80 + 280 + FLOW_STAGE_LANE_GAP);
  });

  it('resizes a vertical stage divider by sharing height between adjacent lanes', () => {
    const nextStages = resizeFlowStageDividerLayout(
      [
        { stageCode: 'stage_a', stageName: '阶段 A', laneY: 80, laneHeight: 160, laneOrder: 1 },
        { stageCode: 'stage_b', stageName: '阶段 B', laneY: 240, laneHeight: 160, laneOrder: 2 },
      ],
      1,
      40,
      'vertical',
    );

    expect(nextStages[0]?.laneY).toBe(80);
    expect(nextStages[0]?.laneHeight).toBe(200);
    expect(nextStages[1]?.laneY).toBe(280);
    expect(nextStages[1]?.laneHeight).toBe(120);
  });

  it('clamps a vertical stage divider so adjacent lanes keep minimum height', () => {
    const nextStages = resizeFlowStageDividerLayout(
      [
        { stageCode: 'stage_a', stageName: '阶段 A', laneY: 80, laneHeight: 160, laneOrder: 1 },
        { stageCode: 'stage_b', stageName: '阶段 B', laneY: 240, laneHeight: 120, laneOrder: 2 },
      ],
      1,
      80,
      'vertical',
    );

    expect(nextStages[0]?.laneHeight).toBe(200);
    expect(nextStages[1]?.laneY).toBe(280);
    expect(nextStages[1]?.laneHeight).toBe(80);
  });

  it('resizes the leading and trailing outer vertical stage edges', () => {
    const leadingStages = resizeFlowStageDividerLayout(
      [
        { stageCode: 'stage_a', stageName: '阶段 A', laneY: 80, laneHeight: 160, laneOrder: 1 },
        { stageCode: 'stage_b', stageName: '阶段 B', laneY: 240, laneHeight: 160, laneOrder: 2 },
      ],
      0,
      30,
      'vertical',
    );
    const trailingStages = resizeFlowStageDividerLayout(leadingStages, 2, 50, 'vertical');

    expect(leadingStages[0]?.laneY).toBe(110);
    expect(leadingStages[0]?.laneHeight).toBe(130);
    expect(leadingStages[1]?.laneY).toBe(240);
    expect(trailingStages[1]?.laneHeight).toBe(210);
  });

  it('resizes a horizontal stage divider by sharing width between adjacent lanes', () => {
    const nextStages = resizeFlowStageDividerLayout(
      [
        { stageCode: 'stage_a', stageName: '阶段 A', laneX: 80, laneWidth: 180, laneOrder: 1 },
        { stageCode: 'stage_b', stageName: '阶段 B', laneX: 260, laneWidth: 140, laneOrder: 2 },
      ],
      1,
      -40,
      'horizontal',
    );

    expect(nextStages[0]?.laneX).toBe(80);
    expect(nextStages[0]?.laneWidth).toBe(140);
    expect(nextStages[1]?.laneX).toBe(220);
    expect(nextStages[1]?.laneWidth).toBe(180);
  });

  it('resizes dividers by visual order without changing the original stage array order', () => {
    const nextStages = resizeFlowStageDividerLayout(
      [
        { stageCode: 'stage_b', stageName: '阶段 B', laneY: 260, laneHeight: 140, laneOrder: 1 },
        { stageCode: 'stage_a', stageName: '阶段 A', laneY: 80, laneHeight: 180, laneOrder: 2 },
      ],
      1,
      30,
      'vertical',
    );

    const stageA = nextStages.find((stage) => stage.stageCode === 'stage_a');
    const stageB = nextStages.find((stage) => stage.stageCode === 'stage_b');
    expect(nextStages.map((stage) => stage.stageCode)).toEqual(['stage_b', 'stage_a']);
    expect(stageA?.laneOrder).toBe(1);
    expect(stageB?.laneOrder).toBe(2);
    expect(stageA?.laneHeight).toBe(210);
    expect(stageB?.laneY).toBe(290);
    expect(stageB?.laneHeight).toBe(110);
  });

  it('keeps stages outside React Flow nodes and preserves them when saving documents', () => {
    const document = createStageDocument();
    const graph = flowDocumentToGraph(document);

    expect(graph.nodes.map((node) => node.id)).toEqual(['node-a']);
    expect(graph.nodes.some((node) => node.data.nodeType === 'stage')).toBe(false);
    expect(graph.stages).toEqual(document.stages);

    const nextDocument = flowGraphToDocument({
      id: document.id,
      name: document.name,
      attrs: document.attrs,
      nodes: graph.nodes,
      edges: graph.edges,
      stages: graph.stages,
    });

    expect(nextDocument.stages?.[0]).toMatchObject({
      stageCode: 'stage_a',
      stageName: '阶段 A',
      laneX: 120,
      laneWidth: 260,
      laneY: 80,
      laneHeight: 260,
      laneOrder: 1,
    });
  });

  it('fills default stage colors when host context stages do not provide visual fields', () => {
    const stages = mergeFlowStageContext(
      [],
      [
        { stageCode: 'stage_a', stageName: '阶段 A', stageOrder: 1 },
        { stageCode: 'stage_b', stageName: '阶段 B', stageOrder: 2 },
      ],
    );

    expect(stages.map((stage) => stage.stageColor)).toEqual(['#2563eb', '#059669']);
  });

  it('preserves local stage color and lane layout when merging host context stages', () => {
    const stages = mergeFlowStageContext(
      [
        {
          stageCode: 'stage_a',
          stageName: '本地阶段 A',
          stageColor: '#db2777',
          laneY: 120,
          laneHeight: 320,
          laneOrder: 2,
        },
      ],
      [{ stageCode: 'stage_a', stageName: '远端阶段 A', stageOrder: 1 }],
    );

    expect(stages[0]).toMatchObject({
      stageCode: 'stage_a',
      stageName: '远端阶段 A',
      stageColor: '#db2777',
      laneY: 120,
      laneHeight: 320,
      laneOrder: 2,
      stageOrder: 1,
    });
  });

  it('does not emit stages as backend nodes or transitions', () => {
    const backendPayload = flowDocumentToBackendFormat(createStageDocument());

    expect(backendPayload.nodeList.map((node) => node.nodeId)).toEqual(['node-a']);
    expect(backendPayload.nodeList[0]?.stageCode).toBeUndefined();
    expect(backendPayload.transList).toEqual([]);
  });

  it('assigns and clears node stageCode by vertical lane membership by default', () => {
    const insideNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'inside',
      type: 'commonly',
      position: { x: 520, y: 120 },
    });
    const outsideNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'outside',
      type: 'commonly',
      position: { x: 160, y: 420 },
      properties: { stageCode: 'stage_a' },
    });

    const nextNodes = applyFlowDesignMembership(
      [insideNode, outsideNode],
      [{ stageCode: 'stage_a', stageName: '阶段 A', laneY: 80, laneHeight: 260, laneOrder: 1 }],
    );

    expect(nextNodes.find((node) => node.id === 'inside')?.data.properties.stageCode).toBe(
      'stage_a',
    );
    expect(nextNodes.find((node) => node.id === 'outside')?.data.properties.stageCode).toBe('');
  });

  it('clamps a staged node into the vertical lane inner padding area', () => {
    const node = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'inside',
      type: 'commonly',
      position: { x: 520, y: 84 },
      properties: { stageCode: 'stage_a' },
    });

    const [nextNode] = applyFlowDesignMembership(
      [node],
      [{ stageCode: 'stage_a', stageName: '阶段 A', laneY: 80, laneHeight: 260, laneOrder: 1 }],
    );

    expect(nextNode?.data.properties.stageCode).toBe('stage_a');
    expect(nextNode?.position.y).toBe(80 + FLOW_STAGE_INNER_PADDING);
  });

  it('expands a vertical stage to keep padding around staged content', () => {
    const firstNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'node-a',
      type: 'commonly',
      position: { x: 240, y: 190 },
      properties: { stageCode: 'stage_a' },
    });
    const secondNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'node-b',
      type: 'commonly',
      position: { x: 240, y: 280 },
      properties: { stageCode: 'stage_b' },
    });

    const layout = applyFlowDesignLayout(
      [firstNode, secondNode],
      [
        { stageCode: 'stage_a', stageName: '阶段 A', laneY: 80, laneHeight: 160, laneOrder: 1 },
        { stageCode: 'stage_b', stageName: '阶段 B', laneY: 240, laneHeight: 160, laneOrder: 2 },
      ],
      'vertical',
    );
    const firstStage = layout.stages.find((stage) => stage.stageCode === 'stage_a');
    const secondStage = layout.stages.find((stage) => stage.stageCode === 'stage_b');

    expect(firstStage?.laneHeight).toBe(190 + 58 + FLOW_STAGE_INNER_PADDING - 80);
    expect(secondStage?.laneY).toBe(
      80 + (190 + 58 + FLOW_STAGE_INNER_PADDING - 80) + FLOW_STAGE_LANE_GAP,
    );
    expect(layout.nodes.find((node) => node.id === 'node-a')?.position.y).toBe(190);
    expect(layout.nodes.find((node) => node.id === 'node-b')?.position.y).toBe(
      (secondStage?.laneY ?? 240) + FLOW_STAGE_INNER_PADDING,
    );
  });

  it('expands a horizontal stage to keep padding around staged content', () => {
    const node = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'node-a',
      type: 'commonly',
      position: { x: 230, y: 120 },
      properties: { stageCode: 'stage_a' },
    });

    const layout = applyFlowDesignLayout(
      [node],
      [{ stageCode: 'stage_a', stageName: '阶段 A', laneX: 80, laneWidth: 220, laneOrder: 1 }],
      'horizontal',
    );
    const stage = layout.stages.find((item) => item.stageCode === 'stage_a');

    expect(stage?.laneWidth).toBe(230 + 136 + FLOW_STAGE_INNER_PADDING - 80);
    expect(layout.nodes.find((item) => item.id === 'node-a')?.position.x).toBe(230);
  });

  it('assigns an unstaged node inside a vertical lane body and keeps leading padding', () => {
    const node = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'inside',
      type: 'commonly',
      position: { x: 520, y: 84 },
    });

    const [nextNode] = applyFlowDesignMembership(
      [node],
      [{ stageCode: 'stage_a', stageName: '阶段 A', laneY: 80, laneHeight: 260, laneOrder: 1 }],
    );

    expect(nextNode?.data.properties.stageCode).toBe('stage_a');
    expect(nextNode?.position.y).toBe(80 + FLOW_STAGE_INNER_PADDING);
  });

  it('assigns and clears node stageCode by horizontal lane membership when configured', () => {
    const insideNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'inside',
      type: 'commonly',
      position: { x: 160, y: 100 },
    });
    const outsideNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'outside',
      type: 'commonly',
      position: { x: 520, y: 100 },
      properties: { stageCode: 'stage_a' },
    });

    const nextNodes = applyFlowDesignMembership(
      [insideNode, outsideNode],
      [{ stageCode: 'stage_a', stageName: '阶段 A', laneX: 120, laneWidth: 260, laneOrder: 1 }],
      'horizontal',
    );

    expect(nextNodes.find((node) => node.id === 'inside')?.data.properties.stageCode).toBe(
      'stage_a',
    );
    expect(nextNodes.find((node) => node.id === 'outside')?.data.properties.stageCode).toBe('');
  });

  it('uses laneOrder when multiple stages overlap', () => {
    const node = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'node-a',
      type: 'commonly',
      position: { x: 180, y: 100 },
    });

    const nextNodes = applyFlowDesignMembership(
      [node],
      [
        { stageCode: 'stage_b', stageName: '阶段 B', laneX: 120, laneWidth: 260, laneOrder: 2 },
        { stageCode: 'stage_a', stageName: '阶段 A', laneX: 120, laneWidth: 260, laneOrder: 1 },
      ],
      'horizontal',
    );

    expect(nextNodes[0]?.data.properties.stageCode).toBe('stage_a');
  });

  it('assigns every real node in a group to the stage hit by the group center', () => {
    const groupNode = createFlowCanvasGroupNode({
      layout: { version: 1, mode: 'auto' },
      id: 'group-1',
      name: '分组',
      description: '',
      x: 120,
      y: 80,
      width: 360,
      height: 220,
      entryNodeId: 'inside-a',
      exits: [],
    });
    const insideNodeA = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'inside-a',
      type: 'commonly',
      position: { x: 160, y: 120 },
    });
    const insideNodeB = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'inside-b',
      type: 'commonly',
      position: { x: 320, y: 210 },
    });

    const nextNodes = applyFlowDesignMembership(
      [groupNode, insideNodeA, insideNodeB],
      [{ stageCode: 'stage_a', stageName: '阶段 A', laneY: 60, laneHeight: 260 }],
      'vertical',
    );

    expect(nextNodes.find((node) => node.id === 'inside-a')?.data.properties.groupId).toBe(
      'group-1',
    );
    expect(nextNodes.find((node) => node.id === 'inside-a')?.data.properties.stageCode).toBe(
      'stage_a',
    );
    expect(nextNodes.find((node) => node.id === 'inside-b')?.data.properties.stageCode).toBe(
      'stage_a',
    );
  });

  it('expands a group to keep inner padding around a newly added member', () => {
    const groupNode = createFlowCanvasGroupNode({
      layout: { version: 1, mode: 'auto' },
      id: 'group-1',
      name: '分组',
      description: '',
      x: 100,
      y: 100,
      width: 360,
      height: 220,
      entryNodeId: '',
      exits: [],
    });
    const insideNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'inside',
      type: 'commonly',
      position: { x: 380, y: 260 },
    });

    const nextNodes = applyFlowDesignMembership([groupNode, insideNode], [], 'vertical', {
      movedNodeIds: ['inside'],
    });
    const nextGroup = nextNodes.find((node) => node.id === 'group-1');

    expect(nextNodes.find((node) => node.id === 'inside')?.data.properties.groupId).toBe('group-1');
    expect(nextGroup?.data.properties.width).toBe(380 + 136 + FLOW_GROUP_INNER_PADDING - 100);
    expect(nextGroup?.data.properties.height).toBe(260 + 58 + FLOW_GROUP_INNER_PADDING - 100);
  });

  it('expands a group outward when a member violates left or top padding', () => {
    const groupNode = createFlowCanvasGroupNode({
      layout: { version: 1, mode: 'auto' },
      id: 'group-1',
      name: '分组',
      description: '',
      x: 120,
      y: 100,
      width: 360,
      height: 220,
      entryNodeId: '',
      exits: [],
    });
    const insideNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'inside',
      type: 'commonly',
      position: { x: 130, y: 110 },
    });

    const nextNodes = applyFlowDesignMembership([groupNode, insideNode], [], 'vertical', {
      movedNodeIds: ['inside'],
    });
    const nextGroup = nextNodes.find((node) => node.id === 'group-1');

    expect(nextGroup?.position).toEqual({
      x: 130 - FLOW_GROUP_INNER_PADDING,
      y: 110 - FLOW_GROUP_INNER_PADDING,
    });
    expect(nextGroup?.data.properties.width).toBe(120 + 360 - (130 - FLOW_GROUP_INNER_PADDING));
    expect(nextGroup?.data.properties.height).toBe(100 + 220 - (110 - FLOW_GROUP_INNER_PADDING));
    expect(nextNodes.find((node) => node.id === 'inside')?.position).toEqual({ x: 130, y: 110 });
  });

  it('clears groupId when a moved member leaves its group instead of expanding forever', () => {
    const groupNode = createFlowCanvasGroupNode({
      layout: { version: 1, mode: 'auto' },
      id: 'group-1',
      name: '分组',
      description: '',
      x: 100,
      y: 100,
      width: 360,
      height: 220,
      entryNodeId: '',
      exits: [],
    });
    const insideNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'inside',
      type: 'commonly',
      position: { x: 520, y: 120 },
      properties: { groupId: 'group-1' },
    });

    const nextNodes = applyFlowDesignMembership([groupNode, insideNode], [], 'vertical', {
      movedNodeIds: ['inside'],
    });
    const nextGroup = nextNodes.find((node) => node.id === 'group-1');

    expect(nextNodes.find((node) => node.id === 'inside')?.data.properties.groupId).toBe('');
    expect(nextGroup?.position).toEqual({ x: 100, y: 100 });
    expect(nextGroup?.data.properties.width).toBe(360);
    expect(nextGroup?.data.properties.height).toBe(220);
  });

  it('assigns multi-selected moved nodes to the group hit by their batch center', () => {
    const groupNode = createFlowCanvasGroupNode({
      layout: { version: 1, mode: 'auto' },
      id: 'group-1',
      name: '分组',
      description: '',
      x: 100,
      y: 100,
      width: 360,
      height: 260,
      entryNodeId: '',
      exits: [],
    });
    const firstNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'node-a',
      type: 'commonly',
      position: { x: 180, y: 160 },
    });
    const secondNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'node-b',
      type: 'commonly',
      position: { x: 320, y: 220 },
    });

    const nextNodes = applyFlowDesignMembership(
      [groupNode, firstNode, secondNode],
      [],
      'vertical',
      {
        movedNodeIds: ['node-a', 'node-b'],
      },
    );

    expect(nextNodes.find((node) => node.id === 'node-a')?.data.properties.groupId).toBe('group-1');
    expect(nextNodes.find((node) => node.id === 'node-b')?.data.properties.groupId).toBe('group-1');
  });

  it('persists automatically expanded group size when converting graph to document', () => {
    const groupNode = createFlowCanvasGroupNode({
      layout: { version: 1, mode: 'auto' },
      id: 'group-1',
      name: '分组',
      description: '',
      x: 100,
      y: 100,
      width: 360,
      height: 220,
      entryNodeId: '',
      exits: [],
    });
    const insideNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'inside',
      type: 'commonly',
      position: { x: 380, y: 260 },
    });
    const nextNodes = applyFlowDesignMembership([groupNode, insideNode], [], 'vertical', {
      movedNodeIds: ['inside'],
    });

    const nextDocument = flowGraphToDocument({
      id: 'flow-group-size',
      name: '分组尺寸',
      attrs: { flowName: '分组尺寸' },
      nodes: nextNodes,
      edges: [],
    });

    expect(nextDocument.groups?.[0]?.width).toBe(380 + 136 + FLOW_GROUP_INNER_PADDING - 100);
    expect(nextDocument.groups?.[0]?.height).toBe(260 + 58 + FLOW_GROUP_INNER_PADDING - 100);
  });

  it('moves staged nodes by the stage delta after reordering lanes', () => {
    const node = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'node-a',
      type: 'commonly',
      position: { x: 240, y: 312 },
      properties: { stageCode: 'stage_b' },
    });
    const previousStages = [
      { stageCode: 'stage_a', stageName: '阶段 A', laneY: 80, laneHeight: 160, laneOrder: 1 },
      { stageCode: 'stage_b', stageName: '阶段 B', laneY: 264, laneHeight: 180, laneOrder: 2 },
    ];
    const nextStages = reorderFlowStageLayouts(previousStages, 'stage_b', 120, 'vertical');

    const [nextNode] = moveFlowNodesWithStageLayout([node], previousStages, nextStages, 'vertical');

    expect(nextNode?.data.properties.stageCode).toBe('stage_b');
    expect(nextNode?.position.y).toBe(128);
  });

  it('moves a group and its internal nodes by the group stage delta after reordering lanes', () => {
    const groupNode = createFlowCanvasGroupNode({
      layout: { version: 1, mode: 'auto' },
      id: 'group-1',
      name: '分组',
      description: '',
      x: 120,
      y: 264,
      width: 360,
      height: 120,
      entryNodeId: 'inside-a',
      exits: [],
    });
    const insideNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'inside-a',
      type: 'commonly',
      position: { x: 180, y: 300 },
      properties: { groupId: 'group-1', stageCode: 'stage_b' },
    });
    const previousStages = [
      { stageCode: 'stage_a', stageName: '阶段 A', laneY: 80, laneHeight: 160, laneOrder: 1 },
      { stageCode: 'stage_b', stageName: '阶段 B', laneY: 264, laneHeight: 180, laneOrder: 2 },
    ];
    const nextStages = reorderFlowStageLayouts(previousStages, 'stage_b', 120, 'vertical');

    const nextNodes = moveFlowNodesWithStageLayout(
      [groupNode, insideNode],
      previousStages,
      nextStages,
      'vertical',
    );

    expect(nextNodes.find((node) => node.id === 'group-1')?.position.y).toBe(98);
    expect(nextNodes.find((node) => node.id === 'inside-a')?.position.y).toBe(146);
    expect(nextNodes.find((node) => node.id === 'inside-a')?.data.properties.stageCode).toBe(
      'stage_b',
    );
  });

  it('assigns moved real nodes as one batch when the selection center hits a stage', () => {
    const firstNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'node-a',
      type: 'commonly',
      position: { x: 120, y: 150 },
    });
    const secondNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'node-b',
      type: 'commonly',
      position: { x: 320, y: 170 },
    });

    const nextNodes = applyFlowDesignMembership(
      [firstNode, secondNode],
      [{ stageCode: 'stage_a', stageName: '阶段 A', laneY: 80, laneHeight: 260 }],
      'vertical',
      { movedNodeIds: ['node-a', 'node-b'] },
    );

    expect(nextNodes.map((node) => node.data.properties.stageCode)).toEqual(['stage_a', 'stage_a']);
  });

  it('clears moved real nodes as one batch when the selection center leaves stages', () => {
    const firstNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'node-a',
      type: 'commonly',
      position: { x: 120, y: 420 },
      properties: { stageCode: 'stage_a' },
    });
    const secondNode = createFlowCanvasNode({
      layout: { version: 1, mode: 'auto' },
      id: 'node-b',
      type: 'commonly',
      position: { x: 320, y: 430 },
      properties: { stageCode: 'stage_a' },
    });

    const nextNodes = applyFlowDesignMembership(
      [firstNode, secondNode],
      [{ stageCode: 'stage_a', stageName: '阶段 A', laneY: 80, laneHeight: 260 }],
      'vertical',
      { movedNodeIds: ['node-a', 'node-b'] },
    );

    expect(nextNodes.map((node) => node.data.properties.stageCode)).toEqual(['', '']);
  });

  it('keeps minimap bounds based on real graph nodes only', () => {
    const graph = flowDocumentToGraph({
      ...createStageDocument(),
      stages: [
        {
          stageCode: 'stage_a',
          stageName: '阶段 A',
          laneX: -10000,
          laneWidth: 20000,
          laneOrder: 1,
        },
      ],
    });
    const minimap = buildFlowMinimapModel({
      nodes: graph.nodes,
      viewport: { x: 0, y: 0, zoom: 1 },
      viewportWidth: 800,
      viewportHeight: 600,
    });

    expect(minimap.items.map((item) => item.id)).toEqual(['node-a']);
    expect(minimap.bounds.width).toBeLessThan(20000);
  });
});
