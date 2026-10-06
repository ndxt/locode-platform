import { i18n, useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import { ExternalLink, Frame, Play, Square } from 'lucide-react';
import type { DevicePreset } from '../canvas/constants';
import { CANVAS_ZOOM_PRESETS } from '../canvas/constants';

export interface DevicePreviewBarProps {
  presets: DevicePreset[];
  activeDeviceId: string;
  stageWidth: number;
  viewportMode: 'fixed' | 'content';
  widthMode: 'fixed' | 'fill';
  widthLabel: string;
  heightLabel: string;
  scale: number;
  showDeviceFrame: boolean;
  hasFrame: boolean;
  onSelectDevice: (id: string) => void;
  onChangeWidth: (w: number) => void;
  onChangeHeight: (h: number) => void;
  onToggleFrame: () => void;
  onSelectScale: (s: number) => void;
  onFit: () => void;
  onRun?: (() => void) | undefined;
  runActive?: boolean | undefined;
  onOpenRuntimePage?: (() => void) | undefined;
  showDeviceSelector?: boolean | undefined;
  allowDimensionEditing?: boolean | undefined;
}

/** Device preview bar: device preset switcher + dimensions + frame toggle */
export function DevicePreviewBar({
  presets,
  activeDeviceId,
  stageWidth,
  viewportMode,
  widthMode,
  widthLabel,
  heightLabel,
  scale,
  showDeviceFrame,
  hasFrame,
  onSelectDevice,
  onChangeWidth,
  onChangeHeight,
  onToggleFrame,
  onSelectScale,
  onFit,
  onRun,
  runActive = false,
  onOpenRuntimePage,
  showDeviceSelector = true,
  allowDimensionEditing = true,
}: DevicePreviewBarProps) {
  useCurrentLocale();
  const [editingWidth, setEditingWidth] = React.useState(false);
  const [widthInput, setWidthInput] = React.useState(String(stageWidth));
  const [editingHeight, setEditingHeight] = React.useState(false);
  const [heightInput, setHeightInput] = React.useState(heightLabel);
  const [zoomMenuOpen, setZoomMenuOpen] = React.useState(false);
  const zoomMenuRef = React.useRef<HTMLDivElement>(null);
  const canEditWidth = allowDimensionEditing && (viewportMode === 'fixed' || widthMode === 'fixed');
  const canEditHeight = allowDimensionEditing && viewportMode === 'fixed';

  React.useEffect(() => {
    if (!editingWidth) {
      setWidthInput(String(stageWidth));
    }
  }, [stageWidth, editingWidth]);

  React.useEffect(() => {
    if (!editingHeight) {
      setHeightInput(heightLabel);
    }
  }, [heightLabel, editingHeight]);

  const commitWidth = () => {
    const parsed = parseInt(widthInput, 10);
    if (!Number.isNaN(parsed) && parsed >= 200 && parsed <= 3840) {
      onChangeWidth(parsed);
      if (activeDeviceId !== 'custom') {
        onSelectDevice('custom');
      }
    } else {
      setWidthInput(String(stageWidth));
    }
    setEditingWidth(false);
  };

  const commitHeight = () => {
    const parsed = parseInt(heightInput, 10);
    if (!Number.isNaN(parsed) && parsed >= 200 && parsed <= 4320) {
      onChangeHeight(parsed);
    } else {
      setHeightInput(heightLabel);
    }
    setEditingHeight(false);
  };

  return (
    <div className="device-preview-bar">
      {showDeviceSelector ? (
        <>
          <div className="device-preview-bar__devices">
            {presets.map((preset) => {
              const Icon = preset.icon;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`device-preview-bar__device-btn${activeDeviceId === preset.id ? ' device-preview-bar__device-btn--active' : ''}`}
                  title={`${preset.label} (${preset.width}px)`}
                  onClick={() => onSelectDevice(preset.id)}
                >
                  <Icon size={13} />
                </button>
              );
            })}
          </div>
          <div className="device-preview-bar__sep" />
        </>
      ) : null}
      <div className="device-preview-bar__dims">
        {editingWidth ? (
          <input
            className="device-preview-bar__dim-input"
            value={widthInput}
            autoFocus
            onChange={(e) => setWidthInput(e.target.value)}
            onBlur={commitWidth}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitWidth();
              if (e.key === 'Escape') {
                setWidthInput(String(stageWidth));
                setEditingWidth(false);
              }
            }}
          />
        ) : (
          <span
            className={canEditWidth ? 'device-preview-bar__dim-editable' : undefined}
            onClick={() => {
              if (canEditWidth) {
                setEditingWidth(true);
              }
            }}
          >
            {widthLabel}
          </span>
        )}
        <span>×</span>
        {editingHeight ? (
          <input
            className="device-preview-bar__dim-input"
            value={heightInput}
            autoFocus
            onChange={(e) => setHeightInput(e.target.value)}
            onBlur={commitHeight}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitHeight();
              if (e.key === 'Escape') {
                setHeightInput(heightLabel);
                setEditingHeight(false);
              }
            }}
          />
        ) : (
          <span
            className={canEditHeight ? 'device-preview-bar__dim-editable' : undefined}
            onClick={() => {
              if (canEditHeight) {
                setEditingHeight(true);
              }
            }}
          >
            {heightLabel}
          </span>
        )}
        <span
          style={{ marginLeft: 4, opacity: 0.6, cursor: 'pointer', position: 'relative' }}
          onClick={() => setZoomMenuOpen((v) => !v)}
        >
          {Math.round(scale * 100)}%
          {zoomMenuOpen ? (
            <div
              ref={zoomMenuRef}
              className="canvas-zoom-hud__menu"
              role="menu"
              style={{
                position: 'absolute',
                left: '50%',
                transform: 'translateX(-50%)',
                top: 'calc(100% + 8px)',
                bottom: 'auto',
                right: 'auto',
              }}
            >
              {CANVAS_ZOOM_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="canvas-zoom-hud__menu-item"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectScale(preset);
                    setZoomMenuOpen(false);
                  }}
                >
                  {Math.round(preset * 100)}%
                </button>
              ))}
              <button
                type="button"
                className="canvas-zoom-hud__menu-item"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onFit();
                  setZoomMenuOpen(false);
                }}
              >
                {i18n.t('shellChrome.device.fit', { ns: 'editorUi' })}
              </button>
            </div>
          ) : null}
        </span>
      </div>
      {onRun || onOpenRuntimePage ? (
        <>
          <div className="device-preview-bar__sep" />
          <div className="device-preview-bar__actions">
            {onRun ? (
              <button
                type="button"
                className={`device-preview-bar__run${runActive ? ' device-preview-bar__run--active' : ''}`}
                onClick={onRun}
                title={
                  runActive
                    ? i18n.t('shellChrome.device.stop', { ns: 'editorUi' })
                    : i18n.t('shellChrome.device.run', { ns: 'editorUi' })
                }
                aria-label={
                  runActive
                    ? i18n.t('shellChrome.device.stop', { ns: 'editorUi' })
                    : i18n.t('shellChrome.device.run', { ns: 'editorUi' })
                }
              >
                {runActive ? (
                  <Square size={12} fill="currentColor" />
                ) : (
                  <Play size={13} fill="currentColor" />
                )}
              </button>
            ) : null}
            {onOpenRuntimePage ? (
              <button
                type="button"
                className="device-preview-bar__open-runtime"
                onClick={onOpenRuntimePage}
                title={i18n.t('shellChrome.device.openRuntime', { ns: 'editorUi' })}
                aria-label={i18n.t('shellChrome.device.openRuntime', { ns: 'editorUi' })}
              >
                <ExternalLink size={13} />
              </button>
            ) : null}
          </div>
        </>
      ) : null}
      {hasFrame ? (
        <>
          <div className="device-preview-bar__sep" />
          <button
            type="button"
            className={`device-preview-bar__frame-toggle${showDeviceFrame ? ' device-preview-bar__frame-toggle--active' : ''}`}
            onClick={onToggleFrame}
            title={i18n.t('shellChrome.device.toggleFrame', { ns: 'editorUi' })}
          >
            <Frame size={11} />
            <span>{i18n.t('shellChrome.device.frame', { ns: 'editorUi' })}</span>
          </button>
        </>
      ) : null}
    </div>
  );
}
