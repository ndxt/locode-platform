import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Space, Spin } from 'antd';
import { useTranslation } from '@shenbi/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { IssueRecord } from '../types';
import { getFeedbackIssue } from '../api';
import { IssueFeedbackEditor, type IssueFeedbackEditorProps } from './IssueFeedbackEditor';
import { feedbackIssueIsDeletable } from './IssueFeedbackList';

export function IssueFeedbackEdit({
  context,
  taskId,
  userCode,
  onView,
  onSaved,
  ...editorProps
}: Omit<IssueFeedbackEditorProps, 'onCreated' | 'onUpdated' | 'existingIssue'> & {
  taskId: string;
  userCode: string;
  onView: (taskId: string) => void;
  onSaved: (issue: IssueRecord) => void;
}) {
  const { t } = useTranslation('pluginIssues');
  const [issue, setIssue] = useState<IssueRecord>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const contextRef = useRef(context);
  contextRef.current = context;
  const applicationId = context.backend?.applicationId;
  const topUnit = context.backend?.topUnit;
  useEffect(() => {
    let active = true;
    setIssue(undefined);
    setLoading(true);
    setError('');
    setBlocked(false);
    void getFeedbackIssue(contextRef.current, taskId)
      .then((result) => {
        if (!active) return;
        if (result.taskReporter !== userCode) throw new Error(t('feedback.notOwn'));
        if (!feedbackIssueIsDeletable(result, userCode)) {
          setBlocked(true);
          return;
        }
        setIssue(result);
      })
      .catch((failure: unknown) => {
        if (active) setError(failure instanceof Error ? failure.message : String(failure));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applicationId, topUnit, taskId, userCode, refresh]);
  if (loading)
    return (
      <div className="issue-feedback-loading">
        <Spin />
      </div>
    );
  if (blocked)
    return (
      <Alert
        type="warning"
        showIcon
        title={t('feedback.editUnavailable')}
        action={<Button onClick={() => onView(taskId)}>{t('feedback.view')}</Button>}
      />
    );
  if (error)
    return (
      <Alert
        type="error"
        showIcon
        title={t('feedback.detailFailed')}
        description={error}
        action={
          <Space>
            <Button onClick={() => setRefresh((value) => value + 1)}>{t('feedback.retry')}</Button>
          </Space>
        }
      />
    );
  if (!issue) return null;
  return (
    <IssueFeedbackEditor
      {...editorProps}
      context={context}
      existingIssue={issue}
      onCreated={onSaved}
      onUpdated={onSaved}
    />
  );
}
