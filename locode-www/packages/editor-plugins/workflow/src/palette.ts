import { getFlowNodePresentation } from './node-presentation';
import { workflowText } from './i18n';
import type { PaletteAssetGroup } from '@shenbi/editor-ui';
import {
  FLOW_NODE_DEFINITIONS,
  FLOW_NODE_TYPES,
  type FlowNodeDefinition,
  type FlowNodeType,
} from './types';
import type {
  FlowApprovalMacroType,
  FlowDesignNodeType,
  FlowNodeDragPayload,
  FlowPaletteItemType,
} from './types';

export const FLOW_NODE_DRAG_MIME = 'application/x-shenbi-flow-node';
const SHARED_PALETTE_DRAG_MIME = 'application/x-shenbi-palette-item';

const FLOW_DESIGN_NODE_TYPES = ['group', 'stage'] as const satisfies FlowDesignNodeType[];
export const FLOW_APPROVAL_MACRO_MODES = {
  approveParallelMacro: 'S',
  approveSequentialMacro: 'L',
  approveDynamicMacro: 'F',
} as const satisfies Record<FlowApprovalMacroType, 'S' | 'L' | 'F'>;

export function isFlowApprovalMacroType(type: unknown): type is FlowApprovalMacroType {
  return typeof type === 'string' && Object.hasOwn(FLOW_APPROVAL_MACRO_MODES, type);
}

const FLOW_PALETTE_TYPE_SET = new Set<string>([
  ...FLOW_NODE_TYPES,
  ...FLOW_DESIGN_NODE_TYPES,
  ...Object.keys(FLOW_APPROVAL_MACRO_MODES),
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
    get label() {
      return workflowText('palette.FLOW_DESIGN_NODE_DEFINITIONS.label.group');
    },
    get description() {
      return workflowText(
        'palette.FLOW_DESIGN_NODE_DEFINITIONS.description.frontendGroupContainerThatCanHoldMultipleNodes',
      );
    },
    icon: 'PanelTop',
    color: '#64748b',
  },
  {
    type: 'stage',
    get label() {
      return workflowText('palette.FLOW_DESIGN_NODE_DEFINITIONS.label.stage');
    },
    get description() {
      return workflowText(
        'palette.FLOW_DESIGN_NODE_DEFINITIONS.description.stageLaneWhoseNodesAreAssignedToThe',
      );
    },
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

function buildApprovalMacroAssets(): PaletteAssetGroup['assets'] {
  return (Object.keys(FLOW_APPROVAL_MACRO_MODES) as FlowApprovalMacroType[]).map((type) => {
    const name = workflowText(`palette.approvalMacro.${type}.name`);
    const description = workflowText(`palette.approvalMacro.${type}.description`);
    return {
      id: type,
      type,
      name,
      description,
      icon: 'Stamp',
      color: '#7c2d92',
      extra: { nodeGroup: 'other' },
      sourceType: 'workflow-approve-macro',
      groupId: 'other',
      groupName: workflowText('palette.buildFlowPaletteAssets.name.other'),
      dragPayload: {
        kind: 'workflow-approve-macro',
        type,
        label: name,
        description,
        icon: 'Stamp',
        meta: { color: '#7c2d92' },
      },
      draggable: true,
      insertable: true,
      visibility: { sidebar: true, 'edge-insert': false },
    };
  });
}

export function buildFlowPaletteAssets(): PaletteAssetGroup[] {
  const groupConfigs = [
    {
      id: 'base',
      get name() {
        return workflowText('palette.groupConfigs.name.basicNodes');
      },
      group: 'base',
    },
    {
      id: 'route',
      get name() {
        return workflowText('palette.groupConfigs.name.routing');
      },
      group: 'route',
    },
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
        name: getFlowNodePresentation(definition).label,
        description: getFlowNodePresentation(definition).description,
        icon: FLOW_NODE_ICON_BY_TYPE[definition.type],
        color: definition.color,
        extra: {
          nodeGroup: definition.group,
        },
        sourceType: 'workflow-flow-node',
        groupId: groupConfig.id,
        groupName: groupConfig.name,
        dragPayload: buildFlowNodePayload(getFlowNodePresentation(definition)),
        draggable: true,
        insertable: true,
        visibility: {
          'edge-insert': definition.type !== 'start' && definition.type !== 'end',
        },
      })),
    })),
    {
      id: 'other',
      get name() {
        return workflowText('palette.buildFlowPaletteAssets.name.other');
      },
      assets: [
        ...buildApprovalMacroAssets(),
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
          get groupName() {
            return workflowText('palette.buildFlowPaletteAssets.assets.groupName.other');
          },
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
