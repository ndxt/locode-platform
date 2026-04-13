import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AgentTraceClientEvent,
  AgentTraceDiagnosisSummary,
  AgentTraceModelTurn,
  AgentTraceScorecard,
  AgentTraceSessionDetail,
} from '@shenbi/ai-contracts';
import { agentTraceStore, buildDiagnosis } from './agent-trace-store.ts';

const TRACE_ROOT_DIR = path.resolve(process.cwd(), '.ai-debug', 'agent-traces');
const TRACE_INDEX_FILE = path.join(TRACE_ROOT_DIR, 'index.json');
const TRACE_SESSION_DIR = path.join(TRACE_ROOT_DIR, 'sessions');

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
    traceSessionId: overrides.traceSessionId ?? 'session-1',
    role: overrides.role ?? 'planner',
    iteration: overrides.iteration ?? 0,
    phase: overrides.phase ?? 'planning',
    model: overrides.model ?? 'demo-model',
    startedAt: overrides.startedAt ?? '2026-04-13T12:00:00.000Z',
    finishedAt: overrides.finishedAt ?? '2026-04-13T12:00:02.000Z',
    status: overrides.status ?? 'completed',
    skillIds: overrides.skillIds ?? [],
    toolNames: overrides.toolNames ?? [],
    messages: overrides.messages ?? [
      { role: 'system', content: 'system prompt' },
      { role: 'user', content: '请创建页面' },
    ],
    promptSections: overrides.promptSections ?? [],
    derived: overrides.derived ?? {
      messageCount: 2,
      systemChars: 12,
      userChars: 6,
      assistantChars: 0,
      historyDepth: 0,
      attachmentTextChars: 0,
      skillChars: 0,
      toolCatalogChars: 0,
      promptChars: 18,
      outputChars: 0,
      outputJsonBytes: 0,
      repairTriggered: false,
    },
    ...(overrides.taskSummary ? { taskSummary: overrides.taskSummary } : {}),
    ...(overrides.error ? { error: overrides.error } : {}),
    ...(overrides.durationMs !== undefined ? { durationMs: overrides.durationMs } : {}),
    ...(overrides.firstTokenLatencyMs !== undefined
      ? { firstTokenLatencyMs: overrides.firstTokenLatencyMs }
      : {}),
    ...(overrides.tokensUsed ? { tokensUsed: overrides.tokensUsed } : {}),
    ...(overrides.responseText !== undefined ? { responseText: overrides.responseText } : {}),
    ...(overrides.providerReasoning !== undefined
      ? { providerReasoning: overrides.providerReasoning }
      : {}),
    ...(overrides.providerReasoningUnavailable !== undefined
      ? { providerReasoningUnavailable: overrides.providerReasoningUnavailable }
      : {}),
  };
}

function createScorecard(overrides: Partial<AgentTraceScorecard> = {}): AgentTraceScorecard {
  return {
    summary: {
      totalDurationMs: overrides.summary?.totalDurationMs ?? 0,
      slowestTurnMs: overrides.summary?.slowestTurnMs ?? 0,
      turnCount: overrides.summary?.turnCount ?? 0,
      repairCount: overrides.summary?.repairCount ?? 0,
      toolRetryCount: overrides.summary?.toolRetryCount ?? 0,
      maxPromptChars: overrides.summary?.maxPromptChars ?? 0,
      maxOutputBytes: overrides.summary?.maxOutputBytes ?? 0,
      hasContextBloat: overrides.summary?.hasContextBloat ?? false,
      hasLargeJsonRisk: overrides.summary?.hasLargeJsonRisk ?? false,
      templateCandidate: overrides.summary?.templateCandidate ?? false,
    },
    warnings: overrides.warnings ?? [],
    highRisk: overrides.highRisk ?? false,
    highlights: overrides.highlights ?? [],
  };
}

function createClientEvent(overrides: Partial<AgentTraceClientEvent> = {}): AgentTraceClientEvent {
  return {
    id: overrides.id ?? 'event-1',
    traceSessionId: overrides.traceSessionId ?? 'session-1',
    timestamp: overrides.timestamp ?? '2026-04-13T12:00:03.000Z',
    kind: overrides.kind ?? 'tool_result',
    summary: overrides.summary ?? 'tool failed',
    ...(overrides.turnId ? { turnId: overrides.turnId } : {}),
    ...(overrides.role ? { role: overrides.role } : {}),
    ...(overrides.taskId ? { taskId: overrides.taskId } : {}),
    ...(overrides.payload ? { payload: overrides.payload } : {}),
  };
}

function createDetail(overrides: Partial<AgentTraceSessionDetail> = {}): AgentTraceSessionDetail {
  const scorecard = createScorecard(overrides.scorecard);
  return {
    id: overrides.id ?? 'session-1',
    status: overrides.status ?? 'completed',
    paused: overrides.paused ?? false,
    createdAt: overrides.createdAt ?? '2026-04-13T12:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-04-13T12:00:03.000Z',
    taskSummary: overrides.taskSummary ?? '创建商机管理模块',
    roles: overrides.roles ?? ['planner'],
    breakpointPolicy: overrides.breakpointPolicy ?? 'none',
    turnCount: overrides.turnCount ?? overrides.modelTurns?.length ?? 1,
    repairCount: overrides.repairCount ?? scorecard.summary.repairCount,
    warningCount: overrides.warningCount ?? scorecard.warnings.length,
    highRisk: overrides.highRisk ?? scorecard.highRisk,
    totalDurationMs: overrides.totalDurationMs ?? scorecard.summary.totalDurationMs,
    slowestTurnMs: overrides.slowestTurnMs ?? scorecard.summary.slowestTurnMs,
    maxPromptChars: overrides.maxPromptChars ?? scorecard.summary.maxPromptChars,
    maxOutputBytes: overrides.maxOutputBytes ?? scorecard.summary.maxOutputBytes,
    diagnosis: overrides.diagnosis ?? createDiagnosis(),
    ...(overrides.model ? { model: overrides.model } : {}),
    ...(overrides.initialPrompt ? { initialPrompt: overrides.initialPrompt } : {}),
    modelTurns: overrides.modelTurns ?? [createTurn()],
    clientEvents: overrides.clientEvents ?? [],
    scorecard,
  };
}

async function clearTraceStore(): Promise<void> {
  await fs.rm(TRACE_ROOT_DIR, { recursive: true, force: true });
}

describe('agent trace diagnosis', () => {
  beforeEach(async () => {
    await clearTraceStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('prioritizes failed turn errors and tool failures for failed sessions', () => {
    const diagnosis = buildDiagnosis(
      createDetail({
        status: 'failed',
        modelTurns: [
          createTurn({
            id: 'turn-failed',
            status: 'failed',
            phase: 'tool_observation',
            error: '当前没有可用数据库文档，模型任务无法继续执行。',
          }),
        ],
        clientEvents: [
          createClientEvent({
            summary: '检查可用数据库失败',
            payload: { ok: false, toolName: 'list_database_documents' },
          }),
        ],
        scorecard: createScorecard({
          warnings: [
            {
              code: 'page_api_model_gap',
              severity: 'warn',
              message: 'page/api/model 闭环存在缺口，需要检查 dependsOn 或任务拆分',
              turnId: 'turn-failed',
            },
          ],
          highRisk: true,
        }),
      }),
    );

    expect(diagnosis.level).toBe('critical');
    expect(diagnosis.headline).toBe('工具执行失败');
    expect(diagnosis.reason).toContain('当前没有可用数据库文档');
    expect(diagnosis.recommendedAction).toContain('数据库');
    expect(diagnosis.primaryTurnId).toBe('turn-failed');
    expect(diagnosis.warningCodes).toContain('page_api_model_gap');
  });

  it('returns a paused diagnosis for paused sessions', () => {
    const diagnosis = buildDiagnosis(
      createDetail({
        status: 'paused',
        paused: true,
        scorecard: createScorecard(),
      }),
    );

    expect(diagnosis.level).toBe('warn');
    expect(diagnosis.headline).toBe('已暂停等待继续');
    expect(diagnosis.reason).toContain('等待人工确认');
  });

  it('surfaces active warnings while a session is still running', () => {
    const diagnosis = buildDiagnosis(
      createDetail({
        status: 'running',
        modelTurns: [
          createTurn({
            id: 'turn-running',
            phase: 'planning',
            status: 'completed',
          }),
        ],
        scorecard: createScorecard({
          warnings: [
            {
              code: 'context_bloat',
              severity: 'warn',
              message: '重复上下文过多，存在 prompt 膨胀风险',
              turnId: 'turn-running',
            },
          ],
        }),
      }),
    );

    expect(diagnosis.level).toBe('warn');
    expect(diagnosis.headline).toBe('执行中发现风险');
    expect(diagnosis.reason).toContain('prompt 膨胀风险');
    expect(diagnosis.primaryTurnId).toBe('turn-running');
  });

  it('returns a good diagnosis when a completed session has no warnings', () => {
    const diagnosis = buildDiagnosis(
      createDetail({
        status: 'completed',
        scorecard: createScorecard(),
      }),
    );

    expect(diagnosis.level).toBe('good');
    expect(diagnosis.headline).toBe('执行正常');
    expect(diagnosis.warningCodes).toEqual([]);
  });

  it('uses warning-driven recommendations when only warnings are available', () => {
    const diagnosis = buildDiagnosis(
      createDetail({
        status: 'completed',
        modelTurns: [
          createTurn({
            id: 'turn-warning',
            phase: 'planning',
          }),
        ],
        scorecard: createScorecard({
          warnings: [
            {
              code: 'crud_unsplit',
              severity: 'error',
              message: 'CRUD 未拆分，planner 任务仍然过粗',
              turnId: 'turn-warning',
            },
          ],
          highRisk: true,
        }),
      }),
    );

    expect(diagnosis.level).toBe('critical');
    expect(diagnosis.headline).toBe('已完成，但存在风险');
    expect(diagnosis.reason).toContain('CRUD 未拆分');
    expect(diagnosis.recommendedAction).toContain('CRUD');
    expect(diagnosis.primaryTurnId).toBe('turn-warning');
  });

  it('hydrates legacy traces without diagnosis fields', async () => {
    await fs.mkdir(TRACE_SESSION_DIR, { recursive: true });

    const legacyDetail = {
      id: 'legacy-session',
      status: 'failed',
      paused: false,
      createdAt: '2026-04-13T12:00:00.000Z',
      updatedAt: '2026-04-13T12:00:03.000Z',
      taskSummary: '旧版 trace',
      roles: ['planner'],
      breakpointPolicy: 'none',
      turnCount: 1,
      repairCount: 0,
      warningCount: 1,
      highRisk: true,
      totalDurationMs: 8_000,
      slowestTurnMs: 8_000,
      maxPromptChars: 18_000,
      maxOutputBytes: 0,
      modelTurns: [
        createTurn({
          id: 'legacy-turn',
          traceSessionId: 'legacy-session',
          status: 'failed',
          error: '旧 trace 缺少数据库依赖。',
          durationMs: 8_000,
        }),
      ],
      clientEvents: [],
      scorecard: createScorecard({
        summary: {
          totalDurationMs: 8_000,
          slowestTurnMs: 8_000,
          turnCount: 1,
          repairCount: 0,
          toolRetryCount: 0,
          maxPromptChars: 18_000,
          maxOutputBytes: 0,
          hasContextBloat: false,
          hasLargeJsonRisk: false,
          templateCandidate: false,
        },
        warnings: [
          {
            code: 'page_api_model_gap',
            severity: 'warn',
            message: 'page/api/model 闭环存在缺口，需要检查 dependsOn 或任务拆分',
            turnId: 'legacy-turn',
          },
        ],
        highRisk: true,
        highlights: ['最慢 turn 8000ms'],
      }),
    };

    await fs.writeFile(
      path.join(TRACE_SESSION_DIR, 'legacy-session.json'),
      JSON.stringify(legacyDetail, null, 2),
      'utf8',
    );
    await fs.writeFile(
      TRACE_INDEX_FILE,
      JSON.stringify(
        {
          version: 1,
          sessions: [
            {
              id: 'legacy-session',
              status: 'failed',
              paused: false,
              createdAt: '2026-04-13T12:00:00.000Z',
              updatedAt: '2026-04-13T12:00:03.000Z',
              taskSummary: '旧版 trace',
              roles: ['planner'],
              breakpointPolicy: 'none',
              turnCount: 1,
              repairCount: 0,
              warningCount: 1,
              highRisk: true,
              totalDurationMs: 8_000,
              slowestTurnMs: 8_000,
              maxPromptChars: 18_000,
              maxOutputBytes: 0,
            },
          ],
        },
        null,
        2,
      ),
      'utf8',
    );

    const summaries = await agentTraceStore.listSessions();
    const summary = summaries[0]!;
    const detail = await agentTraceStore.getSession('legacy-session');

    expect(summary.diagnosis.headline).toBeTruthy();
    expect(summary.diagnosis.level).toBe('critical');
    expect(detail?.diagnosis.reason ?? '').toContain('旧 trace 缺少数据库依赖');
  });

  it('persists turnId for grouped client events and keeps legacy traces compatible', async () => {
    const created = await agentTraceStore.createSession({
      initialPrompt: '创建商机模块',
      model: 'demo-model',
    });

    await agentTraceStore.appendClientEvent(created.sessionId, {
      event: {
        kind: 'tool_call',
        turnId: 'turn-planner',
        role: 'planner',
        summary: 'list_files',
        payload: {
          toolName: 'list_files',
          input: {
            docType: 'page',
          },
        },
      },
    });

    const detail = await agentTraceStore.getSession(created.sessionId);

    expect(detail?.clientEvents).toHaveLength(1);
    expect(detail?.clientEvents[0]?.turnId).toBe('turn-planner');
    expect(detail?.clientEvents[0]?.payload?.['toolName']).toBe('list_files');
  });

  it('marks a running session as completed after a successful turn finishes', async () => {
    const created = await agentTraceStore.createSession({
      initialPrompt: '创建订单模块',
      model: 'demo-model',
    });

    await agentTraceStore.startModelTurn(created.sessionId, {
      turnId: 'turn-1',
      request: {
        model: 'demo-model',
        messages: [
          { role: 'system', content: 'system prompt' },
          { role: 'user', content: '请创建订单模块' },
        ],
        trace: {
          traceSessionId: created.sessionId,
          clientCallId: 'call-1',
          turnId: 'turn-1',
          role: 'planner',
          iteration: 0,
          phase: 'planning',
        },
      },
    });

    const detail = await agentTraceStore.finishModelTurn(created.sessionId, {
      turnId: 'turn-1',
      responseText: '<execution_plan>{"summary":"ok","tasks":[]}</execution_plan>',
      durationMs: 18,
    });
    const summaries = await agentTraceStore.listSessions();

    expect(detail.status).toBe('completed');
    expect(detail.modelTurns[0]?.status).toBe('completed');
    expect(summaries.find((session) => session.id === created.sessionId)?.status).toBe('completed');
  });

  it('deletes completed trace sessions and removes stale index entries', async () => {
    const created = await agentTraceStore.createSession({
      initialPrompt: '创建订单模块',
      model: 'demo-model',
    });

    await agentTraceStore.appendClientEvent(created.sessionId, {
      event: {
        kind: 'final_status',
        summary: '执行完成',
        payload: { status: 'completed' },
      },
    });

    const deleteResult = await agentTraceStore.deleteSession(created.sessionId);
    const detail = await agentTraceStore.getSession(created.sessionId);
    const summaries = await agentTraceStore.listSessions();

    expect(deleteResult).toEqual({
      sessionId: created.sessionId,
      deleted: true,
    });
    expect(detail).toBeNull();
    expect(summaries).toEqual([]);
  });

  it('refuses to delete running or paused trace sessions', async () => {
    const created = await agentTraceStore.createSession({
      initialPrompt: '创建订单模块',
      model: 'demo-model',
    });

    await expect(agentTraceStore.deleteSession(created.sessionId)).rejects.toMatchObject({
      status: 409,
      message: '运行中或已暂停的 trace 会话不能删除。',
    });
  });

  it('auto-expires stale running sessions and then allows deletion', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-13T12:00:00.000Z'));

    const created = await agentTraceStore.createSession({
      initialPrompt: '卡住的运行会话',
      model: 'demo-model',
    });

    vi.setSystemTime(new Date('2026-04-13T12:06:00.000Z'));

    const summaries = await agentTraceStore.listSessions();
    const summary = summaries.find((session) => session.id === created.sessionId);
    const detail = await agentTraceStore.getSession(created.sessionId);
    const deleteResult = await agentTraceStore.deleteSession(created.sessionId);

    expect(summary?.status).toBe('failed');
    expect(detail?.status).toBe('failed');
    expect(detail?.clientEvents.at(-1)?.kind).toBe('final_status');
    expect(detail?.clientEvents.at(-1)?.payload?.['reason']).toBe('stale_timeout');
    expect(deleteResult.deleted).toBe(true);
  });

  it('clears history while keeping running and paused sessions', async () => {
    const running = await agentTraceStore.createSession({
      initialPrompt: '运行中的会话',
      model: 'demo-model',
    });
    const paused = await agentTraceStore.createSession({
      initialPrompt: '已暂停的会话',
      model: 'demo-model',
    });
    const completed = await agentTraceStore.createSession({
      initialPrompt: '已完成的会话',
      model: 'demo-model',
    });

    await agentTraceStore.appendClientEvent(paused.sessionId, {
      event: {
        kind: 'pause',
        summary: 'planner 首轮已暂停',
      },
    });
    await agentTraceStore.appendClientEvent(completed.sessionId, {
      event: {
        kind: 'final_status',
        summary: '执行完成',
        payload: { status: 'completed' },
      },
    });

    const result = await agentTraceStore.clearHistory();
    const summaries = await agentTraceStore.listSessions();

    expect(result.deletedCount).toBe(1);
    expect(result.deletedSessionIds).toEqual([completed.sessionId]);
    expect(summaries.map((session) => session.id).sort()).toEqual(
      [paused.sessionId, running.sessionId].sort(),
    );
    expect(
      summaries.every((session) => session.status === 'running' || session.status === 'paused'),
    ).toBe(true);
  });

  it('clears stale active sessions once they are auto-closed', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-04-13T12:00:00.000Z'));

    const running = await agentTraceStore.createSession({
      initialPrompt: '过期运行会话',
      model: 'demo-model',
    });
    const paused = await agentTraceStore.createSession({
      initialPrompt: '过期暂停会话',
      model: 'demo-model',
    });

    await agentTraceStore.appendClientEvent(paused.sessionId, {
      event: {
        kind: 'pause',
        summary: 'planner 首轮已暂停',
      },
    });

    vi.setSystemTime(new Date('2026-04-13T12:06:00.000Z'));

    const result = await agentTraceStore.clearHistory();
    const summaries = await agentTraceStore.listSessions();

    expect(result.deletedSessionIds.sort()).toEqual([paused.sessionId, running.sessionId].sort());
    expect(result.deletedCount).toBe(2);
    expect(summaries).toEqual([]);
  });

  it('prunes missing session files from the index during list reads', async () => {
    await fs.mkdir(TRACE_ROOT_DIR, { recursive: true });
    await fs.writeFile(
      TRACE_INDEX_FILE,
      JSON.stringify(
        {
          version: 1,
          sessions: [
            {
              id: 'stale-session',
              status: 'failed',
              paused: false,
              createdAt: '2026-04-13T12:00:00.000Z',
              updatedAt: '2026-04-13T12:00:03.000Z',
              taskSummary: '脏索引会话',
              roles: ['planner'],
              breakpointPolicy: 'none',
              turnCount: 1,
              repairCount: 0,
              warningCount: 1,
              highRisk: true,
              totalDurationMs: 8_000,
              slowestTurnMs: 8_000,
              maxPromptChars: 18_000,
              maxOutputBytes: 0,
            },
          ],
        },
        null,
        2,
      ),
      'utf8',
    );

    expect(await agentTraceStore.listSessions()).toEqual([]);

    const nextIndex = JSON.parse(await fs.readFile(TRACE_INDEX_FILE, 'utf8')) as {
      sessions: unknown[];
    };
    expect(nextIndex.sessions).toEqual([]);
  });
});
