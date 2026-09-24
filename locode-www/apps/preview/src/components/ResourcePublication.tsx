import {
  Alert,
  Button,
  Checkbox,
  Input,
  Modal,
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
import {
  hasUnsyncedResourceContent,
  needsResourcePublication,
  publicationKey,
  type ResourcePublicationTarget,
  type ResourcePublicationResult,
  type ResourcePublicationState,
} from '../../../locode-shell/src/locode/resource-publication';

export const publicationLabels: Record<ResourcePublicationState, string> = {
  unpublished: '未发布',
  published: '已发布',
  modified: '待发布更新',
  unknown: '状态未知',
};
const phaseLabels: Record<ResourcePublicationResult['phase'], string> = {
  queued: '等待处理',
  saving: '保存草稿中',
  syncing: '等待后台同步',
  publishing: '发布中',
  success: '已发布',
  skipped: '已是最新版本',
  failed: '失败',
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
  const state = target?.status?.status ?? 'unknown';
  const unsynced = hasUnsyncedResourceContent(target);
  const text = !target?.status
    ? '发布状态待确认'
    : state === 'published' && (dirty || unsynced)
      ? '正式版已发布'
      : publicationLabels[state];
  const showPublishedIcon = compact && state === 'published' && !dirty && !unsynced;
  const draftLabel = target?.syncIssue ? '草稿待恢复' : '草稿未同步';
  const detail = `${text}${dirty ? ' · 本地未保存' : unsynced ? ` · ${draftLabel}` : ''}`;
  return (
    <span
      className="inline-flex items-center gap-1 text-[11px]"
      title={`${detail}；${target?.syncIssue?.message ?? target?.status?.message ?? '发布状态与云图标的草稿同步状态独立'}`}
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
          <svg width="14" height="14" viewBox="0 0 14 14" role="img" aria-label="已发布">
            <title>已发布</title>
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
      {dirty ? <span>· 本地未保存</span> : unsynced ? <span>· {draftLabel}</span> : null}
      {state === 'unknown' && onRefresh ? (
        <TooltipButton
          label="刷新"
          tooltipLabel="刷新发布状态"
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
  const unknown = !target?.status || target.status.status === 'unknown';
  const pending =
    target && needsResourcePublication(target, dirty ? new Set(target.relatedFileIds) : new Set());
  const publishLabel = dirty
    ? '保存并发布'
    : target?.status?.status === 'published' && !pending
      ? '已是最新'
      : '发布';
  return (
    <div className="flex items-center gap-2" role="group" aria-label="发布操作">
      <ResourcePublicationBadge target={target} dirty={dirty} onRefresh={onRefresh} />
      <TooltipButton
        label="保存草稿"
        className={publicationIconButtonClass}
        disabled={busy || !target}
        onClick={onSave}
      >
        <Save size={15} aria-hidden="true" />
      </TooltipButton>
      {target?.fileType !== 'api' ? (
        <>
          <TooltipButton
            label="草稿预览"
            tooltipLabel="草稿预览（自动保存）"
            className={publicationIconButtonClass}
            disabled={busy || !target}
            onClick={onPreview}
          >
            <Eye size={15} aria-hidden="true" />
          </TooltipButton>
          <TooltipButton
            label="查看正式版"
            tooltipLabel={
              unknown
                ? '发布状态未知，请刷新后重试'
                : !target?.status?.hasPublishedVersion
                  ? '尚未发布正式版本'
                  : '查看正式版'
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
          busy ? '正在保存或发布，请稍候' : unknown ? '发布状态未知，请刷新后重试' : publishLabel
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
  const label = `发布中心，${count} 项待发布`;
  return (
    <TooltipButton
      label={label}
      tooltipLabel={unknown ? `${label}；部分状态未知，打开后刷新` : label}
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
      {unknown ? <span aria-label="部分状态未知" className="publication-unknown-dot" /> : null}
    </TooltipButton>
  );
}

const typeLabels = { page: 'PC 页面', mobile: '移动端', 'react-page': 'React 页面', api: '接口' };
const failureMessages = (message?: string) => [
  ...new Set(
    (message || '发布失败，请刷新后重试')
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
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [edited, setEdited] = useState(false);
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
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
  const visible = targets
    .filter(
      (target) =>
        (kind === 'all' ||
          (kind === 'api' ? target.fileType === 'api' : target.fileType !== 'api')) &&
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
      ? '本地未保存'
      : target.syncIssue
        ? target.pendingChange === 'metadata'
          ? '目录待恢复'
          : '待恢复'
        : target.pendingChange === 'metadata' &&
            !['clean', 'metadata-only'].includes(target.syncStatus ?? '')
          ? target.syncStatus === 'conflict'
            ? '目录同步冲突'
            : target.syncStatus === 'error'
              ? '目录同步失败'
              : '目录待同步'
          : target.syncStatus === 'conflict'
            ? '同步冲突'
            : target.syncStatus === 'error'
              ? '同步失败'
              : target.syncStatus === 'recovery'
                ? '待恢复'
                : !target.fileId || ['clean', 'metadata-only'].includes(target.syncStatus ?? '')
                  ? '已同步'
                  : '待同步';
  return (
    <>
      <Modal
        title={
          <span className="publication-title">
            <CloudUpload size={19} />
            发布中心
          </span>
        }
        open={open}
        centered
        width={1100}
        style={{ maxWidth: 'calc(100vw - 32px)' }}
        onCancel={onClose}
        className="resource-publication-modal"
        mask={{ closable: !busy }}
        footer={
          <div className="publication-footer">
            <span className="publication-footer-hint">
              已选 <strong>{selectedTargets.length}</strong> 项 · 发布前自动保存草稿
            </span>
            <Space size={8} wrap>
              <Button onClick={onClose}>关闭</Button>
              {failures.length > 0 ? (
                <Button
                  danger
                  disabled={busy}
                  onClick={() => onPublish(failures)}
                  icon={<RefreshCw size={14} />}
                >
                  重试失败（{failures.length}）
                </Button>
              ) : null}
              <Button
                type="primary"
                disabled={busy || selectedTargets.length === 0}
                loading={busy}
                icon={busy ? undefined : <CloudUpload size={15} />}
                onClick={() => onPublish(selectedTargets)}
              >
                {busy
                  ? `发布中 ${finished}/${completed.length}`
                  : `发布所选（${selectedTargets.length}）`}
              </Button>
            </Space>
          </div>
        }
      >
        <p className="publication-description">
          管理当前应用的页面和接口。保存保留草稿，发布后更新正式版本。
        </p>
        <div className="publication-overview">
          <span>
            <i className="publication-dot pending" />
            待发布 <strong>{pendingCount}</strong>
          </span>
          <span>
            <i className="publication-dot published" />
            已是最新{' '}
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
              状态未知 <strong>{unknownCount}</strong>
            </span>
          ) : null}
          <span className="publication-total">共 {targets.length} 项</span>
        </div>
        {error ? (
          <Alert
            type="warning"
            showIcon
            title="部分发布状态暂时无法获取"
            description={error}
            action={
              <Button size="small" onClick={onRefresh} disabled={busy}>
                重试
              </Button>
            }
          />
        ) : null}
        <div className="publication-filters">
          <Segmented
            value={kind}
            onChange={(value) => setKind(String(value))}
            options={[
              { label: '全部', value: 'all' },
              { label: '页面', value: 'page' },
              { label: '接口', value: 'api' },
            ]}
          />
          <div className="publication-filter-actions">
            <Input
              aria-label="搜索发布资源"
              placeholder="搜索页面或接口"
              allowClear
              prefix={<Search size={14} />}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Tooltip title="刷新状态">
              <Button
                aria-label="刷新状态"
                onClick={onRefresh}
                loading={loading}
                disabled={busy}
                icon={<RefreshCw size={14} />}
              />
            </Tooltip>
          </div>
        </div>
        {completed.length > 0 ? (
          <div className="publication-progress" role="status">
            成功 {completed.filter((result) => result.phase === 'success').length} · 跳过{' '}
            {completed.filter((result) => result.phase === 'skipped').length} · 失败{' '}
            {completed.filter((result) => result.phase === 'failed').length}
            {busy ? ` · 正在处理 ${finished}/${completed.length}` : ''}
          </div>
        ) : null}
        <Table<ResourcePublicationTarget>
          rowKey={publicationKey}
          size="small"
          dataSource={visible}
          loading={loading && !busy}
          tableLayout="fixed"
          pagination={{ pageSize: 20, hideOnSinglePage: true, size: 'small' }}
          scroll={{ x: 990, y: 'min(50vh, 510px)' }}
          locale={{ emptyText: query ? '没有匹配的页面或接口' : '暂无可发布资源' }}
          columns={[
            {
              title: (
                <Checkbox
                  aria-label="选择当前列表全部资源"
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
                  aria-label={`选择 ${target.name}`}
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
            { title: '名称', dataIndex: 'name', width: 250, ellipsis: true },
            {
              title: '类型',
              width: 85,
              render: (_, target) => (
                <span className="publication-muted">{typeLabels[target.fileType]}</span>
              ),
            },
            {
              title: '发布状态',
              width: 115,
              render: (_, target) => <ResourcePublicationBadge target={target} />,
            },
            {
              title: '草稿',
              width: 95,
              render: (_, target) => (
                <span
                  title={
                    target.syncIssue?.message ??
                    (target.syncStatus === 'metadata-only'
                      ? '草稿存于后台，打开文件时加载正文'
                      : undefined)
                  }
                >
                  {syncText(target)}
                  {target.syncIssue && onRecover ? (
                    <Button
                      type="link"
                      size="small"
                      disabled={busy}
                      aria-label={`处理 ${target.name} 的同步问题`}
                      onClick={() => onRecover(target.syncIssue!.fileId)}
                    >
                      处理
                    </Button>
                  ) : null}
                </span>
              ),
            },
            {
              title: '上次发布',
              width: 155,
              render: (_, target) => (
                <span className="publication-time">
                  {target.status?.publishTime
                    ? new Date(target.status.publishTime).toLocaleString('zh-CN', { hour12: false })
                    : '—'}
                </span>
              ),
            },
            {
              title: '本次结果',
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
                          aria-label={`查看 ${target.name} 的发布详情`}
                          onClick={() =>
                            setDetail({
                              name: target.name,
                              message: result.message,
                              fileId: result.recoveryFileId ?? target.fileId,
                            })
                          }
                        >
                          查看详情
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
        title="发布失败详情"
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
                处理同步问题
              </Button>
            )}
            <Button onClick={() => setDetail(undefined)}>关闭详情</Button>
          </Space>
        }
      >
        <Typography.Paragraph strong>{detail?.name}</Typography.Paragraph>
        <Typography.Paragraph type="secondary">请修正以下问题后重试发布。</Typography.Paragraph>
        <ul className="publication-error-details">
          {failureMessages(detail?.message).map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Modal>
    </>
  );
}
