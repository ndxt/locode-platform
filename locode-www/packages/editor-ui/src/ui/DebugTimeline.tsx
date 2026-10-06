import React from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle,
  ChevronDown,
  ChevronRight,
  Eye,
  Globe,
  Layers,
  PauseCircle,
  PlayCircle,
  Rocket,
  Zap,
} from 'lucide-react';
import { i18n, useCurrentLocale } from '@shenbi/i18n';
import type { PageDebugTraceEntry } from '../store/pageDebugStore';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface TimelineStep {
  id: string;
  entries: PageDebugTraceEntry[];
  primary: PageDebugTraceEntry;
  status: 'pending' | 'completed' | 'error' | 'paused';
  duration: number | null;
}

/** A complete execution flow (one executionId), displayed as a group. */
interface ExecutionGroup {
  executionId: string;
  rootScopeId: string;
  rootScopeKind: string;
  rootScopeLabel: string;
  timestamp: number;
  /** Steps in execution order, each with its depth for indentation. */
  steps: TimelineStep[];
  /** Scope transitions — maps step.id → new scope label when scope changes. */
  scopeTransitions: Map<string, { kind: string; label: string }>;
  totalDuration: number;
}

// ---------------------------------------------------------------------------
// Data Processing
// ---------------------------------------------------------------------------

function buildExecutionGroups(entries: PageDebugTraceEntry[]): ExecutionGroup[] {
  // Step 1: Merge before/after into steps
  const stepMap = new Map<string, TimelineStep>();
  const stepOrder: string[] = [];

  for (const entry of entries) {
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

  const allSteps = stepOrder.map((key) => stepMap.get(key)!);

  // Step 2: Group by executionId (maintains order within each execution)
  const execGroupMap = new Map<string, TimelineStep[]>();
  const execOrder: string[] = [];

  for (const step of allSteps) {
    const execId = step.primary.executionId;
    let arr = execGroupMap.get(execId);
    if (!arr) {
      arr = [];
      execGroupMap.set(execId, arr);
      execOrder.push(execId);
    }
    arr.push(step);
  }

  // Step 3: Build ExecutionGroup for each
  return execOrder.map((execId) => {
    const steps = execGroupMap.get(execId)!;
    const first = steps[0]!.primary;

    // Detect scope transitions
    const scopeTransitions = new Map<string, { kind: string; label: string }>();
    let prevScopeId = first.scope.id;
    for (const step of steps) {
      const curScopeId = step.primary.scope.id;
      if (curScopeId !== prevScopeId) {
        scopeTransitions.set(step.id, {
          kind: step.primary.scope.kind,
          label: step.primary.scope.label ?? curScopeId,
        });
        prevScopeId = curScopeId;
      }
    }

    const totalDuration = steps
      .filter((s) => s.primary.depth === 0)
      .reduce((sum, s) => sum + (s.duration ?? 0), 0);

    return {
      executionId: execId,
      rootScopeId: first.scope.id,
      rootScopeKind: first.scope.kind,
      rootScopeLabel: first.scope.label ?? first.scope.id,
      timestamp: first.timestamp,
      steps,
      scopeTransitions,
      totalDuration,
    };
  });
}

// ---------------------------------------------------------------------------
// Visual Helpers
// ---------------------------------------------------------------------------

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}`;
}

function scopeKindIcon(kind: string, size = 12) {
  switch (kind) {
    case 'lifecycle':
      return <Rocket size={size} className="text-emerald-400" />;
    case 'method':
      return <Zap size={size} className="text-violet-400" />;
    case 'watcher':
      return <Eye size={size} className="text-amber-400" />;
    case 'datasource':
      return <Globe size={size} className="text-sky-400" />;
    case 'event':
      return <Activity size={size} className="text-pink-400" />;
    default:
      return <Activity size={size} className="text-text-muted" />;
  }
}

function scopeKindLabel(kind: string): string {
  switch (kind) {
    case 'lifecycle':
      return i18n.t('console.timeline.scope.lifecycle', { ns: 'editorUi' });
    case 'method':
      return i18n.t('console.timeline.scope.method', { ns: 'editorUi' });
    case 'watcher':
      return i18n.t('console.timeline.scope.watcher', { ns: 'editorUi' });
    case 'datasource':
      return i18n.t('console.timeline.scope.datasource', { ns: 'editorUi' });
    case 'event':
      return i18n.t('console.timeline.scope.event', { ns: 'editorUi' });
    default:
      return kind;
  }
}

function stepStatusIcon(status: TimelineStep['status']) {
  switch (status) {
    case 'completed':
      return <CheckCircle size={12} className="text-emerald-400" />;
    case 'error':
      return <AlertCircle size={12} className="text-red-400" />;
    case 'paused':
      return <PauseCircle size={12} className="text-amber-400 animate-pulse" />;
    default:
      return <Activity size={12} className="text-text-muted animate-spin" />;
  }
}

function formatActionLabel(step: TimelineStep): string {
  const meta = step.primary.actionMeta;
  if (meta?.summary) return meta.summary;
  return step.primary.actionType;
}

function durationBadge(step: TimelineStep) {
  if (step.status === 'error') {
    return (
      <span className="rounded bg-red-500/15 px-1.5 text-[9px] font-bold text-red-400">
        {i18n.t('console.timeline.error', { ns: 'editorUi' })}
      </span>
    );
  }
  if (step.status === 'paused') {
    return (
      <span className="rounded bg-amber-500/15 px-1.5 text-[9px] font-bold text-amber-400 animate-pulse">
        {i18n.t('console.timeline.paused', { ns: 'editorUi' })}
      </span>
    );
  }
  if (step.status === 'completed' && step.duration !== null) {
    return (
      <span className="rounded bg-emerald-500/10 px-1.5 text-[9px] font-bold text-emerald-400">
        {step.duration}ms
      </span>
    );
  }
  return null;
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
  useCurrentLocale();
  const groups = React.useMemo(() => buildExecutionGroups(entries), [entries]);
  const listRef = React.useRef<HTMLDivElement>(null);
  const [collapsedGroups, setCollapsedGroups] = React.useState<Set<string>>(new Set());

  // Auto-scroll on new entries
  React.useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [entries.length]);

  const toggleGroup = (execId: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(execId)) next.delete(execId);
      else next.add(execId);
      return next;
    });
  };

  if (groups.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-4 text-text-muted opacity-60">
        <PlayCircle size={28} className="text-text-muted/40 mb-2" />
        <div className="text-[11px]">
          {i18n.t('console.pageDebug.empty', {
            ns: 'editorUi',
            defaultValue: 'No action trace recorded.',
          })}
        </div>
        <div className="mt-1 text-[10px]">
          {i18n.t('console.timeline.hint', { ns: 'editorUi' })}
        </div>
      </div>
    );
  }

  return (
    <div ref={listRef} className="min-h-0 flex-1 overflow-auto">
      {/* Virtual "Page Mounted" entry */}
      <div className="flex items-center gap-2 bg-emerald-500/5 border-b border-border-ide/40 px-4 py-1.5">
        <Rocket size={12} className="text-emerald-400" />
        <span className="text-[11px] font-bold text-emerald-400">
          {i18n.t('console.timeline.mounted', { ns: 'editorUi' })}
        </span>
        <span className="text-[10px] text-text-muted font-mono">
          {groups.length > 0 ? formatTimestamp(groups[0]!.timestamp) : ''}
        </span>
      </div>

      {groups.map((group, groupIndex) => {
        const isCollapsed = collapsedGroups.has(group.executionId);
        const hasError = group.steps.some((s) => s.status === 'error');
        const hasPaused = group.steps.some((s) => s.status === 'paused');

        return (
          <div key={group.executionId}>
            {/* Execution group header */}
            <button
              type="button"
              onClick={() => toggleGroup(group.executionId)}
              className={`flex w-full items-center gap-2 border-b border-border-ide/40 px-4 py-1.5 text-left transition-colors hover:bg-hover-bg ${
                hasError ? 'bg-red-500/5' : hasPaused ? 'bg-amber-500/5' : 'bg-bg-activity-bar/50'
              }`}
            >
              {isCollapsed ? (
                <ChevronRight size={12} className="text-text-muted shrink-0" />
              ) : (
                <ChevronDown size={12} className="text-text-muted shrink-0" />
              )}
              {scopeKindIcon(group.rootScopeKind)}
              <span className="text-[11px] font-bold text-text-primary">
                {group.rootScopeLabel}
              </span>
              <span className="text-[9px] text-text-muted bg-bg-panel px-1 rounded border border-border-ide/30">
                {scopeKindLabel(group.rootScopeKind)}
              </span>
              <span className="text-[10px] font-mono text-text-muted">
                {formatTimestamp(group.timestamp)}
              </span>
              <div className="flex-1" />
              <span className="text-[10px] text-text-muted">
                {i18n.t('console.timeline.steps', { ns: 'editorUi', count: group.steps.length })}
              </span>
              {group.totalDuration > 0 && (
                <span className="rounded bg-bg-panel px-1.5 text-[9px] font-bold text-text-secondary border border-border-ide/30">
                  {group.totalDuration}ms
                </span>
              )}
            </button>

            {/* Steps in this execution (with depth-based indentation) */}
            {!isCollapsed && (
              <div>
                {group.steps.map((step) => {
                  const active = step.entries.some((e) => e.id === selectedEntryId);
                  const lastEntry = step.entries[step.entries.length - 1]!;
                  const depthIndent = step.primary.depth * 16;
                  const scopeTransition = group.scopeTransitions.get(step.id);

                  return (
                    <React.Fragment key={step.id}>
                      {/* Inline scope transition label */}
                      {scopeTransition && (
                        <div
                          className="flex items-center gap-1.5 border-b border-border-ide/10 px-4 py-[3px] bg-bg-activity-bar/30"
                          style={{ paddingLeft: `${depthIndent + 28}px` }}
                        >
                          {scopeKindIcon(scopeTransition.kind, 10)}
                          <span className="text-[10px] font-bold text-text-muted">
                            {scopeTransition.label}
                          </span>
                          <span className="text-[9px] text-text-muted/60">
                            {scopeKindLabel(scopeTransition.kind)}
                          </span>
                        </div>
                      )}

                      {/* Step row */}
                      <button
                        type="button"
                        onClick={() => onSelectEntry(lastEntry.id)}
                        className={`flex w-full items-center gap-2 border-b border-border-ide/20 px-4 py-[5px] text-left text-[11px] transition-colors ${
                          active
                            ? 'bg-primary/10 border-l-[3px] border-l-primary'
                            : 'hover:bg-hover-bg/50 border-l-[3px] border-l-transparent'
                        } ${step.status === 'paused' ? 'bg-amber-500/5' : ''}`}
                        style={{ paddingLeft: `${depthIndent + 28}px` }}
                      >
                        {/* Status icon */}
                        <div className="shrink-0 w-4 flex items-center justify-center">
                          {stepStatusIcon(step.status)}
                        </div>

                        {/* Action type badge */}
                        <span className="shrink-0 rounded bg-bg-activity-bar px-1.5 py-[1px] text-[10px] font-bold text-text-secondary border border-border-ide/30">
                          {step.primary.actionType}
                        </span>

                        {/* Action description from meta */}
                        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-sky-400/80">
                          {formatActionLabel(step)}
                        </span>

                        {/* Duration / status badge */}
                        {durationBadge(step)}

                        {/* Error inline */}
                        {step.status === 'error' && step.entries.find((e) => e.error) ? (
                          <span className="max-w-[120px] truncate text-[9px] text-red-400">
                            {String(step.entries.find((e) => e.error)!.error)}
                          </span>
                        ) : null}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
