import { Alert, Button, Checkbox, Modal, Space, Table, Tag, Typography } from 'antd';
import { useEffect, useState } from 'react';
import {
  needsPagePublication,
  type PagePublicationTarget,
  type PagePublicationResult,
  type PagePublicationState,
} from '../../../locode-shell/src/locode/page-publication';

export const publicationLabels: Record<PagePublicationState, string> = {
  unpublished: '未发布',
  published: '已发布',
  modified: '待发布更新',
  unknown: '状态未知',
};
const phaseLabels: Record<PagePublicationResult['phase'], string> = {
  queued: '等待处理',
  saving: '保存草稿中',
  syncing: '等待后台同步',
  publishing: '发布中',
  success: '已发布',
  skipped: '已是最新版本',
  failed: '失败',
};

export function PagePublicationBadge({
  target,
  dirty = false,
  onRefresh,
}: {
  target?: PagePublicationTarget | undefined;
  dirty?: boolean | undefined;
  onRefresh?: (() => void) | undefined;
}) {
  const state = target?.status?.status ?? 'unknown';
  const unsynced = ['local-only', 'pending', 'syncing', 'error', 'conflict'].includes(
    target?.syncStatus ?? '',
  );
  const text =
    state === 'published' && (dirty || unsynced) ? '正式版已发布' : publicationLabels[state];
  return (
    <span
      className="inline-flex items-center gap-1 text-[11px]"
      title={target?.status?.message ?? '发布状态与云图标的草稿同步状态独立'}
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
        {text}
      </span>
      {dirty ? <span>· 本地未保存</span> : unsynced ? <span>· 草稿未同步</span> : null}
      {state === 'unknown' && onRefresh ? (
        <button
          type="button"
          className="text-primary"
          onClick={(event) => {
            event.stopPropagation();
            onRefresh();
          }}
        >
          刷新
        </button>
      ) : null}
    </span>
  );
}

export function PagePublicationToolbar({
  target,
  dirty,
  busy,
  onSave,
  onPreview,
  onViewPublished,
  onPublish,
  onRefresh,
}: {
  target?: PagePublicationTarget | undefined;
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
    target && needsPagePublication(target, dirty ? new Set(target.relatedFileIds) : new Set());
  const publishLabel = dirty
    ? '保存并发布'
    : target?.status?.status === 'published' && !pending
      ? '已是最新'
      : '发布';
  return (
    <Space size={6}>
      <PagePublicationBadge target={target} dirty={dirty} onRefresh={onRefresh} />
      <Button size="small" disabled={busy || !target} onClick={onSave}>
        保存草稿
      </Button>
      <Button size="small" disabled={busy || !target} onClick={onPreview}>
        草稿预览
      </Button>
      <Button
        size="small"
        disabled={unknown || !target?.status?.hasPublishedVersion}
        onClick={onViewPublished}
      >
        查看正式版
      </Button>
      <Button
        size="small"
        type="primary"
        aria-label={publishLabel}
        aria-busy={busy}
        loading={busy}
        disabled={busy || !target || (!pending && !dirty) || unknown}
        onClick={onPublish}
      >
        {publishLabel}
      </Button>
    </Space>
  );
}

export function PagePublicationPanel({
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
}: {
  open: boolean;
  targets: PagePublicationTarget[];
  dirtyIds: ReadonlySet<string>;
  loading: boolean;
  busy: boolean;
  error?: string | undefined;
  results: Record<string, PagePublicationResult>;
  onClose(): void;
  onRefresh(): void;
  onPublish(targets: PagePublicationTarget[]): void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [edited, setEdited] = useState(false);
  const selectable = targets.filter(
    (target) => target.status && target.status.status !== 'unknown',
  );
  useEffect(() => {
    if (!open) setEdited(false);
  }, [open]);
  useEffect(() => {
    if (open && !edited && !busy)
      setSelected(
        new Set(
          targets
            .filter(
              (target) =>
                target.status &&
                target.status.status !== 'unknown' &&
                needsPagePublication(target, dirtyIds),
            )
            .map((target) => target.pageId),
        ),
      );
  }, [open, edited, busy, targets, dirtyIds]);
  const selectedTargets = selectable.filter((target) => selected.has(target.pageId));
  const failures = selectable.filter((target) => results[target.pageId]?.phase === 'failed');
  const completed = Object.values(results);
  const syncText = (target: PagePublicationTarget) =>
    target.relatedFileIds.some((id) => dirtyIds.has(id))
      ? '本地未保存'
      : target.syncStatus === 'metadata-only'
        ? '后台草稿（正文未下载）'
        : !target.fileId || target.syncStatus === 'clean'
          ? '草稿已同步'
          : target.syncStatus === 'conflict'
            ? '同步冲突'
            : target.syncStatus === 'error'
              ? '同步失败'
              : '等待草稿同步';
  return (
    <Modal
      title="页面发布"
      open={open}
      width={1000}
      onCancel={onClose}
      footer={null}
      mask={{ closable: !busy }}
    >
      <Typography.Paragraph type="secondary">
        发布当前应用的页面。保存只更新草稿，发布后正式地址才会更新。接口和流程独立管理。
      </Typography.Paragraph>
      {error ? (
        <Alert
          type="error"
          showIcon
          title="发布状态查询失败"
          description={error}
          action={<Button onClick={onRefresh}>重试</Button>}
        />
      ) : null}
      <Space wrap className="mb-3">
        <Button onClick={onRefresh} loading={loading} disabled={busy}>
          刷新状态
        </Button>
        <Button
          type="primary"
          disabled={busy || Boolean(error) || selectedTargets.length === 0}
          loading={busy}
          onClick={() => onPublish(selectedTargets)}
        >
          保存并发布{edited ? '所选页面' : '全部待发布页面'}（{selectedTargets.length}）
        </Button>
        <Button
          disabled={busy || Boolean(error) || failures.length === 0}
          onClick={() => onPublish(failures)}
        >
          仅重试失败项（{failures.length}）
        </Button>
      </Space>
      {completed.length > 0 ? (
        <Typography.Paragraph role="status">
          成功 {completed.filter((result) => result.phase === 'success').length} · 跳过{' '}
          {completed.filter((result) => result.phase === 'skipped').length} · 失败{' '}
          {completed.filter((result) => result.phase === 'failed').length}
          {busy ? ' · 正在处理' : ''}
        </Typography.Paragraph>
      ) : null}
      <Table<PagePublicationTarget>
        rowKey="pageId"
        size="small"
        dataSource={targets}
        loading={loading && !busy}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        scroll={{ x: 850 }}
        columns={[
          {
            title: (
              <Checkbox
                aria-label="选择全部页面"
                checked={selectable.length > 0 && selectedTargets.length === selectable.length}
                disabled={busy || Boolean(error)}
                onChange={(event) => {
                  setEdited(true);
                  setSelected(
                    new Set(event.target.checked ? selectable.map((target) => target.pageId) : []),
                  );
                }}
              />
            ),
            width: 40,
            render: (_, target) => (
              <Checkbox
                aria-label={`选择 ${target.pageName}`}
                disabled={
                  busy || Boolean(error) || !target.status || target.status.status === 'unknown'
                }
                checked={selected.has(target.pageId)}
                onChange={(event) => {
                  setEdited(true);
                  setSelected((previous) => {
                    const next = new Set(previous);
                    if (event.target.checked) next.add(target.pageId);
                    else next.delete(target.pageId);
                    return next;
                  });
                }}
              />
            ),
          },
          { title: '页面', dataIndex: 'pageName', ellipsis: true },
          {
            title: '类型',
            width: 100,
            render: (_, target) =>
              ({ page: 'PC 页面', mobile: '移动端', 'react-page': 'React 页面' })[target.fileType],
          },
          {
            title: '发布状态',
            width: 115,
            render: (_, target) => <PagePublicationBadge target={target} />,
          },
          { title: '草稿状态', width: 175, render: (_, target) => syncText(target) },
          {
            title: '上次发布',
            width: 155,
            render: (_, target) =>
              target.status?.publishTime
                ? new Date(target.status.publishTime).toLocaleString('zh-CN', { hour12: false })
                : '—',
          },
          {
            title: '本次结果',
            width: 200,
            render: (_, target) => {
              const result = results[target.pageId];
              return result ? (
                <span>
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
                  {result.phase === 'failed' ? <span role="alert">{result.message}</span> : null}
                </span>
              ) : (
                '—'
              );
            },
          },
        ]}
      />
    </Modal>
  );
}
