import React from 'react';
import { Bug, ChevronRight, PauseCircle, Play, SkipForward, Trash2 } from 'lucide-react';
import { i18n } from '@shenbi/i18n';
import { usePageDebugStore } from '../store/pageDebugStore';

type RuntimeDataTab = 'state' | 'computed' | 'datasource';

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
}

function phaseTone(phase: string): string {
  switch (phase) {
    case 'pause':
      return 'text-amber-400';
    case 'resume':
      return 'text-sky-400';
    case 'error':
      return 'text-red-400';
    case 'after':
      return 'text-emerald-400';
    default:
      return 'text-text-secondary';
  }
}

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
  const [dataTab, setDataTab] = React.useState<RuntimeDataTab>('state');
  const [stateDraft, setStateDraft] = React.useState('{}');
  const [stateDirty, setStateDirty] = React.useState(false);
  const [stateError, setStateError] = React.useState<string | null>(null);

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

  React.useEffect(() => {
    if (!runtimeSnapshot || stateDirty) {
      return;
    }
    setStateDraft(JSON.stringify(runtimeSnapshot.state ?? {}, null, 2));
  }, [runtimeSnapshot?.updatedAt, runtimeSnapshot?.state, stateDirty]);

  const selectedEntry = React.useMemo(
    () => entries.find((entry) => entry.id === selectedEntryId) ?? entries[entries.length - 1],
    [entries, selectedEntryId],
  );

  const titleText = i18n.t('console.pageDebug.title', { ns: 'editorUi', defaultValue: 'Debug' });
  const traceText = i18n.t('console.pageDebug.trace', { ns: 'editorUi', defaultValue: 'Actions Trace' });
  const detailText = i18n.t('console.pageDebug.detail', { ns: 'editorUi', defaultValue: 'Step Detail' });
  const runtimeText = i18n.t('console.pageDebug.runtime', { ns: 'editorUi', defaultValue: 'Runtime Data' });
  const continueText = i18n.t('console.pageDebug.continue', { ns: 'editorUi', defaultValue: 'Continue' });
  const stepOverText = i18n.t('console.pageDebug.stepOver', { ns: 'editorUi', defaultValue: 'Step Over' });
  const clearText = i18n.t('console.pageDebug.clear', { ns: 'editorUi', defaultValue: 'Clear' });
  const emptyText = i18n.t('console.pageDebug.empty', { ns: 'editorUi', defaultValue: 'No action trace yet.' });
  const selectText = i18n.t('console.pageDebug.select', { ns: 'editorUi', defaultValue: 'Select a trace item.' });
  const stateTabText = i18n.t('console.pageDebug.state', { ns: 'editorUi', defaultValue: 'State' });
  const computedTabText = i18n.t('console.pageDebug.computed', { ns: 'editorUi', defaultValue: 'Computed' });
  const dsTabText = i18n.t('console.pageDebug.datasource', { ns: 'editorUi', defaultValue: 'DataSources' });
  const applyText = i18n.t('console.pageDebug.apply', { ns: 'editorUi', defaultValue: 'Apply' });
  const resetText = i18n.t('console.pageDebug.reset', { ns: 'editorUi', defaultValue: 'Reset' });

  const handleApplyState = () => {
    const result = applyStateJson(fileId, stateDraft);
    if (!result.ok) {
      setStateError(result.error);
      return;
    }
    setStateError(null);
    setStateDirty(false);
    refreshRuntimeSnapshot(fileId);
  };

  const handleResetStateDraft = () => {
    setStateDraft(JSON.stringify(runtimeSnapshot?.state ?? {}, null, 2));
    setStateError(null);
    setStateDirty(false);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-canvas text-[12px] text-text-primary">
      <div className="flex items-center gap-3 border-b border-border-ide bg-bg-panel px-3 py-2">
        <div className="font-semibold">
          {titleText}
          {fileName ? ` · ${fileName}` : ''}
        </div>
        <div className={`flex items-center gap-1 ${paused ? 'text-amber-400' : 'text-emerald-400'}`}>
          {paused ? <PauseCircle size={13} /> : <Play size={13} />}
          <span>{paused ? 'Paused' : 'Running'}</span>
        </div>
        {currentActionKey ? (
          <span className="truncate rounded border border-border-ide bg-bg-activity-bar px-2 py-[2px] text-[11px] text-text-secondary">
            {currentActionKey}
          </span>
        ) : null}
        <div className="flex-1" />
        <button
          type="button"
          className="flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] transition-colors hover:bg-bg-activity-bar"
          disabled={!paused}
          onClick={() => continueExecution(fileId)}
        >
          <Play size={12} />
          {continueText}
        </button>
        <button
          type="button"
          className="flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] transition-colors hover:bg-bg-activity-bar"
          disabled={!paused}
          onClick={() => stepOverExecution(fileId)}
        >
          <SkipForward size={12} />
          {stepOverText}
        </button>
        <button
          type="button"
          className="flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] transition-colors hover:bg-bg-activity-bar"
          onClick={() => clearTrace(fileId)}
        >
          <Trash2 size={12} />
          {clearText}
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        <section className="flex min-h-0 w-[34%] flex-col border-r border-border-ide bg-bg-panel">
          <div className="flex items-center gap-2 border-b border-border-ide px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
            <Bug size={12} />
            {traceText}
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {entries.length === 0 ? (
              <div className="p-4 text-text-muted">{emptyText}</div>
            ) : (
              entries.map((entry) => {
                const active = selectedEntry?.id === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedEntryId(entry.id)}
                    className={`w-full border-b border-border-ide px-3 py-2 text-left transition-colors ${
                      active ? 'bg-primary/10' : 'hover:bg-bg-activity-bar'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`${phaseTone(entry.phase)} font-semibold`}>{entry.phase}</span>
                      <span className="truncate text-text-primary">{entry.actionType}</span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-text-muted">
                      <span>{formatTimestamp(entry.timestamp)}</span>
                      <span>{entry.scope.id}</span>
                      <span>depth:{entry.depth}</span>
                    </div>
                    <div className="mt-1 truncate text-[11px] text-text-secondary">{entry.actionPath}</div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        <section className="flex min-h-0 w-[33%] flex-col border-r border-border-ide bg-bg-canvas">
          <div className="flex items-center gap-2 border-b border-border-ide px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
            <ChevronRight size={12} />
            {detailText}
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-3">
            {!selectedEntry ? (
              <div className="text-text-muted">{selectText}</div>
            ) : (
              <div className="space-y-3">
                <div className="rounded border border-border-ide bg-bg-panel p-2">
                  <div className="text-[11px] text-text-secondary">Action</div>
                  <div className="mt-1 font-medium text-text-primary">{selectedEntry.actionType}</div>
                  <div className="mt-1 text-[11px] text-text-muted">{selectedEntry.actionKey}</div>
                </div>
                <div className="rounded border border-border-ide bg-bg-panel p-2">
                  <div className="text-[11px] text-text-secondary">Scope</div>
                  <div className="mt-1">{selectedEntry.scope.kind} · {selectedEntry.scope.id}</div>
                </div>
                {selectedEntry.error !== undefined ? (
                  <div className="rounded border border-red-900/40 bg-red-500/10 p-2">
                    <div className="text-[11px] font-semibold text-red-300">Error</div>
                    <pre className="mt-1 overflow-auto whitespace-pre-wrap font-mono text-[12px] text-red-200">
                      {JSON.stringify(selectedEntry.error, null, 2)}
                    </pre>
                  </div>
                ) : null}
                <div className="rounded border border-border-ide bg-bg-panel p-2">
                  <div className="text-[11px] text-text-secondary">Context Snapshot</div>
                  <pre className="mt-1 overflow-auto whitespace-pre-wrap font-mono text-[12px]">
                    {JSON.stringify(selectedEntry.contextSnapshot, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="flex min-h-0 w-[33%] flex-col bg-bg-canvas">
          <div className="flex items-center gap-2 border-b border-border-ide px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
            {runtimeText}
          </div>
          <div className="flex items-center gap-2 border-b border-border-ide px-3 py-2">
            <button
              type="button"
              onClick={() => setDataTab('state')}
              className={`rounded px-2 py-1 text-[11px] ${dataTab === 'state' ? 'bg-primary/20 text-primary' : 'text-text-secondary hover:bg-bg-activity-bar'}`}
            >
              {stateTabText}
            </button>
            <button
              type="button"
              onClick={() => setDataTab('computed')}
              className={`rounded px-2 py-1 text-[11px] ${dataTab === 'computed' ? 'bg-primary/20 text-primary' : 'text-text-secondary hover:bg-bg-activity-bar'}`}
            >
              {computedTabText}
            </button>
            <button
              type="button"
              onClick={() => setDataTab('datasource')}
              className={`rounded px-2 py-1 text-[11px] ${dataTab === 'datasource' ? 'bg-primary/20 text-primary' : 'text-text-secondary hover:bg-bg-activity-bar'}`}
            >
              {dsTabText}
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-3">
            {dataTab === 'state' ? (
              <div className="flex h-full min-h-0 flex-col">
                <textarea
                  value={stateDraft}
                  onChange={(event) => {
                    setStateDraft(event.target.value);
                    setStateDirty(true);
                  }}
                  className="min-h-[160px] flex-1 resize-none rounded border border-border-ide bg-bg-panel p-2 font-mono text-[12px] outline-none focus:border-primary"
                  spellCheck={false}
                />
                {stateError ? <div className="mt-2 text-[11px] text-red-400">{stateError}</div> : null}
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleApplyState}
                    className="rounded border border-border-ide px-2 py-1 text-[11px] transition-colors hover:bg-bg-activity-bar"
                  >
                    {applyText}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetStateDraft}
                    className="rounded border border-border-ide px-2 py-1 text-[11px] transition-colors hover:bg-bg-activity-bar"
                  >
                    {resetText}
                  </button>
                </div>
              </div>
            ) : dataTab === 'computed' ? (
              <pre className="overflow-auto whitespace-pre-wrap font-mono text-[12px]">
                {JSON.stringify(runtimeSnapshot?.computed ?? {}, null, 2)}
              </pre>
            ) : (
              <pre className="overflow-auto whitespace-pre-wrap font-mono text-[12px]">
                {JSON.stringify(runtimeSnapshot?.dataSources ?? {}, null, 2)}
              </pre>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
