import React, { type ChangeEvent } from 'react';
import { BrushCleaning, LoaderCircle, Sparkles } from 'lucide-react';
import {
  type ChatAttachmentRef,
  createPendingAttachment,
  materializeAttachmentRefs,
  materializePendingAttachments,
  type PendingAttachment,
} from '@shenbi/editor-plugin-ai-chat';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  getPluginStorageAccess,
  type PluginContext,
  type PluginPersistenceService,
} from '@shenbi/editor-plugin-api';
import type { RunAttachmentInput } from '@shenbi/ai-contracts';
import type { AgentChatClient } from '../agent/agent-loop';
import type {
  AgentDatabaseSelectionResult,
  AgentDisplayMessage,
  AgentExecutionTask,
  AgentPlanTarget,
  AgentRuntimeRole,
  AgentStatusLogMessage,
  AgentTurnActivityEntry,
  AgentTurnActivityStatus,
  AgentWorkerRole,
  AgentSummaryChangeKind,
  AgentSummaryDocType,
  AgentSummaryFileChange,
  AgentTurnStatus,
} from '../agent/types';
import { useAgentModels } from '../hooks/useAgentModels';
import { useAgentRunner } from '../hooks/useAgentRunner';
import { useAgentSession } from '../hooks/useAgentSession';
import { appendAgentTraceClientEvent } from '../trace/api';
import { useAgentTraceClientState } from '../trace/client-state';
import { AgentComposer } from './AgentComposer';
import { AgentMessageList } from './AgentMessageList';
import { ModelSelector } from './ModelSelector';

export interface AgentPanelProps {
  pluginContext?: PluginContext;
  client?: AgentChatClient;
}

const DEBUG_LOG_NAMESPACE = 'ai-chat-agent';
const DEBUG_LOG_KEY_PREFIX = 'debug-log:';
const DEBUG_LOG_LOCAL_ENDPOINT = '/__shenbi_ai_agent_debug_log';

interface AgentTurnDebugLog {
  version: 2;
  name: string;
  createdAt: string;
  prompt: string;
  model: string;
  thinkingEnabled: boolean;
  history: AgentDisplayMessage[];
  events: Array<{ timestamp: string; event: string; detail: Record<string, unknown> }>;
  result: {
    status: AgentTurnStatus;
    stageLabel: string;
    assistantContent: string;
    changedFiles: AgentSummaryFileChange[];
  };
}

type ConfirmationResolver =
  | {
    requestType: 'execution_plan' | 'delete_shadow_docs';
    resolve: (outcome: 'confirmed' | 'cancelled') => void;
  }
  | {
    requestType: 'database_selection';
    resolve: (result: AgentDatabaseSelectionResult) => void;
  };

function createStatusLogMessage(
  content: string,
  level: AgentStatusLogMessage['level'] = 'info',
): Omit<AgentStatusLogMessage, 'id' | 'timestamp'> {
  return {
    kind: 'status_log',
    level,
    content,
  };
}

function createTurnLocalId(): string {
  return `turn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function describeAgentRole(role: AgentRuntimeRole): string {
  switch (role) {
    case 'planner':
      return '规划专家';
    case 'page-specialist':
      return '页面专家';
    case 'api-specialist':
      return '接口专家';
    case 'model-specialist':
      return '模型专家';
    case 'cleanup-specialist':
      return '清理专家';
  }
}

function createActorKey(agentRole: AgentRuntimeRole, taskId?: string): string {
  return `${agentRole}:${taskId ?? 'session'}`;
}

function describeStatus(statusText: string | null, isRunning: boolean): string | null {
  if (!statusText) {
    return null;
  }
  if (!isRunning) {
    return statusText;
  }
  return `正在执行：${statusText}`;
}

function describeInitialTurnWaitingStatus(prompt: string, attachmentCount: number): string {
  if (attachmentCount > 0) {
    return prompt ? '正在分析需求与附件内容，请稍候。' : '正在分析附件内容，请稍候。';
  }
  return prompt ? '正在理解需求，请稍候。' : '正在准备处理本轮请求，请稍候。';
}

function describeMessageAutoScrollSignature(message: AgentDisplayMessage | undefined): string {
  if (!message) {
    return 'none';
  }

  switch (message.kind) {
    case 'user_text':
    case 'assistant_text':
      return `${message.kind}:${message.id}:${message.content}`;
    case 'thought_trace':
      return `${message.kind}:${message.id}:${message.phase}:${message.summary}:${message.content}`;
    case 'turn_activity': {
      const lastEntry = message.entries[message.entries.length - 1];
      return [
        message.kind,
        message.id,
        message.status,
        message.summary,
        message.entries.length,
        lastEntry?.label ?? '',
        lastEntry?.detail ?? '',
        lastEntry?.status ?? '',
      ].join(':');
    }
    case 'status_log':
      return `${message.kind}:${message.id}:${message.level}:${message.content}`;
    case 'turn_summary':
      return `${message.kind}:${message.id}:${message.summary.status}:${message.summary.outcome}`;
    case 'confirmation_request':
      return [
        message.kind,
        message.id,
        message.state,
        message.description,
        message.targets.length,
        message.resultMessage ?? '',
      ].join(':');
  }

  return 'unknown';
}

function describeStage(toolNameOrStatus: string, agentRole: AgentRuntimeRole): string {
  if (toolNameOrStatus === 'Planning request') {
    return '梳理需求与现状';
  }
  if (toolNameOrStatus.startsWith('Continuing planning after inspection')) {
    return '继续查看当前文档';
  }
  if (toolNameOrStatus === 'Starting specialist task') {
    return `${describeAgentRole(agentRole)}开始执行`;
  }
  if (toolNameOrStatus.startsWith('Continuing specialist task')) {
    return `${describeAgentRole(agentRole)}继续执行`;
  }

  switch (toolNameOrStatus) {
    case 'Preparing execution plan':
      return '整理执行计划';
    case 'Repairing execution plan':
      return '修正执行计划';
    case 'Repairing specialist response':
      return `${describeAgentRole(agentRole)}修正执行响应`;
    case 'Waiting for execution confirmation':
      return '等待确认执行';
    case 'Executing approved plan':
      return '执行已确认计划';
    case 'list_files':
      return '检查已有文档';
    case 'read_json':
      return '读取已有文档';
    case 'list_database_documents':
      return '检查可用数据库';
    case 'read_database_document':
      return '读取目标数据库';
    case 'create_json_file':
      return '创建文档';
    case 'delete_json_file':
      return '删除文档';
    case 'patch_json':
    case 'modify_json':
    case 'replace_json':
    case 'replace_database_document':
    case 'modify_database_document':
      return '更新文档';
    default:
      return '处理中';
  }
}

function describeToolAction(toolName: string, agentRole: AgentRuntimeRole): string {
  const roleText = describeAgentRole(agentRole);
  switch (toolName) {
    case 'list_files':
      return `${roleText}正在查看当前已有文档`;
    case 'read_json':
      return `${roleText}正在读取已有文档内容`;
    case 'list_database_documents':
      return `${roleText}正在查看可用数据库`;
    case 'read_database_document':
      return `${roleText}正在读取目标数据库`;
    case 'create_json_file':
      return `${roleText}正在创建计划中的文档`;
    case 'delete_json_file':
      return `${roleText}正在删除计划中的文档`;
    case 'patch_json':
    case 'modify_json':
    case 'replace_json':
    case 'replace_database_document':
    case 'modify_database_document':
      return `${roleText}正在更新计划中的文档`;
    default:
      return `${roleText}正在执行计划中的变更`;
  }
}

function describeStatusEntry(
  message: string,
  agentRole: AgentRuntimeRole,
): { label: string; detail: string } | null {
  switch (message) {
    case 'Preparing execution plan':
      return {
        label: '整理执行计划',
        detail: '正在整理本轮要执行的文档变更计划。',
      };
    case 'Repairing execution plan':
      return {
        label: '修正执行计划',
        detail: '上一次执行计划格式不合法，正在自动修正后重试。',
      };
    case 'Waiting for execution confirmation':
      return {
        label: '等待确认',
        detail: '已生成执行计划，等待你确认后继续。',
      };
    case 'Executing approved plan':
      return {
        label: '开始执行',
        detail: '已确认，正在执行本轮正式文档与数据库变更。',
      };
    case 'Starting specialist task':
      return {
        label: `${describeAgentRole(agentRole)}开始执行`,
        detail: '已接收任务简报，正在结合当前工作区状态执行。',
      };
    case 'Repairing specialist response':
      return {
        label: `${describeAgentRole(agentRole)}修正执行响应`,
        detail: '刚才的执行响应不符合约束，正在自动修正后重试。',
      };
    default:
      return null;
  }
}

function describeToolResult(
  toolName: string,
  ok: boolean,
  summary: string,
  output: unknown,
): string {
  if (!ok) {
    return `执行未完成：${summary}`;
  }
  switch (toolName) {
    case 'list_files':
      return Array.isArray((output as { files?: unknown }).files)
        ? `已检查当前文档，找到 ${(output as { files: unknown[] }).files.length} 个可用文档。`
        : '已检查当前文档。';
    case 'read_json':
      return typeof (output as { file?: { name?: unknown } }).file?.name === 'string'
        ? `已读取 ${(output as { file: { name: string } }).file.name}。`
        : '已读取当前文档内容。';
    case 'list_database_documents':
      return Array.isArray((output as { files?: unknown }).files)
        ? `已检查可用数据库，找到 ${(output as { files: unknown[] }).files.length} 个候选。`
        : '已检查可用数据库。';
    case 'read_database_document':
      return typeof (output as { file?: { name?: unknown } }).file?.name === 'string'
        ? `已读取数据库 ${(output as { file: { name: string } }).file.name}。`
        : '已读取目标数据库。';
    case 'create_json_file':
      return typeof (output as { file?: { name?: unknown } }).file?.name === 'string'
        ? `已创建 ${(output as { file: { name: string } }).file.name}。`
        : '已创建文档。';
    case 'delete_json_file':
      return Array.isArray((output as { files?: unknown }).files)
        ? `已删除 ${(output as { files: Array<{ name?: string }> }).files
            .map((file) => file.name)
            .filter(Boolean)
            .join('、')}。`
        : '已删除文档。';
    case 'patch_json': {
      const fileName =
        typeof (output as { file?: { name?: unknown } }).file?.name === 'string'
          ? (output as { file: { name: string } }).file.name
          : '当前文档';
      const changeSummary =
        typeof (output as { changeSummary?: unknown }).changeSummary === 'string'
          ? (output as { changeSummary: string }).changeSummary
          : '';
      return changeSummary
        ? `已局部更新 ${fileName}（${changeSummary}）。`
        : `已局部更新 ${fileName}。`;
    }
    case 'modify_json':
    case 'replace_json':
    case 'replace_database_document':
    case 'modify_database_document':
      return typeof (output as { file?: { name?: unknown } }).file?.name === 'string'
        ? `已更新 ${(output as { file: { name: string } }).file.name}。`
        : '已更新文档。';
    default:
      return '已完成计划中的步骤。';
  }
}

function summarizeActivity(
  status: AgentTurnActivityStatus,
  entries: AgentTurnActivityEntry[],
  changedFiles: AgentSummaryFileChange[],
  latestStage: string,
): string {
  const completedToolEntries = entries.filter(
    (entry) => entry.kind === 'tool' && entry.status === 'completed',
  );
  const completedSteps = entries.filter(
    (entry) => entry.kind === 'tool' && entry.status === 'completed',
  ).length;
  const failedSteps = entries.filter((entry) => entry.status === 'failed').length;
  const changedCount = changedFiles.length;
  const readCount = entries.filter(
    (entry) =>
      entry.kind === 'tool' && entry.status === 'completed' && entry.label === '读取已有文档',
  ).length;
  const listCount = entries.filter(
    (entry) =>
      entry.kind === 'tool' && entry.status === 'completed' && entry.label === '检查已有文档',
  ).length;
  const waitingSummary =
    readCount > 0
      ? `已读取 ${readCount} 个文档，等待确认`
      : listCount > 0
        ? listCount === 1
          ? '已完成文档检查，等待确认'
          : `已完成 ${listCount} 次文档检查，等待确认`
        : '等待确认';

  if (status === 'running') {
    return completedSteps > 0 ? `${latestStage} · 已完成 ${completedSteps} 个动作` : latestStage;
  }
  if (status === 'waiting') {
    return waitingSummary;
  }
  if (status === 'failed') {
    return failedSteps > 0 ? `执行失败 · ${failedSteps} 个动作未完成` : '执行失败';
  }
  if (status === 'cancelled') {
    return changedCount > 0 ? `已取消 · 已变更 ${changedCount} 个文档` : '已取消，未执行变更';
  }
  if (status === 'completed' && completedToolEntries.length === 1) {
    return completedToolEntries[0]?.detail ?? '已完成 1 个动作';
  }
  return changedCount > 0
    ? `已完成 ${completedSteps} 个动作 · 变更 ${changedCount} 个文档`
    : `已完成 ${completedSteps} 个动作`;
}

function resolveFinalActivityStatus(
  turnStatus: AgentTurnStatus,
  currentStatus: AgentTurnActivityStatus | undefined,
  entries: AgentTurnActivityEntry[],
): AgentTurnActivityStatus {
  const hasFailedEntry = entries.some((entry) => entry.status === 'failed');
  const hasRunningEntry = entries.some((entry) => entry.status === 'running');

  if (turnStatus === 'failed') {
    if (currentStatus === 'failed' || hasFailedEntry) {
      return 'failed';
    }
    if (currentStatus === 'cancelled') {
      return 'cancelled';
    }
    return 'completed';
  }

  if (turnStatus === 'cancelled') {
    if (currentStatus === 'failed' || hasFailedEntry) {
      return 'failed';
    }
    if (currentStatus === 'completed' && !hasRunningEntry) {
      return 'completed';
    }
    return 'cancelled';
  }

  if (currentStatus === 'failed' || hasFailedEntry) {
    return 'failed';
  }

  return 'completed';
}

function shouldExpandActivity(
  status: AgentTurnActivityStatus,
  entries: AgentTurnActivityEntry[],
): boolean {
  if (status === 'failed') {
    return true;
  }
  return entries.some((entry) => entry.status === 'failed');
}

function inferDocType(name: string, docType?: unknown): AgentSummaryDocType {
  if (docType === 'page' || docType === 'api' || docType === 'model') {
    return docType;
  }
  if (name.endsWith('.page.json')) {
    return 'page';
  }
  if (name.endsWith('.api.json')) {
    return 'api';
  }
  return 'unknown';
}

function extractChangedFiles(toolName: string, output: unknown): AgentSummaryFileChange[] {
  const change: AgentSummaryChangeKind | null =
    toolName === 'create_json_file'
      ? 'created'
      : toolName === 'delete_json_file'
        ? 'deleted'
        : toolName === 'modify_json'
            || toolName === 'replace_json'
            || toolName === 'patch_json'
            || toolName === 'replace_database_document'
            || toolName === 'modify_database_document'
          ? 'modified'
          : null;
  if (!change || !output || typeof output !== 'object') {
    return [];
  }
  if (toolName === 'delete_json_file' && (output as { cancelled?: unknown }).cancelled === true) {
    return [];
  }
  const candidates = [
    ...((output as { file?: unknown }).file !== undefined
      ? [(output as { file?: unknown }).file]
      : []),
    ...(Array.isArray((output as { files?: unknown }).files)
      ? (output as { files: unknown[] }).files
      : []),
  ];

  return candidates.flatMap((file) => {
    if (!file || typeof file !== 'object') {
      return [];
    }
    const fileId =
      typeof (file as { fileId?: unknown }).fileId === 'string'
        ? (file as { fileId: string }).fileId
        : '';
    const name =
      typeof (file as { name?: unknown }).name === 'string' ? (file as { name: string }).name : '';
    const detail =
      toolName === 'patch_json' &&
      typeof (output as { changeSummary?: unknown }).changeSummary === 'string'
        ? (output as { changeSummary: string }).changeSummary
        : undefined;
    if (!fileId || !name) {
      return [];
    }
    return [
      {
        fileId,
        name,
        docType: inferDocType(name, (file as { docType?: unknown }).docType),
        change,
        ...(detail ? { detail } : {}),
      },
    ];
  });
}

function mergeChangedFile(
  previous: Map<string, AgentSummaryFileChange>,
  next: AgentSummaryFileChange,
): Map<string, AgentSummaryFileChange> {
  const key = next.fileId;
  const current = previous.get(key);
  const merged = new Map(previous);
  if (!current) {
    merged.set(key, next);
    return merged;
  }
  merged.set(key, {
    ...current,
    ...next,
    ...((next.detail ?? current.detail) ? { detail: next.detail ?? current.detail } : {}),
    change:
      next.change === 'deleted'
        ? 'deleted'
        : current.change === 'created'
          ? 'created'
          : next.change,
  });
  return merged;
}

function summarizeChangedFiles(changedFiles: AgentSummaryFileChange[]): string {
  const typeCount = changedFiles.reduce<Record<string, number>>((acc, file) => {
    acc[file.docType] = (acc[file.docType] ?? 0) + 1;
    return acc;
  }, {});
  const pieces = [
    typeCount.page ? `${typeCount.page} 个页面文档` : null,
    typeCount.api ? `${typeCount.api} 个接口文档` : null,
    typeCount.model ? `${typeCount.model} 个模型文档` : null,
  ].filter(Boolean);
  return pieces.length > 0 ? pieces.join('、') : `${changedFiles.length} 个文档`;
}

function summarizeChangeAction(
  changedFiles: AgentSummaryFileChange[],
  change: AgentSummaryChangeKind,
): string | null {
  const matched = changedFiles.filter((file) => file.change === change);
  if (matched.length === 0) {
    return null;
  }
  const action = change === 'created' ? '创建' : change === 'modified' ? '更新' : '删除';
  return `${action} ${summarizeChangedFiles(matched)}`;
}

function summarizeChangeActions(changedFiles: AgentSummaryFileChange[]): string {
  const pieces = [
    summarizeChangeAction(changedFiles, 'created'),
    summarizeChangeAction(changedFiles, 'modified'),
    summarizeChangeAction(changedFiles, 'deleted'),
  ].filter((value): value is string => Boolean(value));
  return pieces.length > 0 ? pieces.join('，并') : `${changedFiles.length} 个文档变更`;
}

function buildNextSuggestions(prompt: string, changedFiles: AgentSummaryFileChange[]): string[] {
  const allDeleted =
    changedFiles.length > 0 && changedFiles.every((file) => file.change === 'deleted');
  if (allDeleted) {
    return [
      '如果还需要重新生成其中部分文档，可以继续说明要保留的页面、接口或模型。',
      '你可以继续在当前会话补充新的业务需求。',
    ];
  }

  const suggestions: string[] = [];
  const hasPage = changedFiles.some((file) => file.docType === 'page');
  const hasApi = changedFiles.some((file) => file.docType === 'api');
  const hasModel = changedFiles.some((file) => file.docType === 'model');
  const normalizedPrompt = prompt.toLowerCase();

  if (hasPage && !normalizedPrompt.includes('详情')) {
    suggestions.push('可以继续补详情页或表单页。');
  }
  if (hasApi && !normalizedPrompt.includes('权限')) {
    suggestions.push('可以继续补权限规则或按钮显隐。');
  }
  if (hasModel && !normalizedPrompt.includes('字段')) {
    suggestions.push('可以继续补字段校验、状态字典或索引。');
  }
  if (/审批|流程|submit|approve|reject/i.test(prompt)) {
    suggestions.push('可以继续补审批历史、审批条件或流程节点。');
  }
  if (/页面|列表|详情|表单/i.test(prompt)) {
    suggestions.push('可以继续补页面交互、动作按钮或跳转关系。');
  }
  if (suggestions.length < 3) {
    suggestions.push('你可以继续在当前会话补充字段、权限或流程要求。');
  }
  return Array.from(new Set(suggestions)).slice(0, 4);
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function padTimestampPart(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

function createDebugLogName(timestamp: number): string {
  const date = new Date(timestamp);
  return (
    [
      'ai-agent-turn',
      `${date.getFullYear()}${padTimestampPart(date.getMonth() + 1)}${padTimestampPart(date.getDate())}`,
      `${padTimestampPart(date.getHours())}${padTimestampPart(date.getMinutes())}${padTimestampPart(date.getSeconds())}${padTimestampPart(date.getMilliseconds(), 3)}`,
      Math.random().toString(36).slice(2, 8),
    ].join('-') + '.json'
  );
}

async function persistDebugLog(
  persistence: PluginPersistenceService | undefined,
  log: AgentTurnDebugLog,
): Promise<void> {
  if (persistence) {
    await persistence.setJSON(DEBUG_LOG_NAMESPACE, `${DEBUG_LOG_KEY_PREFIX}${log.name}`, log);
  }
  await persistDebugLogToLocalDisk(log);
}

async function persistDebugLogToLocalDisk(log: AgentTurnDebugLog): Promise<void> {
  if (typeof fetch !== 'function') {
    return;
  }
  try {
    await fetch(DEBUG_LOG_LOCAL_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: log.name, log }),
    });
  } catch {
    // The dev-only Vite endpoint is unavailable in production and most tests.
  }
}

function formatDebugLogReference(debugLogName: string): string {
  return `调试日志：${debugLogName}`;
}

function dedupePlanTargets(targets: AgentPlanTarget[]): AgentPlanTarget[] {
  const map = new Map<string, AgentPlanTarget>();
  for (const target of targets) {
    const key = `${target.change}:${target.name}`;
    if (!map.has(key)) {
      map.set(key, target);
    }
  }
  return Array.from(map.values());
}

function getPlanTargetQueryFileType(docType: AgentExecutionTask['docType']): 'page' | 'api' | 'db' {
  if (docType === 'page') {
    return 'page';
  }
  if (docType === 'api') {
    return 'api';
  }
  return 'db';
}

function getPlanTargetStorageName(fileName: string, docType: AgentExecutionTask['docType']): string {
  if (docType === 'page') {
    return fileName.endsWith('.page.json') ? fileName.slice(0, -'.page.json'.length) : fileName;
  }
  if (docType === 'api') {
    return fileName.endsWith('.api.json') ? fileName : `${fileName}.api.json`;
  }
  return fileName;
}

function resolvePlanTargetFileId(
  task: AgentExecutionTask,
  pluginContext?: PluginContext,
): string | undefined {
  if (task.docType === 'model' && task.targetDatabaseFileId) {
    return task.targetDatabaseFileId;
  }
  const filesystem = pluginContext ? getPluginStorageAccess(pluginContext).filesystem : undefined;
  const options = filesystem?.queryFileOptions?.(getPlanTargetQueryFileType(task.docType)) ?? [];
  if (options.length === 0) {
    return undefined;
  }
  const fullName = task.fileName.trim();
  const storageName = getPlanTargetStorageName(fullName, task.docType);
  const normalizedCandidates = new Set(
    [fullName, storageName]
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean),
  );

  const matched = options.find((option) => {
    const label = typeof option.label === 'string' ? option.label.trim().toLowerCase() : '';
    return normalizedCandidates.has(label);
  });

  return typeof matched?.rawValue === 'string' && matched.rawValue.trim()
    ? matched.rawValue
    : undefined;
}

function planTasksToTargets(tasks: AgentExecutionTask[], pluginContext?: PluginContext): AgentPlanTarget[] {
  return tasks.map((task) => {
    const fileId =
      task.docType === 'model'
        ? task.targetDatabaseFileId
        : task.action === 'modify' || task.action === 'delete'
        ? resolvePlanTargetFileId(task, pluginContext)
        : undefined;
    return {
      name: task.docType === 'model' ? (task.targetDatabaseName ?? task.fileName) : task.fileName,
      docType: task.docType,
      change:
        task.docType === 'model'
          ? 'modified'
          : task.action === 'create'
            ? 'created'
            : task.action === 'delete'
              ? 'deleted'
              : 'modified',
      ...(fileId ? { fileId } : {}),
      ...(task.purpose ? { purpose: task.purpose } : {}),
      owner: task.owner,
      acceptanceCriteria: task.acceptanceCriteria,
      ...(task.docType === 'model' && task.targetDatabaseName
        ? { purpose: task.purpose ?? `写入数据库：${task.targetDatabaseName}` }
        : {}),
    };
  });
}

function buildExecutionConfirmationNote(targets: AgentPlanTarget[]): string {
  const hasDelete = targets.some((target) => target.change === 'deleted');
  const hasModel = targets.some((target) => target.docType === 'model');
  return hasDelete
    ? `确认后会开始执行这些正式文档变更${hasModel ? '与数据库结构更新' : ''}，其中删除操作不可恢复。`
    : `确认后会开始执行这些正式文档变更${hasModel ? '与数据库结构更新' : ''}。`;
}

function groupFilesByChange(
  changedFiles: AgentSummaryFileChange[],
  change: AgentSummaryChangeKind,
) {
  return changedFiles.filter((file) => file.change === change);
}

function describeDocType(docType: AgentSummaryDocType): string {
  if (docType === 'page') {
    return '页面';
  }
  if (docType === 'api') {
    return '接口';
  }
  if (docType === 'model') {
    return '模型';
  }
  return '文档';
}

function formatChangedFileLines(files: AgentSummaryFileChange[], title: string): string[] {
  if (files.length === 0) {
    return [];
  }
  return [
    title,
    ...files.map((file) =>
      file.detail
        ? `- ${file.name}（${describeDocType(file.docType)}，${file.detail}）`
        : `- ${file.name}（${describeDocType(file.docType)}）`,
    ),
  ];
}

function buildStructuredResultMessage(
  status: AgentTurnStatus,
  prompt: string,
  changedFiles: AgentSummaryFileChange[],
  debugLogName: string,
  failureReason?: string,
): string {
  if (status === 'completed_no_writes') {
    return `本轮已完成分析，但没有实际创建、修改或删除正式文档。\n\n${formatDebugLogReference(debugLogName)}`;
  }

  if (status === 'cancelled') {
    return changedFiles.length > 0
      ? [
          `本轮已取消，但已完成${summarizeChangeActions(changedFiles)}。`,
          '',
          ...formatChangedFileLines(groupFilesByChange(changedFiles, 'created'), '已创建：'),
          ...formatChangedFileLines(groupFilesByChange(changedFiles, 'modified'), '已修改：'),
          ...formatChangedFileLines(groupFilesByChange(changedFiles, 'deleted'), '已删除：'),
          '',
          formatDebugLogReference(debugLogName),
        ].join('\n')
      : `本轮已取消，未执行任何正式文档或数据库变更。\n\n${formatDebugLogReference(debugLogName)}`;
  }

  if (status === 'failed') {
    return [
      changedFiles.length > 0
        ? `本轮未完整完成，但已完成${summarizeChangeActions(changedFiles)}。`
        : '本轮未完整完成，暂时没有成功创建、修改或删除文档。',
      ...(failureReason ? ['', `失败原因：${failureReason}`] : []),
      ...formatChangedFileLines(groupFilesByChange(changedFiles, 'created'), '已创建：'),
      ...formatChangedFileLines(groupFilesByChange(changedFiles, 'modified'), '已修改：'),
      ...formatChangedFileLines(groupFilesByChange(changedFiles, 'deleted'), '已删除：'),
      '',
      formatDebugLogReference(debugLogName),
    ].join('\n');
  }

  const suggestions = buildNextSuggestions(prompt, changedFiles).slice(0, 2);
  return [
    `已完成${summarizeChangeActions(changedFiles)}。`,
    ...formatChangedFileLines(groupFilesByChange(changedFiles, 'created'), '已创建：'),
    ...formatChangedFileLines(groupFilesByChange(changedFiles, 'modified'), '已修改：'),
    ...formatChangedFileLines(groupFilesByChange(changedFiles, 'deleted'), '已删除：'),
    ...(suggestions.length > 0
      ? ['', '后续可以继续：', ...suggestions.map((item) => `- ${item}`)]
      : []),
    '',
    formatDebugLogReference(debugLogName),
  ].join('\n');
}

export function AgentPanel({ pluginContext, client }: AgentPanelProps) {
  const storage = React.useMemo(() => getPluginStorageAccess(pluginContext ?? {}), [pluginContext]);
  const commands = React.useMemo(
    () => getPluginCommandAccess(pluginContext ?? {}),
    [pluginContext],
  );
  const feedback = React.useMemo(
    () => getPluginFeedbackAccess(pluginContext ?? {}),
    [pluginContext],
  );
  const persistence = storage.persistence;
  const { model, setModel, groups, isLoading, error } = useAgentModels(persistence);
  const {
    messages,
    thinkingEnabled,
    setThinkingEnabled,
    hydrated: sessionHydrated,
    addMessage,
    updateMessage,
    removeMessage,
    clearSession,
  } = useAgentSession(persistence);
  const { isRunning, isPaused, statusText, run, cancel, resume } = useAgentRunner(pluginContext, client);
  const traceClientState = useAgentTraceClientState();
  const endRef = React.useRef<HTMLDivElement | null>(null);
  const composerTextareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const wasRunningRef = React.useRef(false);
  const didInitialComposerFocusRef = React.useRef(false);
  const lastSubmittedPromptRef = React.useRef<string | null>(null);
  const latestMessageSignature = React.useMemo(
    () => describeMessageAutoScrollSignature(messages[messages.length - 1]),
    [messages],
  );
  const confirmationResolversRef = React.useRef(new Map<string, ConfirmationResolver>());
  const activeDebugRecorderRef = React.useRef<
    ((event: string, detail: Record<string, unknown>) => void) | null
  >(null);
  const [draft, setDraft] = React.useState('');
  const [pendingAttachments, setPendingAttachments] = React.useState<PendingAttachment[]>([]);
  const [breakpointPolicy, setBreakpointPolicy] = React.useState<'none' | 'after_planner_first_turn'>('none');
  const lastFailureReasonRef = React.useRef<string | undefined>(undefined);
  const lastSubmittedMessageIdRef = React.useRef<string | null>(null);
  const lastSubmittedAttachmentRefsRef = React.useRef<ChatAttachmentRef[]>([]);

  const resolveAllPendingConfirmations = React.useCallback(
    (outcome: 'confirmed' | 'cancelled', resultMessage: string) => {
      for (const messageId of Array.from(confirmationResolversRef.current.keys())) {
        const resolverEntry = confirmationResolversRef.current.get(messageId);
        if (!resolverEntry) {
          continue;
        }
        confirmationResolversRef.current.delete(messageId);
        updateMessage(messageId, (previous) => {
          if (previous.kind !== 'confirmation_request') {
            return previous;
          }
          return {
            ...previous,
            state: outcome,
            resultMessage,
          };
        });
        activeDebugRecorderRef.current?.('confirmation_resolved', {
          messageId,
          outcome,
        });
        if (resolverEntry.requestType === 'database_selection') {
          resolverEntry.resolve({ outcome: 'cancelled' });
        } else {
          resolverEntry.resolve(outcome);
        }
      }
    },
    [updateMessage],
  );

  React.useEffect(() => {
    if (typeof endRef.current?.scrollIntoView === 'function') {
      endRef.current.scrollIntoView({ block: 'end', behavior: 'smooth' });
    }
  }, [messages.length, latestMessageSignature, statusText]);

  const modelBlocked = !sessionHydrated || isLoading || Boolean(error) || groups.length === 0;
  const statusDescription = isPaused
    ? 'Planner 首轮已暂停，可先查看 Trace 面板后继续执行。'
    : describeStatus(statusText, isRunning);

  React.useEffect(() => {
    if (!sessionHydrated || modelBlocked) {
      wasRunningRef.current = isRunning;
      return;
    }

    const hasJustFinished = wasRunningRef.current && !isRunning;
    const shouldInitialFocus = !didInitialComposerFocusRef.current && !isRunning;
    const shouldFocus = hasJustFinished || shouldInitialFocus;
    if (shouldFocus) {
      composerTextareaRef.current?.focus();
      didInitialComposerFocusRef.current = true;
    }

    wasRunningRef.current = isRunning;
  }, [isRunning, modelBlocked, sessionHydrated]);

  const handleConfirmRequest = React.useCallback(
    (messageId: string) => {
      const resolverEntry = confirmationResolversRef.current.get(messageId);
      if (!resolverEntry) {
        return;
      }
      const message = messages.find(
        (candidate): candidate is Extract<AgentDisplayMessage, { kind: 'confirmation_request' }> =>
          candidate.kind === 'confirmation_request' && candidate.id === messageId,
      );
      if (!message) {
        return;
      }

      if (resolverEntry.requestType === 'database_selection') {
        const selectedTarget = message.targets.find(
          (target) => target.fileId && target.fileId === message.selectedTargetFileId,
        );
        if (!selectedTarget?.fileId) {
          return;
        }

        confirmationResolversRef.current.delete(messageId);
        updateMessage(messageId, (previous) => {
          if (previous.kind !== 'confirmation_request') {
            return previous;
          }
          return {
            ...previous,
            state: 'confirmed',
            resultMessage: `已选择数据库 ${selectedTarget.name}，正在继续执行。`,
          };
        });
        activeDebugRecorderRef.current?.('confirmation_resolved', {
          messageId,
          outcome: 'confirmed',
          selectedTargetFileId: selectedTarget.fileId,
        });
        resolverEntry.resolve({
          outcome: 'confirmed',
          fileId: selectedTarget.fileId,
          name: selectedTarget.name,
        });
        return;
      }

      confirmationResolversRef.current.delete(messageId);
      updateMessage(messageId, (previous) => {
        if (previous.kind !== 'confirmation_request') {
          return previous;
        }
        return {
          ...previous,
          state: 'confirmed',
          resultMessage: '已确认，正在执行。',
        };
      });
      activeDebugRecorderRef.current?.('confirmation_resolved', {
        messageId,
        outcome: 'confirmed',
      });
      resolverEntry.resolve('confirmed');
    },
    [messages, updateMessage],
  );

  const handleCancelRequest = React.useCallback(
    (messageId: string) => {
      const resolverEntry = confirmationResolversRef.current.get(messageId);
      if (!resolverEntry) {
        return;
      }
      confirmationResolversRef.current.delete(messageId);
      updateMessage(messageId, (previous) => {
        if (previous.kind !== 'confirmation_request') {
          return previous;
        }
        return {
          ...previous,
          state: 'cancelled',
          resultMessage: '已取消执行。',
        };
      });
      activeDebugRecorderRef.current?.('confirmation_resolved', {
        messageId,
        outcome: 'cancelled',
      });
      if (resolverEntry.requestType === 'database_selection') {
        resolverEntry.resolve({ outcome: 'cancelled' });
      } else {
        resolverEntry.resolve('cancelled');
      }
    },
    [updateMessage],
  );

  const handleSelectRequest = React.useCallback(
    (messageId: string, fileId: string) => {
      updateMessage(messageId, (previous) => {
        if (previous.kind !== 'confirmation_request' || previous.requestType !== 'database_selection') {
          return previous;
        }
        return {
          ...previous,
          selectedTargetFileId: fileId,
        };
      });
    },
    [updateMessage],
  );

  const handleCancelRun = React.useCallback(() => {
    resolveAllPendingConfirmations('cancelled', '本轮已取消，未执行后续计划。');
    cancel();
  }, [cancel, resolveAllPendingConfirmations]);

  const handleClear = React.useCallback(async () => {
    if (isRunning) {
      return;
    }
    clearSession();
    setDraft('');
    setPendingAttachments([]);
    lastSubmittedPromptRef.current = null;
    lastSubmittedMessageIdRef.current = null;
    lastSubmittedAttachmentRefsRef.current = [];
    lastFailureReasonRef.current = undefined;
  }, [clearSession, isRunning]);

  const handleOpenFile = React.useCallback(
    (file: AgentSummaryFileChange) => {
      if (!commands.canExecute()) {
        return;
      }
      void commands.execute('tab.open', { fileId: file.fileId });
      if (traceClientState.currentSessionId) {
        void appendAgentTraceClientEvent(traceClientState.currentSessionId, {
          event: {
            kind: 'file_opened',
            summary: file.name,
            payload: {
              fileId: file.fileId,
              name: file.name,
              docType: file.docType,
            },
          },
        }).catch(() => undefined);
      }
    },
    [commands, traceClientState.currentSessionId],
  );

  const handleOpenCurrentTrace = React.useCallback(() => {
    if (!commands.canExecute() || !traceClientState.currentSessionId) {
      return;
    }
    void commands.execute('agentTrace.openSessionAnalysis', {
      sessionId: traceClientState.currentSessionId,
      label: lastSubmittedPromptRef.current ?? '当前运行',
    });
  }, [commands, traceClientState.currentSessionId]);

  const openChangedFilesInBackground = React.useCallback(
    async (files: AgentSummaryFileChange[]) => {
      const openedFileIds: string[] = [];
      if (!commands.canExecute()) {
        return { openedFileIds };
      }
      const dedupedFiles = files.filter(
        (file, index, array) =>
          file.change !== 'deleted' &&
          array.findIndex((candidate) => candidate.fileId === file.fileId) === index,
      );
      for (const file of dedupedFiles) {
        try {
          await commands.execute('tab.open', {
            fileId: file.fileId,
            activate: false,
          });
          openedFileIds.push(file.fileId);
          if (traceClientState.currentSessionId) {
            void appendAgentTraceClientEvent(traceClientState.currentSessionId, {
              event: {
                kind: 'file_opened',
                summary: file.name,
                payload: {
                  fileId: file.fileId,
                  name: file.name,
                  background: true,
                },
              },
            }).catch(() => undefined);
          }
        } catch {
          await new Promise((resolve) => {
            window.setTimeout(resolve, 120);
          });
          try {
            await commands.execute('tab.open', {
              fileId: file.fileId,
              activate: false,
            });
            openedFileIds.push(file.fileId);
            if (traceClientState.currentSessionId) {
              void appendAgentTraceClientEvent(traceClientState.currentSessionId, {
                event: {
                  kind: 'file_opened',
                  summary: file.name,
                  payload: {
                    fileId: file.fileId,
                    name: file.name,
                    background: true,
                  },
                },
              }).catch(() => undefined);
            }
          } catch (retryError) {
            const reason = retryError instanceof Error ? retryError.message : '未知错误';
            const warningMessage = `后台打开文件失败：${file.name}（${reason}）`;
            feedback.notifications?.warning?.(warningMessage);
            if (typeof console !== 'undefined' && typeof console.warn === 'function') {
              console.warn(warningMessage);
            }
          }
        }

        // 如果文件 tab 已经打开（tab.open 会跳过已有 tab），需要刷新 session 内容。
        // 否则 AI 修改后的文件内容不会传入画布渲染，导致画布空白。
        if (
          (file.docType === 'page' || file.docType === 'api' || file.docType === 'model')
          && (file.change === 'created' || file.change === 'modified')
        ) {
          try {
            const freshContent = await commands.execute('fs.readFile', {
              fileId: file.fileId,
            });
            if (freshContent && typeof freshContent === 'object') {
              await commands.execute('tab.syncState', {
                fileId: file.fileId,
                schema: freshContent,
                isDirty: false,
              });
            }
          } catch {
            // 如果 readFile 或 syncState 失败，不影响主流程
          }
        }
      }
      return { openedFileIds };
    },
    [commands, feedback.notifications, traceClientState.currentSessionId],
  );

  const handleToggleThought = React.useCallback(
    (messageId: string) => {
      updateMessage(messageId, (previous) => {
        if (previous.kind !== 'thought_trace') {
          return previous;
        }
        return {
          ...previous,
          collapsed: !previous.collapsed,
        };
      });
    },
    [updateMessage],
  );

  const handleToggleActivity = React.useCallback(
    (messageId: string) => {
      updateMessage(messageId, (previous) => {
        if (previous.kind !== 'turn_activity') {
          return previous;
        }
        return {
          ...previous,
          collapsed: !previous.collapsed,
        };
      });
    },
    [updateMessage],
  );

  const handleAddFiles = React.useCallback(
    (files: File[]) => {
      const nextAttachments: PendingAttachment[] = [];
      for (const file of files) {
        const attachment = createPendingAttachment(file);
        if (!attachment) {
          addMessage(createStatusLogMessage(`不支持的附件类型：${file.name}`, 'error'));
          continue;
        }
        nextAttachments.push(attachment);
      }
      if (nextAttachments.length > 0) {
        setPendingAttachments((previous) => [...previous, ...nextAttachments]);
      }
    },
    [addMessage],
  );

  const handleRemoveAttachment = React.useCallback((attachmentId: string) => {
    setPendingAttachments((previous) =>
      previous.filter((attachment) => attachment.id !== attachmentId),
    );
  }, []);

  const startTurn = React.useCallback(
    async (
      rawPrompt: string,
      options?: {
        clearDraft?: boolean;
        attachments?: PendingAttachment[];
        retryAttachmentRefs?: ChatAttachmentRef[];
      },
    ) => {
      const prompt = rawPrompt.trim();
      const turnAttachments = options?.attachments ?? [];
      const retryAttachmentRefs = options?.retryAttachmentRefs ?? [];
      if (
        (!prompt && turnAttachments.length === 0 && retryAttachmentRefs.length === 0) ||
        !sessionHydrated
      ) {
        return;
      }
      if (modelBlocked) {
        addMessage(createStatusLogMessage(error ?? 'Model list is not ready yet.', 'error'));
        return;
      }

      let runAttachments: RunAttachmentInput[] = [];
      let attachmentRefs: ChatAttachmentRef[] = [];
      try {
        if (retryAttachmentRefs.length > 0) {
          runAttachments = await materializeAttachmentRefs(retryAttachmentRefs);
          attachmentRefs = retryAttachmentRefs;
        } else if (turnAttachments.length > 0) {
          const materialized = await materializePendingAttachments(turnAttachments);
          runAttachments = materialized.runAttachments;
          attachmentRefs = materialized.refs;
        }
      } catch (materializeError) {
        addMessage(
          createStatusLogMessage(
            `附件处理失败：${materializeError instanceof Error ? materializeError.message : '未知错误'}`,
            'error',
          ),
        );
        return;
      }

      const history = [...messages];
      const debugLogName = createDebugLogName(Date.now());
      const debugEvents: AgentTurnDebugLog['events'] = [];
      let changedFiles = new Map<string, AgentSummaryFileChange>();
      const autoOpenedFileIds = new Set<string>();
      const autoOpeningFileIds = new Set<string>();
      let latestStage = '梳理需求与现状';
      let assistantContent = '';
      let finalized = false;
      let usedExecutionPlan = false;
      const recordDebugEvent = (event: string, detail: Record<string, unknown>) => {
        debugEvents.push({
          timestamp: new Date().toISOString(),
          event,
          detail,
        });
      };
      const finalizeTurn = (status: AgentTurnStatus) => {
        if (finalized) {
          return;
        }
        finalized = true;
        activeDebugRecorderRef.current = null;
        if (initialStatusMessageId) {
          removeMessage(initialStatusMessageId);
          initialStatusMessageId = null;
        }
        const finalChangedFiles = Array.from(changedFiles.values());
        window.setTimeout(() => {
          const unopenedChangedFiles = finalChangedFiles.filter(
            (file) =>
              file.change !== 'deleted' &&
              !autoOpenedFileIds.has(file.fileId) &&
              !autoOpeningFileIds.has(file.fileId),
          );
          if (unopenedChangedFiles.length === 0) {
            return;
          }
          for (const file of unopenedChangedFiles) {
            autoOpeningFileIds.add(file.fileId);
          }
          void openChangedFilesInBackground(unopenedChangedFiles).then(({ openedFileIds }) => {
            for (const fileId of openedFileIds) {
              autoOpenedFileIds.add(fileId);
            }
            for (const file of unopenedChangedFiles) {
              autoOpeningFileIds.delete(file.fileId);
            }
          });
        }, 180);
        for (const actorKey of Array.from(thoughtMessageIds.keys())) {
          const [agentRole, rawTaskId] = actorKey.split(':');
          syncThoughtMessage(
            agentRole as AgentRuntimeRole,
            rawTaskId === 'session' ? undefined : rawTaskId,
            'completed',
            '已完成思考过程，点击查看',
          );
        }
        for (const actorKey of Array.from(activityMessageIds.keys())) {
          const [agentRole, rawTaskId] = actorKey.split(':');
          const entries = activityEntriesByActor.get(actorKey) ?? [];
          activityStatusByActor.set(
            actorKey,
            resolveFinalActivityStatus(status, activityStatusByActor.get(actorKey), entries),
          );
          syncTurnActivityMessage(
            agentRole as AgentRuntimeRole,
            rawTaskId === 'session' ? undefined : rawTaskId,
          );
        }
        const shouldBuildStructuredMessage =
          usedExecutionPlan ||
          finalChangedFiles.length > 0 ||
          status === 'cancelled' ||
          status === 'failed';
        const finalAssistantText = shouldBuildStructuredMessage
          ? buildStructuredResultMessage(
              status,
              prompt,
              finalChangedFiles,
              debugLogName,
              lastFailureReasonRef.current,
            )
          : assistantContent;
        assistantContent = finalAssistantText;
        if (assistantMessageId) {
          updateMessage(assistantMessageId, (previous) => {
            if (previous.kind !== 'assistant_text') {
              return previous;
            }
            return {
              ...previous,
              content: finalAssistantText,
            };
          });
        } else if (finalAssistantText) {
          addMessage({
            kind: 'assistant_text',
            role: 'assistant',
            content: finalAssistantText,
          });
        }
        void persistDebugLog(persistence, {
          version: 2,
          name: debugLogName,
          createdAt: new Date().toISOString(),
          prompt,
          model,
          thinkingEnabled,
          history,
          events: debugEvents,
          result: {
            status,
            stageLabel: latestStage,
            assistantContent: finalAssistantText,
            changedFiles: finalChangedFiles,
          },
        }).catch(() => {
          feedback.notifications?.warning?.(`调试日志保存失败：${debugLogName}`);
        });
      };

      activeDebugRecorderRef.current = recordDebugEvent;
      lastFailureReasonRef.current = undefined;
      lastSubmittedPromptRef.current = prompt;
      recordDebugEvent('turn_started', {
        prompt,
        model,
        thinkingEnabled,
        historyCount: history.length,
      });
      const userMessageId = addMessage({
        kind: 'user_text',
        role: 'user',
        content: prompt,
        ...(attachmentRefs.length > 0 ? { attachments: attachmentRefs } : {}),
        ...(prompt ? { requestContent: prompt } : {}),
      });
      let initialStatusMessageId: string | null = addMessage(
        createStatusLogMessage(describeInitialTurnWaitingStatus(prompt, attachmentRefs.length)),
      );
      lastSubmittedMessageIdRef.current = userMessageId;
      lastSubmittedAttachmentRefsRef.current = attachmentRefs;
      if (options?.clearDraft) {
        setDraft('');
        setPendingAttachments([]);
      }
      let assistantMessageId: string | null = null;
      const thoughtMessageIds = new Map<string, string>();
      const thoughtContents = new Map<string, string>();
      const activityMessageIds = new Map<string, string>();
      const activityEntriesByActor = new Map<string, AgentTurnActivityEntry[]>();
      const activityStatusByActor = new Map<string, AgentTurnActivityStatus>();
      const activeToolEntryIds = new Map<string, string | null>();
      const latestStageByActor = new Map<string, string>();
      const taskTitles = new Map<string, string>();
      if (options?.clearDraft ?? true) {
        setDraft('');
      }

      const ensureAssistantMessage = () => {
        if (assistantMessageId) {
          return assistantMessageId;
        }
        assistantMessageId = addMessage({
          kind: 'assistant_text',
          role: 'assistant',
          content: '',
        });
        return assistantMessageId;
      };

      const autoOpenSuccessfulFiles = (files: AgentSummaryFileChange[]) => {
        const unopenedFiles = files.filter(
          (file) =>
            file.change !== 'deleted' &&
            !autoOpenedFileIds.has(file.fileId) &&
            !autoOpeningFileIds.has(file.fileId),
        );
        if (unopenedFiles.length === 0) {
          return;
        }
        for (const file of unopenedFiles) {
          autoOpeningFileIds.add(file.fileId);
        }
        void openChangedFilesInBackground(unopenedFiles).then(({ openedFileIds }) => {
          for (const fileId of openedFileIds) {
            autoOpenedFileIds.add(fileId);
          }
          for (const file of unopenedFiles) {
            autoOpeningFileIds.delete(file.fileId);
          }
        });
      };

      const getActorTitle = (
        agentRole: AgentRuntimeRole,
        taskId: string | undefined,
        kind: 'thought' | 'activity',
      ) => {
        const roleLabel = describeAgentRole(agentRole);
        if (!taskId) {
          return kind === 'thought' ? `${roleLabel} · 思考过程` : `${roleLabel} · 执行过程`;
        }
        const taskTitle = taskTitles.get(taskId);
        if (taskTitle) {
          return kind === 'thought' ? `${taskTitle} · 思考过程` : `${taskTitle} · 执行过程`;
        }
        return kind === 'thought' ? `${roleLabel} · 思考过程` : `${roleLabel} · 执行过程`;
      };

      const ensureThoughtMessage = (
        agentRole: AgentRuntimeRole,
        taskId?: string,
        initial?: {
          content?: string;
          summary?: string;
          collapsed?: boolean;
          phase?: 'streaming' | 'completed';
        },
      ) => {
        const actorKey = createActorKey(agentRole, taskId);
        const existing = thoughtMessageIds.get(actorKey);
        if (existing) {
          return existing;
        }
        const messageId = addMessage({
          kind: 'thought_trace',
          agentRole,
          ...(taskId ? { taskId } : {}),
          title: getActorTitle(agentRole, taskId, 'thought'),
          phase: initial?.phase ?? 'streaming',
          content: initial?.content ?? '',
          summary: initial?.summary ?? '思考过程中...',
          collapsed: initial?.collapsed ?? false,
        });
        thoughtMessageIds.set(actorKey, messageId);
        thoughtContents.set(actorKey, initial?.content ?? '');
        return messageId;
      };

      const syncThoughtMessage = (
        agentRole: AgentRuntimeRole,
        taskId: string | undefined,
        phase: 'streaming' | 'completed',
        summary?: string,
      ) => {
        const actorKey = createActorKey(agentRole, taskId);
        const messageId = thoughtMessageIds.get(actorKey);
        if (!messageId) {
          return;
        }
        const contentSnapshot = thoughtContents.get(actorKey) ?? '';
        const summarySnapshot =
          summary ?? (phase === 'completed' ? '已完成思考过程，点击查看' : '思考过程中...');
        updateMessage(messageId, (previous) => {
          if (previous.kind !== 'thought_trace') {
            return previous;
          }
          return {
            ...previous,
            phase,
            content: contentSnapshot,
            summary: summarySnapshot,
            collapsed: phase === 'completed' ? true : previous.collapsed,
          };
        });
        if (phase === 'completed') {
          thoughtMessageIds.delete(actorKey);
          thoughtContents.delete(actorKey);
        }
      };

      const ensureTurnActivityMessage = (
        agentRole: AgentRuntimeRole,
        taskId?: string,
        initial?: {
          entries?: AgentTurnActivityEntry[];
          status?: AgentTurnActivityStatus;
          summary?: string;
          collapsed?: boolean;
        },
      ) => {
        const actorKey = createActorKey(agentRole, taskId);
        const existing = activityMessageIds.get(actorKey);
        if (existing) {
          return existing;
        }
        const entries = initial?.entries ?? activityEntriesByActor.get(actorKey) ?? [];
        const status = initial?.status ?? activityStatusByActor.get(actorKey) ?? 'running';
        const latestActorStage =
          latestStageByActor.get(actorKey) ?? describeStage('Planning request', agentRole);
        const messageId = addMessage({
          kind: 'turn_activity',
          agentRole,
          ...(taskId ? { taskId } : {}),
          title: getActorTitle(agentRole, taskId, 'activity'),
          status,
          summary: initial?.summary ?? summarizeActivity(status, entries, [], latestActorStage),
          entries,
          collapsed: initial?.collapsed ?? !(status === 'running' || status === 'waiting'),
        });
        activityMessageIds.set(actorKey, messageId);
        return messageId;
      };

      const syncTurnActivityMessage = (agentRole: AgentRuntimeRole, taskId?: string) => {
        const actorKey = createActorKey(agentRole, taskId);
        const entries = activityEntriesByActor.get(actorKey) ?? [];
        const status = activityStatusByActor.get(actorKey) ?? 'running';
        const latestActorStage =
          latestStageByActor.get(actorKey) ?? describeStage('Planning request', agentRole);
        if (!activityMessageIds.get(actorKey) && entries.length === 0) {
          return;
        }
        const messageId = ensureTurnActivityMessage(agentRole, taskId, {
          entries,
          status,
          summary: summarizeActivity(status, entries, [], latestActorStage),
          collapsed:
            status === 'running' || status === 'waiting'
              ? true
              : shouldExpandActivity(status, entries)
                ? false
                : true,
        });
        updateMessage(messageId, (previous) => {
          if (previous.kind !== 'turn_activity') {
            return previous;
          }
          return {
            ...previous,
            title: getActorTitle(agentRole, taskId, 'activity'),
            status,
            summary: summarizeActivity(status, entries, [], latestActorStage),
            entries,
            collapsed:
              status === 'running' || status === 'waiting'
                ? false
                : shouldExpandActivity(status, entries)
                  ? false
                  : previous.collapsed,
          };
        });
      };

      const addActivityStatusEntry = (
        agentRole: AgentRuntimeRole,
        label: string,
        detail: string,
        taskId?: string,
        status: AgentTurnActivityEntry['status'] = 'completed',
      ) => {
        const actorKey = createActorKey(agentRole, taskId);
        const entries = activityEntriesByActor.get(actorKey) ?? [];
        activityEntriesByActor.set(actorKey, [
          ...entries,
          {
            id: createTurnLocalId(),
            kind: 'status',
            label,
            detail,
            status,
          },
        ]);
        syncTurnActivityMessage(agentRole, taskId);
      };

      const startToolActivity = (
        agentRole: AgentRuntimeRole,
        toolName: string,
        taskId?: string,
      ) => {
        const actorKey = createActorKey(agentRole, taskId);
        const entryId = createTurnLocalId();
        activeToolEntryIds.set(actorKey, entryId);
        const entries = activityEntriesByActor.get(actorKey) ?? [];
        activityEntriesByActor.set(actorKey, [
          ...entries,
          {
            id: entryId,
            kind: 'tool',
            label: describeStage(toolName, agentRole),
            detail: describeToolAction(toolName, agentRole),
            status: 'running',
          },
        ]);
        syncTurnActivityMessage(agentRole, taskId);
      };

      const finishToolActivity = (
        agentRole: AgentRuntimeRole,
        toolName: string,
        ok: boolean,
        detail: string,
        taskId?: string,
      ) => {
        const actorKey = createActorKey(agentRole, taskId);
        const entryId = activeToolEntryIds.get(actorKey);
        activeToolEntryIds.delete(actorKey);
        const entries = activityEntriesByActor.get(actorKey) ?? [];
        if (!entryId) {
          activityEntriesByActor.set(actorKey, [
            ...entries,
            {
              id: createTurnLocalId(),
              kind: 'tool',
              label: describeStage(toolName, agentRole),
              detail,
              status: ok ? 'completed' : 'failed',
            },
          ]);
          syncTurnActivityMessage(agentRole, taskId);
          return;
        }
        activityEntriesByActor.set(
          actorKey,
          entries.map((entry) =>
            entry.id === entryId
              ? {
                  ...entry,
                  label: describeStage(toolName, agentRole),
                  detail,
                  status: ok ? 'completed' : 'failed',
                }
              : entry,
          ),
        );
        syncTurnActivityMessage(agentRole, taskId);
      };

      void run({
        history,
        prompt,
        ...(runAttachments.length > 0 ? { attachments: runAttachments } : {}),
        model,
        thinkingEnabled,
        breakpointPolicy,
        requestExecutionConfirmation: async (plan) => {
          usedExecutionPlan = true;
          if (initialStatusMessageId) {
            removeMessage(initialStatusMessageId);
            initialStatusMessageId = null;
          }
          for (const task of plan.tasks) {
            taskTitles.set(task.id, `${describeAgentRole(task.owner)} · ${task.fileName}`);
          }
          const targets = dedupePlanTargets(planTasksToTargets(plan.tasks, pluginContext));
          const messageId = addMessage({
            kind: 'confirmation_request',
            requestType: 'execution_plan',
            title: '执行计划确认',
            description: plan.summary,
            targets,
            tasks: plan.tasks,
            state: 'pending',
            confirmLabel: '确认执行',
            cancelLabel: '取消',
            note: buildExecutionConfirmationNote(targets),
          });
          recordDebugEvent('execution_plan_ready', {
            summary: plan.summary,
            taskCount: plan.tasks.length,
            targets,
            tasks: plan.tasks,
          });
          return await new Promise<'confirmed' | 'cancelled'>((resolve) => {
            confirmationResolversRef.current.set(messageId, {
              requestType: 'execution_plan',
              resolve,
            });
          });
        },
        requestDatabaseSelection: async (candidates, tasks) => {
          if (initialStatusMessageId) {
            removeMessage(initialStatusMessageId);
            initialStatusMessageId = null;
          }

          const targets: AgentPlanTarget[] = candidates.map((candidate) => ({
            name: candidate.name,
            docType: 'model',
            change: 'modified',
            fileId: candidate.fileId,
            purpose: candidate.path ? `数据库文档：${candidate.path}` : '数据库文档',
            owner: 'model-specialist',
          }));
          const messageId = addMessage({
            kind: 'confirmation_request',
            requestType: 'database_selection',
            title: '选择目标数据库',
            description:
              tasks.length === 1
                ? `模型任务将写入真实数据库文档。请选择 ${tasks[0]!.fileName} 对应的目标数据库。`
                : `本轮有 ${tasks.length} 个模型任务需要写入同一数据库，请先选择目标数据库。`,
            targets,
            tasks,
            state: 'pending',
            confirmLabel: '确认数据库',
            cancelLabel: '取消',
            note: '确认后会将这些模型任务顺序写入所选数据库文档，不再生成 .model.json.txt。',
          });
          recordDebugEvent('database_selection_required', {
            candidateCount: candidates.length,
            taskCount: tasks.length,
          });
          return await new Promise<AgentDatabaseSelectionResult>((resolve) => {
            confirmationResolversRef.current.set(messageId, {
              requestType: 'database_selection',
              resolve,
            });
          });
        },
        onEvent: (event) => {
          if (
            event.type !== 'prepared_user_message' &&
            event.type !== 'status' &&
            initialStatusMessageId
          ) {
            removeMessage(initialStatusMessageId);
            initialStatusMessageId = null;
          }
          if (event.type === 'prepared_user_message') {
            recordDebugEvent('prepared_user_message', {
              length: event.content.length,
            });
            if (lastSubmittedMessageIdRef.current) {
              updateMessage(lastSubmittedMessageIdRef.current, (previous) => {
                if (previous.kind !== 'user_text') {
                  return previous;
                }
                return {
                  ...previous,
                  requestContent: event.content,
                };
              });
            }
            return;
          }
          if (event.type === 'status') {
            latestStage = describeStage(event.message, event.agentRole);
            const actorKey = createActorKey(event.agentRole, event.taskId);
            latestStageByActor.set(actorKey, latestStage);
            activityStatusByActor.set(
              actorKey,
              event.message === 'Waiting for execution confirmation'
                ? 'waiting'
                : event.message === 'Executing approved plan' ||
                    event.message === 'Starting specialist task' ||
                    event.message.startsWith('Continuing specialist task')
                  ? 'running'
                  : (activityStatusByActor.get(actorKey) ?? 'running'),
            );
            recordDebugEvent('status', {
              agentRole: event.agentRole,
              ...(event.taskId ? { taskId: event.taskId } : {}),
              message: event.message,
              stageLabel: latestStage,
            });
            const statusEntry = describeStatusEntry(event.message, event.agentRole);
            if (statusEntry) {
              addActivityStatusEntry(
                event.agentRole,
                statusEntry.label,
                statusEntry.detail,
                event.taskId,
              );
            }
            return;
          }
          if (event.type === 'thought_delta') {
            const actorKey = createActorKey(event.agentRole, event.taskId);
            activityStatusByActor.set(actorKey, 'running');
            const nextThoughtContent = `${thoughtContents.get(actorKey) ?? ''}${event.delta}`;
            thoughtContents.set(actorKey, nextThoughtContent);
            recordDebugEvent('thought_delta', {
              agentRole: event.agentRole,
              ...(event.taskId ? { taskId: event.taskId } : {}),
              delta: event.delta,
            });
            updateMessage(
              ensureThoughtMessage(event.agentRole, event.taskId, {
                content: nextThoughtContent,
                summary: '思考过程中...',
                collapsed: false,
                phase: 'streaming',
              }),
              (previous) => {
                if (previous.kind !== 'thought_trace') {
                  return previous;
                }
                return {
                  ...previous,
                  title: getActorTitle(event.agentRole, event.taskId, 'thought'),
                  phase: 'streaming',
                  content: nextThoughtContent,
                  summary: '思考过程中...',
                  collapsed: false,
                };
              },
            );
            return;
          }
          if (event.type === 'thought_complete') {
            const actorKey = createActorKey(event.agentRole, event.taskId);
            recordDebugEvent('thought_complete', {
              agentRole: event.agentRole,
              ...(event.taskId ? { taskId: event.taskId } : {}),
              summary: event.summary ?? '已完成思考过程，点击查看',
            });
            syncThoughtMessage(
              event.agentRole,
              event.taskId,
              'completed',
              event.summary ?? '已完成思考过程，点击查看',
            );
            if (
              activityStatusByActor.get(actorKey) === 'running' &&
              !activeToolEntryIds.get(actorKey)
            ) {
              activityStatusByActor.set(actorKey, 'completed');
              syncTurnActivityMessage(event.agentRole, event.taskId);
            }
            return;
          }
          if (event.type === 'assistant_delta') {
            assistantContent = `${assistantContent}${event.delta}`;
            recordDebugEvent('assistant_delta', {
              delta: event.delta,
            });
            updateMessage(ensureAssistantMessage(), (previous) => {
              if (previous.kind !== 'assistant_text') {
                return previous;
              }
              return {
                ...previous,
                content: `${previous.content}${event.delta}`,
              };
            });
            return;
          }
          if (event.type === 'assistant_reset') {
            assistantContent = '';
            if (assistantMessageId) {
              removeMessage(assistantMessageId);
              assistantMessageId = null;
            }
            recordDebugEvent('assistant_reset', {
              stageLabel: latestStage,
            });
            return;
          }
          if (event.type === 'tool_call') {
            latestStage = describeStage(event.toolName, event.agentRole);
            const actorKey = createActorKey(event.agentRole, event.taskId);
            latestStageByActor.set(actorKey, latestStage);
            activityStatusByActor.set(actorKey, 'running');
            recordDebugEvent('tool_call', {
              agentRole: event.agentRole,
              ...(event.taskId ? { taskId: event.taskId } : {}),
              toolName: event.toolName,
              input: event.input,
              stageLabel: latestStage,
            });
            startToolActivity(event.agentRole, event.toolName, event.taskId);
            return;
          }
          if (event.type === 'tool_result') {
            latestStage = describeStage(event.toolName, event.agentRole);
            const actorKey = createActorKey(event.agentRole, event.taskId);
            latestStageByActor.set(actorKey, latestStage);
            recordDebugEvent('tool_result', {
              agentRole: event.agentRole,
              ...(event.taskId ? { taskId: event.taskId } : {}),
              toolName: event.toolName,
              ok: event.ok,
              summary: event.summary,
              ...(event.output !== undefined ? { output: event.output } : {}),
              stageLabel: latestStage,
            });
            if (event.ok) {
              const nextChangedFiles = extractChangedFiles(event.toolName, event.output);
              for (const changedFile of nextChangedFiles) {
                changedFiles = mergeChangedFile(changedFiles, changedFile);
              }
              autoOpenSuccessfulFiles(nextChangedFiles);
            }
            const nextContent = describeToolResult(
              event.toolName,
              event.ok,
              event.summary,
              event.output,
            );
            if (!event.ok) {
              activityStatusByActor.set(actorKey, 'failed');
            } else if (activityStatusByActor.get(actorKey) !== 'waiting') {
              activityStatusByActor.set(actorKey, 'completed');
            }
            finishToolActivity(
              event.agentRole,
              event.toolName,
              event.ok,
              nextContent,
              event.taskId,
            );
            return;
          }
          if (event.type === 'error') {
            const agentRole = event.agentRole ?? 'planner';
            const actorKey = createActorKey(agentRole, event.taskId);
            recordDebugEvent('error', {
              agentRole,
              ...(event.taskId ? { taskId: event.taskId } : {}),
              message: event.message,
              stageLabel: latestStage,
            });
            activityStatusByActor.set(actorKey, 'failed');
            addActivityStatusEntry(agentRole, '执行失败', event.message, event.taskId, 'failed');
            return;
          }
          if (event.type === 'done' && !event.content) {
            recordDebugEvent('done', {
              content: assistantContent,
              stageLabel: latestStage,
            });
            finalizeTurn(changedFiles.size > 0 ? 'completed' : 'completed_no_writes');
            return;
          }
          if (event.type === 'done') {
            const finalContent = assistantContent || event.content;
            assistantContent = finalContent;
            recordDebugEvent('done', {
              content: event.content,
              stageLabel: latestStage,
            });
            if (finalContent) {
              updateMessage(ensureAssistantMessage(), (previous) => {
                if (previous.kind !== 'assistant_text') {
                  return previous;
                }
                return {
                  ...previous,
                  content: finalContent || previous.content,
                };
              });
            }
            finalizeTurn(changedFiles.size > 0 ? 'completed' : 'completed_no_writes');
          }
        },
      }).catch((runError: unknown) => {
        resolveAllPendingConfirmations('cancelled', '本轮已结束，未执行后续计划。');
        lastFailureReasonRef.current = runError instanceof Error ? runError.message : '执行失败';
        recordDebugEvent('run_error', {
          message: lastFailureReasonRef.current,
          isAbortError: isAbortError(runError),
          stageLabel: latestStage,
        });
        finalizeTurn(isAbortError(runError) ? 'cancelled' : 'failed');
        activeToolEntryIds.clear();
      });
    },
    [
      addMessage,
      error,
      feedback.notifications,
      handleToggleActivity,
      handleToggleThought,
      messages,
      model,
      modelBlocked,
      openChangedFilesInBackground,
      breakpointPolicy,
      persistence,
      resolveAllPendingConfirmations,
      removeMessage,
      run,
      sessionHydrated,
      thinkingEnabled,
      updateMessage,
    ],
  );

  const handleSend = React.useCallback(() => {
    void startTurn(draft, { clearDraft: true, attachments: pendingAttachments });
  }, [draft, pendingAttachments, startTurn]);

  const handleRetryFailedTurn = React.useCallback(() => {
    const prompt = lastSubmittedPromptRef.current ?? '';
    const hasRetryAttachments = lastSubmittedAttachmentRefsRef.current.length > 0;
    if ((!prompt && !hasRetryAttachments) || isRunning) {
      return;
    }
    void startTurn(prompt, {
      clearDraft: false,
      retryAttachmentRefs: lastSubmittedAttachmentRefsRef.current,
    });
  }, [isRunning, startTurn]);

  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden border-l border-border-ide bg-bg-panel">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-ide px-4">
        <div className="flex items-center gap-2 text-text-primary">
          <Sparkles size={14} className="text-cyan-400" />
          <span className="text-[11px] font-bold uppercase tracking-wider">AI Agent</span>
        </div>
        <button
          type="button"
          className="rounded p-1.5 text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => {
            void handleClear();
          }}
          disabled={isRunning}
          title="清空对话"
          aria-label="清空对话"
        >
          <BrushCleaning size={14} />
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-3 border-b border-border-ide bg-bg-panel px-3 py-2">
        <ModelSelector
          groups={groups}
          value={model}
          onChange={setModel}
          disabled={isRunning || modelBlocked}
        />
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 select-none pt-4">
          <span className="text-[10px] uppercase tracking-wider text-text-secondary">思考</span>
          <div
            className={`relative inline-flex h-[18px] w-8 items-center rounded-full transition-colors ${
              thinkingEnabled ? 'bg-primary' : 'border border-border-ide bg-bg-canvas'
            }`}
          >
            <span
              className={`inline-block h-[12px] w-[12px] rounded-full transition-transform ${
                thinkingEnabled
                  ? 'translate-x-[18px] bg-white'
                  : 'translate-x-[2px] bg-text-secondary'
              }`}
            />
          </div>
          <input
            type="checkbox"
            className="sr-only"
            checked={thinkingEnabled}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setThinkingEnabled(event.target.checked)
            }
            disabled={isRunning || !sessionHydrated}
          />
        </label>
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 select-none pt-4">
          <span className="text-[10px] uppercase tracking-wider text-text-secondary">断点</span>
          <div
            className={`relative inline-flex h-[18px] w-8 items-center rounded-full transition-colors ${
              breakpointPolicy === 'after_planner_first_turn'
                ? 'bg-[var(--debug-accent)]'
                : 'border border-border-ide bg-bg-canvas'
            }`}
          >
            <span
              className={`inline-block h-[12px] w-[12px] rounded-full transition-transform ${
                breakpointPolicy === 'after_planner_first_turn'
                  ? 'translate-x-[18px] bg-white'
                  : 'translate-x-[2px] bg-text-secondary'
              }`}
            />
          </div>
          <input
            type="checkbox"
            className="sr-only"
            checked={breakpointPolicy === 'after_planner_first_turn'}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setBreakpointPolicy(event.target.checked ? 'after_planner_first_turn' : 'none')
            }
            disabled={isRunning || !sessionHydrated}
          />
        </label>
      </div>

      {!sessionHydrated ? (
        <div className="border-b border-border-ide px-4 py-2 text-[11px] text-text-secondary">
          正在恢复上次会话...
        </div>
      ) : null}

      {isLoading ? (
        <div className="border-b border-border-ide px-4 py-2 text-[11px] text-text-secondary">
          正在加载模型...
        </div>
      ) : null}

      {error ? (
        <div className="border-b border-border-ide px-4 py-2 text-[11px] text-red-400">{error}</div>
      ) : null}

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="py-10 text-center text-[12px] leading-6 text-text-secondary">
            <div className="mb-2 font-medium text-text-primary">
              直接描述你想创建或修改的业务需求。
            </div>
          </div>
        ) : (
          <AgentMessageList
            messages={messages}
            onOpenFile={handleOpenFile}
            onOpenTraceAnalysis={handleOpenCurrentTrace}
            onToggleThought={handleToggleThought}
            onToggleActivity={handleToggleActivity}
            onConfirmRequest={handleConfirmRequest}
            onCancelRequest={handleCancelRequest}
            onSelectRequest={handleSelectRequest}
            onRetryFailedTurn={handleRetryFailedTurn}
          />
        )}
        {statusDescription ? (
          <div className="mt-3 ml-2 border-l border-border-ide/80 pl-3">
            <div className="rounded-lg border border-cyan-400/20 bg-cyan-500/5 px-3 py-2 text-[11px] text-text-secondary">
              <div className="flex items-center gap-2">
                {isRunning && !isPaused ? (
                  <LoaderCircle size={12} className="animate-spin text-cyan-400" />
                ) : null}
                <span>{statusDescription}</span>
              </div>
              {isPaused ? (
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    className="rounded border border-border-ide bg-bg-canvas px-2 py-1 text-[11px] text-text-primary transition-colors hover:bg-hover-bg"
                    onClick={resume}
                  >
                    继续执行
                  </button>
                  <span className="text-[10px] text-text-muted">
                    当前不会重复请求 planner 首轮模型。
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 border-t border-border-ide bg-bg-panel p-3">
        <AgentComposer
          value={draft}
          onChange={setDraft}
          onSend={handleSend}
          onCancel={handleCancelRun}
          isRunning={isRunning}
          disabled={modelBlocked}
          textareaRef={composerTextareaRef}
          attachments={pendingAttachments}
          onAddFiles={handleAddFiles}
          onRemoveAttachment={handleRemoveAttachment}
        />
      </div>
    </div>
  );
}
