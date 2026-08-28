import { describe, expect, it } from 'vitest';
import {
  FLOW_APPROVE_PASS_CONDITION,
  FLOW_APPROVE_REJECT_CONDITION,
  buildApproveEdgeDefaults,
  buildApproveMacroGraph,
  buildDefaultApproveRule,
  nodeHasApproveRule,
  type ApproveMacroIdFactory,
} from './flow-approve-macro';
import {
  parseApproveRuleValue,
  serializeApproveRuleValue,
  validateApproveRuleValue,
} from './approve-rule-value';
import type { FlowCanvasEdge } from './types';

/** 确定性 id 工厂（快照测试可复现） */
function createSequentialIdFactory(): ApproveMacroIdFactory & { calls: string[] } {
  const calls: string[] = [];
  let nodeIndex = 0;
  let edgeIndex = 0;
  return {
    calls,
    nodeId: (prefix: string) => {
      const id = `${prefix}-seq-${String(nodeIndex++).padStart(2, '0')}`;
      calls.push(id);
      return id;
    },
    edgeId: () => {
      const id = `edge-seq-${String(edgeIndex++).padStart(2, '0')}`;
      calls.push(id);
      return id;
    },
  };
}

function createCanvasEdgeWithCondition(condition?: string): FlowCanvasEdge {
  return {
    id: `edge-${condition ?? 'plain'}`,
    type: 'flowEdge',
    source: 'n-a',
    target: 'n-b',
    data: { properties: condition ? { transCondition: condition } : {} },
  } as FlowCanvasEdge;
}

describe('buildApproveMacroGraph', () => {
  it('并行模式（S/O/W）生成 G(U)+C 组合与内部连线', () => {
    for (const mode of ['S', 'O', 'W'] as const) {
      const factory = createSequentialIdFactory();
      const graph = buildApproveMacroGraph({
        mode,
        position: { x: 100, y: 100 },
        existingIds: new Set<string>(),
        idFactory: factory,
      });
      expect(graph.nodes).toHaveLength(2);
      const [router, approve] = graph.nodes;
      expect(router.data.nodeType).toBe('instance');
      expect(router.data.properties.multiInstType).toBe('U');
      expect(approve.data.nodeType).toBe('commonly');
      // 审批规则写入 C 节点 optParam.approve
      const optParam = JSON.parse(String(approve.data.properties.optParam)) as Record<
        string,
        unknown
      >;
      expect(optParam.approve).toEqual(buildDefaultApproveRule(mode));
      // 内部连线 G→C
      expect(graph.edges).toHaveLength(1);
      expect(graph.edges[0]?.source).toBe(router.id);
      expect(graph.edges[0]?.target).toBe(approve.id);
      expect(graph.approveNodeId).toBe(approve.id);
      // C 在 G 下方（纵向布局）
      expect(approve.position.y).toBeGreaterThan(router.position.y);
    }
  });

  it('串行模式（L/F）生成单个审批 C，无内部连线', () => {
    for (const mode of ['L', 'F'] as const) {
      const graph = buildApproveMacroGraph({
        mode,
        position: { x: 100, y: 100 },
        existingIds: new Set<string>(),
        idFactory: createSequentialIdFactory(),
      });
      expect(graph.nodes).toHaveLength(1);
      expect(graph.nodes[0]?.data.nodeType).toBe('commonly');
      expect(graph.edges).toHaveLength(0);
      expect(graph.approveNodeId).toBe(graph.nodes[0]?.id);
    }
  });

  it('缺省规则对齐后端归一（W 带票决参数、L 带列表变量名、reject 缺省 end 不序列化）', () => {
    expect(buildDefaultApproveRule('S')).toEqual({ mode: 'S', reject: 'end' });
    expect(buildDefaultApproveRule('W')).toEqual({ mode: 'W', reject: 'end', param: '2' });
    expect(buildDefaultApproveRule('L')).toEqual({
      mode: 'L',
      reject: 'end',
      param: 'approverList',
    });
    expect(serializeApproveRuleValue({ mode: 'S', reject: 'end' })).toEqual({ mode: 'S' });
    expect(serializeApproveRuleValue({ mode: 'W', reject: 'end', param: '2' })).toEqual({
      mode: 'W',
      param: '2',
    });
    expect(
      serializeApproveRuleValue({ mode: 'F', reject: 'route', param: 'u1', maxChainLength: 5 }),
    ).toEqual({ mode: 'F', param: 'u1', reject: 'route', maxChainLength: 5 });
  });
});

describe('buildApproveEdgeDefaults（出线条件预填）', () => {
  it('首条出线预填通过线条件', () => {
    expect(buildApproveEdgeDefaults([])).toEqual({
      transName: '审批通过',
      transCondition: FLOW_APPROVE_PASS_CONDITION,
    });
    expect(FLOW_APPROVE_PASS_CONDITION).toBe("_approveResult == 'agree'");
  });

  it('已有通过线时第二条预填否决线', () => {
    expect(
      buildApproveEdgeDefaults([createCanvasEdgeWithCondition(FLOW_APPROVE_PASS_CONDITION)]),
    ).toEqual({ transName: '审批否决', transCondition: FLOW_APPROVE_REJECT_CONDITION });
  });

  it('已有通过+否决双线后不再预填（线条件可读可改）', () => {
    expect(
      buildApproveEdgeDefaults([
        createCanvasEdgeWithCondition(FLOW_APPROVE_PASS_CONDITION),
        createCanvasEdgeWithCondition('else'),
      ]),
    ).toEqual({});
  });
});

describe('nodeHasApproveRule', () => {
  it('optParam JSON 带 approve 键的 C 节点识别为审批环节', () => {
    const node = {
      id: 'n-1',
      type: 'flowNode' as const,
      position: { x: 0, y: 0 },
      data: {
        nodeType: 'commonly' as const,
        properties: {
          optParam: JSON.stringify({ mode: 'form', approve: { mode: 'S', reject: 'end' } }),
        },
      },
    };
    expect(nodeHasApproveRule(node as never)).toBe(true);
    expect(
      nodeHasApproveRule({
        ...node,
        data: { ...node.data, properties: { optParam: '{"mode":"form"}' } },
      } as never),
    ).toBe(false);
    expect(nodeHasApproveRule(undefined)).toBe(false);
  });
});

describe('ApproveRule 序列化往返', () => {
  it('面板值 ↔ approve 键 JSON 往返一致', () => {
    const rule = parseApproveRuleValue({ mode: 'L', param: 'approverList', reject: 'toStart' });
    expect(rule).toEqual({
      mode: 'L',
      param: 'approverList',
      reject: 'toStart',
      maxChainLength: undefined,
    });
    const serialized = serializeApproveRuleValue(rule!);
    expect(parseApproveRuleValue(serialized)).toEqual(rule);
  });

  it('非法形态归 null（非审批节点）', () => {
    expect(parseApproveRuleValue(undefined)).toBeNull();
    expect(parseApproveRuleValue('S')).toBeNull();
    expect(parseApproveRuleValue({ mode: 'X' })).toBeNull();
    expect(parseApproveRuleValue([1, 2])).toBeNull();
  });

  it('前端轻量校验与后端发布校验对齐', () => {
    expect(validateApproveRuleValue({ mode: 'S', reject: 'end' })).toBeUndefined();
    expect(validateApproveRuleValue({ mode: 'W', reject: 'end', param: '0.67' })).toBeUndefined();
    expect(validateApproveRuleValue({ mode: 'W', reject: 'end', param: '3' })).toBeUndefined();
    expect(validateApproveRuleValue({ mode: 'W', reject: 'end', param: '1.5' })).toBeTruthy();
    expect(validateApproveRuleValue({ mode: 'W', reject: 'end' })).toBeTruthy();
    expect(validateApproveRuleValue({ mode: 'L', reject: 'end' })).toBeTruthy();
    expect(validateApproveRuleValue({ mode: 'F', reject: 'end' })).toBeTruthy();
  });
});
