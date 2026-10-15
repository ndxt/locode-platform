import { memo, useEffect, useState, type MouseEventHandler } from 'react';
import { useTranslation } from '@shenbi/i18n';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FolderPlus,
  GitCompare,
  ListChecks,
  Loader2,
  PauseCircle,
  Sparkles,
  TerminalSquare,
  Trash2,
  XCircle,
} from 'lucide-react';
import { DiffPreview } from './DiffPreview.js';
import { ContextUsageSummary } from './ContextUsageSummary.js';
import { formatUnknown } from './format.js';
import { compactText } from './toolDisplay.js';
import {
  CardChevron,
  StatusPill,
  TimelineTime,
  assertNever,
  formatCompletedDuration,
  formatElapsed,
  formatResultSummary,
  getRunningElapsedMs,
  statusClass,
} from './timelineRenderUtils.js';
import type { TimelineItem } from './types.js';
import {
  formatWorkspacePath,
  formatWorkspacePathText,
  useWorkspaceRoot,
} from './workspacePathDisplay.js';

export const FileChangeCard = memo(function FileChangeCard({
  item,
  onOpenFile,
}: {
  item: Extract<TimelineItem, { type: 'file_change' }>;
  onOpenFile(path: string): void;
}) {
  const { t } = useTranslation('agentChat');
  const workspaceRoot = useWorkspaceRoot();
  const filePath = formatWorkspacePath(item.filePath, workspaceRoot);
  const isDelete = item.mode === 'delete_file' || item.mode === 'delete_directory';
  const isDirectoryCreate = item.mode === 'create_directory';
  const isMove = item.mode === 'move_file' || item.mode === 'move_directory';
  const canOpenFile = !isDelete && !isDirectoryCreate && item.mode !== 'move_directory';
  const pathLabel =
    isMove && item.sourcePath && item.destinationPath
      ? `${formatWorkspacePath(item.sourcePath, workspaceRoot)} -> ${formatWorkspacePath(item.destinationPath, workspaceRoot)}`
      : filePath;
  return (
    <details className="timeline-card file-card">
      <summary>
        {isDelete ? (
          <Trash2 size={15} />
        ) : isDirectoryCreate ? (
          <FolderPlus size={15} />
        ) : (
          <GitCompare size={15} />
        )}
        <span>{fileChangeTitle(item.mode, t)}</span>
        <span className="file-card-path">{pathLabel}</span>
      </summary>
      {canOpenFile && (
        <button className="text-button file-card-open" onClick={() => onOpenFile(item.filePath)}>
          {t('fileChange.openFile', { filePath })}
        </button>
      )}
      {item.structuredPatch && (
        <DiffPreview preview={item.structuredPatch} compact={item.mode !== 'edit_preview'} />
      )}
      {item.userModified && <div className="card-note">{t('fileChange.userModified')}</div>}
    </details>
  );
});

export const SkillCard = memo(function SkillCard({
  item,
}: {
  item: Extract<TimelineItem, { type: 'skill' }>;
}) {
  const { t } = useTranslation('agentChat');
  return (
    <details className={`timeline-card skill-card ${statusClass(item.status)}`}>
      <summary>
        <Sparkles size={15} />
        {t('tools.skill')} {item.skill}
        <StatusPill status={item.status} />
      </summary>
      {item.args && <pre>{item.args}</pre>}
      {item.result !== undefined && <pre>{formatUnknown(item.result)}</pre>}
    </details>
  );
});

export const SubagentCard = memo(function SubagentCard({
  item,
}: {
  item: Extract<TimelineItem, { type: 'subagent' }>;
}) {
  const { t } = useTranslation('agentChat');
  const workspaceRoot = useWorkspaceRoot();
  return (
    <details
      className={`timeline-card subagent-card ${statusClass(item.status)}`}
      open={item.status === 'running' || item.status === 'incomplete' || item.status === 'error'}
    >
      <summary>
        {item.status === 'running' ? (
          <Loader2 className="spin" size={15} />
        ) : (
          <TerminalSquare size={15} />
        )}
        <span className="subagent-label">{t('subagent.label')}</span>
        <span className="subagent-title">
          {item.displayName ? `${item.displayName} · ` : ''}
          {item.agentType}: {item.description}
        </span>
        <StatusPill status={item.status} />
      </summary>
      <div className="card-grid">
        <span>{t('subagent.events')}</span>
        <strong>{item.eventCount}</strong>
        {item.latestActivity && (
          <>
            <span>{t('subagent.latest')}</span>
            <strong title={item.latestEventType}>
              {compactText(
                item.latestEventType?.startsWith('file_') ||
                  item.latestEventType === 'directory_create_applied'
                  ? formatWorkspacePathText(item.latestActivity, workspaceRoot)
                  : item.latestActivity,
                120,
              )}
            </strong>
          </>
        )}
        {typeof item.durationMs === 'number' && (
          <>
            <span>{t('subagent.elapsed')}</span>
            <strong>{formatCompletedDuration(item.durationMs)}</strong>
          </>
        )}
      </div>
      {item.result !== undefined && <pre>{compactText(formatUnknown(item.result), 1200)}</pre>}
    </details>
  );
});

export const TaskCard = memo(function TaskCard({
  item,
  onOpenFile,
}: {
  item: Extract<TimelineItem, { type: 'task' }>;
  onOpenFile(path: string): void;
}) {
  const workspaceRoot = useWorkspaceRoot();
  return (
    <article className={`timeline-card task-card ${statusClass(item.status)}`}>
      <div className="card-title">
        <ListChecks size={15} />
        <span>{item.summary ?? item.taskId}</span>
        <StatusPill status={item.status} />
      </div>
      {item.outputFile && (
        <button className="text-button" onClick={() => onOpenFile(item.outputFile!)}>
          {formatWorkspacePath(item.outputFile, workspaceRoot)}
        </button>
      )}
    </article>
  );
});

export const ContextUsageBar = memo(function ContextUsageBar({
  item,
}: {
  item: Extract<TimelineItem, { type: 'context' }>;
}) {
  return (
    <ContextUsageSummary
      usage={{ ...item, measuredAt: item.measuredAt ?? item.updatedAt }}
      snapshot
    />
  );
});

export const SystemCard = memo(function SystemCard({
  item,
  historical,
}: {
  item: Extract<TimelineItem, { type: 'system' }>;
  historical?: boolean;
}) {
  const { t } = useTranslation('agentChat');
  const title = item.titleI18nKey ? t(item.titleI18nKey, item.titleI18nOptions) : item.title;
  const detail = item.detailI18nKey ? t(item.detailI18nKey, item.detailI18nOptions) : item.detail;
  return (
    <article className="timeline-card system-card">
      <div className="card-title">
        <CheckCircle2 size={15} />
        <span className="card-main">
          {historical && <small>{t('timeline.historicalRecord')}</small>}
          <span>{title}</span>
          {detail && <small>{detail}</small>}
        </span>
        <TimelineTime createdAt={item.createdAt} />
        <CardChevron />
      </div>
    </article>
  );
});

export const RuntimeErrorCard = memo(function RuntimeErrorCard({
  item,
  onRetry,
  historical,
}: {
  item: Extract<TimelineItem, { type: 'runtime_error' }>;
  onRetry?: (() => void) | undefined;
  historical?: boolean;
}) {
  const { t } = useTranslation('agentChat');
  const primaryCode = runtimeErrorPrimaryCode(item.error) ?? item.code;
  const title = runtimeErrorTitle(primaryCode, item.message, t);
  return (
    <details className="timeline-card error-card" open>
      <summary>
        <AlertTriangle size={15} />
        <span className="card-summary-text">
          {historical && <small>{t('timeline.historicalRecord')} · </small>}
          {title}
        </span>
        {onRetry ? (
          <RetryButton
            onRetry={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onRetry();
            }}
          />
        ) : null}
      </summary>
      {item.code && <div className="card-note">{item.code}</div>}
      {title !== item.message && <div className="card-note">{item.message}</div>}
      {item.traceId && <div className="card-note">Trace: {item.traceId}</div>}
      {item.error !== undefined && <pre>{formatUnknown(item.error)}</pre>}
    </details>
  );
});

function runtimeErrorTitle(
  code: string | undefined,
  fallback: string,
  t: ReturnType<typeof useTranslation>['t'],
): string {
  switch (code) {
    case 'MODEL_OUTPUT_LIMIT':
    case 'AGENT_OUTPUT_LIMIT':
      return t('timeline.modelOutputLimit');
    case 'MODEL_TOOL_CALL_ASSEMBLY_CONFLICT':
      return t('timeline.toolCallAssemblyConflict');
    case 'MODEL_MALFORMED_TOOL_CALL':
      return t('timeline.toolCallJsonInvalid');
    case 'TOOL_INPUT_SCHEMA_INVALID':
      return t('timeline.toolInputSchemaInvalid');
    case 'MODEL_TOOL_IDENTITY_MISSING':
      return t('timeline.toolIdentityMissing');
    default:
      return fallback;
  }
}

function runtimeErrorPrimaryCode(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const direct = record.primaryErrorCode;
  if (typeof direct === 'string') return direct;
  const details = record.details;
  if (!details || typeof details !== 'object' || Array.isArray(details)) return undefined;
  const nested = (details as Record<string, unknown>).primaryErrorCode;
  return typeof nested === 'string' ? nested : undefined;
}

export const ResultCard = memo(function ResultCard({
  item,
  onRetry,
  historical,
}: {
  item: Extract<TimelineItem, { type: 'result' }>;
  onRetry?: (() => void) | undefined;
  historical?: boolean;
}) {
  const { t } = useTranslation('agentChat');
  const summary = formatResultSummary(item, t);
  const incomplete = item.stopReason === 'incomplete';
  const checkpoint = !item.isError && item.stopReason === 'batch_checkpoint';
  const stoppedByUser = item.isError && item.errors?.length === 1 && item.errors[0] === 'Stopped by user.';
  const interrupted = item.stopReason === 'aborted';
  return (
    <article
      className={item.isError ? 'timeline-card result-card error' : 'timeline-card result-card'}
    >
      <div className="card-title">
        {checkpoint || interrupted || stoppedByUser ? (
          <PauseCircle size={15} />
        ) : item.isError ? (
          <XCircle size={15} />
        ) : (
          <CheckCircle2 size={15} />
        )}
        <span className="card-main">
          <small>
            {historical ? t('timeline.historicalRecord') : t('timeline.currentRunResult')}
          </small>
          <span>
            {stoppedByUser
              ? t('timeline.stoppedByUser')
              : checkpoint ? t('timeline.batchCheckpoint')
              : interrupted
                ? t('timeline.runInterrupted')
                : incomplete
                  ? t('timeline.incompleteAnswer')
                  : item.isError
                    ? t('timeline.runFailed')
                    : t('timeline.runComplete')}
          </span>
          {summary && <small>{summary}</small>}
          {typeof item.costUsd === 'number' && (
            <small>{t('timeline.cost', { cost: item.costUsd.toFixed(4) })}</small>
          )}
        </span>
        {item.isError && onRetry ? <RetryButton onRetry={onRetry} /> : null}
        <TimelineTime createdAt={item.createdAt} />
        <CardChevron />
      </div>
      {checkpoint && <div className="card-note">{t('timeline.batchCheckpointDetail')}</div>}
      {item.errors?.length ? <pre>{item.errors.join('\n')}</pre> : null}
      {item.traceId ? <div className="card-note">Trace: {item.traceId}</div> : null}
    </article>
  );
});

function RetryButton({ onRetry }: { onRetry: MouseEventHandler<HTMLButtonElement> }) {
  const { t } = useTranslation('agentChat');
  return (
    <button
      className="timeline-retry-button"
      type="button"
      title={t('timeline.retryWithContinueHint')}
      onClick={onRetry}
    >
      {t('timeline.retry')}
    </button>
  );
}

export const CompactCard = memo(function CompactCard({
  item,
}: {
  item: Extract<TimelineItem, { type: 'compact' }>;
}) {
  const { t } = useTranslation('agentChat');
  const metadata =
    item.metadata && typeof item.metadata === 'object' && !Array.isArray(item.metadata)
      ? (item.metadata as Record<string, unknown>)
      : {};
  const outcome =
    metadata.outcome === 'compacted' ||
    metadata.outcome === 'skipped' ||
    metadata.outcome === 'failed'
      ? metadata.outcome
      : metadata.compacted === true
        ? 'compacted'
        : metadata.compacted === false
          ? 'skipped'
          : 'unknown';
  const titleKey = {
    compacted: 'timeline.contextCompacted',
    skipped: 'timeline.contextCompactSkipped',
    failed: 'timeline.contextCompactFailed',
    unknown: 'timeline.contextCompactUnknown',
  }[outcome];
  const statusReason =
    typeof metadata.statusReason === 'string' ? metadata.statusReason : undefined;
  return (
    <details className={`timeline-card system-card compact-${outcome}`}>
      <summary>
        <ChevronDown size={15} />
        <span className="card-main">
          <span>{t(titleKey)}</span>
          {typeof metadata.inputTokensBefore === 'number' &&
            typeof metadata.inputTokensAfter === 'number' && (
              <small>
                {t('timeline.contextCompactChange', {
                  before: metadata.inputTokensBefore.toLocaleString(),
                  after: metadata.inputTokensAfter.toLocaleString(),
                })}
              </small>
            )}
          {statusReason && (
            <small>
              {t(`timeline.contextCompactReasons.${statusReason}`, { defaultValue: statusReason })}
            </small>
          )}
        </span>
        <TimelineTime createdAt={item.createdAt} />
      </summary>
      {typeof metadata.targetInputTokens === 'number' && (
        <div className="card-note">
          {t('timeline.contextCompactTarget', {
            tokens: metadata.targetInputTokens.toLocaleString(),
          })}
        </div>
      )}
      <pre>{formatUnknown(item.metadata)}</pre>
    </details>
  );
});

export function RunningIndicator({
  startedAt,
  elapsedOffsetMs = 0,
}: {
  startedAt?: number;
  elapsedOffsetMs?: number;
}) {
  const { t } = useTranslation('agentChat');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);
  const elapsedMs = getRunningElapsedMs(startedAt, now, elapsedOffsetMs);
  return (
    <div className="running-indicator">
      <Loader2 className="spin" size={15} />
      <span>{t('timeline.agentWorking')}</span>
      <span className="running-elapsed">{formatElapsed(elapsedMs)}</span>
    </div>
  );
}

function fileChangeTitle(
  mode: Extract<TimelineItem, { type: 'file_change' }>['mode'],
  t: (key: string) => string,
): string {
  switch (mode) {
    case 'edit_preview':
      return t('fileChange.editPreview');
    case 'edit_applied':
      return t('fileChange.editApplied');
    case 'write_create':
      return t('fileChange.fileCreated');
    case 'write_update':
      return t('fileChange.fileUpdated');
    case 'delete_file':
      return t('fileChange.fileDeleted');
    case 'delete_directory':
      return t('fileChange.directoryDeleted');
    case 'create_directory':
      return t('fileChange.directoryCreated');
    case 'move_file':
      return t('fileChange.fileMoved');
    case 'move_directory':
      return t('fileChange.directoryMoved');
    default:
      return assertNever(mode);
  }
}
