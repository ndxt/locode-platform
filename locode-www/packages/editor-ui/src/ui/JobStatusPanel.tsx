import { useCurrentLocale, useDisplayMessageState } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import React from 'react';
import { Info, Loader2, Play, RefreshCw, StopCircle, X } from 'lucide-react';

export interface JobRunRecord {
  runId: string;
  optApiId?: string;
  jobState?: string;
  triggerType?: string;
  businessDate?: string;
  beginTime?: string;
  endTime?: string;
  errorMessage?: string;
  retryAttempt?: number;
  nextRetryTime?: string;
  progressJson?: string;
  createTime?: string;
  lastUpdateTime?: string;
}

export interface JobStatusController {
  listRuns(optApiId: string): Promise<JobRunRecord[]>;
  cancel(runId: string): Promise<void>;
  trigger(optApiId: string): Promise<JobRunRecord | undefined>;
}

const JOB_POLL_INTERVAL_MS = 6000;

function isRunningOrPending(state: string | undefined): boolean {
  return state === 'RUNNING' || state === 'PENDING';
}

function jobStateLabel(state: string | undefined): string {
  switch (state) {
    case 'RUNNING':
      return i18n.t('contextUi.jobs.running', { ns: 'editorUi' });
    case 'PENDING':
      return i18n.t('contextUi.jobs.pending', { ns: 'editorUi' });
    case 'SUCCESS':
      return i18n.t('contextUi.jobs.success', { ns: 'editorUi' });
    case 'FAILED':
      return i18n.t('contextUi.jobs.failed', { ns: 'editorUi' });
    case 'CANCELLED':
      return i18n.t('contextUi.jobs.cancelled', { ns: 'editorUi' });
    default:
      return state ?? i18n.t('contextUi.jobs.unknown', { ns: 'editorUi' });
  }
}

function jobStateTone(
  state: string | undefined,
): 'running' | 'pending' | 'success' | 'error' | 'muted' {
  switch (state) {
    case 'RUNNING':
      return 'running';
    case 'PENDING':
      return 'pending';
    case 'SUCCESS':
      return 'success';
    case 'FAILED':
      return 'error';
    default:
      return 'muted';
  }
}

function sortRunsDesc(list: JobRunRecord[]): JobRunRecord[] {
  const timeOf = (run: JobRunRecord): number => {
    const raw = run.beginTime ?? run.endTime ?? run.createTime ?? run.lastUpdateTime;
    if (!raw) {
      return 0;
    }
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? raw.charCodeAt(0) : parsed;
  };
  return [...list].sort((a, b) => timeOf(b) - timeOf(a));
}

function formatProgressJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function JobStateBadge({ state, loading }: { state: string | undefined; loading?: boolean }) {
  useCurrentLocale();
  if (loading) {
    return (
      <span className="inline-flex h-6 items-center gap-1 rounded border border-border-ide bg-bg-canvas px-2 text-[12px] text-text-secondary">
        <Loader2 size={12} className="animate-spin" />{' '}
        {i18n.t('contextUi.jobs.loading', { ns: 'editorUi' })}
      </span>
    );
  }
  const tone = jobStateTone(state);
  const toneClass =
    tone === 'running'
      ? 'border-blue-200 bg-blue-50 text-blue-600'
      : tone === 'pending'
        ? 'border-amber-200 bg-amber-50 text-amber-600'
        : tone === 'success'
          ? 'border-emerald-200 bg-emerald-50 text-emerald-600'
          : tone === 'error'
            ? 'border-red-200 bg-red-50 text-red-600'
            : 'border-border-ide bg-bg-canvas text-text-secondary';
  const dotClass =
    tone === 'running'
      ? 'bg-blue-500'
      : tone === 'pending'
        ? 'bg-amber-500'
        : tone === 'success'
          ? 'bg-emerald-500'
          : tone === 'error'
            ? 'bg-red-500'
            : 'bg-text-muted';
  return (
    <span
      className={`inline-flex h-6 items-center gap-1.5 rounded border px-2 text-[12px] font-semibold ${toneClass}`}
    >
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${dotClass}`} />
      {jobStateLabel(state)}
    </span>
  );
}

export function JobStatusBar({
  optApiId,
  jobController,
}: {
  optApiId: string;
  jobController: JobStatusController;
}) {
  useCurrentLocale();
  const [runs, setRuns] = React.useState<JobRunRecord[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [actionPending, setActionPending] = React.useState(false);
  const [hint, setHint] = useDisplayMessageState();
  const [detailOpen, setDetailOpen] = React.useState(false);

  const refresh = React.useCallback(async () => {
    try {
      setLoading(true);
      const list = await jobController.listRuns(optApiId);
      setRuns(sortRunsDesc(list));
    } catch (error) {
      setHint(() =>
        i18n.t('contextUi.jobs.refreshFailed', {
          ns: 'editorUi',
          message: (error as Error)?.message ?? error,
        }),
      );
    } finally {
      setLoading(false);
    }
  }, [jobController, optApiId]);

  React.useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, JOB_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const activeRun = runs.find((run) => isRunningOrPending(run.jobState));
  const latestRun = runs[0];
  const statusText = activeRun
    ? i18n.t('contextUi.jobs.runningWithCount', {
        ns: 'editorUi',
        runId: activeRun.runId.slice(0, 12),
      })
    : latestRun
      ? i18n.t('contextUi.jobs.idleLast', {
          ns: 'editorUi',
          time: jobStateLabel(latestRun.jobState),
        })
      : i18n.t('contextUi.jobs.idleEmpty', { ns: 'editorUi' });

  const handleCancel = async () => {
    if (!activeRun) {
      return;
    }
    try {
      setActionPending(true);
      await jobController.cancel(activeRun.runId);
      setHint(() => i18n.t('contextUi.jobs.cancelling', { ns: 'editorUi' }));
      await refresh();
    } catch (error) {
      setHint(() =>
        i18n.t('contextUi.jobs.cancelFailed', {
          ns: 'editorUi',
          message: (error as Error)?.message ?? error,
        }),
      );
    } finally {
      setActionPending(false);
    }
  };

  const handleTrigger = async () => {
    try {
      setActionPending(true);
      await jobController.trigger(optApiId);
      setHint(() => i18n.t('contextUi.jobs.triggered', { ns: 'editorUi' }));
      await refresh();
    } catch (error) {
      setHint(() =>
        i18n.t('contextUi.jobs.triggerFailed', {
          ns: 'editorUi',
          message: (error as Error)?.message ?? error,
        }),
      );
    } finally {
      setActionPending(false);
    }
  };

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border-ide bg-bg-panel px-3 py-2 text-[12px]">
        <span className="font-semibold">{i18n.t('contextUi.jobs.status', { ns: 'editorUi' })}</span>
        <JobStateBadge
          state={(activeRun ?? latestRun)?.jobState}
          loading={loading && runs.length === 0}
        />
        <span className="min-w-0 truncate text-text-secondary">{statusText}</span>
        <div className="ml-auto flex items-center gap-2">
          {hint ? <span className="max-w-[220px] truncate text-text-secondary">{hint}</span> : null}
          {activeRun ? (
            <button
              type="button"
              disabled={actionPending}
              onClick={() => void handleCancel()}
              className="inline-flex h-7 items-center gap-1.5 rounded border border-red-200 bg-red-50 px-2 text-[12px] font-medium text-red-600 hover:bg-red-100 disabled:opacity-50"
            >
              <StopCircle size={13} /> {i18n.t('cancel', { ns: 'common' })}
            </button>
          ) : (
            <button
              type="button"
              disabled={actionPending}
              onClick={() => void handleTrigger()}
              className="inline-flex h-7 items-center gap-1.5 rounded border border-primary/30 bg-primary/10 px-2 text-[12px] font-medium text-primary hover:bg-primary/15 disabled:opacity-50"
            >
              <Play size={13} /> {i18n.t('contextUi.jobs.manualTrigger', { ns: 'editorUi' })}
            </button>
          )}
          <button
            type="button"
            onClick={() => setDetailOpen(true)}
            className="inline-flex h-7 items-center gap-1.5 rounded px-2 text-[12px] text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
          >
            <Info size={13} /> {i18n.t('contextUi.jobs.detail', { ns: 'editorUi' })}
          </button>
        </div>
      </div>
      {detailOpen ? (
        <JobRunDetailDrawer
          runs={runs}
          loading={loading}
          onClose={() => setDetailOpen(false)}
          onRefresh={() => void refresh()}
        />
      ) : null}
    </>
  );
}

function JobRunDetailDrawer({
  runs,
  loading,
  onClose,
  onRefresh,
}: {
  runs: JobRunRecord[];
  loading: boolean;
  onClose: () => void;
  onRefresh: () => void;
}) {
  useCurrentLocale();
  const [selectedId, setSelectedId] = React.useState<string | null>(runs[0]?.runId ?? null);
  const selected = runs.find((run) => run.runId === selectedId) ?? runs[0];

  React.useEffect(() => {
    if (!selectedId && runs[0]) {
      setSelectedId(runs[0].runId);
    }
  }, [runs, selectedId]);

  return (
    <div className="fixed inset-0 z-[1100] flex justify-end bg-black/30" onClick={onClose}>
      <div
        className="flex h-full w-[460px] max-w-[90vw] flex-col border-l border-border-ide bg-bg-panel shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-border-ide px-3">
          <span className="font-semibold">
            {i18n.t('contextUi.jobs.detail', { ns: 'editorUi' })}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex h-7 items-center gap-1.5 rounded px-2 text-[12px] text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />{' '}
              {i18n.t('refresh', { ns: 'common' })}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded text-text-secondary hover:bg-text-primary/5 hover:text-text-primary"
              aria-label={i18n.t('close', { ns: 'common' })}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-3">
          <div className="mb-2 text-[12px] font-medium text-text-secondary">
            {i18n.t('contextUi.jobs.runRecordsPrefix', { ns: 'editorUi' })}
            {runs.length}）
          </div>
          {runs.length > 0 ? (
            <div className="mb-3 flex flex-col gap-1">
              {runs.map((run) => (
                <button
                  key={run.runId}
                  type="button"
                  onClick={() => setSelectedId(run.runId)}
                  className={`flex items-center gap-2 rounded border px-2 py-1.5 text-left text-[12px] transition-colors ${
                    selected?.runId === run.runId
                      ? 'border-primary/30 bg-primary/10'
                      : 'border-border-ide hover:bg-text-primary/[0.03]'
                  }`}
                >
                  <JobStateBadge state={run.jobState} />
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-text-secondary">
                    {run.runId}
                  </span>
                  <span className="shrink-0 text-text-secondary">
                    {run.beginTime ?? run.createTime ?? '-'}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="mb-3 flex h-20 items-center justify-center rounded border border-dashed border-border-ide text-text-secondary">
              {i18n.t('contextUi.jobs.emptyRecords', { ns: 'editorUi' })}
            </div>
          )}

          {selected ? (
            <div className="rounded border border-border-ide bg-bg-canvas p-3">
              <div className="mb-2 flex items-center gap-2">
                <JobStateBadge state={selected.jobState} />
                <span className="font-mono text-[11px] text-text-secondary">{selected.runId}</span>
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                <InfoItem
                  label={i18n.t('contextUi.jobs.triggerType', { ns: 'editorUi' })}
                  value={selected.triggerType ?? '-'}
                />
                <InfoItem
                  label={i18n.t('contextUi.jobs.businessDate', { ns: 'editorUi' })}
                  value={selected.businessDate ?? '-'}
                />
                <InfoItem
                  label={i18n.t('contextUi.jobs.startTime', { ns: 'editorUi' })}
                  value={selected.beginTime ?? '-'}
                />
                <InfoItem
                  label={i18n.t('contextUi.jobs.endTime', { ns: 'editorUi' })}
                  value={selected.endTime ?? '-'}
                />
                <InfoItem
                  label={i18n.t('contextUi.jobs.retryCount', { ns: 'editorUi' })}
                  value={String(selected.retryAttempt ?? 0)}
                />
                <InfoItem
                  label={i18n.t('contextUi.jobs.nextRetry', { ns: 'editorUi' })}
                  value={selected.nextRetryTime ?? '-'}
                />
              </div>
              {selected.errorMessage ? (
                <div className="mt-2 rounded border border-red-200 bg-red-50 p-2 text-[12px] text-red-700">
                  <div className="mb-1 font-semibold">
                    {i18n.t('contextUi.jobs.errorInfo', { ns: 'editorUi' })}
                  </div>
                  <div className="whitespace-pre-wrap break-all">{selected.errorMessage}</div>
                </div>
              ) : null}
              {selected.progressJson ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-[12px] text-text-secondary">
                    {i18n.t('contextUi.jobs.progressInfo', { ns: 'editorUi' })}
                  </summary>
                  <pre className="mt-1 max-h-[200px] overflow-auto rounded border border-border-ide bg-bg-panel p-2 font-mono text-[11px] leading-5 text-blue-600">
                    {formatProgressJson(selected.progressJson)}
                  </pre>
                </details>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function InfoItem({
  label,
  value,
  className = '',
}: {
  label: string;
  value: string;
  className?: string;
}) {
  useCurrentLocale();
  return (
    <div className={`min-w-0 ${className}`}>
      <span className="text-text-secondary">{label}：</span>
      <span className="break-all font-medium">{value}</span>
    </div>
  );
}
