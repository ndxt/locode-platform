import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bot, Clock3, ExternalLink, Loader2, ShieldAlert, Square, Users, X } from 'lucide-react';
import { useTranslation } from '@shenbi/i18n';
import { RetryWaitCountdown } from './RetryWaitNotice.js';
import { getSubagentSquadCounts, isSubagentRunActive } from './subagentSquadCounts.js';
import type {
  AgentSubagentRole,
  AgentSubagentRunState,
  AgentSubagentRunView,
  AgentSubagentSquadSnapshot,
} from './chatPanelTypes.js';

const CONFIGURABLE_ROLES: AgentSubagentRole[] = ['analyze', 'implement', 'verify'];
const WAITING_STATES = new Set<AgentSubagentRunState>([
  'queued',
  'waiting_rate_limit',
  'waiting_writer',
  'starting',
  'waiting_permission',
]);

export function AgentSquadDetails({
  enabled,
  expanded,
  snapshot,
  onClose,
  onRoleModelChange,
  onOpen,
  onCloseThread,
  onCancel,
  onCancelAll,
}: {
  enabled: boolean;
  expanded: boolean;
  snapshot?: AgentSubagentSquadSnapshot;
  onClose(): void;
  onRoleModelChange(role: AgentSubagentRole, model?: string): void;
  onOpen(runId: string): void;
  onCloseThread(): void;
  onCancel(runId: string): void;
  onCancelAll(): void;
}) {
  const { t } = useTranslation('agentChat');
  const shellRef = useRef<HTMLElement>(null);
  const [overlayMaxHeight, setOverlayMaxHeight] = useState<number>();
  const [overlayTop, setOverlayTop] = useState<number>();
  const [now, setNow] = useState(() => Date.now());
  const runs = snapshot?.runs ?? [];
  const visible = enabled || runs.length > 0;
  const orderedRuns = useMemo(() => orderRuns(runs), [runs]);
  const activeRuns = orderedRuns.filter((run) => isSubagentRunActive(run.state));
  const runningRuns = activeRuns.filter((run) => !WAITING_STATES.has(run.state));
  const waitingRuns = activeRuns.filter((run) => WAITING_STATES.has(run.state));
  const networkRetryRuns = waitingRuns.filter(isNetworkRetryWait);
  const doneRuns = orderedRuns.filter((run) => !isSubagentRunActive(run.state));
  const counts = getSubagentSquadCounts(runs);

  useEffect(() => {
    if (activeRuns.length === 0) return;
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 1_000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, [activeRuns.length]);

  useLayoutEffect(() => {
    if (!expanded && !snapshot?.thread) {
      setOverlayMaxHeight(undefined);
      setOverlayTop(undefined);
      return;
    }

    const shell = shellRef.current;
    const panel = shell?.closest<HTMLElement>('.chat-pane');
    const composer = panel?.querySelector<HTMLElement>('.composer');
    const header = panel?.querySelector<HTMLElement>('.chat-header');
    if (!shell || !panel || !composer || !header) return;

    const updateOverlayMaxHeight = () => {
      const headerRect = header.getBoundingClientRect();
      const composerRect = composer.getBoundingClientRect();
      setOverlayTop(headerRect.bottom - shell.getBoundingClientRect().top + 8);
      setOverlayMaxHeight(Math.max(0, Math.min(620, composerRect.top - headerRect.bottom - 16)));
    };

    updateOverlayMaxHeight();
    const observer = new ResizeObserver(updateOverlayMaxHeight);
    observer.observe(shell);
    observer.observe(panel);
    observer.observe(composer);
    observer.observe(header);
    window.addEventListener('resize', updateOverlayMaxHeight);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateOverlayMaxHeight);
    };
  }, [expanded, snapshot?.thread, visible]);

  if (!visible) return null;
  const visibleAvatars = orderedRuns.slice(0, 5);
  const extraCount = Math.max(0, orderedRuns.length - visibleAvatars.length);
  const overlayStyle = {
    ...(overlayMaxHeight === undefined ? {} : { maxHeight: `${overlayMaxHeight}px` }),
    ...(overlayTop === undefined ? {} : { top: `${overlayTop}px` }),
  };
  const retryList = networkRetryRuns.length > 0 && (
    <div className="agent-squad-retry-list">
      {networkRetryRuns.map((run) => (
        <RetryWaitCountdown
          key={`${run.runId}:${run.schedulerRequestId}:${run.retryAt}`}
          retryAt={Date.parse(run.retryAt!)}
          attempt={run.attempt!}
          scopeLabel={run.displayName}
          now={now}
          onStop={() => onCancel(run.runId)}
        />
      ))}
    </div>
  );

  return (
    <section ref={shellRef} className="agent-squad-shell" aria-label={t('subagent.squad.label')}>
      {!expanded && !snapshot?.thread && retryList}

      {expanded && !snapshot?.thread && (
        <div
          className="agent-squad-panel"
          role="dialog"
          aria-label={t('subagent.squad.label')}
          style={overlayStyle}
        >
          <div className="agent-squad-panel-header">
            <div className="agent-squad-summary">
              <Users size={16} />
              <strong>{t('subagent.squad.title')}</strong>
              <span className="agent-avatar-stack" aria-hidden="true">
                {visibleAvatars.map((run) => (
                  <AgentAvatar key={run.runId} run={run} />
                ))}
                {extraCount > 0 && (
                  <span className="agent-avatar agent-avatar-more">+{extraCount}</span>
                )}
              </span>
              <span className="agent-squad-counts">
                {t('subagent.squad.summaryCounts', {
                  completed: counts.completed,
                  active: counts.active,
                  failed: counts.failed,
                })}
              </span>
            </div>
            {activeRuns.length > 0 && (
              <button
                type="button"
                className="agent-squad-stop-all"
                onClick={onCancelAll}
                title={t('subagent.squad.stopAll')}
              >
                <Square size={12} />
                <span>{t('subagent.squad.stopAll')}</span>
              </button>
            )}
            <button
              type="button"
              className="icon-button agent-squad-close"
              onClick={onClose}
              aria-label={t('subagent.squad.closeDetails')}
              title={t('subagent.squad.closeDetails')}
            >
              <X size={16} />
            </button>
          </div>
          <div className="agent-squad-panel-body">
            {retryList}
            {enabled && snapshot && (
              <div className="agent-role-models">
                <div className="agent-squad-section-title">{t('subagent.squad.roleModels')}</div>
                <div className="agent-role-model-grid">
                  {CONFIGURABLE_ROLES.map((role) => (
                    <label key={role}>
                      <span>{t(`subagent.roles.${role}`)}</span>
                      <select
                        value={snapshot.roleModels[role] ?? ''}
                        disabled={activeRuns.length > 0}
                        onChange={(event) =>
                          onRoleModelChange(role, event.target.value || undefined)
                        }
                      >
                        <option value="">
                          {t('subagent.squad.inheritModel', { model: snapshot.primaryModel })}
                        </option>
                        {snapshot.availableModels.map((model) => (
                          <option key={model} value={model}>
                            {model}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                {snapshot.previousRoleModels &&
                  Object.keys(snapshot.previousRoleModels).length > 0 && (
                    <div className="agent-squad-activity">
                      {t('subagent.squad.previousRoleModels', {
                        choices: Object.entries(snapshot.previousRoleModels)
                          .map(([role, model]) => `${role}: ${model}`)
                          .join('; '),
                      })}
                    </div>
                  )}
              </div>
            )}
            {runs.length === 0 ? (
              <div className="agent-squad-empty">{t('subagent.squad.empty')}</div>
            ) : (
              <>
                {runningRuns.length > 0 && (
                  <AgentRunSection
                    title={t('subagent.squad.running')}
                    runs={runningRuns}
                    now={now}
                    onOpen={onOpen}
                    onCancel={onCancel}
                  />
                )}
                {waitingRuns.length > 0 && (
                  <AgentRunSection
                    title={t('subagent.squad.waiting')}
                    runs={waitingRuns}
                    now={now}
                    onOpen={onOpen}
                    onCancel={onCancel}
                  />
                )}
                {doneRuns.length > 0 && (
                  <AgentRunSection
                    title={t('subagent.squad.done')}
                    runs={doneRuns}
                    now={now}
                    onOpen={onOpen}
                    onCancel={onCancel}
                  />
                )}
              </>
            )}
          </div>
        </div>
      )}

      {snapshot?.thread && (
        <div
          className="agent-thread-drawer"
          role="dialog"
          aria-label={snapshot.thread.displayName}
          style={{
            ...overlayStyle,
            ...(overlayMaxHeight === undefined ? {} : { height: `${overlayMaxHeight}px` }),
          }}
        >
          <div className="agent-thread-header">
            <AgentAvatar
              run={
                runs.find((run) => run.runId === snapshot.thread?.runId) ??
                fallbackRun(snapshot.thread)
              }
            />
            <div>
              <strong>{snapshot.thread.displayName}</strong>
              <span>{roleLabel(snapshot.thread.role, t)}</span>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={onCloseThread}
              aria-label={t('subagent.squad.closeThread')}
              title={t('subagent.squad.closeThread')}
            >
              <X size={16} />
            </button>
          </div>
          <div className="agent-thread-body">
            {retryList}
            {snapshot.thread.loading ? (
              <div className="agent-thread-empty">
                <Loader2 className="spin" size={16} />
              </div>
            ) : snapshot.thread.error ? (
              <div className="agent-thread-error">{snapshot.thread.error}</div>
            ) : snapshot.thread.messages.length === 0 ? (
              <div className="agent-thread-empty">{t('subagent.squad.noTranscript')}</div>
            ) : (
              snapshot.thread.messages.map((message) => (
                <article key={message.id} className={`agent-thread-message ${message.role}`}>
                  <strong>{message.role}</strong>
                  <pre>{message.text}</pre>
                </article>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function AgentRunSection({
  title,
  runs,
  now,
  onOpen,
  onCancel,
}: {
  title: string;
  runs: AgentSubagentRunView[];
  now: number;
  onOpen(runId: string): void;
  onCancel(runId: string): void;
}) {
  const { t } = useTranslation('agentChat');
  return (
    <div className="agent-squad-section">
      <div className="agent-squad-section-title">{title}</div>
      {runs.map((run) => {
        const active = isSubagentRunActive(run.state);
        return (
          <article key={run.runId} className={`agent-run-row state-${run.state}`}>
            <AgentAvatar run={run} />
            <div className="agent-run-main">
              <div className="agent-run-title">
                <strong>{run.displayName}</strong>
                <span>{roleLabel(run.role, t)}</span>
                {run.historicalRuntime && <span>{t('subagent.squad.historicalRuntime')}</span>}
                {run.access === 'write' && <ShieldAlert size={13} />}
              </div>
              <div className="agent-run-description">{run.description}</div>
              <div className="agent-run-meta">
                {isNetworkRetryWait(run) ? (
                  <span className="agent-state state-queued">{t('retryWait.network')}</span>
                ) : (
                  <AgentState state={run.state} />
                )}
                {run.state === 'waiting_rate_limit' && run.retryAt && (
                  <span className="agent-rate-limit-countdown">
                    {t('subagent.squad.retryIn', {
                      seconds: Math.max(0, Math.ceil((Date.parse(run.retryAt) - now) / 1_000)),
                    })}
                  </span>
                )}
                {run.state === 'waiting_rate_limit' && run.limitingDimension && (
                  <span title={run.limitingDimension}>
                    {t('subagent.squad.limitDimension', {
                      dimension: run.limitingDimension,
                    })}
                  </span>
                )}
                {typeof run.attempt === 'number' && run.attempt > 0 && (
                  <span>{t('subagent.squad.attempt', { attempt: run.attempt })}</span>
                )}
                {typeof run.queueWaitMs === 'number' && run.queueWaitMs > 0 && (
                  <span>
                    {t('subagent.squad.queueWait', {
                      duration: formatShortDuration(run.queueWaitMs),
                    })}
                  </span>
                )}
                {run.model && (
                  <span>
                    <Bot size={12} /> {run.model}
                  </span>
                )}
                <span>
                  <Clock3 size={12} /> {formatRunElapsed(run, now)}
                </span>
                {(run.inputTokens !== undefined || run.outputTokens !== undefined) && (
                  <span>{(run.inputTokens ?? 0) + (run.outputTokens ?? 0)} tokens</span>
                )}
              </div>
              {run.turns !== undefined && (
                <div className="agent-run-metrics">
                  {t('subagent.squad.metrics', {
                    phase: run.phase ? t(`subagent.phases.${run.phase}`) : '-',
                    turns: run.turns,
                    requests: run.modelRequests ?? 0,
                    modelTime: formatShortDuration(run.modelDurationMs ?? 0),
                    input: run.inputTokens ?? 0,
                    cache: run.inputCacheTokens ?? 0,
                    output: run.outputTokens ?? 0,
                    contextPack: run.contextPackResources ?? 0,
                    resources: run.resourceReads ?? 0,
                    unique: run.uniqueResourceReads ?? 0,
                    writes: (run.writeCalls ?? 0) + (run.editCalls ?? 0),
                    submits: run.submitSucceeded ?? 0,
                    rejected: run.submitRejected ?? 0,
                    validates: run.validateCalls ?? 0,
                    diffs: run.diffCalls ?? 0,
                  })}
                </div>
              )}
              {(run.latestActivity || run.summary || run.errorCode) && (
                <div className="agent-run-activity">
                  {run.errorCode === 'AGENT_EMPTY_SUMMARY'
                    ? t('subagent.squad.emptySummary')
                    : run.errorCode === 'TOOL_INPUT_RECOVERY_EXHAUSTED' &&
                        run.role === 'locode-page-writer'
                      ? `${t('subagent.squad.pageSubmitContractError')}: ${terminalRunActivity(run) ?? ''}`
                      : `${run.errorCode ? `${run.errorCode}: ` : ''}${
                          terminalRunActivity(run) ?? ''
                        }`}
                </div>
              )}
            </div>
            <div className="agent-run-actions">
              <button
                type="button"
                className="icon-button"
                onClick={() => onOpen(run.runId)}
                title={t('subagent.squad.openThread')}
              >
                <ExternalLink size={14} />
              </button>
              {active && !isNetworkRetryWait(run) && (
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => onCancel(run.runId)}
                  title={t('subagent.squad.stopOne')}
                >
                  <Square size={12} />
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function isNetworkRetryWait(run: AgentSubagentRunView): boolean {
  return (
    run.state === 'queued' &&
    run.retryReason === 'network' &&
    Boolean(run.schedulerRequestId) &&
    typeof run.attempt === 'number' &&
    run.attempt >= 1 &&
    Number.isFinite(Date.parse(run.retryAt ?? ''))
  );
}

function AgentAvatar({
  run,
}: {
  run: Pick<AgentSubagentRunView, 'displayName' | 'colorIndex' | 'state'>;
}) {
  const active = isSubagentRunActive(run.state);
  return (
    <span
      className={`agent-avatar agent-avatar-${run.colorIndex}${active ? ' active' : ''}`}
      title={run.displayName}
    >
      {initials(run.displayName)}
      {active && <i />}
    </span>
  );
}

function AgentState({ state }: { state: AgentSubagentRunState }) {
  const { t } = useTranslation('agentChat');
  const active = isSubagentRunActive(state);
  return (
    <span className={`agent-run-state ${active ? 'active' : ''}`}>
      {active && <Loader2 className="spin" size={11} />}
      {t(`subagent.states.${state}`)}
    </span>
  );
}

function orderRuns(runs: AgentSubagentRunView[]): AgentSubagentRunView[] {
  return [...runs].sort(
    (left, right) =>
      Date.parse(left.createdAt) - Date.parse(right.createdAt) ||
      left.runId.localeCompare(right.runId),
  );
}

function terminalRunActivity(run: AgentSubagentRunView): string | undefined {
  return isSubagentRunActive(run.state)
    ? (run.latestActivity ?? run.summary)
    : (run.summary ?? run.latestActivity);
}

function formatRunElapsed(run: AgentSubagentRunView, now: number): string {
  const start = Date.parse(run.startedAt ?? run.createdAt);
  const end = run.completedAt ? Date.parse(run.completedAt) : now;
  const seconds = Math.max(0, Math.floor((end - start) / 1_000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${seconds % 60}s`;
}

function formatShortDuration(value: number): string {
  if (value < 1_000) return `${Math.round(value)}ms`;
  return `${(value / 1_000).toFixed(value < 10_000 ? 1 : 0)}s`;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function roleLabel(role: string, t: (key: string) => string): string {
  if (
    role === 'analyze' ||
    role === 'implement' ||
    role === 'verify' ||
    role === 'locode-page-writer'
  ) {
    return t(`subagent.roles.${role}`);
  }
  return role;
}

function fallbackRun(
  thread: NonNullable<AgentSubagentSquadSnapshot['thread']>,
): AgentSubagentRunView {
  return {
    runId: thread.runId,
    rootRunId: thread.runId,
    traceId: thread.runId,
    agentId: thread.runId,
    displayName: thread.displayName,
    colorIndex: 0,
    role: thread.role,
    description: '',
    access: 'read',
    writeScopes: [],
    state: 'completed',
    background: false,
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
  };
}
