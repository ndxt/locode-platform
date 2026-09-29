import { CheckCircle2, ChevronRight, Circle, Clock3, HelpCircle, XCircle } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import { compactText } from './toolDisplay.js';
import type { TimelineItem } from './types.js';
import { statusText, type AgentChatTranslator } from './i18n.js';

export function MessageMeta({ createdAt }: { createdAt: number }) {
  const time = formatTimelineTime(createdAt);
  if (!time) return null;
  return (
    <div className="message-meta">
      <time
        dateTime={new Date(createdAt).toISOString()}
        title={new Date(createdAt).toLocaleString()}
      >
        {time}
      </time>
    </div>
  );
}

export function TimelineTime({ createdAt }: { createdAt: number }) {
  const time = formatTimelineTime(createdAt);
  return time ? <span className="timeline-time">{time}</span> : null;
}

export function StatusPill({ status }: { status: string }) {
  const { t } = useTranslation('agentChat');
  if (['succeeded', 'completed'].includes(status)) {
    return (
      <span
        className="status-pill success icon-only"
        aria-label={statusLabel(status, t)}
        title={statusLabel(status, t)}
      >
        <CheckCircle2 size={14} />
      </span>
    );
  }
  return <span className={`status-pill ${statusClass(status)}`}>{statusLabel(status, t)}</span>;
}

export function StatusIcon({ status }: { status: string }) {
  if (status === 'running' || status === 'preview' || status === 'waiting_permission')
    return <Clock3 size={14} />;
  if (status === 'error' || status === 'failed' || status === 'deny') return <XCircle size={14} />;
  if (status === 'pending' || status === 'ask' || status === 'incomplete' || status === 'deferred')
    return <HelpCircle size={14} />;
  if (status === 'completed' || status === 'succeeded' || status === 'allow')
    return <CheckCircle2 size={14} />;
  return <Circle size={14} />;
}

export function CardChevron() {
  return <ChevronRight size={15} className="card-chevron" />;
}

export function getRunningElapsedMs(
  startedAt: number | undefined,
  now: number,
  elapsedOffsetMs = 0,
): number {
  return Math.max(0, elapsedOffsetMs + (startedAt === undefined ? 0 : now - startedAt));
}

export function formatResultSummary(
  item: Extract<TimelineItem, { type: 'result' }>,
  t?: AgentChatTranslator,
): string {
  const parts: string[] = [];
  if (item.stopReason) {
    parts.push(t ? t('timeline.stop', { reason: item.stopReason }) : `Stop: ${item.stopReason}`);
  }
  if (typeof item.durationMs === 'number' && Number.isFinite(item.durationMs)) {
    const duration = formatCompletedDuration(item.durationMs);
    parts.push(t ? t('timeline.elapsed', { duration }) : `Elapsed: ${duration}`);
  }
  return parts.join(' · ');
}

export function formatCompletedDuration(ms: number): string {
  if (ms < 1000) return '<1s';
  return formatElapsed(ms);
}

export function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  if (totalSeconds < 60) return `${Math.max(1, totalSeconds)}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`;
}

export function statusClass(status: string): string {
  if (['error', 'failed', 'deny'].includes(status)) return 'error';
  if (
    ['waiting_permission', 'pending', 'ask', 'preview', 'incomplete', 'deferred'].includes(status)
  )
    return 'warning';
  if (['succeeded', 'completed', 'allow', 'allow_similar', 'allow_all'].includes(status))
    return 'success';
  return 'neutral';
}

export function assertNever(value: never): never {
  throw new Error(`Unhandled value: ${JSON.stringify(value)}`);
}

function formatTimelineTime(createdAt: number): string {
  if (!Number.isFinite(createdAt) || createdAt < 946684800000) return '';
  const date = new Date(createdAt);
  if (!Number.isFinite(date.getTime())) return '';
  const time = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
  return date.toDateString() === new Date().toDateString()
    ? time
    : `${date.toLocaleDateString()} ${time}`;
}

function statusLabel(status: string, t: AgentChatTranslator): string {
  return compactText(statusText(status, t), 28);
}
