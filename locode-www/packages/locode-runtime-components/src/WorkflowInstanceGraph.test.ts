import { describe, expect, it } from 'vitest';
import { normalizeWorkflowInstanceGraphData } from './WorkflowInstanceGraph';
import { changeLanguage } from '@shenbi/i18n';

const flow = {
  id: 'test-flow',
  name: '测试审批流程',
  attrs: { layoutDirection: 'horizontal' },
  nodes: [
    { id: 'start', type: 'start', x: 10, y: 20, properties: {} },
    {
      id: 'approve',
      type: 'commonly',
      x: 240,
      y: 20,
      properties: { nodeName: '处室审批', nodeCode: 'NODE_APPROVE' },
    },
    { id: 'end', type: 'end', x: 470, y: 20, properties: {} },
  ],
  edges: [
    {
      id: 'edge-start-approve',
      startNodeId: 'start',
      endNodeId: 'approve',
      properties: { transName: '提交' },
    },
    { id: 'edge-approve-end', startNodeId: 'approve', endNodeId: 'end', properties: {} },
  ],
};

describe('normalizeWorkflowInstanceGraphData', () => {
  it('translates framework fallback labels while preserving stored node names and edges', async () => {
    const original = JSON.stringify(flow);
    await changeLanguage('zh-CN');
    const chinese = normalizeWorkflowInstanceGraphData({ flow });
    await changeLanguage('en-US');
    const english = normalizeWorkflowInstanceGraphData({ flow });
    expect(english.nodes[0]?.label).not.toBe(chinese.nodes[0]?.label);
    expect(english.nodes[1]?.label).toBe('处室审批');
    expect(english.edges[0]?.label).toBe('提交');
    expect(english.nodes.map((node) => node.id)).toEqual(chinese.nodes.map((node) => node.id));
    expect(JSON.stringify(flow)).toBe(original);
    await changeLanguage('zh-CN');
  });
  it('normalizes workflow definition, runtime status, operators and executed edges', () => {
    const result = normalizeWorkflowInstanceGraphData({
      flow,
      nodes: [
        {
          nodeId: 'approve',
          nodeState: 'N',
          userTasks: [{ userName: '李四' }, { USER_NAME: '王五' }],
        },
      ],
    });

    expect(result.name).toBe('测试审批流程');
    expect(result.direction).toBe('horizontal');
    expect(result.nodes).toHaveLength(3);
    expect(result.nodes[1]).toMatchObject({
      id: 'approve',
      label: '处室审批',
      nodeCode: 'NODE_APPROVE',
      state: 'waiting',
      operatorNames: ['李四', '王五'],
    });
    expect(result.edges[0]).toMatchObject({ label: '提交', executed: true });
    expect(result.edges[1]).toMatchObject({ executed: false });
  });

  it('accepts gateway envelopes and JSON strings', () => {
    const result = normalizeWorkflowInstanceGraphData(
      JSON.stringify({
        data: { flow: JSON.stringify(flow), nodes: [{ NODE_ID: 'end', NODE_STATE: 'C' }] },
      }),
    );

    expect(result.nodes.find((node) => node.id === 'end')?.state).toBe('complete');
  });

  it('chooses the active runtime record when a node has multiple instances', () => {
    const result = normalizeWorkflowInstanceGraphData({
      flow,
      nodes: [
        { nodeId: 'approve', nodeState: 'C', userName: '张三' },
        { nodeId: 'approve', nodeState: 'B', userName: '赵六' },
        { nodeId: 'approve', nodeState: 'N', userName: '李四' },
      ],
    });

    expect(result.nodes[1]).toMatchObject({ state: 'waiting', rawState: 'N', instanceCount: 3 });
    expect(result.nodes[1]?.operatorNames).toEqual(['张三', '赵六', '李四']);
  });

  it('returns a stable empty state for missing or malformed data', () => {
    expect(normalizeWorkflowInstanceGraphData(undefined)).toMatchObject({ nodes: [], edges: [] });
    expect(normalizeWorkflowInstanceGraphData('{bad json')).toMatchObject({
      nodes: [],
      edges: [],
      error: '流程图数据格式无效',
    });
  });
});
