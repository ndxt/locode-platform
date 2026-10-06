import { i18n, useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import { createPortal } from 'react-dom';
export interface ContextMenuItem {
  id: string;
  label: string;
  commandId: string;
  group?: string;
  disabled?: boolean;
}

interface ContextMenuOverlayProps {
  items: readonly ContextMenuItem[];
  open: boolean;
  position: { x: number; y: number };
  onClose: () => void;
  onRunCommand: (commandId: string) => void;
}

export function ContextMenuOverlay({
  items,
  open,
  position,
  onClose,
  onRunCommand,
}: ContextMenuOverlayProps) {
  useCurrentLocale();
  React.useEffect(() => {
    if (!open) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, open]);

  if (!open || items.length === 0) {
    return null;
  }

  const groupedItems = items.reduce<Array<{ group: string; items: ContextMenuItem[] }>>(
    (groups, item) => {
      const group = item.group ?? '__default__';
      const current = groups.find((entry) => entry.group === group);
      if (current) {
        current.items.push(item);
        return groups;
      }
      groups.push({ group, items: [item] });
      return groups;
    },
    [],
  );

  const overlay = (
    <div
      className="fixed inset-0 z-[1000]"
      onClick={onClose}
      onContextMenu={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div
        role="menu"
        aria-label={i18n.t('shellChrome.contextMenu.title', { ns: 'editorUi' })}
        className="fixed min-w-[180px] overflow-hidden rounded border border-border-ide bg-bg-panel py-1 text-[13px] shadow-2xl"
        style={{ left: position.x, top: position.y }}
        onClick={(event) => {
          event.stopPropagation();
          if (event.target === event.currentTarget) {
            onClose();
          }
        }}
      >
        {groupedItems.map((group, index) => (
          <React.Fragment key={group.group}>
            {index > 0 ? (
              <div role="separator" className="my-1 border-t border-border-ide" />
            ) : null}
            {group.items.map((item) => (
              <button
                key={item.id}
                role="menuitem"
                type="button"
                disabled={item.disabled}
                className={`flex w-full items-center px-3 py-1.5 text-left text-[13px] ${
                  item.disabled
                    ? 'cursor-not-allowed text-text-muted opacity-30'
                    : 'text-text-primary hover:bg-hover-bg transition-colors'
                }`}
                onClick={() => {
                  if (item.disabled) {
                    return;
                  }
                  onRunCommand(item.commandId);
                  onClose();
                }}
              >
                {item.label}
              </button>
            ))}
          </React.Fragment>
        ))}
      </div>
    </div>
  );

  return createPortal(overlay, document.body);
}
