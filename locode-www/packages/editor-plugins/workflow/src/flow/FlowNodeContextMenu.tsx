import { getFlowNodePresentation } from '../node-presentation';
import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import { useEffect, useRef } from 'react';
import { ArrowLeftRight, Copy, Trash2, Pin, PinOff, WandSparkles } from 'lucide-react';
import { FLOW_NODE_DEFINITION_BY_TYPE, type FlowCanvasNodeType } from '../types';
import type { FlowNodeContextMenuProps, FlowNodeMenuAction } from '../types';

function getNodeDescription(nodeType: FlowCanvasNodeType): string {
  if (nodeType === 'group')
    return workflowText(
      'flowNodeContextMenu.getNodeDescription.aFixedAreaProtectsItsBoundaryAndAll',
    );
  const definition = FLOW_NODE_DEFINITION_BY_TYPE[nodeType];
  if (nodeType === 'start') {
    return workflowText('flowNodeContextMenu.getNodeDescription.theWorkflowStartsFromThisNode');
  }
  if (nodeType === 'end') {
    return workflowText(
      'flowNodeContextMenu.getNodeDescription.theWorkflowEndsWhenItReachesThisNode',
    );
  }
  return workflowText('flowNodeContextMenu.executeNode', {
    type: getFlowNodePresentation(definition).label,
  });
}

export function FlowNodeContextMenu({
  nodeId,
  nodeType,
  selectedNodeIds,
  position,
  readOnly,
  fixed,
  onAction,
  onClose,
}: FlowNodeContextMenuProps) {
  const locale = useCurrentLocale();
  const menuRef = useRef<HTMLDivElement>(null);
  const isStartNode = nodeType === 'start';
  const selectedNodeCount = selectedNodeIds?.length ?? 0;
  const isMultiSelection = selectedNodeCount > 1;
  const changeDisabled = Boolean(
    readOnly || isStartNode || isMultiSelection || nodeType === 'group',
  );
  const duplicateDisabled = Boolean(
    readOnly || isStartNode || isMultiSelection || nodeType === 'group',
  );
  const deleteDisabled = Boolean(readOnly);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside, true);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose]);

  const dispatch = (action: FlowNodeMenuAction) => {
    onAction(nodeId, action);
    onClose();
  };

  return (
    <div
      ref={menuRef}
      className="flow-node-context-menu nodrag nopan"
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
      }}
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className="flow-node-context-menu__item"
        disabled={readOnly}
        onClick={() => dispatch(fixed ? 'unfix' : 'fix')}
      >
        {fixed ? <PinOff size={14} /> : <Pin size={14} />}
        <span>
          {fixed
            ? workflowText('flowNodeContextMenu.FlowNodeContextMenu.unfix')
            : nodeType === 'group'
              ? workflowText('flowNodeContextMenu.FlowNodeContextMenu.fixedArea')
              : workflowText('flowNodeContextMenu.FlowNodeContextMenu.fixPosition')}
        </span>
      </button>
      <button
        type="button"
        className="flow-node-context-menu__item"
        disabled={readOnly}
        title={workflowText(
          'flowNodeContextMenu.FlowNodeContextMenu.title.allowPositionOptimizationFixedContentRemainsFixed',
        )}
        onClick={() => dispatch('allow-auto')}
      >
        <WandSparkles size={14} />
        <span>
          {workflowText('flowNodeContextMenu.FlowNodeContextMenu.allowAutomaticPositioning')}
        </span>
      </button>
      <button
        type="button"
        className="flow-node-context-menu__item"
        disabled={readOnly}
        onClick={() => dispatch('layout-selection')}
      >
        <WandSparkles size={14} />
        <span>{workflowText('flowNodeContextMenu.FlowNodeContextMenu.arrangeSelectedLayout')}</span>
      </button>
      <div className="flow-node-context-menu__separator" />
      <button
        type="button"
        className="flow-node-context-menu__item"
        disabled={changeDisabled}
        onClick={() => {
          if (!changeDisabled) {
            dispatch('change');
          }
        }}
      >
        <ArrowLeftRight size={14} />
        <span>{workflowText('flowNodeContextMenu.FlowNodeContextMenu.replaceNode')}</span>
      </button>
      <button
        type="button"
        className="flow-node-context-menu__item"
        disabled={duplicateDisabled}
        onClick={() => {
          if (!duplicateDisabled) {
            dispatch('duplicate');
          }
        }}
      >
        <Copy size={14} />
        <span>{workflowText('flowNodeContextMenu.FlowNodeContextMenu.duplicate')}</span>
        <kbd className="flow-node-context-menu__shortcut">Ctrl D</kbd>
      </button>

      <div className="flow-node-context-menu__separator" />

      <button
        type="button"
        className="flow-node-context-menu__item flow-node-context-menu__item--danger"
        disabled={deleteDisabled}
        onClick={() => {
          if (!deleteDisabled) {
            dispatch('delete');
          }
        }}
      >
        <Trash2 size={14} />
        <span>
          {isMultiSelection
            ? workflowText('flowNodeContextMenu.deleteSelected', { count: selectedNodeCount })
            : workflowText('delete')}
        </span>
        <kbd className="flow-node-context-menu__shortcut">Del</kbd>
      </button>

      <div className="flow-node-context-menu__separator" />

      <div className="flow-node-context-menu__about">
        <div className="flow-node-context-menu__about-label">
          {workflowText('flowNodeContextMenu.FlowNodeContextMenu.about')}
        </div>
        <p className="flow-node-context-menu__about-text">
          {isMultiSelection
            ? workflowText('flowNodeContextMenu.selectedDeleteHint', { count: selectedNodeCount })
            : getNodeDescription(nodeType)}
        </p>
      </div>
    </div>
  );
}
