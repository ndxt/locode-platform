import React from 'react';
import {
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Clock,
  Loader2,
  Trash2,
} from 'lucide-react';
import { i18n } from '@shenbi/i18n';
import { useRuntimeLogStore, type RuntimeRequestLogEntry } from '../store/runtimeLogStore';

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
}

function formatDuration(duration?: number): string {
  if (duration === undefined) {
    return '--';
  }
  return `${duration}ms`;
}

function getEntryTitle(entry: RuntimeRequestLogEntry): string {
  if (entry.source === 'fetch' || entry.source === 'datasource') {
    const method = entry.request.method ?? 'GET';
    const url = entry.request.url ?? '/';
    const dataSource = entry.request.dataSource;
    return dataSource ? `${dataSource}: ${method} ${url}` : `${method} ${url}`;
  }
  const method = entry.request.method ?? 'GET';
  const path = entry.request.path ?? '/';
  const fileId = entry.request.gatewayFileId;
  return fileId ? `${fileId}: ${method} ${path}` : `${method} ${path}`;
}

function getEntryStatusTone(entry: RuntimeRequestLogEntry): 'running' | 'success' | 'error' {
  if (entry.phase === 'running') {
    return 'running';
  }
  if (entry.phase === 'error') {
    return 'error';
  }
  if (entry.status !== undefined && entry.status >= 400) {
    return 'error';
  }
  return 'success';
}

export function RuntimeLogsOutput({
  fileId,
  fileName,
}: {
  fileId: string;
  fileName?: string;
}) {
  const fileState = useRuntimeLogStore((state) => state.files[fileId]);
  const clearFileLogs = useRuntimeLogStore((state) => state.clearFileLogs);
  const entries = fileState?.entries ?? [];
  const runningCount = fileState?.runningCount ?? 0;
  const titleText = i18n.t('console.runtimeLogs.title', { ns: 'editorUi', defaultValue: 'Logs' });
  const countText = i18n.t('console.runtimeLogs.count', {
    ns: 'editorUi',
    count: entries.length,
    defaultValue: `${entries.length} entries`,
  });
  const runningText = i18n.t('console.runtimeLogs.running', {
    ns: 'editorUi',
    count: runningCount,
    defaultValue: `${runningCount} running`,
  });
  const idleText = i18n.t('console.runtimeLogs.idle', { ns: 'editorUi', defaultValue: 'Idle' });
  const clearText = i18n.t('console.runtimeLogs.clear', { ns: 'editorUi', defaultValue: 'Clear' });
  const emptyText = i18n.t('console.runtimeLogs.empty', {
    ns: 'editorUi',
    defaultValue: 'No logs for the current file.',
  });
  const selectHintText = i18n.t('console.runtimeLogs.selectHint', {
    ns: 'editorUi',
    defaultValue: 'Select a log entry to view details.',
  });
  const requestTitle = i18n.t('console.runtimeLogs.request', {
    ns: 'editorUi',
    defaultValue: 'Request',
  });
  const responseTitle = i18n.t('console.runtimeLogs.response', {
    ns: 'editorUi',
    defaultValue: 'Response',
  });
  const errorTitle = i18n.t('console.runtimeLogs.error', {
    ns: 'editorUi',
    defaultValue: 'Error',
  });

  const [selectedRequestId, setSelectedRequestId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (entries.length === 0) {
      setSelectedRequestId(null);
      return;
    }
    const currentExists = selectedRequestId
      ? entries.some((entry) => entry.requestId === selectedRequestId)
      : false;
    if (!currentExists) {
      setSelectedRequestId(entries[entries.length - 1]!.requestId);
    }
  }, [entries, selectedRequestId]);

  const selectedEntry = React.useMemo(
    () => entries.find((entry) => entry.requestId === selectedRequestId) ?? entries[entries.length - 1],
    [entries, selectedRequestId],
  );

  return (
    <div className="flex h-full flex-col overflow-hidden bg-bg-canvas text-[12px] text-text-primary">
      <div className="flex items-center gap-3 border-b border-border-ide bg-bg-panel px-3 py-2">
        <div className="font-semibold">
          {titleText}
          {fileName ? ` · ${fileName}` : ''}
        </div>
        <div className="flex items-center gap-1 text-text-muted">
          <Clock size={13} />
          <span>{countText}</span>
        </div>
        <div className="flex items-center gap-1 text-text-muted">
          {runningCount > 0 ? <Loader2 size={13} className="animate-spin text-primary" /> : <CheckCircle2 size={13} />}
          <span>{runningCount > 0 ? runningText : idleText}</span>
        </div>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => clearFileLogs(fileId)}
          className="flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
        >
          <Trash2 size={12} />
          {clearText}
        </button>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <div className="w-[360px] shrink-0 overflow-y-auto border-r border-border-ide bg-bg-panel">
          {entries.length === 0 ? (
            <div className="p-4 text-text-muted">{emptyText}</div>
          ) : (
            entries.map((entry) => {
              const tone = getEntryStatusTone(entry);
              const active = selectedEntry?.requestId === entry.requestId;
              return (
                <button
                  type="button"
                  key={entry.requestId}
                  onClick={() => setSelectedRequestId(entry.requestId)}
                  className={`flex w-full flex-col gap-1 border-b border-border-ide px-3 py-2 text-left transition-colors ${
                    active ? 'bg-primary/10' : 'hover:bg-bg-activity-bar'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {tone === 'running' ? (
                      <Loader2 size={13} className="animate-spin text-primary" />
                    ) : tone === 'error' ? (
                      <CircleAlert size={13} className="text-red-500" />
                    ) : (
                      <CheckCircle2 size={13} className="text-emerald-500" />
                    )}
                    <span className="truncate font-medium">{getEntryTitle(entry)}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-text-muted">
                    <span>{formatTime(entry.startedAt)}</span>
                    {entry.status !== undefined ? <span>HTTP {entry.status}</span> : null}
                    <span>{formatDuration(entry.duration)}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="flex-1 overflow-auto bg-bg-canvas p-4">
          {!selectedEntry ? (
            <div className="text-text-muted">{selectHintText}</div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2 border-b border-border-ide pb-2">
                <ChevronRight size={14} className="text-text-muted" />
                <span className="font-semibold">{getEntryTitle(selectedEntry)}</span>
                {selectedEntry.status !== undefined ? (
                  <span className="rounded bg-bg-panel px-2 py-[2px] text-[11px] text-text-secondary">
                    HTTP {selectedEntry.status}
                  </span>
                ) : null}
                <span className="text-[11px] text-text-muted">{formatDuration(selectedEntry.duration)}</span>
              </div>

              <section>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-secondary">{requestTitle}</div>
                <pre className="overflow-auto rounded border border-border-ide bg-bg-panel p-3 font-mono text-[12px]">
                  {JSON.stringify(selectedEntry.request, null, 2)}
                </pre>
              </section>

              {selectedEntry.response !== undefined ? (
                <section>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-secondary">{responseTitle}</div>
                  <pre className="overflow-auto rounded border border-border-ide bg-bg-panel p-3 font-mono text-[12px] text-emerald-400">
                    {JSON.stringify(selectedEntry.response, null, 2)}
                  </pre>
                </section>
              ) : null}

              {selectedEntry.error !== undefined ? (
                <section>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-secondary">{errorTitle}</div>
                  <pre className="overflow-auto rounded border border-border-ide bg-bg-panel p-3 font-mono text-[12px] text-red-400">
                    {JSON.stringify(selectedEntry.error, null, 2)}
                  </pre>
                </section>
              ) : null}

              {selectedEntry.traceLogs && selectedEntry.traceLogs.length > 0 ? (
                <section>
                  <details className="rounded border border-border-ide bg-bg-panel p-3">
                    <summary className="cursor-pointer select-none text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                      {i18n.t('console.runtimeLogs.trace', {
                        ns: 'editorUi',
                        count: selectedEntry.traceLogs.length,
                        defaultValue: `Gateway Trace (${selectedEntry.traceLogs.length})`,
                      })}
                    </summary>
                    <div className="mt-3 space-y-2">
                      {selectedEntry.traceLogs.map((log, index) => (
                        <div key={`${log.nodeId}-${index}`} className="rounded border border-border-ide bg-bg-canvas p-2">
                          <div className="flex items-center gap-2 text-[11px] text-text-secondary">
                            <span>[{log.nodeLabel}]</span>
                            <span>{log.kind}</span>
                            <span>+{log.duration}ms</span>
                          </div>
                          <div className="mt-1 break-all text-[12px]">{log.message}</div>
                        </div>
                      ))}
                    </div>
                  </details>
                </section>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
