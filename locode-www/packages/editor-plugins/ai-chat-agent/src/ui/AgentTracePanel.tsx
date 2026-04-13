import React from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, CircleAlert, RefreshCw } from 'lucide-react';
import type {
  AgentTraceClientEvent,
  AgentTraceModelTurn,
  AgentTraceWarning,
} from '@shenbi/ai-contracts';
import {
  assessFirstTokenLatency,
  assessOutputBytes,
  assessPromptChars,
  assessRepairCount,
  assessSessionTotalDuration,
  assessSlowestTurnDuration,
  assessTurnDuration,
  assessTurnInputTokens,
  assessTurnOutputTokens,
  assessToolRetryCount,
  assessTurnTokens,
  assessWarningSeverity,
  getTraceHealthBadgeStyle,
  getTraceHealthSurfaceStyle,
  getTraceHealthTextStyle,
} from '../trace/health';
import { gradeAgentTraceSession } from '../trace/regression';
import { useAgentTraceClientState } from '../trace/client-state';
import {
  type AgentTraceTimelineChildEventEntry,
  type AgentTraceTimelineEventEntry,
  type AgentTraceTimelineLegacyEventEntry,
  type AgentTraceTimelineSessionEventEntry,
  type AgentTraceTimelineTurnEntry,
  useAgentTraceSessionAnalysis,
} from '../trace/session-analysis-state';
import {
  formatAgentTraceDuration,
  formatAgentTracePhase,
  formatAgentTraceRole,
  formatAgentTraceStatus,
  formatAgentTraceTime,
  getAgentTraceStatusBadgeStyle,
  getAgentTraceTurnHeadline,
  getAgentTraceTurnLabel,
  resolveAgentTraceSessionLabel,
} from '../trace/workspace-state';

export interface AgentTracePanelProps {
  fileId: string;
  sessionId?: string | undefined;
  fileName?: string | undefined;
}

type AgentTraceDetailTab =
  | 'diagnosis'
  | 'promptSections'
  | 'messages'
  | 'providerReasoning'
  | 'rawReturn';

const DETAIL_TABS: Array<{ id: AgentTraceDetailTab; label: string }> = [
  { id: 'diagnosis', label: '诊断' },
  { id: 'promptSections', label: 'Prompt Sections' },
  { id: 'messages', label: 'Messages' },
  { id: 'providerReasoning', label: 'Provider Reasoning' },
  { id: 'rawReturn', label: 'Raw Return' },
];

const RAW_SECTION_CARD_CLASS = 'rounded border border-border-ide bg-bg-panel p-2.5';
const RAW_PRE_CLASS =
  'max-h-[320px] overflow-auto whitespace-pre-wrap text-[10px] leading-[1.45] text-text-secondary';
const RAW_HINT_CLASS =
  'mb-3 rounded border border-border-ide bg-bg-canvas px-2.5 py-2 text-[10px] leading-[1.45] text-text-secondary';
const EVENT_PRE_CLASS =
  'max-h-[280px] overflow-auto whitespace-pre-wrap rounded border border-border-ide bg-bg-canvas px-3 py-2 text-[11px] leading-[1.55] text-text-secondary';
const DEFAULT_TIMELINE_PANE_WIDTH = 420;
const MIN_TIMELINE_PANE_WIDTH = 320;
const MIN_DETAIL_PANE_WIDTH = 420;
const TIMELINE_PANE_RESIZE_STEP = 24;

function clampTraceTimelinePaneWidth(nextWidth: number, containerWidth: number): number {
  const minWidth = MIN_TIMELINE_PANE_WIDTH;
  if (containerWidth <= 0) {
    return Math.max(nextWidth, minWidth);
  }
  const maxWidth = Math.max(minWidth, containerWidth - MIN_DETAIL_PANE_WIDTH);
  return Math.min(Math.max(nextWidth, minWidth), maxWidth);
}

function getDetailTabLabel(tab: AgentTraceDetailTab): string {
  return DETAIL_TABS.find((item) => item.id === tab)?.label ?? '诊断';
}

function getDiagnosisLevelLabel(level: 'good' | 'warn' | 'critical'): string {
  switch (level) {
    case 'good':
      return '正常';
    case 'warn':
      return '关注';
    case 'critical':
      return '严重';
    default:
      return level;
  }
}

function getTurnWarning(
  warnings: AgentTraceWarning[],
  turnId: string,
): AgentTraceWarning | undefined {
  return (
    warnings.find((warning) => warning.turnId === turnId && warning.severity === 'error') ??
    warnings.find((warning) => warning.turnId === turnId && warning.severity === 'warn') ??
    warnings.find((warning) => warning.turnId === turnId)
  );
}

function formatMetricValue(metricId: string, value: number): string {
  if (metricId === 'repairCount' || metricId === 'toolRetryCount') {
    return `${value}`;
  }
  if (metricId === 'maxPromptChars') {
    return `${value} chars`;
  }
  if (metricId === 'maxOutputBytes') {
    return `${value} bytes`;
  }
  return formatAgentTraceDuration(value);
}

function describeImpactScope(
  detail: NonNullable<ReturnType<typeof useAgentTraceSessionAnalysis>['detail']>,
  selectedTurn: AgentTraceModelTurn | null,
): string {
  const roleLabels = Array.from(
    new Set(detail.roles.map((role) => formatAgentTraceRole(role))),
  ).join('、');
  if (selectedTurn) {
    return `主要问题集中在 ${getAgentTraceTurnHeadline(selectedTurn)}，当前会话共 ${detail.turnCount} 个 turn，涉及 ${roleLabels || '当前角色集合'}。`;
  }
  return `当前会话共 ${detail.turnCount} 个 turn，涉及 ${roleLabels || '当前角色集合'}。`;
}

function getTabButtonClass(active: boolean): string {
  return [
    'rounded border px-2.5 py-1 text-[11px] transition-colors',
    active
      ? 'border-[var(--primary)] bg-[var(--primary-bg)] text-text-primary'
      : 'border-border-ide bg-bg-panel text-text-secondary hover:bg-bg-canvas hover:text-text-primary',
  ].join(' ');
}

function getTimelineEventLabel(event: AgentTraceTimelineEventEntry['event']): string {
  switch (event.kind) {
    case 'plan_parsed':
      return '执行计划';
    case 'tool_call':
      return '工具调用';
    case 'tool_result':
      return '工具结果';
    case 'repair_triggered':
      return '自动修正';
    case 'pause':
      return '已暂停';
    case 'resume':
      return '继续执行';
    case 'final_status':
      return '最终状态';
    default:
      return '事件';
  }
}

function getTimelineEventToolName(
  event: Pick<AgentTraceClientEvent, 'payload'>,
): string | undefined {
  return typeof event.payload?.['toolName'] === 'string' ? event.payload['toolName'] : undefined;
}

function getTimelineEventTone(
  event: AgentTraceTimelineEventEntry['event'],
): 'good' | 'warn' | 'critical' {
  switch (event.kind) {
    case 'tool_result':
      return event.payload?.['ok'] === false ? 'critical' : 'good';
    case 'repair_triggered':
    case 'pause':
      return 'warn';
    case 'final_status': {
      const status = event.payload?.['status'];
      if (status === 'failed') {
        return 'critical';
      }
      if (status === 'paused' || status === 'cancelled') {
        return 'warn';
      }
      return 'good';
    }
    default:
      return 'good';
  }
}

function getTimelineEventStateLabel(event: AgentTraceTimelineEventEntry['event']): string {
  switch (event.kind) {
    case 'tool_result':
      return event.payload?.['ok'] === false ? '失败' : '完成';
    case 'pause':
      return '暂停';
    case 'resume':
      return '继续';
    case 'repair_triggered':
      return '修正';
    case 'final_status':
      return typeof event.payload?.['status'] === 'string'
        ? formatAgentTraceStatus(
            event.payload['status'] as Parameters<typeof formatAgentTraceStatus>[0],
          )
        : '完成';
    default:
      return '事件';
  }
}

function getTimelineEventSummary(event: AgentTraceTimelineEventEntry['event']): string {
  const toolName = getTimelineEventToolName(event);
  switch (event.kind) {
    case 'plan_parsed': {
      const taskCount = Array.isArray(event.payload?.['tasks']) ? event.payload['tasks'].length : 0;
      return taskCount > 0 ? `${event.summary} · ${taskCount} 个任务` : event.summary;
    }
    case 'tool_call':
      return toolName ? `调用工具 ${toolName}` : event.summary;
    case 'tool_result':
      return event.payload?.['ok'] === false
        ? `工具返回失败：${event.summary}`
        : `工具返回成功：${event.summary}`;
    case 'repair_triggered':
    case 'pause':
    case 'resume':
    case 'final_status':
      return event.summary;
    default:
      return '事件详情';
  }
}

function describeTimelineEventScope(event: AgentTraceTimelineEventEntry['event']): string {
  const segments: string[] = [];
  if (event.role) {
    segments.push(formatAgentTraceRole(event.role));
  }
  if (event.taskId) {
    segments.push(event.taskId);
  }
  return segments.length > 0 ? segments.join(' · ') : '会话级事件';
}

function formatTraceJson(value: unknown): string {
  if (value === undefined || value === null) {
    return '-';
  }
  if (typeof value === 'string') {
    return value;
  }
  return JSON.stringify(value, null, 2);
}

function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full min-h-[160px] items-center justify-center rounded border border-border-ide bg-bg-panel px-4 text-center text-[12px] text-text-secondary">
      {children}
    </div>
  );
}

function SectionCard({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded border border-border-ide bg-bg-panel">
      <div className="flex items-center justify-between gap-2 border-b border-border-ide px-3 py-2">
        <div className="text-[12px] font-semibold text-text-primary">{title}</div>
        {action}
      </div>
      <div className="px-3 py-3">{children}</div>
    </section>
  );
}

function HealthMetricCard({
  label,
  value,
  tone,
  reason,
}: {
  label: string;
  value: string;
  tone: 'good' | 'warn' | 'critical' | 'neutral';
  reason?: string | undefined;
}) {
  return (
    <div className="rounded border px-3 py-2" style={getTraceHealthSurfaceStyle(tone)}>
      <div className="text-[10px] uppercase tracking-wider text-text-secondary">{label}</div>
      <div
        className="mt-1 text-[13px] font-semibold text-text-primary"
        style={getTraceHealthTextStyle(tone)}
      >
        {value}
      </div>
      <div className="mt-1 text-[10px] leading-4 text-text-secondary">{reason ?? '在预算内'}</div>
    </div>
  );
}

function WarningRow({
  warning,
  onJump,
}: {
  warning: AgentTraceWarning;
  onJump?: (() => void) | undefined;
}) {
  const tone = assessWarningSeverity(warning.severity);
  return (
    <div className="rounded border px-3 py-2" style={getTraceHealthSurfaceStyle(tone)}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-medium text-text-primary">{warning.message}</div>
          <div className="mt-1 text-[10px] text-text-secondary">{warning.code}</div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className="rounded border px-2 py-0.5 text-[10px]"
            style={getTraceHealthBadgeStyle(tone)}
          >
            {warning.severity}
          </span>
          {onJump ? (
            <button
              type="button"
              className="rounded border border-border-ide px-2 py-0.5 text-[10px] text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
              onClick={onJump}
            >
              跳到 turn
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function EventMetaCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-border-ide bg-bg-canvas px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-text-secondary">{label}</div>
      <div className="mt-1 text-[12px] leading-5 text-text-primary">{value}</div>
    </div>
  );
}

function TurnMetricBadge({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'good' | 'warn' | 'critical' | 'neutral';
}) {
  return (
    <span
      className="rounded border border-border-ide px-2 py-0.5 text-[10px] text-text-secondary"
      style={tone === 'neutral' ? undefined : getTraceHealthBadgeStyle(tone)}
    >
      {label} {value}
    </span>
  );
}

function formatTurnTokenValue(value: number | undefined): string {
  if (value === undefined || value <= 0) {
    return '-';
  }
  return `${value}`;
}

function TimelineEventButton({
  entry,
  isSelected,
  onClick,
  compact = false,
}: {
  entry:
    | AgentTraceTimelineChildEventEntry
    | AgentTraceTimelineSessionEventEntry
    | AgentTraceTimelineLegacyEventEntry;
  isSelected: boolean;
  onClick: () => void;
  compact?: boolean;
}) {
  const tone = getTimelineEventTone(entry.event);
  const toolName = getTimelineEventToolName(entry.event);
  const eventButtonClass = compact
    ? 'w-full rounded border border-dashed border-border-ide bg-bg-panel px-2.5 py-2 text-left transition-colors hover:bg-bg-canvas'
    : 'w-full rounded border border-border-ide bg-bg-panel px-3 py-3 text-left transition-colors hover:bg-bg-canvas';

  return (
    <button
      type="button"
      className={`${eventButtonClass} ${isSelected ? 'bg-bg-canvas' : ''}`}
      onClick={onClick}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div
            className={`truncate font-medium ${compact ? 'text-[11px]' : 'text-[12px]'}`}
            style={getTraceHealthTextStyle(tone)}
          >
            {getTimelineEventLabel(entry.event)}
          </div>
          <div
            className={`mt-1 truncate text-text-muted ${compact ? 'text-[9px]' : 'text-[10px]'}`}
          >
            {describeTimelineEventScope(entry.event)}
          </div>
          <div
            className={`mt-1 flex flex-wrap items-center gap-1.5 text-text-secondary ${
              compact ? 'text-[9px]' : 'text-[10px]'
            }`}
          >
            {toolName ? (
              <>
                <span>{toolName}</span>
                <span>·</span>
              </>
            ) : null}
            <span className="rounded border px-1.5 py-0.5" style={getTraceHealthBadgeStyle(tone)}>
              {getTimelineEventStateLabel(entry.event)}
            </span>
          </div>
          <div
            className={`mt-1.5 line-clamp-2 ${compact ? 'text-[10px]' : 'text-[11px]'} ${
              tone === 'critical' ? 'text-red-400' : 'text-text-secondary'
            }`}
          >
            {getTimelineEventSummary(entry.event)}
          </div>
        </div>
        <div
          className={`shrink-0 text-right text-text-muted ${compact ? 'text-[9px]' : 'text-[10px]'}`}
        >
          <div>{formatAgentTraceTime(entry.event.timestamp)}</div>
        </div>
      </div>
    </button>
  );
}

function TurnTimelineCard({
  entry,
  warning,
  isLast,
  isSelected,
  isChildSelected,
  collapsed,
  onToggleCollapse,
  onSelectTurn,
  onSelectEvent,
  selectedEntryKey,
}: {
  entry: AgentTraceTimelineTurnEntry;
  warning?: AgentTraceWarning | undefined;
  isLast: boolean;
  isSelected: boolean;
  isChildSelected: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelectTurn: () => void;
  onSelectEvent: (eventId: string) => void;
  selectedEntryKey?: string | undefined;
}) {
  const turn = entry.turn;
  const issueText = turn.error || warning?.message;
  const isActive = isSelected || isChildSelected;
  const durationTone = assessTurnDuration(turn.durationMs).level;
  const firstTokenTone = assessFirstTokenLatency(turn.firstTokenLatencyMs).level;
  const inputTokensTone = assessTurnInputTokens(turn.role, turn.tokensUsed?.input).level;
  const outputTokensTone = assessTurnOutputTokens(turn.role, turn.tokensUsed?.output).level;

  return (
    <div className="relative pl-6">
      {!isLast ? (
        <div className="absolute left-[7px] top-5 bottom-[-18px] w-px bg-border-ide" />
      ) : null}
      <span
        className={`absolute left-0 top-4 inline-block h-[14px] w-[14px] rounded-full border ${
          isActive
            ? 'border-[var(--primary)] bg-[var(--primary-bg)]'
            : 'border-border-ide bg-bg-canvas'
        }`}
      />

      <div className={`mb-3 rounded border border-border-ide ${isActive ? 'bg-bg-canvas' : ''}`}>
        <div className="flex items-stretch">
          {entry.children.length > 0 ? (
            <button
              type="button"
              className="flex w-9 shrink-0 items-center justify-center text-text-secondary transition-colors hover:text-text-primary"
              onClick={onToggleCollapse}
              aria-label={`${collapsed ? '展开' : '折叠'} ${getAgentTraceTurnHeadline(turn)}`}
            >
              {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
            </button>
          ) : (
            <div className="w-3 shrink-0" />
          )}
          <button
            type="button"
            className="min-w-0 flex-1 px-3 py-3 text-left transition-colors hover:bg-bg-canvas"
            onClick={onSelectTurn}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-medium text-text-primary">
                  {getAgentTraceTurnHeadline(turn)}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-text-secondary">
                  <span>{turn.model}</span>
                  <span>·</span>
                  <span>{formatAgentTraceStatus(turn.status)}</span>
                  <span>·</span>
                  <span>{getAgentTraceTurnLabel(turn)}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <TurnMetricBadge
                    label="耗时"
                    value={formatAgentTraceDuration(turn.durationMs)}
                    tone={durationTone}
                  />
                  <TurnMetricBadge
                    label="首字"
                    value={formatAgentTraceDuration(turn.firstTokenLatencyMs)}
                    tone={firstTokenTone}
                  />
                  <TurnMetricBadge
                    label="输入"
                    value={formatTurnTokenValue(turn.tokensUsed?.input)}
                    tone={inputTokensTone}
                  />
                  <TurnMetricBadge
                    label="输出"
                    value={formatTurnTokenValue(turn.tokensUsed?.output)}
                    tone={outputTokensTone}
                  />
                </div>
                {issueText ? (
                  <div
                    className={`mt-2 line-clamp-2 text-[11px] ${
                      turn.error ? 'text-red-400' : 'text-text-secondary'
                    }`}
                  >
                    {issueText}
                  </div>
                ) : turn.taskSummary ? (
                  <div className="mt-2 line-clamp-2 text-[11px] text-text-secondary">
                    {turn.taskSummary}
                  </div>
                ) : null}
              </div>
              <div className="shrink-0 text-right text-[10px] text-text-muted">
                <div>{formatAgentTraceTime(turn.startedAt)}</div>
                {turn.finishedAt ? (
                  <div className="mt-1">{formatAgentTraceTime(turn.finishedAt)}</div>
                ) : null}
              </div>
            </div>
          </button>
        </div>

        {!collapsed && entry.children.length > 0 ? (
          <div className="border-t border-border-ide px-3 pb-2.5 pt-2">
            <div className="ml-4 space-y-1.5 border-l border-border-ide pl-3">
              {entry.children.map((childEntry) => (
                <TimelineEventButton
                  key={childEntry.key}
                  entry={childEntry}
                  compact
                  isSelected={selectedEntryKey === childEntry.key}
                  onClick={() => onSelectEvent(childEntry.event.id)}
                />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function AgentTraceEventDetailContent({ event }: { event: AgentTraceTimelineEventEntry['event'] }) {
  const tone = getTimelineEventTone(event);
  const toolName = getTimelineEventToolName(event);
  const tasks = Array.isArray(event.payload?.['tasks']) ? event.payload['tasks'] : null;
  const toolInput = event.kind === 'tool_call' ? event.payload?.['input'] : undefined;
  const toolOutput = event.kind === 'tool_result' ? event.payload?.['output'] : undefined;
  const resultLabel =
    event.kind === 'tool_result'
      ? event.payload?.['ok'] === false
        ? '失败'
        : '成功'
      : getTimelineEventStateLabel(event);

  return (
    <div className="space-y-4">
      <section className="rounded border px-4 py-3" style={getTraceHealthSurfaceStyle(tone)}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <div className="text-[13px] font-semibold text-text-primary">
                {getTimelineEventLabel(event)}
              </div>
              <span
                className="rounded border px-2 py-0.5 text-[10px]"
                style={getTraceHealthBadgeStyle(tone)}
              >
                {resultLabel}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-text-secondary">
              {getTimelineEventSummary(event)}
            </div>
          </div>
          <div className="text-[10px] text-text-muted">{formatAgentTraceTime(event.timestamp)}</div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <EventMetaCard label="事件类型" value={getTimelineEventLabel(event)} />
        <EventMetaCard label="角色 / 任务" value={describeTimelineEventScope(event)} />
        <EventMetaCard label="摘要" value={event.summary || getTimelineEventSummary(event)} />
      </div>

      {toolName ? (
        <SectionCard title="工具名称">
          <div className="text-[12px] leading-5 text-text-primary">{toolName}</div>
        </SectionCard>
      ) : null}

      {event.kind === 'plan_parsed' ? (
        <SectionCard title="计划任务">
          <div className="mb-3 text-[11px] text-text-secondary">
            当前计划共 {tasks?.length ?? 0} 个任务。
          </div>
          <pre className={EVENT_PRE_CLASS}>{formatTraceJson(tasks ?? [])}</pre>
        </SectionCard>
      ) : null}

      {event.kind === 'tool_call' ? (
        <SectionCard title="工具输入">
          <pre className={EVENT_PRE_CLASS}>{formatTraceJson(toolInput)}</pre>
        </SectionCard>
      ) : null}

      {event.kind === 'tool_result' ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <SectionCard title="结果说明">
            <div className="text-[12px] leading-5 text-text-primary">
              {getTimelineEventSummary(event)}
            </div>
          </SectionCard>
          <SectionCard title="工具输出">
            <pre className={EVENT_PRE_CLASS}>{formatTraceJson(toolOutput)}</pre>
          </SectionCard>
        </div>
      ) : null}

      {event.kind !== 'tool_call' &&
      event.kind !== 'tool_result' &&
      event.kind !== 'plan_parsed' &&
      event.payload ? (
        <SectionCard title="结构化 Payload">
          <pre className={EVENT_PRE_CLASS}>{formatTraceJson(event.payload)}</pre>
        </SectionCard>
      ) : null}
    </div>
  );
}

function AgentTraceSessionDetailContent({
  detail,
  selectedTurn,
  selectedEvent,
  activeTab,
  onJumpToTurn,
  onOpenRawPrompt,
  onOpenRawReturn,
}: {
  detail: NonNullable<ReturnType<typeof useAgentTraceSessionAnalysis>['detail']>;
  selectedTurn: AgentTraceModelTurn | null;
  selectedEvent: AgentTraceTimelineEventEntry['event'] | null;
  activeTab: AgentTraceDetailTab;
  onJumpToTurn: (turnId: string) => void;
  onOpenRawPrompt: () => void;
  onOpenRawReturn: () => void;
}) {
  if (selectedEvent) {
    return <AgentTraceEventDetailContent event={selectedEvent} />;
  }

  if (activeTab === 'promptSections') {
    return selectedTurn ? (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[12px] font-semibold text-text-primary">Prompt Sections</div>
          <div className="text-[10px] text-text-muted">
            {selectedTurn.promptSections.reduce((sum, section) => sum + section.charCount, 0)} chars
          </div>
        </div>
        {selectedTurn.promptSections.length > 0 ? (
          selectedTurn.promptSections.map((section) => (
            <div key={section.id} className={RAW_SECTION_CARD_CLASS}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[12px] font-medium text-text-primary">{section.title}</div>
                  <div className="mt-1 text-[10px] uppercase tracking-wider text-text-muted">
                    {section.kind}
                  </div>
                </div>
                <span className="rounded border border-border-ide px-2 py-1 text-[10px] text-text-secondary">
                  {section.charCount} chars
                </span>
              </div>
              <pre className={`mt-2.5 ${RAW_PRE_CLASS}`}>{section.content}</pre>
            </div>
          ))
        ) : (
          <EmptyState>当前 turn 没有 prompt sections。</EmptyState>
        )}
      </div>
    ) : (
      <EmptyState>选择 timeline 中的某个 turn 查看 prompt sections。</EmptyState>
    );
  }

  if (activeTab === 'messages') {
    return selectedTurn ? (
      <SectionCard title="原始 Messages">
        <div className={RAW_HINT_CLASS}>
          这里展示的是该 turn 的 LLM 输入/上下文，不是完整执行时间线。
        </div>
        <div className="space-y-3">
          {selectedTurn.messages.length > 0 ? (
            selectedTurn.messages.map((message, index) => (
              <div
                key={`${selectedTurn.id}-${index}`}
                className="rounded border border-border-ide bg-bg-canvas p-2.5"
              >
                <div className="mb-1.5 text-[9px] uppercase tracking-wider text-text-muted">
                  {message.role}
                </div>
                <pre className={RAW_PRE_CLASS}>{message.content}</pre>
              </div>
            ))
          ) : (
            <div className="text-[11px] text-text-secondary">当前 turn 没有 messages。</div>
          )}
        </div>
      </SectionCard>
    ) : (
      <EmptyState>当前没有可展示的 messages。</EmptyState>
    );
  }

  if (activeTab === 'providerReasoning') {
    return selectedTurn ? (
      <SectionCard title="Provider Reasoning">
        <pre className={RAW_PRE_CLASS}>
          {selectedTurn.providerReasoning ||
            (selectedTurn.providerReasoningUnavailable ? 'Provider reasoning unavailable' : '-')}
        </pre>
      </SectionCard>
    ) : (
      <EmptyState>当前没有 provider reasoning。</EmptyState>
    );
  }

  if (activeTab === 'rawReturn') {
    return selectedTurn ? (
      <SectionCard title="Raw Return">
        <pre className={RAW_PRE_CLASS}>{selectedTurn.responseText ?? '-'}</pre>
      </SectionCard>
    ) : (
      <EmptyState>当前没有原始返回内容。</EmptyState>
    );
  }

  const regression = gradeAgentTraceSession(detail);
  const maxFirstTokenLatency = detail.modelTurns.reduce(
    (max, turn) => Math.max(max, turn.firstTokenLatencyMs ?? 0),
    0,
  );
  const healthMetrics = [
    {
      id: 'totalDuration',
      label: '总耗时',
      value: detail.scorecard.summary.totalDurationMs,
      tone: assessSessionTotalDuration(detail.scorecard.summary.totalDurationMs),
    },
    {
      id: 'slowestTurn',
      label: '最慢 turn',
      value: detail.scorecard.summary.slowestTurnMs,
      tone: assessSlowestTurnDuration(detail.scorecard.summary.slowestTurnMs),
    },
    {
      id: 'firstTokenLatency',
      label: '首 token',
      value: maxFirstTokenLatency,
      tone: assessFirstTokenLatency(maxFirstTokenLatency),
    },
    {
      id: 'maxPromptChars',
      label: '最大 prompt',
      value: detail.scorecard.summary.maxPromptChars,
      tone: assessPromptChars(detail.scorecard.summary.maxPromptChars),
    },
    {
      id: 'maxOutputBytes',
      label: '最大输出',
      value: detail.scorecard.summary.maxOutputBytes,
      tone: assessOutputBytes(detail.scorecard.summary.maxOutputBytes),
    },
    {
      id: 'repairCount',
      label: 'Repair',
      value: detail.scorecard.summary.repairCount,
      tone: assessRepairCount(detail.scorecard.summary.repairCount),
    },
    {
      id: 'toolRetryCount',
      label: 'Tool Retry',
      value: detail.scorecard.summary.toolRetryCount,
      tone: assessToolRetryCount(detail.scorecard.summary.toolRetryCount),
    },
  ] as const;
  const selectedTurnWarning = selectedTurn
    ? getTurnWarning(detail.scorecard.warnings, selectedTurn.id)
    : undefined;

  return (
    <div className="space-y-4">
      <section
        className="rounded border px-4 py-3"
        style={getTraceHealthSurfaceStyle(detail.diagnosis.level)}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <div className="text-[13px] font-semibold text-text-primary">
                {detail.diagnosis.headline}
              </div>
              <span
                className="rounded border px-2 py-0.5 text-[10px]"
                style={getTraceHealthBadgeStyle(detail.diagnosis.level)}
              >
                {getDiagnosisLevelLabel(detail.diagnosis.level)}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-text-secondary">{detail.diagnosis.reason}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <span
              className="rounded border px-2 py-1 text-[10px]"
              style={getAgentTraceStatusBadgeStyle(detail.status)}
            >
              {formatAgentTraceStatus(detail.status)}
            </span>
            <span className="rounded border border-border-ide px-2 py-1 text-[10px] text-text-secondary">
              {detail.turnCount} turns
            </span>
            <span className="rounded border border-border-ide px-2 py-1 text-[10px] text-text-secondary">
              {detail.scorecard.warnings.length} warnings
            </span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <SectionCard title="失败点">
          <div className="text-[12px] leading-5 text-text-primary">
            {detail.diagnosis.level === 'good'
              ? '未发现明确失败点，当前执行结果整体正常。'
              : detail.diagnosis.reason}
          </div>
        </SectionCard>
        <SectionCard title="影响范围">
          <div className="text-[12px] leading-5 text-text-primary">
            {describeImpactScope(detail, selectedTurn)}
          </div>
        </SectionCard>
        <SectionCard title="建议动作">
          <div className="text-[12px] leading-5 text-text-primary">
            {detail.diagnosis.recommendedAction}
          </div>
        </SectionCard>
      </div>

      <SectionCard
        title="快捷操作"
        action={
          selectedTurnWarning ? (
            <span
              className="rounded border px-2 py-0.5 text-[10px]"
              style={getTraceHealthBadgeStyle(assessWarningSeverity(selectedTurnWarning.severity))}
            >
              当前 turn 有告警
            </span>
          ) : null
        }
      >
        <div className="flex flex-wrap gap-2">
          {detail.diagnosis.primaryTurnId ? (
            <button
              type="button"
              className="rounded border border-border-ide px-2.5 py-1 text-[11px] text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
              onClick={() => onJumpToTurn(detail.diagnosis.primaryTurnId!)}
            >
              跳到问题 turn
            </button>
          ) : null}
          <button
            type="button"
            className="rounded border border-border-ide px-2.5 py-1 text-[11px] text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
            onClick={onOpenRawPrompt}
          >
            查看原始 prompt
          </button>
          <button
            type="button"
            className="rounded border border-border-ide px-2.5 py-1 text-[11px] text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
            onClick={onOpenRawReturn}
          >
            查看原始返回
          </button>
        </div>
      </SectionCard>

      <SectionCard title="健康指标">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {healthMetrics.map((metric) => (
            <HealthMetricCard
              key={metric.id}
              label={metric.label}
              value={formatMetricValue(metric.id, metric.value)}
              tone={metric.tone.level}
              reason={metric.tone.reason}
            />
          ))}
          {selectedTurn ? (
            <HealthMetricCard
              label="当前 turn tokens"
              value={
                selectedTurn.tokensUsed?.total
                  ? `${selectedTurn.tokensUsed.total} tokens`
                  : 'tokens -'
              }
              tone={assessTurnTokens(selectedTurn.role, selectedTurn.tokensUsed?.total).level}
              reason={assessTurnTokens(selectedTurn.role, selectedTurn.tokensUsed?.total).reason}
            />
          ) : null}
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <SectionCard title="Warnings">
          <div className="space-y-3">
            {detail.scorecard.warnings.length > 0 ? (
              detail.scorecard.warnings.map((warning) => (
                <WarningRow
                  key={`${warning.code}-${warning.turnId ?? 'session'}`}
                  warning={warning}
                  {...(warning.turnId ? { onJump: () => onJumpToTurn(warning.turnId!) } : {})}
                />
              ))
            ) : (
              <div className="text-[11px] text-text-secondary">当前会话没有 warnings。</div>
            )}
          </div>
        </SectionCard>

        <SectionCard title="Highlights">
          {detail.scorecard.highlights.length > 0 ? (
            <div className="space-y-2">
              {detail.scorecard.highlights.map((highlight) => (
                <div
                  key={highlight}
                  className="rounded border border-border-ide bg-bg-canvas px-3 py-2 text-[11px] text-text-primary"
                >
                  {highlight}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[11px] text-text-secondary">当前会话没有 highlights。</div>
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="深度调试检查"
        action={<span className="text-[10px] text-text-muted">{regression.overallScore}/100</span>}
      >
        <div className="space-y-2">
          {regression.checks.map((check) => (
            <div
              key={check.id}
              className="flex items-start justify-between gap-3 rounded border border-border-ide bg-bg-canvas px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[11px] font-medium text-text-primary">
                  {check.pass ? (
                    <CheckCircle2 size={12} className="shrink-0 text-emerald-400" />
                  ) : (
                    <CircleAlert size={12} className="shrink-0 text-red-400" />
                  )}
                  <span>{check.label}</span>
                </div>
                <div className="mt-1 text-[10px] text-text-secondary">{check.detail}</div>
              </div>
              <span
                className={`shrink-0 rounded border px-2 py-0.5 text-[10px] ${
                  check.pass
                    ? 'border-emerald-400/30 bg-emerald-500/[0.08] text-emerald-300'
                    : 'border-red-400/30 bg-red-500/[0.08] text-red-300'
                }`}
              >
                {check.pass ? 'PASS' : 'FAIL'}
              </span>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}

export function AgentTracePanel({ fileId, sessionId, fileName }: AgentTracePanelProps) {
  const traceClientState = useAgentTraceClientState();

  if (!sessionId) {
    return (
      <div className="flex h-full min-h-0 w-full items-center justify-center bg-bg-panel text-[12px] text-text-secondary">
        当前分析页缺少 session 标识。
      </div>
    );
  }

  return (
    <AgentTraceSessionPanel
      fileId={fileId}
      sessionId={sessionId}
      fileName={fileName}
      traceCurrentSessionId={traceClientState.currentSessionId}
    />
  );
}

function AgentTraceSessionPanel({
  fileId,
  sessionId,
  fileName,
  traceCurrentSessionId,
}: {
  fileId: string;
  sessionId: string;
  fileName?: string | undefined;
  traceCurrentSessionId?: string | undefined;
}) {
  const analysis = useAgentTraceSessionAnalysis(fileId, sessionId);
  const detail = analysis.detail;
  const selectedEntry = analysis.selectedEntry;
  const selectedTurn = analysis.selectedTurn;
  const selectedEvent = analysis.selectedEvent;
  const isCurrentSession = traceCurrentSessionId === sessionId;
  const headerLabel = detail?.taskSummary || fileName || resolveAgentTraceSessionLabel(sessionId);
  const [activeTab, setActiveTab] = React.useState<AgentTraceDetailTab>('diagnosis');
  const [collapsedTurnIds, setCollapsedTurnIds] = React.useState<Record<string, boolean>>({});
  const [timelinePaneWidth, setTimelinePaneWidth] = React.useState(DEFAULT_TIMELINE_PANE_WIDTH);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const resizeStateRef = React.useRef<{ startX: number; startWidth: number } | null>(null);

  React.useEffect(() => {
    setActiveTab('diagnosis');
    setCollapsedTurnIds({});
  }, [sessionId]);

  React.useEffect(() => {
    if (selectedEntry?.kind !== 'child-event') {
      return;
    }
    setCollapsedTurnIds((current) =>
      current[selectedEntry.parentTurnId]
        ? {
            ...current,
            [selectedEntry.parentTurnId]: false,
          }
        : current,
    );
  }, [selectedEntry]);

  const resizeTimelinePane = React.useCallback((nextWidth: number) => {
    const containerWidth = containerRef.current?.getBoundingClientRect().width ?? 0;
    setTimelinePaneWidth(clampTraceTimelinePaneWidth(nextWidth, containerWidth));
  }, []);

  React.useEffect(() => {
    const handleResizeMove = (clientX: number) => {
      const resizeState = resizeStateRef.current;
      if (!resizeState) {
        return;
      }
      resizeTimelinePane(resizeState.startWidth + (clientX - resizeState.startX));
    };
    const handleMouseMove = (event: MouseEvent) => {
      handleResizeMove(event.clientX);
    };
    const stopResize = () => {
      resizeStateRef.current = null;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', stopResize);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', stopResize);
    };
  }, [resizeTimelinePane]);

  const beginResizeTimelinePane = React.useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      resizeStateRef.current = {
        startX: event.clientX,
        startWidth: timelinePaneWidth,
      };
      event.preventDefault();
    },
    [timelinePaneWidth],
  );

  const handleTimelinePaneResizeKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        resizeTimelinePane(timelinePaneWidth - TIMELINE_PANE_RESIZE_STEP);
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        resizeTimelinePane(timelinePaneWidth + TIMELINE_PANE_RESIZE_STEP);
      }
    },
    [resizeTimelinePane, timelinePaneWidth],
  );

  const openRawPrompt = React.useCallback(() => {
    if (detail?.diagnosis.primaryTurnId) {
      analysis.selectTurn(detail.diagnosis.primaryTurnId);
    }
    setActiveTab('promptSections');
  }, [analysis, detail?.diagnosis.primaryTurnId]);

  const openRawReturn = React.useCallback(() => {
    if (detail?.diagnosis.primaryTurnId) {
      analysis.selectTurn(detail.diagnosis.primaryTurnId);
    }
    setActiveTab('rawReturn');
  }, [analysis, detail?.diagnosis.primaryTurnId]);

  return (
    <div ref={containerRef} className="flex h-full min-h-0 w-full overflow-hidden bg-bg-panel">
      <div
        data-testid="agent-trace-timeline-pane"
        className="flex h-full min-h-0 shrink-0 flex-col bg-bg-panel"
        style={{ width: `${timelinePaneWidth}px`, minWidth: `${MIN_TIMELINE_PANE_WIDTH}px` }}
      >
        <div className="border-b border-border-ide px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <div className="truncate text-[13px] font-semibold text-text-primary">
                  {headerLabel}
                </div>
                {isCurrentSession ? (
                  <span
                    className="shrink-0 rounded border px-2 py-0.5 text-[10px]"
                    style={{
                      color: 'var(--primary)',
                      borderColor: 'var(--primary-bg)',
                      backgroundColor: 'var(--primary-bg)',
                    }}
                  >
                    当前运行
                  </span>
                ) : null}
              </div>
              <div className="mt-1 truncate text-[11px] text-text-secondary">
                {detail?.diagnosis.headline ??
                  (detail ? '诊断 timeline' : '正在加载当前 session 的 timeline')}
              </div>
            </div>
            <button
              type="button"
              className="rounded border border-border-ide p-1.5 text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
              onClick={() => {
                void analysis.refresh();
              }}
              aria-label="刷新当前会话"
            >
              <RefreshCw size={14} />
            </button>
          </div>
          {detail ? (
            <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-text-secondary">
              <span
                className="rounded border px-2 py-1"
                style={getAgentTraceStatusBadgeStyle(detail.status)}
              >
                {formatAgentTraceStatus(detail.status)}
              </span>
              <span
                className="rounded border px-2 py-1"
                style={getTraceHealthBadgeStyle(detail.diagnosis.level)}
              >
                {detail.diagnosis.headline}
              </span>
              <span className="rounded border border-border-ide px-2 py-1">
                {detail.turnCount} turns
              </span>
              <span className="rounded border border-border-ide px-2 py-1">
                总耗时 {formatAgentTraceDuration(detail.totalDurationMs)}
              </span>
              <span className="rounded border border-border-ide px-2 py-1">
                最慢 {formatAgentTraceDuration(detail.slowestTurnMs)}
              </span>
            </div>
          ) : null}
          {analysis.jumpToLatestTurn ? (
            <div className="mt-3 flex items-center justify-between gap-2 rounded border border-border-ide bg-bg-canvas px-3 py-2 text-[11px]">
              <div className="text-text-secondary">
                {selectedEvent
                  ? '当前停留在历史事件，可切回该 session 的最新 turn。'
                  : '当前停留在历史 turn，可切回该 session 的最新 turn。'}
              </div>
              <button
                type="button"
                className="rounded border border-border-ide px-2 py-1 text-[10px] text-text-secondary transition-colors hover:bg-bg-panel hover:text-text-primary"
                onClick={analysis.jumpToLatestTurn}
              >
                回到最新 turn
              </button>
            </div>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {analysis.error ? (
            <div className="mb-3 rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-[11px] text-red-400">
              {analysis.error}
            </div>
          ) : null}
          {analysis.loading && !detail ? (
            <div className="text-[11px] text-text-secondary">正在加载 timeline...</div>
          ) : null}
          {!detail ? (
            <EmptyState>当前 session 暂无分析数据。</EmptyState>
          ) : analysis.timelineEntries.length === 0 && analysis.legacyEventEntries.length === 0 ? (
            <EmptyState>当前 session 还没有可展示的 timeline 事件。</EmptyState>
          ) : (
            <>
              {analysis.timelineEntries.map((entry, index) => {
                const isLastTopLevel =
                  index === analysis.timelineEntries.length - 1 &&
                  analysis.legacyEventEntries.length === 0;

                if (entry.kind === 'turn') {
                  const isChildSelected =
                    selectedEntry?.kind === 'child-event' &&
                    selectedEntry.parentTurnId === entry.turn.id;
                  const warning = getTurnWarning(detail.scorecard.warnings, entry.turn.id);
                  const collapsed = collapsedTurnIds[entry.turn.id] ?? entry.children.length > 0;
                  return (
                    <TurnTimelineCard
                      key={entry.key}
                      entry={entry}
                      warning={warning}
                      isLast={isLastTopLevel}
                      isSelected={selectedEntry?.key === entry.key}
                      isChildSelected={isChildSelected}
                      collapsed={collapsed}
                      selectedEntryKey={selectedEntry?.key}
                      onToggleCollapse={() => {
                        if (!collapsed && isChildSelected) {
                          analysis.selectTurn(entry.turn.id);
                        }
                        setCollapsedTurnIds((current) => ({
                          ...current,
                          [entry.turn.id]: !collapsed,
                        }));
                      }}
                      onSelectTurn={() => analysis.selectTurn(entry.turn.id)}
                      onSelectEvent={(eventId) => analysis.selectEvent(eventId)}
                    />
                  );
                }

                return (
                  <div key={entry.key} className="relative pl-6">
                    {!isLastTopLevel ? (
                      <div className="absolute left-[7px] top-5 bottom-[-18px] w-px bg-border-ide" />
                    ) : null}
                    <span
                      className={`absolute left-0 top-4 inline-block h-[14px] w-[14px] rounded-full border ${
                        selectedEntry?.key === entry.key
                          ? 'border-[var(--primary)] bg-[var(--primary-bg)]'
                          : getTimelineEventTone(entry.event) === 'critical'
                            ? 'border-red-500/50 bg-red-500/10'
                            : getTimelineEventTone(entry.event) === 'warn'
                              ? 'border-amber-500/50 bg-amber-500/10'
                              : 'border-border-ide bg-bg-canvas'
                      }`}
                    />
                    <div className="mb-3">
                      <TimelineEventButton
                        entry={entry}
                        isSelected={selectedEntry?.key === entry.key}
                        onClick={() => analysis.selectEvent(entry.event.id)}
                      />
                    </div>
                  </div>
                );
              })}

              {analysis.legacyEventEntries.length > 0 ? (
                <div className="border-t border-border-ide pt-3">
                  <div className="mb-2 text-[11px] font-medium text-text-primary">
                    旧版 / 未归属事件
                  </div>
                  <div className="mb-3 text-[10px] text-text-secondary">
                    这些事件缺少父级 turn 标识，保留为平铺展示。
                  </div>
                  <div className="space-y-3">
                    {analysis.legacyEventEntries.map((entry, index) => (
                      <div key={entry.key} className="relative pl-6">
                        {index < analysis.legacyEventEntries.length - 1 ? (
                          <div className="absolute left-[7px] top-5 bottom-[-18px] w-px bg-border-ide" />
                        ) : null}
                        <span
                          className={`absolute left-0 top-4 inline-block h-[14px] w-[14px] rounded-full border ${
                            selectedEntry?.key === entry.key
                              ? 'border-[var(--primary)] bg-[var(--primary-bg)]'
                              : getTimelineEventTone(entry.event) === 'critical'
                                ? 'border-red-500/50 bg-red-500/10'
                                : getTimelineEventTone(entry.event) === 'warn'
                                  ? 'border-amber-500/50 bg-amber-500/10'
                                  : 'border-border-ide bg-bg-canvas'
                          }`}
                        />
                        <TimelineEventButton
                          entry={entry}
                          isSelected={selectedEntry?.key === entry.key}
                          onClick={() => analysis.selectEvent(entry.event.id)}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      <div
        role="separator"
        aria-label="调整时间线宽度"
        aria-orientation="vertical"
        aria-valuemin={MIN_TIMELINE_PANE_WIDTH}
        aria-valuemax={Math.max(
          MIN_TIMELINE_PANE_WIDTH,
          (containerRef.current?.getBoundingClientRect().width ?? 0) - MIN_DETAIL_PANE_WIDTH,
        )}
        aria-valuenow={Math.round(timelinePaneWidth)}
        data-testid="agent-trace-pane-resizer"
        tabIndex={0}
        className="group flex h-full w-3 shrink-0 cursor-col-resize touch-none select-none items-center justify-center bg-bg-panel outline-none"
        onMouseDown={beginResizeTimelinePane}
        onKeyDown={handleTimelinePaneResizeKeyDown}
      >
        <div className="h-full w-px bg-border-ide transition-colors group-hover:bg-[var(--primary)] group-focus:bg-[var(--primary)]" />
      </div>

      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-bg-canvas">
        <div className="border-b border-border-ide px-4 py-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-text-primary">
                {selectedEvent
                  ? `事件详情 · ${getTimelineEventLabel(selectedEvent)}`
                  : activeTab === 'diagnosis'
                    ? '诊断总览'
                    : selectedTurn
                      ? `${getDetailTabLabel(activeTab)} · ${getAgentTraceTurnHeadline(selectedTurn)}`
                      : getDetailTabLabel(activeTab)}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-text-secondary">
                {selectedEvent ? (
                  <>
                    <span>{getTimelineEventLabel(selectedEvent)}</span>
                    <span>·</span>
                    <span>{describeTimelineEventScope(selectedEvent)}</span>
                    <span>·</span>
                    <span>{formatAgentTraceTime(selectedEvent.timestamp)}</span>
                  </>
                ) : selectedTurn ? (
                  <>
                    <span>{formatAgentTraceRole(selectedTurn.role)}</span>
                    <span>·</span>
                    <span>{formatAgentTracePhase(selectedTurn.phase)}</span>
                    <span>·</span>
                    <span>{selectedTurn.model}</span>
                    <span>·</span>
                    <span>{formatAgentTraceTime(selectedTurn.startedAt)}</span>
                  </>
                ) : (
                  <span>选择 timeline 中的某个 turn 查看更深一层的原始数据。</span>
                )}
              </div>
            </div>
          </div>

          {!selectedEvent ? (
            <div
              className="mt-3 flex flex-wrap gap-2"
              role="tablist"
              aria-label="Trace detail tabs"
            >
              {DETAIL_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  className={getTabButtonClass(activeTab === tab.id)}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-3 rounded border border-border-ide bg-bg-panel px-3 py-2 text-[11px] text-text-secondary">
              当前选中的是运行事件；切回某个 turn 可查看 prompt、messages、provider reasoning
              和原始返回。
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {detail ? (
            <AgentTraceSessionDetailContent
              detail={detail}
              selectedTurn={selectedTurn}
              selectedEvent={selectedEvent}
              activeTab={activeTab}
              onJumpToTurn={(turnId) => analysis.selectTurn(turnId)}
              onOpenRawPrompt={openRawPrompt}
              onOpenRawReturn={openRawReturn}
            />
          ) : (
            <EmptyState>当前 session 暂无详情数据。</EmptyState>
          )}
        </div>
      </div>
    </div>
  );
}
