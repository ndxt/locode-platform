import React from 'react';
import { FloatingTooltip } from './FloatingTooltip';
import { resolveActivityBarItems, type ActivityBarItemContribution } from './activitybar-items';
import type { WorkbenchModeId } from '@shenbi/editor-plugin-api';
export type {
  ActivityBarItemContribution,
  ActivityBarItemIconProps,
  ActivityBarSection,
} from './activitybar-items';

interface ActivityItemProps {
  id: string;
  icon: ActivityBarItemContribution['icon'];
  active: boolean;
  label: string;
  dragging: boolean;
  dragOver: boolean;
  onClick?: () => void;
  onDragStart?: (id: string) => void;
  onDragOver?: (id: string, event: React.DragEvent<HTMLButtonElement>) => void;
  onDrop?: (id: string) => void;
  onDragEnd?: () => void;
}

const ActivityItem = ({
  id,
  icon: Icon,
  active = false,
  label,
  dragging,
  dragOver,
  onClick,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: ActivityItemProps) => {
  return (
    <FloatingTooltip label={label} placement="right">
      {(tooltipProps) => (
        <button
          type="button"
          aria-label={label}
          aria-describedby={tooltipProps['aria-describedby']}
          aria-pressed={active}
          data-active={active ? 'true' : 'false'}
          draggable
          onClick={onClick}
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', id);
            onDragStart?.(id);
          }}
          onDragOver={(event) => onDragOver?.(id, event)}
          onDrop={(event) => {
            event.preventDefault();
            onDrop?.(id);
          }}
          onDragEnd={onDragEnd}
          onFocus={tooltipProps.onFocus}
          onBlur={tooltipProps.onBlur}
          onMouseEnter={tooltipProps.onMouseEnter}
          onMouseLeave={tooltipProps.onMouseLeave}
          className={`
        w-full h-12 flex items-center justify-center cursor-pointer relative transition-colors
        ${active ? 'bg-primary/10 text-text-primary' : 'text-text-secondary hover:bg-bg-sidebar hover:text-text-primary'}
        ${dragging ? 'opacity-45' : ''}
        ${dragOver ? 'before:absolute before:left-1 before:right-1 before:top-0 before:h-[2px] before:bg-primary' : ''}
      `}
        >
          {active && <div className="absolute left-0 top-0 bottom-0 w-[2px] bg-primary" />}
          <Icon size={24} strokeWidth={1.5} />
        </button>
      )}
    </FloatingTooltip>
  );
};

export interface ActivityBarOrderState {
  main?: string[];
  bottom?: string[];
}

export interface ActivityBarProps {
  items?: ActivityBarItemContribution[];
  modeId?: WorkbenchModeId;
  activeItemId?: string;
  onSelectItem?: (item: ActivityBarItemContribution) => void;
  orderOverride?: ActivityBarOrderState | undefined;
  onOrderChange?: (order: ActivityBarOrderState) => void;
}

function orderItems(
  items: ActivityBarItemContribution[],
  orderOverride: string[] | undefined,
): ActivityBarItemContribution[] {
  if (!orderOverride?.length) {
    return items;
  }

  const byId = new Map(items.map((item) => [item.id, item]));
  const ordered: ActivityBarItemContribution[] = [];
  const seen = new Set<string>();
  for (const id of orderOverride) {
    const item = byId.get(id);
    if (!item || seen.has(id)) {
      continue;
    }
    ordered.push(item);
    seen.add(id);
  }

  // 覆盖序列之外的新贡献项按声明 order 插入合适位置（而非一律排到末尾），
  // 使后装插件的默认位置符合其声明顺序；用户仍可通过拖拽自定义覆盖
  const result = [...ordered];
  for (const item of items.filter((candidate) => !seen.has(candidate.id))) {
    const itemOrder = item.order ?? 0;
    const insertAt = result.findIndex((existing) => (existing.order ?? 0) > itemOrder);
    if (insertAt < 0) {
      result.push(item);
    } else {
      result.splice(insertAt, 0, item);
    }
  }
  return result;
}

function moveBefore(ids: string[], draggedId: string, targetId: string): string[] {
  if (draggedId === targetId || !ids.includes(draggedId) || !ids.includes(targetId)) {
    return ids;
  }
  const nextIds = ids.filter((id) => id !== draggedId);
  const targetIndex = nextIds.indexOf(targetId);
  nextIds.splice(targetIndex < 0 ? nextIds.length : targetIndex, 0, draggedId);
  return nextIds;
}

function sameOrder(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

export function ActivityBar({
  items,
  modeId = 'ide',
  activeItemId,
  onSelectItem,
  orderOverride,
  onOrderChange,
}: ActivityBarProps) {
  const resolvedItems = React.useMemo(
    () =>
      resolveActivityBarItems(items).filter(
        (item) => (item.modeId ?? 'ide') === modeId && !item.hidden,
      ),
    [items, modeId],
  );
  const defaultMainItems = React.useMemo(
    () => resolvedItems.filter((item) => (item.section ?? 'main') === 'main'),
    [resolvedItems],
  );
  const defaultBottomItems = React.useMemo(
    () => resolvedItems.filter((item) => (item.section ?? 'main') === 'bottom'),
    [resolvedItems],
  );
  const mainItems = React.useMemo(
    () => orderItems(defaultMainItems, orderOverride?.main),
    [defaultMainItems, orderOverride?.main],
  );
  const bottomItems = React.useMemo(
    () => orderItems(defaultBottomItems, orderOverride?.bottom),
    [defaultBottomItems, orderOverride?.bottom],
  );

  const defaultActiveId = React.useMemo(() => {
    const preferred = resolvedItems.find((item) => item.active)?.id;
    return preferred ?? resolvedItems[0]?.id ?? '';
  }, [resolvedItems]);

  const [innerActiveId, setInnerActiveId] = React.useState(defaultActiveId);
  const [draggedItem, setDraggedItem] = React.useState<{
    id: string;
    section: 'main' | 'bottom';
  } | null>(null);
  const [dragOverId, setDragOverId] = React.useState<string | null>(null);
  const suppressClickRef = React.useRef<string | null>(null);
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

  const handleDragStart = React.useCallback((section: 'main' | 'bottom', id: string) => {
    suppressClickRef.current = id;
    setDraggedItem({ id, section });
    setDragOverId(null);
  }, []);

  const handleDragOver = React.useCallback(
    (section: 'main' | 'bottom', id: string, event: React.DragEvent<HTMLButtonElement>) => {
      if (!draggedItem || draggedItem.section !== section || draggedItem.id === id) {
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setDragOverId(id);
    },
    [draggedItem],
  );

  const finishDrag = React.useCallback(() => {
    setDraggedItem(null);
    setDragOverId(null);
    window.setTimeout(() => {
      suppressClickRef.current = null;
    }, 0);
  }, []);

  const handleDrop = React.useCallback(
    (section: 'main' | 'bottom', targetId: string) => {
      if (!draggedItem || draggedItem.section !== section || draggedItem.id === targetId) {
        finishDrag();
        return;
      }
      const sectionItems = section === 'main' ? mainItems : bottomItems;
      const currentIds = sectionItems.map((item) => item.id);
      const nextIds = moveBefore(currentIds, draggedItem.id, targetId);
      if (!sameOrder(currentIds, nextIds)) {
        onOrderChange?.({
          ...(orderOverride ?? {}),
          [section]: nextIds,
        });
      }
      finishDrag();
    },
    [bottomItems, draggedItem, finishDrag, mainItems, onOrderChange, orderOverride],
  );

  const handleDragEnd = React.useCallback(() => {
    finishDrag();
  }, [finishDrag]);

  const renderItem = (item: ActivityBarItemContribution, section: 'main' | 'bottom') => (
    <ActivityItem
      key={item.id}
      id={item.id}
      icon={item.icon}
      active={activeId === item.id}
      label={item.label}
      dragging={draggedItem?.id === item.id}
      dragOver={dragOverId === item.id}
      onDragStart={(id) => handleDragStart(section, id)}
      onDragOver={(id, event) => handleDragOver(section, id, event)}
      onDrop={(id) => handleDrop(section, id)}
      onDragEnd={handleDragEnd}
      onClick={() => {
        if (suppressClickRef.current === item.id) {
          return;
        }
        setActiveId(item.id);
        onSelectItem?.(item);
      }}
    />
  );

  return (
    <div className="w-12 h-full overflow-hidden bg-bg-activity-bar border-r border-border-ide flex flex-col items-center py-2 shrink-0">
      <div className="w-full min-h-0 flex-1 overflow-y-auto overflow-x-visible flex flex-col items-center">
        {mainItems.map((item) => renderItem(item, 'main'))}
      </div>
      <div className="w-full shrink-0 flex flex-col items-center">
        {bottomItems.map((item) => renderItem(item, 'bottom'))}
      </div>
    </div>
  );
}
