import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Box } from 'lucide-react';
import { FLOW_GROUP_ENTRY_HANDLE_ID, buildFlowGroupExitHandleId } from '../flow-groups';
import type { FlowCanvasNode, FlowDocumentGroupExit } from '../types';
import { useFlowCanvasCallbacks } from './FlowCanvasContext';

function readNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function readExits(value: unknown): FlowDocumentGroupExit[] {
  return Array.isArray(value)
    ? value.filter((item): item is FlowDocumentGroupExit =>
        Boolean(item && typeof item === 'object'),
      )
    : [];
}

function resolveExitOffset(index: number, count: number): string {
  if (count <= 1) {
    return '50%';
  }
  const min = 18;
  const max = 82;
  return `${min + ((max - min) * index) / (count - 1)}%`;
}

export function FlowGroupNodeView({ id, data, selected }: NodeProps<FlowCanvasNode>) {
  const locale = useCurrentLocale();
  const { onSelectNode } = useFlowCanvasCallbacks();
  const width = readNumber(data.properties.width, 360);
  const height = readNumber(data.properties.height, 220);
  const name =
    typeof data.properties.name === 'string' && data.properties.name.trim()
      ? data.properties.name.trim()
      : data.label;
  const description =
    typeof data.properties.description === 'string' ? data.properties.description.trim() : '';
  const exits = readExits(data.properties.exits);
  const visuallySelected = selected || data.selectionState === 'selected';
  const handleNodeClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.shiftKey || event.ctrlKey || event.metaKey) {
      return;
    }
    onSelectNode?.(id);
  };

  return (
    <div
      className={`flow-group-node${visuallySelected ? ' flow-group-node--selected' : ''}`}
      style={{ width, height }}
      onClick={handleNodeClick}
    >
      {data.layout?.fixed ? (
        <span
          className="flow-group-node__layout-pin"
          title={workflowText('flowGroupNode.FlowGroupNodeView.title.areaAndMembersAreProtected')}
        >
          {workflowText('flowGroupNode.FlowGroupNodeView.fixedArea')}
        </span>
      ) : null}
      <Handle
        id={FLOW_GROUP_ENTRY_HANDLE_ID}
        type="target"
        position={Position.Top}
        className="flow-group-node__handle"
      />
      <div className="flow-group-node__header">
        <span className="flow-group-node__icon">
          <Box size={14} />
        </span>
        <span className="flow-group-node__name">{name}</span>
      </div>
      {description ? <div className="flow-group-node__desc">{description}</div> : null}
      {(exits.length > 0
        ? exits
        : [
            {
              id: 'exit-1',
              get name() {
                return workflowText('flowGroupNode.FlowGroupNodeView.name.exit1');
              },
            },
          ]
      ).map((exit, index, list) => (
        <Handle
          key={exit.id}
          id={buildFlowGroupExitHandleId(exit.id)}
          type="source"
          position={Position.Bottom}
          className="flow-group-node__handle flow-group-node__handle--exit"
          title={exit.name}
          style={{ left: resolveExitOffset(index, list.length) }}
        />
      ))}
    </div>
  );
}
