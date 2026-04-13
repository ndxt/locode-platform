import React from 'react';
import { RefreshCw } from 'lucide-react';
import { useAgentTraceClientState } from '../trace/client-state';
import { useAgentTraceSessionAnalysis } from '../trace/session-analysis-state';
import {
  formatAgentTraceDuration,
  formatAgentTraceTime,
  getAgentTraceTurnLabel,
  resolveAgentTraceSessionLabel,
} from '../trace/workspace-state';

export interface AgentTracePanelProps {
  fileId: string;
  sessionId?: string | undefined;
  fileName?: string | undefined;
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
                {detail ? '流程 Timeline' : '正在加载当前 session 的 timeline'}
              </div>
            </div>
            <button
              type="button"
              className="rounded border border-border-ide p-1.5 text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
              onClick={() => {
                void analysis.refresh();
              }}
            >
              <RefreshCw size={14} />
            </button>
          </div>
          {detail ? (
            <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-text-secondary">
              <span className="rounded border border-border-ide px-2 py-1">{detail.status}</span>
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
            <div className="flex h-full min-h-[160px] items-center justify-center text-center text-[12px] text-text-secondary">
              当前 session 暂无分析数据。
            </div>
          ) : analysis.turns.length === 0 ? (
            <div className="flex h-full min-h-[160px] items-center justify-center text-center text-[12px] text-text-secondary">
              当前 session 还没有 model turn。
            </div>
          ) : (
            analysis.turns.map((turn, index) => (
              <div key={turn.id} className="relative pl-6">
                {index < analysis.turns.length - 1 ? (
                  <div className="absolute left-[7px] top-5 bottom-[-18px] w-px bg-border-ide" />
                ) : null}
                <span
                  className={`absolute left-0 top-4 inline-block h-[14px] w-[14px] rounded-full border ${
                    selectedTurn?.id === turn.id
                      ? 'border-[var(--primary)] bg-[var(--primary-bg)]'
                      : 'border-border-ide bg-bg-canvas'
                  }`}
                />
                <button
                  type="button"
                  className={`mb-3 w-full rounded border border-border-ide px-3 py-3 text-left transition-colors hover:bg-bg-canvas ${
                    selectedTurn?.id === turn.id ? 'bg-bg-canvas' : ''
                  }`}
                  onClick={() => analysis.selectTurn(turn.id)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] font-medium text-text-primary">
                        {getAgentTraceTurnLabel(turn)}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-text-secondary">
                        <span>{turn.model}</span>
                        <span>·</span>
                        <span>{turn.status}</span>
                        <span>·</span>
                        <span>{formatAgentTraceDuration(turn.durationMs)}</span>
                        <span>·</span>
                        <span>
                          {turn.tokensUsed?.total ? `${turn.tokensUsed.total} tokens` : 'tokens -'}
                        </span>
                      </div>
                      {turn.taskSummary ? (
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
            ))
          )}
        </div>
      </div>

      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-bg-canvas">
        <div className="border-b border-border-ide px-4 py-3">
          <div className="text-[13px] font-semibold text-text-primary">
            {selectedTurn ? getAgentTraceTurnLabel(selectedTurn) : 'Prompt 详情'}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-text-secondary">
            {selectedTurn ? (
              <>
                <span>{selectedTurn.model}</span>
                <span>·</span>
                <span>{selectedTurn.status}</span>
                <span>·</span>
                <span>{formatAgentTraceTime(selectedTurn.startedAt)}</span>
                <span>·</span>
                <span>{selectedTurn.promptSections.length} sections</span>
              </>
            ) : (
              <span>选择 timeline 中的某个 turn 查看 prompt sections。</span>
            )}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {selectedTurn ? (
            <div className="space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[12px] font-semibold text-text-primary">Prompt Sections</div>
                  <div className="text-[10px] text-text-muted">
                    {selectedTurn.promptSections.reduce(
                      (sum, section) => sum + section.charCount,
                      0,
                    )}{' '}
                    chars
                  </div>
                </div>
                {selectedTurn.promptSections.length > 0 ? (
                  selectedTurn.promptSections.map((section) => (
                    <div
                      key={section.id}
                      className="rounded border border-border-ide bg-bg-panel p-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-[12px] font-medium text-text-primary">
                            {section.title}
                          </div>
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
                  <div className="rounded border border-border-ide bg-bg-panel px-3 py-3 text-[11px] text-text-secondary">
                    当前 turn 没有 prompt sections。
                  </div>
                )}
              </div>
              <details className="rounded border border-border-ide bg-bg-panel">
                <summary className="cursor-pointer px-3 py-2 text-[11px] font-medium text-text-primary">
                  Provider Reasoning
                </summary>
                <div className="border-t border-border-ide px-3 py-3">
                  <pre className="max-h-[220px] overflow-auto whitespace-pre-wrap text-[11px] leading-[1.6] text-text-secondary">
                    {selectedTurn.providerReasoning ||
                      (selectedTurn.providerReasoningUnavailable
                        ? 'Provider reasoning unavailable'
                        : '-')}
                  </pre>
                </div>
              </details>
              <details className="rounded border border-border-ide bg-bg-panel">
                <summary className="cursor-pointer px-3 py-2 text-[11px] font-medium text-text-primary">
                  原始 Messages
                </summary>
                <div className="space-y-3 border-t border-border-ide px-3 py-3">
                  {selectedTurn.messages.length > 0 ? (
                    selectedTurn.messages.map((message, index) => (
                      <div
                        key={`${selectedTurn.id}-${index}`}
                        className="rounded border border-border-ide bg-bg-canvas p-3"
                      >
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
              </details>
              <details className="rounded border border-border-ide bg-bg-panel">
                <summary className="cursor-pointer px-3 py-2 text-[11px] font-medium text-text-primary">
                  Raw Return
                </summary>
                <div className="border-t border-border-ide px-3 py-3">
                  <pre className="max-h-[220px] overflow-auto whitespace-pre-wrap text-[11px] leading-[1.6] text-text-secondary">
                    {selectedTurn.responseText ?? '-'}
                  </pre>
                </div>
              </details>
            </div>
          ) : (
            <div className="flex h-full min-h-[160px] items-center justify-center text-center text-[12px] text-text-secondary">
              选择中间 timeline 的某个 turn。
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
