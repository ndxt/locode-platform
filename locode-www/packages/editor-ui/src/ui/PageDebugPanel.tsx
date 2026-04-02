import React from 'react';
import { Bug, PauseCircle, Play, SkipForward, Trash2 } from 'lucide-react';
import { i18n } from '@shenbi/i18n';
import { usePageDebugStore } from '../store/pageDebugStore';
import { DebugStateInspector } from './DebugStateInspector';
import { DebugTimeline, DebugStepDetail } from './DebugTimeline';

export function PageDebugPanel({
  fileId,
  fileName,
}: {
  fileId: string;
  fileName?: string;
}) {
  const fileState = usePageDebugStore((state) => state.files[fileId]);
  const continueExecution = usePageDebugStore((state) => state.continueExecution);
  const stepOverExecution = usePageDebugStore((state) => state.stepOverExecution);
  const clearTrace = usePageDebugStore((state) => state.clearTrace);
  const applyStateJson = usePageDebugStore((state) => state.applyStateJson);
  const refreshRuntimeSnapshot = usePageDebugStore((state) => state.refreshRuntimeSnapshot);

  const entries = fileState?.trace ?? [];
  const runtimeSnapshot = fileState?.runtimeSnapshot;
  const paused = Boolean(fileState?.currentPauseFrame);
  const currentActionKey = fileState?.currentActionKey ?? null;

  const [selectedEntryId, setSelectedEntryId] = React.useState<string | null>(null);
  const [showDetail, setShowDetail] = React.useState(true);

  // Auto-select latest entry
  React.useEffect(() => {
    if (entries.length === 0) {
      setSelectedEntryId(null);
      return;
    }
    const exists = selectedEntryId ? entries.some((entry) => entry.id === selectedEntryId) : false;
    if (!exists) {
      setSelectedEntryId(entries[entries.length - 1]!.id);
    }
  }, [entries, selectedEntryId]);

  const selectedEntry = React.useMemo(
    () => entries.find((entry) => entry.id === selectedEntryId) ?? entries[entries.length - 1],
    [entries, selectedEntryId],
  );

  // i18n
  const titleText = i18n.t('console.pageDebug.title', { ns: 'editorUi', defaultValue: 'Debug' });
  const continueText = i18n.t('console.pageDebug.continue', { ns: 'editorUi', defaultValue: 'Continue' });
  const stepOverText = i18n.t('console.pageDebug.stepOver', { ns: 'editorUi', defaultValue: 'Step Over' });
  const clearText = i18n.t('console.pageDebug.clear', { ns: 'editorUi', defaultValue: 'Clear' });
  const detailText = i18n.t('console.pageDebug.detail', { ns: 'editorUi', defaultValue: 'Step Detail' });

  const handleApplyState = (text: string) => applyStateJson(fileId, text);

  const handleRefreshSnapshot = () => refreshRuntimeSnapshot(fileId);

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-canvas text-[12px] text-text-primary">
      {/* ── Header ── */}
      <div className="flex items-center gap-3 border-b border-border-ide bg-bg-panel px-3 py-2">
        <div className="flex items-center gap-2">
          <Bug size={13} className="text-text-muted" />
          <span className="font-semibold">
            {titleText}
            {fileName ? ` · ${fileName}` : ''}
          </span>
        </div>

        <div
          className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            paused
              ? 'bg-amber-500/15 text-amber-400'
              : 'bg-emerald-500/15 text-emerald-400'
          }`}
        >
          {paused ? <PauseCircle size={11} /> : <Play size={11} />}
          <span>{paused ? 'Paused' : 'Running'}</span>
        </div>

        {currentActionKey ? (
          <span className="max-w-[200px] truncate rounded border border-border-ide bg-bg-activity-bar px-2 py-[2px] font-mono text-[10px] text-text-secondary">
            {currentActionKey}
          </span>
        ) : null}

        <div className="flex-1" />

        {/* Control buttons */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] transition-colors hover:bg-hover-bg disabled:opacity-40"
            disabled={!paused}
            onClick={() => continueExecution(fileId)}
          >
            <Play size={11} />
            {continueText}
          </button>
          <button
            type="button"
            className="flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] transition-colors hover:bg-hover-bg disabled:opacity-40"
            disabled={!paused}
            onClick={() => stepOverExecution(fileId)}
          >
            <SkipForward size={11} />
            {stepOverText}
          </button>
          <button
            type="button"
            className="flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] transition-colors hover:bg-hover-bg"
            onClick={() => clearTrace(fileId)}
          >
            <Trash2 size={11} />
            {clearText}
          </button>
        </div>
      </div>

      {/* ── Body: left/right split ── */}
      <div className="flex min-h-0 flex-1">
        {/* Left: State Inspector (~28%) */}
        <section className="flex min-h-0 w-[28%] min-w-[200px] flex-col border-r border-border-ide bg-bg-panel">
          <div className="flex items-center gap-2 border-b border-border-ide px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-text-muted">
            State Inspector
          </div>
          <DebugStateInspector
            snapshot={runtimeSnapshot}
            onApplyState={handleApplyState}
            onRefresh={handleRefreshSnapshot}
          />
        </section>

        {/* Right: Timeline + Detail (~72%) */}
        <section className="flex min-h-0 flex-1 flex-col bg-bg-canvas">
          {/* Timeline */}
          <div className="min-h-0 flex-1 overflow-hidden">
            <DebugTimeline
              entries={entries}
              selectedEntryId={selectedEntryId}
              onSelectEntry={(id) => setSelectedEntryId(id)}
            />
          </div>

          {/* Detail (collapsible) */}
          {showDetail ? (
            <div className="max-h-[40%] min-h-[80px] shrink-0 border-t border-border-ide bg-bg-panel">
              <div className="flex items-center gap-2 border-b border-border-ide px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                <span>{detailText}</span>
                <div className="flex-1" />
                <button
                  type="button"
                  onClick={() => setShowDetail(false)}
                  className="text-[10px] text-text-muted hover:text-text-primary"
                >
                  ×
                </button>
              </div>
              <DebugStepDetail entry={selectedEntry} />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowDetail(true)}
              className="shrink-0 border-t border-border-ide bg-bg-panel px-3 py-1 text-[10px] text-text-muted hover:text-text-primary"
            >
              ▲ {detailText}
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
