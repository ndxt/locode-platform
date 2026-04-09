import { useCallback, useMemo, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { FetchAIClient } from '@shenbi/editor-plugin-ai-chat';
import type { AgentDisplayMessage, AgentLoopEvent } from '../agent/types';
import { AgentLoop, type AgentChatClient } from '../agent/agent-loop';
import { createBuiltinSkillRegistry } from '../skills/registry';
import { createDefaultToolRegistry } from '../tools/registry';
import type { AgentToolInteractions } from '../tools/types';

function describeRunnerStatus(event: AgentLoopEvent): string | null {
  if (event.type === 'status') {
    if (event.message === 'Analyzing request') {
      return '理解需求';
    }
    if (event.message.startsWith('Continuing after tool step')) {
      return '整理结果';
    }
    return '处理中';
  }
  if (event.type === 'tool_call') {
    switch (event.toolName) {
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
  if (event.type === 'tool_result') {
    return event.ok ? '整理结果' : `执行失败：${event.summary}`;
  }
  if (event.type === 'error') {
    return `执行失败：${event.message}`;
  }
  return null;
}

export function useAgentRunner(
  pluginContext?: PluginContext,
  client?: AgentChatClient,
  interactions?: AgentToolInteractions,
) {
  const [isRunning, setIsRunning] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  const loop = useMemo(
    () =>
      new AgentLoop({
        client: client ?? new FetchAIClient(),
        tools: createDefaultToolRegistry(pluginContext ?? {}, interactions),
        skills: createBuiltinSkillRegistry(),
      }),
    [client, interactions, pluginContext],
  );

  const cancel = useCallback(() => {
    controllerRef.current?.abort();
  }, []);

  const run = useCallback(
    async (options: {
      history: AgentDisplayMessage[];
      prompt: string;
      model: string;
      thinkingEnabled: boolean;
      onEvent?: (event: AgentLoopEvent) => void;
    }) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setIsRunning(true);
      setStatusText('理解需求');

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
