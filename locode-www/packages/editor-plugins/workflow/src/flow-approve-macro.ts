import { workflowText } from './i18n';
import { MarkerType } from '@xyflow/react';
import type { Edge } from '@xyflow/react';
import { DEFAULT_FLOW_EDGE_PROPERTIES, createFlowCanvasNode } from './flow-document';
import type { FlowCanvasNode, FlowCanvasEdge, FlowDocumentSchema } from './types';

/**
 * 审批环节宏（A3-1，workflow-approve-mode-plan §4.5）：
 * "审批环节"对配置者像一个节点，落画布时展开为真实节点组合——
 * 并行模式（S 会签/O 或签/W 票决）生成 G(多实例 U) → C(带 approve) → 结果分支；
 * 逐层（L）/自由链（F）生成 C → 结果分支。宏出口不生成汇聚节点（§4.3 声明式收敛），
 * C 只连结果分支，从结果分支连出的前两条流转线预填通过/否决条件。
 */

/** 审批规则模式（与后端 ApproveRule.MODE_* 对齐） */
export type ApproveMacroMode = 'S' | 'O' | 'W' | 'L' | 'F';

/**
 * 审批通过线流转条件（§4.3 出口选择）。增强批 E-4 起默认用 nodeCode 形式
 * （`_approveResult_<环节代码> == 'agree'`）——与下游消费同一写法，避免配置者
 * 把出口线上的裸名表达式复制到下游路由后静默失效（裸名只在收敛钩子内可求值）；
 * 裸名形式保留兼容（引擎钩子内两种写法均可求值）。
 */
export function buildApprovePassCondition(nodeCode?: string): string {
  const code = typeof nodeCode === 'string' ? nodeCode.trim() : '';
  return code ? `_approveResult_${code} == 'agree'` : FLOW_APPROVE_PASS_CONDITION;
}

/** 裸名通过线条件（无 nodeCode 的旧文档/兜底；引擎兼容） */
export const FLOW_APPROVE_PASS_CONDITION = "_approveResult == 'agree'";

/** 通过线条件识别（裸名或 nodeCode 形式均算已通过线） */
const APPROVE_PASS_CONDITION_PATTERN = /^_approveResult(_[A-Za-z0-9_]+)?\s*==\s*'agree'$/;

/** 出线条件里引用的 _approveResult_<环节代码> 提取（识别后缀代码） */
const APPROVE_RESULT_REF_PATTERN = /_approveResult_([A-Za-z0-9_]+)/g;
/** 审批否决线流转条件（else 兜底） */
export const FLOW_APPROVE_REJECT_CONDITION = 'else';

/** 并行模式（S/O/W）生成 G 多实例；串行模式（L/F）单 C */
export function isParallelApproveMode(mode: ApproveMacroMode): boolean {
  return mode === 'S' || mode === 'O' || mode === 'W';
}

/** 宏落点组合产物：节点 + 内部连线（可选 G→C→结果分支）；分支出线预填条件 */
export interface ApproveMacroGraph {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  /** 审批 C 节点（选中定位用） */
  approveNodeId: string;
}

interface ApproveMacroIdFactory {
  nodeId(prefix: string): string;
  edgeId(): string;
}

/** 生产环境随机短 id（与画布 createShortId 同风格）；测试注入确定性序列 */
function createRandomIdFactory(existingIds: Set<string>): ApproveMacroIdFactory {
  const shortId = (prefix: string): string => {
    for (let index = 0; index < 100; index += 1) {
      const suffix = Math.floor(Math.random() * 2176782336)
        .toString(36)
        .padStart(6, '0');
      const id = `${prefix}-${suffix}`;
      if (!existingIds.has(id)) {
        existingIds.add(id);
        return id;
      }
    }
    return `${prefix}-${Date.now().toString(36)}`;
  };
  return {
    nodeId: (prefix: string) => shortId(prefix),
    edgeId: () => shortId('edge'),
  };
}

/** 宏缺省审批规则（面板可改；W/L/F 需要参数） */
export function buildDefaultApproveRule(mode: ApproveMacroMode): {
  mode: ApproveMacroMode;
  reject: string;
  param?: string;
} {
  const rule: { mode: ApproveMacroMode; reject: string; param?: string } = {
    mode,
    reject: 'end',
  };
  if (mode === 'W') {
    rule.param = '2';
  }
  if (mode === 'L') {
    rule.param = 'approverList';
  }
  return rule;
}

/** 生成审批环节宏组合 */
export function buildApproveMacroGraph(args: {
  mode: ApproveMacroMode;
  position: { x: number; y: number };
  existingIds: Set<string>;
  /** 文档中已有的环节代码集合（E-4：审批节点 nodeCode 唯一分配；发布校验强制必填） */
  existingNodeCodes?: Set<string> | undefined;
  idFactory?: ApproveMacroIdFactory | undefined;
}): ApproveMacroGraph {
  const { mode, position } = args;
  const idFactory = args.idFactory ?? createRandomIdFactory(args.existingIds);
  const approveRule = buildDefaultApproveRule(mode);

  const approveOptParam = JSON.stringify({
    mode: 'form',
    approve: approveRule,
  });
  // E-4：审批节点必须有 nodeCode（结论变量 _approveResult_<nodeCode> 依赖它，
  // 后端发布校验强制）——宏落点直接分配唯一环节代码
  const approveNodeCode = uniqueApproveNodeCode(args.existingNodeCodes);

  if (!isParallelApproveMode(mode)) {
    // L/F：单个审批 C 节点（串行重开内核，§4.4）
    const approveNodeId = idFactory.nodeId('commonly');
    const approveNode = createFlowCanvasNode({
      id: approveNodeId,
      type: 'commonly',
      position: { x: Math.round(position.x), y: Math.round(position.y) },
      properties: {
        optParam: approveOptParam,
        nodeName: '审批环节',
        nodeCode: approveNodeCode,
      },
    });
    return withResultBranch({ nodes: [approveNode], edges: [], approveNodeId }, idFactory);
  }

  // S/O/W：G(多实例 U) + C(带 approve) 组合——G 按审批人逐人展开后续 C
  const routerNodeId = idFactory.nodeId('instance');
  const approveNodeId = idFactory.nodeId('commonly');
  const routerNode = createFlowCanvasNode({
    id: routerNodeId,
    type: 'instance',
    position: { x: Math.round(position.x), y: Math.round(position.y) },
    properties: {
      multiInstType: 'U',
      nodeName: '审批人展开',
    },
  });
  const approveNode = createFlowCanvasNode({
    id: approveNodeId,
    type: 'commonly',
    position: { x: Math.round(position.x), y: Math.round(position.y + 110) },
    properties: {
      optParam: approveOptParam,
      nodeName: '审批环节',
      nodeCode: approveNodeCode,
    },
  });
  const routerToApproveEdge = buildMacroEdge(idFactory.edgeId(), routerNodeId, approveNodeId);
  return withResultBranch(
    {
      nodes: [routerNode, approveNode],
      edges: [routerToApproveEdge],
      approveNodeId,
    },
    idFactory,
  );
}

/** 审批 C 的唯一出口通向结果分支，保留审批节点编号作为条件变量来源。 */
function withResultBranch(
  graph: ApproveMacroGraph,
  factory: ApproveMacroIdFactory,
): ApproveMacroGraph {
  const approve = graph.nodes.find((node) => node.id === graph.approveNodeId)!;
  const branch = createFlowCanvasNode({
    id: factory.nodeId('branch'),
    type: 'branch',
    position: { x: approve.position.x + 52, y: approve.position.y + 110 },
    properties: { nodeName: '审批结果', nodeCode: `${approve.data.properties.nodeCode}_RESULT` },
  });
  return {
    ...graph,
    nodes: [...graph.nodes, branch],
    edges: [...graph.edges, buildMacroEdge(factory.edgeId(), approve.id, branch.id)],
  };
}

/** 仅直接承接一个审批节点的结果分支能推导审批条件，其他路由由用户配置。 */
export function getApproveResultSource(
  node: FlowCanvasNode | undefined,
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
): FlowCanvasNode | undefined {
  if (node?.data.nodeType !== 'branch') return undefined;
  const incoming = edges.filter((edge) => edge.target === node.id);
  if (incoming.length !== 1) return undefined;
  const source = nodes.find((item) => item.id === incoming[0]!.source);
  return nodeHasApproveRule(source) ? source : undefined;
}

/**
 * 审批节点环节代码唯一分配（E-4）：基名 APPROVE，冲突时追加序号。
 * 后端发布校验强制审批节点必须有 nodeCode（_approveResult_<nodeCode> 依赖）。
 */
function uniqueApproveNodeCode(existingNodeCodes?: Set<string>): string {
  const base = 'APPROVE';
  if (!existingNodeCodes || !existingNodeCodes.has(base)) {
    return base;
  }
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${base}_${index}`;
    if (!existingNodeCodes.has(candidate)) {
      return candidate;
    }
  }
  return `${base}_${Date.now().toString(36)}`;
}

/** 宏内部连线（G→C，无条件；缺省属性与画布连线共用 DEFAULT_FLOW_EDGE_PROPERTIES） */
function buildMacroEdge(edgeId: string, source: string, target: string): FlowCanvasEdge {
  return {
    id: edgeId,
    type: 'flowEdge',
    source,
    target,
    markerEnd: { type: MarkerType.ArrowClosed },
    data: {
      properties: {
        ...DEFAULT_FLOW_EDGE_PROPERTIES,
      },
    },
  } as FlowCanvasEdge;
}

/**
 * 从审批结果分支连出线时的条件预填（§4.3 出口选择机制）：
 * 第 1 条出线 = 通过线（增强批 E-4 起 `_approveResult_<环节代码> == 'agree'`，
 * 与下游消费同一写法）；已有通过线时第 2 条 = 否决线（else）；
 * 已有否决线（或用户已手填条件）不再预填——线条件可读可改，不隐藏通用能力。
 */
export function buildApproveEdgeDefaults(
  existingSourceEdges: Array<Edge<{ properties: Record<string, unknown> }>>,
  nodeCode?: string,
): Record<string, unknown> {
  const conditions = existingSourceEdges.map((edge) =>
    String(edge.data?.properties?.transCondition ?? '').trim(),
  );
  const hasPass = conditions.some((condition) => APPROVE_PASS_CONDITION_PATTERN.test(condition));
  const hasElse = conditions.some((condition) => condition === 'else');
  if (hasElse) {
    return {};
  }
  if (hasPass) {
    // 已有通过线、尚无否决线 → 第 2 条预填 else
    return { transName: '审批否决', transCondition: FLOW_APPROVE_REJECT_CONDITION };
  }
  if (conditions.length === 0 && nodeCode?.trim()) {
    return { transName: '审批通过', transCondition: buildApprovePassCondition(nodeCode) };
  }
  // 用户已手填自定义条件——不覆盖通用能力
  return {};
}

/** 节点 optParam 是否带 approve 键（审批环节判定，出线预填/面板显示共用） */
export function nodeHasApproveRule(node: FlowCanvasNode | undefined): boolean {
  const raw = node?.data?.properties?.optParam;
  if (typeof raw !== 'string' || !raw.trim().startsWith('{')) {
    return false;
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Boolean(parsed.approve && typeof parsed.approve === 'object');
  } catch {
    return false;
  }
}

/** 从节点 optParam JSON 解析审批模式（非 JSON / 无 approve 键 / 非法 mode 返回 undefined） */
export function parseApproveModeFromOptParam(optParam: unknown): ApproveMacroMode | undefined {
  if (typeof optParam !== 'string' || !optParam.trim().startsWith('{')) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(optParam) as Record<string, unknown>;
    const approve = parsed.approve as Record<string, unknown> | undefined;
    const mode = approve?.mode;
    return mode === 'S' || mode === 'O' || mode === 'W' || mode === 'L' || mode === 'F'
      ? mode
      : undefined;
  } catch {
    return undefined;
  }
}

/** 审批 C 是否被 G 包裹的判定口径：存在入边起点为 multiInstType=U 的 instance 节点 */
function findWrappingRouterId(
  nodes: FlowCanvasNode[],
  edges: FlowCanvasEdge[],
  approveNodeId: string,
): string | undefined {
  for (const edge of edges) {
    if (edge.target !== approveNodeId) {
      continue;
    }
    const source = nodes.find((node) => node.id === edge.source);
    if (source?.data.nodeType === 'instance' && source.data.properties.multiInstType === 'U') {
      return source.id;
    }
  }
  return undefined;
}

/** 审批模式切换的图结构联动产物（M4）：结构无变化时上游不取用 */
export interface ApproveMacroStructureSwitch {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
}

/**
 * 审批模式切换的图结构联动（M4）：宏落点按语义族展开（{S,O,W}→G(U)+C、{L,F}→单 C），
 * 面板把 approve.mode 切过语义族时图结构须同步——
 * 并行→串行：删除包裹该 C 的 instance(U) 节点，G 的外部入边重连到 C，删 G 的出线；
 * 串行→并行：C 前插入 instance(U) 节点（缺省 unitExp/roleType 留待面板补全），
 * 原 C 入边改连 G，加 G→C 内部线。
 * 以图结构现状为准（与 mode 是否恰好匹配无关）：结构已符合目标语义族时返回 null。
 */
export function switchApproveMacroStructure(args: {
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
  approveNodeId: string;
  nextMode: ApproveMacroMode;
  /** 水平泳道布局时 G 插在 C 左侧，纵向布局时插在 C 上方（与宏落点同偏移风格） */
  horizontalLayout?: boolean | undefined;
  idFactory?: ApproveMacroIdFactory | undefined;
}): ApproveMacroStructureSwitch | null {
  const approveNode = args.nodes.find((node) => node.id === args.approveNodeId);
  if (!approveNode || approveNode.data.nodeType !== 'commonly') {
    return null;
  }
  const routerId = findWrappingRouterId(args.nodes, args.edges, args.approveNodeId);
  const needRouter = isParallelApproveMode(args.nextMode);
  if (needRouter === Boolean(routerId)) {
    // 目标语义族与当前结构一致（同族切换 / 结构已匹配），不动结构
    return null;
  }

  if (routerId) {
    // 并行→串行：拆 G——入边重连到 C、出线改由 C 发出（自环防御丢弃）、删 G 节点
    const nextEdges = args.edges
      .filter((edge) => !(edge.source === routerId && edge.target === args.approveNodeId))
      .map((edge) => ({
        ...edge,
        ...(edge.target === routerId ? { target: args.approveNodeId } : {}),
        ...(edge.source === routerId ? { source: args.approveNodeId } : {}),
      }))
      .filter((edge) => edge.source !== edge.target);
    return {
      nodes: args.nodes.filter((node) => node.id !== routerId),
      edges: nextEdges,
    };
  }

  // 串行→并行：插 G（复用宏节点构造，缺省 unitExp/roleType 留待用户补）
  const idFactory =
    args.idFactory ?? createRandomIdFactory(new Set(args.nodes.map((node) => node.id)));
  const routerNodeId = idFactory.nodeId('instance');
  const routerPosition = args.horizontalLayout
    ? { x: approveNode.position.x - 160, y: approveNode.position.y }
    : { x: approveNode.position.x, y: approveNode.position.y - 110 };
  const approveStageCode = approveNode.data.properties.stageCode;
  const routerNode = createFlowCanvasNode({
    id: routerNodeId,
    type: 'instance',
    position: { x: Math.round(routerPosition.x), y: Math.round(routerPosition.y) },
    properties: {
      multiInstType: 'U',
      nodeName: '审批人展开',
      // 阶段归属跟随审批 C，避免联动后节点掉出泳道
      ...(typeof approveStageCode === 'string' && approveStageCode.trim()
        ? { stageCode: approveStageCode }
        : {}),
    },
  });
  const nextEdges = [
    ...args.edges.map((edge) =>
      edge.target === args.approveNodeId ? { ...edge, target: routerNodeId } : edge,
    ),
    buildMacroEdge(idFactory.edgeId(), routerNodeId, args.approveNodeId),
  ];
  return { nodes: [...args.nodes, routerNode], edges: nextEdges };
}

/** 审批环节代码引用漂移问题（校验用） */
export interface ApproveExitCodeIssue {
  approveNodeId: string;
  edgeId?: string | undefined;
  message: string;
}

/**
 * 审批环节代码引用漂移检查（复审整改 2026-08-31，E-4 配套防护）：
 * 审批节点出线条件引用 `_approveResult_<X>` 时，X 必须等于该节点当前 nodeCode——
 * 改名后旧代码静默失效且 PASS 会落到 else 否决线（错路由比报错更糟）。
 * 报错信息直接给出可采用的新条件文本。裸名 `_approveResult`（无后缀）为兼容
 * 写法不报；nodeCode 缺失由必填规则另行报错（后端发布校验同名规则）。
 */
export function collectApproveExitCodeIssues(
  document: Pick<FlowDocumentSchema, 'nodes' | 'edges'>,
): ApproveExitCodeIssue[] {
  const issues: ApproveExitCodeIssue[] = [];
  for (const node of document.nodes) {
    if (node.type !== 'commonly') {
      continue;
    }
    if (parseApproveModeFromOptParam(node.properties?.optParam) === undefined) {
      continue;
    }
    const nodeCode = String(node.properties?.nodeCode ?? '').trim();
    if (!nodeCode) {
      continue;
    }
    const exits = document.edges.filter((edge) => edge.startNodeId === node.id);
    const next =
      exits.length === 1
        ? document.nodes.find((item) => item.id === exits[0]!.endNodeId)
        : undefined;
    for (const edge of document.edges) {
      if (
        edge.startNodeId !== node.id &&
        !(next?.type === 'branch' && edge.startNodeId === next.id)
      ) {
        continue;
      }
      const condition = String(edge.properties?.transCondition ?? '').trim();
      if (!condition) {
        continue;
      }
      for (const match of condition.matchAll(APPROVE_RESULT_REF_PATTERN)) {
        const ref = match[1];
        if (ref !== undefined && ref !== nodeCode) {
          const nodeName = String(node.properties?.nodeName ?? node.id);
          issues.push({
            approveNodeId: node.id,
            edgeId: edge.id,
            message:
              workflowText('flow-approve-macro.approvalReferencePrefix', {
                name: nodeName,
                reference: ref,
              }) +
              workflowText('flow-approve-macro.approvalReferenceSuffix', {
                code: nodeCode,
                expectedCode: nodeCode,
              }),
          });
          break; // 每条线只报一次
        }
      }
    }
  }
  return issues;
}
