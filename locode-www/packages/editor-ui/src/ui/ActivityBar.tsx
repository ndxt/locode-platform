import React from 'react';
import { createPortal } from 'react-dom';
import { resolveActivityBarItems, type ActivityBarItemContribution } from './activitybar-items';
export type {
  ActivityBarItemContribution,
  ActivityBarItemIconProps,
  ActivityBarSection,
} from './activitybar-items';

interface ActivityItemProps {
  icon: ActivityBarItemContribution['icon'];
  active: boolean;
  label: string;
  onClick?: () => void;
}

const ActivityItem = ({ icon: Icon, active = false, label, onClick }: ActivityItemProps) => {
  const tooltipId = React.useId();
  const [tooltipPosition, setTooltipPosition] = React.useState<{
    left: number;
    top: number;
  } | null>(null);

  const showTooltip = React.useCallback((target: HTMLElement) => {
    const rect = target.getBoundingClientRect();
    setTooltipPosition({
      left: rect.right + 8,
      top: rect.top + rect.height / 2,
    });
  }, []);

  const hideTooltip = React.useCallback(() => {
    setTooltipPosition(null);
  }, []);

  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-describedby={tooltipPosition ? tooltipId : undefined}
        aria-pressed={active}
        data-active={active ? 'true' : 'false'}
        onClick={onClick}
        onFocus={(event) => showTooltip(event.currentTarget)}
        onBlur={hideTooltip}
        onMouseEnter={(event) => showTooltip(event.currentTarget)}
        onMouseLeave={hideTooltip}
        className={`
        w-full h-12 flex items-center justify-center cursor-pointer relative transition-colors
        ${active ? 'bg-primary/10 text-text-primary' : 'text-text-secondary hover:bg-bg-sidebar hover:text-text-primary'}
      `}
      >
        {active && <div className="absolute left-0 top-0 bottom-0 w-[2px] bg-primary" />}
        <Icon size={24} strokeWidth={1.5} />
      </button>
      {tooltipPosition
        ? createPortal(
            <div
              id={tooltipId}
              className="pointer-events-none fixed z-[1200] rounded border border-border-ide bg-bg-panel px-2 py-1 text-[13px] text-text-primary whitespace-nowrap shadow-md"
              role="tooltip"
              style={{
                left: tooltipPosition.left,
                top: tooltipPosition.top,
                transform: 'translateY(-50%)',
              }}
            >
              {label}
            </div>,
            document.body,
          )
        : null}
    </>
  );
};

export interface ActivityBarProps {
  items?: ActivityBarItemContribution[];
  activeItemId?: string;
  onSelectItem?: (item: ActivityBarItemContribution) => void;
}

export function ActivityBar({ items, activeItemId, onSelectItem }: ActivityBarProps) {
  const resolvedItems = React.useMemo(() => resolveActivityBarItems(items), [items]);
  const mainItems = resolvedItems.filter((item) => (item.section ?? 'main') === 'main');
  const bottomItems = resolvedItems.filter((item) => (item.section ?? 'main') === 'bottom');

  const defaultActiveId = React.useMemo(() => {
    const preferred = resolvedItems.find((item) => item.active)?.id;
    return preferred ?? resolvedItems[0]?.id ?? '';
  }, [resolvedItems]);

  const [innerActiveId, setInnerActiveId] = React.useState(defaultActiveId);
  const activeId = activeItemId ?? innerActiveId;

  const setActiveId = React.useCallback(
    (nextId: string) => {
      if (activeItemId === undefined) {
        setInnerActiveId(nextId);
      }
    },
    [activeItemId],
  );

  React.useEffect(() => {
    if (!activeId) {
      setInnerActiveId(defaultActiveId);
      return;
    }
    const exists = resolvedItems.some((item) => item.id === activeId);
    if (!exists) {
      setInnerActiveId(defaultActiveId);
    }
  }, [activeId, defaultActiveId, resolvedItems]);

  return (
    <div className="w-12 h-full overflow-hidden bg-bg-activity-bar border-r border-border-ide flex flex-col items-center py-2 shrink-0">
      <div className="w-full min-h-0 flex-1 overflow-y-auto overflow-x-visible flex flex-col items-center">
        {mainItems.map((item) => (
          <ActivityItem
            key={item.id}
            icon={item.icon}
            active={activeId === item.id}
            label={item.label}
            onClick={() => {
              setActiveId(item.id);
              item.onClick?.();
              onSelectItem?.(item);
            }}
          />
        ))}
      </div>
      <div className="w-full shrink-0 flex flex-col items-center">
        {bottomItems.map((item) => (
          <ActivityItem
            key={item.id}
            icon={item.icon}
            active={activeId === item.id}
            label={item.label}
            onClick={() => {
              setActiveId(item.id);
              item.onClick?.();
              onSelectItem?.(item);
            }}
          />
        ))}
      </div>
    </div>
  );
}
