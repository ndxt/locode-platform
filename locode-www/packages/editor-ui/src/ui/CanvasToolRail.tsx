import { i18n, useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import { Focus, Hand, LocateFixed, MousePointer2 } from 'lucide-react';
import type { CanvasToolMode } from '../canvas/types';
import { CanvasChromeButton } from './CanvasZoomHud';

export interface CanvasToolRailAction {
  id: string;
  title: string;
  icon: React.ReactNode;
  disabled?: boolean;
  onClick: () => void;
  onContextMenu?: React.MouseEventHandler<HTMLButtonElement> | undefined;
  onPointerCancel?: React.PointerEventHandler<HTMLButtonElement> | undefined;
  onPointerLeave?: React.PointerEventHandler<HTMLButtonElement> | undefined;
  onPointerUp?: React.PointerEventHandler<HTMLButtonElement> | undefined;
  onPointerDown?: React.PointerEventHandler<HTMLButtonElement> | undefined;
}

export interface CanvasToolRailProps {
  activeTool: CanvasToolMode;
  spacePanActive: boolean;
  focusSelectionDisabled: boolean;
  onSelectTool: () => void;
  onPanTool: () => void;
  onFit: () => void;
  onCenter: () => void;
  onFocusSelection: () => void;
  actions?: CanvasToolRailAction[];
}

export function CanvasToolRail({
  activeTool,
  spacePanActive,
  focusSelectionDisabled,
  onSelectTool,
  onPanTool,
  onFit,
  onCenter,
  onFocusSelection,
  actions,
}: CanvasToolRailProps) {
  useCurrentLocale();
  const effectivePan = spacePanActive || activeTool === 'pan';
  const effectiveSelect = !spacePanActive && activeTool === 'select';
  const secondaryActions: CanvasToolRailAction[] = actions ?? [
    {
      id: 'fit',
      title: i18n.t('shellChrome.tools.fit', { ns: 'editorUi' }),
      icon: <Focus size={14} />,
      onClick: onFit,
    },
    {
      id: 'center',
      title: i18n.t('shellChrome.tools.center', { ns: 'editorUi' }),
      icon: <LocateFixed size={14} />,
      onClick: onCenter,
    },
    {
      id: 'focus-selection',
      title: i18n.t('shellChrome.tools.focusSelection', { ns: 'editorUi' }),
      icon: <span className="canvas-tool-rail__focus-dot" aria-hidden="true" />,
      disabled: focusSelectionDisabled,
      onClick: onFocusSelection,
    },
  ];

  return (
    <div
      className="canvas-tool-rail"
      role="toolbar"
      aria-label={i18n.t('shellChrome.tools.title', { ns: 'editorUi' })}
    >
      <CanvasChromeButton
        title={i18n.t('shellChrome.tools.select', { ns: 'editorUi' })}
        active={effectiveSelect}
        onClick={onSelectTool}
      >
        <MousePointer2 size={14} />
      </CanvasChromeButton>
      <CanvasChromeButton
        title={i18n.t('shellChrome.tools.pan', { ns: 'editorUi' })}
        active={effectivePan}
        onClick={onPanTool}
      >
        <Hand size={14} />
      </CanvasChromeButton>
      <div className="canvas-tool-rail__divider" />
      {secondaryActions.map((action) => (
        <CanvasChromeButton
          key={action.id}
          title={action.title}
          {...(action.disabled !== undefined ? { disabled: action.disabled } : {})}
          onContextMenu={action.onContextMenu}
          onPointerCancel={action.onPointerCancel}
          onPointerLeave={action.onPointerLeave}
          onPointerUp={action.onPointerUp}
          onPointerDown={action.onPointerDown}
          onClick={action.onClick}
        >
          {action.icon}
        </CanvasChromeButton>
      ))}
    </div>
  );
}
