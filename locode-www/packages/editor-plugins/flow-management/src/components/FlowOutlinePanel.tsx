import React, { useMemo } from 'react';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { CircleAlert, GitCommitHorizontal } from 'lucide-react';
import { usePublishedFlowDocument, usePublishedFlowSelection } from '../flow-store';
import { FLOW_NODE_DEFINITION_BY_TYPE } from '../types';

export function FlowOutlinePanel({ context }: { context: SidebarTabRenderContext }) {
  const fileId = context.file?.id;
  const document = usePublishedFlowDocument(fileId);
  const selection = usePublishedFlowSelection(fileId);
  const connectedNodeIds = useMemo(() => {
    const ids = new Set<string>();
    for (const edge of document?.edges ?? []) {
      ids.add(edge.sourceNodeId);
      ids.add(edge.targetNodeId);
    }
    return ids;
  }, [document?.edges]);

  if (!document) {
    return <div className="flow-outline flow-outline--empty">打开流程文件后显示节点大纲</div>;
  }

  return (
    <div className="flow-outline">
      <div className="flow-outline__header">
        <GitCommitHorizontal size={14} />
        <span>{document.attrs.flowName || document.name}</span>
      </div>
      <div className="flow-outline__list">
        {document.nodes.map((node) => {
          const definition = FLOW_NODE_DEFINITION_BY_TYPE[node.type];
          const label =
            typeof node.properties.nodeName === 'string' && node.properties.nodeName.trim()
              ? node.properties.nodeName
              : definition.label;
          const isSelected = selection.kind === 'node' && selection.id === node.id;
          const isOrphan =
            node.type !== 'start' && node.type !== 'end' && !connectedNodeIds.has(node.id);
          return (
            <div
              key={node.id}
              className={`flow-outline__item${isSelected ? ' flow-outline__item--selected' : ''}`}
            >
              <span className="flow-outline__dot" style={{ backgroundColor: definition.color }} />
              <span className="flow-outline__label">{label}</span>
              <span className="flow-outline__type">{definition.label}</span>
              {isOrphan ? <CircleAlert className="flow-outline__warning" size={13} /> : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
