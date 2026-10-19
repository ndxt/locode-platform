import { i18n, useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { CANVAS_ZOOM_PRESETS } from '../canvas/constants';
import { CanvasMinimap, type MinimapModel } from './CanvasMinimap';

export interface CanvasChromeButtonProps {
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  onContextMenu?: React.MouseEventHandler<HTMLButtonElement> | undefined;
  onPointerCancel?: React.PointerEventHandler<HTMLButtonElement> | undefined;
  onPointerEnter?: React.PointerEventHandler<HTMLButtonElement> | undefined;
  onPointerLeave?: React.PointerEventHandler<HTMLButtonElement> | undefined;
  onPointerUp?: React.PointerEventHandler<HTMLButtonElement> | undefined;
  onPointerDown?: React.PointerEventHandler<HTMLButtonElement> | undefined;
  children: React.ReactNode;
}

export function CanvasChromeButton({
  title,
  active = false,
  disabled = false,
  onClick,
  onContextMenu,
  onPointerCancel,
  onPointerEnter,
  onPointerLeave,
  onPointerUp,
  onPointerDown,
  children,
}: CanvasChromeButtonProps) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      className={`canvas-chrome-button${active ? ' canvas-chrome-button--active' : ''}`}
      onContextMenu={onContextMenu}
      onPointerCancel={onPointerCancel}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onPointerUp={onPointerUp}
      onPointerDown={(event) => {
        event.stopPropagation();
        onPointerDown?.(event);
      }}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export interface CanvasZoomHudProps {
  scale: number;
  menuOpen: boolean;
  menuRef: React.RefObject<HTMLDivElement | null>;
  className?: string;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onToggleMenu: () => void;
  onSelectScale: (nextScale: number) => void;
  onFit: () => void;
  /** Whether to show the minimap visualization (default: true) */
  showMinimap?: boolean;
  minimapModel?: MinimapModel;
  onMinimapViewportChange?: ((position: { x: number; y: number }) => void) | undefined;
}

export function CanvasZoomHud({
  scale,
  menuOpen,
  menuRef,
  className,
  onZoomOut,
  onZoomIn,
  onToggleMenu,
  onSelectScale,
  onFit,
  showMinimap = true,
  minimapModel,
  onMinimapViewportChange,
}: CanvasZoomHudProps) {
  useCurrentLocale();
  const shouldRenderMinimap = showMinimap && Boolean(minimapModel);

  return (
    <div
      className={className ? `canvas-zoom-hud ${className}` : 'canvas-zoom-hud'}
      aria-label={i18n.t('shellChrome.zoom.controls', { ns: 'editorUi' })}
    >
      {menuOpen ? (
        <div
          ref={menuRef}
          className="canvas-zoom-hud__menu"
          role="menu"
          aria-label={i18n.t('shellChrome.zoom.presets', { ns: 'editorUi' })}
        >
          {CANVAS_ZOOM_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className="canvas-zoom-hud__menu-item"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => onSelectScale(preset)}
            >
              {Math.round(preset * 100)}%
            </button>
          ))}
          <button
            type="button"
            className="canvas-zoom-hud__menu-item"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={onFit}
          >
            {i18n.t('shellChrome.zoom.fit', { ns: 'editorUi' })}
          </button>
        </div>
      ) : null}
      {shouldRenderMinimap ? (
        <div
          className="canvas-zoom-hud__minimap"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <CanvasMinimap model={minimapModel!} onViewportChange={onMinimapViewportChange} />
        </div>
      ) : null}
      <div className="canvas-zoom-hud__controls">
        <CanvasChromeButton
          title={i18n.t('shellChrome.zoom.out', { ns: 'editorUi' })}
          onClick={onZoomOut}
        >
          <Minus size={14} />
        </CanvasChromeButton>
        <button
          type="button"
          className="canvas-zoom-hud__scale"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={onToggleMenu}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          {Math.round(scale * 100)}%
        </button>
        <CanvasChromeButton
          title={i18n.t('shellChrome.zoom.in', { ns: 'editorUi' })}
          onClick={onZoomIn}
        >
          <Plus size={14} />
        </CanvasChromeButton>
      </div>
    </div>
  );
}
