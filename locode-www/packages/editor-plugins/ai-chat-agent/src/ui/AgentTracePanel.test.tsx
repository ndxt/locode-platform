import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AgentTraceModelTurn,
  AgentTraceSessionDetail,
  AgentTraceSessionSummary,
} from '@shenbi/ai-contracts';
import { AgentTracePanel } from './AgentTracePanel';
import { AgentTraceSidebarPanel } from './AgentTraceSidebarPanel';
import { resetAgentTraceClientState, setAgentTraceClientState } from '../trace/client-state';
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
        id: 'prompt-section-1',
        kind: 'system_base',
        title: 'Planner Base Prompt',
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

describe('AgentTracePanel', () => {
  beforeEach(() => {
    resetAgentTraceClientState();
    resetAgentTraceWorkspaceState();
    listAgentTraceSessionsMock.mockReset();
    getAgentTraceSessionMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    resetAgentTraceWorkspaceState();
    resetAgentTraceClientState();
  });

  function renderTraceWorkspace() {
    return render(
      <div className="flex h-full">
        <div className="w-[280px]">
          <AgentTraceSidebarPanel />
        </div>
        <div className="flex-1">
          <AgentTracePanel />
        </div>
      </div>,
    );
  }

  it('keeps a manually selected history trace pinned until the user jumps back to the current run', async () => {
    const sessions = [
      createSessionSummary('session-current', {
        taskSummary: '当前运行模块',
        status: 'running',
      }),
      createSessionSummary('session-history', {
        taskSummary: '历史回放',
        status: 'completed',
        totalDurationMs: 12_000,
        slowestTurnMs: 4_000,
        maxPromptChars: 8_000,
        maxOutputBytes: 8_000,
      }),
      createSessionSummary('session-next', {
        taskSummary: '新的当前运行',
        status: 'running',
      }),
    ];
    const details = new Map<string, AgentTraceSessionDetail>([
      [
        'session-current',
        createSessionDetail('session-current', { taskSummary: '当前运行模块', status: 'running' }),
      ],
      [
        'session-history',
        createSessionDetail('session-history', {
          taskSummary: '历史回放',
          status: 'completed',
          totalDurationMs: 12_000,
          slowestTurnMs: 4_000,
          maxPromptChars: 8_000,
          maxOutputBytes: 8_000,
          modelTurns: [
            createTurn({
              traceSessionId: 'session-history',
              durationMs: 12_000,
              firstTokenLatencyMs: 800,
              tokensUsed: { total: 2_000 },
              derived: {
                messageCount: 2,
                systemChars: 20,
                userChars: 10,
                assistantChars: 10,
                historyDepth: 0,
                attachmentTextChars: 0,
                skillChars: 0,
                toolCatalogChars: 0,
                promptChars: 8_000,
                outputChars: 100,
                outputJsonBytes: 8_000,
                repairTriggered: false,
              },
            }),
          ],
        }),
      ],
      [
        'session-next',
        createSessionDetail('session-next', { taskSummary: '新的当前运行', status: 'running' }),
      ],
    ]);

    listAgentTraceSessionsMock.mockImplementation(async () => [
      sessions[2],
      sessions[0],
      sessions[1],
    ]);
    getAgentTraceSessionMock.mockImplementation(
      async (sessionId: string) => details.get(sessionId)!,
    );

    setAgentTraceClientState({
      currentSessionId: 'session-current',
      runState: 'running',
      breakpointPolicy: 'none',
    });

    renderTraceWorkspace();

    await screen.findAllByText('当前运行模块');

    fireEvent.click(screen.getByRole('button', { name: /历史回放/ }));

    await screen.findByText('已固定历史记录，不自动跟随最新 session / turn。');
    expect(screen.getAllByText('历史回放').length).toBeGreaterThan(0);

    act(() => {
      setAgentTraceClientState({
        currentSessionId: 'session-next',
        runState: 'running',
      });
    });

    await waitFor(() => {
      expect(screen.getAllByText('历史回放').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByRole('button', { name: '回到当前运行' })[0]!);

    await screen.findAllByText('新的当前运行');
  });

  it('renders turn timeline and prompt section details for the selected turn', async () => {
    listAgentTraceSessionsMock.mockResolvedValue([
      createSessionSummary('session-current', {
        taskSummary: '当前运行模块',
        status: 'running',
      }),
    ]);
    getAgentTraceSessionMock.mockResolvedValue(
      createSessionDetail('session-current', {
        taskSummary: '当前运行模块',
        status: 'running',
      }),
    );

    setAgentTraceClientState({
      currentSessionId: 'session-current',
      runState: 'running',
      breakpointPolicy: 'none',
    });

    renderTraceWorkspace();

    await screen.findAllByText('当前运行模块');
    expect(screen.getByText('Planner Base Prompt')).toBeInTheDocument();
    expect(screen.getByText('Provider Reasoning')).toBeInTheDocument();
    expect(screen.getAllByText(/26000 chars/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('48.0s').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/13100 tokens/).length).toBeGreaterThan(0);
  });
});
