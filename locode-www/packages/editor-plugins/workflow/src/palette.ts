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
const FLOW_PALETTE_TYPE_SET = new Set<string>([...FLOW_NODE_TYPES, ...FLOW_DESIGN_NODE_TYPES]);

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
      assets: FLOW_DESIGN_NODE_DEFINITIONS.map((definition) => ({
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
    if (payload.kind === 'workflow-flow-node' && isFlowPaletteItemType(payload.type)) {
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
    if (payload.kind === 'workflow-flow-node' && isFlowPaletteItemType(payload.type)) {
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
