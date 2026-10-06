import { useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import {
  Activity,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Database,
  Pencil,
  RotateCcw,
  Zap,
} from 'lucide-react';
import { i18n } from '@shenbi/i18n';
import type { PageDebugRuntimeSnapshot } from '../store/pageDebugStore';

interface DebugStateInspectorProps {
  runtimeIdentity?: unknown;
  readLiveStateJson?: (() => string) | undefined;
  /** The snapshot to display (either live or historical) */
  snapshot: PageDebugRuntimeSnapshot | undefined;
  /** Whether we are currently looking at a historical snapshot */
  mode: 'live' | 'history';
  /** Label for history (e.g. the action that took this snapshot) */
  historyLabel?: string | undefined;
  /** Callback to return to live mode */
  onReturnToLive?: () => void;
  /** Called with the raw JSON text to apply as new state (only in live mode) */
  onApplyState: (text: string) => { ok: true } | { ok: false; error: string };
  onRefresh: () => void;
}

// ---------------------------------------------------------------------------
// Tree Node
// ---------------------------------------------------------------------------

interface TreeNodeProps {
  name: string;
  value: unknown;
  depth: number;
  changedKeys?: Set<string> | undefined;
  path: string;
}

function isExpandable(value: unknown): value is Record<string, unknown> | unknown[] {
  return value !== null && typeof value === 'object';
}

function formatPrimitive(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return `"${value}"`;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value);
}

function primitiveColorClass(value: unknown): string {
  if (value === null || value === undefined) return 'text-text-muted';
  if (typeof value === 'string') return 'text-emerald-400';
  if (typeof value === 'boolean') return 'text-sky-400';
  if (typeof value === 'number') return 'text-amber-300';
  return 'text-text-primary';
}

function getPreview(value: unknown): string {
  if (Array.isArray(value)) return `Array(${value.length})`;
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>);
    if (keys.length <= 3) return `{ ${keys.join(', ')} }`;
    return `{ ${keys.slice(0, 3).join(', ')}, … }`;
  }
  return formatPrimitive(value);
}

function TreeNode({ name, value, depth, changedKeys, path }: TreeNodeProps) {
  const [expanded, setExpanded] = React.useState(depth < 1);
  const expandable = isExpandable(value);
  const isChanged = changedKeys?.has(path);

  return (
    <div>
      <button
        type="button"
        className={`flex w-full items-center gap-1 py-[3px] text-left text-[12px] transition-colors hover:bg-hover-bg ${isChanged ? 'debug-state-flash' : ''}`}
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
        onClick={() => {
          if (expandable) setExpanded(!expanded);
        }}
      >
        {expandable ? (
          expanded ? (
            <ChevronDown size={10} className="shrink-0 text-text-muted" />
          ) : (
            <ChevronRight size={10} className="shrink-0 text-text-muted" />
          )
        ) : (
          <span className="inline-block w-[10px] shrink-0" />
        )}
        <span
          className={`shrink-0 font-semibold ${depth === 0 ? 'text-primary' : 'text-violet-400'}`}
        >
          {name}
        </span>
        <span className="text-text-muted">:</span>
        {expandable ? (
          <span className="truncate text-text-secondary">{getPreview(value)}</span>
        ) : (
          <span className={`truncate ${primitiveColorClass(value)}`}>{formatPrimitive(value)}</span>
        )}
      </button>
      {expandable && expanded ? (
        <div>
          {(Array.isArray(value) ? value : Object.entries(value as Record<string, unknown>)).map(
            (item, index) => {
              const childName = Array.isArray(value)
                ? String(index)
                : (item as [string, unknown])[0];
              const childValue = Array.isArray(value) ? item : (item as [string, unknown])[1];
              const childPath = `${path}.${childName}`;
              return (
                <TreeNode
                  key={childName}
                  name={childName}
                  value={childValue}
                  depth={depth + 1}
                  changedKeys={changedKeys}
                  path={childPath}
                />
              );
            },
          )}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export function DebugStateInspector({
  snapshot,
  mode,
  historyLabel,
  onReturnToLive,
  onApplyState,
  onRefresh,
  readLiveStateJson,
  runtimeIdentity,
}: DebugStateInspectorProps) {
  useCurrentLocale();
  const [editMode, setEditMode] = React.useState(false);
  const editRuntimeRef = React.useRef(runtimeIdentity);
  const [editDraft, setEditDraft] = React.useState('');
  React.useEffect(() => {
    setEditMode(false);
    setEditDraft('');
  }, [runtimeIdentity]);
  const [editError, setEditError] = React.useState<string | null>(null);
  const [changedKeys, setChangedKeys] = React.useState<Set<string>>(new Set());
  const prevSnapshotRef = React.useRef<Record<string, unknown> | null>(null);

  // Track changed keys when snapshot updates (only in live mode)
  React.useEffect(() => {
    if (!snapshot || mode === 'history') return;
    const currentState = snapshot.state;
    const prevState = prevSnapshotRef.current;
    if (prevState) {
      const changed = new Set<string>();
      const allKeys = new Set([...Object.keys(currentState), ...Object.keys(prevState)]);
      for (const key of allKeys) {
        if (JSON.stringify(currentState[key]) !== JSON.stringify(prevState[key])) {
          changed.add(`state.${key}`);
        }
      }
      if (changed.size > 0) {
        setChangedKeys(changed);
        const timer = window.setTimeout(() => setChangedKeys(new Set()), 1200);
        return () => window.clearTimeout(timer);
      }
    }
    prevSnapshotRef.current = { ...currentState };
    return undefined;
  }, [snapshot?.updatedAt, snapshot?.state, mode]);

  const handleEnterEdit = () => {
    if (mode === 'history' || (snapshot?.truncated && !readLiveStateJson)) return;
    editRuntimeRef.current = runtimeIdentity;
    try {
      setEditDraft(
        readLiveStateJson ? readLiveStateJson() : JSON.stringify(snapshot?.state ?? {}, null, 2),
      );
    } catch (error) {
      setEditError(String(error));
      return;
    }
    setEditError(null);
    setEditMode(true);
  };

  const handleApply = () => {
    if (editRuntimeRef.current !== runtimeIdentity) {
      setEditError(i18n.t('shellChrome.debugState.runtimeChanged', { ns: 'editorUi' }));
      return;
    }
    const result = onApplyState(editDraft);
    if (!result.ok) {
      setEditError(result.error);
      return;
    }
    setEditError(null);
    setEditMode(false);
    setEditDraft('');
    onRefresh();
  };

  const handleCancel = () => {
    setEditMode(false);
    setEditDraft('');
    setEditError(null);
  };

  if (!snapshot) {
    return (
      <div className="flex flex-1 items-center justify-center p-4 text-[11px] text-text-muted">
        {i18n.t('shellChrome.debugState.empty', { ns: 'editorUi' })}
      </div>
    );
  }

  const hasComputed = snapshot.computed && Object.keys(snapshot.computed).length > 0;
  const hasDS = snapshot.dataSources && Object.keys(snapshot.dataSources).length > 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Dynamic Header */}
      <div
        className={`flex items-center gap-2 border-b border-border-ide p-2 ${mode === 'history' ? 'bg-primary/10' : 'bg-bg-activity-bar'}`}
      >
        {mode === 'history' ? (
          <>
            <button
              onClick={onReturnToLive}
              className="group flex h-6 w-6 items-center justify-center rounded transition-colors hover:bg-primary/20"
              title={i18n.t('shellChrome.debugState.returnLive', { ns: 'editorUi' })}
            >
              <ArrowLeft size={14} className="text-primary" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] uppercase tracking-wide text-primary font-bold">
                {i18n.t('shellChrome.debugState.historical', { ns: 'editorUi' })}
              </div>
              <div className="truncate text-[11px] text-text-secondary">{historyLabel}</div>
            </div>
          </>
        ) : (
          <>
            <div className="flex-1">
              <div className="text-[10px] uppercase tracking-wide text-text-muted font-bold">
                {i18n.t('shellChrome.debugState.live', { ns: 'editorUi' })}
              </div>
              <div className="text-[11px] text-emerald-400 flex items-center gap-1">
                <span className="h-1 w-1 rounded-full bg-emerald-400 animate-pulse" />
                {i18n.t('shellChrome.debugState.synced', { ns: 'editorUi' })}
              </div>
            </div>
            {!editMode && (
              <button
                type="button"
                onClick={handleEnterEdit}
                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-text-muted transition-colors hover:bg-hover-bg hover:text-text-primary"
                title={i18n.t('shellChrome.debugState.edit', { ns: 'editorUi' })}
              >
                <Pencil size={10} />
              </button>
            )}
          </>
        )}
      </div>

      {/* Content */}
      <div className="min-h-0 flex-1 overflow-auto">
        {editMode ? (
          <div className="flex h-full min-h-0 flex-col p-2">
            <textarea
              value={editDraft}
              onChange={(event) => setEditDraft(event.target.value)}
              className="min-h-[120px] flex-1 resize-none rounded border border-border-ide bg-bg-panel p-2 font-mono text-[12px] outline-none focus:border-primary"
              spellCheck={false}
            />
            {editError ? <div className="mt-1 text-[11px] text-red-400">{editError}</div> : null}
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={handleApply}
                className="flex items-center gap-1 rounded bg-primary/20 px-2.5 py-1 text-[11px] font-medium text-primary transition-colors hover:bg-primary/30"
              >
                {i18n.t('shellChrome.debugState.apply', { ns: 'editorUi' })}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="flex items-center gap-1 rounded border border-border-ide px-2.5 py-1 text-[11px] text-text-secondary transition-colors hover:bg-hover-bg"
              >
                <RotateCcw size={10} />
                {i18n.t('shellChrome.debugState.cancel', { ns: 'editorUi' })}
              </button>
            </div>
          </div>
        ) : (
          <div className="py-2">
            {/* Sections */}
            <div className="mb-2 px-3 flex items-center gap-2 text-[10px] font-bold text-text-muted uppercase">
              <Activity size={10} /> {i18n.t('shellChrome.debugState.state', { ns: 'editorUi' })}
            </div>
            {Object.entries(snapshot.state).map(([key, value]) => (
              <TreeNode
                key={key}
                name={key}
                value={value}
                depth={0}
                changedKeys={changedKeys}
                path={`state.${key}`}
              />
            ))}

            {hasComputed && (
              <>
                <div className="mt-4 mb-2 px-3 flex items-center gap-2 text-[10px] font-bold text-text-muted uppercase border-t border-border-ide/50 pt-3">
                  <Zap size={10} /> {i18n.t('shellChrome.debugState.computed', { ns: 'editorUi' })}
                </div>
                {Object.entries(snapshot.computed).map(([key, value]) => (
                  <TreeNode key={key} name={key} value={value} depth={0} path={`computed.${key}`} />
                ))}
              </>
            )}

            {hasDS && (
              <>
                <div className="mt-4 mb-2 px-3 flex items-center gap-2 text-[10px] font-bold text-text-muted uppercase border-t border-border-ide/50 pt-3">
                  <Database size={10} />{' '}
                  {i18n.t('shellChrome.debugState.sources', { ns: 'editorUi' })}
                </div>
                {Object.entries(snapshot.dataSources).map(([key, value]) => (
                  <TreeNode key={key} name={key} value={value} depth={0} path={`ds.${key}`} />
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
