import { previewText, usePreviewLocale } from '../frontend-i18n';
import { i18n, Trans } from '@shenbi/i18n';
import {
  Alert,
  Button,
  Checkbox,
  Input,
  Modal,
  Progress,
  Segmented,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { TooltipButton } from '@shenbi/editor-ui';
import { CloudUpload, ExternalLink, Eye, Loader2, RefreshCw, Save, Search } from 'lucide-react';
import './resource-publication.css';
import { useEffect, useState } from 'react';
import type { FSTreeNode } from '@shenbi/editor-core';
import {
  hasUnsyncedResourceContent,
  needsResourcePublication,
  publicationKey,
  type ResourcePublicationTarget,
  type ResourcePublicationResult,
  type ResourcePublicationState,
} from '../../../locode-shell/src/locode/resource-publication';

export const publicationLabels: Record<ResourcePublicationState, string> = {
  get unpublished() {
    return previewText('unpublished');
  },
  get published() {
    return previewText('resourcePublicationPublished');
  },
  get modified() {
    return previewText('updatesToPublish');
  },
  get unknown() {
    return previewText('unknownStatus');
  },
};

export function ResourcePublicationFolderBadge({
  node,
  targets,
}: {
  node: FSTreeNode;
  targets: ResourcePublicationTarget[];
}) {
  usePreviewLocale();
  const fileIds = new Set<string>();
  const collect = (current: FSTreeNode) => {
    if (current.type === 'file') fileIds.add(current.id);
    else current.children?.forEach(collect);
  };
  collect(node);
  const states = new Set(
    targets
      .filter((target) => target.fileId && fileIds.has(target.fileId))
      .map((target) => target.status?.status ?? 'unknown'),
  );
  return (
    <span className="inline-flex items-center gap-1">
      {(['unpublished', 'modified', 'unknown'] as const).map((state) =>
        states.has(state) ? (
          <span
            key={state}
            title={`含有${publicationLabels[state]}`}
            aria-label={`含有${publicationLabels[state]}`}
            className="inline-block h-[8px] w-[8px] shrink-0 rounded-full"
            style={{
              backgroundColor: state === 'modified' ? '#d97706' : 'var(--color-text-secondary)',
            }}
          />
        ) : null,
      )}
    </span>
  );
}
const publicationStateOrder: Record<ResourcePublicationState, number> = {
  unpublished: 0,
  modified: 1,
  published: 2,
  unknown: 3,
};
const phaseLabels: Record<ResourcePublicationResult['phase'], string> = {
  get queued() {
    return previewText('queued');
  },
  get saving() {
    return previewText('savingDraft');
  },
  get syncing() {
    return previewText('waitingForBackendSynchronization');
  },
  get publishing() {
    return previewText('publishing');
  },
  get success() {
    return previewText('resourcePublicationPublished');
  },
  get skipped() {
    return previewText('alreadyUpToDate');
  },
  get failed() {
    return previewText('failed');
  },
};

const publicationIconButtonClass =
  'inline-flex h-7 w-7 items-center justify-center rounded border-0 bg-transparent p-1.5 text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40';

export function ResourcePublicationBadge({
  target,
  dirty = false,
  compact = false,
  onRefresh,
}: {
  target?: ResourcePublicationTarget | undefined;
  dirty?: boolean | undefined;
  compact?: boolean | undefined;
  onRefresh?: (() => void) | undefined;
}) {
  usePreviewLocale();
  const state = target?.status?.status ?? 'unknown';
  const unsynced = hasUnsyncedResourceContent(target);
  const text = !target?.status
    ? previewText('publicationStatusPendingConfirmation')
    : state === 'published' && (dirty || unsynced)
      ? previewText('releasePublished')
      : publicationLabels[state];
  const showPublishedIcon = compact && state === 'published' && !dirty && !unsynced;
  const draftLabel = target?.syncIssue
    ? previewText('draftNeedsRecovery')
    : previewText('draftNotSynchronized');
  const detail = previewText('publicationStatusDetail', {
    status: text,
    detail: dirty ? previewText('localDirtySuffix') : unsynced ? ` · ${draftLabel}` : '',
  });
  return (
    <span
      className="inline-flex items-center gap-1 text-[11px]"
      title={previewText('publicationStatusTooltip', {
        status: detail,
        reason:
          target?.syncIssue?.message ??
          target?.status?.message ??
          previewText('publicationSyncStatusIndependent'),
      })}
    >
      <span
        style={{
          color:
            state === 'published'
              ? '#16a34a'
              : state === 'modified'
                ? '#d97706'
                : 'var(--color-text-secondary)',
        }}
      >
        {showPublishedIcon ? (
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            role="img"
            aria-label={previewText('resourcePublicationPublished')}
          >
            <title>{previewText('resourcePublicationPublished')}</title>
            <path
              d="m3.2 7 2.4 2.4 5.2-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          text
        )}
      </span>
      {dirty ? (
        <span>{previewText('resourcePublicationUnsavedLocally')}</span>
      ) : unsynced ? (
        <span>· {draftLabel}</span>
      ) : null}
      {state === 'unknown' && onRefresh ? (
        <TooltipButton
          label={previewText('common.refresh')}
          tooltipLabel={previewText('refreshPublicationStatus')}
          className="inline-flex items-center justify-center rounded border-0 bg-transparent p-0.5 text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
          onClick={(event) => {
            event.stopPropagation();
            onRefresh();
          }}
        >
          <RefreshCw size={12} aria-hidden="true" />
        </TooltipButton>
      ) : null}
    </span>
  );
}

export function ResourcePublicationToolbar({
  target,
  dirty,
  busy,
  onSave,
  onPreview,
  onViewPublished,
  onPublish,
  onRefresh,
}: {
  target?: ResourcePublicationTarget | undefined;
  dirty: boolean;
  busy: boolean;
  onSave(): void;
  onPreview(): void;
  onViewPublished(): void;
  onPublish(): void;
  onRefresh(): void;
}) {
  usePreviewLocale();
  const unknown = !target?.status || target.status.status === 'unknown';
  const pending =
    target && needsResourcePublication(target, dirty ? new Set(target.relatedFileIds) : new Set());
  const publishLabel = dirty
    ? previewText('saveAndPublish')
    : target?.status?.status === 'published' && !pending
      ? previewText('upToDate')
      : previewText('publish');
  return (
    <div
      className="flex items-center gap-2"
      role="group"
      aria-label={previewText('publicationActions')}
    >
      <ResourcePublicationBadge target={target} dirty={dirty} onRefresh={onRefresh} />
      <TooltipButton
        label={previewText('saveDraft')}
        className={publicationIconButtonClass}
        disabled={busy || !target}
        onClick={onSave}
      >
        <Save size={15} aria-hidden="true" />
      </TooltipButton>
      {target?.docType !== 'api' ? (
        <>
          <TooltipButton
            label={previewText('previewDraft')}
            tooltipLabel={previewText('previewDraftAutosave')}
            className={publicationIconButtonClass}
            disabled={busy || !target}
            onClick={onPreview}
          >
            <Eye size={15} aria-hidden="true" />
          </TooltipButton>
          <TooltipButton
            label={previewText('viewRelease')}
            tooltipLabel={
              unknown
                ? previewText('publicationStatusIsUnknownRefreshAndRetry')
                : !target?.status?.hasPublishedVersion
                  ? previewText('noReleaseHasBeenPublished')
                  : previewText('viewRelease')
            }
            className={publicationIconButtonClass}
            disabled={busy || unknown || !target?.status?.hasPublishedVersion}
            onClick={onViewPublished}
          >
            <ExternalLink size={15} aria-hidden="true" />
          </TooltipButton>
        </>
      ) : null}
      <TooltipButton
        label={publishLabel}
        tooltipLabel={
          busy
            ? previewText('savingOrPublishingPleaseWait')
            : unknown
              ? previewText('publicationStatusIsUnknownRefreshAndRetry')
              : publishLabel
        }
        className={publicationIconButtonClass}
        aria-busy={busy}
        disabled={busy || !target || (!pending && !dirty) || unknown}
        onClick={onPublish}
      >
        {busy ? (
          <Loader2 size={15} className="animate-spin" aria-hidden="true" />
        ) : (
          <CloudUpload size={15} aria-hidden="true" />
        )}
      </TooltipButton>
    </div>
  );
}

export function PublicationEntry({
  count,
  unknown,
  onClick,
}: {
  count: number;
  unknown: boolean;
  onClick(): void;
}) {
  usePreviewLocale();
  const label = previewText('publicationPendingCount', { count: count });
  return (
    <TooltipButton
      label={label}
      tooltipLabel={unknown ? previewText('publicationPendingUnknown', { label: label }) : label}
      className={`${publicationIconButtonClass} publication-entry`}
      onClick={onClick}
      aria-haspopup="dialog"
    >
      <CloudUpload size={16} aria-hidden="true" />
      {count > 0 ? (
        <span className="publication-entry-count" aria-hidden="true">
          {count > 99 ? '99+' : count}
        </span>
      ) : null}
      {unknown ? (
        <span
          aria-label={previewText('someStatusesAreUnknown')}
          className="publication-unknown-dot"
        />
      ) : null}
    </TooltipButton>
  );
}

const typeLabels = {
  get page() {
    return previewText('pCPage');
  },
  get mobile() {
    return previewText('mobile');
  },
  get 'react-page'() {
    return previewText('reactPage');
  },
  get api() {
    return previewText('aPI');
  },
};
const failureMessages = (message?: string) => [
  ...new Set(
    (message || previewText('publicationRetryFailure'))
      .split(/[；;\n]/)
      .map((item) => item.trim())
      .filter(Boolean),
  ),
];

export function ResourcePublicationPanel({
  open,
  targets,
  dirtyIds,
  loading,
  busy,
  error,
  results,
  onClose,
  onRefresh,
  onPublish,
  onRecover,
}: {
  open: boolean;
  targets: ResourcePublicationTarget[];
  dirtyIds: ReadonlySet<string>;
  loading: boolean;
  busy: boolean;
  error?: string | undefined;
  results: Record<string, ResourcePublicationResult>;
  onClose(): void;
  onRefresh(): void;
  onPublish(targets: ResourcePublicationTarget[]): void;
  onRecover?: ((fileId?: string) => void) | undefined;
}) {
  usePreviewLocale();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [edited, setEdited] = useState(false);
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const [showProgress, setShowProgress] = useState(false);
  const [detail, setDetail] = useState<{
    name: string;
    message?: string | undefined;
    fileId?: string | undefined;
  }>();
  const selectable = targets.filter(
    (target) => target.status && target.status.status !== 'unknown',
  );
  useEffect(() => {
    if (!open) {
      setEdited(false);
      setDetail(undefined);
    }
  }, [open]);
  useEffect(() => {
    if (open && !edited && !busy)
      setSelected(
        new Set(
          selectable
            .filter((target) => needsResourcePublication(target, dirtyIds))
            .map(publicationKey),
        ),
      );
  }, [open, edited, busy, targets, dirtyIds]);
  const selectedTargets = selectable.filter((target) => selected.has(publicationKey(target)));
  const failures = selectable.filter(
    (target) => results[publicationKey(target)]?.phase === 'failed',
  );
  const completed = Object.values(results);
  const finished = completed.filter((result) =>
    ['success', 'skipped', 'failed'].includes(result.phase),
  ).length;
  const total = completed.length;
  useEffect(() => {
    if (!open || total === 0 || (!busy && finished < total)) {
      setShowProgress(false);
      return;
    }
    if (busy) {
      // Other resource operations also set busy; don't replay an old completed batch.
      if (finished < total) setShowProgress(true);
      return;
    }
    if (!showProgress) return;
    // Keep the final render mounted long enough for Progress to animate to 100%.
    const timeout = window.setTimeout(() => setShowProgress(false), 2000);
    return () => window.clearTimeout(timeout);
  }, [open, busy, finished, total, showProgress]);
  const visible = targets
    .filter(
      (target) =>
        (kind === 'all' ||
          (kind === 'api' ? target.docType === 'api' : target.docType !== 'api')) &&
        target.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(needsResourcePublication(b, dirtyIds)) -
        Number(needsResourcePublication(a, dirtyIds)),
    );
  const visibleSelectable = visible.filter(
    (target) => target.status && target.status.status !== 'unknown',
  );
  const selectedVisible = visibleSelectable.filter((target) =>
    selected.has(publicationKey(target)),
  );
  const pendingCount = targets.filter((target) =>
    needsResourcePublication(target, dirtyIds),
  ).length;
  const unknownCount = targets.filter(
    (target) => !target.status || target.status.status === 'unknown',
  ).length;
  const syncText = (target: ResourcePublicationTarget) =>
    target.relatedFileIds.some((id) => dirtyIds.has(id))
      ? previewText('unsavedLocally')
      : target.syncIssue
        ? target.pendingChange === 'metadata'
          ? previewText('directoryNeedsRecovery')
          : previewText('needsRecovery')
        : target.pendingChange === 'metadata' &&
            !['clean', 'metadata-only'].includes(target.syncStatus ?? '')
          ? target.syncStatus === 'conflict'
            ? previewText('directorySynchronizationConflict')
            : target.syncStatus === 'error'
              ? previewText('directorySynchronizationFailed')
              : previewText('directoryPendingSynchronization')
          : target.syncStatus === 'conflict'
            ? previewText('synchronizationConflict')
            : target.syncStatus === 'error'
              ? previewText('synchronizationFailed')
              : target.syncStatus === 'recovery'
                ? previewText('needsRecovery')
                : !target.fileId || ['clean', 'metadata-only'].includes(target.syncStatus ?? '')
                  ? previewText('synchronized')
                  : previewText('pendingSynchronization');
  return (
    <>
      <Modal
        title={
          <div className="publication-heading">
            <span className="publication-title">
              <CloudUpload size={19} />
              {previewText('publicationCenter')}
            </span>
            <span className="publication-description">
              {previewText(
                'managePagesAndAPIsInTheCurrentApplicationSavingPreservesDraftsPublishingUpdatesReleases',
              )}
            </span>
          </div>
        }
        open={open}
        width={1200}
        style={{ maxWidth: 'calc(100vw - 32px)' }}
        onCancel={onClose}
        className="resource-publication-modal"
        mask={{ closable: !busy }}
        footer={
          <div className="publication-footer">
            <span className="publication-footer-hint">
              <Trans
                ns="previewFrontend"
                i18nKey="selectedPublicationHint"
                values={{ count: selectedTargets.length }}
                components={{ count: <strong /> }}
              />
            </span>
            <div className="publication-footer-progress">
              {showProgress && total > 0 ? (
                <Progress
                  percent={Math.round((finished / total) * 100)}
                  status={busy ? 'active' : 'normal'}
                  aria-label={previewText('publicationProgress', {
                    done: finished,
                    total,
                  })}
                />
              ) : null}
            </div>
            <Space className="publication-footer-actions" size={8} wrap>
              <Button onClick={onClose}>{previewText('common.close')}</Button>
              {failures.length > 0 ? (
                <Button
                  danger
                  disabled={busy}
                  onClick={() => onPublish(failures)}
                  icon={<RefreshCw size={14} />}
                >
                  {previewText('retryFailuresCount', { count: failures.length })}
                </Button>
              ) : null}
              <Button
                type="primary"
                disabled={busy || selectedTargets.length === 0}
                loading={busy}
                icon={busy ? undefined : <CloudUpload size={15} />}
                onClick={() => onPublish(selectedTargets)}
              >
                {previewText('confirmPublication')}
              </Button>
            </Space>
          </div>
        }
      >
        <div className="publication-overview">
          <span>
            <i className="publication-dot pending" />
            <Trans
              ns="previewFrontend"
              i18nKey="toPublishCount"
              values={{ count: pendingCount }}
              components={{ count: <strong /> }}
            />
          </span>
          <span>
            <i className="publication-dot published" />
            {previewText('upToDate')}{' '}
            <strong>
              {
                targets.filter(
                  (target) =>
                    target.status?.status === 'published' &&
                    !needsResourcePublication(target, dirtyIds),
                ).length
              }
            </strong>
          </span>
          {unknownCount > 0 ? (
            <span>
              <i className="publication-dot" />
              <Trans
                ns="previewFrontend"
                i18nKey="unknownPublicationCount"
                values={{ count: unknownCount }}
                components={{ count: <strong /> }}
              />
            </span>
          ) : null}
          <span className="publication-total">
            {previewText('publicationResourceTotal', { count: targets.length })}
          </span>
        </div>
        {error ? (
          <Alert
            type="warning"
            showIcon
            title={previewText('somePublicationStatusesAreTemporarilyUnavailable')}
            description={error}
            action={
              <Button size="small" onClick={onRefresh} disabled={busy}>
                {previewText('retry')}
              </Button>
            }
          />
        ) : null}
        <div className="publication-filters">
          <Segmented
            value={kind}
            onChange={(value) => setKind(String(value))}
            options={[
              {
                get label() {
                  return previewText('all');
                },
                value: 'all',
              },
              {
                get label() {
                  return previewText('page');
                },
                value: 'page',
              },
              {
                get label() {
                  return previewText('aPI');
                },
                value: 'api',
              },
            ]}
          />
          <div className="publication-progress" role={completed.length > 0 ? 'status' : undefined}>
            {completed.length > 0 ? (
              <>
                <span>
                  <Trans
                    ns="previewFrontend"
                    i18nKey="publicationResults"
                    values={{
                      success: completed.filter((result) => result.phase === 'success').length,
                      skipped: completed.filter((result) => result.phase === 'skipped').length,
                      failed: completed.filter((result) => result.phase === 'failed').length,
                    }}
                    components={{
                      success: <span className="publication-stat-success" />,
                      skipped: <span className="publication-stat-skipped" />,
                      failed: <span className="publication-stat-failed" />,
                    }}
                  />
                </span>
                {busy
                  ? previewText('publicationWorkingProgress', {
                      done: finished,
                      total: completed.length,
                    })
                  : ''}
              </>
            ) : null}
          </div>
          <div className="publication-filter-actions">
            <Input
              aria-label={previewText('searchPublicationResources')}
              placeholder={previewText('searchPagesOrAPIs')}
              allowClear
              prefix={<Search size={14} />}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Tooltip title={previewText('refreshStatus')}>
              <Button
                aria-label={previewText('refreshStatus')}
                onClick={onRefresh}
                loading={loading}
                disabled={busy}
                icon={<RefreshCw size={14} />}
              />
            </Tooltip>
          </div>
        </div>
        <Table<ResourcePublicationTarget>
          className="publication-table"
          rowKey={publicationKey}
          size="small"
          dataSource={visible}
          loading={loading && !busy}
          tableLayout="fixed"
          pagination={{ defaultPageSize: 20, showSizeChanger: true, size: 'small' }}
          scroll={{ x: 990, y: '100%' }}
          locale={{
            emptyText: query
              ? previewText('noMatchingPagesOrAPIs')
              : previewText('noResourcesToPublish'),
          }}
          columns={[
            {
              title: (
                <Checkbox
                  aria-label={previewText('selectAllResourcesInTheCurrentList')}
                  checked={
                    visibleSelectable.length > 0 &&
                    selectedVisible.length === visibleSelectable.length
                  }
                  indeterminate={
                    selectedVisible.length > 0 && selectedVisible.length < visibleSelectable.length
                  }
                  disabled={busy || visibleSelectable.length === 0}
                  onChange={(event) => {
                    setEdited(true);
                    setSelected((previous) => {
                      const next = new Set(previous);
                      visibleSelectable.forEach((target) =>
                        event.target.checked
                          ? next.add(publicationKey(target))
                          : next.delete(publicationKey(target)),
                      );
                      return next;
                    });
                  }}
                />
              ),
              width: 40,
              render: (_, target) => (
                <Checkbox
                  aria-label={previewText('selectResource', { name: target.name })}
                  disabled={busy || !target.status || target.status.status === 'unknown'}
                  checked={selected.has(publicationKey(target))}
                  onChange={(event) => {
                    setEdited(true);
                    setSelected((previous) => {
                      const next = new Set(previous);
                      if (event.target.checked) next.add(publicationKey(target));
                      else next.delete(publicationKey(target));
                      return next;
                    });
                  }}
                />
              ),
            },
            {
              get title() {
                return previewText('common.name');
              },
              dataIndex: 'name',
              ellipsis: true,
            },
            {
              get title() {
                return previewText('common.type');
              },
              width: 80,
              render: (_, target) => (
                <span className="publication-muted">{typeLabels[target.docType]}</span>
              ),
            },
            {
              key: 'publicationStatus',
              get title() {
                return previewText('publicationStatus');
              },
              width: 120,
              sorter: (a, b) =>
                publicationStateOrder[a.status?.status ?? 'unknown'] -
                publicationStateOrder[b.status?.status ?? 'unknown'],
              render: (_, target) => <ResourcePublicationBadge target={target} />,
            },
            {
              get title() {
                return previewText('draft');
              },
              width: 100,
              render: (_, target) => (
                <span
                  title={
                    target.syncIssue?.message ??
                    (target.syncStatus === 'metadata-only'
                      ? previewText('theDraftIsStoredOnTheBackendContentLoadsWhenTheFileIsOpened')
                      : undefined)
                  }
                >
                  {syncText(target)}
                  {target.syncIssue && onRecover ? (
                    <Button
                      type="link"
                      size="small"
                      disabled={busy}
                      aria-label={previewText('resolveResourceSync', { name: target.name })}
                      onClick={() => onRecover(target.syncIssue!.fileId)}
                    >
                      {previewText('resolve')}
                    </Button>
                  ) : null}
                </span>
              ),
            },
            {
              key: 'publishTime',
              get title() {
                return previewText('lastPublication');
              },
              width: 140,
              sorter: (a, b) =>
                (new Date(a.status?.publishTime ?? 0).getTime() || 0) -
                (new Date(b.status?.publishTime ?? 0).getTime() || 0),
              render: (_, target) => (
                <span className="publication-time">
                  {target.status?.publishTime
                    ? new Date(target.status.publishTime).toLocaleString(i18n.language, {
                        hour12: false,
                      })
                    : '—'}
                </span>
              ),
            },
            {
              get title() {
                return previewText('currentResult');
              },
              width: 200,
              render: (_, target) => {
                const result = results[publicationKey(target)];
                return result ? (
                  <div className="publication-result">
                    <div className="publication-result-heading">
                      <Tag
                        color={
                          result.phase === 'failed'
                            ? 'error'
                            : result.phase === 'success'
                              ? 'success'
                              : 'default'
                        }
                      >
                        {phaseLabels[result.phase]}
                      </Tag>
                      {result.phase === 'failed' ? (
                        <Button
                          type="link"
                          size="small"
                          aria-label={previewText('resourcePublicationDetails', {
                            name: target.name,
                          })}
                          onClick={() =>
                            setDetail({
                              name: target.name,
                              message: result.message,
                              fileId: result.recoveryFileId ?? target.fileId,
                            })
                          }
                        >
                          {previewText('viewDetails')}
                        </Button>
                      ) : null}
                    </div>
                    {result.phase === 'failed' ? (
                      <span className="publication-error-summary" role="alert">
                        {failureMessages(result.message)[0]}
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <span className="publication-muted">—</span>
                );
              },
            },
          ]}
        />
      </Modal>
      <Modal
        title={previewText('publicationFailureDetails')}
        open={Boolean(detail)}
        centered
        width={620}
        onCancel={() => setDetail(undefined)}
        footer={
          <Space>
            {onRecover && (
              <Button
                onClick={() => {
                  onRecover(detail?.fileId);
                  setDetail(undefined);
                }}
              >
                {previewText('resolveSynchronizationIssues')}
              </Button>
            )}
            <Button onClick={() => setDetail(undefined)}>{previewText('closeDetails')}</Button>
          </Space>
        }
      >
        <Typography.Paragraph strong>{detail?.name}</Typography.Paragraph>
        <Typography.Paragraph type="secondary">
          {previewText('fixTheFollowingIssuesBeforePublishingAgain')}
        </Typography.Paragraph>
        <ul className="publication-error-details">
          {failureMessages(detail?.message).map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Modal>
    </>
  );
}
