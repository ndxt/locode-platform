import { Figma, FileDown, FileUp, Loader2, Redo2, Save, Undo2 } from 'lucide-react';
import { TooltipButton } from '@shenbi/editor-ui';
import { useState, type ChangeEvent, type RefObject } from 'react';
import type { FigmaImportMode } from '@shenbi/figma-importer';
import type { AppMode, ScenarioKey } from '../preview-types';

interface Option<T extends string> {
  label: string;
  value: T;
}

interface PreviewToolbarProps {
  previewT: (...args: any[]) => string;
  appMode: AppMode;
  activeScenario: ScenarioKey;
  scenarioOptions: Option<ScenarioKey>[];
  onActiveScenarioChange: (scenario: ScenarioKey) => void;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onImportJSONFile: (event: ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  figmaFileInputRef?: RefObject<HTMLInputElement | null> | undefined;
  onImportFigmaFile?:
    | ((event: ChangeEvent<HTMLInputElement>, mode: FigmaImportMode) => void | Promise<void>)
    | undefined;
  onOpenFigmaImport?: (() => void) | undefined;
  onImportFigmaSample?: ((mode: FigmaImportMode) => void) | undefined;
  onExportJSON: () => void;
  onDownloadMarkdown?: (() => void) | undefined;
  showSaveAction?: boolean | undefined;
  showImportJSON?: boolean | undefined;
  showImportFigmaSample?: boolean | undefined;
  showExportJSON?: boolean | undefined;
  showDownloadMarkdown?: boolean | undefined;
  showHistoryActions?: boolean | undefined;
  isDirty: boolean;
  isSaving: boolean;
  canUndo: boolean;
  canRedo: boolean;
  shellGenerationLock: boolean;
  onSave: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

export function PreviewToolbar({
  previewT,
  appMode,
  activeScenario,
  scenarioOptions,
  onActiveScenarioChange,
  fileInputRef,
  onImportJSONFile,
  figmaFileInputRef,
  onImportFigmaFile,
  onOpenFigmaImport,
  onImportFigmaSample,
  onExportJSON,
  onDownloadMarkdown,
  showSaveAction = true,
  showImportJSON = true,
  showImportFigmaSample = true,
  showExportJSON = true,
  showDownloadMarkdown = false,
  showHistoryActions = true,
  isDirty: _isDirty,
  isSaving,
  canUndo,
  canRedo,
  shellGenerationLock,
  onSave,
  onUndo,
  onRedo,
}: PreviewToolbarProps) {
  const saveLabel = isSaving ? previewT('toolbar.saving') : previewT('toolbar.save');
  const [figmaModeMenuOpen, setFigmaModeMenuOpen] = useState(false);
  const [figmaImportMode, setFigmaImportMode] = useState<FigmaImportMode>('pixel');
  const canImportFigmaPackage = Boolean(figmaFileInputRef && onImportFigmaFile);
  const canImportFigma = Boolean(onOpenFigmaImport || onImportFigmaSample || canImportFigmaPackage);
  const handleOpenFigmaImport = () => {
    if (onOpenFigmaImport) {
      onOpenFigmaImport();
      return;
    }
    setFigmaModeMenuOpen((open) => !open);
  };
  const handleImportFigma = (mode: FigmaImportMode) => {
    setFigmaModeMenuOpen(false);
    if (canImportFigmaPackage) {
      setFigmaImportMode(mode);
      figmaFileInputRef?.current?.click();
      return;
    }
    onImportFigmaSample?.(mode);
  };

  return (
    <div className="flex items-center gap-2">
      {appMode === 'scenarios' ? (
        <>
          <span className="text-text-secondary" style={{ fontSize: '11px' }}>
            {previewT('scenario')}
          </span>
          <select
            className="h-7 w-[180px] rounded border border-border-ide bg-bg-panel px-2 text-text-primary outline-none transition-colors hover:bg-bg-activity-bar focus:border-blue-500"
            style={{ fontSize: '12px' }}
            aria-label={previewT('aria.scenarioSwitch')}
            value={activeScenario}
            onChange={(event) => onActiveScenarioChange(event.target.value as ScenarioKey)}
          >
            {scenarioOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </>
      ) : null}
      {appMode === 'shell' ? (
        <>
          {showImportJSON ? (
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              className="hidden"
              style={{ display: 'none' }}
              onChange={onImportJSONFile}
            />
          ) : null}
          {showImportFigmaSample && canImportFigmaPackage ? (
            <input
              ref={figmaFileInputRef}
              type="file"
              accept=".figma-import.zip,.zip,.json"
              className="hidden"
              style={{ display: 'none' }}
              onChange={(event) => onImportFigmaFile?.(event, figmaImportMode)}
            />
          ) : null}
          {showSaveAction ? (
            <TooltipButton
              label={previewT('toolbar.save')}
              tooltipLabel={saveLabel}
              aria-busy={isSaving}
              className="p-1.5 rounded text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary disabled:cursor-wait disabled:opacity-70"
              disabled={isSaving}
              onClick={() => {
                void onSave();
              }}
            >
              {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            </TooltipButton>
          ) : null}
          {showImportJSON ? (
            <>
              <TooltipButton
                label={previewT('toolbar.importJSON')}
                className="p-1.5 rounded text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
                onClick={() => fileInputRef.current?.click()}
              >
                <FileUp size={15} />
              </TooltipButton>
            </>
          ) : null}
          {showImportFigmaSample && canImportFigma ? (
            <div className="relative">
              <TooltipButton
                label={previewT('toolbar.importFigmaSample')}
                className="p-1.5 rounded text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
                aria-haspopup="menu"
                aria-expanded={figmaModeMenuOpen}
                onClick={handleOpenFigmaImport}
              >
                <Figma size={15} />
              </TooltipButton>
              {figmaModeMenuOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-50 mt-1 min-w-36 rounded border border-border-ide bg-bg-panel py-1 shadow-lg"
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="block w-full px-3 py-1.5 text-left text-xs text-text-primary transition-colors hover:bg-bg-activity-bar"
                    onClick={() => handleImportFigma('pixel')}
                  >
                    {previewT('toolbar.importFigmaPixel')}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="block w-full px-3 py-1.5 text-left text-xs text-text-primary transition-colors hover:bg-bg-activity-bar"
                    onClick={() => handleImportFigma('editable')}
                  >
                    {previewT('toolbar.importFigmaEditable')}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {showHistoryActions ? (
            <>
              <TooltipButton
                label={previewT('toolbar.undo')}
                className="p-1.5 rounded text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
                disabled={!canUndo || shellGenerationLock}
                onClick={onUndo}
              >
                <Undo2 size={15} />
              </TooltipButton>
              <TooltipButton
                label={previewT('toolbar.redo')}
                className="p-1.5 rounded text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
                disabled={!canRedo || shellGenerationLock}
                onClick={onRedo}
              >
                <Redo2 size={15} />
              </TooltipButton>
            </>
          ) : null}
          {showDownloadMarkdown && onDownloadMarkdown ? (
            <TooltipButton
              label={previewT('toolbar.downloadMarkdown')}
              className="p-1.5 rounded text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
              onClick={onDownloadMarkdown}
            >
              <FileDown size={15} />
            </TooltipButton>
          ) : null}
          {showExportJSON ? (
            <>
              <TooltipButton
                label={previewT('toolbar.exportJSON')}
                className="p-1.5 rounded text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
                onClick={onExportJSON}
              >
                <FileDown size={15} />
              </TooltipButton>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
