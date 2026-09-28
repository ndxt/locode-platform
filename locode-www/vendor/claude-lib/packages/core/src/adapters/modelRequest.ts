import type { ModelContextMessageSource, ModelRequest } from './types.js';
import { runtimeMessageContextSource } from './contextSource.js';
import type { ModelProviderProfile } from './modelProfiles/types.js';
import type { RuntimeContentBlock, RuntimeMessage } from '../protocol/events.js';
import type { RuntimeToolSchema } from '../protocol/tools.js';
import { isRawToolInput } from '../tools/toolInputAdmission.js';
import type { OpenAICompatibleModelAdapterOptions } from './model.js';
import {
  applyChatWebSearchOptions,
  resolveWebSearchConfig,
  type ResolvedWebSearchConfig,
} from './modelWebSearch.js';
import { applyChatThinkingOptions, applyResponsesThinkingOptions } from './modelThinking.js';

export function buildRequestBody(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
  request: ModelRequest,
  model: string,
  messages: unknown[],
  tools: unknown[],
): Record<string, unknown> {
  const body = {
    model,
    stream: true,
    ...(resolveIncludeUsage(options, profile) === false
      ? {}
      : { stream_options: { include_usage: true } }),
    messages,
    tools,
    ...(request.tools.length > 0
      ? { tool_choice: resolveToolChoice(options, profile, request) }
      : {}),
    ...(options.maxTokens !== undefined
      ? { [resolveMaxTokensField(options, profile)]: options.maxTokens }
      : {}),
    ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
    ...(options.topP !== undefined ? { top_p: options.topP } : {}),
  };
  const withWebSearch = applyChatWebSearchOptions(
    body,
    resolveWebSearchConfig({
      options: options.webSearch,
      profile,
      model,
      baseURL: options.baseURL,
    }),
  );
  return applyChatThinkingOptions(withWebSearch, {
    profile,
    request,
    model,
    baseURL: options.baseURL,
  });
}

export function buildResponsesRequestBody(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
  request: ModelRequest,
  model: string,
  input: unknown[],
  tools: unknown[],
  webSearch: ResolvedWebSearchConfig,
): Record<string, unknown> {
  const body = {
    model,
    stream: true,
    input,
    tools: [{ type: 'web_search' }, ...tools],
    ...(options.maxTokens !== undefined ? { max_output_tokens: options.maxTokens } : {}),
    ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
    ...(options.topP !== undefined ? { top_p: options.topP } : {}),
    ...((request.toolChoice ?? options.toolChoice ?? profile.request?.toolChoice)
      ? { tool_choice: request.toolChoice ?? options.toolChoice ?? profile.request?.toolChoice }
      : {}),
    ...(webSearch.forcedSearch !== undefined || webSearch.searchOptions
      ? {
          search_options: {
            ...(webSearch.searchOptions ?? {}),
            ...(webSearch.forcedSearch !== undefined
              ? { forced_search: webSearch.forcedSearch }
              : {}),
          },
        }
      : {}),
  };
  return applyResponsesThinkingOptions(body, {
    profile,
    request,
    model,
    baseURL: options.baseURL,
  });
}

export function resolveMaxTokensField(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
): 'max_tokens' | 'max_completion_tokens' {
  return options.maxTokensField ?? profile.request?.maxTokensField ?? 'max_tokens';
}

export function resolveToolChoice(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
  request: ModelRequest,
): unknown {
  const choice = request.toolChoice ?? options.toolChoice ?? profile.request?.toolChoice ?? 'auto';
  // Directed recovery still admits only its designated tool after the response.
  // Do not send a provider-unsupported enum and lose that recovery to HTTP 400.
  return choice === 'required' && profile.request?.supportsRequiredToolChoice === false
    ? 'auto'
    : choice;
}

export function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function toOpenAITool(tool: RuntimeToolSchema): unknown {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    },
  };
}

export function toOpenAIResponsesTool(tool: RuntimeToolSchema): unknown {
  return {
    type: 'function',
    name: tool.name,
    description: tool.description,
    parameters: tool.inputSchema,
  };
}

export function toOpenAIMessages(
  system: string,
  messages: RuntimeMessage[],
  options: {
    profile: ModelProviderProfile;
    replayReasoningContent?: boolean;
  },
  messageSources?: ModelContextMessageSource[],
): unknown[] {
  const out: unknown[] = [{ role: 'system', content: system }];
  messageSources?.push({ source: 'unattributed' });
  const append = (value: unknown, source: RuntimeMessage) => {
    out.push(value);
    messageSources?.push({ source: runtimeMessageContextSource(source) });
  };

  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    if (message.role === 'assistant') {
      const allToolCalls = (message.toolCalls ?? []).filter((call) => call.id && call.name);
      const ignoredToolCallIds = new Set(
        allToolCalls.filter((call) => isRawToolInput(call.input)).map((call) => call.id),
      );
      const toolCalls = allToolCalls.filter((call) => !ignoredToolCallIds.has(call.id));
      const hasText = typeof message.content === 'string' && message.content.length > 0;
      if (!hasText && toolCalls.length === 0) continue;

      const toolResultGroup =
        toolCalls.length > 0
          ? collectImmediateToolResults(
              messages,
              index,
              toolCalls.map((call) => call.id),
              ignoredToolCallIds,
            )
          : undefined;
      if (toolCalls.length > 0 && !toolResultGroup?.complete) {
        if (hasText) {
          append(
            {
              role: 'assistant',
              content: message.content,
            },
            message,
          );
        }
        continue;
      }

      const reasoningContent = reasoningContentFromMessage(message);
      const replayField = reasoningReplayField(
        message,
        options.profile,
        options.replayReasoningContent,
      );
      const openAIMessage: Record<string, unknown> = {
        role: 'assistant',
        content: hasText ? message.content : null,
      };
      if (
        replayField &&
        (reasoningContent !== undefined ||
          shouldReplayEmptyToolCallReasoning(message, options.profile))
      ) {
        openAIMessage[replayField] = reasoningContent ?? '';
      }
      if (toolCalls.length > 0) {
        openAIMessage.tool_calls = toolCalls.map((call) => {
          return {
            id: call.id,
            type: 'function',
            function: {
              name: call.name,
              arguments: JSON.stringify(call.input ?? {}),
            },
          };
        });
      }
      append(openAIMessage, message);
      if (toolResultGroup?.complete) {
        for (const toolMessage of toolResultGroup.messages) {
          append(
            {
              role: 'tool',
              tool_call_id: toolMessage.toolCallId,
              content: toolMessage.content,
            },
            toolMessage,
          );
        }
        index = toolResultGroup.endIndex;
      }
      continue;
    }

    if (message.role === 'tool') {
      continue;
    }

    append(
      {
        role: message.role,
        content: message.contentBlocks?.length
          ? toOpenAIContentBlocks(message.contentBlocks)
          : message.content,
      },
      message,
    );
  }

  return out;
}

function collectImmediateToolResults(
  messages: RuntimeMessage[],
  assistantIndex: number,
  toolCallIds: string[],
  ignoredToolCallIds: ReadonlySet<string> = new Set(),
): { complete: boolean; messages: RuntimeMessage[]; endIndex: number } {
  const expected = new Set(toolCallIds);
  const seen = new Set<string>();
  const toolMessages: RuntimeMessage[] = [];
  let index = assistantIndex + 1;

  while (index < messages.length) {
    const candidate = messages[index];
    if (candidate.role !== 'tool') break;
    const id = candidate.toolCallId;
    if (id && ignoredToolCallIds.has(id)) {
      index += 1;
      continue;
    }
    if (!id || !expected.has(id) || seen.has(id)) break;
    seen.add(id);
    toolMessages.push(candidate);
    index += 1;
    if (seen.size === expected.size) {
      return { complete: true, messages: toolMessages, endIndex: index - 1 };
    }
  }

  return { complete: false, messages: [], endIndex: assistantIndex };
}

function resolveIncludeUsage(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
): boolean {
  return options.includeUsage ?? profile.request?.includeUsage ?? true;
}

function toOpenAIContentBlocks(blocks: RuntimeContentBlock[]): unknown[] {
  return blocks.map((block) => {
    if (block.type === 'text') return { type: 'text', text: block.text };
    return {
      type: 'image_url',
      image_url: {
        url: block.data ? `data:${block.mimeType ?? 'image/png'};base64,${block.data}` : block.uri,
      },
    };
  });
}

function reasoningReplayField(
  message: RuntimeMessage,
  profile: ModelProviderProfile,
  override?: boolean,
): string | undefined {
  const replay =
    override === true
      ? 'always'
      : override === false
        ? 'never'
        : (profile.reasoning?.replay ?? 'never');
  if (replay === 'never') return undefined;
  if (replay === 'assistant_tool_calls' && !message.toolCalls?.length) return undefined;
  return profile.reasoning?.replayField ?? 'reasoning_content';
}

function reasoningContentFromMessage(message: RuntimeMessage): string | undefined {
  const value = message.metadata?.reasoningContent;
  return typeof value === 'string' ? value : undefined;
}

function shouldReplayEmptyToolCallReasoning(
  message: RuntimeMessage,
  profile: ModelProviderProfile,
): boolean {
  return Boolean(
    message.toolCalls?.length && profile.reasoning?.replayEmptyToolCallReasoning === true,
  );
}
