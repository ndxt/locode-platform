import { Alert, Descriptions, Tag } from 'antd';
import { useState } from 'react';
import { useCurrentLocale } from '@shenbi/i18n';
import type { SubmissionDetail } from '@locode/specialty/submission-types';
import { APPLICATION_TEMPLATE_COMMANDS, templateText } from './application-template';
import { TemplatePerson } from './TemplatePerson';
import { SubmissionItems } from './SubmissionItems';
import { submissionText as t, type InvokeSubmission } from './specialty-submission';

export function dateLabel(value: string | number | undefined, locale: string) {
  if (value == null) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString(locale);
}

export function SubmissionInformation({
  detail,
  currentUserCode,
  invoke,
  disabled = false,
  showItems = true,
}: {
  detail: SubmissionDetail;
  currentUserCode?: string | undefined;
  invoke: InvokeSubmission;
  disabled?: boolean;
  showItems?: boolean;
}) {
  const locale = useCurrentLocale();
  const [error, setError] = useState('');
  const contactReviewer = async () => {
    setError('');
    try {
      await invoke(APPLICATION_TEMPLATE_COMMANDS.contact, {
        userCode: detail.reviewer,
        userName: detail.reviewerName,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'));
    }
  };
  return (
    <>
      {error && <Alert type="error" title={error} showIcon />}
      <Descriptions size="small" column={1}>
        <Descriptions.Item label={t('number')}>{detail.submissionId}</Descriptions.Item>
        <Descriptions.Item label={templateText('status')}>
          <Tag>{t(detail.statusCode)}</Tag>
        </Descriptions.Item>
        <Descriptions.Item label={t('release')}>{detail.releaseId}</Descriptions.Item>
        {detail.operationId && (
          <Descriptions.Item label={t('receipt')}>{detail.operationId}</Descriptions.Item>
        )}
        {detail.baseSubmissionId && (
          <Descriptions.Item label={t('base')}>{detail.baseSubmissionId}</Descriptions.Item>
        )}
        <Descriptions.Item label={t('creator')}>
          {detail.creatorName || detail.creator} · {dateLabel(detail.createTime, locale)}
        </Descriptions.Item>
        <Descriptions.Item label={t('lastSubmitter')}>
          {detail.lastUpdatorName || detail.lastUpdator}
        </Descriptions.Item>
        {detail.reviewer && (
          <Descriptions.Item label={templateText('reviewer')}>
            <TemplatePerson
              userCode={detail.reviewer}
              name={detail.reviewerName}
              contactLabel={templateText('contactReviewer')}
              disabled={disabled}
              onContact={
                currentUserCode && currentUserCode !== detail.reviewer
                  ? () => void contactReviewer()
                  : undefined
              }
            />
          </Descriptions.Item>
        )}
        {detail.reviewTime != null && (
          <Descriptions.Item label={t('reviewTime')}>
            {dateLabel(detail.reviewTime, locale)}
          </Descriptions.Item>
        )}
        {detail.reviewComments && (
          <Descriptions.Item label={templateText('reviewComments')}>
            {detail.reviewComments}
          </Descriptions.Item>
        )}
      </Descriptions>
      {detail.permission && (
        <p>
          {t('permission')} · {detail.permission}
        </p>
      )}
      {detail.notes && (
        <p>
          {t('publicNotes')} · {detail.notes}
        </p>
      )}
      {showItems && <SubmissionItems items={detail.items} decisions={detail.decisions} />}
    </>
  );
}
