import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AgentTraceModelTurn,
  AgentTraceSessionDetail,
  AgentTraceSessionSummary,
} from '@shenbi/ai-contracts';
import { AgentTracePanel } from './AgentTracePanel';
import { AgentTraceSidebarPanel } from './AgentTraceSidebarPanel';
import { resetAgentTraceClientState, setAgentTraceClientState } from '../trace/client-state';
import { resetAgentTraceSessionAnalysisState } from '../trace/session-analysis-state';
import { resetAgentTraceWorkspaceState } from '../trace/workspace-state';

const listAgentTraceSessionsMock = vi.fn();
const getAgentTraceSessionMock = vi.fn();

vi.mock('../trace/api', () => ({
  listAgentTraceSessions: (...args: unknown[]) => listAgentTraceSessionsMock(...args),
  getAgentTraceSession: (...args: unknown[]) => getAgentTraceSessionMock(...args),
}));

function createTurn(overrides: Partial<AgentTraceModelTurn> = {}): AgentTraceModelTurn {
  return {
    id: overrides.id ?? 'turn-1',
    traceSessionId: overrides.traceSessionId ?? 'session-current',
    role: overrides.role ?? 'planner',
    iteration: overrides.iteration ?? 0,
    phase: overrides.phase ?? 'planning',
    model: overrides.model ?? 'qwen3.5-plus',
    startedAt: overrides.startedAt ?? '2026-04-12T10:00:00.000Z',
    finishedAt: overrides.finishedAt ?? '2026-04-12T10:00:48.000Z',
    status: overrides.status ?? 'completed',
    skillIds: overrides.skillIds ?? [],
    toolNames: overrides.toolNames ?? [],
    messages: overrides.messages ?? [
      { role: 'system', content: 'planner system prompt' },
      { role: 'user', content: '请生成页面' },
    ],
    promptSections: overrides.promptSections ?? [
      {
        id: `${overrides.id ?? 'turn-1'}-prompt`,
        kind: 'system_base',
        title: overrides.id ?? 'Prompt Title',
        source: 'planner/base',
        content: 'system prompt body',
        charCount: 26_000,
      },
    ],
    responseText: overrides.responseText ?? '<execution_plan>{"summary":"ok"}</execution_plan>',
    providerReasoning: overrides.providerReasoning ?? 'reasoning text',
    providerReasoningUnavailable: overrides.providerReasoningUnavailable ?? false,
    tokensUsed: overrides.tokensUsed ?? {
      input: 6_000,
      output: 7_100,
      total: 13_100,
    },
    durationMs: overrides.durationMs ?? 48_000,
    firstTokenLatencyMs: overrides.firstTokenLatencyMs ?? 3_200,
    derived: overrides.derived ?? {
      messageCount: 2,
      systemChars: 20,
      userChars: 10,
      assistantChars: 10,
      historyDepth: 0,
      attachmentTextChars: 0,
      skillChars: 0,
      toolCatalogChars: 0,
      promptChars: 26_000,
      outputChars: 100,
      outputJsonBytes: 52_000,
      repairTriggered: false,
    },
  };
}

function createSessionSummary(
  id: string,
  overrides: Partial<AgentTraceSessionSummary> = {},
): AgentTraceSessionSummary {
  return {
    id,
    status: overrides.status ?? 'completed',
    paused: overrides.paused ?? false,
    createdAt: overrides.createdAt ?? '2026-04-12T10:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-04-12T10:00:48.000Z',
    model: overrides.model ?? 'qwen3.5-plus',
    taskSummary: overrides.taskSummary ?? id,
    roles: overrides.roles ?? ['planner'],
    breakpointPolicy: overrides.breakpointPolicy ?? 'none',
    turnCount: overrides.turnCount ?? 1,
    repairCount: overrides.repairCount ?? 0,
    warningCount: overrides.warningCount ?? 0,
    highRisk: overrides.highRisk ?? false,
    totalDurationMs: overrides.totalDurationMs ?? 48_000,
    slowestTurnMs: overrides.slowestTurnMs ?? 16_000,
    maxPromptChars: overrides.maxPromptChars ?? 26_000,
    maxOutputBytes: overrides.maxOutputBytes ?? 52_000,
  };
}

function createSessionDetail(
  id: string,
  overrides: Partial<AgentTraceSessionDetail> = {},
): AgentTraceSessionDetail {
  const summary = createSessionSummary(id, overrides);
  return {
    ...summary,
    initialPrompt: overrides.initialPrompt ?? '生成页面',
    attachments: overrides.attachments ?? [],
    modelTurns: overrides.modelTurns ?? [createTurn({ traceSessionId: id })],
    clientEvents: overrides.clientEvents ?? [],
    scorecard: overrides.scorecard ?? {
      summary: {
        totalDurationMs: summary.totalDurationMs,
        slowestTurnMs: summary.slowestTurnMs,
        turnCount: summary.turnCount,
        repairCount: summary.repairCount,
        toolRetryCount: 0,
        maxPromptChars: summary.maxPromptChars,
        maxOutputBytes: summary.maxOutputBytes,
        hasContextBloat: false,
        hasLargeJsonRisk: true,
        templateCandidate: false,
      },
      warnings: [],
      highRisk: overrides.highRisk ?? false,
      highlights: [],
    },
  };
}

describe('Agent Trace UI', () => {
  beforeEach(() => {
    resetAgentTraceClientState();
    resetAgentTraceWorkspaceState();
    resetAgentTraceSessionAnalysisState();
    listAgentTraceSessionsMock.mockReset();
    getAgentTraceSessionMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    resetAgentTraceSessionAnalysisState();
    resetAgentTraceWorkspaceState();
    resetAgentTraceClientState();
  });

  it('sidebar opens the selected session analysis tab through the plugin command', async () => {
    const execute = vi.fn(async () => undefined);
    listAgentTraceSessionsMock.mockResolvedValue([
      createSessionSummary('session-current', {
        taskSummary: '当前运行模块',
        status: 'running',
      }),
      createSessionSummary('session-history', {
        taskSummary: '历史回放',
        status: 'completed',
      }),
    ]);
    setAgentTraceClientState({
      currentSessionId: 'session-current',
      runState: 'running',
      breakpointPolicy: 'none',
    });

    render(
      <AgentTraceSidebarPanel
        pluginContext={{
          commands: {
            execute,
          },
        }}
      />,
    );

    await screen.findByText('历史回放');

    fireEvent.click(screen.getByRole('button', { name: /历史回放/ }));
    expect(execute).toHaveBeenCalledWith('agentTrace.openSessionAnalysis', {
      sessionId: 'session-history',
      label: '历史回放',
    });

    fireEvent.click(screen.getByRole('button', { name: '回到当前运行' }));
    expect(execute).toHaveBeenCalledWith('agentTrace.openSessionAnalysis', {
      sessionId: 'session-current',
      label: '当前运行模块',
    });
  });

  it('sidebar loads sessions once and does not auto-poll the session list', async () => {
    vi.useFakeTimers();
    listAgentTraceSessionsMock.mockResolvedValue([
      createSessionSummary('session-history', {
        taskSummary: '历史回放',
        status: 'completed',
      }),
    ]);

    try {
      render(<AgentTraceSidebarPanel />);

      expect(listAgentTraceSessionsMock).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(5000);

      expect(listAgentTraceSessionsMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('panel renders one session and lets the tab jump between history turn and latest turn', async () => {
    getAgentTraceSessionMock.mockResolvedValue(
      createSessionDetail('session-current', {
        taskSummary: '当前运行模块',
        status: 'running',
        turnCount: 2,
        modelTurns: [
          createTurn({
            id: 'turn-history',
            traceSessionId: 'session-current',
            role: 'planner',
            phase: 'planning',
            promptSections: [
              {
                id: 'history-prompt',
                kind: 'system_base',
                title: 'History Prompt',
                source: 'planner/base',
                content: 'history prompt body',
                charCount: 4000,
              },
            ],
          }),
          createTurn({
            id: 'turn-latest',
            traceSessionId: 'session-current',
            role: 'page-specialist',
            phase: 'execution',
            startedAt: '2026-04-12T10:02:00.000Z',
            finishedAt: '2026-04-12T10:02:20.000Z',
            promptSections: [
              {
                id: 'latest-prompt',
                kind: 'system_base',
                title: 'Latest Prompt',
                source: 'planner/base',
                content: 'latest prompt body',
                charCount: 4200,
              },
            ],
          }),
        ],
      }),
    );
    setAgentTraceClientState({
      currentSessionId: 'session-current',
      runState: 'running',
      breakpointPolicy: 'none',
    });

    render(
      <AgentTracePanel
        fileId="workbench:ai-chat-agent-trace-analysis:session-current"
        sessionId="session-current"
        fileName="当前运行模块"
      />,
    );

    await screen.findByText('Latest Prompt');
    expect(screen.getByText('当前运行')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /planner · planning/i }));
    await screen.findByText('History Prompt');
    expect(screen.getByRole('button', { name: '回到最新 turn' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '回到最新 turn' }));
    await waitFor(() => {
      expect(screen.getByText('Latest Prompt')).toBeInTheDocument();
    });
  });
});
