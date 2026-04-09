import React, { type ChangeEvent } from 'react';
import { BrushCleaning, LoaderCircle, Sparkles } from 'lucide-react';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  getPluginStorageAccess,
  type PluginContext,
  type PluginPersistenceService,
} from '@shenbi/editor-plugin-api';
import type { AgentChatClient } from '../agent/agent-loop';
import type {
  AgentDisplayMessage,
  AgentSummaryChangeKind,
  AgentSummaryDocType,
  AgentSummaryFileChange,
  AgentTurnSummary,
  AgentTurnStatus,
} from '../agent/types';
import { useAgentModels } from '../hooks/useAgentModels';
import { useAgentRunner } from '../hooks/useAgentRunner';
import { useAgentSession } from '../hooks/useAgentSession';
import { AgentComposer } from './AgentComposer';
import { AgentMessageList } from './AgentMessageList';
import { ModelSelector } from './ModelSelector';

export interface AgentPanelProps {
  pluginContext?: PluginContext;
  client?: AgentChatClient;
}

const DEBUG_LOG_NAMESPACE = 'ai-chat-agent';
const DEBUG_LOG_KEY_PREFIX = 'debug-log:';

interface AgentTurnDebugLog {
  version: 1;
  name: string;
  createdAt: string;
  prompt: string;
  model: string;
  thinkingEnabled: boolean;
  history: Array<Pick<AgentDisplayMessage, 'role' | 'content' | 'timestamp'>>;
  events: Array<{ timestamp: string; event: string; detail: Record<string, unknown> }>;
  result: {
    status: AgentTurnStatus;
    stageLabel: string;
    assistantContent: string;
    changedFiles: AgentSummaryFileChange[];
  };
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

function describeStage(toolNameOrStatus: string): string {
  if (toolNameOrStatus === 'Analyzing request') {
    return '理解需求';
  }
  if (toolNameOrStatus.startsWith('Continuing after tool step')) {
    return '整理结果';
  }

  switch (toolNameOrStatus) {
    case 'list_files':
      return '检查已有文档';
    case 'read_json':
      return '读取已有文档';
    case 'create_json_file':
      return '创建文档';
    case 'delete_json_file':
      return '删除文档';
    case 'modify_json':
    case 'replace_json':
      return '更新文档';
    default:
      return '处理中';
  }
}

function describeToolAction(toolName: string): string {
  switch (toolName) {
    case 'list_files':
      return '正在检查已有文档';
    case 'read_json':
      return '正在读取已有文档';
    case 'create_json_file':
      return '正在创建文档';
    case 'delete_json_file':
      return '正在删除文档';
    case 'modify_json':
    case 'replace_json':
      return '正在更新文档';
    default:
      return `正在执行 ${toolName}`;
  }
}

function describeToolResult(toolName: string, ok: boolean, summary: string): string {
  const prefix = ok ? '已完成' : '执行失败';
  switch (toolName) {
    case 'list_files':
      return `${prefix}文档检查：${summary}`;
    case 'read_json':
      return `${prefix}文档读取：${summary}`;
    case 'create_json_file':
      return `${prefix}文档创建：${summary}`;
    case 'delete_json_file':
      return `${prefix}文档删除：${summary}`;
    case 'modify_json':
    case 'replace_json':
      return `${prefix}文档更新：${summary}`;
    default:
      return `${prefix}：${summary}`;
  }
}

function inferDocType(name: string, docType?: unknown): AgentSummaryDocType {
  if (docType === 'page' || docType === 'api' || docType === 'model') {
    return docType;
  }
  if (name.endsWith('.page.json.txt')) {
    return 'page';
  }
  if (name.endsWith('.api.json.txt')) {
    return 'api';
  }
  if (name.endsWith('.model.json.txt')) {
    return 'model';
  }
  return 'unknown';
}

function extractChangedFiles(
  toolName: string,
  output: unknown,
): AgentSummaryFileChange[] {
  const change: AgentSummaryChangeKind | null =
    toolName === 'create_json_file'
      ? 'created'
      : toolName === 'delete_json_file'
        ? 'deleted'
      : toolName === 'modify_json' || toolName === 'replace_json'
        ? 'modified'
        : null;
  if (!change || !output || typeof output !== 'object') {
    return [];
  }
  const candidates = [
    ...((output as { file?: unknown }).file !== undefined ? [(output as { file?: unknown }).file] : []),
    ...(Array.isArray((output as { files?: unknown }).files) ? (output as { files: unknown[] }).files : []),
  ];

  return candidates.flatMap((file) => {
    if (!file || typeof file !== 'object') {
      return [];
    }
    const fileId = typeof (file as { fileId?: unknown }).fileId === 'string'
      ? (file as { fileId: string }).fileId
      : '';
    const name = typeof (file as { name?: unknown }).name === 'string'
      ? (file as { name: string }).name
      : '';
    if (!fileId || !name) {
      return [];
    }
    return [{
      fileId,
      name,
      docType: inferDocType(name, (file as { docType?: unknown }).docType),
      change,
    }];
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

function buildOutcome(status: AgentTurnStatus, changedFiles: AgentSummaryFileChange[]): string {
  if (status === 'completed_no_writes') {
    return '本轮已回复分析结果，但没有实际创建、修改或删除文档。';
  }
  if (status === 'cancelled') {
    return changedFiles.length > 0
      ? `本轮已取消，但已完成${summarizeChangeActions(changedFiles)}。`
      : '本轮已取消，未继续执行后续文档操作。';
  }
  if (status === 'failed') {
    return changedFiles.length > 0
      ? `本轮未完整完成，但已完成${summarizeChangeActions(changedFiles)}。`
      : '本轮未完整完成，暂时没有成功创建、修改或删除文档。';
  }

  return `本轮已${summarizeChangeActions(changedFiles)}。`;
}

function buildNextSuggestions(prompt: string, changedFiles: AgentSummaryFileChange[]): string[] {
  const allDeleted = changedFiles.length > 0 && changedFiles.every((file) => file.change === 'deleted');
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
  return [
    'ai-agent-turn',
    `${date.getFullYear()}${padTimestampPart(date.getMonth() + 1)}${padTimestampPart(date.getDate())}`,
    `${padTimestampPart(date.getHours())}${padTimestampPart(date.getMinutes())}${padTimestampPart(date.getSeconds())}${padTimestampPart(date.getMilliseconds(), 3)}`,
    Math.random().toString(36).slice(2, 8),
  ].join('-') + '.json';
}

function buildTurnSummary(
  status: AgentTurnStatus,
  prompt: string,
  changedFiles: AgentSummaryFileChange[],
  latestStage: string,
  debugLogName: string,
): AgentTurnSummary {
  return {
    status,
    stageLabel: latestStage,
    outcome: buildOutcome(status, changedFiles),
    changedFiles,
    nextSuggestions: buildNextSuggestions(prompt, changedFiles),
    notice: '以下总结基于本轮真实创建、修改或删除的 shadow docs。',
    debugLogName,
  };
}

async function persistDebugLog(
  persistence: PluginPersistenceService | undefined,
  log: AgentTurnDebugLog,
): Promise<void> {
  if (!persistence) {
    return;
  }
  await persistence.setJSON(DEBUG_LOG_NAMESPACE, `${DEBUG_LOG_KEY_PREFIX}${log.name}`, log);
}

export function AgentPanel({ pluginContext, client }: AgentPanelProps) {
  const storage = React.useMemo(() => getPluginStorageAccess(pluginContext ?? {}), [pluginContext]);
  const commands = React.useMemo(() => getPluginCommandAccess(pluginContext ?? {}), [pluginContext]);
  const feedback = React.useMemo(() => getPluginFeedbackAccess(pluginContext ?? {}), [pluginContext]);
  const persistence = storage.persistence;
  const { model, setModel, groups, isLoading, error } = useAgentModels(persistence);
  const {
    messages,
    thinkingEnabled,
    setThinkingEnabled,
    hydrated: sessionHydrated,
    addMessage,
    updateMessage,
    clearSession,
  } = useAgentSession(persistence);
  const { isRunning, statusText, run, cancel } = useAgentRunner(pluginContext, client);
  const [draft, setDraft] = React.useState('');
  const endRef = React.useRef<HTMLDivElement | null>(null);
  const activeToolMessageIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (typeof endRef.current?.scrollIntoView === 'function') {
      endRef.current.scrollIntoView({ block: 'end', behavior: 'smooth' });
    }
  }, [messages, statusText]);

  const modelBlocked = !sessionHydrated || isLoading || Boolean(error) || groups.length === 0;
  const statusDescription = describeStatus(statusText, isRunning);

  const handleClear = React.useCallback(async () => {
    if (isRunning) {
      return;
    }
    if (messages.length > 0) {
      const confirmMessage = '确认清空当前对话吗？这只会清空聊天记录，不会删除已生成的文件。';
      if (feedback.dialogs?.confirm) {
        const ok = await feedback.dialogs.confirm(confirmMessage);
        if (!ok) {
          return;
        }
      } else if (
        typeof window !== 'undefined' &&
        typeof window.confirm === 'function' &&
        !window.confirm(confirmMessage)
      ) {
        return;
      }
    }
    clearSession();
    setDraft('');
  }, [clearSession, feedback.dialogs, isRunning, messages.length]);

  const handleOpenFile = React.useCallback(
    (file: AgentSummaryFileChange) => {
      if (!commands.canExecute()) {
        return;
      }
      void commands.execute('tab.open', { fileId: file.fileId });
    },
    [commands],
  );

  const handleSend = React.useCallback(() => {
    const prompt = draft.trim();
    if (!prompt) {
      return;
    }
    if (!sessionHydrated) {
      return;
    }
    if (modelBlocked) {
      addMessage({
        role: 'system',
        content: error ?? 'Model list is not ready yet.',
      });
      return;
    }

    const history = [...messages];
    const debugLogName = createDebugLogName(Date.now());
    const debugEvents: AgentTurnDebugLog['events'] = [];
    let changedFiles = new Map<string, AgentSummaryFileChange>();
    let latestStage = '理解需求';
    let assistantContent = '';
    let finalized = false;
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
      const finalChangedFiles = Array.from(changedFiles.values());
      addMessage({
        role: 'summary',
        content: '',
        turnSummary: buildTurnSummary(status, prompt, finalChangedFiles, latestStage, debugLogName),
      });
      void persistDebugLog(persistence, {
        version: 1,
        name: debugLogName,
        createdAt: new Date().toISOString(),
        prompt,
        model,
        thinkingEnabled,
        history: history.map((message) => ({
          role: message.role,
          content: message.content,
          timestamp: message.timestamp,
        })),
        events: debugEvents,
        result: {
          status,
          stageLabel: latestStage,
          assistantContent,
          changedFiles: finalChangedFiles,
        },
      }).catch(() => {
        feedback.notifications?.warning?.(`调试日志保存失败：${debugLogName}`);
      });
    };

    recordDebugEvent('turn_started', {
      prompt,
      model,
      thinkingEnabled,
      historyCount: history.length,
    });
    addMessage({
      role: 'user',
      content: prompt,
    });
    activeToolMessageIdRef.current = null;
    const assistantMessageId = addMessage({
      role: 'assistant',
      content: '',
    });
    setDraft('');

    void run({
      history,
      prompt,
      model,
      thinkingEnabled,
      onEvent: (event) => {
        if (event.type === 'status') {
          latestStage = describeStage(event.message);
          recordDebugEvent('status', {
            message: event.message,
            stageLabel: latestStage,
          });
          return;
        }
        if (event.type === 'assistant_delta') {
          assistantContent = `${assistantContent}${event.delta}`;
          recordDebugEvent('assistant_delta', {
            delta: event.delta,
          });
          updateMessage(assistantMessageId, (previous) => ({
            ...previous,
            content: `${previous.content}${event.delta}`,
          }));
          return;
        }
        if (event.type === 'tool_call') {
          latestStage = describeStage(event.toolName);
          recordDebugEvent('tool_call', {
            toolName: event.toolName,
            input: event.input,
            stageLabel: latestStage,
          });
          activeToolMessageIdRef.current = addMessage({
            role: 'system',
            content: describeToolAction(event.toolName),
          });
          return;
        }
        if (event.type === 'tool_result') {
          latestStage = describeStage(event.toolName);
          recordDebugEvent('tool_result', {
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
          }
          const toolMessageId = activeToolMessageIdRef.current;
          if (toolMessageId) {
            updateMessage(toolMessageId, (previous) => ({
              ...previous,
              content: describeToolResult(event.toolName, event.ok, event.summary),
            }));
            activeToolMessageIdRef.current = null;
          } else {
            addMessage({
              role: 'system',
              content: describeToolResult(event.toolName, event.ok, event.summary),
            });
          }
          return;
        }
        if (event.type === 'error') {
          recordDebugEvent('error', {
            message: event.message,
            stageLabel: latestStage,
          });
          return;
        }
        if (event.type === 'done' && !event.content) {
          assistantContent = assistantContent || '本轮已完成。';
          recordDebugEvent('done', {
            content: assistantContent,
            stageLabel: latestStage,
          });
          updateMessage(assistantMessageId, (previous) => ({
            ...previous,
            content: previous.content || assistantContent,
          }));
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
            updateMessage(assistantMessageId, (previous) => ({
              ...previous,
              content: previous.content || finalContent,
            }));
          }
          finalizeTurn(changedFiles.size > 0 ? 'completed' : 'completed_no_writes');
        }
      },
    }).catch((runError: unknown) => {
      assistantContent =
        assistantContent ||
        (isAbortError(runError)
          ? '本轮已取消。'
          : `本轮执行未完整完成：${runError instanceof Error ? runError.message : '执行失败'}`);
      recordDebugEvent('run_error', {
        message: runError instanceof Error ? runError.message : '执行失败',
        isAbortError: isAbortError(runError),
        stageLabel: latestStage,
      });
      updateMessage(assistantMessageId, (previous) => ({
        ...previous,
        content: previous.content || assistantContent,
      }));
      finalizeTurn(isAbortError(runError) ? 'cancelled' : 'failed');
      activeToolMessageIdRef.current = null;
    });
  }, [
    addMessage,
    draft,
    error,
    feedback.notifications,
    messages,
    model,
    modelBlocked,
    persistence,
    run,
    sessionHydrated,
    thinkingEnabled,
    updateMessage,
  ]);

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
                thinkingEnabled ? 'translate-x-[18px] bg-white' : 'translate-x-[2px] bg-text-secondary'
              }`}
            />
          </div>
          <input
            type="checkbox"
            className="sr-only"
            checked={thinkingEnabled}
            onChange={(event: ChangeEvent<HTMLInputElement>) => setThinkingEnabled(event.target.checked)}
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
          <AgentMessageList messages={messages} onOpenFile={handleOpenFile} />
        )}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 border-t border-border-ide bg-bg-panel p-3">
        {statusDescription ? (
          <div className="mb-2 flex items-center gap-2 rounded border border-border-ide bg-bg-canvas px-3 py-2 text-[11px] text-text-secondary">
            {isRunning ? <LoaderCircle size={12} className="animate-spin text-cyan-400" /> : null}
            <span>{statusDescription}</span>
          </div>
        ) : null}
        <AgentComposer
          value={draft}
          onChange={setDraft}
          onSend={handleSend}
          onCancel={cancel}
          isRunning={isRunning}
          disabled={modelBlocked}
        />
      </div>
    </div>
  );
}
