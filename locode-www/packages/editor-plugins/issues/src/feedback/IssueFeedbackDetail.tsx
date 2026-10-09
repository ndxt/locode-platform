import { useEffect, useRef, useState } from 'react';
import { Alert, Avatar, Button, Card, Empty, Space, Spin, Tag } from 'antd';
import { MessageSquare } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { LocodeVditorUploadOptions, VditorTheme } from '@shenbi/vditor-tools';
import { addFeedbackComment, getFeedbackIssue, listFeedbackComments } from '../api';
import type { IssueComment, IssueRecord } from '../types';
import { IssueFeedbackContent } from './IssueFeedbackContent';
import { IssueFeedbackCommentEditor } from './IssueFeedbackCommentEditor';
import { feedbackDate, feedbackIssueStatus } from './IssueFeedbackList';

export function IssueFeedbackDetail({
  context,
  taskId,
  userCode,
  locale,
  theme,
  upload,
  onBusyChange,
}: {
  context: PluginContext;
  taskId: string;
  userCode: string;
  locale: string;
  theme: VditorTheme;
  upload?: LocodeVditorUploadOptions;
  onBusyChange: (busy: boolean) => void;
}) {
  const { t } = useTranslation('pluginIssues');
  const [issue, setIssue] = useState<IssueRecord>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [comments, setComments] = useState<IssueComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState('');
  const [commentsRefresh, setCommentsRefresh] = useState(0);
  const [comment, setComment] = useState('');
  const [posting, setPosting] = useState(false);
  const postingRef = useRef(false);
  const scopeRef = useRef({ active: true });
  const contextRef = useRef(context);
  contextRef.current = context;
  const applicationId = context.backend?.applicationId;
  const topUnit = context.backend?.topUnit;

  useEffect(() => {
    const scope = { active: true };
    scopeRef.current = scope;
    setLoading(true);
    setError('');
    setIssue(undefined);
    setComments([]);
    setComment('');
    setPosting(false);
    postingRef.current = false;
    void getFeedbackIssue(contextRef.current, taskId)
      .then((result) => {
        if (!scope.active) return;
        if (result.taskReporter !== userCode) throw new Error(t('feedback.notOwn'));
        setIssue(result);
      })
      .catch((failure: unknown) => {
        if (scope.active) setError(failure instanceof Error ? failure.message : String(failure));
      })
      .finally(() => {
        if (scope.active) setLoading(false);
      });
    return () => {
      scope.active = false;
    };
  }, [applicationId, topUnit, taskId, userCode, refresh]);

  useEffect(() => {
    if (!issue) return;
    let active = true;
    setCommentsLoading(true);
    setCommentsError('');
    void listFeedbackComments(contextRef.current, taskId)
      .then((result) => {
        if (active) setComments(result);
      })
      .catch((failure: unknown) => {
        if (active) setCommentsError(failure instanceof Error ? failure.message : String(failure));
      })
      .finally(() => {
        if (active) setCommentsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applicationId, topUnit, taskId, userCode, issue, commentsRefresh]);

  const postComment = async () => {
    if (!comment.trim() || postingRef.current || !issue) return;
    const scope = scopeRef.current;
    postingRef.current = true;
    setPosting(true);
    onBusyChange(true);
    try {
      await addFeedbackComment(context, taskId, comment.trim());
      if (!scope.active || scopeRef.current !== scope) return;
      setComment('');
      setCommentsRefresh((value) => value + 1);
      context.notifications?.success?.(t('feedback.commentSent'));
    } catch (failure) {
      if (!scope.active || scopeRef.current !== scope) return;
      context.notifications?.error?.(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (scope.active && scopeRef.current === scope) {
        postingRef.current = false;
        setPosting(false);
        onBusyChange(false);
      }
    }
  };

  if (loading)
    return (
      <div className="issue-feedback-loading">
        <Spin />
      </div>
    );
  if (error)
    return (
      <Alert
        showIcon
        type="error"
        title={t('feedback.detailFailed')}
        description={error}
        action={
          <Button onClick={() => setRefresh((value) => value + 1)}>{t('feedback.retry')}</Button>
        }
      />
    );
  if (!issue) return null;
  const metadata = [
    [
      t('common.type'),
      t(`type.${issue.taskClass === 'B' ? 'bug' : issue.taskClass === 'F' ? 'feature' : 'task'}`),
    ],
    [t('common.priority'), t(`priority.${issue.taskPriority}`)],
    [t('common.assignee'), issue.taskOfficerName || issue.taskOfficer || t('common.unassigned')],
    [t('common.deadline'), feedbackDate(issue.deadlineTime, locale)],
    [t('feedback.updatedTime'), feedbackDate(issue.lastUpdateTime, locale)],
  ];
  const labels = (issue.issueLabels ?? '')
    .split(',')
    .map((label) => label.trim())
    .filter(Boolean);
  return (
    <article className="issue-feedback-detail">
      <header className="issues-detail__header">
        <div>
          <div className="issues-detail__title-line">
            <h1>{issue.taskTitle}</h1>
            <span>#{issue.issueNo}</span>
          </div>
          <p>
            <Tag color={issue.taskState === 'C' ? 'purple' : 'green'}>
              {feedbackIssueStatus(issue)}
            </Tag>
            {issue.taskReporterName || issue.taskReporter} · {t('detail.created')}{' '}
            {feedbackDate(issue.createTime, locale)}
          </p>
        </div>
      </header>
      <div className="issues-detail__grid">
        <section className="issues-detail__main">
          <Card className="issues-markdown-card" aria-label={t('feedback.description')}>
            {issue.taskContent ? (
              <IssueFeedbackContent context={context} value={issue.taskContent} theme={theme} />
            ) : (
              <Empty description={t('detail.emptyBody')} />
            )}
          </Card>
          <div className="issues-timeline-title">
            <MessageSquare size={17} />
            {t('detail.comments')} <span>{comments.length}</span>
          </div>
          {commentsError ? (
            <Alert
              showIcon
              type="error"
              title={t('feedback.commentsFailed')}
              description={commentsError}
              action={
                <Button onClick={() => setCommentsRefresh((value) => value + 1)}>
                  {t('feedback.retry')}
                </Button>
              }
            />
          ) : null}
          <Spin spinning={commentsLoading}>
            <div className="issues-comments">
              {comments.map((item) => (
                <article key={item.logId} className="issues-comment">
                  <header>
                    <Avatar size={26}>{(item.userName || item.userCode).slice(0, 1)}</Avatar>
                    <strong>{item.userName || item.userCode}</strong>
                    <time>{feedbackDate(item.logTime, locale)}</time>
                  </header>
                  <IssueFeedbackContent context={context} value={item.logContent} theme={theme} />
                </article>
              ))}
              {!comments.length && !commentsLoading && !commentsError ? (
                <Empty description={t('feedback.commentsEmpty')} />
              ) : null}
            </div>
          </Spin>
          <Card title={t('detail.addComment')} className="issues-comment-editor">
            <IssueFeedbackCommentEditor
              context={context}
              value={comment}
              onChange={setComment}
              upload={upload}
              theme={theme}
              disabled={posting}
            />
            <div className="issues-editor-actions">
              <Button
                type="primary"
                loading={posting}
                disabled={!comment.trim()}
                onClick={() => void postComment()}
              >
                {t('feedback.commentSend')}
              </Button>
            </div>
          </Card>
        </section>
        <aside className="issues-detail__aside">
          {metadata.map(([label, value]) => (
            <div key={label} className="issues-meta-item">
              <label>{label}</label>
              <span>{value}</span>
            </div>
          ))}
          <div className="issues-meta-item">
            <label>{t('common.labels')}</label>
            <Space wrap>
              {labels.length
                ? labels.map((label) => <Tag key={label}>{label}</Tag>)
                : t('common.none')}
            </Space>
          </div>
        </aside>
      </div>
    </article>
  );
}
