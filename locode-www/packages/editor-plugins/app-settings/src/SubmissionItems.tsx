import { Button, Descriptions, Space, Typography } from 'antd';
import { useState } from 'react';
import type { SubmissionDetail, SubmissionItem } from '@locode/specialty/submission-types';
import { submissionText as t } from './specialty-submission';

export function SubmissionItems({
  items,
  decisions,
}: {
  items: SubmissionItem[];
  decisions?: SubmissionDetail['decisions'] | undefined;
}) {
  const [expandedItem, setExpandedItem] = useState<string>();
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      {items.map((item) => {
        const decision = decisions?.[item.itemId];
        return (
          <section key={item.itemId} aria-label={item.entry.title}>
            <Typography.Title level={5}>{item.entry.title}</Typography.Title>
            <Descriptions size="small" column={1}>
              <Descriptions.Item label={t('proposal')}>
                {t(item.proposal)} · {item.rationale}
              </Descriptions.Item>
              {item.targetRef && (
                <Descriptions.Item label={t('target')}>
                  <a
                    href={
                      location.pathname.replace(/\/ide\/?$/, '').replace(/\/$/, '') +
                      '/specialty/entry?entryId=' +
                      encodeURIComponent(item.targetRef.split('@')[0]!)
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    {item.targetRef} · {t('openTarget')}
                  </a>
                </Descriptions.Item>
              )}
              <Descriptions.Item label={t('source')}>
                {item.artifactRef} · {item.anchor}
              </Descriptions.Item>
              {item.excerpt && (
                <Descriptions.Item label={t('evidence')}>{item.excerpt}</Descriptions.Item>
              )}
              <Descriptions.Item label={t('permission')}>{item.permission}</Descriptions.Item>
              <Descriptions.Item label={t('summary')}>{item.entry.summary}</Descriptions.Item>
              <Descriptions.Item label={t('proposedText')}>
                <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                  {item.entry.bodyMarkdown}
                </Typography.Paragraph>
              </Descriptions.Item>
              {!!item.entry.applicability?.conditions?.length && (
                <Descriptions.Item label={t('conditions')}>
                  {item.entry.applicability.conditions.join(' / ')}
                </Descriptions.Item>
              )}
              {!!item.entry.applicability?.exceptions?.length && (
                <Descriptions.Item label={t('exceptions')}>
                  {item.entry.applicability.exceptions.join(' / ')}
                </Descriptions.Item>
              )}
              {decision?.entry && decision.entry.bodyMarkdown !== item.entry.bodyMarkdown && (
                <Descriptions.Item label={t('approvedText')}>
                  <Typography.Paragraph style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                    {decision.entry.bodyMarkdown}
                  </Typography.Paragraph>
                </Descriptions.Item>
              )}
              {decisions && (
                <Descriptions.Item label={t('reviewResult')}>
                  <Space wrap>
                    {t(decision?.decision ?? 'pending')}
                    {decision?.targetRef}
                    {decision?.publishedRef}
                  </Space>
                </Descriptions.Item>
              )}
            </Descriptions>
            <Button
              size="small"
              type="link"
              onClick={() =>
                setExpandedItem(expandedItem === item.itemId ? undefined : item.itemId)
              }
            >
              {t(expandedItem === item.itemId ? 'collapse' : 'completePreview')}
            </Button>
            {expandedItem === item.itemId && (
              <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {JSON.stringify(
                  { entry: item.entry, sources: item.sources, tagDefinitions: item.tagDefinitions },
                  null,
                  2,
                )}
              </pre>
            )}
          </section>
        );
      })}
    </Space>
  );
}
