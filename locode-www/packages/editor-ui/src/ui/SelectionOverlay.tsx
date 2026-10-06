import { i18n, useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import ReactDOM from 'react-dom';
import { GripVertical } from 'lucide-react';
import type { CanvasSurfaceHandle } from '../canvas/types';

export interface SelectionOverlayAction {
  id: string;
  title: string;
  icon: React.ReactNode;
  disabled?: boolean;
  onRun: () => void;
}

export interface SelectionOverlayProps {
  /** 当前画布 surface（支持 direct / iframe） */
  surface: CanvasSurfaceHandle | null;
  /** 当前选中的 schema node id */
  selectedNodeSchemaId?: string | undefined;
  /** 当前选中节点的覆盖层目标 id，用于 Table.Column 等虚拟命中区域 */
  selectedOverlayNodeSchemaId?: string | undefined;
  /** 外部控制的 hover 目标（如面包屑 hover），优先于鼠标 hover */
  externalHoverNodeSchemaId?: string | null | undefined;
  /** 祖先链（面包屑数据），用于下拉选择父组件 */
  ancestorItems?: { id: string; label: string }[] | undefined;
  /** 下拉选择祖先时回调 */
  onSelectAncestor?: ((nodeId: string) => void) | undefined;
  /** 下拉项 hover 时回调（传入 tree node ID 或 null） */
  onHoverAncestor?: ((nodeId: string | null) => void) | undefined;
  /** hover 到节点时回调（可选，用于扩展） */
  onHoverNode?: (nodeId: string | null) => void;
  hoverEnabled?: boolean;
  actions?: SelectionOverlayAction[] | undefined;
  dragSelectedEnabled?: boolean;
  onStartDragSelected?: (event: React.DragEvent<HTMLDivElement>) => void;
  onPointerDownSelected?: (event: React.PointerEvent<HTMLDivElement>) => void;
  onEndDragSelected?: () => void;
  suppressSelected?: boolean;
  /** 当前画布缩放比例，用于反向缩放使选框始终100%显示 */
  canvasScale?: number;
}

interface OverlayRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const EMPTY_RECT: OverlayRect = { top: 0, left: 0, width: 0, height: 0 };

function escapeAttributeValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

function getOverlayGroupElements(target: Element, surface: CanvasSurfaceHandle): Element[] {
  const groupId = target.getAttribute('data-shenbi-overlay-group');
  if (!groupId || !surface.rootElement) {
    return [target];
  }
  const groupElements = [
    ...surface.rootElement.querySelectorAll(
      `[data-shenbi-overlay-group="${escapeAttributeValue(groupId)}"]`,
    ),
  ].filter((element): element is Element => element instanceof Element);
  return groupElements.length > 0 ? groupElements : [target];
}

function isElementTarget(target: EventTarget | null): target is Element {
  return (
    Boolean(target) &&
    typeof (target as Node).nodeType === 'number' &&
    (target as Node).nodeType === 1 &&
    typeof (target as Element).closest === 'function'
  );
}

function isDragHandleTarget(target: EventTarget | null): boolean {
  return isElementTarget(target) && Boolean(target.closest('.selection-overlay__drag-handle'));
}

function isRectEmpty(rect: OverlayRect): boolean {
  return rect.width === 0 && rect.height === 0;
}

/**
 * 计算目标元素相对于容器的位置（考虑容器滚动）
 */
function computeRelativeRect(target: Element, surface: CanvasSurfaceHandle): OverlayRect {
  // Ant Design 的 Modal/Drawer root 容器是全屏定位的，需要找到真正的可见内容元素
  const resolved = resolveOverlayContent(target);
  const groupElements = getOverlayGroupElements(resolved, surface);
  if (groupElements.length > 1) {
    return computeUnionRelativeRect(groupElements, surface);
  }
  const rect = surface.getRelativeRect(resolved);
  if (rect.width === 0 && rect.height === 0) {
    return EMPTY_RECT;
  }
  return rect;
}

function computeUnionRelativeRect(elements: Element[], surface: CanvasSurfaceHandle): OverlayRect {
  let top = Number.POSITIVE_INFINITY;
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  let hasVisibleRect = false;

  for (const element of elements) {
    const rect = surface.getRelativeRect(element);
    if (rect.width === 0 && rect.height === 0) {
      continue;
    }
    hasVisibleRect = true;
    top = Math.min(top, rect.top);
    left = Math.min(left, rect.left);
    right = Math.max(right, rect.left + rect.width);
    bottom = Math.max(bottom, rect.top + rect.height);
  }

  if (!hasVisibleRect) {
    return EMPTY_RECT;
  }
  return {
    top,
    left,
    width: right - left,
    height: bottom - top,
  };
}

/**
 * 对 Modal/Drawer 的 root 容器，向下查找真正的可见内容元素。
 * 避免选中框覆盖整个画布。
 */
function resolveOverlayContent(el: Element): Element {
  if (el.getAttribute('data-shenbi-overlay-cell') === 'descriptions-cell') {
    return el.closest('.ant-descriptions-item-label, .ant-descriptions-item-content') ?? el;
  }
  const componentType = el.getAttribute('data-shenbi-component-type');
  if (componentType === 'Modal') {
    return el.querySelector('.ant-modal') ?? el;
  }
  if (componentType === 'Drawer') {
    return el.querySelector('.ant-drawer-content-wrapper') ?? el;
  }
  return el;
}

function findNodeElement(surface: CanvasSurfaceHandle, nodeId: string): Element | null {
  return surface.findNodeElement(nodeId);
}

function getComponentType(element: Element): string {
  return element.getAttribute('data-shenbi-component-type') ?? '';
}

function getBindingName(element: Element): string {
  return element.getAttribute('data-shenbi-binding-name') ?? '';
}

export function SelectionOverlay({
  surface,
  selectedNodeSchemaId,
  selectedOverlayNodeSchemaId,
  externalHoverNodeSchemaId,
  ancestorItems,
  onSelectAncestor,
  onHoverAncestor,
  onHoverNode,
  hoverEnabled = true,
  actions,
  dragSelectedEnabled = false,
  onStartDragSelected,
  onPointerDownSelected,
  onEndDragSelected,
  suppressSelected = false,
  canvasScale = 1,
}: SelectionOverlayProps) {
  useCurrentLocale();
  const [hoverRect, setHoverRect] = React.useState<OverlayRect>(EMPTY_RECT);
  const [hoverComponentType, setHoverComponentType] = React.useState('');
  const [hoverBindingName, setHoverBindingName] = React.useState('');
  const [selectedRect, setSelectedRect] = React.useState<OverlayRect>(EMPTY_RECT);
  const [selectedComponentType, setSelectedComponentType] = React.useState('');
  const [selectedBindingName, setSelectedBindingName] = React.useState('');
  // 当 hover 和 selected 是同一节点时隐藏 hover 框
  const [mouseHoveredNodeId, setMouseHoveredNodeId] = React.useState<string | null>(null);

  // 外部 hover（面包屑等）的位置
  const [externalHoverRect, setExternalHoverRect] = React.useState<OverlayRect>(EMPTY_RECT);
  const [externalHoverComponentType, setExternalHoverComponentType] = React.useState('');
  const [externalHoverBindingName, setExternalHoverBindingName] = React.useState('');

  // 祖先下拉菜单状态
  const [showAncestorDropdown, setShowAncestorDropdown] = React.useState(false);
  const dropdownRef = React.useRef<HTMLDivElement | null>(null);
  const hoverCloseTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const rafRef = React.useRef<number>(0);
  const resizeObserverRef = React.useRef<ResizeObserver | null>(null);
  const selectedOverlayTargetId = selectedOverlayNodeSchemaId ?? selectedNodeSchemaId;

  // 更新选中框位置
  const updateSelectedRect = React.useCallback(() => {
    if (!surface || !selectedNodeSchemaId) {
      setSelectedRect(EMPTY_RECT);
      setSelectedComponentType('');
      setSelectedBindingName('');
      return;
    }

    const element = selectedOverlayTargetId
      ? findNodeElement(surface, selectedOverlayTargetId)
      : null;
    if (!element) {
      setSelectedRect(EMPTY_RECT);
      setSelectedComponentType('');
      setSelectedBindingName('');
      return;
    }

    setSelectedRect(computeRelativeRect(element, surface));
    setSelectedComponentType(getComponentType(element));
    setSelectedBindingName(getBindingName(element));
  }, [selectedNodeSchemaId, selectedOverlayTargetId, surface]);

  // 监听选中节点变化
  React.useEffect(() => {
    updateSelectedRect();

    if (!surface || !selectedNodeSchemaId) {
      return;
    }

    const element = selectedOverlayTargetId
      ? findNodeElement(surface, selectedOverlayTargetId)
      : null;
    if (!element) {
      return;
    }

    // ResizeObserver 监听选中元素尺寸变化
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        updateSelectedRect();
      });
      for (const observedElement of getOverlayGroupElements(element, surface)) {
        observer.observe(observedElement);
      }
      resizeObserverRef.current = observer;

      return () => {
        observer.disconnect();
        resizeObserverRef.current = null;
      };
    }

    return undefined;
  }, [selectedNodeSchemaId, selectedOverlayTargetId, surface, updateSelectedRect]);

  // 监听画布滚动和窗口 resize，更新选中框位置
  React.useEffect(() => {
    if (!surface || !selectedNodeSchemaId) {
      return;
    }

    const scrollParent = surface.hostElement?.closest?.('[data-shenbi-shortcut-area="canvas"]');

    const handleUpdate = () => {
      updateSelectedRect();
    };

    scrollParent?.addEventListener('scroll', handleUpdate);
    window.addEventListener('resize', handleUpdate);
    surface.ownerWindow?.addEventListener('resize', handleUpdate);

    return () => {
      scrollParent?.removeEventListener('scroll', handleUpdate);
      window.removeEventListener('resize', handleUpdate);
      surface.ownerWindow?.removeEventListener('resize', handleUpdate);
    };
  }, [selectedNodeSchemaId, surface, updateSelectedRect]);

  // 鼠标悬浮事件处理（事件委托）
  React.useEffect(() => {
    if (!hoverEnabled) {
      setHoverRect(EMPTY_RECT);
      setHoverComponentType('');
      setHoverBindingName('');
      setMouseHoveredNodeId(null);
      onHoverNode?.(null);
      return;
    }
    if (!surface?.rootElement) {
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      // 使用 rAF 节流
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
      rafRef.current = requestAnimationFrame(() => {
        const target = event.target;
        if (!isElementTarget(target)) {
          setHoverRect(EMPTY_RECT);
          setMouseHoveredNodeId(null);
          setHoverBindingName('');
          onHoverNode?.(null);
          return;
        }

        const hit = target.closest('[data-shenbi-node-id]');
        if (!hit) {
          setHoverRect(EMPTY_RECT);
          setMouseHoveredNodeId(null);
          setHoverBindingName('');
          onHoverNode?.(null);
          return;
        }

        const nodeId = hit.getAttribute('data-shenbi-node-id');
        if (!nodeId) {
          setHoverRect(EMPTY_RECT);
          setMouseHoveredNodeId(null);
          setHoverBindingName('');
          onHoverNode?.(null);
          return;
        }

        setMouseHoveredNodeId(nodeId);
        setHoverRect(computeRelativeRect(hit, surface));
        setHoverComponentType(getComponentType(hit));
        setHoverBindingName(getBindingName(hit));
        onHoverNode?.(nodeId);
      });
    };

    const handleMouseLeave = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
      setHoverRect(EMPTY_RECT);
      setMouseHoveredNodeId(null);
      setHoverBindingName('');
      onHoverNode?.(null);
    };

    surface.rootElement.addEventListener('mousemove', handleMouseMove);
    surface.rootElement.addEventListener('mouseleave', handleMouseLeave);

    return () => {
      surface.rootElement?.removeEventListener('mousemove', handleMouseMove);
      surface.rootElement?.removeEventListener('mouseleave', handleMouseLeave);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [hoverEnabled, onHoverNode, surface]);

  // 外部 hover（面包屑等）位置计算
  React.useEffect(() => {
    if (!surface || !externalHoverNodeSchemaId) {
      setExternalHoverRect(EMPTY_RECT);
      setExternalHoverComponentType('');
      setExternalHoverBindingName('');
      return;
    }

    const element = findNodeElement(surface, externalHoverNodeSchemaId);
    if (!element) {
      setExternalHoverRect(EMPTY_RECT);
      setExternalHoverComponentType('');
      setExternalHoverBindingName('');
      return;
    }

    setExternalHoverRect(computeRelativeRect(element, surface));
    setExternalHoverComponentType(getComponentType(element));
    setExternalHoverBindingName(getBindingName(element));
  }, [externalHoverNodeSchemaId, surface]);

  // 选中节点变化时关闭下拉
  React.useEffect(() => {
    setShowAncestorDropdown(false);
  }, [selectedNodeSchemaId]);

  // 下拉关闭时清除外部 hover（下拉卸载不会触发 mouseleave）
  React.useEffect(() => {
    if (!showAncestorDropdown) {
      onHoverAncestor?.(null);
    }
  }, [showAncestorDropdown, onHoverAncestor]);

  // 确定最终的 hover 显示：外部 hover 优先于鼠标 hover
  const hasExternalHover =
    hoverEnabled && externalHoverNodeSchemaId != null && !isRectEmpty(externalHoverRect);
  const effectiveHoverRect = hasExternalHover ? externalHoverRect : hoverRect;
  const effectiveHoverComponentType = hasExternalHover
    ? externalHoverComponentType
    : hoverComponentType;
  const effectiveHoverBindingName = hasExternalHover ? externalHoverBindingName : hoverBindingName;
  const effectiveHoveredNodeId = hasExternalHover ? externalHoverNodeSchemaId : mouseHoveredNodeId;

  // hover 和 selected 相同节点时隐藏 hover 框
  const showHover =
    !isRectEmpty(effectiveHoverRect) && effectiveHoveredNodeId !== selectedOverlayTargetId;
  const showSelected = !suppressSelected && !isRectEmpty(selectedRect);
  const isVirtualOverlaySelection = Boolean(selectedOverlayNodeSchemaId);
  const visibleActions = isVirtualOverlaySelection
    ? []
    : (actions?.filter((action) => action) ?? []);
  const canShowAncestorDropdown =
    !isVirtualOverlaySelection && ancestorItems && ancestorItems.length > 1 && onSelectAncestor;
  const canDragSelected = !isVirtualOverlaySelection && dragSelectedEnabled;

  // Scale rect positions from content-space to canvas-space.
  // The overlay is rendered outside the scaled stage at native 1x,
  // so positions need to be multiplied by canvasScale.
  const scaleRect = (r: OverlayRect): OverlayRect => ({
    top: r.top * canvasScale,
    left: r.left * canvasScale,
    width: r.width * canvasScale,
    height: r.height * canvasScale,
  });
  const scaledHoverRect = scaleRect(effectiveHoverRect);
  const scaledSelectedRect = scaleRect(selectedRect);

  return (
    <div
      className="selection-overlay"
      {...(visibleActions.length === 0 ? { 'aria-hidden': true } : {})}
    >
      {/* Hover 框 */}
      {showHover && (
        <div
          className="selection-overlay__hover"
          style={{
            top: scaledHoverRect.top,
            left: scaledHoverRect.left,
            width: scaledHoverRect.width,
            height: scaledHoverRect.height,
          }}
        >
          {(effectiveHoverComponentType || effectiveHoverBindingName) && (
            <div className="selection-overlay__hover-label-group">
              {effectiveHoverComponentType ? (
                <span className="selection-overlay__label selection-overlay__label--hover">
                  {effectiveHoverComponentType}
                </span>
              ) : null}
              {effectiveHoverBindingName ? (
                <span
                  className="selection-overlay__binding-label"
                  title={effectiveHoverBindingName}
                >
                  {effectiveHoverBindingName}
                </span>
              ) : null}
            </div>
          )}
        </div>
      )}

      {/* Selected 框 */}
      {showSelected && (
        <div
          className="selection-overlay__selected"
          style={{
            top: scaledSelectedRect.top,
            left: scaledSelectedRect.left,
            width: scaledSelectedRect.width,
            height: scaledSelectedRect.height,
          }}
        >
          {(selectedComponentType || selectedBindingName || visibleActions.length > 0) && (
            <div
              className="selection-overlay__label-group"
              ref={dropdownRef}
              data-draggable={canDragSelected ? 'true' : undefined}
              draggable={false}
              onPointerDown={(event) => {
                if (canDragSelected) {
                  onPointerDownSelected?.(event);
                }
              }}
              onDragStart={(event) => {
                event.preventDefault();
                onStartDragSelected?.(event);
              }}
              onDragEnd={() => {
                onEndDragSelected?.();
              }}
              onMouseEnter={(event) => {
                if (hoverCloseTimerRef.current) {
                  clearTimeout(hoverCloseTimerRef.current);
                  hoverCloseTimerRef.current = null;
                }
                if (isDragHandleTarget(event.target)) {
                  setShowAncestorDropdown(false);
                  onHoverAncestor?.(null);
                  return;
                }
                if (canShowAncestorDropdown) {
                  setShowAncestorDropdown(true);
                }
              }}
              onMouseLeave={() => {
                hoverCloseTimerRef.current = setTimeout(() => {
                  setShowAncestorDropdown(false);
                }, 150);
              }}
            >
              {canDragSelected ? (
                <span
                  className="selection-overlay__drag-handle"
                  title={i18n.t('shellChrome.selection.drag', { ns: 'editorUi' })}
                  aria-label={i18n.t('shellChrome.selection.drag', { ns: 'editorUi' })}
                  onMouseEnter={() => {
                    if (hoverCloseTimerRef.current) {
                      clearTimeout(hoverCloseTimerRef.current);
                      hoverCloseTimerRef.current = null;
                    }
                    setShowAncestorDropdown(false);
                    onHoverAncestor?.(null);
                  }}
                  onPointerDown={() => {
                    setShowAncestorDropdown(false);
                    onHoverAncestor?.(null);
                  }}
                >
                  <GripVertical size={13} strokeWidth={2.2} />
                </span>
              ) : null}
              {selectedComponentType ? (
                <span className="selection-overlay__label-btn">
                  <span>{selectedComponentType}</span>
                  {canShowAncestorDropdown && (
                    <svg
                      width="8"
                      height="8"
                      viewBox="0 0 8 8"
                      fill="none"
                      className={`selection-overlay__chevron ${showAncestorDropdown ? 'selection-overlay__chevron--open' : ''}`}
                    >
                      <path
                        d="M2 3L4 5L6 3"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </span>
              ) : null}
              {selectedBindingName ? (
                <span className="selection-overlay__binding-label" title={selectedBindingName}>
                  {selectedBindingName}
                </span>
              ) : null}
              {visibleActions.length > 0 ? (
                <div
                  className="selection-overlay__actions"
                  role="toolbar"
                  aria-label={i18n.t('shellChrome.selection.actions', { ns: 'editorUi' })}
                >
                  {visibleActions.map((action) => (
                    <button
                      key={action.id}
                      type="button"
                      className="selection-overlay__action-btn"
                      title={action.title}
                      aria-label={action.title}
                      disabled={action.disabled}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                      }}
                      onClick={(event) => {
                        event.stopPropagation();
                        action.onRun();
                      }}
                    >
                      {action.icon}
                    </button>
                  ))}
                </div>
              ) : null}
              {showAncestorDropdown &&
                ancestorItems &&
                ReactDOM.createPortal(
                  <AncestorDropdown
                    items={ancestorItems}
                    triggerRef={dropdownRef}
                    onSelect={(id) => {
                      onSelectAncestor?.(id);
                      setShowAncestorDropdown(false);
                    }}
                    onClose={() => setShowAncestorDropdown(false)}
                    onHoverItem={(id) => onHoverAncestor?.(id)}
                    onMouseEnter={() => {
                      if (hoverCloseTimerRef.current) {
                        clearTimeout(hoverCloseTimerRef.current);
                        hoverCloseTimerRef.current = null;
                      }
                    }}
                    onMouseLeave={() => {
                      hoverCloseTimerRef.current = setTimeout(() => {
                        setShowAncestorDropdown(false);
                      }, 150);
                    }}
                  />,
                  document.body,
                )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** 祖先下拉菜单（通过 portal 渲染到 body，避免被 overflow:hidden 裁剪） */
function AncestorDropdown({
  items,
  triggerRef,
  onSelect,
  onClose,
  onMouseEnter,
  onMouseLeave,
  onHoverItem,
}: {
  items: { id: string; label: string }[];
  triggerRef: React.RefObject<HTMLDivElement | null>;
  onSelect: (id: string) => void;
  onClose: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  onHoverItem?: (id: string | null) => void;
}) {
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = React.useState({ top: 0, left: 0 });

  // 计算位置
  React.useEffect(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    setPos({ top: rect.bottom + 2, left: rect.left });
  }, [triggerRef]);

  // 点击外部关闭
  React.useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      const target = event.target as Node;
      if (trigger?.contains(target) || menu?.contains(target)) return;
      onClose();
    };
    document.addEventListener('mousedown', handleClick, true);
    return () => document.removeEventListener('mousedown', handleClick, true);
  }, [onClose, triggerRef]);

  return (
    <div
      ref={menuRef}
      className="selection-overlay__dropdown"
      style={{ position: 'fixed', top: pos.top, left: pos.left }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {items.map((item, index) => (
        <button
          key={item.id}
          type="button"
          className={`selection-overlay__dropdown-item ${
            index === items.length - 1 ? 'selection-overlay__dropdown-item--active' : ''
          }`}
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onSelect(item.id);
          }}
          onClick={(event) => {
            event.stopPropagation();
            onSelect(item.id);
          }}
          onMouseEnter={() => onHoverItem?.(item.id)}
          onMouseLeave={() => onHoverItem?.(null)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
