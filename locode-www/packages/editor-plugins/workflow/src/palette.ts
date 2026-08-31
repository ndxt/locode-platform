import type { PaletteAssetGroup } from '@shenbi/editor-ui';
import {
  FLOW_NODE_DEFINITIONS,
  FLOW_NODE_TYPES,
  type FlowNodeDefinition,
  type FlowNodeType,
} from './types';
import type { FlowDesignNodeType, FlowNodeDragPayload, FlowPaletteItemType } from './types';

export const FLOW_NODE_DRAG_MIME = 'application/x-shenbi-flow-node';
const SHARED_PALETTE_DRAG_MIME = 'application/x-shenbi-palette-item';

const FLOW_DESIGN_NODE_TYPES = ['group', 'stage'] as const satisfies FlowDesignNodeType[];
const FLOW_PALETTE_TYPE_SET = new Set<string>([
  ...FLOW_NODE_TYPES,
  ...FLOW_DESIGN_NODE_TYPES,
  'approveMacro',
]);

const FLOW_NODE_ICON_BY_TYPE: Record<FlowNodeType, string> = {
  start: 'Play',
  commonly: 'UserRoundCheck',
  auto: 'Bot',
  child: 'Milestone',
  synchro: 'TimerReset',
  end: 'Circle',
  branch: 'GitBranch',
  parallel: 'Split',
  instance: 'Repeat2',
  converge: 'GitMerge',
  youli: 'Route',
};

const FLOW_DESIGN_NODE_DEFINITIONS: Array<{
  type: FlowDesignNodeType;
  label: string;
  description: string;
  icon: string;
  color: string;
}> = [
  {
    type: 'group',
    label: 'Group 分组',
    description: '前端分组容器，可包含多个节点并配置统一入口和多个出口。',
    icon: 'PanelTop',
    color: '#64748b',
  },
  {
    type: 'stage',
    label: 'Stage 阶段',
    description: '纵向阶段泳道，拖入的节点会写入对应流程阶段。',
    icon: 'Columns3',
    color: '#2563eb',
  },
];

function isFlowPaletteItemType(type: unknown): type is FlowPaletteItemType {
  return typeof type === 'string' && FLOW_PALETTE_TYPE_SET.has(type);
}

function buildFlowNodePayload(
  definition:
    | FlowNodeDefinition
    | {
        type: FlowDesignNodeType;
        label: string;
        description: string;
        icon: string;
        color: string;
      },
): FlowNodeDragPayload {
  return {
    kind: 'workflow-flow-node',
    type: definition.type,
    label: definition.label,
    description: definition.description,
    icon: 'icon' in definition ? definition.icon : FLOW_NODE_ICON_BY_TYPE[definition.type],
    meta: {
      color: definition.color,
    },
  };
}

/** 审批环节宏（A3-1）：一个面板替代 G+C+双出线的手工组合，落画布时展开 */
const FLOW_APPROVE_MACRO_ASSET = {
  id: 'approveMacro',
  type: 'approveMacro',
  name: '审批环节(宏)',
  description:
    '业务语义配置审批：会签/或签/票决（并行展开）或逐层/自由链（串行），出口自动预填通过/否决条件。',
  icon: 'Stamp',
  color: '#7c2d92',
  extra: {
    nodeGroup: 'other',
  },
  sourceType: 'workflow-approve-macro',
  groupId: 'other',
  groupName: '其他',
  dragPayload: {
    kind: 'workflow-approve-macro',
    type: 'approveMacro',
    label: '审批环节(宏)',
    description: '审批环节宏：拖入后展开为审批节点组合',
    icon: 'Stamp',
    meta: { color: '#7c2d92' },
  },
  draggable: true,
  // insertable 与兄弟资产一致置 true：侧栏未接 onInsert（所有资产点击均无效），
  // false 会被 PalettePanel 渲染成禁用灰（opacity-45 grayscale），那是给"已存在的
  // 开始节点"类真禁用项的样式；edge-insert 菜单由 visibility 控制（宏不出现）
  insertable: true,
} as const;

export function buildFlowPaletteAssets(): PaletteAssetGroup[] {
  const groupConfigs = [
    { id: 'base', name: '基础节点', group: 'base' },
    { id: 'route', name: '路由', group: 'route' },
  ] as const;

  return [
    ...groupConfigs.map((groupConfig) => ({
      id: groupConfig.id,
      name: groupConfig.name,
      assets: FLOW_NODE_DEFINITIONS.filter(
        (definition) => definition.group === groupConfig.group,
      ).map((definition) => ({
        id: definition.type,
        type: definition.type,
        name: definition.label,
        description: definition.description,
        icon: FLOW_NODE_ICON_BY_TYPE[definition.type],
        color: definition.color,
        extra: {
          nodeGroup: definition.group,
        },
        sourceType: 'workflow-flow-node',
        groupId: groupConfig.id,
        groupName: groupConfig.name,
        dragPayload: buildFlowNodePayload(definition),
        draggable: true,
        insertable: true,
        visibility: {
          'edge-insert': definition.type !== 'start' && definition.type !== 'end',
        },
      })),
    })),
    {
      id: 'other',
      name: '其他',
      // 审批环节(宏) 固定在"其他"组第一位（2026-08-31 起取消独立"审批"类别）
      assets: [
        FLOW_APPROVE_MACRO_ASSET,
        ...FLOW_DESIGN_NODE_DEFINITIONS.map((definition) => ({
          id: definition.type,
          type: definition.type,
          name: definition.label,
          description: definition.description,
          icon: definition.icon,
          color: definition.color,
          extra: {
            nodeGroup: 'other',
          },
          sourceType: 'workflow-flow-node',
          groupId: 'other',
          groupName: '其他',
          dragPayload: buildFlowNodePayload(definition),
          draggable: true,
          insertable: true,
          visibility: {
            sidebar: true,
          },
        })),
      ],
    },
  ];
}

function readLegacyFlowNodeDragPayload(
  dataTransfer: DataTransfer,
): FlowPaletteItemType | undefined {
  const rawPayload = dataTransfer.getData(FLOW_NODE_DRAG_MIME);
  if (!rawPayload) {
    return undefined;
  }
  try {
    const payload = JSON.parse(rawPayload) as Partial<FlowNodeDragPayload>;
    if (
      (payload.kind === 'workflow-flow-node' || payload.kind === 'workflow-approve-macro') &&
      isFlowPaletteItemType(payload.type)
    ) {
      return payload.type;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function readSharedFlowNodeDragPayload(
  dataTransfer: DataTransfer,
): FlowPaletteItemType | undefined {
  const rawPayload = dataTransfer.getData(SHARED_PALETTE_DRAG_MIME);
  if (!rawPayload) {
    return undefined;
  }
  try {
    const payload = JSON.parse(rawPayload) as Partial<FlowNodeDragPayload>;
    if (
      (payload.kind === 'workflow-flow-node' || payload.kind === 'workflow-approve-macro') &&
      isFlowPaletteItemType(payload.type)
    ) {
      return payload.type;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export function hasFlowNodeDragPayload(dataTransfer: DataTransfer | null): boolean {
  return Boolean(
    dataTransfer?.types.includes(SHARED_PALETTE_DRAG_MIME) ||
    dataTransfer?.types.includes(FLOW_NODE_DRAG_MIME),
  );
}

export function readFlowNodeDragPayload(
  dataTransfer: DataTransfer | null,
): FlowPaletteItemType | undefined {
  if (!dataTransfer) {
    return undefined;
  }
  return readSharedFlowNodeDragPayload(dataTransfer) ?? readLegacyFlowNodeDragPayload(dataTransfer);
}
