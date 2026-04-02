import React from 'react';
import { ChevronDown, ChevronRight, Pencil, RotateCcw } from 'lucide-react';
import { i18n } from '@shenbi/i18n';
import type { PageDebugRuntimeSnapshot } from '../store/pageDebugStore';

type DataTab = 'state' | 'computed' | 'datasource';

interface DebugStateInspectorProps {
  snapshot: PageDebugRuntimeSnapshot | undefined;
  /** Called with the raw JSON text to apply as new state. */
  onApplyState: (text: string) => { ok: true } | { ok: false; error: string };
  onRefresh: () => void;
}

// ---------------------------------------------------------------------------
// Tree Node — renders a single key/value with expand/collapse for objects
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
        <span className="shrink-0 font-semibold text-violet-400">{name}</span>
        <span className="text-text-muted">:</span>
        {expandable ? (
          <span className="truncate text-text-secondary">{getPreview(value)}</span>
        ) : (
          <span className={`truncate ${primitiveColorClass(value)}`}>
            {formatPrimitive(value)}
          </span>
        )}
      </button>
      {expandable && expanded ? (
        <div>
          {(Array.isArray(value) ? value : Object.entries(value as Record<string, unknown>)).map(
            (item, index) => {
              const childName = Array.isArray(value) ? String(index) : (item as [string, unknown])[0];
              const childValue = Array.isArray(value)
                ? item
                : (item as [string, unknown])[1];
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

export function DebugStateInspector({ snapshot, onApplyState, onRefresh }: DebugStateInspectorProps) {
  const [dataTab, setDataTab] = React.useState<DataTab>('state');
  const [editMode, setEditMode] = React.useState(false);
  const [editDraft, setEditDraft] = React.useState('');
  const [editError, setEditError] = React.useState<string | null>(null);
  const [changedKeys, setChangedKeys] = React.useState<Set<string>>(new Set());
  const prevSnapshotRef = React.useRef<Record<string, unknown> | null>(null);

  // Track changed keys when snapshot updates
  React.useEffect(() => {
    if (!snapshot) return;
    const currentState = snapshot.state;
    const prevState = prevSnapshotRef.current;
    if (prevState) {
      const changed = new Set<string>();
      const allKeys = new Set([...Object.keys(currentState), ...Object.keys(prevState)]);
      for (const key of allKeys) {
        if (JSON.stringify(currentState[key]) !== JSON.stringify(prevState[key])) {
          changed.add(`root.${key}`);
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
  }, [snapshot?.updatedAt, snapshot?.state]);

  const handleEnterEdit = () => {
    const data =
      dataTab === 'state'
        ? snapshot?.state
        : dataTab === 'computed'
          ? snapshot?.computed
          : snapshot?.dataSources;
    setEditDraft(JSON.stringify(data ?? {}, null, 2));
    setEditError(null);
    setEditMode(true);
  };

  const handleApply = () => {
    const result = onApplyState(editDraft);
    if (!result.ok) {
      setEditError(result.error);
      return;
    }
    setEditError(null);
    setEditMode(false);
    onRefresh();
  };

  const handleCancel = () => {
    setEditMode(false);
    setEditError(null);
  };

  const stateTabText = i18n.t('console.pageDebug.state', { ns: 'editorUi', defaultValue: 'State' });
  const computedTabText = i18n.t('console.pageDebug.computed', { ns: 'editorUi', defaultValue: 'Computed' });
  const dsTabText = i18n.t('console.pageDebug.datasource', { ns: 'editorUi', defaultValue: 'DataSources' });

  const activeData =
    dataTab === 'state'
      ? snapshot?.state
      : dataTab === 'computed'
        ? snapshot?.computed
        : snapshot?.dataSources;

  const entries = activeData ? Object.entries(activeData) : [];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Tab Bar */}
      <div className="flex items-center gap-1 border-b border-border-ide px-2 py-1.5">
        {([['state', stateTabText], ['computed', computedTabText], ['datasource', dsTabText]] as const).map(
          ([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setDataTab(id);
                setEditMode(false);
              }}
              className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                dataTab === id
                  ? 'bg-primary/20 text-primary'
                  : 'text-text-secondary hover:bg-hover-bg hover:text-text-primary'
              }`}
            >
              {label}
            </button>
          ),
        )}
        <div className="flex-1" />
        {dataTab === 'state' && !editMode ? (
          <button
            type="button"
            onClick={handleEnterEdit}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-text-muted transition-colors hover:bg-hover-bg hover:text-text-primary"
            title="Edit State JSON"
          >
            <Pencil size={10} />
          </button>
        ) : null}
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
            {editError ? (
              <div className="mt-1 text-[11px] text-red-400">{editError}</div>
            ) : null}
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={handleApply}
                className="flex items-center gap-1 rounded bg-primary/20 px-2.5 py-1 text-[11px] font-medium text-primary transition-colors hover:bg-primary/30"
              >
                Apply
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="flex items-center gap-1 rounded border border-border-ide px-2.5 py-1 text-[11px] text-text-secondary transition-colors hover:bg-hover-bg"
              >
                <RotateCcw size={10} />
                Cancel
              </button>
            </div>
          </div>
        ) : entries.length === 0 ? (
          <div className="p-3 text-[11px] text-text-muted">
            {i18n.t('console.pageDebug.emptyState', {
              ns: 'editorUi',
              defaultValue: 'No data available.',
            })}
          </div>
        ) : (
          <div className="py-1">
            {entries.map(([key, value]) => (
              <TreeNode
                key={key}
                name={key}
                value={value}
                depth={0}
                changedKeys={changedKeys}
                path={`root.${key}`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
