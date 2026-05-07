import React, { useEffect, useRef } from 'react';
import { Trash2 } from 'lucide-react';

export type FlowEdgeMenuAction = 'delete';

export interface FlowEdgeContextMenuProps {
  edgeId: string;
  position: { x: number; y: number };
  readOnly?: boolean | undefined;
  about: string;
  onAction: (edgeId: string, action: FlowEdgeMenuAction) => void;
  onClose: () => void;
}

export function FlowEdgeContextMenu({
  edgeId,
  position,
  readOnly,
  about,
  onAction,
  onClose,
}: FlowEdgeContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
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
        className="flow-node-context-menu__item flow-node-context-menu__item--danger"
        disabled={deleteDisabled}
        onClick={() => {
          if (!deleteDisabled) {
            onAction(edgeId, 'delete');
            onClose();
          }
        }}
      >
        <Trash2 size={14} />
        <span>删除</span>
        <kbd className="flow-node-context-menu__shortcut">Del</kbd>
      </button>

      <div className="flow-node-context-menu__separator" />

      <div className="flow-node-context-menu__about">
        <div className="flow-node-context-menu__about-label">关于</div>
        <p className="flow-node-context-menu__about-text">{about}</p>
      </div>
    </div>
  );
}
