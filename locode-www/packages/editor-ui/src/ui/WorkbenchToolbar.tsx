import React from 'react';
import { Play, Square, Code2, ChevronRight, Share2 } from 'lucide-react';
import { ToolbarMenus } from './ToolbarMenus';
import type { ToolbarMenuItem } from './ToolbarMenus';

interface WorkbenchToolbarProps {
  extra?: React.ReactNode;
  menus?: ToolbarMenuItem[];
  onRunMenuCommand?: (commandId: string) => void;
  breadcrumbItems?: { id: string; label: string }[];
  onBreadcrumbSelect?: ((nodeId: string) => void) | undefined;
  onBreadcrumbHover?: ((nodeId: string | null) => void) | undefined;
  onRun?: () => void;
  onShowCode?: () => void;
  onOpenRuntimePage?: () => void;
  runActive?: boolean;
  canOpenRuntimePage?: boolean;
}

export function WorkbenchToolbar({
  extra,
  menus,
  onRunMenuCommand,
  breadcrumbItems = [],
  onBreadcrumbSelect,
  onBreadcrumbHover,
  onRun,
  onShowCode,
  onOpenRuntimePage,
  runActive = false,
  canOpenRuntimePage = false,
}: WorkbenchToolbarProps) {
  const startMenus = React.useMemo(
    () => menus?.filter((menu) => menu.target === 'toolbar-start') ?? [],
    [menus],
  );
  const endMenus = React.useMemo(
    () => menus?.filter((menu) => menu.target !== 'toolbar-start') ?? [],
    [menus],
  );

  return (
    <div className="h-9 bg-bg-sidebar border-b border-border-ide flex items-center justify-between px-2 shrink-0">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {breadcrumbItems.length > 0 && (
          <div className="flex min-w-0 max-w-[55%] items-center gap-1 overflow-hidden rounded-md border border-border-ide bg-bg-panel px-2 py-1 text-[11px] text-text-secondary">
            {breadcrumbItems.map((item, index) => (
              <React.Fragment key={item.id}>
                {index > 0 && <ChevronRight size={12} />}
                <button
                  type="button"
                  className={`truncate hover:text-text-primary transition-colors cursor-pointer bg-transparent border-0 p-0 ${
                    index === breadcrumbItems.length - 1 ? 'text-text-primary' : ''
                  }`}
                  onClick={() => onBreadcrumbSelect?.(item.id)}
                  onMouseEnter={() => onBreadcrumbHover?.(item.id)}
                  onMouseLeave={() => onBreadcrumbHover?.(null)}
                >
                  {item.label}
                </button>
              </React.Fragment>
            ))}
          </div>
        )}

        {startMenus.length > 0 && onRunMenuCommand ? (
          <div className="flex items-center gap-1">
            <ToolbarMenus menus={startMenus} onRunCommand={onRunMenuCommand} />
          </div>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        {endMenus.length > 0 && onRunMenuCommand ? (
          <ToolbarMenus menus={endMenus} onRunCommand={onRunMenuCommand} />
        ) : null}
        {extra ? <div>{extra}</div> : null}
        <button
          className={`p-1.5 rounded transition-colors ${
            runActive
              ? 'bg-primary/15 text-primary hover:bg-primary/20'
              : 'text-emerald-500 hover:bg-bg-activity-bar'
          }`}
          title={runActive ? 'Stop Debug' : 'Run'}
          aria-label={runActive ? 'Stop Debug' : 'Run'}
          onClick={onRun}
        >
          {runActive ? (
            <Square size={13} fill="currentColor" />
          ) : (
            <Play size={14} fill="currentColor" />
          )}
        </button>
        <ToolbarButton icon={Code2} onClick={onShowCode} title="View JSON" />
        <ToolbarButton
          icon={Share2}
          onClick={canOpenRuntimePage ? onOpenRuntimePage : undefined}
          disabled={!canOpenRuntimePage}
          title={canOpenRuntimePage ? 'Open runtime page' : 'Only page files can open runtime'}
        />
      </div>
    </div>
  );
}

function ToolbarButton({
  icon: Icon,
  active = false,
  onClick,
  title,
  disabled = false,
}: {
  icon: any;
  active?: boolean;
  onClick?: (() => void) | undefined;
  title?: string | undefined;
  disabled?: boolean | undefined;
}) {
  return (
    <button
      type="button"
      className={`
      p-1.5 rounded transition-colors border-0 bg-transparent
      ${disabled ? 'cursor-not-allowed text-text-muted opacity-50' : 'cursor-pointer'}
      ${active ? 'bg-bg-activity-bar text-primary' : 'text-text-secondary hover:bg-bg-activity-bar hover:text-text-primary'}
    `}
      onClick={disabled ? undefined : onClick}
      title={title}
      aria-label={title}
      disabled={disabled}
    >
      <Icon size={16} />
    </button>
  );
}
