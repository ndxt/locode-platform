import { Alert, Button, Checkbox, Space } from 'antd';
import { useState } from 'react';
import type { SubmissionDetail, SubmissionItem } from '@locode/specialty/submission-types';
import { SubmissionItems } from './SubmissionItems';
import { submissionText as t } from './specialty-submission';

export function SubmissionSelection({
  items,
  checked,
  onCheck,
  decisions,
  noKnowledgeReason,
  onCurate,
  busy,
}: {
  items: SubmissionItem[];
  checked?: string[];
  onCheck?: (id: string, selected: boolean) => void;
  decisions?: SubmissionDetail['decisions'] | undefined;
  noKnowledgeReason?: string | undefined;
  onCurate?: () => void;
  busy: boolean;
}) {
  const [expanded, setExpanded] = useState('');
  return (
    <section aria-label={t('prepared')} style={{ flex: '2 1 320px', minWidth: 0 }}>
      <h3>
        {t('prepared')} ({items.length})
      </h3>
      {!items.length &&
        (noKnowledgeReason ? (
          <Alert type="info" title={t('noKnowledge')} description={noKnowledgeReason} />
        ) : (
          <p>{t('emptyApplication')}</p>
        ))}
      {items.map((item) => (
        <div key={item.itemId}>
          <Space>
            {onCheck && (
              <Checkbox
                aria-label={item.entry.title}
                checked={checked?.includes(item.itemId) ?? false}
                disabled={busy}
                onChange={(e) => onCheck(item.itemId, e.target.checked)}
              />
            )}
            <Button
              type="link"
              aria-expanded={expanded === item.itemId}
              onClick={() => setExpanded(expanded === item.itemId ? '' : item.itemId)}
            >
              {item.entry.title}
            </Button>
          </Space>
          {expanded === item.itemId && <SubmissionItems items={[item]} decisions={decisions} />}
        </div>
      ))}
      {onCurate && (
        <Button style={{ marginTop: 12 }} disabled={busy} onClick={onCurate}>
          {t('curate')}
        </Button>
      )}
    </section>
  );
}
