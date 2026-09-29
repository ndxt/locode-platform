import { describe, expect, it } from 'vitest';
import {
  FLOW_APPROVE_PASS_CONDITION,
  buildApprovePassCondition,
  collectApproveExitCodeIssues,
  FLOW_APPROVE_REJECT_CONDITION,
  buildApproveEdgeDefaults,
  buildApproveMacroGraph,
  buildDefaultApproveRule,
  nodeHasApproveRule,
  parseApproveModeFromOptParam,
  switchApproveMacroStructure,
  type ApproveMacroIdFactory,
} from './flow-approve-macro';
import {
  parseApproveRuleValue,
  serializeApproveRuleValue,
  validateApproveRuleValue,
} from './approve-rule-value';
import type { FlowCanvasEdge, FlowCanvasNode } from './types';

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
      expect(graph.nodes).toHaveLength(3);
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
      expect(graph.edges).toHaveLength(2);
      expect(graph.edges[0]?.source).toBe(router.id);
      expect(graph.edges[0]?.target).toBe(approve.id);
      expect(graph.approveNodeId).toBe(approve.id);
      expect(graph.nodes[2]?.data.nodeType).toBe('branch');
      expect(graph.edges[1]).toMatchObject({ source: approve.id, target: graph.nodes[2]?.id });
      // C 在 G 下方（纵向布局）
      expect(approve.position.y).toBeGreaterThan(router.position.y);
    }
  });

  it('串行模式（L/F）生成审批 C 和结果分支，C 仅一条出线', () => {
    for (const mode of ['L', 'F'] as const) {
      const graph = buildApproveMacroGraph({
        mode,
        position: { x: 100, y: 100 },
        existingIds: new Set<string>(),
        idFactory: createSequentialIdFactory(),
      });
      expect(graph.nodes).toHaveLength(2);
      expect(graph.nodes[0]?.data.nodeType).toBe('commonly');
      expect(graph.edges).toHaveLength(1);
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

  it('布尔键往返不丢（dedup/allowBlankSubmit/opinionRequired，H1 同类防回归）', () => {
    // 非缺省值必须序列化写回（面板编辑不丢键）
    expect(
      serializeApproveRuleValue({
        mode: 'S',
        dedup: false,
        allowBlankSubmit: true,
        opinionRequired: true,
      }),
    ).toEqual({ mode: 'S', dedup: false, allowBlankSubmit: true, opinionRequired: true });
    // 显式缺省值省略不写（语义等价，保持 JSON 干净）
    expect(
      serializeApproveRuleValue({
        mode: 'S',
        dedup: true,
        allowBlankSubmit: false,
        opinionRequired: false,
      }),
    ).toEqual({ mode: 'S' });
    // 解析保留布尔键（非法类型归 undefined）
    const parsed = parseApproveRuleValue({
      mode: 'S',
      dedup: false,
      allowBlankSubmit: true,
      opinionRequired: 'yes',
    });
    expect(parsed?.dedup).toBe(false);
    expect(parsed?.allowBlankSubmit).toBe(true);
    expect(parsed?.opinionRequired).toBeUndefined();
  });
});

describe('buildApproveEdgeDefaults（出线条件预填）', () => {
  it('首条出线预填通过线条件', () => {
    expect(buildApproveEdgeDefaults([])).toEqual({});
    expect(buildApproveEdgeDefaults([], 'SIGN')).toEqual({
      transName: '审批通过',
      transCondition: "_approveResult_SIGN == 'agree'",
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

  it('E-4：带环节代码时预填 nodeCode 形式通过线（与下游消费同一写法）', () => {
    expect(buildApprovePassCondition('SIGN')).toBe("_approveResult_SIGN == 'agree'");
    expect(buildApprovePassCondition('')).toBe(FLOW_APPROVE_PASS_CONDITION);
    expect(buildApproveEdgeDefaults([], 'SIGN')).toEqual({
      transName: '审批通过',
      transCondition: "_approveResult_SIGN == 'agree'",
    });
    // nodeCode 形式也算已通过线 → 第二条预填 else
    expect(
      buildApproveEdgeDefaults([createCanvasEdgeWithCondition("_approveResult_SIGN == 'agree'")]),
    ).toEqual({ transName: '审批否决', transCondition: 'else' });
  });

  it('E-4：宏落点为审批节点分配唯一环节代码（发布校验强制 nodeCode）', () => {
    const graph = buildApproveMacroGraph({
      mode: 'S',
      position: { x: 0, y: 0 },
      existingIds: new Set(),
      existingNodeCodes: new Set(['APPROVE']),
    });
    const approveNode = graph.nodes.find((node) => node.id === graph.approveNodeId);
    expect(approveNode?.data.properties.nodeCode).toBe('APPROVE_2');
  });
});

describe('collectApproveExitCodeIssues（复审整改：环节代码改名漂移防护）', () => {
  const approveNode = (nodeCode: string) => ({
    id: 'n-approve',
    type: 'commonly' as const,
    x: 0,
    y: 0,
    properties: {
      nodeCode,
      nodeName: '部门会签',
      optParam: JSON.stringify({ approve: { mode: 'S', reject: 'route' } }),
    },
  });
  const docEdge = (startNodeId: string, transCondition: string) => ({
    id: `e-${startNodeId}`,
    type: 'flowEdge' as const,
    startNodeId,
    endNodeId: 'n-next',
    properties: { transCondition },
  });

  it('条件引用与当前环节代码一致 → 不报', () => {
    const issues = collectApproveExitCodeIssues({
      nodes: [approveNode('SIGN')],
      edges: [docEdge('n-approve', "_approveResult_SIGN == 'agree'"), docEdge('n-approve', 'else')],
    });
    expect(issues).toEqual([]);
  });

  it('改名漂移 → 报错且附建议修复文本', () => {
    const issues = collectApproveExitCodeIssues({
      nodes: [approveNode('SIGN')],
      edges: [docEdge('n-approve', "_approveResult_OLD == 'agree'")],
    });
    expect(issues).toHaveLength(1);
    expect(issues[0]!.approveNodeId).toBe('n-approve');
    expect(issues[0]!.message).toContain("_approveResult_SIGN == 'agree'");
  });

  it('裸名兼容写法与非审批节点不报', () => {
    const plain = {
      id: 'n-plain',
      type: 'commonly' as const,
      x: 0,
      y: 0,
      properties: { nodeCode: 'PLAIN' },
    };
    const issues = collectApproveExitCodeIssues({
      nodes: [approveNode('SIGN'), plain],
      edges: [
        docEdge('n-approve', "_approveResult == 'agree'"),
        docEdge('n-plain', "_approveResult_SIGN == 'agree'"),
      ],
    });
    expect(issues).toEqual([]);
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

describe('approve.urge 催办限次往返（H1）', () => {
  it('parse 保留合法 dailyLimit，serialize 写回 urge 键', () => {
    const rule = parseApproveRuleValue({
      mode: 'L',
      param: 'approverList',
      reject: 'route',
      urge: { dailyLimit: 2 },
    });
    expect(rule?.urge).toEqual({ dailyLimit: 2 });
    expect(serializeApproveRuleValue(rule!)).toEqual({
      mode: 'L',
      param: 'approverList',
      reject: 'route',
      urge: { dailyLimit: 2 },
    });
    // 往返一致
    expect(parseApproveRuleValue(serializeApproveRuleValue(rule!))).toEqual(rule);
  });

  it('非法 urge 归一丢弃（非对象忽略 / 负数/0/小数清空），不阻断面板其余修改', () => {
    // 非对象形态（字符串/数组）整个忽略
    for (const urge of ['2', [{ dailyLimit: 2 }]]) {
      const rule = parseApproveRuleValue({ mode: 'S', reject: 'end', urge });
      expect(rule?.urge).toBeUndefined();
      expect(serializeApproveRuleValue(rule!)).toEqual({ mode: 'S' });
    }
    // 对象形态但 dailyLimit 非正整数：归一清空
    for (const dailyLimit of [-1, 0, 1.5]) {
      const rule = parseApproveRuleValue({ mode: 'S', reject: 'end', urge: { dailyLimit } });
      expect(rule?.urge).toEqual({ dailyLimit: undefined });
      expect(serializeApproveRuleValue(rule!)).toEqual({ mode: 'S' });
    }
    // 数字字符串形态与后端 getInteger 同口径放行
    const numericString = parseApproveRuleValue({
      mode: 'S',
      reject: 'end',
      urge: { dailyLimit: '3' },
    });
    expect(numericString?.urge).toEqual({ dailyLimit: 3 });
  });

  it('非法 dailyLimit 面板轻量校验给出提示', () => {
    expect(
      validateApproveRuleValue({ mode: 'S', reject: 'end', urge: { dailyLimit: 1.5 } }),
    ).toBeTruthy();
    expect(
      validateApproveRuleValue({ mode: 'S', reject: 'end', urge: { dailyLimit: 2 } }),
    ).toBeUndefined();
  });
});

/** 构造画布节点（结构联动测试用） */
function createCanvasNode(
  id: string,
  nodeType: FlowCanvasNode['data']['nodeType'],
  properties: Record<string, unknown>,
  position = { x: 100, y: 100 },
): FlowCanvasNode {
  return {
    id,
    type: 'flowNode',
    position,
    data: { nodeType, label: id, properties },
  } as FlowCanvasNode;
}

function createCanvasEdge(id: string, source: string, target: string): FlowCanvasEdge {
  return { id, type: 'flowEdge', source, target } as FlowCanvasEdge;
}

describe('switchApproveMacroStructure 模式切换联动（M4）', () => {
  const approveOptParam = (mode: string) =>
    JSON.stringify({ mode: 'form', approve: { mode, reject: 'end' } });

  it('S→L 删除包裹 G：外部入边重连到 C，G→C 内部线与 G 节点移除', () => {
    const nodes = [
      createCanvasNode('node-start', 'start', {}),
      createCanvasNode('node-g', 'instance', { multiInstType: 'U' }),
      createCanvasNode('node-c', 'commonly', { optParam: approveOptParam('S') }),
      createCanvasNode('node-end', 'end', {}),
    ];
    const edges = [
      createCanvasEdge('edge-in', 'node-start', 'node-g'),
      createCanvasEdge('edge-inner', 'node-g', 'node-c'),
      createCanvasEdge('edge-out', 'node-c', 'node-end'),
    ];
    const result = switchApproveMacroStructure({
      nodes,
      edges,
      approveNodeId: 'node-c',
      nextMode: 'L',
    });
    expect(result).not.toBeNull();
    expect(result!.nodes.map((node) => node.id)).toEqual(['node-start', 'node-c', 'node-end']);
    // 外部入边重连到 C，G→C 内部线删除，C 自身出线保留
    expect(result!.edges).toEqual([
      createCanvasEdge('edge-in', 'node-start', 'node-c'),
      createCanvasEdge('edge-out', 'node-c', 'node-end'),
    ]);
  });

  it('L→S 插入 G：C 入边改连 G，加 G→C 内部线，G 带 multiInstType=U', () => {
    const nodes = [
      createCanvasNode('node-start', 'start', {}),
      createCanvasNode('node-c', 'commonly', { optParam: approveOptParam('L') }),
      createCanvasNode('node-end', 'end', {}),
    ];
    const edges = [
      createCanvasEdge('edge-in', 'node-start', 'node-c'),
      createCanvasEdge('edge-out', 'node-c', 'node-end'),
    ];
    const result = switchApproveMacroStructure({
      nodes,
      edges,
      approveNodeId: 'node-c',
      nextMode: 'S',
      idFactory: {
        nodeId: (prefix) => `${prefix}-new`,
        edgeId: () => 'edge-new',
      },
    });
    expect(result).not.toBeNull();
    const router = result!.nodes.find((node) => node.id === 'instance-new');
    expect(router?.data.nodeType).toBe('instance');
    expect(router?.data.properties.multiInstType).toBe('U');
    // C 的原入边改连 G，G→C 内部线追加，其余边不动（内部线为宏连线，带缺省流转属性）
    expect(result!.edges.map((edge) => [edge.id, edge.source, edge.target])).toEqual([
      ['edge-in', 'node-start', 'instance-new'],
      ['edge-out', 'node-c', 'node-end'],
      ['edge-new', 'instance-new', 'node-c'],
    ]);
    // G 在 C 上方（纵向布局缺省偏移）
    const approve = result!.nodes.find((node) => node.id === 'node-c');
    expect(router!.position.y).toBe(approve!.position.y - 110);
  });

  it('同族切换（S→W、L→F）不动图结构', () => {
    const parallelNodes = [
      createCanvasNode('node-g', 'instance', { multiInstType: 'U' }),
      createCanvasNode('node-c', 'commonly', { optParam: approveOptParam('S') }),
    ];
    const parallelEdges = [createCanvasEdge('edge-inner', 'node-g', 'node-c')];
    expect(
      switchApproveMacroStructure({
        nodes: parallelNodes,
        edges: parallelEdges,
        approveNodeId: 'node-c',
        nextMode: 'W',
      }),
    ).toBeNull();

    const serialNodes = [
      createCanvasNode('node-c', 'commonly', { optParam: approveOptParam('L') }),
    ];
    expect(
      switchApproveMacroStructure({
        nodes: serialNodes,
        edges: [],
        approveNodeId: 'node-c',
        nextMode: 'F',
      }),
    ).toBeNull();
  });

  it('optParam JSON 解析审批模式（坏 JSON / 无 approve 键返回 undefined）', () => {
    expect(parseApproveModeFromOptParam(approveOptParam('W'))).toBe('W');
    expect(parseApproveModeFromOptParam('{"mode":"form"}')).toBeUndefined();
    expect(parseApproveModeFromOptParam('not-json')).toBeUndefined();
    expect(parseApproveModeFromOptParam(undefined)).toBeUndefined();
  });
});
