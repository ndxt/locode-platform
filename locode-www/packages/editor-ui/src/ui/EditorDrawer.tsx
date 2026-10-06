import { i18n, useCurrentLocale } from '@shenbi/i18n';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import './editor-drawer.css';

export function resolveEditorDrawerHeight(height?: number) {
  return Math.min(
    Math.max(320, height ?? Math.round(window.innerHeight * 0.52)),
    Math.max(420, window.innerHeight - 120),
  );
}

export interface EditorDrawerProps {
  title: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  initialHeight?: number | undefined;
  onHeightChange?: ((height: number) => void) | undefined;
  onClose: () => void;
  className?: string;
  headerClassName?: string;
  tabs?: { id: string; label: React.ReactNode }[] | undefined;
  activeTab?: string;
  onTabChange?: (id: string) => void;
  tabsLabel?: string;
}

/** Presentation only: callers own rows, drafts, validation and save semantics. */
export function EditorDrawer({
  title,
  actions,
  children,
  initialHeight,
  onHeightChange,
  onClose,
  className = '',
  headerClassName = '',
  tabs,
  activeTab,
  onTabChange,
  tabsLabel = '详情',
}: EditorDrawerProps) {
  useCurrentLocale();
  const [height, setHeight] = useState(() => resolveEditorDrawerHeight(initialHeight));
  const drawer = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; height: number; cursor: string; select: string } | null>(null);
  useEffect(() => {
    const stop = () => {
      if (!drag.current) return;
      document.body.style.cursor = drag.current.cursor;
      document.body.style.userSelect = drag.current.select;
      drag.current = null;
    };
    const move = (event: PointerEvent) => {
      if (drag.current)
        setHeight(resolveEditorDrawerHeight(drag.current.height + drag.current.y - event.clientY));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      stop();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, []);
  useLayoutEffect(() => {
    const element = drawer.current;
    if (!element) return;
    const report = () => onHeightChange?.(element.getBoundingClientRect().height || height);
    report();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(report) : undefined;
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [height, onHeightChange]);
  return (
    <section
      ref={drawer}
      className={`editor-drawer ${className}`}
      style={{ height }}
      aria-label={i18n.t('shellChrome.drawer.title', { ns: 'editorUi' })}
    >
      <div
        className="editor-drawer__resize-handle"
        role="separator"
        tabIndex={0}
        aria-label={i18n.t('shellChrome.drawer.resize', { ns: 'editorUi' })}
        aria-orientation="horizontal"
        aria-valuenow={height}
        aria-valuemin={320}
        aria-valuemax={Math.max(420, window.innerHeight - 120)}
        onKeyDown={(event) => {
          if (['ArrowUp', 'ArrowDown'].includes(event.key)) {
            event.preventDefault();
            setHeight((value) =>
              resolveEditorDrawerHeight(value + (event.key === 'ArrowUp' ? 24 : -24)),
            );
          }
        }}
        onPointerDown={(event) => {
          event.preventDefault();
          drag.current = {
            y: event.clientY,
            height,
            cursor: document.body.style.cursor,
            select: document.body.style.userSelect,
          };
          document.body.style.cursor = 'ns-resize';
          document.body.style.userSelect = 'none';
        }}
      >
        <span />
      </div>
      <div className={`editor-drawer__header ${headerClassName}`}>
        <div className="editor-drawer__title">{title}</div>
        <div className="editor-drawer__actions">
          {actions}
          <button
            className="editor-drawer__close"
            type="button"
            aria-label={i18n.t('shellChrome.drawer.close', { ns: 'editorUi' })}
            title={i18n.t('shellChrome.drawer.close', { ns: 'editorUi' })}
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>
      </div>
      {tabs && (
        <div className="editor-drawer__tabs" role="tablist" aria-label={tabsLabel}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => onTabChange?.(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}
      <div className="editor-drawer__body" role={tabs ? 'tabpanel' : undefined}>
        {children}
      </div>
    </section>
  );
}
