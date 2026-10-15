import { memo, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ChevronRight, Lightbulb } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import { MessageMeta } from './timelineRenderUtils.js';
import type { TimelineItem } from './types.js';

const MARKDOWN_PLUGINS = [remarkGfm];

export const UserMessageCard = memo(function UserMessageCard({
  item,
}: {
  item: Extract<TimelineItem, { type: 'user' }>;
}) {
  const { t } = useTranslation('agentChat');
  return (
    <article className="chat-bubble-row user-bubble-row">
      <MessageMeta createdAt={item.createdAt} />
      <div className="timeline-message user-message">
        <pre>{item.text}</pre>
        {item.inputKind === 'followup' && (
          <div className="queued-user-input-status" role="status">
            {t(
              item.queuedStatus === 'applied'
                ? 'composer.inputApplied'
                : item.queuedStatus === 'queued'
                  ? 'composer.inputQueued'
                  : 'composer.supplementaryMessage',
            )}
          </div>
        )}
        {item.attachments.length > 0 && (
          <div className="attachment-summary">
            {item.attachments
              .map((attachment) => attachment.name ?? attachment.uri ?? attachment.type)
              .join(', ')}
          </div>
        )}
      </div>
    </article>
  );
});

export const AssistantMessageCard = memo(function AssistantMessageCard({
  item,
}: {
  item: Extract<TimelineItem, { type: 'assistant' }>;
}) {
  return (
    <article className={item.streaming ? 'assistant-message streaming' : 'assistant-message'}>
      <MessageMeta createdAt={item.createdAt} />
      <div className="assistant-bubble">
        <MarkdownMessage text={item.text} />
      </div>
    </article>
  );
});

const MarkdownMessage = memo(function MarkdownMessage({ text }: { text: string }) {
  return <ReactMarkdown remarkPlugins={MARKDOWN_PLUGINS}>{text}</ReactMarkdown>;
});

export const ThinkingCard = memo(function ThinkingCard({
  item,
  active = false,
}: {
  item: Extract<TimelineItem, { type: 'thinking' }>;
  active?: boolean;
}) {
  const { t } = useTranslation('agentChat');
  const [manualOpen, setManualOpen] = useState(false);
  const open = active || manualOpen;

  useEffect(() => {
    if (!active) setManualOpen(false);
  }, [active]);

  return (
    <details
      className="thinking-card"
      open={open}
      onToggle={(event) => {
        if (active) return;
        setManualOpen(event.currentTarget.open);
      }}
    >
      <summary
        onClick={(event) => {
          if (active) event.preventDefault();
        }}
      >
        <Lightbulb size={15} />
        <span className="card-main">
          <span>{t('timeline.thinking')}</span>
          {item.redacted && <small>{t('timeline.thinkingRedacted')}</small>}
        </span>
        <ChevronRight size={15} className="card-chevron" />
      </summary>
      {open && (
        <>
          <div className="thinking-markdown">
            <MarkdownMessage
              text={item.redacted && !item.text ? t('timeline.thinkingRedactedBody') : item.text}
            />
          </div>
          <MessageMeta createdAt={item.createdAt} />
        </>
      )}
    </details>
  );
});
