import { memo, useState } from 'react';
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
  return (
    <article className="chat-bubble-row user-bubble-row">
      <div className="timeline-message user-message">
        <pre>{item.text}</pre>
        {item.attachments.length > 0 && (
          <div className="attachment-summary">
            {item.attachments
              .map((attachment) => attachment.name ?? attachment.uri ?? attachment.type)
              .join(', ')}
          </div>
        )}
        <MessageMeta createdAt={item.createdAt} />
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
      <div className="assistant-bubble">
        <MarkdownMessage text={item.text} />
        <MessageMeta createdAt={item.createdAt} />
      </div>
    </article>
  );
});

const MarkdownMessage = memo(function MarkdownMessage({ text }: { text: string }) {
  return <ReactMarkdown remarkPlugins={MARKDOWN_PLUGINS}>{text}</ReactMarkdown>;
});

export const ThinkingCard = memo(function ThinkingCard({
  item,
}: {
  item: Extract<TimelineItem, { type: 'thinking' }>;
}) {
  const { t } = useTranslation('agentChat');
  const [open, setOpen] = useState(false);
  return (
    <details
      className="thinking-card"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <Lightbulb size={15} />
        <span className="card-main">
          <span>{t('timeline.thinking')}</span>
          {item.redacted && <small>{t('timeline.thinkingRedacted')}</small>}
        </span>
        <ChevronRight size={15} className="card-chevron" />
      </summary>
      {open && (
        <>
          <pre>{item.redacted && !item.text ? t('timeline.thinkingRedactedBody') : item.text}</pre>
          <MessageMeta createdAt={item.createdAt} />
        </>
      )}
    </details>
  );
});
