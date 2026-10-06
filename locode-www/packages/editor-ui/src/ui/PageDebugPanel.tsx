import { useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import { Bug, PauseCircle, Play, RotateCcw, SkipForward, Sliders, Terminal } from 'lucide-react';
import { i18n } from '@shenbi/i18n';
import { usePageDebugStore } from '../store/pageDebugStore';
import { DebugStateInspector } from './DebugStateInspector';
import { DebugTimeline } from './DebugTimeline';
import { PageDebugParamsModal } from './PageDebugParamsModal';
import { DebugMethodRunner } from './DebugMethodRunner';

export function PageDebugPanel({ fileId, fileName }: { fileId: string; fileName?: string }) {
  useCurrentLocale();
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
  const [inspectionMode, setInspectionMode] = React.useState<'live' | 'history'>('live');
  const [isParamsModalOpen, setIsParamsModalOpen] = React.useState(false);
  const [isMethodRunnerOpen, setIsMethodRunnerOpen] = React.useState(false);

  // Handle entry selection from timeline
  const handleSelectEntry = (id: string) => {
    setSelectedEntryId(id);
    setInspectionMode('history');
  };

  const handleReturnToLive = () => {
    setInspectionMode('live');
    setSelectedEntryId(null);
  };

  // Find the snapshot to display
  const selectedEntry = React.useMemo(
    () => entries.find((entry) => entry.id === selectedEntryId),
    [entries, selectedEntryId],
  );

  React.useEffect(() => {
    if (selectedEntryId && !selectedEntry) {
      setSelectedEntryId(null);
      setInspectionMode('live');
    }
  }, [selectedEntryId, selectedEntry]);

  const activeSnapshot =
    inspectionMode === 'history' && selectedEntry
      ? ({
          state: selectedEntry.contextSnapshot?.state ?? {},
          computed: selectedEntry.contextSnapshot?.computed ?? {},
          dataSources: selectedEntry.contextSnapshot?.ds ?? {},
          updatedAt: selectedEntry.timestamp,
        } as any)
      : runtimeSnapshot;

  // i18n
  const titleText = i18n.t('console.pageDebug.title', { ns: 'editorUi', defaultValue: 'Debug' });
  const continueText = i18n.t('console.pageDebug.continue', {
    ns: 'editorUi',
    defaultValue: 'Continue',
  });
  const stepOverText = i18n.t('console.pageDebug.stepOver', {
    ns: 'editorUi',
    defaultValue: 'Step Over',
  });
  const clearText = i18n.t('console.pageDebug.clear', { ns: 'editorUi', defaultValue: 'Clear' });

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-canvas text-[12px] text-text-primary">
      {(runtimeSnapshot?.truncated || selectedEntry?.truncated) && (
        <div role="status">{i18n.t('shellChrome.pageDebug.truncated', { ns: 'editorUi' })}</div>
      )}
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
            paused ? 'bg-amber-500/15 text-amber-400' : 'bg-emerald-500/15 text-emerald-400'
          }`}
        >
          {paused ? <PauseCircle size={11} /> : <Play size={11} />}
          <span>{paused ? i18n.t('shellChrome.pageCanvas.paused', { ns: 'editorUi' }) : i18n.t('shellChrome.pageCanvas.running', { ns: 'editorUi' })}</span>
        </div>

        {currentActionKey && paused ? (
          <span className="max-w-[200px] truncate rounded border border-amber-500/30 bg-amber-500/5 px-2 py-[2px] font-mono text-[10px] text-amber-500 animate-pulse">
            {currentActionKey}
          </span>
        ) : null}

        <div className="flex-1" />

        {/* Control buttons */}
        <div className="flex items-center gap-2">
          {paused && (
            <>
              <button
                type="button"
                className="flex items-center gap-1.5 rounded border border-border-ide bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/20"
                onClick={() => continueExecution(fileId)}
              >
                <Play size={11} />
                {continueText}
              </button>
              <button
                type="button"
                className="flex items-center gap-1.5 rounded border border-border-ide bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/20"
                onClick={() => stepOverExecution(fileId)}
              >
                <SkipForward size={11} />
                {stepOverText}
              </button>
            </>
          )}
          <div className="mx-1 h-4 w-px bg-border-ide" />
          <button
            type="button"
            className="flex items-center gap-1.5 rounded border border-border-ide px-2.5 py-1 text-[11px] text-text-secondary transition-colors hover:bg-hover-bg hover:text-text-primary"
            onClick={() => clearTrace(fileId)}
          >
            <RotateCcw size={11} />
            {clearText}
          </button>
          <div className="mx-1 h-4 w-px bg-border-ide" />
          <button
            type="button"
            className="flex items-center gap-1.5 rounded bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/20"
            onClick={() => setIsMethodRunnerOpen(true)}
          >
            <Terminal size={11} />
            {i18n.t('shellChrome.pageDebug.runMethod', { ns: 'editorUi' })}
          </button>
          <button
            type="button"
            className="flex items-center gap-1.5 rounded bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/20"
            onClick={() => setIsParamsModalOpen(true)}
          >
            <Sliders size={11} />
            {i18n.t('shellChrome.pageDebug.mockParams', { ns: 'editorUi' })}
          </button>
        </div>
      </div>

      {/* ── Body: Two-column layout ── */}
      <div className="flex min-h-0 flex-1">
        {/* Left: State Inspector (~320px) */}
        <section className="flex min-h-0 w-[350px] shrink-0 flex-col border-r border-border-ide bg-bg-panel">
          <DebugStateInspector
            runtimeIdentity={fileState?.runtime}
            readLiveStateJson={() => usePageDebugStore.getState().readLiveStateJson(fileId)}
            snapshot={activeSnapshot}
            mode={inspectionMode}
            historyLabel={
              selectedEntry ? `${selectedEntry.actionType} · ${selectedEntry.actionKey}` : undefined
            }
            onReturnToLive={handleReturnToLive}
            onApplyState={(text) => applyStateJson(fileId, text)}
            onRefresh={() => refreshRuntimeSnapshot(fileId)}
          />
        </section>

        {/* Right: Timeline (Flexible) */}
        <section className="flex min-h-0 flex-1 flex-col bg-bg-canvas overflow-hidden">
          <DebugTimeline
            entries={entries}
            selectedEntryId={selectedEntryId}
            onSelectEntry={handleSelectEntry}
          />
        </section>
      </div>

      {isParamsModalOpen && (
        <PageDebugParamsModal fileId={fileId} onClose={() => setIsParamsModalOpen(false)} />
      )}
      {isMethodRunnerOpen && (
        <DebugMethodRunner fileId={fileId} onClose={() => setIsMethodRunnerOpen(false)} />
      )}
    </div>
  );
}
