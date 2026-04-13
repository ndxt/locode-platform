import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  type AgentTraceClientEvent,
  type AgentTraceModelTurn,
  type AgentTracePromptSection,
  type AgentTraceScorecard,
  type AgentTraceSessionDetail,
  type AgentTraceSessionStatus,
  type AgentTraceSessionSummary,
  type AgentTraceWarning,
  type AppendAgentTraceClientEventRequest,
  type ChatMessageInput,
  type ChatRequest,
  type CreateAgentTraceSessionRequest,
  type RunAttachmentInput,
} from '@shenbi/ai-contracts';

const TRACE_ROOT_DIR = path.resolve(process.cwd(), '.ai-debug', 'agent-traces');
const TRACE_SESSION_DIR = path.join(TRACE_ROOT_DIR, 'sessions');
const TRACE_INDEX_FILE = path.join(TRACE_ROOT_DIR, 'index.json');
const TRACE_INDEX_VERSION = 1;
const MAX_TRACE_SESSIONS = 500;
const TRACE_RETENTION_DAYS = 14;

interface TraceIndexPayload {
  version: number;
  sessions: AgentTraceSessionSummary[];
}

type TraceTurnFinishInput = {
  turnId: string;
  requestId?: string;
  preparedUserMessage?: string;
  responseText?: string;
  providerReasoning?: string;
  providerReasoningUnavailable?: boolean;
  tokensUsed?: {
    input?: number;
    output?: number;
    total?: number;
  };
  durationMs?: number;
  firstTokenLatencyMs?: number;
  error?: string;
};

type TraceTurnStartInput = {
  turnId: string;
  request: ChatRequest;
  startedAt?: string;
};

let writeQueue: Promise<void> = Promise.resolve();

function nowIsoString(): string {
  return new Date().toISOString();
}

function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function trimTaskSummary(value: string | undefined): string {
  const normalized = (value ?? '').replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return '未命名 Agent 调试会话';
  }
  return normalized.length <= 120 ? normalized : `${normalized.slice(0, 117)}...`;
}

function normalizePromptSections(
  sections: AgentTracePromptSection[] | undefined,
): AgentTracePromptSection[] {
  return (sections ?? []).map((section, index) => ({
    ...section,
    id: section.id || `section-${index + 1}`,
    charCount: section.charCount ?? section.content.length,
  }));
}

function normalizeAttachments(
  attachments: RunAttachmentInput[] | undefined,
): Array<Pick<RunAttachmentInput, 'id' | 'kind' | 'name' | 'mimeType' | 'sizeBytes'>> | undefined {
  if (!attachments || attachments.length === 0) {
    return undefined;
  }
  return attachments.map((attachment) => ({
    id: attachment.id,
    kind: attachment.kind,
    name: attachment.name,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
  }));
}

function calculatePromptChars(
  sections: AgentTracePromptSection[],
  messages: ChatMessageInput[],
): number {
  const sectionChars = sections.reduce((sum, section) => sum + section.charCount, 0);
  if (sectionChars > 0) {
    return sectionChars;
  }
  return messages.reduce((sum, message) => sum + message.content.length, 0);
}

function calculateAttachmentTextChars(
  messages: ChatMessageInput[],
  preparedUserMessage: string | undefined,
): number {
  if (!preparedUserMessage) {
    return 0;
  }
  const lastUserMessage = [...messages].reverse().find((message) => message.role === 'user');
  const originalLength = lastUserMessage?.content.length ?? 0;
  return Math.max(0, preparedUserMessage.length - originalLength);
}

function deriveTurnMetrics(
  turn: Pick<
    AgentTraceModelTurn,
    'messages' | 'promptSections' | 'preparedUserMessage' | 'responseText'
  >,
  repairTriggered: boolean,
): AgentTraceModelTurn['derived'] {
  const systemChars = turn.messages
    .filter((message) => message.role === 'system')
    .reduce((sum, message) => sum + message.content.length, 0);
  const userChars = turn.messages
    .filter((message) => message.role === 'user')
    .reduce((sum, message) => sum + message.content.length, 0);
  const assistantChars = turn.messages
    .filter((message) => message.role === 'assistant')
    .reduce((sum, message) => sum + message.content.length, 0);
  const skillChars = turn.promptSections
    .filter((section) => section.kind === 'skill_prompt')
    .reduce((sum, section) => sum + section.charCount, 0);
  const toolCatalogChars = turn.promptSections
    .filter((section) => section.kind === 'tool_catalog')
    .reduce((sum, section) => sum + section.charCount, 0);
  const outputText = turn.responseText ?? '';
  return {
    messageCount: turn.messages.length,
    systemChars,
    userChars,
    assistantChars,
    historyDepth: Math.max(0, turn.messages.length - 2),
    attachmentTextChars: calculateAttachmentTextChars(turn.messages, turn.preparedUserMessage),
    skillChars,
    toolCatalogChars,
    promptChars: calculatePromptChars(turn.promptSections, turn.messages),
    outputChars: outputText.length,
    outputJsonBytes: Buffer.byteLength(outputText, 'utf8'),
    repairTriggered,
  };
}

function emptyScorecard(): AgentTraceScorecard {
  return {
    summary: {
      totalDurationMs: 0,
      slowestTurnMs: 0,
      turnCount: 0,
      repairCount: 0,
      toolRetryCount: 0,
      maxPromptChars: 0,
      maxOutputBytes: 0,
      hasContextBloat: false,
      hasLargeJsonRisk: false,
      templateCandidate: false,
    },
    warnings: [],
    highRisk: false,
    highlights: [],
  };
}

function normalizedDuplicateSectionCount(sections: AgentTracePromptSection[]): number {
  const seen = new Set<string>();
  let duplicates = 0;
  for (const section of sections) {
    const normalized = section.content.replace(/\s+/g, ' ').trim().toLowerCase();
    if (!normalized) {
      continue;
    }
    if (seen.has(normalized)) {
      duplicates += 1;
      continue;
    }
    seen.add(normalized);
  }
  return duplicates;
}

function parsePlanTasks(detail: AgentTraceSessionDetail): Array<Record<string, unknown>> {
  const planEvent = [...detail.clientEvents]
    .reverse()
    .find((event) => event.kind === 'plan_parsed' && event.payload && Array.isArray(event.payload['tasks']));
  if (!planEvent?.payload) {
    return [];
  }
  return planEvent.payload['tasks'] as Array<Record<string, unknown>>;
}

function hasCrudIntent(detail: AgentTraceSessionDetail): boolean {
  const source = `${detail.initialPrompt ?? ''}\n${detail.taskSummary}`;
  return /(crud|增删改查|新增|编辑|删除|查询)/i.test(source);
}

function buildWarnings(detail: AgentTraceSessionDetail): AgentTraceWarning[] {
  const warnings: AgentTraceWarning[] = [];
  const maxSystemTurn = detail.modelTurns.reduce<AgentTraceModelTurn | undefined>((current, turn) => {
    if (!current || turn.derived.systemChars > current.derived.systemChars) {
      return turn;
    }
    return current;
  }, undefined);
  if (maxSystemTurn && maxSystemTurn.derived.systemChars > 6_000) {
    warnings.push({
      code: 'system_prompt_too_long',
      severity: 'warn',
      message: `System prompt 过长（${maxSystemTurn.derived.systemChars} chars）`,
      turnId: maxSystemTurn.id,
      ...(maxSystemTurn.taskId ? { taskId: maxSystemTurn.taskId } : {}),
    });
  }

  const duplicatedTurn = detail.modelTurns.find(
    (turn) =>
      normalizedDuplicateSectionCount(turn.promptSections) >= 2
      || (turn.derived.promptChars > 18_000 && turn.derived.historyDepth >= 6),
  );
  if (duplicatedTurn) {
    warnings.push({
      code: 'context_bloat',
      severity: 'warn',
      message: '重复上下文过多，存在 prompt 膨胀风险',
      turnId: duplicatedTurn.id,
      ...(duplicatedTurn.taskId ? { taskId: duplicatedTurn.taskId } : {}),
    });
  }

  const specialistLargeTurn = detail.modelTurns.find(
    (turn) => turn.role !== 'planner' && turn.derived.outputJsonBytes > 30_000,
  );
  if (specialistLargeTurn) {
    warnings.push({
      code: 'large_specialist_json',
      severity: 'warn',
      message: 'specialist 单次生成 JSON 过大，建议拆分任务或走模板快路径',
      turnId: specialistLargeTurn.id,
      ...(specialistLargeTurn.taskId ? { taskId: specialistLargeTurn.taskId } : {}),
    });
  }

  if (detail.repairCount >= 3) {
    warnings.push({
      code: 'repair_chain_too_long',
      severity: 'warn',
      message: `repair 链偏长（${detail.repairCount} 次），需要检查 prompt 或输出约束`,
    });
  }

  const planTasks = parsePlanTasks(detail);
  const apiTasks = planTasks.filter((task) => task['docType'] === 'api');
  const pageTasks = planTasks.filter((task) => task['docType'] === 'page');
  const modelTasks = planTasks.filter((task) => task['docType'] === 'model');
  const hasUnsplittedCrud = apiTasks.some((task) => {
    const fileName = typeof task['fileName'] === 'string' ? task['fileName'] : '';
    const purpose = typeof task['purpose'] === 'string' ? task['purpose'] : '';
    return /(crud|manage|增删改查|管理接口)/i.test(`${fileName} ${purpose}`);
  }) || (hasCrudIntent(detail) && apiTasks.length > 0 && apiTasks.length < 4);
  if (hasUnsplittedCrud) {
    warnings.push({
      code: 'crud_unsplit',
      severity: 'error',
      message: 'CRUD 未拆分，planner 任务仍然过粗',
    });
  }

  const hasPageApiGap = pageTasks.length > 0
    && apiTasks.length > 0
    && pageTasks.every((task) => !Array.isArray(task['dependsOn']) || task['dependsOn'].length === 0);
  if (hasPageApiGap || (modelTasks.length > 0 && apiTasks.length === 0 && pageTasks.length === 0)) {
    warnings.push({
      code: 'page_api_model_gap',
      severity: 'warn',
      message: 'page/api/model 闭环存在缺口，需要检查 dependsOn 或任务拆分',
    });
  }

  if (hasCrudIntent(detail) && detail.modelTurns.length >= 4 && detail.maxPromptChars >= 10_000) {
    warnings.push({
      code: 'template_fast_path_candidate',
      severity: 'info',
      message: '命中高频业务模式，适合模板快路径而不是继续堆大 prompt',
    });
  }

  return warnings;
}

function buildHighlights(
  detail: AgentTraceSessionDetail,
  scorecard: AgentTraceScorecard,
): string[] {
  const highlights: string[] = [];
  if (scorecard.summary.slowestTurnMs > 0) {
    highlights.push(`最慢 turn ${scorecard.summary.slowestTurnMs}ms`);
  }
  if (scorecard.summary.maxPromptChars > 0) {
    highlights.push(`最大 prompt ${scorecard.summary.maxPromptChars} chars`);
  }
  if (scorecard.summary.maxOutputBytes > 0) {
    highlights.push(`最大输出 ${scorecard.summary.maxOutputBytes} bytes`);
  }
  const reasoningMissingTurns = detail.modelTurns.filter((turn) => turn.providerReasoningUnavailable).length;
  if (reasoningMissingTurns > 0) {
    highlights.push(`${reasoningMissingTurns} 个 turn 无法拿到 provider reasoning`);
  }
  return highlights.slice(0, 4);
}

function buildScorecard(detail: AgentTraceSessionDetail): AgentTraceScorecard {
  if (detail.modelTurns.length === 0 && detail.clientEvents.length === 0) {
    return emptyScorecard();
  }
  const totalDurationMs = detail.modelTurns.reduce((sum, turn) => sum + (turn.durationMs ?? 0), 0);
  const slowestTurnMs = detail.modelTurns.reduce(
    (max, turn) => Math.max(max, turn.durationMs ?? 0),
    0,
  );
  const maxPromptChars = detail.modelTurns.reduce(
    (max, turn) => Math.max(max, turn.derived.promptChars),
    0,
  );
  const maxOutputBytes = detail.modelTurns.reduce(
    (max, turn) => Math.max(max, turn.derived.outputJsonBytes),
    0,
  );
  const toolRetryCount = detail.clientEvents.filter(
    (event) => event.kind === 'tool_result' && event.payload?.['ok'] === false,
  ).length;
  const repairCount = detail.clientEvents.filter((event) => event.kind === 'repair_triggered').length;
  const warnings = buildWarnings(detail);
  const hasContextBloat = warnings.some((warning) => warning.code === 'context_bloat');
  const hasLargeJsonRisk = warnings.some((warning) => warning.code === 'large_specialist_json');
  const templateCandidate = warnings.some((warning) => warning.code === 'template_fast_path_candidate');
  const highRisk = warnings.some((warning) => warning.severity === 'error')
    || warnings.filter((warning) => warning.severity === 'warn').length >= 2
    || hasContextBloat
    || hasLargeJsonRisk;
  const scorecard: AgentTraceScorecard = {
    summary: {
      totalDurationMs,
      slowestTurnMs,
      turnCount: detail.modelTurns.length,
      repairCount,
      toolRetryCount,
      maxPromptChars,
      maxOutputBytes,
      hasContextBloat,
      hasLargeJsonRisk,
      templateCandidate,
    },
    warnings,
    highRisk,
    highlights: [],
  };
  scorecard.highlights = buildHighlights(detail, scorecard);
  return scorecard;
}

function buildSummary(detail: AgentTraceSessionDetail): AgentTraceSessionSummary {
  const roles = Array.from(
    new Set(detail.modelTurns.map((turn) => turn.role).concat(
      detail.clientEvents.flatMap((event) => (event.role ? [event.role] : [])),
    )),
  );
  const scorecard = detail.scorecard;
  return {
    id: detail.id,
    status: detail.status,
    paused: detail.status === 'paused',
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
    ...((detail.modelTurns[0]?.model ?? detail.model) ? { model: detail.modelTurns[0]?.model ?? detail.model } : {}),
    ...(detail.conversationId ? { conversationId: detail.conversationId } : {}),
    taskSummary: detail.taskSummary,
    roles,
    breakpointPolicy: detail.breakpointPolicy,
    turnCount: detail.modelTurns.length,
    repairCount: scorecard.summary.repairCount,
    warningCount: scorecard.warnings.length,
    highRisk: scorecard.highRisk,
    totalDurationMs: scorecard.summary.totalDurationMs,
    slowestTurnMs: scorecard.summary.slowestTurnMs,
    maxPromptChars: scorecard.summary.maxPromptChars,
    maxOutputBytes: scorecard.summary.maxOutputBytes,
  };
}

function hydrateDetail(detail: AgentTraceSessionDetail): AgentTraceSessionDetail {
  const nextScorecard = buildScorecard(detail);
  const hydrated = {
    ...detail,
    scorecard: nextScorecard,
  };
  return {
    ...hydrated,
    ...buildSummary(hydrated),
  };
}

async function ensureStore(): Promise<void> {
  await fs.mkdir(TRACE_SESSION_DIR, { recursive: true });
}

async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const text = await fs.readFile(filePath, 'utf8');
    return JSON.parse(text) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return fallback;
    }
    throw error;
  }
}

async function writeJsonFile(filePath: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(value, null, 2), 'utf8');
}

async function readIndex(): Promise<TraceIndexPayload> {
  return readJsonFile<TraceIndexPayload>(TRACE_INDEX_FILE, {
    version: TRACE_INDEX_VERSION,
    sessions: [],
  });
}

function getSessionFilePath(sessionId: string): string {
  return path.join(TRACE_SESSION_DIR, `${sessionId}.json`);
}

async function readSession(sessionId: string): Promise<AgentTraceSessionDetail | null> {
  return readJsonFile<AgentTraceSessionDetail | null>(getSessionFilePath(sessionId), null);
}

async function writeSession(detail: AgentTraceSessionDetail): Promise<void> {
  await writeJsonFile(getSessionFilePath(detail.id), detail);
}

async function refreshIndex(detail: AgentTraceSessionDetail): Promise<void> {
  const index = await readIndex();
  const nextSessions = index.sessions.filter((session) => session.id !== detail.id);
  nextSessions.push(buildSummary(detail));
  nextSessions.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));

  const cutoff = Date.now() - TRACE_RETENTION_DAYS * 24 * 60 * 60 * 1_000;
  const retainedSessions: AgentTraceSessionSummary[] = [];
  const removedSessionIds = new Set<string>();
  for (let indexNumber = 0; indexNumber < nextSessions.length; indexNumber += 1) {
    const session = nextSessions[indexNumber]!;
    const isExpired = Date.parse(session.updatedAt) < cutoff;
    const exceedsLimit = indexNumber >= MAX_TRACE_SESSIONS;
    if (isExpired || exceedsLimit) {
      removedSessionIds.add(session.id);
      continue;
    }
    retainedSessions.push(session);
  }

  await writeJsonFile(TRACE_INDEX_FILE, {
    version: TRACE_INDEX_VERSION,
    sessions: retainedSessions,
  } satisfies TraceIndexPayload);

  await Promise.all(
    Array.from(removedSessionIds).map(async (sessionId) => {
      try {
        await fs.unlink(getSessionFilePath(sessionId));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw error;
        }
      }
    }),
  );
}

async function runExclusive<T>(work: () => Promise<T>): Promise<T> {
  let result!: T;
  let error: unknown;
  const next = writeQueue.then(async () => {
    try {
      result = await work();
    } catch (workError) {
      error = workError;
    }
  });
  writeQueue = next.then(() => undefined, () => undefined);
  await next;
  if (error !== undefined) {
    throw error;
  }
  return result;
}

function createInitialSessionDetail(
  sessionId: string,
  request: CreateAgentTraceSessionRequest,
): AgentTraceSessionDetail {
  const timestamp = nowIsoString();
  const attachments = request.attachments;
  return hydrateDetail({
    id: sessionId,
    status: 'running',
    paused: false,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...(request.model ? { model: request.model } : {}),
    ...(request.conversationId ? { conversationId: request.conversationId } : {}),
    taskSummary: trimTaskSummary(request.taskSummary ?? request.initialPrompt),
    roles: [],
    breakpointPolicy: request.breakpointPolicy ?? 'none',
    turnCount: 0,
    repairCount: 0,
    warningCount: 0,
    highRisk: false,
    totalDurationMs: 0,
    slowestTurnMs: 0,
    maxPromptChars: 0,
    maxOutputBytes: 0,
    ...(request.initialPrompt ? { initialPrompt: request.initialPrompt } : {}),
    ...(attachments ? { attachments } : {}),
    modelTurns: [],
    clientEvents: [],
    scorecard: emptyScorecard(),
  });
}

function parseSessionStatus(value: unknown): AgentTraceSessionStatus | undefined {
  return value === 'running'
    || value === 'paused'
    || value === 'completed'
    || value === 'failed'
    || value === 'cancelled'
    ? value
    : undefined;
}

function extractPromptSections(request: ChatRequest): AgentTracePromptSection[] {
  return normalizePromptSections(request.trace?.promptSections);
}

export const agentTraceStore = {
  async createSession(
    request: CreateAgentTraceSessionRequest,
  ): Promise<{ sessionId: string; session: AgentTraceSessionSummary }> {
    return runExclusive(async () => {
      await ensureStore();
      const sessionId = createId('trace');
      const detail = createInitialSessionDetail(sessionId, request);
      await writeSession(detail);
      await refreshIndex(detail);
      return {
        sessionId,
        session: buildSummary(detail),
      };
    });
  },

  async appendClientEvent(
    sessionId: string,
    request: AppendAgentTraceClientEventRequest,
  ): Promise<AgentTraceSessionDetail> {
    return runExclusive(async () => {
      await ensureStore();
      const detail = await readSession(sessionId);
      if (!detail) {
        throw new Error(`Trace session not found: ${sessionId}`);
      }

      const event: AgentTraceClientEvent = {
        id: createId('trace-event'),
        traceSessionId: sessionId,
        timestamp: request.event.timestamp ?? nowIsoString(),
        kind: request.event.kind,
        ...(request.event.role ? { role: request.event.role } : {}),
        ...(request.event.taskId ? { taskId: request.event.taskId } : {}),
        summary: request.event.summary,
        ...(request.event.payload ? { payload: request.event.payload } : {}),
      };

      const nextStatus =
        event.kind === 'pause'
          ? 'paused'
          : event.kind === 'resume'
            ? 'running'
            : event.kind === 'final_status'
              ? parseSessionStatus(event.payload?.['status']) ?? detail.status
              : detail.status;

      const nextDetail = hydrateDetail({
        ...detail,
        status: nextStatus,
        updatedAt: event.timestamp,
        clientEvents: [...detail.clientEvents, event],
      });
      await writeSession(nextDetail);
      await refreshIndex(nextDetail);
      return nextDetail;
    });
  },

  async startModelTurn(
    sessionId: string,
    input: TraceTurnStartInput,
  ): Promise<AgentTraceSessionDetail> {
    return runExclusive(async () => {
      await ensureStore();
      const detail = await readSession(sessionId);
      if (!detail) {
        throw new Error(`Trace session not found: ${sessionId}`);
      }
      const trace = input.request.trace;
      const startedAt = input.startedAt ?? nowIsoString();
      const role = trace?.role ?? 'planner';
      const taskId = trace?.taskId;
      const promptSections = extractPromptSections(input.request);
      const attachments = normalizeAttachments(input.request.attachments);
      const nextTurn: AgentTraceModelTurn = {
        id: input.turnId,
        traceSessionId: sessionId,
        ...(trace?.clientCallId ? { clientCallId: trace.clientCallId } : {}),
        role,
        ...(taskId ? { taskId } : {}),
        iteration: trace?.iteration ?? 0,
        ...(trace?.phase ? { phase: trace.phase } : {}),
        model: input.request.model,
        startedAt,
        status: 'running',
        ...(trace?.taskSummary ? { taskSummary: trace.taskSummary } : {}),
        skillIds: [...(trace?.skillIds ?? [])],
        toolNames: [...(trace?.toolNames ?? [])],
        ...(trace?.breakpointPolicy ? { breakpointPolicy: trace.breakpointPolicy } : {}),
        messages: input.request.messages.map((message) => ({ ...message })),
        promptSections,
        ...(attachments ? { attachments } : {}),
        derived: deriveTurnMetrics(
          {
            messages: input.request.messages,
            promptSections,
          },
          false,
        ),
      };

      const nextTurns = detail.modelTurns.filter((turn) => turn.id !== input.turnId);
      nextTurns.push(nextTurn);
      const nextDetail = hydrateDetail({
        ...detail,
        status: 'running',
        updatedAt: startedAt,
        modelTurns: nextTurns.sort((left, right) => left.startedAt.localeCompare(right.startedAt)),
      });
      await writeSession(nextDetail);
      await refreshIndex(nextDetail);
      return nextDetail;
    });
  },

  async finishModelTurn(
    sessionId: string,
    input: TraceTurnFinishInput,
  ): Promise<AgentTraceSessionDetail> {
    return runExclusive(async () => {
      await ensureStore();
      const detail = await readSession(sessionId);
      if (!detail) {
        throw new Error(`Trace session not found: ${sessionId}`);
      }
      const finishedAt = nowIsoString();
      const repairTriggered = detail.clientEvents.some(
        (event) =>
          event.kind === 'repair_triggered'
          && event.payload?.['turnId'] === input.turnId,
      );
      const nextTurns = detail.modelTurns.map((turn) => {
        if (turn.id !== input.turnId) {
          return turn;
        }
        const nextTurn: AgentTraceModelTurn = {
          ...turn,
          ...(input.requestId ? { requestId: input.requestId } : {}),
          ...(input.preparedUserMessage ? { preparedUserMessage: input.preparedUserMessage } : {}),
          ...(input.responseText !== undefined ? { responseText: input.responseText } : {}),
          ...(input.providerReasoning !== undefined
            ? { providerReasoning: input.providerReasoning }
            : {}),
          ...(input.providerReasoningUnavailable !== undefined
            ? { providerReasoningUnavailable: input.providerReasoningUnavailable }
            : {}),
          ...(input.tokensUsed ? { tokensUsed: input.tokensUsed } : {}),
          ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
          ...(input.firstTokenLatencyMs !== undefined
            ? { firstTokenLatencyMs: input.firstTokenLatencyMs }
            : {}),
          ...(input.error ? { error: input.error } : {}),
          finishedAt,
          status: input.error ? 'failed' : 'completed',
        };
        return {
          ...nextTurn,
          derived: deriveTurnMetrics(nextTurn, repairTriggered),
        };
      });

      const nextDetail = hydrateDetail({
        ...detail,
        status: input.error && detail.status === 'running' ? 'failed' : detail.status,
        updatedAt: finishedAt,
        modelTurns: nextTurns,
      });
      await writeSession(nextDetail);
      await refreshIndex(nextDetail);
      return nextDetail;
    });
  },

  async listSessions(): Promise<AgentTraceSessionSummary[]> {
    await ensureStore();
    const index = await readIndex();
    return [...index.sessions].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  },

  async getSession(sessionId: string): Promise<AgentTraceSessionDetail | null> {
    await ensureStore();
    const detail = await readSession(sessionId);
    return detail ? hydrateDetail(detail) : null;
  },
};
