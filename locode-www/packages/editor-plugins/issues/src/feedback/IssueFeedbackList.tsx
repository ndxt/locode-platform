import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Empty, Pagination, Space, Spin, Switch, Tag, Tooltip } from 'antd';
import { CheckCircle2, CircleDot, Plus, RefreshCw } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { deleteFeedbackIssue, listFeedbackIssues } from '../api';
import type { IssueRecord } from '../types';
import { issueText } from '../i18n';

const PAGE_SIZE = 20;

export function feedbackIssueIsDeletable(issue: IssueRecord, userCode: string): boolean {
  return issue.taskReporter === userCode && issue.taskState === 'O' && !issue.taskOfficer?.trim();
}

export function feedbackIssueStatus(issue: IssueRecord): string {
  if (issue.taskState === 'C') return issueText('feedback.closed');
  return issueText(issue.taskOfficer?.trim() ? 'feedback.open' : 'feedback.unassigned');
}

export function feedbackDate(value: string | undefined, locale: string): string {
  if (!value) return issueText('feedback.notSet');
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(locale);
}

export function IssueFeedbackList({
  context,
  userCode,
  locale,
  includeClosed,
  onIncludeClosedChange,
  onCreate,
  onView,
  onEdit,
  onBusyChange,
}: {
  context: PluginContext;
  userCode: string;
  locale: string;
  includeClosed: boolean;
  onIncludeClosedChange: (checked: boolean) => void;
  onCreate: () => void;
  onView: (taskId: string) => void;
  onEdit: (taskId: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { t } = useTranslation('pluginIssues');
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [rows, setRows] = useState<IssueRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<string>();
  const deleteInProgress = useRef(false);
  const mounted = useRef(true);
  const contextRef = useRef(context);
  contextRef.current = context;
  const applicationId = context.backend?.applicationId;
  const topUnit = context.backend?.topUnit;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void listFeedbackIssues(contextRef.current, includeClosed, page, PAGE_SIZE)
      .then((result) => {
        if (!active) return;
        setRows(result.rows.filter((issue) => issue.taskReporter === userCode));
        setTotal(result.total);
      })
      .catch((failure: unknown) => {
        if (!active) return;
        setRows([]);
        setTotal(0);
        setError(failure instanceof Error ? failure.message : String(failure));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applicationId, topUnit, includeClosed, page, refresh, userCode]);

  const removeIssue = async (issue: IssueRecord) => {
    if (deleteInProgress.current || !feedbackIssueIsDeletable(issue, userCode)) return;
    deleteInProgress.current = true;
    setDeleting(issue.taskId);
    onBusyChange(true);
    try {
      const confirmed = await context.dialogs?.confirm?.(
        t('feedback.deleteConfirm', { title: issue.taskTitle }),
      );
      if (!confirmed || !mounted.current) return;
      await deleteFeedbackIssue(context, issue.taskId);
      if (!mounted.current) return;
      context.notifications?.success?.(t('feedback.deleted'));
      if (rows.length === 1 && page > 1) setPage(page - 1);
      else setRefresh((value) => value + 1);
    } catch (failure) {
      if (!mounted.current) return;
      context.notifications?.error?.(failure instanceof Error ? failure.message : String(failure));
      setRefresh((value) => value + 1);
    } finally {
      deleteInProgress.current = false;
      if (mounted.current) {
        setDeleting(undefined);
        onBusyChange(false);
      }
    }
  };

  return (
    <section className="issue-feedback-list">
      <header className="issue-feedback-toolbar">
        <Button type="primary" icon={<Plus size={16} />} onClick={onCreate} disabled={!!deleting}>
          {t('feedback.create')}
        </Button>
        <Space wrap>
          <label className="issue-feedback-state-switch">
            <Switch
              checked={includeClosed}
              aria-label={t('feedback.showAll')}
              disabled={!!deleting}
              onChange={(checked) => {
                setPage(1);
                onIncludeClosedChange(checked);
              }}
            />
            <span>{t('feedback.showAll')}</span>
          </label>
          <Button
            icon={<RefreshCw size={14} />}
            aria-label={t('feedback.refresh')}
            disabled={!!deleting || loading}
            onClick={() => setRefresh((value) => value + 1)}
          />
        </Space>
      </header>
      {error ? (
        <Alert
          type="error"
          showIcon
          title={t('feedback.listFailed')}
          description={error}
          action={
            <Button size="small" onClick={() => setRefresh((value) => value + 1)}>
              {t('feedback.retry')}
            </Button>
          }
        />
      ) : null}
      <Spin spinning={loading}>
        <div
          className="issues-list-card issue-feedback-list-card"
          role="list"
          aria-label={t('navigation.list')}
        >
          {rows.map((issue) => (
            <article key={issue.taskId} className="issues-row" role="listitem">
              <span
                className={`issues-state-icon ${issue.taskState === 'C' ? 'is-closed' : 'is-open'}`}
              >
                {issue.taskState === 'C' ? <CheckCircle2 size={19} /> : <CircleDot size={19} />}
              </span>
              <div>
                <div className="issues-row__title">
                  <Button
                    type="link"
                    className="issue-feedback-title-link"
                    disabled={!!deleting}
                    onClick={() => onView(issue.taskId)}
                  >
                    <strong>{issue.taskTitle}</strong>
                  </Button>
                  <Tag color={issue.taskState === 'C' ? 'purple' : 'green'}>
                    {feedbackIssueStatus(issue)}
                  </Tag>
                </div>
                <div className="issues-row__meta">
                  #{issue.issueNo} · {issue.taskReporterName || issue.taskReporter} ·{' '}
                  {t('detail.created')} {feedbackDate(issue.createTime, locale)}
                </div>
              </div>
              <div className="issues-row__aside">
                <span className="issues-unassigned">
                  {issue.taskOfficerName || issue.taskOfficer || t('common.unassigned')}
                </span>
                <Space size="small">
                  <Button
                    size="small"
                    type="link"
                    disabled={!!deleting}
                    onClick={() =>
                      feedbackIssueIsDeletable(issue, userCode)
                        ? onEdit(issue.taskId)
                        : onView(issue.taskId)
                    }
                  >
                    {t(
                      feedbackIssueIsDeletable(issue, userCode) ? 'feedback.edit' : 'feedback.view',
                    )}
                  </Button>
                  <Tooltip
                    title={
                      feedbackIssueIsDeletable(issue, userCode)
                        ? undefined
                        : t('feedback.deleteUnavailable')
                    }
                  >
                    <Button
                      size="small"
                      type="link"
                      danger
                      loading={deleting === issue.taskId}
                      disabled={!!deleting || !feedbackIssueIsDeletable(issue, userCode)}
                      onClick={() => void removeIssue(issue)}
                    >
                      {t('feedback.delete')}
                    </Button>
                  </Tooltip>
                </Space>
              </div>
            </article>
          ))}
          {!rows.length && !loading ? (
            <div className="issues-loading">
              <Empty description={t('feedback.empty')} />
            </div>
          ) : null}
        </div>
      </Spin>
      <Pagination
        current={page}
        pageSize={PAGE_SIZE}
        total={total}
        showSizeChanger={false}
        disabled={!!deleting}
        showTotal={(count) => t('list.total', { count })}
        onChange={setPage}
      />
    </section>
  );
}
