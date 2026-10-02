import type {
  RemoteFileRecoveryItem,
  RemoteFileRecoveryPreview,
  RemoteFileRecoveryRequest,
  RemoteFileRecoveryResult,
} from '@shenbi/editor-core';
import { useTranslation } from '@shenbi/i18n';
import { CloudDownload, Loader2, RefreshCw, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { getFileColor, getFileIcon, getExplorerEntry } from './explorer-type-registry';
import { TooltipButton } from './FloatingTooltip';
import './i18n';
import './WorkspaceReconciliationDialog.css';

export interface WorkspaceReconciliationProps {
  workspaceId?: string | undefined;
  applicationName?: string | undefined;
  onInspectRemoteFiles?:
    | ((parentId: string | null) => Promise<RemoteFileRecoveryPreview>)
    | undefined;
  onRecoverRemoteFiles?:
    | ((request: RemoteFileRecoveryRequest) => Promise<RemoteFileRecoveryResult>)
    | undefined;
}

type DialogProps = WorkspaceReconciliationProps & { open: boolean; onClose: () => void };

/** Keep the session mounted while hidden: closing never cancels an already submitted recovery. */
export function WorkspaceReconciliationDialog(props: DialogProps) {
  return <RecoverySession key={props.workspaceId} {...props} />;
}

function getMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function canRecover(item: RemoteFileRecoveryItem): boolean {
  return item.status === 'missing' || item.status === 'local-missing';
}

function RecoverySession({
  open,
  applicationName,
  workspaceId,
  onInspectRemoteFiles,
  onRecoverRemoteFiles,
  onClose,
}: DialogProps) {
  const { t } = useTranslation('pluginFiles');
  const [preview, setPreview] = useState<RemoteFileRecoveryPreview>();
  const [phase, setPhase] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState<string>();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [result, setResult] = useState<RemoteFileRecoveryResult>();
  const [running, setRunning] = useState(false);
  const [retryRequest, setRetryRequest] = useState<RemoteFileRecoveryRequest>();
  const dialogRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const mountedRef = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;
  const inspectionGenerationRef = useRef(0);
  const inspectRef = useRef(onInspectRemoteFiles);
  inspectRef.current = onInspectRemoteFiles;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      inspectionGenerationRef.current += 1;
    };
  }, []);

  const inspect = async (parentId: string | null) => {
    if (busyRef.current) return;
    const generation = ++inspectionGenerationRef.current;
    setPhase('loading');
    setError(undefined);
    setResult(undefined);
    setRetryRequest(undefined);
    try {
      if (!inspectRef.current) throw new Error(t('reconciliation.unavailable'));
      const next = await inspectRef.current(parentId);
      if (!mountedRef.current || !openRef.current || generation !== inspectionGenerationRef.current)
        return;
      setPreview(next);
      setSelected(new Set(next.items.filter(canRecover).map((item) => item.identity)));
      setPhase('ready');
    } catch (cause) {
      if (!mountedRef.current || !openRef.current || generation !== inspectionGenerationRef.current)
        return;
      setPhase('error');
      setError(t('reconciliation.inspectFailed', { message: getMessage(cause) }));
    }
  };
  const inspectActionRef = useRef(inspect);
  inspectActionRef.current = inspect;

  useEffect(() => {
    if (open && phase === 'idle') void inspectActionRef.current(null);
    if (!open && phase === 'loading') {
      inspectionGenerationRef.current += 1;
      setPhase('idle');
    }
  }, [open, phase]);

  useEffect(() => {
    if (!open) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    const dialog = dialogRef.current;
    dialog?.focus();
    return () => {
      if (dialog?.contains(document.activeElement) && previousFocus?.isConnected)
        previousFocus.focus();
    };
  }, [open]);

  const recover = async (retry?: RemoteFileRecoveryRequest) => {
    if (busyRef.current || !preview || !onRecoverRemoteFiles) return;
    const request = retry ?? {
      ...(preview.scope ? { scope: preview.scope } : {}),
      previewRevision: preview.revision,
      ...(preview.generation !== undefined ? { expectedGeneration: preview.generation } : {}),
      parentId: preview.parentId ?? null,
      targets: preview.items
        .filter((item) => canRecover(item) && selected.has(item.identity))
        .map(({ identity, fingerprint }) => ({ identity, fingerprint })),
      idempotencyKey: crypto.randomUUID(),
    };
    if (!request.targets.length) return;
    busyRef.current = true;
    setRunning(true);
    setError(undefined);
    setRetryRequest(undefined);
    try {
      const completed = await onRecoverRemoteFiles(request);
      if (!mountedRef.current) return;
      setResult(completed);
      if (completed.refreshError)
        setError(t('reconciliation.refreshFailed', { message: completed.refreshError }));
      if (completed.items.some((item) => item.status === 'unknown')) setRetryRequest(request);
    } catch (cause) {
      if (!mountedRef.current) return;
      setError(t('reconciliation.applyFailed', { message: getMessage(cause) }));
      setRetryRequest(request);
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setRunning(false);
    }
  };

  if (!open) return null;
  const rows = preview?.items.filter((item) => item.status !== 'registered') ?? [];
  const selectable = rows.filter(canRecover);
  const resultByIdentity = new Map(result?.items.map((item) => [item.identity, item]));
  const controlsDisabled = running || phase !== 'ready' || Boolean(result) || Boolean(retryRequest);
  const allSelected =
    selectable.length > 0 && selectable.every((item) => selected.has(item.identity));
  const summary = result
    ? {
        success: result.items.filter((item) => item.status === 'recovered').length,
        existing: result.items.filter((item) => item.status === 'existing').length,
        failed: result.items.filter((item) => item.status === 'failed' || item.status === 'skipped')
          .length,
      }
    : undefined;
  const unknownCount = result?.items.filter((item) => item.status === 'unknown').length ?? 0;
  const repairSummary =
    result && preview?.scope === 'consistency'
      ? ['register', 'remove-stale', 'recycle', 'activate']
          .map(
            (action) =>
              `${t(`reconciliation.action.${action}`)} ${result.items.filter((item) => item.status === 'recovered' && item.action === action).length}`,
          )
          .join(' · ') +
        ` · ${t('reconciliation.skipped')} ${result.items.filter((item) => item.status === 'skipped').length} · ${t('reconciliation.failed')} ${result.items.filter((item) => item.status === 'failed').length}`
      : undefined;

  return (
    <div className="files-reconciliation-backdrop">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('reconciliation.title')}
        tabIndex={-1}
        className="files-reconciliation-dialog"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
          if (event.key !== 'Tab') return;
          const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled), select:not(:disabled), input:not(:disabled), [tabindex="0"]',
          );
          const first = focusable?.[0];
          const last = focusable?.[focusable.length - 1];
          if (
            event.shiftKey &&
            (document.activeElement === first || document.activeElement === dialogRef.current)
          ) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
      >
        <header className="files-reconciliation-header">
          <div>
            <h2>{t('reconciliation.title')}</h2>
            <div className="files-reconciliation-context">
              {t('reconciliation.context', {
                tenant: preview?.tenantId ?? t('reconciliation.unknownTenant'),
                application:
                  preview?.applicationName ??
                  applicationName ??
                  preview?.applicationId ??
                  workspaceId ??
                  t('reconciliation.unknownApplication'),
              })}
            </div>
          </div>
          <TooltipButton
            label={t('reconciliation.close')}
            className="files-reconciliation-icon-button"
            onClick={onClose}
          >
            <X size={16} />
          </TooltipButton>
        </header>
        <div className="files-reconciliation-toolbar">
          <p>{t('reconciliation.description')}</p>
          <label>
            {t('reconciliation.directory')}{' '}
            <select
              aria-label={t('reconciliation.directory')}
              value={preview?.parentId ?? ''}
              disabled={running || phase === 'loading'}
              onChange={(event) => void inspect(event.target.value || null)}
            >
              <option value="">{t('reconciliation.root')}</option>
              {preview?.directories.map((directory) => (
                <option key={directory.id} value={directory.id}>
                  {directory.path || directory.name}
                </option>
              ))}
            </select>
          </label>
          <TooltipButton
            label={t('reconciliation.recheck')}
            className="files-reconciliation-icon-button"
            disabled={running || phase === 'loading'}
            onClick={() => void inspect(preview?.parentId ?? null)}
          >
            <RefreshCw size={15} />
          </TooltipButton>
        </div>
        {error && (
          <div role="alert" className="files-reconciliation-alert">
            {error}
          </div>
        )}
        {phase === 'loading' ? (
          <div role="status" className="files-reconciliation-empty">
            <Loader2 size={16} className="animate-spin" /> {t('reconciliation.loading')}
          </div>
        ) : null}
        {phase === 'ready' && rows.length === 0 ? (
          <div className="files-reconciliation-empty">{t('reconciliation.empty')}</div>
        ) : null}
        {phase === 'ready' && preview?.scope === 'consistency' && (
          <div role="status" className="files-reconciliation-context">
            {['register', 'remove-stale', 'recycle', 'activate']
              .map(
                (action) =>
                  `${t(`reconciliation.action.${action}`)} ${preview.items.filter((item) => item.action === action && item.status !== 'blocked').length}`,
              )
              .join(' · ')}{' '}
            · {t('reconciliation.protected')}{' '}
            {preview.items.filter((item) => item.reasonCode === 'protected').length} ·{' '}
            {t('reconciliation.blocked')}{' '}
            {
              preview.items.filter(
                (item) => item.status === 'blocked' && item.reasonCode !== 'protected',
              ).length
            }
          </div>
        )}
        {rows.length > 0 && phase !== 'loading' && (
          <div className="files-reconciliation-table-scroll">
            <table className="files-reconciliation-table">
              <thead>
                <tr>
                  <th className="files-reconciliation-select">
                    <input
                      type="checkbox"
                      aria-label={t('reconciliation.selectAll')}
                      checked={allSelected}
                      disabled={controlsDisabled || !selectable.length}
                      onChange={(event) =>
                        setSelected(
                          new Set(
                            event.target.checked ? selectable.map((item) => item.identity) : [],
                          ),
                        )
                      }
                    />
                  </th>
                  <th>{t('reconciliation.name')}</th>
                  <th className="files-reconciliation-type">{t('reconciliation.type')}</th>
                  <th className="files-reconciliation-location">{t('reconciliation.directory')}</th>
                  <th className="files-reconciliation-status">{t('reconciliation.status')}</th>
                  <th className="files-reconciliation-result">{t('reconciliation.result')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => {
                  const Icon = getFileIcon(item.fileType);
                  const itemResult = resultByIdentity.get(item.identity);
                  const directory = preview?.directories.find(
                    (entry) => entry.id === item.parentId,
                  );
                  const outcome =
                    itemResult?.status === 'recovered'
                      ? 'success'
                      : itemResult?.status === 'existing'
                        ? 'exists'
                        : (itemResult?.status ?? 'failed');
                  return (
                    <tr key={item.identity}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={t('reconciliation.selectFile', { name: item.name })}
                          checked={selected.has(item.identity)}
                          disabled={!canRecover(item) || controlsDisabled}
                          onChange={(event) =>
                            setSelected((current) => {
                              const next = new Set(current);
                              if (event.target.checked) next.add(item.identity);
                              else next.delete(item.identity);
                              return next;
                            })
                          }
                        />
                      </td>
                      <td>
                        <div
                          className="files-reconciliation-name"
                          title={`${item.proposedName || item.name}\n${item.remoteId}`}
                        >
                          <Icon
                            size={16}
                            style={{ flexShrink: 0, color: getFileColor(item.fileType) }}
                          />
                          <span>{item.proposedName || item.name}</span>
                        </div>
                        {item.reason && (
                          <div className="files-reconciliation-reason" title={item.reason}>
                            {item.reason}
                          </div>
                        )}
                      </td>
                      <td>
                        {getExplorerEntry(item.fileType)?.labelKey
                          ? t(getExplorerEntry(item.fileType)!.labelKey)
                          : item.fileType}
                      </td>
                      <td title={directory?.path}>
                        {directory?.path ||
                          (item.parentId
                            ? t('reconciliation.existingDirectory')
                            : t('reconciliation.root'))}
                      </td>
                      <td>
                        {item.reasonCode === 'protected'
                          ? t('reconciliation.protected')
                          : item.status === 'blocked'
                            ? t('reconciliation.blocked')
                            : item.action && item.action !== 'none'
                              ? t(`reconciliation.action.${item.action}`)
                              : t(
                                  `reconciliation.${item.status === 'local-missing' ? 'localMissing' : item.status}`,
                                )}
                      </td>
                      <td>
                        {itemResult ? (
                          <>
                            <span
                              className={`files-reconciliation-result-${outcome === 'success' || outcome === 'exists' ? 'success' : 'failed'}`}
                            >
                              {itemResult.status === 'recovered' && itemResult.action
                                ? `${t(`reconciliation.action.${itemResult.action}`)}：${t('reconciliation.success')}`
                                : t(`reconciliation.${outcome}`)}
                            </span>
                            {itemResult.message && (
                              <div
                                className="files-reconciliation-reason"
                                title={itemResult.message}
                              >
                                {itemResult.message}
                              </div>
                            )}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <footer className="files-reconciliation-footer">
          <span role="status">
            {running
              ? t('reconciliation.inProgress')
              : summary
                ? `${repairSummary ?? t('reconciliation.summary', summary)}${unknownCount ? ` · ${t('reconciliation.unconfirmedCount', { count: unknownCount })}` : ''}`
                : t('reconciliation.selected', { count: selected.size })}
          </span>
          {retryRequest ? (
            <button
              className="files-reconciliation-action"
              disabled={running}
              title={t('reconciliation.retryHint')}
              onClick={() => void recover(retryRequest)}
            >
              <RefreshCw size={15} />
              {t('reconciliation.retry')}
            </button>
          ) : null}
          <button
            className="files-reconciliation-action files-reconciliation-action-primary"
            disabled={controlsDisabled || !selected.size || !onRecoverRemoteFiles}
            onClick={() => void recover()}
          >
            {running ? <Loader2 size={15} className="animate-spin" /> : <CloudDownload size={15} />}
            {running
              ? t('reconciliation.recovering')
              : t('reconciliation.recover', { count: selected.size })}
          </button>
        </footer>
      </div>
    </div>
  );
}
