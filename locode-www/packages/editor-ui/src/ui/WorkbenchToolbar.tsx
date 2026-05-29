import React from 'react';
import { Code2, ChevronRight, ImageDown, Share2 } from 'lucide-react';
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
  onShowCode?: () => void;
  onExportImage?: (() => void | Promise<void>) | undefined;
  canExportImage?: boolean;
  onOpenRuntimePage?: () => void;
  canOpenRuntimePage?: boolean;
  showRuntimePageButton?: boolean;
}

export function WorkbenchToolbar({
  extra,
  menus,
  onRunMenuCommand,
  breadcrumbItems = [],
  onBreadcrumbSelect,
  onBreadcrumbHover,
  onShowCode,
  onExportImage,
  canExportImage = false,
  onOpenRuntimePage,
  canOpenRuntimePage = false,
  showRuntimePageButton = true,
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
        {onExportImage ? (
          <ToolbarButton
            icon={ImageDown}
            onClick={canExportImage ? () => void onExportImage() : undefined}
            disabled={!canExportImage}
            label={
              canExportImage
                ? t('workbenchToolbar.exportImage')
                : t('workbenchToolbar.exportImageUnavailable')
            }
          />
        ) : null}
        {onShowCode ? (
          <ToolbarButton icon={Code2} onClick={onShowCode} label={t('workbenchToolbar.viewJson')} />
        ) : null}
        {showRuntimePageButton ? (
          <ToolbarButton
            icon={Share2}
            onClick={canOpenRuntimePage ? onOpenRuntimePage : undefined}
            disabled={!canOpenRuntimePage}
            label={runtimePageLabel}
          />
        ) : null}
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
