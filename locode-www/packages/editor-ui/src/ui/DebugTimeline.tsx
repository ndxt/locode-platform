import React from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle,
  Clock,
  Globe,
  PauseCircle,
  PlayCircle,
  Zap,
} from 'lucide-react';
import { i18n } from '@shenbi/i18n';
import type { PageDebugTraceEntry } from '../store/pageDebugStore';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
}

/** Merge before/after entries into logical "steps" for a cleaner timeline. */
interface TimelineStep {
  id: string;
  entries: PageDebugTraceEntry[];
  primary: PageDebugTraceEntry;
  status: 'pending' | 'completed' | 'error' | 'paused';
  duration: number | null;
}

function buildTimeline(entries: PageDebugTraceEntry[]): TimelineStep[] {
  const stepMap = new Map<string, TimelineStep>();
  const stepOrder: string[] = [];

  for (const entry of entries) {
    // Group by executionId + actionPath
    const groupKey = `${entry.executionId}:${entry.actionPath}`;
    let step = stepMap.get(groupKey);
    if (!step) {
      step = {
        id: entry.id,
        entries: [],
        primary: entry,
        status: 'pending',
        duration: null,
      };
      stepMap.set(groupKey, step);
      stepOrder.push(groupKey);
    }
    step.entries.push(entry);

    // Update status based on latest phase
    if (entry.phase === 'after') {
      step.status = 'completed';
      step.duration = entry.duration ?? null;
    } else if (entry.phase === 'error') {
      step.status = 'error';
      step.duration = entry.duration ?? null;
    } else if (entry.phase === 'pause') {
      step.status = 'paused';
    } else if (entry.phase === 'resume' && step.status === 'paused') {
      step.status = 'pending';
    }
  }

  return stepOrder.map((key) => stepMap.get(key)!);
}

// ---------------------------------------------------------------------------
// Visual helpers
// ---------------------------------------------------------------------------

function phaseIcon(status: TimelineStep['status'], actionType: string) {
  if (status === 'error') return <AlertCircle size={12} className="text-red-400" />;
  if (status === 'paused') return <PauseCircle size={12} className="text-amber-400 animate-pulse" />;
  if (status === 'completed') return <CheckCircle size={12} className="text-emerald-400" />;
  // Pending — choose by action type
  if (actionType === 'fetch') return <Globe size={12} className="text-sky-400" />;
  if (actionType === 'callMethod') return <Zap size={12} className="text-violet-400" />;
  if (actionType === 'setState') return <ArrowRight size={12} className="text-amber-300" />;
  return <Activity size={12} className="text-text-muted" />;
}

function statusBadge(status: TimelineStep['status'], duration: number | null) {
  if (status === 'error') {
    return <span className="rounded-full bg-red-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-red-400">ERROR</span>;
  }
  if (status === 'paused') {
    return <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-400 animate-pulse">PAUSED</span>;
  }
  if (status === 'completed' && duration !== null) {
    return (
      <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-medium text-emerald-400">
        {duration}ms
      </span>
    );
  }
  return null;
}

function scopeLabel(scope: PageDebugTraceEntry['scope']): string {
  if (scope.label) return scope.label;
  return scope.id;
}

function actionSummary(entry: PageDebugTraceEntry): string {
  const ctx = entry.contextSnapshot;
  switch (entry.actionType) {
    case 'setState': {
      // The key is usually available in the action — try to pull from the context
      return `setState`;
    }
    case 'callMethod':
      return `callMethod`;
    case 'fetch':
      return `fetch`;
    case 'condition':
      return `condition`;
    case 'loop':
      return `loop`;
    default:
      return entry.actionType;
  }
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

interface DebugTimelineProps {
  entries: PageDebugTraceEntry[];
  selectedEntryId: string | null;
  onSelectEntry: (id: string) => void;
}

export function DebugTimeline({ entries, selectedEntryId, onSelectEntry }: DebugTimelineProps) {
  const steps = React.useMemo(() => buildTimeline(entries), [entries]);
  const listRef = React.useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new entries
  React.useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [steps.length]);

  if (steps.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-[11px] text-text-muted">
        <div className="flex flex-col items-center gap-2">
          <PlayCircle size={20} className="text-text-muted" />
          {i18n.t('console.pageDebug.empty', { ns: 'editorUi', defaultValue: 'No action trace yet.' })}
        </div>
      </div>
    );
  }

  return (
    <div ref={listRef} className="min-h-0 flex-1 overflow-auto">
      {steps.map((step) => {
        const active = step.entries.some((entry) => entry.id === selectedEntryId);
        const entry = step.primary;
        const depthIndent = entry.depth * 16;

        return (
          <button
            key={step.id}
            type="button"
            onClick={() => onSelectEntry(step.entries[step.entries.length - 1]!.id)}
            className={`flex w-full items-start gap-2 border-b border-border-ide px-2 py-2 text-left text-[12px] transition-colors ${
              active
                ? 'bg-primary/8 border-l-2 border-l-primary'
                : 'hover:bg-hover-bg border-l-2 border-l-transparent'
            } ${step.status === 'paused' ? 'bg-amber-500/5' : ''}`}
            style={{ paddingLeft: `${depthIndent + 8}px` }}
          >
            {/* Timeline connector line */}
            <div className="flex shrink-0 flex-col items-center gap-0.5 pt-0.5">
              {phaseIcon(step.status, entry.actionType)}
              {step.status === 'paused' ? (
                <div className="h-4 w-px bg-amber-500/30" />
              ) : (
                <div className="h-4 w-px bg-border-ide" />
              )}
            </div>

            {/* Content */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-text-muted">
                  {formatTimestamp(entry.timestamp)}
                </span>
                <span className="font-semibold text-text-primary">{actionSummary(entry)}</span>
                {statusBadge(step.status, step.duration)}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[10px] text-text-muted">
                <span className="truncate">{scopeLabel(entry.scope)}</span>
                <span>·</span>
                <span className="truncate font-mono">{entry.actionKey}</span>
              </div>
              {step.status === 'error' && step.entries.find((e) => e.error) ? (
                <div className="mt-1 truncate rounded bg-red-500/10 px-1.5 py-0.5 text-[10px] text-red-400">
                  {String((step.entries.find((e) => e.error)!).error)}
                </div>
              ) : null}
            </div>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step Detail (companion to timeline)
// ---------------------------------------------------------------------------

export function DebugStepDetail({ entry }: { entry: PageDebugTraceEntry | undefined }) {
  if (!entry) {
    return (
      <div className="flex h-full items-center justify-center text-[11px] text-text-muted">
        {i18n.t('console.pageDebug.select', { ns: 'editorUi', defaultValue: 'Select a trace item.' })}
      </div>
    );
  }

  return (
    <div className="overflow-auto p-2">
      <div className="space-y-2">
        {/* Action info */}
        <div className="flex items-center gap-3">
          <div className="rounded border border-border-ide bg-bg-panel px-2 py-1">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">Action</div>
            <div className="mt-0.5 text-[12px] font-medium text-text-primary">{entry.actionType}</div>
          </div>
          <div className="rounded border border-border-ide bg-bg-panel px-2 py-1">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">Scope</div>
            <div className="mt-0.5 text-[12px] text-text-primary">
              {entry.scope.kind} · {scopeLabel(entry.scope)}
            </div>
          </div>
          <div className="rounded border border-border-ide bg-bg-panel px-2 py-1">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">Phase</div>
            <div className={`mt-0.5 text-[12px] font-semibold ${
              entry.phase === 'error' ? 'text-red-400' :
              entry.phase === 'pause' ? 'text-amber-400' :
              entry.phase === 'after' ? 'text-emerald-400' :
              entry.phase === 'resume' ? 'text-sky-400' :
              'text-text-secondary'
            }`}>
              {entry.phase}
            </div>
          </div>
        </div>

        {/* Error */}
        {entry.error !== undefined ? (
          <div className="rounded border border-red-900/40 bg-red-500/10 p-2">
            <div className="text-[10px] font-semibold text-red-300">Error</div>
            <pre className="mt-1 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-red-200">
              {JSON.stringify(entry.error, null, 2)}
            </pre>
          </div>
        ) : null}

        {/* Context Snapshot */}
        <div className="rounded border border-border-ide bg-bg-panel p-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">
            Context Snapshot
          </div>
          <pre className="mt-1 max-h-[200px] overflow-auto whitespace-pre-wrap font-mono text-[11px] text-text-secondary">
            {JSON.stringify(entry.contextSnapshot, null, 2)}
          </pre>
        </div>
      </div>
    </div>
  );
}
