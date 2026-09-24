import type {
  FSTreeNode,
  WorkspaceConflictRecord,
  WorkspaceConflictResolutionOptions,
  WorkspaceSyncDetails,
} from '@shenbi/editor-core';
import { useTranslation } from '@shenbi/i18n';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import './SyncConflictList.css';
import './i18n';

export type ConflictResolver = (
  id: string,
  resolution: 'keep-local' | 'accept-remote',
  options?: WorkspaceConflictResolutionOptions,
) => Promise<void>;
interface Props {
  conflicts: WorkspaceConflictRecord[];
  tree: FSTreeNode[];
  disabled?: boolean | undefined;
  onResolve?: ConflictResolver | undefined;
  onRefresh?: (() => Promise<WorkspaceSyncDetails | undefined>) | undefined;
  onCompare?: ((fileId: string) => void) | undefined;
  onViewLocal?: ((id: string) => void) | undefined;
  confirmAction?: ((message: string) => boolean | Promise<boolean>) | undefined;
  onBusyChange?: ((busy: boolean) => void) | undefined;
}
const PAGE_SIZE = 10;
type Outcome = {
  id: string;
  path: string;
  state: 'success' | 'failed' | 'skipped';
  message?: string;
};
const isAlias = (c: WorkspaceConflictRecord) => c.id.startsWith('metadata-alias:');

export function SyncConflictList({
  conflicts,
  tree,
  disabled,
  onResolve,
  onRefresh,
  onCompare,
  onViewLocal,
  confirmAction,
  onBusyChange,
}: Props) {
  const { t } = useTranslation('pluginFiles');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [refreshError, setRefreshError] = useState('');
  const [actionError, setActionError] = useState('');
  const active = useRef(true);
  const running = useRef(false);
  const stop = useRef(false);
  const latest = useRef(conflicts);
  latest.current = conflicts;
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      stop.current = true;
    };
  }, []);
  const nodes = useMemo(() => {
    const map = new Map<string, FSTreeNode>();
    const visit = (entries: FSTreeNode[]) =>
      entries.forEach((n) => {
        map.set(n.id, n);
        if (n.children) visit(n.children);
      });
    visit(tree);
    return map;
  }, [tree]);
  const nameOf = (c: WorkspaceConflictRecord) =>
    nodes.get(c.fileId)?.name ?? c.fileName ?? c.fileId;
  const pathOf = (c: WorkspaceConflictRecord) =>
    nodes.get(c.fileId)?.path ?? c.filePath ?? t('syncConflicts.pathMissing', { id: c.fileId });
  const remotePathOf = (c: WorkspaceConflictRecord) =>
    (c.remoteFileId ? nodes.get(c.remoteFileId)?.path : undefined) ?? c.remoteFilePath;
  const category = (c: WorkspaceConflictRecord) =>
    isAlias(c) ? 'alias' : c.remoteFileId ? 'path' : 'content';
  const visible = conflicts.filter(
    (c) =>
      (filter === 'all' || category(c) === filter) &&
      [nameOf(c), pathOf(c), remotePathOf(c), c.fileId, c.reason]
        .join(' ')
        .toLocaleLowerCase()
        .includes(search.toLocaleLowerCase().trim()),
  );
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const shown = visible.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const selectable = visible.filter((c) => !isAlias(c));
  const chosen = selectable.filter((c) => selected.has(c.id));
  const locked = disabled || busy;
  const choose = (id: string, checked: boolean) =>
    setSelected((old) => {
      const next = new Set(old);
      checked ? next.add(id) : next.delete(id);
      return next;
    });
  const resetFilter = () => {
    setSelected(new Set());
    setPage(0);
  };

  const run = async (
    items: WorkspaceConflictRecord[],
    resolution: 'keep-local' | 'accept-remote',
    batch: boolean,
  ) => {
    if (running.current || disabled || !onResolve || !items.length) return;
    running.current = true;
    stop.current = false;
    setBusy(true);
    onBusyChange?.(true);
    const results: Outcome[] = [];
    setActionError('');
    try {
      // Empty legacy aliases only archive a verified metadata notice, not a document version.
      const cleanup = !batch && isAlias(items[0]!) && items[0]!.localContentMissing;
      if (!cleanup) {
        const message =
          t(
            resolution === 'keep-local'
              ? 'syncConflicts.confirmLocal'
              : 'syncConflicts.confirmRemote',
            { count: items.length },
          ) +
          '\n\n' +
          items.slice(0, 10).map(pathOf).join('\n') +
          (items.length > 10 ? '\n…' : '');
        if (!(await (confirmAction?.(message) ?? window.confirm(message)))) return;
      }
      if (!active.current || stop.current) return;
      setOutcomes([]);
      setRefreshError('');
      const confirmedFileIds = [...new Set(items.map((c) => c.fileId))];
      for (const [index, original] of items.entries()) {
        if (!active.current || stop.current) break;
        setProgress(t('syncConflicts.progress', { current: index + 1, total: items.length }));
        const current = latest.current.find((c) => c.id === original.id);
        const result: Outcome = { id: original.id, path: pathOf(original), state: 'success' };
        if (!current || (resolution === 'keep-local' && current.localContentMissing)) {
          result.state = 'skipped';
          result.message = t(current ? 'syncConflicts.noLocal' : 'syncConflicts.changed');
        } else {
          try {
            if (batch) await onResolve(current.id, resolution, { confirmedFileIds });
            else await onResolve(current.id, resolution);
          } catch (error) {
            result.state =
              error &&
              typeof error === 'object' &&
              'code' in error &&
              error.code === 'WORKSPACE_BATCH_SKIPPED'
                ? 'skipped'
                : 'failed';
            result.message = error instanceof Error ? error.message : String(error);
          }
        }
        results.push(result);
        if (!active.current) break;
        setOutcomes([...results]);
        if (result.state === 'success') choose(original.id, false);
      }
      if (active.current) {
        try {
          await onRefresh?.();
        } catch (error) {
          setRefreshError(error instanceof Error ? error.message : String(error));
        }
      }
    } catch (error) {
      if (active.current) setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      running.current = false;
      if (active.current) {
        setBusy(false);
        setProgress('');
        onBusyChange?.(false);
      }
    }
  };

  if (!conflicts.length && !outcomes.length) return null;
  return (
    <section className="files-sync-conflicts" aria-label={t('syncConflicts.title')}>
      <div className="files-sync-conflicts-toolbar">
        <strong>
          {t('syncConflicts.title')} ({conflicts.length})
        </strong>
        <input
          type="search"
          aria-label={t('syncConflicts.search')}
          placeholder={t('syncConflicts.search')}
          value={search}
          disabled={locked}
          onChange={(e) => {
            setSearch(e.target.value);
            resetFilter();
          }}
        />
        <select
          aria-label={t('syncConflicts.filter')}
          value={filter}
          disabled={locked}
          onChange={(e) => {
            setFilter(e.target.value);
            resetFilter();
          }}
        >
          {['all', 'content', 'path', 'alias'].map((key) => (
            <option key={key} value={key}>
              {t(`syncConflicts.${key}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="files-sync-conflicts-actions">
        <label>
          <input
            type="checkbox"
            aria-label={t('syncConflicts.selectAll')}
            checked={selectable.length > 0 && chosen.length === selectable.length}
            ref={(el) => {
              if (el) el.indeterminate = chosen.length > 0 && chosen.length < selectable.length;
            }}
            disabled={locked || !onResolve || !selectable.length}
            onChange={(e) =>
              setSelected(new Set(e.target.checked ? selectable.map((c) => c.id) : []))
            }
          />
          {t('syncConflicts.selectAll')}
        </label>
        <span>
          {t('syncConflicts.selected', { selected: chosen.length, total: visible.length })}
        </span>
        <button disabled={locked || !chosen.length} onClick={() => setSelected(new Set())}>
          {t('syncConflicts.clear')}
        </button>
        <button
          disabled={locked || !onResolve || !chosen.some((c) => !c.localContentMissing)}
          onClick={() => void run(chosen, 'keep-local', true)}
        >
          {t('syncConflicts.batchLocal')}
        </button>
        <button
          disabled={locked || !onResolve || !chosen.length}
          onClick={() => void run(chosen, 'accept-remote', true)}
        >
          {t('syncConflicts.batchRemote')}
        </button>
      </div>
      <p className="files-sync-conflicts-hint">{t('syncConflicts.hint')}</p>
      {busy ? (
        <div role="status">
          {progress || t('syncConflicts.confirming')}{' '}
          <button
            onClick={() => {
              stop.current = true;
            }}
          >
            {t('syncConflicts.stop')}
          </button>
        </div>
      ) : null}
      {outcomes.length ? (
        <div role="status" className="files-sync-conflicts-results">
          {t('syncConflicts.result', {
            success: outcomes.filter((r) => r.state === 'success').length,
            failed: outcomes.filter((r) => r.state === 'failed').length,
            skipped: outcomes.filter((r) => r.state === 'skipped').length,
          })}
          <details>
            <summary>{t('syncConflicts.details')}</summary>
            {outcomes.map((r) => (
              <div key={r.id}>
                {r.path} — {t(`syncConflicts.${r.state}`)}
                {r.message ? `：${r.message}` : ''}
              </div>
            ))}
          </details>
        </div>
      ) : null}
      {actionError ? <div role="alert">{actionError}</div> : null}
      {refreshError ? (
        <div role="alert">{t('syncConflicts.refreshFailed', { message: refreshError })}</div>
      ) : null}
      <div className="files-sync-conflicts-list">
        {shown.map((c) => (
          <article key={c.id} className="files-sync-conflict" aria-label={pathOf(c)}>
            <div className="files-sync-conflict-heading">
              <input
                type="checkbox"
                aria-label={t('syncConflicts.selectFile', { name: pathOf(c) })}
                checked={selected.has(c.id) && !isAlias(c)}
                disabled={locked || !onResolve || isAlias(c)}
                onChange={(e) => choose(c.id, e.target.checked)}
              />
              <strong>{nameOf(c)}</strong>
              <span>{t(`syncConflicts.${category(c)}`)}</span>
            </div>
            <div className="files-sync-conflict-path">
              {t('syncConflicts.localPath')}：{pathOf(c)}
            </div>
            {remotePathOf(c) ? (
              <div className="files-sync-conflict-path">
                {t('syncConflicts.remotePath')}：{remotePathOf(c)}
              </div>
            ) : null}
            <details>
              <summary>{t('syncConflicts.identity')}</summary>
              <span>
                {c.fileId}
                {c.remoteFileId ? ` → ${c.remoteFileId}` : ''}
              </span>
            </details>
            <div className="files-sync-conflict-reason">
              {c.reason}
              {c.localContentMissing && !isAlias(c) ? `；${t('sync.localContentMissing')}` : ''}
            </div>
            {(c.relatedConflictIds?.length ?? 0) > 1 ? (
              <p>{t('syncConflicts.observations', { count: c.relatedConflictIds!.length })}</p>
            ) : null}
            {isAlias(c) && c.localContentMissing ? (
              <p>{t('reconciliation.emptyLocalCopy')}</p>
            ) : null}
            <div className="files-sync-conflicts-actions">
              {onCompare && !c.localContentMissing ? (
                <button disabled={locked} onClick={() => onCompare(c.fileId)}>
                  {t('syncConflicts.compare')}
                </button>
              ) : null}
              {isAlias(c) ? (
                c.localContentMissing ? (
                  <button
                    disabled={locked || !onResolve}
                    onClick={() => void run([c], 'accept-remote', false)}
                  >
                    {t('reconciliation.clearEmptyLocalCopy')}
                  </button>
                ) : !onCompare ? (
                  <button disabled={locked || !onViewLocal} onClick={() => onViewLocal?.(c.id)}>
                    {t('reconciliation.localCopy')}
                  </button>
                ) : null
              ) : (
                <>
                  <button
                    disabled={locked || !onResolve || c.localContentMissing}
                    onClick={() => void run([c], 'keep-local', false)}
                  >
                    {t('syncConflicts.keepLocal')}
                  </button>
                  <button
                    disabled={locked || !onResolve}
                    onClick={() => void run([c], 'accept-remote', false)}
                  >
                    {c.localContentMissing
                      ? t('sync.acceptRemoteAndRestore')
                      : t('syncConflicts.acceptRemote')}
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
        {!shown.length ? <p>{t('syncConflicts.noMatches')}</p> : null}
      </div>
      <nav className="files-sync-conflicts-actions" aria-label={t('syncConflicts.pagination')}>
        <button disabled={locked || currentPage === 0} onClick={() => setPage(currentPage - 1)}>
          {t('syncConflicts.previous')}
        </button>
        <span>
          {t('syncConflicts.page', { page: currentPage + 1, pages, total: visible.length })}
        </span>
        <button
          disabled={locked || currentPage + 1 >= pages}
          onClick={() => setPage(currentPage + 1)}
        >
          {t('syncConflicts.next')}
        </button>
      </nav>
    </section>
  );
}
