import { useCallback, useMemo, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { FetchAIClient } from '@shenbi/editor-plugin-ai-chat';
import type { RunAttachmentInput } from '@shenbi/ai-contracts';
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
  const [statusText, setStatusText] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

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
  }, []);

  const run = useCallback(
    async (options: {
      history: AgentDisplayMessage[];
      prompt: string;
      attachments?: RunAttachmentInput[];
      model: string;
      thinkingEnabled: boolean;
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
      setStatusText('梳理需求与现状');

      try {
        return await loop.run({
          ...options,
          signal: controller.signal,
          onEvent: (event: AgentLoopEvent) => {
            if (event.type === 'done') {
              setStatusText(null);
            } else {
              setStatusText(describeRunnerStatus(event));
            }
            options.onEvent?.(event);
          },
        });
      } finally {
        if (controllerRef.current === controller) {
          controllerRef.current = null;
          setStatusText(null);
        }
        setIsRunning(false);
      }
    },
    [loop],
  );

  return {
    isRunning,
    statusText,
    run,
    cancel,
  };
}
