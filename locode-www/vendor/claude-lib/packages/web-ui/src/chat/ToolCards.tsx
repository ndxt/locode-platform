import { memo } from 'react';
import { CheckCircle2, FileCode2, Loader2, Search, TerminalSquare, XCircle } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import { summarizeFileRead, summarizeToolInput, summarizeToolResult } from './toolDisplay.js';
import { MessageMeta, StatusIcon, StatusPill, statusClass } from './timelineRenderUtils.js';
import type { CompactGroupItem } from './timelineBlocks.js';
import type { FileReadTimelineItem, ToolTimelineItem } from './types.js';
import { formatUnknown } from './format.js';
import { displayToolName } from './i18n.js';
import { toolDisplayStatus } from './toolPermissionStatus.js';
import { statusText as localizedStatusText } from './i18n.js';
import { formatWorkspaceToolValue, useWorkspaceRoot } from './workspacePathDisplay.js';

export const ToolCallCard = memo(function ToolCallCard({ item }: { item: ToolTimelineItem }) {
  const { t } = useTranslation('agentChat');
  const workspaceRoot = useWorkspaceRoot();
  if (item.toolName === 'WebSearch') return <WebSearchCard item={item} />;
  const result = summarizeToolResult(item, t, workspaceRoot);
  return (
    <details className={`timeline-card tool-card ${statusClass(item.status)}`}>
      <summary>
        <TerminalSquare size={15} />
        <span title={item.toolName}>{displayToolName(item.toolName, t)}</span>
        <span className="tool-summary">{summarizeToolInput(item, t, workspaceRoot)}</span>
        <StatusPill status={toolDisplayStatus(item)} />
      </summary>
      <div className="card-grid">
        <span>{t('tools.input')}</span>
        <pre>{formatUnknown(formatWorkspaceToolValue(item.input, workspaceRoot))}</pre>
        {item.progress.length > 0 && (
          <>
            <span>{t('tools.progress')}</span>
            <pre>
              {formatUnknown(formatWorkspaceToolValue(item.progress.at(-1), workspaceRoot))}
            </pre>
          </>
        )}
        {item.preview !== undefined && (
          <>
            <span>{t('tools.preview')}</span>
            <pre>{formatUnknown(formatWorkspaceToolValue(item.preview, workspaceRoot))}</pre>
          </>
        )}
        {result && (
          <>
            <span>{t('tools.result')}</span>
            <pre>{result}</pre>
          </>
        )}
      </div>
    </details>
  );
});

const WebSearchCard = memo(function WebSearchCard({ item }: { item: ToolTimelineItem }) {
  const { t } = useTranslation('agentChat');
  const result = asRecord(item.result);
  const latestProgress = asRecord(item.progress.at(-1));
  const input = asRecord(item.input);
  const query =
    stringField(result, 'query') ??
    stringField(latestProgress, 'query') ??
    stringField(input, 'query');
  const resultCount =
    numberField(result, 'resultCount') ?? numberField(latestProgress, 'resultCount');
  const resultSources = sourceList(result?.sources) ?? [];
  const progressSources = sourceList(latestProgress?.sources) ?? [];
  const successful = item.status === 'succeeded';
  const sources = successful ? (resultSources.length > 0 ? resultSources : progressSources) : [];
  const statusText =
    item.status === 'running'
      ? query
        ? t('tools.searching', { query })
        : t('tools.searchingWeb')
      : !successful
        ? localizedStatusText(toolDisplayStatus(item), t)
        : resultCount !== undefined
          ? t('tools.foundResults', { count: resultCount })
          : t('tools.webSearchCompleted');
  return (
    <details
      className={`timeline-card tool-card web-search-card ${statusClass(item.status)}`}
      open={item.status === 'running'}
    >
      <summary>
        <Search size={15} />
        <span>{displayToolName('WebSearch', t)}</span>
        <span className="tool-summary">{query ?? statusText}</span>
        <StatusPill status={toolDisplayStatus(item)} />
      </summary>
      <div className="card-grid">
        {query && (
          <>
            <span>{t('tools.query')}</span>
            <pre>{query}</pre>
          </>
        )}
        <span>{t('tools.status')}</span>
        <pre>{statusText}</pre>
        {item.isError && (
          <>
            <span>{t('tools.result')}</span>
            <pre>{summarizeToolResult(item, t)}</pre>
          </>
        )}
        {sources.length > 0 && (
          <>
            <span>{t('tools.sources')}</span>
            <div className="web-search-sources">
              {sources.map((source) => (
                <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
                  {source.title || source.url}
                </a>
              ))}
            </div>
          </>
        )}
      </div>
    </details>
  );
});

export const ToolGroupCard = memo(function ToolGroupCard({ items }: { items: CompactGroupItem[] }) {
  const { t } = useTranslation('agentChat');
  const running = items.some(
    (item) =>
      item.type === 'tool' && ['running', 'preview', 'waiting_permission'].includes(item.status),
  );
  const errors = items.filter((item) => item.type === 'tool' && item.status === 'error').length;
  const unresolved = items.find(
    (item) => item.type === 'tool' && ['deferred', 'incomplete'].includes(item.status),
  );
  const unresolvedStatus = unresolved?.type === 'tool' ? unresolved.status : undefined;
  return (
    <div className="tool-group-timed">
      <MessageMeta createdAt={items[0]?.createdAt ?? 0} />
      <details className={`timeline-card tool-group-card ${errors > 0 ? 'error' : ''}`}>
        <summary>
          {running ? (
            <Loader2 className="spin" size={15} />
          ) : errors > 0 ? (
            <XCircle size={15} />
          ) : unresolvedStatus ? (
            <StatusIcon status={unresolvedStatus} />
          ) : (
            <CheckCircle2 size={15} />
          )}
          <span>{t('tools.workspaceOperations', { count: items.length })}</span>
          {errors > 0 && (
            <span className="status-pill error">{t('tools.errors', { count: errors })}</span>
          )}
          {unresolvedStatus && <StatusPill status={unresolvedStatus} />}
        </summary>
        <div className="tool-group-list">
          {items.map((item) =>
            item.type === 'file_read' ? (
              <FileReadCard key={item.id} item={item} compact />
            ) : (
              <CompactToolRow key={item.id} item={item} />
            ),
          )}
        </div>
      </details>
    </div>
  );
}, areCompactGroupItemsEqual);

const CompactToolRow = memo(function CompactToolRow({ item }: { item: ToolTimelineItem }) {
  const { t } = useTranslation('agentChat');
  const workspaceRoot = useWorkspaceRoot();
  const inputSummary = summarizeToolInput(item, t, workspaceRoot);
  const errorSummary =
    item.isError || item.status === 'error' ? summarizeToolResult(item, t, workspaceRoot) : '';
  return (
    <div
      className={`compact-tool-row ${statusClass(item.status)}${errorSummary ? ' has-detail' : ''}`}
      title={errorSummary || inputSummary}
    >
      {item.permissionDecision || ['deferred', 'incomplete'].includes(item.status) ? (
        <StatusPill status={toolDisplayStatus(item)} />
      ) : (
        <StatusIcon status={item.status} />
      )}
      <strong title={item.toolName}>{displayToolName(item.toolName, t)}</strong>
      <span>{inputSummary}</span>
      {errorSummary && <small className="compact-tool-error">{errorSummary}</small>}
    </div>
  );
});

export const FileReadCard = memo(function FileReadCard({
  item,
  compact = false,
}: {
  item: FileReadTimelineItem;
  compact?: boolean;
}) {
  const { t } = useTranslation('agentChat');
  const workspaceRoot = useWorkspaceRoot();
  if (compact) {
    return (
      <div className="compact-tool-row file-read-row">
        <FileCode2 size={14} />
        <strong>{t('tools.read')}</strong>
        <span>{summarizeFileRead(item, t, workspaceRoot)}</span>
      </div>
    );
  }
  return (
    <article className="timeline-card file-read-card">
      <div className="card-title">
        <FileCode2 size={15} />
        <span>{t('tools.readFile')}</span>
        {item.truncated && <span className="status-pill warning">{t('tools.truncated')}</span>}
      </div>
      <div className="file-read-path">{summarizeFileRead(item, t, workspaceRoot)}</div>
    </article>
  );
});

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function stringField(record: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = record?.[key];
  return typeof value === 'string' && value ? value : undefined;
}

function numberField(record: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = record?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function sourceList(value: unknown): Array<{ title?: string; url: string }> | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.flatMap((item) => {
    const record = asRecord(item);
    const url = stringField(record, 'url');
    if (!url) return [];
    return [{ url, title: stringField(record, 'title') }];
  });
}

function areCompactGroupItemsEqual(
  previous: { items: CompactGroupItem[] },
  next: { items: CompactGroupItem[] },
): boolean {
  if (previous.items.length !== next.items.length) return false;
  return previous.items.every((item, index) => item === next.items[index]);
}
