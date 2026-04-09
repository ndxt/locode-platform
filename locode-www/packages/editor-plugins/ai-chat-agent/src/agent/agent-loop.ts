import type { ChatRequest, ThinkingConfig } from '@shenbi/ai-contracts';
import { Conversation } from './conversation';
import { buildSystemPrompt } from './prompt';
import { parseToolCall } from './tool-parser';
import type { AgentRunOptions } from './types';
import type { SkillRegistry } from '../skills/registry';
import type { ToolRegistry } from '../tools/registry';

export interface AgentChatClient {
  chatStream(
    request: ChatRequest,
    options?: { signal?: AbortSignal },
  ): AsyncIterable<{ delta: string }>;
}

export interface AgentLoopOptions {
  client: AgentChatClient;
  tools: ToolRegistry;
  skills: SkillRegistry;
  maxIterations?: number;
}

function stripThinkingArtifacts(text: string): string {
  const normalized = text
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<\/think>/gi, '')
    .replace(/<think>/gi, '')
    .trim();
  const paragraphs = normalized
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const isMetaParagraph = (paragraph: string) =>
    /现在应该直接(回复|回答)用户|现在需要(?:向)?用户|现在需要直接|用户要求|我已经完成了|should[\s\S]{0,80}(answer|reply|respond|provide)[\s\S]{0,40}user|direct(?:ly)?[\s\S]{0,20}(answer|reply|respond)[\s\S]{0,20}user/i.test(paragraph);
  const firstUserFacingIndex = paragraphs.findIndex((paragraph) => !isMetaParagraph(paragraph));
  if (firstUserFacingIndex >= 0) {
    return paragraphs.slice(firstUserFacingIndex).join('\n\n').trim();
  }
  return normalized;
}

function stripLeadingClosedThinkBlocks(text: string): string | null {
  let remaining = text;
  while (true) {
    const trimmed = remaining.trimStart();
    if (!trimmed.toLowerCase().startsWith('<think>')) {
      return remaining;
    }
    const closeIndex = trimmed.toLowerCase().indexOf('</think>');
    if (closeIndex === -1) {
      return null;
    }
    remaining = trimmed.slice(closeIndex + '</think>'.length);
  }
}

function detectResponseMode(responseText: string): 'assistant' | 'tool' | 'undecided' {
  const withoutLeadingThink = stripLeadingClosedThinkBlocks(responseText);
  if (withoutLeadingThink === null) {
    return 'undecided';
  }

  const trimmed = withoutLeadingThink.trimStart();
  if (!trimmed) {
    return 'undecided';
  }
  if (trimmed.startsWith('<tool')) {
    return 'tool';
  }
  if (trimmed.startsWith('<')) {
    return 'undecided';
  }
  return 'assistant';
}

export class AgentLoop {
  private readonly client: AgentChatClient;
  private readonly tools: ToolRegistry;
  private readonly skills: SkillRegistry;
  private readonly maxIterations: number;

  constructor(options: AgentLoopOptions) {
    this.client = options.client;
    this.tools = options.tools;
    this.skills = options.skills;
    this.maxIterations = options.maxIterations ?? 10;
  }

  async run(options: AgentRunOptions): Promise<string> {
    const conversation = new Conversation(
      buildSystemPrompt(this.skills, this.tools),
      options.history,
    );
    conversation.addUserMessage(options.prompt);

    const thinking: ThinkingConfig = {
      type: options.thinkingEnabled ? 'enabled' : 'disabled',
    };

    for (let iteration = 0; iteration < this.maxIterations; iteration += 1) {
      options.onEvent?.({
        type: 'status',
        message: iteration === 0 ? 'Analyzing request' : `Continuing after tool step ${iteration}`,
      });

      let responseText = '';
      let streamedAssistantText = '';
      let responseMode: 'assistant' | 'tool' | 'undecided' = 'undecided';
      for await (const chunk of this.client.chatStream(
        {
          messages: conversation.toChatMessages(),
          model: options.model,
          thinking,
          stream: true,
        },
        { ...(options.signal ? { signal: options.signal } : {}) },
      )) {
        responseText += chunk.delta;
        if (responseMode !== 'tool') {
          responseMode = detectResponseMode(responseText);
          if (responseMode === 'assistant') {
            const nextAssistantText = stripThinkingArtifacts(responseText);
            if (nextAssistantText.startsWith(streamedAssistantText)) {
              const delta = nextAssistantText.slice(streamedAssistantText.length);
              if (delta) {
                streamedAssistantText = nextAssistantText;
                options.onEvent?.({
                  type: 'assistant_delta',
                  delta,
                });
              }
            }
          }
        }
      }

      const parsedToolCall = parseToolCall(responseText);
      if (!parsedToolCall) {
        const finalText = stripThinkingArtifacts(responseText);
        if (finalText.startsWith(streamedAssistantText)) {
          const remainingDelta = finalText.slice(streamedAssistantText.length);
          if (remainingDelta) {
            options.onEvent?.({
              type: 'assistant_delta',
              delta: remainingDelta,
            });
          }
        } else if (finalText && !streamedAssistantText) {
          options.onEvent?.({
            type: 'assistant_delta',
            delta: finalText,
          });
        }
        if (finalText) {
          conversation.addAssistantMessage(finalText);
        }
        options.onEvent?.({ type: 'done', content: finalText });
        return finalText;
      }

      conversation.addAssistantMessage(parsedToolCall.raw);
      options.onEvent?.({
        type: 'tool_call',
        toolName: parsedToolCall.name,
        input: parsedToolCall.input,
      });

      try {
        const result = await this.tools.execute(parsedToolCall.name, parsedToolCall.input);
        conversation.addToolObservation(parsedToolCall.name, result.summary, result.output);
        options.onEvent?.({
          type: 'tool_result',
          toolName: parsedToolCall.name,
          ok: true,
          summary: result.summary,
          ...(result.output !== undefined ? { output: result.output } : {}),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Tool execution failed';
        conversation.addToolObservation(parsedToolCall.name, message, { error: message });
        options.onEvent?.({
          type: 'tool_result',
          toolName: parsedToolCall.name,
          ok: false,
          summary: message,
          output: { error: message },
        });
      }
    }

    const timeoutMessage = 'Agent stopped after reaching the maximum number of tool iterations';
    options.onEvent?.({ type: 'error', message: timeoutMessage });
    throw new Error(timeoutMessage);
  }
}
