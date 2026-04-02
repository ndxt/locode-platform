import React from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle,
  Clock,
  Code,
  Globe,
  Layers,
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
    // This allows unique steps for repeated calls (different executionIds)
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
  if (status === 'error') return <AlertCircle size={14} className="text-red-400" />;
  if (status === 'paused') return <PauseCircle size={14} className="text-amber-400 animate-pulse" />;
  if (status === 'completed') return <CheckCircle size={14} className="text-emerald-400" />;
  
  // Pending — choose color by action type
  if (actionType === 'fetch') return <Globe size={14} className="text-sky-400" />;
  if (actionType === 'callMethod') return <Zap size={14} className="text-violet-400" />;
  if (actionType === 'setState') return <Layers size={14} className="text-amber-300" />;
  return <Activity size={14} className="text-text-muted" />;
}

function statusBadge(status: TimelineStep['status'], duration: number | null) {
  if (status === 'error') {
    return <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-[9px] font-bold text-red-400">ERROR</span>;
  }
  if (status === 'paused') {
    return <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-400 animate-pulse">PAUSED</span>;
  }
  if (status === 'completed' && duration !== null) {
    return (
      <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-bold text-emerald-400 border border-emerald-500/20">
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
      <div className="flex h-full flex-col items-center justify-center p-4 text-[11px] text-text-muted opacity-60">
        <PlayCircle size={32} className="text-text-muted/40 mb-3" />
        <div>{i18n.t('console.pageDebug.empty', { ns: 'editorUi', defaultValue: 'No action trace recorded.' })}</div>
        <div className="mt-1 text-[10px]">Interactions during debug mode will appear here</div>
      </div>
    );
  }

  return (
    <div ref={listRef} className="min-h-0 flex-1 overflow-auto bg-bg-canvas/30">
      <div className="flex flex-col">
        {steps.map((step) => {
          const active = step.entries.some((entry) => entry.id === selectedEntryId);
          const entry = step.primary;
          const depthIndent = entry.depth * 16;
          const isNested = entry.depth > 0;

          return (
            <div key={step.id} className="relative">
              {/* Hierarchical Connecting Line */}
              {isNested && (
                <div 
                  className="absolute left-0 top-0 bottom-0 w-px bg-border-ide/40"
                  style={{ marginLeft: `${depthIndent + 4}px`, left: '16px' }}
                />
              )}

              <button
                type="button"
                onClick={() => onSelectEntry(step.entries[step.entries.length - 1]!.id)}
                className={`group flex w-full items-start gap-3 border-b border-border-ide/50 px-4 py-3 text-left text-[12px] transition-all ${
                  active
                    ? 'bg-primary/10 border-l-[3px] border-l-primary'
                    : 'hover:bg-hover-bg border-l-[3px] border-l-transparent'
                } ${step.status === 'paused' ? 'bg-amber-500/5' : ''}`}
                style={{ paddingLeft: `${depthIndent + 16}px` }}
              >
                {/* Visual state indicator */}
                <div className="flex shrink-0 items-center justify-center pt-0.5">
                   {phaseIcon(step.status, entry.actionType)}
                </div>

                {/* Main Content Area */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-text-muted bg-bg-activity-bar px-1 rounded">
                      {formatTimestamp(entry.timestamp)}
                    </span>
                    <span className="font-bold text-text-primary tracking-tight">
                      {entry.actionType}
                    </span>
                    <span className="text-text-muted">·</span>
                    <span className="truncate font-mono text-[11px] text-sky-400/80">
                      {entry.actionKey}
                    </span>
                    <div className="flex-1" />
                    {statusBadge(step.status, step.duration)}
                  </div>

                  <div className="mt-1.5 flex items-center gap-2 overflow-hidden">
                    <div className="flex items-center gap-1 text-[10px] text-text-muted bg-bg-panel px-1.5 py-0.5 rounded border border-border-ide/30 max-w-full">
                       <Zap size={10} className="shrink-0" />
                       <span className="truncate">Scope: {scopeLabel(entry.scope)}</span>
                    </div>
                    
                    {/* Subtle Execution ID for debugging duplicates */}
                    <div className="flex items-center gap-1 font-mono text-[9px] text-text-muted/60 opacity-0 group-hover:opacity-100 transition-opacity">
                       <Code size={9} />
                       <span>ID: {entry.executionId.slice(0, 8)}...</span>
                    </div>
                  </div>

                  {/* Error Message */}
                  {step.status === 'error' && step.entries.find((e) => e.error) ? (
                    <div className="mt-2 rounded border border-red-500/20 bg-red-500/10 p-2 text-[11px] text-red-200 font-mono">
                       <div className="font-bold text-red-400 mb-1 flex items-center gap-1">
                          <AlertCircle size={12} /> Execution Error
                       </div>
                       {String((step.entries.find((e) => e.error)!).error)}
                    </div>
                  ) : null}
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
