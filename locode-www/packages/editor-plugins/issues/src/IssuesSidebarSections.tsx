import { useTranslation } from '@shenbi/i18n';
import './i18n';
import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, CircleDot } from 'lucide-react';
import { getPluginStorageAccess, type SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import type { IssuesSidebarSection } from './types';

interface SidebarLayout {
  ratio: number;
  primaryCollapsed: boolean;
  secondaryCollapsed: boolean;
}

const DEFAULT_LAYOUT: SidebarLayout = {
  ratio: 0.4,
  primaryCollapsed: false,
  secondaryCollapsed: false,
};
const clampRatio = (ratio: number) => Math.max(0.15, Math.min(0.85, ratio));

function restoreLayout(value: Partial<SidebarLayout> | undefined): SidebarLayout {
  return {
    ratio:
      typeof value?.ratio === 'number' && Number.isFinite(value.ratio)
        ? clampRatio(value.ratio)
        : DEFAULT_LAYOUT.ratio,
    primaryCollapsed: value?.primaryCollapsed === true,
    secondaryCollapsed: value?.secondaryCollapsed === true,
  };
}

/** Embedded contents stay mounted, including while a section is collapsed. */
export function IssuesSidebarSections({
  context,
  secondary,
  children,
}: {
  context: SidebarTabRenderContext;
  secondary: IssuesSidebarSection;
  children: React.ReactNode;
}) {
  const { t } = useTranslation('pluginIssues');
  const pluginContext = context.environment.pluginContext;
  const persistence = pluginContext ? getPluginStorageAccess(pluginContext).persistence : undefined;
  const storageKey = `sidebar-layout:${secondary.id}`;
  const [layout, setLayout] = useState(DEFAULT_LAYOUT);
  const layoutRef = useRef(layout);
  const edits = useRef(0);
  const writes = useRef(Promise.resolve());
  const containerRef = useRef<HTMLDivElement>(null);
  const dragPointer = useRef<number | null>(null);
  const id = useId();

  useEffect(() => {
    let disposed = false;
    edits.current = 0;
    layoutRef.current = DEFAULT_LAYOUT;
    setLayout(DEFAULT_LAYOUT);
    void persistence
      ?.getJSON<Partial<SidebarLayout>>('issues', storageKey)
      .then((saved) => {
        // A delayed read must not overwrite a resize/collapse the user has just made.
        if (disposed || edits.current > 0) return;
        const restored = restoreLayout(saved);
        layoutRef.current = restored;
        setLayout(restored);
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
    };
  }, [persistence, storageKey]);

  const update = (patch: Partial<SidebarLayout>) => {
    const next = { ...layoutRef.current, ...patch };
    layoutRef.current = next;
    edits.current += 1;
    setLayout(next);
  };
  const persist = () => {
    const snapshot = layoutRef.current;
    writes.current = writes.current
      .catch(() => undefined)
      .then(async () => {
        await persistence?.setJSON('issues', storageKey, snapshot);
      })
      .catch(() => undefined);
  };
  const resize = (clientY: number) => {
    const bounds = containerRef.current?.getBoundingClientRect();
    if (!bounds || bounds.height <= 72) return;
    // Each header is 32px; the separator is 8px. Ratio divides the remaining content.
    update({ ratio: clampRatio((clientY - bounds.top - 36) / (bounds.height - 72)) });
  };
  const section = (
    label: string,
    icon: React.ReactNode,
    isSecondary: boolean,
    content: React.ReactNode,
  ) => {
    const collapsed = isSecondary ? layout.secondaryCollapsed : layout.primaryCollapsed;
    const bodyId = `${id}-${isSecondary ? 'secondary' : 'primary'}`;
    const ratio = isSecondary ? 1 - layout.ratio : layout.ratio;
    const otherCollapsed = isSecondary ? layout.primaryCollapsed : layout.secondaryCollapsed;
    return (
      <section
        className="issues-sidebar-section"
        aria-label={label}
        style={{ flex: collapsed ? '0 0 32px' : `${otherCollapsed ? 1 : ratio} 1 32px` }}
      >
        <button
          type="button"
          className="issues-sidebar-section__heading"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          title={t(collapsed ? 'sidebar.expand' : 'sidebar.collapse', { name: label })}
          onClick={() => {
            update(
              isSecondary ? { secondaryCollapsed: !collapsed } : { primaryCollapsed: !collapsed },
            );
            persist();
          }}
        >
          <ChevronDown size={14} className={collapsed ? 'is-collapsed' : ''} aria-hidden="true" />
          <span className="issues-sidebar-section__icon" aria-hidden="true">
            {icon}
          </span>
          <span>{label}</span>
        </button>
        <div id={bodyId} className="issues-sidebar-section__body" hidden={collapsed}>
          {content}
        </div>
      </section>
    );
  };

  return (
    <div className="issues-sidebar-sections" ref={containerRef}>
      {section(t('navigation.issues'), <CircleDot size={14} />, false, children)}
      <div
        className="issues-sidebar-separator"
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('sidebar.resize', { name: secondary.label })}
        aria-valuemin={15}
        aria-valuemax={85}
        aria-valuenow={Math.round(layout.ratio * 100)}
        aria-controls={`${id}-primary ${id}-secondary`}
        title={t('sidebar.resizeHelp')}
        tabIndex={0}
        hidden={layout.primaryCollapsed || layout.secondaryCollapsed}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.focus();
          event.currentTarget.setPointerCapture(event.pointerId);
          dragPointer.current = event.pointerId;
        }}
        onPointerMove={(event) => {
          if (dragPointer.current === event.pointerId) resize(event.clientY);
        }}
        onPointerUp={(event) => {
          if (dragPointer.current !== event.pointerId) return;
          dragPointer.current = null;
          event.currentTarget.releasePointerCapture(event.pointerId);
          persist();
        }}
        onLostPointerCapture={() => {
          if (dragPointer.current !== null) {
            dragPointer.current = null;
            persist();
          }
        }}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 0.1 : 0.05;
          const ratio =
            event.key === 'ArrowUp'
              ? layout.ratio - step
              : event.key === 'ArrowDown'
                ? layout.ratio + step
                : event.key === 'Home'
                  ? 0.15
                  : event.key === 'End'
                    ? 0.85
                    : undefined;
          if (ratio === undefined) return;
          event.preventDefault();
          update({ ratio: clampRatio(ratio) });
          persist();
        }}
      />
      {section(secondary.label, secondary.icon, true, secondary.render(context))}
    </div>
  );
}
