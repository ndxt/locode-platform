import React from 'react';
import { Play, Square, Code2, ChevronRight, Share2 } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import { TooltipButton } from './FloatingTooltip';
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
  const { t } = useTranslation('editorUi');
  const startMenus = React.useMemo(
    () => menus?.filter((menu) => menu.target === 'toolbar-start') ?? [],
    [menus],
  );
  const endMenus = React.useMemo(
    () => menus?.filter((menu) => menu.target !== 'toolbar-start') ?? [],
    [menus],
  );
  const runLabel = runActive ? t('workbenchToolbar.stopDebug') : t('workbenchToolbar.run');
  const runtimePageLabel = canOpenRuntimePage
    ? t('workbenchToolbar.openRuntimePage')
    : t('workbenchToolbar.onlyPageFilesCanOpenRuntime');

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
        <TooltipButton
          label={runLabel}
          className={`p-1.5 rounded transition-colors ${
            runActive
              ? 'bg-primary/15 text-primary hover:bg-primary/20'
              : 'text-emerald-500 hover:bg-bg-activity-bar'
          }`}
          onClick={onRun}
        >
          {runActive ? (
            <Square size={13} fill="currentColor" />
          ) : (
            <Play size={14} fill="currentColor" />
          )}
        </TooltipButton>
        <ToolbarButton icon={Code2} onClick={onShowCode} label={t('workbenchToolbar.viewJson')} />
        <ToolbarButton
          icon={Share2}
          onClick={canOpenRuntimePage ? onOpenRuntimePage : undefined}
          disabled={!canOpenRuntimePage}
          label={runtimePageLabel}
        />
      </div>
    </div>
  );
}

function ToolbarButton({
  icon: Icon,
  active = false,
  onClick,
  label,
  disabled = false,
}: {
  icon: any;
  active?: boolean;
  onClick?: (() => void) | undefined;
  label: string;
  disabled?: boolean | undefined;
}) {
  return (
    <TooltipButton
      label={label}
      className={`
      p-1.5 rounded transition-colors border-0 bg-transparent
      ${disabled ? 'cursor-not-allowed text-text-muted opacity-50' : 'cursor-pointer'}
      ${active ? 'bg-bg-activity-bar text-primary' : 'text-text-secondary hover:bg-bg-activity-bar hover:text-text-primary'}
    `}
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
    >
      <Icon size={16} />
    </TooltipButton>
  );
}
