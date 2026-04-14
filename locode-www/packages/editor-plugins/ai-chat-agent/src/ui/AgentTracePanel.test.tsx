import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AgentTraceClientEvent,
  AgentTraceDiagnosisSummary,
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
const deleteAgentTraceSessionMock = vi.fn();
const clearAgentTraceSessionsMock = vi.fn();

vi.mock('../trace/api', () => ({
  listAgentTraceSessions: (...args: unknown[]) => listAgentTraceSessionsMock(...args),
  getAgentTraceSession: (...args: unknown[]) => getAgentTraceSessionMock(...args),
  deleteAgentTraceSession: (...args: unknown[]) => deleteAgentTraceSessionMock(...args),
  clearAgentTraceSessions: (...args: unknown[]) => clearAgentTraceSessionsMock(...args),
}));

function createDiagnosis(
  overrides: Partial<AgentTraceDiagnosisSummary> = {},
): AgentTraceDiagnosisSummary {
  return {
    level: overrides.level ?? 'good',
    headline: overrides.headline ?? '执行正常',
    reason: overrides.reason ?? '本轮已完成，未发现明显风险。',
    recommendedAction:
      overrides.recommendedAction ?? '可继续查看健康指标和原始 trace，确认是否还需要优化。',
    warningCodes: overrides.warningCodes ?? [],
    ...(overrides.primaryTurnId ? { primaryTurnId: overrides.primaryTurnId } : {}),
  };
}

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
    ...(overrides.error ? { error: overrides.error } : {}),
    ...(overrides.taskSummary ? { taskSummary: overrides.taskSummary } : {}),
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
    diagnosis: overrides.diagnosis ?? createDiagnosis(),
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
        hasLargeJsonRisk: false,
        templateCandidate: false,
      },
      warnings: [],
      highRisk: overrides.highRisk ?? false,
      highlights: [],
    },
  };
}

function createClientEvent(overrides: Partial<AgentTraceClientEvent> = {}): AgentTraceClientEvent {
  return {
    id: overrides.id ?? 'event-1',
    traceSessionId: overrides.traceSessionId ?? 'session-current',
    timestamp: overrides.timestamp ?? '2026-04-12T10:00:10.000Z',
    kind: overrides.kind ?? 'tool_result',
    summary: overrides.summary ?? 'tool completed',
    ...(overrides.turnId ? { turnId: overrides.turnId } : {}),
    ...(overrides.role ? { role: overrides.role } : {}),
    ...(overrides.taskId ? { taskId: overrides.taskId } : {}),
    ...(overrides.payload ? { payload: overrides.payload } : {}),
  };
}

describe('Agent Trace UI', () => {
  beforeEach(() => {
    resetAgentTraceClientState();
    resetAgentTraceWorkspaceState();
    resetAgentTraceSessionAnalysisState();
    listAgentTraceSessionsMock.mockReset();
    getAgentTraceSessionMock.mockReset();
    deleteAgentTraceSessionMock.mockReset();
    clearAgentTraceSessionsMock.mockReset();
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
        diagnosis: createDiagnosis({
          level: 'warn',
          headline: '执行中发现风险',
          reason: '当前会话正在运行，但已出现需要关注的风险点。',
        }),
      }),
      createSessionSummary('session-history', {
        taskSummary: '历史回放',
        status: 'failed',
        highRisk: true,
        diagnosis: createDiagnosis({
          level: 'critical',
          headline: '工具执行失败',
          reason: '当前没有可用数据库文档，模型任务无法继续执行。',
        }),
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

    await screen.findByText('工具执行失败');
    expect(screen.getByText('当前没有可用数据库文档，模型任务无法继续执行。')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /历史回放/ })[0]!);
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

  it('sidebar auto-polls only while the run state is running or paused', async () => {
    vi.useFakeTimers();
    listAgentTraceSessionsMock.mockResolvedValue([
      createSessionSummary('session-history', {
        taskSummary: '历史回放',
        status: 'completed',
      }),
    ]);

    try {
      setAgentTraceClientState({
        currentSessionId: 'session-running',
        runState: 'running',
        breakpointPolicy: 'none',
      });

      render(<AgentTraceSidebarPanel />);
      expect(listAgentTraceSessionsMock).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(3100);
      expect(listAgentTraceSessionsMock).toHaveBeenCalledTimes(2);

      setAgentTraceClientState({
        currentSessionId: 'session-running',
        runState: 'idle',
        breakpointPolicy: 'none',
      });
      await vi.advanceTimersByTimeAsync(3100);
      expect(listAgentTraceSessionsMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sidebar quick filters show failed sessions first and can filter to high risk only', async () => {
    listAgentTraceSessionsMock.mockResolvedValue([
      createSessionSummary('session-normal', {
        taskSummary: '普通会话',
        status: 'completed',
        updatedAt: '2026-04-12T10:00:48.000Z',
      }),
      createSessionSummary('session-risk', {
        taskSummary: '高风险会话',
        status: 'completed',
        highRisk: true,
        updatedAt: '2026-04-12T10:00:49.000Z',
        diagnosis: createDiagnosis({
          level: 'critical',
          headline: '已完成，但存在风险',
          reason: '需要复核。',
        }),
      }),
      createSessionSummary('session-failed', {
        taskSummary: '失败会话',
        status: 'failed',
        highRisk: true,
        updatedAt: '2026-04-12T10:00:47.000Z',
        diagnosis: createDiagnosis({
          level: 'critical',
          headline: '执行失败',
          reason: '任务失败。',
        }),
      }),
    ]);

    render(<AgentTraceSidebarPanel />);
    await screen.findByText('失败会话');

    const buttons = screen.getAllByRole('button');
    const failedIndex = buttons.findIndex((button) => button.textContent?.includes('失败会话'));
    const riskIndex = buttons.findIndex((button) => button.textContent?.includes('高风险会话'));
    expect(failedIndex).toBeGreaterThan(-1);
    expect(riskIndex).toBeGreaterThan(-1);
    expect(failedIndex).toBeLessThan(riskIndex);

    fireEvent.click(screen.getByRole('button', { name: '高风险' }));
    expect(screen.getByText('高风险会话')).toBeInTheDocument();
    expect(screen.getByText('失败会话')).toBeInTheDocument();
    expect(screen.queryByText('普通会话')).not.toBeInTheDocument();
  });

  it('sidebar deletes a single history session after confirmation', async () => {
    const confirm = vi.fn(async () => true);
    const success = vi.fn();
    listAgentTraceSessionsMock
      .mockResolvedValueOnce([
        createSessionSummary('session-history', {
          taskSummary: '历史回放',
          status: 'failed',
          highRisk: true,
          diagnosis: createDiagnosis({
            level: 'critical',
            headline: '执行失败',
            reason: '任务失败。',
          }),
        }),
      ])
      .mockResolvedValueOnce([]);
    deleteAgentTraceSessionMock.mockResolvedValue({
      sessionId: 'session-history',
      deleted: true,
    });

    render(
      <AgentTraceSidebarPanel
        pluginContext={{
          dialogs: { confirm },
          notifications: { success },
        }}
      />,
    );

    await screen.findByText('历史回放');
    fireEvent.click(screen.getByRole('button', { name: '删除 历史回放' }));

    await waitFor(() => {
      expect(confirm).toHaveBeenCalledWith('删除 trace 历史“历史回放”后将无法恢复，是否继续？');
      expect(deleteAgentTraceSessionMock).toHaveBeenCalledWith('session-history');
      expect(success).toHaveBeenCalledWith('已删除 trace 历史：历史回放');
      expect(screen.queryByText('历史回放')).not.toBeInTheDocument();
    });
  });

  it('sidebar clears only history sessions and keeps active sessions', async () => {
    const confirm = vi.fn(async () => true);
    const success = vi.fn();
    listAgentTraceSessionsMock
      .mockResolvedValueOnce([
        createSessionSummary('session-running', {
          taskSummary: '当前运行模块',
          status: 'running',
          diagnosis: createDiagnosis({
            level: 'good',
            headline: '正在执行',
            reason: '当前会话正在运行，暂未发现明显风险。',
          }),
        }),
        createSessionSummary('session-history', {
          taskSummary: '历史回放',
          status: 'completed',
        }),
      ])
      .mockResolvedValueOnce([
        createSessionSummary('session-running', {
          taskSummary: '当前运行模块',
          status: 'running',
          diagnosis: createDiagnosis({
            level: 'good',
            headline: '正在执行',
            reason: '当前会话正在运行，暂未发现明显风险。',
          }),
        }),
      ]);
    clearAgentTraceSessionsMock.mockResolvedValue({
      deletedSessionIds: ['session-history'],
      deletedCount: 1,
    });
    setAgentTraceClientState({
      currentSessionId: 'session-running',
      runState: 'running',
      breakpointPolicy: 'none',
    });

    render(
      <AgentTraceSidebarPanel
        pluginContext={{
          dialogs: { confirm },
          notifications: { success },
        }}
      />,
    );

    await screen.findByText('历史回放');
    fireEvent.click(screen.getByRole('button', { name: '清空历史' }));

    await waitFor(() => {
      expect(confirm).toHaveBeenCalledWith('清空所有历史 trace 记录？运行中和已暂停的会话会保留。');
      expect(clearAgentTraceSessionsMock).toHaveBeenCalledTimes(1);
      expect(success).toHaveBeenCalledWith('已清空 1 条历史 trace。');
      expect(screen.getByText('当前运行模块')).toBeInTheDocument();
      expect(screen.queryByText('历史回放')).not.toBeInTheDocument();
    });
  });

  it('panel defaults to diagnosis tab and can jump to the problem turn then switch to raw views', async () => {
    getAgentTraceSessionMock.mockResolvedValue(
      createSessionDetail('session-current', {
        taskSummary: '当前运行模块',
        status: 'failed',
        turnCount: 2,
        diagnosis: createDiagnosis({
          level: 'critical',
          headline: '工具执行失败',
          reason: '当前没有可用数据库文档，模型任务无法继续执行。',
          recommendedAction: '先补齐数据库文档，再重试执行。',
          primaryTurnId: 'turn-history',
          warningCodes: ['page_api_model_gap'],
        }),
        modelTurns: [
          createTurn({
            id: 'turn-history',
            traceSessionId: 'session-current',
            role: 'planner',
            phase: 'planning',
            status: 'failed',
            error: '当前没有可用数据库文档，模型任务无法继续执行。',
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
            responseText: 'history raw return',
          }),
          createTurn({
            id: 'turn-latest',
            traceSessionId: 'session-current',
            role: 'page-specialist',
            phase: 'task_execution',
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
            responseText: 'latest raw return',
          }),
        ],
        scorecard: {
          summary: {
            totalDurationMs: 22_000,
            slowestTurnMs: 19_000,
            turnCount: 2,
            repairCount: 1,
            toolRetryCount: 1,
            maxPromptChars: 4200,
            maxOutputBytes: 100,
            hasContextBloat: false,
            hasLargeJsonRisk: false,
            templateCandidate: false,
          },
          warnings: [
            {
              code: 'page_api_model_gap',
              severity: 'warn',
              message: 'page/api/model 闭环存在缺口，需要检查 dependsOn 或任务拆分',
              turnId: 'turn-history',
            },
          ],
          highRisk: true,
          highlights: ['最慢 turn 19000ms'],
        },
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

    await screen.findByText('诊断总览');
    expect(screen.getAllByText('工具执行失败').length).toBeGreaterThan(0);
    expect(screen.getByText('深度调试检查')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '跳到问题 turn' }));
    expect(screen.getByRole('button', { name: '回到最新 turn' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '查看原始 prompt' }));
    expect(await screen.findByText('History Prompt')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Prompt Sections' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Raw Return' }));
    expect(await screen.findByText('history raw return')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '回到最新 turn' }));
    await waitFor(() => {
      expect(screen.getByText('latest raw return')).toBeInTheDocument();
    });
  });

  it('renders a mixed timeline and switches between event detail and turn raw views', async () => {
    getAgentTraceSessionMock.mockResolvedValue(
      createSessionDetail('session-mixed', {
        taskSummary: '商机管理系统',
        status: 'failed',
        turnCount: 2,
        diagnosis: createDiagnosis({
          level: 'critical',
          headline: '工具执行失败',
          reason: '当前没有可用数据库文档，模型任务无法继续执行。',
          recommendedAction: '先补齐数据库文档，再重试执行。',
          primaryTurnId: 'turn-planner',
          warningCodes: [],
        }),
        modelTurns: [
          createTurn({
            id: 'turn-planner',
            traceSessionId: 'session-mixed',
            role: 'planner',
            phase: 'planning',
            startedAt: '2026-04-12T10:00:00.000Z',
            finishedAt: '2026-04-12T10:00:01.000Z',
            durationMs: 1_500,
            firstTokenLatencyMs: 1_300,
            tokensUsed: {
              input: 2_400,
              output: 800,
              total: 3_200,
            },
            responseText: '<tool name="list_files">{"docType":"page"}</tool>',
          }),
          createTurn({
            id: 'turn-latest',
            traceSessionId: 'session-mixed',
            role: 'page-specialist',
            phase: 'task_execution',
            startedAt: '2026-04-12T10:00:06.000Z',
            finishedAt: '2026-04-12T10:00:08.000Z',
            durationMs: 2_000,
            firstTokenLatencyMs: 900,
            tokensUsed: {
              input: 4_200,
              output: 1_100,
              total: 5_300,
            },
            responseText: 'latest raw return',
          }),
        ],
        clientEvents: [
          createClientEvent({
            id: 'event-plan',
            traceSessionId: 'session-mixed',
            timestamp: '2026-04-12T10:00:02.000Z',
            kind: 'plan_parsed',
            turnId: 'turn-planner',
            role: 'planner',
            summary: '已解析执行计划',
            payload: {
              summary: '已解析执行计划',
              tasks: [{ id: 'task-page-1' }, { id: 'task-api-1' }],
            },
          }),
          createClientEvent({
            id: 'event-tool-call',
            traceSessionId: 'session-mixed',
            timestamp: '2026-04-12T10:00:03.000Z',
            kind: 'tool_call',
            turnId: 'turn-planner',
            role: 'planner',
            summary: 'list_files',
            payload: {
              toolName: 'list_files',
              input: { docType: 'page' },
            },
          }),
          createClientEvent({
            id: 'event-tool-result',
            traceSessionId: 'session-mixed',
            timestamp: '2026-04-12T10:00:04.000Z',
            kind: 'tool_result',
            turnId: 'turn-planner',
            role: 'planner',
            summary: 'list_files: No supported JSON files found',
            payload: {
              toolName: 'list_files',
              ok: false,
              summary: 'No supported JSON files found',
              output: { files: [] },
            },
          }),
        ],
      }),
    );

    render(
      <AgentTracePanel
        fileId="workbench:ai-chat-agent-trace-analysis:session-mixed"
        sessionId="session-mixed"
        fileName="商机管理系统"
      />,
    );

    await screen.findByText('规划阶段');
    expect(screen.queryByText('工具调用')).not.toBeInTheDocument();
    expect(screen.queryByText('工具结果')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '展开 规划阶段' }));

    await screen.findByText('执行计划');
    expect(screen.getByText('工具调用')).toBeInTheDocument();
    expect(screen.getByText('工具结果')).toBeInTheDocument();
    expect(
      screen.getByText('工具返回失败：list_files: No supported JSON files found'),
    ).toBeInTheDocument();
    expect(screen.getByText('耗时 1.5s')).toBeInTheDocument();
    expect(screen.getByText('首字 1.3s')).toBeInTheDocument();
    expect(screen.getByText('输入 2400')).toBeInTheDocument();
    expect(screen.getByText('输出 800')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /工具结果/ }));

    expect(await screen.findByText('事件详情 · 工具结果')).toBeInTheDocument();
    const toolOutputSection = screen.getByText('工具输出').closest('section');
    expect(toolOutputSection).not.toBeNull();
    expect(toolOutputSection?.querySelector('pre')?.textContent).toContain('"files": []');
    expect(screen.queryByRole('tab', { name: 'Prompt Sections' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '折叠 规划阶段' }));
    expect(screen.queryByText('工具调用')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '展开 规划阶段' }));
    expect(screen.getByText('工具调用')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /页面专家 · 执行阶段/ }));

    expect(await screen.findByRole('tab', { name: 'Messages' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Messages' }));
    expect(
      screen.getByText('这里展示的是该 turn 的 LLM 输入/上下文，不是完整执行时间线。'),
    ).toBeInTheDocument();
    const messagesSection = screen.getByText('原始 Messages').closest('section');
    expect(messagesSection).not.toBeNull();
    expect(messagesSection?.textContent).not.toContain('No supported JSON files found');

    const messagesPre = screen.getByText('planner system prompt').closest('pre');
    expect(messagesPre?.className).toContain('text-[10px]');

    fireEvent.click(screen.getByRole('tab', { name: 'Raw Return' }));
    expect(await screen.findByText('latest raw return')).toBeInTheDocument();
    const rawReturnPre = screen.getByText('latest raw return').closest('pre');
    expect(rawReturnPre?.className).toContain('text-[10px]');
  });

  it('supports dragging the timeline divider to resize the turn column', async () => {
    getAgentTraceSessionMock.mockResolvedValue(
      createSessionDetail('session-resize', {
        taskSummary: '可拖拽宽度',
        modelTurns: [
          createTurn({
            id: 'turn-resize',
            traceSessionId: 'session-resize',
            role: 'planner',
            phase: 'planning',
          }),
        ],
      }),
    );

    render(
      <AgentTracePanel
        fileId="workbench:ai-chat-agent-trace-analysis:session-resize"
        sessionId="session-resize"
        fileName="可拖拽宽度"
      />,
    );

    await screen.findByText('可拖拽宽度');
    const pane = screen.getByTestId('agent-trace-timeline-pane');
    const resizer = screen.getByTestId('agent-trace-pane-resizer');

    expect(pane.getAttribute('style')).toContain('width: 420px');

    fireEvent.mouseDown(resizer, { clientX: 420 });
    fireEvent.mouseMove(window, { clientX: 520 });
    fireEvent.mouseUp(window);

    await waitFor(() => {
      expect(pane.getAttribute('style')).toContain('width: 520px');
    });
  });

  it('keeps legacy events without turnId in a separate ungrouped section', async () => {
    getAgentTraceSessionMock.mockResolvedValue(
      createSessionDetail('session-legacy', {
        taskSummary: '旧版 trace',
        modelTurns: [
          createTurn({
            id: 'turn-legacy',
            traceSessionId: 'session-legacy',
            role: 'planner',
            phase: 'planning',
          }),
        ],
        clientEvents: [
          createClientEvent({
            id: 'legacy-tool-result',
            traceSessionId: 'session-legacy',
            timestamp: '2026-04-12T10:00:02.000Z',
            kind: 'tool_result',
            role: 'planner',
            summary: 'list_files: legacy output',
            payload: {
              toolName: 'list_files',
              ok: true,
              summary: 'legacy output',
              output: { files: [] },
            },
          }),
        ],
      }),
    );

    render(
      <AgentTracePanel
        fileId="workbench:ai-chat-agent-trace-analysis:session-legacy"
        sessionId="session-legacy"
        fileName="旧版 trace"
      />,
    );

    await screen.findByText('旧版 / 未归属事件');
    expect(screen.getByText('这些事件缺少父级 turn 标识，保留为平铺展示。')).toBeInTheDocument();
    expect(screen.getByText('工具返回成功：list_files: legacy output')).toBeInTheDocument();
  });
});
