import { useCallback, useMemo, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { FetchAIClient } from '@shenbi/editor-plugin-ai-chat';
import type { AgentDisplayMessage, AgentLoopEvent } from '../agent/types';
import { AgentLoop, type AgentChatClient } from '../agent/agent-loop';
import { createBuiltinSkillRegistry } from '../skills/registry';
import { createDefaultToolRegistry } from '../tools/registry';

export function useAgentRunner(pluginContext?: PluginContext, client?: AgentChatClient) {
  const [isRunning, setIsRunning] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  const loop = useMemo(
    () =>
      new AgentLoop({
        client: client ?? new FetchAIClient(),
        tools: createDefaultToolRegistry(pluginContext ?? {}),
        skills: createBuiltinSkillRegistry(),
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
      model: string;
      thinkingEnabled: boolean;
      onEvent?: (event: AgentLoopEvent) => void;
    }) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setIsRunning(true);
      setStatusText('Analyzing request');

      try {
        return await loop.run({
          ...options,
          signal: controller.signal,
          onEvent: (event: AgentLoopEvent) => {
            if (event.type === 'status') {
              setStatusText(event.message);
            } else if (event.type === 'tool_call') {
              setStatusText(`Running ${event.toolName}`);
            } else if (event.type === 'tool_result') {
              setStatusText(event.summary);
            } else if (event.type === 'done') {
              setStatusText(null);
            } else if (event.type === 'error') {
              setStatusText(event.message);
            }
            options.onEvent?.(event);
          },
        });
      } finally {
        if (controllerRef.current === controller) {
          controllerRef.current = null;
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
