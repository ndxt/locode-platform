import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  type AgentTraceClientEvent,
  type AgentTraceDiagnosisSummary,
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
const ACTIVE_TRACE_STALE_MS = 5 * 60 * 1000;

interface TraceIndexPayload {
  version: number;
  sessions: AgentTraceSessionSummary[];
}

type HydratableAgentTraceSessionDetail = Omit<AgentTraceSessionDetail, 'diagnosis'> &
  Partial<Pick<AgentTraceSessionDetail, 'diagnosis'>>;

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

type DeleteAgentTraceSessionResult = {
  sessionId: string;
  deleted: boolean;
};

type ClearAgentTraceSessionsResult = {
  deletedSessionIds: string[];
  deletedCount: number;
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

function parsePlanTasks(detail: HydratableAgentTraceSessionDetail): Array<Record<string, unknown>> {
  const planEvent = [...detail.clientEvents]
    .reverse()
    .find(
      (event) =>
        event.kind === 'plan_parsed' && event.payload && Array.isArray(event.payload['tasks']),
    );
  if (!planEvent?.payload) {
    return [];
  }
  return planEvent.payload['tasks'] as Array<Record<string, unknown>>;
}

function hasCrudIntent(detail: HydratableAgentTraceSessionDetail): boolean {
  const source = `${detail.initialPrompt ?? ''}\n${detail.taskSummary}`;
  return /(crud|增删改查|新增|编辑|删除|查询)/i.test(source);
}

function buildWarnings(detail: HydratableAgentTraceSessionDetail): AgentTraceWarning[] {
  const warnings: AgentTraceWarning[] = [];
  const maxSystemTurn = detail.modelTurns.reduce<AgentTraceModelTurn | undefined>(
    (current, turn) => {
      if (!current || turn.derived.systemChars > current.derived.systemChars) {
        return turn;
      }
      return current;
    },
    undefined,
  );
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
      normalizedDuplicateSectionCount(turn.promptSections) >= 2 ||
      (turn.derived.promptChars > 18_000 && turn.derived.historyDepth >= 6),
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
  const hasUnsplittedCrud =
    apiTasks.some((task) => {
      const fileName = typeof task['fileName'] === 'string' ? task['fileName'] : '';
      const purpose = typeof task['purpose'] === 'string' ? task['purpose'] : '';
      return /(crud|manage|增删改查|管理接口)/i.test(`${fileName} ${purpose}`);
    }) ||
    (hasCrudIntent(detail) && apiTasks.length > 0 && apiTasks.length < 4);
  if (hasUnsplittedCrud) {
    warnings.push({
      code: 'crud_unsplit',
      severity: 'error',
      message: 'CRUD 未拆分，planner 任务仍然过粗',
    });
  }

  const hasPageApiGap =
    pageTasks.length > 0 &&
    apiTasks.length > 0 &&
    pageTasks.every((task) => !Array.isArray(task['dependsOn']) || task['dependsOn'].length === 0);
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
  detail: HydratableAgentTraceSessionDetail,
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
  const reasoningMissingTurns = detail.modelTurns.filter(
    (turn) => turn.providerReasoningUnavailable,
  ).length;
  if (reasoningMissingTurns > 0) {
    highlights.push(`${reasoningMissingTurns} 个 turn 无法拿到 provider reasoning`);
  }
  return highlights.slice(0, 4);
}

function buildScorecard(detail: HydratableAgentTraceSessionDetail): AgentTraceScorecard {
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
  const repairCount = detail.clientEvents.filter(
    (event) => event.kind === 'repair_triggered',
  ).length;
  const warnings = buildWarnings(detail);
  const hasContextBloat = warnings.some((warning) => warning.code === 'context_bloat');
  const hasLargeJsonRisk = warnings.some((warning) => warning.code === 'large_specialist_json');
  const templateCandidate = warnings.some(
    (warning) => warning.code === 'template_fast_path_candidate',
  );
  const highRisk =
    warnings.some((warning) => warning.severity === 'error') ||
    warnings.filter((warning) => warning.severity === 'warn').length >= 2 ||
    hasContextBloat ||
    hasLargeJsonRisk;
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

function getWarningSeverityPriority(severity: AgentTraceWarning['severity']): number {
  if (severity === 'error') {
    return 2;
  }
  if (severity === 'warn') {
    return 1;
  }
  return 0;
}

function selectPrimaryWarning(warnings: AgentTraceWarning[]): AgentTraceWarning | undefined {
  return [...warnings].sort(
    (left, right) =>
      getWarningSeverityPriority(right.severity) - getWarningSeverityPriority(left.severity),
  )[0];
}

function getLatestTurn(detail: HydratableAgentTraceSessionDetail): AgentTraceModelTurn | undefined {
  return [...detail.modelTurns]
    .sort((left, right) => left.startedAt.localeCompare(right.startedAt))
    .at(-1);
}

function getLatestFailedTurn(
  detail: HydratableAgentTraceSessionDetail,
): AgentTraceModelTurn | undefined {
  return [...detail.modelTurns]
    .filter((turn) => turn.status === 'failed')
    .sort((left, right) => left.startedAt.localeCompare(right.startedAt))
    .at(-1);
}

function getLatestFailedToolEvent(
  detail: HydratableAgentTraceSessionDetail,
): AgentTraceClientEvent | undefined {
  return [...detail.clientEvents]
    .filter((event) => event.kind === 'tool_result' && event.payload?.['ok'] === false)
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp))
    .at(-1);
}

function resolveTurnStageLabel(turn: Pick<AgentTraceModelTurn, 'phase' | 'role'>): string {
  switch (turn.phase) {
    case 'planning':
      return '规划阶段';
    case 'tool_observation':
      return '工具观察阶段';
    case 'task_execution':
      return '执行阶段';
    case 'repair':
      return '修正阶段';
    default:
      switch (turn.role) {
        case 'planner':
          return '规划阶段';
        case 'page-specialist':
        case 'api-specialist':
        case 'model-specialist':
        case 'cleanup-specialist':
          return '执行阶段';
        default:
          return '当前阶段';
      }
  }
}

function buildFallbackDiagnosis(
  summary: Pick<AgentTraceSessionSummary, 'status' | 'highRisk' | 'warningCount'>,
): AgentTraceDiagnosisSummary {
  if (summary.status === 'failed') {
    return {
      level: 'critical',
      headline: '执行失败',
      reason: '该会话缺少完整诊断详情，请打开会话查看原始 trace。',
      recommendedAction: '进入该会话查看失败 turn 的 prompt、messages 和原始返回。',
      warningCodes: [],
    };
  }
  if (summary.status === 'paused') {
    return {
      level: 'warn',
      headline: '已暂停等待继续',
      reason: '当前会话已暂停，等待人工确认或继续执行。',
      recommendedAction: '检查当前执行计划后继续执行。',
      warningCodes: [],
    };
  }
  if (summary.status === 'running') {
    return {
      level: summary.highRisk || summary.warningCount > 0 ? 'warn' : 'good',
      headline: summary.highRisk || summary.warningCount > 0 ? '执行中发现风险' : '正在执行',
      reason:
        summary.highRisk || summary.warningCount > 0
          ? '当前会话正在运行，但已出现需要关注的告警。'
          : '当前会话正在运行，暂未发现明显风险。',
      recommendedAction: '等待最新 turn 完成，或打开会话查看诊断详情。',
      warningCodes: [],
    };
  }
  if (summary.highRisk || summary.warningCount > 0) {
    return {
      level: summary.highRisk ? 'critical' : 'warn',
      headline: '已完成，但存在风险',
      reason: '当前索引仅保留了摘要，请打开会话查看完整诊断和风险来源。',
      recommendedAction: '进入该会话查看 warning、health 指标和问题 turn。',
      warningCodes: [],
    };
  }
  return {
    level: 'good',
    headline: '执行正常',
    reason: '会话已完成，摘要中未发现明显风险。',
    recommendedAction: '如需深度调试，可继续打开该会话查看原始 trace。',
    warningCodes: [],
  };
}

function resolveDiagnosisAction(
  warningCode: string | undefined,
  failureReason: string | undefined,
  status: AgentTraceSessionStatus,
): string {
  if (failureReason) {
    if (/数据库/u.test(failureReason)) {
      return '先补齐可用数据库文档或明确目标数据库，再重新执行。';
    }
    if (/Tool\s+"[^"]+"/iu.test(failureReason) || /tool/i.test(failureReason)) {
      return '打开问题 turn，检查失败工具的输入与返回，再决定是否重试。';
    }
    if (/json|格式|parse|解析/iu.test(failureReason)) {
      return '先查看原始返回并收紧输出格式约束，再决定是否重试。';
    }
    if (/timeout|超时|latency|延迟/iu.test(failureReason)) {
      return '缩小本轮任务范围或拆分步骤，避免单次执行过重。';
    }
  }

  switch (warningCode) {
    case 'system_prompt_too_long':
      return '缩短 system prompt，减少重复技能和上下文内容后再观察。';
    case 'context_bloat':
      return '减少重复上下文，只保留必要文档和最近几轮关键信息。';
    case 'large_specialist_json':
      return '拆分 specialist 任务，避免单次返回过大的 JSON 文档。';
    case 'repair_chain_too_long':
      return '检查 repair 触发点，收紧输出格式约束后再执行。';
    case 'crud_unsplit':
      return '先把 CRUD 拆成独立接口任务，再让页面任务依赖这些接口。';
    case 'page_api_model_gap':
      return '补齐 page / api / model 的 dependsOn 关系，确保计划闭环。';
    case 'template_fast_path_candidate':
      return '该任务更适合走模板快路径，避免继续堆大 prompt。';
  }

  if (status === 'paused') {
    return '检查 planner 首轮结果后继续执行，必要时先调整需求描述。';
  }
  if (status === 'running') {
    return '继续观察最新 turn，如出现错误优先跳到问题 turn 查看详情。';
  }
  return '先查看问题 turn 的 prompt、messages 和原始返回，再决定是否重试。';
}

export function buildDiagnosis(
  detail: HydratableAgentTraceSessionDetail & { scorecard: AgentTraceScorecard },
): AgentTraceDiagnosisSummary {
  const latestTurn = getLatestTurn(detail);
  const failedTurn = getLatestFailedTurn(detail);
  const failedToolEvent = getLatestFailedToolEvent(detail);
  const primaryWarning = selectPrimaryWarning(detail.scorecard.warnings);
  const warningCodes = detail.scorecard.warnings.map((warning) => warning.code);
  const primaryTurnId = failedTurn?.id ?? primaryWarning?.turnId ?? latestTurn?.id;
  const failureReason =
    failedTurn?.error?.trim() ||
    failedToolEvent?.summary?.trim() ||
    primaryWarning?.message ||
    undefined;

  if (detail.status === 'paused') {
    return {
      level: primaryWarning ? 'warn' : 'warn',
      headline: '已暂停等待继续',
      reason: 'planner 首轮结果已暂停，等待人工确认后继续执行。',
      recommendedAction: resolveDiagnosisAction(primaryWarning?.code, failureReason, detail.status),
      ...(primaryTurnId ? { primaryTurnId } : {}),
      warningCodes,
    };
  }

  if (detail.status === 'running') {
    const hasRisk = detail.scorecard.highRisk || Boolean(primaryWarning);
    return {
      level: hasRisk ? (detail.scorecard.highRisk ? 'critical' : 'warn') : 'good',
      headline: hasRisk ? '执行中发现风险' : '正在执行',
      reason: hasRisk
        ? (primaryWarning?.message ?? '当前会话正在运行，但已出现需要关注的风险点。')
        : '当前会话正在运行，暂未发现明显风险。',
      recommendedAction: resolveDiagnosisAction(primaryWarning?.code, failureReason, detail.status),
      ...(primaryTurnId ? { primaryTurnId } : {}),
      warningCodes,
    };
  }

  if (detail.status === 'failed') {
    return {
      level: 'critical',
      headline: failedToolEvent
        ? '工具执行失败'
        : failedTurn
          ? `${resolveTurnStageLabel(failedTurn)}失败`
          : '执行失败',
      reason: failureReason ?? '本轮执行失败，但没有拿到更具体的错误原因。',
      recommendedAction: resolveDiagnosisAction(primaryWarning?.code, failureReason, detail.status),
      ...(primaryTurnId ? { primaryTurnId } : {}),
      warningCodes,
    };
  }

  if (detail.status === 'cancelled') {
    return {
      level: primaryWarning ? 'warn' : 'good',
      headline: '已取消',
      reason: primaryWarning?.message ?? '当前会话已取消，未继续执行剩余步骤。',
      recommendedAction: resolveDiagnosisAction(primaryWarning?.code, failureReason, detail.status),
      ...(primaryTurnId ? { primaryTurnId } : {}),
      warningCodes,
    };
  }

  if (detail.scorecard.highRisk || primaryWarning) {
    return {
      level:
        detail.scorecard.highRisk || primaryWarning?.severity === 'error' ? 'critical' : 'warn',
      headline: '已完成，但存在风险',
      reason: primaryWarning?.message ?? '本轮已完成，但存在需要复核的风险点。',
      recommendedAction: resolveDiagnosisAction(primaryWarning?.code, failureReason, detail.status),
      ...(primaryTurnId ? { primaryTurnId } : {}),
      warningCodes,
    };
  }

  return {
    level: 'good',
    headline: '执行正常',
    reason: '本轮已完成，未发现明显风险。',
    recommendedAction: '可继续查看健康指标和原始 trace，确认是否还需要优化。',
    ...(primaryTurnId ? { primaryTurnId } : {}),
    warningCodes,
  };
}

function buildSummary(detail: AgentTraceSessionDetail): AgentTraceSessionSummary {
  const roles = Array.from(
    new Set(
      detail.modelTurns
        .map((turn) => turn.role)
        .concat(detail.clientEvents.flatMap((event) => (event.role ? [event.role] : []))),
    ),
  );
  const scorecard = detail.scorecard;
  return {
    id: detail.id,
    status: detail.status,
    paused: detail.status === 'paused',
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
    ...((detail.modelTurns[0]?.model ?? detail.model)
      ? { model: detail.modelTurns[0]?.model ?? detail.model }
      : {}),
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
    diagnosis: detail.diagnosis,
  };
}

function hydrateDetail(detail: HydratableAgentTraceSessionDetail): AgentTraceSessionDetail {
  const nextScorecard = buildScorecard(detail);
  const hydrated = {
    ...detail,
    scorecard: nextScorecard,
    diagnosis: buildDiagnosis({
      ...detail,
      scorecard: nextScorecard,
    }),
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

async function writeIndex(sessions: AgentTraceSessionSummary[]): Promise<void> {
  await writeJsonFile(TRACE_INDEX_FILE, {
    version: TRACE_INDEX_VERSION,
    sessions,
  } satisfies TraceIndexPayload);
}

async function unlinkSessionFileIfExists(sessionId: string): Promise<boolean> {
  try {
    await fs.unlink(getSessionFilePath(sessionId));
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

async function sessionFileExists(sessionId: string): Promise<boolean> {
  try {
    await fs.access(getSessionFilePath(sessionId));
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

async function pruneStaleIndexSessions(index: TraceIndexPayload): Promise<TraceIndexPayload> {
  const existingSessions = (
    await Promise.all(
      index.sessions.map(async (session) =>
        (await sessionFileExists(session.id)) ? session : null,
      ),
    )
  ).filter((session): session is AgentTraceSessionSummary => Boolean(session));

  if (existingSessions.length === index.sessions.length) {
    return index;
  }

  const nextIndex = {
    ...index,
    sessions: existingSessions,
  };
  await writeIndex(nextIndex.sessions);
  return nextIndex;
}

function createTraceStoreError(message: string, status: number): Error & { status: number } {
  const error = new Error(message) as Error & { status: number };
  error.status = status;
  return error;
}

function canDeleteTraceHistorySession(
  session: Pick<AgentTraceSessionSummary, 'status'> | null | undefined,
): boolean {
  return session?.status !== 'running' && session?.status !== 'paused';
}

function isActiveTraceSessionStale(
  session: Pick<AgentTraceSessionSummary, 'status' | 'updatedAt'>,
): boolean {
  if (session.status !== 'running' && session.status !== 'paused') {
    return false;
  }
  return Date.now() - Date.parse(session.updatedAt) > ACTIVE_TRACE_STALE_MS;
}

function getStaleSessionTerminalStatus(status: AgentTraceSessionStatus): AgentTraceSessionStatus {
  return status === 'paused' ? 'cancelled' : 'failed';
}

function getStaleSessionReason(status: AgentTraceSessionStatus): string {
  return status === 'paused'
    ? 'Trace 会话长时间未继续执行，已自动标记为已取消。'
    : 'Trace 会话长时间未更新，已自动标记为失败。';
}

async function expireStaleActiveSessionIfNeeded(
  detail: AgentTraceSessionDetail,
): Promise<AgentTraceSessionDetail> {
  if (!isActiveTraceSessionStale(detail)) {
    return detail;
  }

  const terminalStatus = getStaleSessionTerminalStatus(detail.status);
  const staleReason = getStaleSessionReason(detail.status);
  const finalizedAt = nowIsoString();
  const hasFinalStatus = detail.clientEvents.some((event) => event.kind === 'final_status');
  const nextTurns = detail.modelTurns.map((turn) =>
    turn.status === 'running'
      ? {
          ...turn,
          finishedAt: finalizedAt,
          status: 'failed' as const,
          error: turn.error ?? staleReason,
        }
      : turn,
  );
  const nextClientEvents = hasFinalStatus
    ? detail.clientEvents
    : [
        ...detail.clientEvents,
        {
          id: createId('trace-event'),
          traceSessionId: detail.id,
          timestamp: finalizedAt,
          kind: 'final_status',
          summary: staleReason,
          payload: {
            status: terminalStatus,
            reason: 'stale_timeout',
            autoClosed: true,
          },
        } satisfies AgentTraceClientEvent,
      ];

  const nextDetail = hydrateDetail({
    ...detail,
    status: terminalStatus,
    updatedAt: finalizedAt,
    modelTurns: nextTurns,
    clientEvents: nextClientEvents,
  });
  await writeSession(nextDetail);
  await refreshIndex(nextDetail);
  return nextDetail;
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

  await writeIndex(retainedSessions);

  await Promise.all(
    Array.from(removedSessionIds).map(async (sessionId) => {
      await unlinkSessionFileIfExists(sessionId);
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
  writeQueue = next.then(
    () => undefined,
    () => undefined,
  );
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
  return value === 'running' ||
    value === 'paused' ||
    value === 'completed' ||
    value === 'failed' ||
    value === 'cancelled'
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
        ...(request.event.turnId ? { turnId: request.event.turnId } : {}),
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
              ? (parseSessionStatus(event.payload?.['status']) ?? detail.status)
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
        (event) => event.kind === 'repair_triggered' && event.payload?.['turnId'] === input.turnId,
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
        status: input.error
          ? 'failed'
          : detail.status === 'running'
            ? nextTurns.some((turn) => turn.status === 'running')
              ? 'running'
              : 'completed'
            : detail.status,
        updatedAt: finishedAt,
        modelTurns: nextTurns,
      });
      await writeSession(nextDetail);
      await refreshIndex(nextDetail);
      return nextDetail;
    });
  },

  async deleteSession(sessionId: string): Promise<DeleteAgentTraceSessionResult> {
    return runExclusive(async () => {
      await ensureStore();
      const existingDetail = await readSession(sessionId);
      const detail = existingDetail ? await expireStaleActiveSessionIfNeeded(existingDetail) : null;
      const index = await pruneStaleIndexSessions(await readIndex());
      const indexedSession = index.sessions.find((session) => session.id === sessionId);
      const protectedSession = detail ?? indexedSession;

      if (protectedSession && !canDeleteTraceHistorySession(protectedSession)) {
        throw createTraceStoreError('运行中或已暂停的 trace 会话不能删除。', 409);
      }

      const removedFile = await unlinkSessionFileIfExists(sessionId);
      const nextSessions = index.sessions.filter((session) => session.id !== sessionId);
      const removedFromIndex = nextSessions.length !== index.sessions.length;

      if (removedFromIndex) {
        await writeIndex(nextSessions);
      }

      return {
        sessionId,
        deleted: removedFile || removedFromIndex,
      };
    });
  },

  async clearHistory(): Promise<ClearAgentTraceSessionsResult> {
    return runExclusive(async () => {
      await ensureStore();
      const initialIndex = await pruneStaleIndexSessions(await readIndex());
      for (const session of initialIndex.sessions) {
        if (session.status !== 'running' && session.status !== 'paused') {
          continue;
        }
        const detail = await readSession(session.id);
        if (detail) {
          await expireStaleActiveSessionIfNeeded(detail);
        }
      }
      const index = await pruneStaleIndexSessions(await readIndex());
      const retainedSessions = index.sessions.filter(
        (session) => !canDeleteTraceHistorySession(session),
      );
      const deletedSessionIds = index.sessions
        .filter((session) => canDeleteTraceHistorySession(session))
        .map((session) => session.id);

      await Promise.all(deletedSessionIds.map((sessionId) => unlinkSessionFileIfExists(sessionId)));

      if (retainedSessions.length !== index.sessions.length) {
        await writeIndex(retainedSessions);
      }

      return {
        deletedSessionIds,
        deletedCount: deletedSessionIds.length,
      };
    });
  },

  async listSessions(): Promise<AgentTraceSessionSummary[]> {
    return runExclusive(async () => {
      await ensureStore();
      const index = await pruneStaleIndexSessions(await readIndex());
      const sessions: AgentTraceSessionSummary[] = [];
      for (const session of index.sessions) {
        const detail = await readSession(session.id);
        if (!detail) {
          sessions.push(
            session.diagnosis
              ? session
              : {
                  ...session,
                  diagnosis: buildFallbackDiagnosis(session),
                },
          );
          continue;
        }
        const nextDetail = await expireStaleActiveSessionIfNeeded(detail);
        const hydratedDetail = nextDetail.diagnosis ? nextDetail : hydrateDetail(nextDetail);
        sessions.push(buildSummary(hydratedDetail));
      }
      return sessions.sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    });
  },

  async getSession(sessionId: string): Promise<AgentTraceSessionDetail | null> {
    return runExclusive(async () => {
      await ensureStore();
      const detail = await readSession(sessionId);
      if (!detail) {
        const index = await readIndex();
        const nextSessions = index.sessions.filter((session) => session.id !== sessionId);
        if (nextSessions.length !== index.sessions.length) {
          await writeIndex(nextSessions);
        }
        return null;
      }
      const nextDetail = await expireStaleActiveSessionIfNeeded(detail);
      return hydrateDetail(nextDetail);
    });
  },
};
