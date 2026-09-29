import { useEffect, useRef } from 'react';
import { ArrowLeftRight, Copy, Trash2, Pin, PinOff, WandSparkles } from 'lucide-react';
import { FLOW_NODE_DEFINITION_BY_TYPE, type FlowCanvasNodeType } from '../types';
import type { FlowNodeContextMenuProps, FlowNodeMenuAction } from '../types';

function getNodeDescription(nodeType: FlowCanvasNodeType): string {
  if (nodeType === 'group') return '固定区域会保护边框和全部成员；手动拖动仍可移动。';
  const definition = FLOW_NODE_DEFINITION_BY_TYPE[nodeType];
  if (nodeType === 'start') {
    return '流程从该节点开始流转';
  }
  if (nodeType === 'end') {
    return '流程到达该节点后结束';
  }
  return `执行 ${definition.label} 节点`;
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
        <span>{fixed ? '取消固定' : nodeType === 'group' ? '固定区域' : '固定位置'}</span>
      </button>
      <button
        type="button"
        className="flow-node-context-menu__item"
        disabled={readOnly}
        title="允许优化位置，已固定的内容仍保持固定"
        onClick={() => dispatch('allow-auto')}
      >
        <WandSparkles size={14} />
        <span>允许自动安排</span>
      </button>
      <button
        type="button"
        className="flow-node-context-menu__item"
        disabled={readOnly}
        onClick={() => dispatch('layout-selection')}
      >
        <WandSparkles size={14} />
        <span>整理所选布局…</span>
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
        <span>替换节点</span>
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
        <span>复制</span>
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
        <span>{isMultiSelection ? `删除所选 ${selectedNodeCount} 个` : '删除'}</span>
        <kbd className="flow-node-context-menu__shortcut">Del</kbd>
      </button>

      <div className="flow-node-context-menu__separator" />

      <div className="flow-node-context-menu__about">
        <div className="flow-node-context-menu__about-label">关于</div>
        <p className="flow-node-context-menu__about-text">
          {isMultiSelection
            ? `已选 ${selectedNodeCount} 个节点，可删除所选。`
            : getNodeDescription(nodeType)}
        </p>
      </div>
    </div>
  );
}
