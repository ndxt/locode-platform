import { useCallback, useMemo, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { FetchAIClient } from '@shenbi/editor-plugin-ai-chat';
import type {
  AgentTraceBreakpointPolicy,
  AppendAgentTraceClientEventRequest,
  RunAttachmentInput,
} from '@shenbi/ai-contracts';
import type {
  AgentDatabaseSelectionCandidate,
  AgentDatabaseSelectionResult,
  AgentDisplayMessage,
  AgentExecutionPlan,
  AgentExecutionTask,
  AgentLoopEvent,
} from '../agent/types';
import { AgentLoop, type AgentChatClient } from '../agent/agent-loop';
import { createPlannerSkillRegistry } from '../skills/registry';
import { createDefaultToolRegistry, createPlannerToolRegistry } from '../tools/registry';
import { appendAgentTraceClientEvent, createAgentTraceSession } from '../trace/api';
import { getAgentTraceClientState, setAgentTraceClientState } from '../trace/client-state';

function describeRunnerStatus(event: AgentLoopEvent): string | null {
  if (event.type === 'status') {
    const prefix =
      event.agentRole === 'planner'
        ? '规划专家'
        : event.agentRole === 'page-specialist'
          ? '页面专家'
          : event.agentRole === 'api-specialist'
            ? '接口专家'
            : event.agentRole === 'model-specialist'
              ? '模型专家'
              : event.agentRole === 'cleanup-specialist'
                ? '清理专家'
                : 'AI Agent';
    switch (event.message) {
      case 'Planning request':
        return '规划专家正在梳理需求与现状';
      case 'Preparing execution plan':
        return '规划专家正在整理执行计划';
      case 'Repairing execution plan':
        return '规划专家正在修正执行计划';
      case 'Waiting for execution confirmation':
        return '等待你确认执行';
      case 'Executing approved plan':
        return '正在执行已确认计划';
      case 'Starting specialist task':
        return `${prefix}正在执行任务`;
      case 'Repairing specialist response':
        return `${prefix}正在修正执行响应`;
      default:
        if (event.message.startsWith('Continuing planning after inspection')) {
          return '规划专家正在继续查看当前文档';
        }
        if (event.message.startsWith('Continuing specialist task')) {
          return `${prefix}正在继续执行任务`;
        }
        return '处理中';
    }
  }
  if (event.type === 'tool_call') {
    const prefix =
      event.agentRole === 'planner'
        ? '规划专家'
        : event.agentRole === 'page-specialist'
          ? '页面专家'
          : event.agentRole === 'api-specialist'
            ? '接口专家'
            : event.agentRole === 'model-specialist'
              ? '模型专家'
              : event.agentRole === 'cleanup-specialist'
                ? '清理专家'
                : 'AI Agent';
    switch (event.toolName) {
      case 'list_files':
        return `${prefix}正在查看当前文档`;
      case 'read_json':
        return `${prefix}正在读取已有文档`;
      case 'list_database_documents':
        return `${prefix}正在查看可用数据库`;
      case 'read_database_document':
        return `${prefix}正在读取目标数据库`;
      case 'create_json_file':
        return `${prefix}正在创建文档`;
      case 'delete_json_file':
        return `${prefix}正在删除文档`;
      case 'modify_json':
      case 'replace_json':
      case 'replace_database_document':
      case 'modify_database_document':
        return `${prefix}正在更新文档`;
      default:
        return '处理中';
    }
  }
  if (event.type === 'tool_result') {
    return event.ok ? '继续处理' : `执行失败：${event.summary}`;
  }
  if (event.type === 'error') {
    return `执行失败：${event.message}`;
  }
  return null;
}

export function useAgentRunner(pluginContext?: PluginContext, client?: AgentChatClient) {
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const resumeResolverRef = useRef<(() => void) | null>(null);
  const traceSessionIdRef = useRef<string | null>(null);

  const loop = useMemo(
    () =>
      new AgentLoop({
        client: client ?? new FetchAIClient(),
        plannerTools: createPlannerToolRegistry(pluginContext ?? {}),
        executionTools: createDefaultToolRegistry(pluginContext ?? {}),
        plannerSkills: createPlannerSkillRegistry(),
      }),
    [client, pluginContext],
  );

  const cancel = useCallback(() => {
    controllerRef.current?.abort();
    resumeResolverRef.current?.();
    resumeResolverRef.current = null;
  }, []);

  const resume = useCallback(() => {
    resumeResolverRef.current?.();
    resumeResolverRef.current = null;
  }, []);

  const reportTraceEvent = useCallback(
    async (
      sessionId: string | null,
      request: AppendAgentTraceClientEventRequest,
    ): Promise<void> => {
      if (!sessionId) {
        return;
      }
      try {
        await appendAgentTraceClientEvent(sessionId, request);
      } catch {
        // Observability should not block the main interaction path.
      }
    },
    [],
  );

  const run = useCallback(
    async (options: {
      history: AgentDisplayMessage[];
      prompt: string;
      attachments?: RunAttachmentInput[];
      model: string;
      thinkingEnabled: boolean;
      breakpointPolicy?: AgentTraceBreakpointPolicy;
      requestExecutionConfirmation?: (plan: AgentExecutionPlan) => Promise<'confirmed' | 'cancelled'>;
      requestDatabaseSelection?: (
        candidates: AgentDatabaseSelectionCandidate[],
        tasks: AgentExecutionTask[],
      ) => Promise<AgentDatabaseSelectionResult>;
      onEvent?: (event: AgentLoopEvent) => void;
    }) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setIsRunning(true);
      setIsPaused(false);
      setStatusText('梳理需求与现状');
      setAgentTraceClientState({
        runState: 'running',
        breakpointPolicy: options.breakpointPolicy ?? 'none',
      });

      let traceSessionId: string | null = null;
      try {
        const traceSession = await createAgentTraceSession({
          initialPrompt: options.prompt,
          taskSummary: options.prompt,
          model: options.model,
          breakpointPolicy: options.breakpointPolicy ?? 'none',
          ...(options.attachments && options.attachments.length > 0
            ? {
              attachments: options.attachments.map((attachment) => ({
                id: attachment.id,
                kind: attachment.kind,
                name: attachment.name,
                mimeType: attachment.mimeType,
                sizeBytes: attachment.sizeBytes,
              })),
            }
            : {}),
        });
        traceSessionId = traceSession.sessionId;
        traceSessionIdRef.current = traceSessionId;
        const traceClientState = getAgentTraceClientState();
        setAgentTraceClientState({
          currentSessionId: traceSessionId,
          runState: 'running',
          breakpointPolicy: options.breakpointPolicy ?? 'none',
          ...(!traceClientState.selectionPinnedByUser
            ? {
              selectedSessionId: traceSessionId,
              selectedTurnId: undefined,
              followCurrentSession: true,
              followCurrentTurn: true,
              selectionPinnedByUser: false,
            }
            : {}),
        });
      } catch {
        traceSessionId = null;
        traceSessionIdRef.current = null;
      }

      const emitLoopTraceEvent = (event: AgentLoopEvent) => {
        const sessionId = traceSessionIdRef.current;
        switch (event.type) {
          case 'status':
            void reportTraceEvent(sessionId, {
              event: {
                kind: 'status',
                role: event.agentRole,
                ...(event.taskId ? { taskId: event.taskId } : {}),
                summary: event.message,
              },
            });
            return;
          case 'thought_delta':
            void reportTraceEvent(sessionId, {
              event: {
                kind: 'thought_delta',
                role: event.agentRole,
                ...(event.taskId ? { taskId: event.taskId } : {}),
                summary: 'thinking delta',
                payload: { delta: event.delta },
              },
            });
            return;
          case 'thought_complete':
            void reportTraceEvent(sessionId, {
              event: {
                kind: 'thought_complete',
                role: event.agentRole,
                ...(event.taskId ? { taskId: event.taskId } : {}),
                summary: event.summary ?? 'thinking complete',
              },
            });
            return;
          case 'tool_call':
            void reportTraceEvent(sessionId, {
              event: {
                kind: 'tool_call',
                role: event.agentRole,
                ...(event.taskId ? { taskId: event.taskId } : {}),
                summary: event.toolName,
                payload: {
                  toolName: event.toolName,
                  input: event.input,
                },
              },
            });
            return;
          case 'tool_result':
            void reportTraceEvent(sessionId, {
              event: {
                kind: 'tool_result',
                role: event.agentRole,
                ...(event.taskId ? { taskId: event.taskId } : {}),
                summary: `${event.toolName}: ${event.summary}`,
                payload: {
                  toolName: event.toolName,
                  ok: event.ok,
                  summary: event.summary,
                  ...(event.output !== undefined ? { output: event.output as Record<string, unknown> } : {}),
                },
              },
            });
            return;
          case 'plan_parsed':
            void reportTraceEvent(sessionId, {
              event: {
                kind: 'plan_parsed',
                role: 'planner',
                summary: event.plan.summary,
                payload: {
                  summary: event.plan.summary,
                  tasks: event.plan.tasks as unknown as Record<string, unknown>[],
                },
              },
            });
            return;
          case 'repair_triggered':
            void reportTraceEvent(sessionId, {
              event: {
                kind: 'repair_triggered',
                role: event.agentRole,
                ...(event.taskId ? { taskId: event.taskId } : {}),
                summary: event.reason,
                payload: {
                  reason: event.reason,
                  repairPrompt: event.repairPrompt,
                  ...(event.turnId ? { turnId: event.turnId } : {}),
                },
              },
            });
            return;
          default:
            return;
        }
      };

      try {
        const result = await loop.run({
          ...options,
          ...(traceSessionId ? { traceSessionId } : {}),
          breakpointPolicy: options.breakpointPolicy ?? 'none',
          signal: controller.signal,
          ...(options.breakpointPolicy === 'after_planner_first_turn'
            ? {
              waitForPlannerResume: async (checkpoint: {
                responseText: string;
                preparedUserMessage?: string;
                thoughtText: string;
              }) => {
                setIsPaused(true);
                setStatusText('已暂停，等待继续执行');
                setAgentTraceClientState({
                  runState: 'paused',
                });
                await reportTraceEvent(traceSessionIdRef.current, {
                  event: {
                    kind: 'pause',
                    role: 'planner',
                    summary: 'planner 首轮已暂停',
                    payload: {
                      responseText: checkpoint.responseText,
                      ...(checkpoint.preparedUserMessage
                        ? { preparedUserMessage: checkpoint.preparedUserMessage }
                        : {}),
                      ...(checkpoint.thoughtText ? { thoughtText: checkpoint.thoughtText } : {}),
                    },
                  },
                });
                await new Promise<void>((resolve, reject) => {
                  resumeResolverRef.current = resolve;
                  const abortHandler = () => {
                    controller.signal.removeEventListener('abort', abortHandler);
                    reject(new DOMException('Aborted', 'AbortError'));
                  };
                  controller.signal.addEventListener('abort', abortHandler, { once: true });
                });
                resumeResolverRef.current = null;
                setIsPaused(false);
                setAgentTraceClientState({
                  runState: 'running',
                });
                await reportTraceEvent(traceSessionIdRef.current, {
                  event: {
                    kind: 'resume',
                    role: 'planner',
                    summary: '继续执行 planner 首轮结果',
                  },
                });
              },
            }
            : {}),
          onEvent: (event: AgentLoopEvent) => {
            if (event.type === 'done') {
              setStatusText(null);
            } else {
              setStatusText(describeRunnerStatus(event));
            }
            emitLoopTraceEvent(event);
            options.onEvent?.(event);
          },
        });
        await reportTraceEvent(traceSessionIdRef.current, {
          event: {
            kind: 'final_status',
            summary: 'completed',
            payload: { status: 'completed', content: result },
          },
        });
        return result;
      } catch (error) {
        const isAbort = error instanceof DOMException
          ? error.name === 'AbortError'
          : error instanceof Error
            ? error.name === 'AbortError'
            : false;
        await reportTraceEvent(traceSessionIdRef.current, {
          event: {
            kind: 'final_status',
            summary: isAbort ? 'cancelled' : 'failed',
            payload: {
              status: isAbort ? 'cancelled' : 'failed',
              ...(error instanceof Error ? { error: error.message } : {}),
            },
          },
        });
        throw error;
      } finally {
        resumeResolverRef.current = null;
        if (controllerRef.current === controller) {
          controllerRef.current = null;
          setStatusText(null);
        }
        setIsPaused(false);
        setIsRunning(false);
        setAgentTraceClientState({
          runState: 'idle',
        });
      }
    },
    [loop, reportTraceEvent],
  );

  return {
    isRunning,
    isPaused,
    statusText,
    run,
    cancel,
    resume,
    traceSessionId: traceSessionIdRef.current,
  };
}
