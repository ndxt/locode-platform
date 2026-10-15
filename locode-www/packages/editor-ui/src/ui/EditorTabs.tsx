import { i18n, useCurrentLocale } from '@shenbi/i18n';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Braces,
  X,
  FileCode,
  FileText,
  Workflow,
  Database,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Plug,
  Activity,
  Loader2,
  TriangleAlert,
  Smartphone,
} from 'lucide-react';
import { isFileTabState, type FileType, type TabState } from '@shenbi/editor-core';
import type {
  ActivityBarItemIconProps,
  WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import { getFileColor } from '@shenbi/editor-plugin-files';
import { FloatingTooltip } from './FloatingTooltip';
import { useTranslation } from '@shenbi/i18n';

function getFileTabIcon(fileType?: FileType) {
  switch (fileType) {
    case 'page':
      return FileCode;
    case 'react-page':
    case 'react-page-module':
      return Braces;
    case 'mobile':
      return Smartphone;
    case 'api':
      return Plug;
    case 'flow':
      return Workflow;
    case 'db':
      return Database;
    case 'dict':
      return BookOpen;
    case 'md':
      return FileText;
    default:
      return FileCode;
  }
}

type TabIconComponent = React.ComponentType<ActivityBarItemIconProps>;

function getTabIcon(
  tab: TabState,
  workbenchIconByViewId?: Record<string, React.ComponentType<ActivityBarItemIconProps>>,
): TabIconComponent {
  if (tab.kind === 'workbench') {
    return workbenchIconByViewId?.[tab.viewId] ?? Activity;
  }
  return getFileTabIcon(tab.fileType);
}

export interface EditorTabsProps {
  /** Legacy single-tab mode */
  label?: string | undefined;
  /** Multi-tab mode */
  tabs?: TabState[] | undefined;
  activeTabId?: string | undefined;
  savingFileIds?: Set<string> | undefined;
  onActivateTab?: ((fileId: string) => void) | undefined;
  onCloseTab?: ((fileId: string) => void) | undefined;
  onCloseOtherTabs?: ((fileId: string) => void) | undefined;
  onCloseRightTabs?: ((fileId: string) => void) | undefined;
  onCloseAllTabs?: (() => void) | undefined;
  onCloseSavedTabs?: (() => void) | undefined;
  onMoveTab?: ((fromIndex: number, toIndex: number) => void) | undefined;
  onPinTab?: ((fileId: string) => void) | undefined;
  problemCountByFileId?: Record<string, number> | undefined;
  remoteConflictFileIds?: ReadonlySet<string> | undefined;
  workbenchIconByViewId?: Record<string, React.ComponentType<ActivityBarItemIconProps>> | undefined;
  workbenchLabelByViewId?:
    | Record<string, string | ((tab: WorkbenchViewRenderContext) => string)>
    | undefined;
}

/* ─── Context menu state ─── */
interface TabContextMenu {
  x: number;
  y: number;
  fileId: string;
  index: number;
}

/* ─── TabItem ─── */
function TabItem({
  label,
  icon: Icon,
  iconColor,
  active = false,
  isDirty = false,
  isPreview = false,
  isSaving = false,
  isLoading = false,
  problemCount = 0,
  hasRemoteConflict = false,
  dragging = false,
  dropSide,
  onClose,
  onClick,
  onDoubleClick,
  onAuxClick,
  onContextMenu,
  draggable,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  t,
}: {
  label: string;
  icon: TabIconComponent;
  iconColor?: string | undefined;
  active?: boolean;
  isDirty?: boolean;
  isPreview?: boolean;
  isSaving?: boolean;
  isLoading?: boolean;
  problemCount?: number;
  hasRemoteConflict?: boolean;
  dragging?: boolean;
  dropSide?: 'left' | 'right' | null;
  onClose?: () => void;
  onClick?: () => void;
  onDoubleClick?: () => void;
  onAuxClick?: (e: React.MouseEvent) => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
  onDragEnd?: (e: React.DragEvent) => void;
  t: (key: string) => string;
}) {
  useCurrentLocale();
  const tooltipLabel = hasRemoteConflict
    ? `${label} - MCP 远端变更与本地未保存内容冲突`
    : isSaving
      ? `${label} - ${t('editorTabs.saving')}`
      : isDirty
        ? `${label} - ${t('editorTabs.unsaved')}`
        : isPreview
          ? `${label} - ${t('editorTabs.previewTooltip')}`
          : label;

  return (
    <FloatingTooltip label={tooltipLabel}>
      {(triggerProps) => (
        <div
          {...triggerProps}
          className={`
            group relative h-full px-3 flex items-center gap-2 flex-shrink-0 cursor-pointer min-w-[120px] max-w-[200px] transition-colors border-r border-border-ide
            ${
              isPreview
                ? 'bg-bg-tab-preview hover:bg-bg-tab-preview-hover'
                : active
                  ? 'bg-bg-editor'
                  : 'bg-bg-panel hover:bg-hover-bg'
            }
            ${active ? 'text-text-primary' : 'text-text-secondary hover:text-text-primary'}
            ${dragging ? 'opacity-50' : ''}
          `}
          onClick={onClick}
          onDoubleClick={onDoubleClick}
          onAuxClick={onAuxClick}
          onContextMenu={onContextMenu}
          draggable={draggable}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onDragEnd={onDragEnd}
        >
          {/* Drop indicator lines */}
          {dropSide === 'left' && (
            <div className="absolute left-0 top-1 bottom-1 w-[2px] bg-primary z-10" />
          )}
          {dropSide === 'right' && (
            <div className="absolute right-0 top-1 bottom-1 w-[2px] bg-primary z-10" />
          )}
          <span
            className={`inline-flex shrink-0 ${iconColor ? '' : active ? 'text-primary' : 'text-text-secondary'}`}
            style={{ color: iconColor }}
          >
            {isLoading ? (
              <Loader2
                size={16}
                className="animate-spin"
                aria-label={i18n.t('shellChrome.tabs.loading', { ns: 'editorUi' })}
              />
            ) : (
              <Icon size={16} />
            )}
          </span>
          <span className={`text-[12px] truncate flex-1 ${isDirty || isPreview ? 'italic' : ''}`}>
            {label}
          </span>
          {problemCount > 0 ? (
            <span className="inline-flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-red-500/20 px-1 text-[10px] text-red-500 border border-red-500/40 shrink-0">
              {problemCount > 99 ? '99+' : problemCount}
            </span>
          ) : null}
          {hasRemoteConflict ? (
            <TriangleAlert
              size={13}
              className="shrink-0 text-amber-500"
              role="img"
              aria-label={i18n.t('shellChrome.tabs.remoteConflict', { ns: 'editorUi' })}
              data-testid="editor-tab-remote-conflict"
            />
          ) : null}
          {onClose ? (
            <div className="w-[18px] h-[18px] flex items-center justify-center shrink-0">
              {isSaving ? (
                <span data-testid="editor-tab-saving-indicator">
                  <Loader2 size={12} className="animate-spin text-primary" />
                </span>
              ) : isDirty ? (
                <span className="w-2 h-2 rounded-full bg-text-secondary group-hover:hidden" />
              ) : null}
              <div
                className={`p-0.5 rounded-sm hover:bg-bg-activity-bar ${
                  isSaving
                    ? 'hidden'
                    : isDirty
                      ? 'hidden group-hover:block'
                      : active
                        ? 'opacity-100'
                        : 'opacity-0 group-hover:opacity-100'
                }`}
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
              >
                <X size={12} />
              </div>
            </div>
          ) : isSaving ? (
            <span className="shrink-0" data-testid="editor-tab-saving-indicator">
              <Loader2 size={12} className="animate-spin text-primary" />
            </span>
          ) : isDirty ? (
            <span className="w-2 h-2 rounded-full bg-text-secondary shrink-0" />
          ) : null}
          {active && <div className="absolute top-0 left-0 right-0 h-[2px] bg-primary" />}
        </div>
      )}
    </FloatingTooltip>
  );
}

/* ─── EditorTabs ─── */
export function EditorTabs({
  label,
  tabs,
  activeTabId,
  savingFileIds,
  onActivateTab,
  onCloseTab,
  onCloseOtherTabs,
  onCloseRightTabs,
  onCloseAllTabs,
  onCloseSavedTabs,
  onMoveTab,
  onPinTab,
  problemCountByFileId,
  remoteConflictFileIds,
  workbenchIconByViewId,
  workbenchLabelByViewId,
}: EditorTabsProps) {
  const { t } = useTranslation('editorUi');
  /* ── Context menu ── */
  const [ctxMenu, setCtxMenu] = useState<TabContextMenu | null>(null);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [ctxMenu]);

  const handleTabContextMenu = useCallback((e: React.MouseEvent, fileId: string, index: number) => {
    e.preventDefault();
    setCtxMenu({ x: e.clientX, y: e.clientY, fileId, index });
  }, []);

  /* ── Middle-click close ── */
  const handleAuxClick = useCallback(
    (e: React.MouseEvent, fileId: string) => {
      if (e.button === 1) {
        e.preventDefault();
        onCloseTab?.(fileId);
      }
    },
    [onCloseTab],
  );

  /* ── Drag & drop ── */
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<{ index: number; side: 'left' | 'right' } | null>(
    null,
  );

  const handleDragStart = useCallback((e: React.DragEvent, index: number) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  }, []);

  const handleDragOver = useCallback(
    (e: React.DragEvent, index: number) => {
      e.preventDefault();
      if (dragIndex === null || dragIndex === index) {
        setDropTarget(null);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      const midX = rect.left + rect.width / 2;
      const side = e.clientX < midX ? 'left' : 'right';
      setDropTarget({ index, side });
    },
    [dragIndex],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent, index: number) => {
      e.preventDefault();
      if (dragIndex === null || !onMoveTab) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const midX = rect.left + rect.width / 2;
      let toIndex = e.clientX < midX ? index : index + 1;
      if (dragIndex < toIndex) toIndex--;
      if (dragIndex !== toIndex) onMoveTab(dragIndex, toIndex);
      setDragIndex(null);
      setDropTarget(null);
    },
    [dragIndex, onMoveTab],
  );

  const handleDragEnd = useCallback(() => {
    setDragIndex(null);
    setDropTarget(null);
  }, []);

  /* ── Overflow scroll indicators ── */
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 1);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    updateScrollState();
    el.addEventListener('scroll', updateScrollState, { passive: true });
    const ro = new ResizeObserver(updateScrollState);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', updateScrollState);
      ro.disconnect();
    };
  }, [updateScrollState, tabs]);

  const scrollBy = useCallback((delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  }, []);

  // Multi-tab mode
  if (tabs && tabs.length > 0) {
    return (
      <div className="relative h-9 bg-bg-panel border-b border-border-ide shrink-0 flex items-center">
        {/* Left scroll arrow */}
        {canScrollLeft && (
          <button
            type="button"
            className="absolute left-0 top-0 bottom-0 z-10 w-6 flex items-center justify-center bg-gradient-to-r from-bg-panel to-transparent hover:from-bg-panel"
            onClick={() => scrollBy(-200)}
          >
            <ChevronLeft size={14} className="text-text-secondary" />
          </button>
        )}

        <div ref={scrollRef} className="h-full flex items-center overflow-x-auto scrollbar-hide">
          {tabs.map((tab, index) => {
            const Icon = getTabIcon(tab, workbenchIconByViewId);
            const ds = dropTarget?.index === index ? dropTarget.side : null;
            const viewLabel =
              tab.kind === 'workbench' ? workbenchLabelByViewId?.[tab.viewId] : undefined;
            const displayedLabel =
              tab.kind === 'workbench'
                ? typeof viewLabel === 'function'
                  ? viewLabel(tab)
                  : (viewLabel ?? tab.fileName)
                : tab.fileName;
            return (
              <TabItem
                key={tab.fileId}
                label={displayedLabel}
                icon={Icon}
                iconColor={
                  isFileTabState(tab) ? getFileColor(tab.fileType, tab.docType) : undefined
                }
                active={tab.fileId === activeTabId}
                isDirty={tab.isDirty}
                isPreview={tab.isPreview === true}
                isSaving={savingFileIds?.has(tab.fileId) ?? false}
                isLoading={isFileTabState(tab) && tab.loadState === 'loading'}
                problemCount={problemCountByFileId?.[tab.fileId] ?? 0}
                hasRemoteConflict={remoteConflictFileIds?.has(tab.fileId) ?? false}
                dragging={dragIndex === index}
                dropSide={ds}
                onClick={() => onActivateTab?.(tab.fileId)}
                onDoubleClick={() => onPinTab?.(tab.fileId)}
                onClose={() => onCloseTab?.(tab.fileId)}
                onAuxClick={(e) => handleAuxClick(e, tab.fileId)}
                onContextMenu={(e) => handleTabContextMenu(e, tab.fileId, index)}
                draggable={!!onMoveTab}
                onDragStart={(e) => handleDragStart(e, index)}
                onDragOver={(e) => handleDragOver(e, index)}
                onDrop={(e) => handleDrop(e, index)}
                onDragEnd={handleDragEnd}
                t={t}
              />
            );
          })}
        </div>

        {/* Right scroll arrow */}
        {canScrollRight && (
          <button
            type="button"
            className="absolute right-0 top-0 bottom-0 z-10 w-6 flex items-center justify-center bg-gradient-to-l from-bg-panel to-transparent hover:from-bg-panel"
            onClick={() => scrollBy(200)}
          >
            <ChevronRight size={14} className="text-text-secondary" />
          </button>
        )}

        {/* Context menu */}
        {ctxMenu && (
          <div
            className="fixed bg-bg-panel border border-border-ide rounded shadow-lg py-1 w-[160px] z-50 !text-[14px]"
            style={{ left: ctxMenu.x, top: ctxMenu.y }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="w-full px-3 py-1 text-left !text-[14px] text-text-primary hover:bg-hover-bg transition-colors leading-relaxed"
              onClick={() => {
                onCloseTab?.(ctxMenu.fileId);
                setCtxMenu(null);
              }}
            >
              {t('editorTabs.close')}
            </button>
            <button
              type="button"
              className="w-full px-3 py-1 text-left !text-[14px] text-text-primary hover:bg-hover-bg transition-colors leading-relaxed"
              onClick={() => {
                onCloseOtherTabs?.(ctxMenu.fileId);
                setCtxMenu(null);
              }}
            >
              {t('editorTabs.closeOthers')}
            </button>
            <button
              type="button"
              disabled={
                !onCloseRightTabs ||
                tabs.findIndex((tab) => tab.fileId === ctxMenu.fileId) < 0 ||
                tabs[tabs.length - 1]?.fileId === ctxMenu.fileId
              }
              className="w-full px-3 py-1 text-left !text-[14px] text-text-primary hover:bg-hover-bg transition-colors leading-relaxed disabled:opacity-40 disabled:cursor-not-allowed"
              onClick={() => {
                onCloseRightTabs?.(ctxMenu.fileId);
                setCtxMenu(null);
              }}
            >
              {t('editorTabs.closeRight')}
            </button>
            <button
              type="button"
              className="w-full px-3 py-1 text-left !text-[14px] text-text-primary hover:bg-hover-bg transition-colors leading-relaxed"
              onClick={() => {
                onCloseSavedTabs?.();
                setCtxMenu(null);
              }}
            >
              {t('editorTabs.closeSaved')}
            </button>
            <div className="border-t border-border-ide my-1" />
            <button
              type="button"
              className="w-full px-3 py-1 text-left !text-[14px] text-text-primary hover:bg-hover-bg transition-colors leading-relaxed"
              onClick={() => {
                onCloseAllTabs?.();
                setCtxMenu(null);
              }}
            >
              {t('editorTabs.closeAll')}
            </button>
          </div>
        )}
      </div>
    );
  }

  // Legacy single-tab mode
  const displayLabel = label?.trim();
  if (!displayLabel) {
    return null;
  }
  return (
    <div className="h-9 bg-bg-panel border-b border-border-ide flex items-center shrink-0 overflow-x-auto scrollbar-hide">
      <TabItem label={displayLabel} icon={FileCode} iconColor={getFileColor('page')} active t={t} />
    </div>
  );
}
