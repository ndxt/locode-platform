import React from 'react';
import { CheckCircle2, CircleAlert, RefreshCw } from 'lucide-react';
import type { AgentTraceModelTurn, AgentTraceWarning } from '@shenbi/ai-contracts';
import {
  assessFirstTokenLatency,
  assessPromptChars,
  assessRepairCount,
  assessSessionTotalDuration,
  assessSlowestTurnDuration,
  assessToolRetryCount,
  assessTurnTokens,
  assessOutputBytes,
  assessWarningSeverity,
  getTraceHealthBadgeStyle,
  getTraceHealthSurfaceStyle,
  getTraceHealthTextStyle,
} from '../trace/health';
import { gradeAgentTraceSession } from '../trace/regression';
import { useAgentTraceClientState } from '../trace/client-state';
import { useAgentTraceSessionAnalysis } from '../trace/session-analysis-state';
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
    warnings.find((warning) => warning.turnId === turnId && warning.severity === 'error')
    ?? warnings.find((warning) => warning.turnId === turnId && warning.severity === 'warn')
    ?? warnings.find((warning) => warning.turnId === turnId)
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
  const roleLabels = Array.from(new Set(detail.roles.map((role) => formatAgentTraceRole(role)))).join(
    '、',
  );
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
    <div
      className="rounded border px-3 py-2"
      style={getTraceHealthSurfaceStyle(tone)}
    >
      <div className="text-[10px] uppercase tracking-wider text-text-secondary">{label}</div>
      <div className="mt-1 text-[13px] font-semibold text-text-primary" style={getTraceHealthTextStyle(tone)}>
        {value}
      </div>
      <div className="mt-1 text-[10px] leading-4 text-text-secondary">
        {reason ?? '在预算内'}
      </div>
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

function AgentTraceSessionDetailContent({
  detail,
  selectedTurn,
  activeTab,
  onJumpToTurn,
  onOpenRawPrompt,
  onOpenRawReturn,
}: {
  detail: NonNullable<ReturnType<typeof useAgentTraceSessionAnalysis>['detail']>;
  selectedTurn: AgentTraceModelTurn | null;
  activeTab: AgentTraceDetailTab;
  onJumpToTurn: (turnId: string) => void;
  onOpenRawPrompt: () => void;
  onOpenRawReturn: () => void;
}) {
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
            <div key={section.id} className="rounded border border-border-ide bg-bg-panel p-3">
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
              <pre className="mt-3 max-h-[260px] overflow-auto whitespace-pre-wrap text-[11px] leading-[1.6] text-text-secondary">
                {section.content}
              </pre>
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
        <div className="space-y-3">
          {selectedTurn.messages.length > 0 ? (
            selectedTurn.messages.map((message, index) => (
              <div key={`${selectedTurn.id}-${index}`} className="rounded border border-border-ide bg-bg-canvas p-3">
                <div className="mb-2 text-[10px] uppercase tracking-wider text-text-muted">
                  {message.role}
                </div>
                <pre className="max-h-[180px] overflow-auto whitespace-pre-wrap text-[11px] leading-[1.6] text-text-secondary">
                  {message.content}
                </pre>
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
        <pre className="max-h-[320px] overflow-auto whitespace-pre-wrap text-[11px] leading-[1.6] text-text-secondary">
          {selectedTurn.providerReasoning
            || (selectedTurn.providerReasoningUnavailable
              ? 'Provider reasoning unavailable'
              : '-')}
        </pre>
      </SectionCard>
    ) : (
      <EmptyState>当前没有 provider reasoning。</EmptyState>
    );
  }

  if (activeTab === 'rawReturn') {
    return selectedTurn ? (
      <SectionCard title="Raw Return">
        <pre className="max-h-[320px] overflow-auto whitespace-pre-wrap text-[11px] leading-[1.6] text-text-secondary">
          {selectedTurn.responseText ?? '-'}
        </pre>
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
                  {...(warning.turnId
                    ? { onJump: () => onJumpToTurn(warning.turnId!) }
                    : {})}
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
                <div key={highlight} className="rounded border border-border-ide bg-bg-canvas px-3 py-2 text-[11px] text-text-primary">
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
        action={
          <span className="text-[10px] text-text-muted">{regression.overallScore}/100</span>
        }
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
  const selectedTurn = analysis.selectedTurn;
  const isCurrentSession = traceCurrentSessionId === sessionId;
  const headerLabel = detail?.taskSummary || fileName || resolveAgentTraceSessionLabel(sessionId);
  const [activeTab, setActiveTab] = React.useState<AgentTraceDetailTab>('diagnosis');

  React.useEffect(() => {
    setActiveTab('diagnosis');
  }, [sessionId]);

  const jumpToPrimaryTurn = React.useCallback(() => {
    if (!detail?.diagnosis.primaryTurnId) {
      return;
    }
    analysis.selectTurn(detail.diagnosis.primaryTurnId);
  }, [analysis, detail?.diagnosis.primaryTurnId]);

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
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-bg-panel">
      <div className="flex h-full min-h-0 w-[420px] min-w-[360px] shrink-0 flex-col border-r border-border-ide bg-bg-panel">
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
                {detail?.diagnosis.headline ?? (detail ? '诊断 timeline' : '正在加载当前 session 的 timeline')}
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
                当前停留在历史 turn，可切回该 session 的最新 turn。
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
          ) : analysis.turns.length === 0 ? (
            <EmptyState>当前 session 还没有 model turn。</EmptyState>
          ) : (
            analysis.turns.map((turn, index) => {
              const warning = getTurnWarning(detail.scorecard.warnings, turn.id);
              const issueText = turn.error || warning?.message;
              const isSelected = selectedTurn?.id === turn.id;

              return (
                <div key={turn.id} className="relative pl-6">
                  {index < analysis.turns.length - 1 ? (
                    <div className="absolute left-[7px] top-5 bottom-[-18px] w-px bg-border-ide" />
                  ) : null}
                  <span
                    className={`absolute left-0 top-4 inline-block h-[14px] w-[14px] rounded-full border ${
                      isSelected
                        ? 'border-[var(--primary)] bg-[var(--primary-bg)]'
                        : 'border-border-ide bg-bg-canvas'
                    }`}
                  />
                  <button
                    type="button"
                    className={`mb-3 w-full rounded border border-border-ide px-3 py-3 text-left transition-colors hover:bg-bg-canvas ${
                      isSelected ? 'bg-bg-canvas' : ''
                    }`}
                    onClick={() => analysis.selectTurn(turn.id)}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12px] font-medium text-text-primary">
                          {getAgentTraceTurnHeadline(turn)}
                        </div>
                        <div className="mt-1 truncate text-[10px] text-text-muted">
                          {getAgentTraceTurnLabel(turn)}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-text-secondary">
                          <span>{turn.model}</span>
                          <span>·</span>
                          <span>{formatAgentTraceStatus(turn.status)}</span>
                          <span>·</span>
                          <span>{formatAgentTraceDuration(turn.durationMs)}</span>
                          <span>·</span>
                          <span>
                            {turn.tokensUsed?.total ? `${turn.tokensUsed.total} tokens` : 'tokens -'}
                          </span>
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
                        {turn.finishedAt ? <div className="mt-1">{formatAgentTraceTime(turn.finishedAt)}</div> : null}
                      </div>
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-bg-canvas">
        <div className="border-b border-border-ide px-4 py-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-text-primary">
                {activeTab === 'diagnosis'
                  ? '诊断总览'
                  : selectedTurn
                    ? `${getDetailTabLabel(activeTab)} · ${getAgentTraceTurnHeadline(selectedTurn)}`
                    : getDetailTabLabel(activeTab)}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-text-secondary">
                {selectedTurn ? (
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

          <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Trace detail tabs">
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
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {detail ? (
            <AgentTraceSessionDetailContent
              detail={detail}
              selectedTurn={selectedTurn}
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
