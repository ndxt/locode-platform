import type { ModelContextMessageSource, ModelContextProjection, ModelRequest } from './types.js';
import type { CreateModelAdapterOptions } from './modelFactory.js';
import { buildAnthropicRequestBody } from './anthropicModel.js';
import { resolveModelProviderProfile } from './modelProfiles/registry.js';
import { toOpenAIMessages, toOpenAITool, toOpenAIResponsesTool } from './modelRequest.js';
import { appendWebSearchSystemPrompt, resolveWebSearchConfig } from './modelWebSearch.js';

/** Reuse the outbound serializers, including tool-pair admission and reasoning replay. */
export function projectModelContext(
  options: CreateModelAdapterOptions,
  request: ModelRequest,
): ModelContextProjection {
  const model = request.model ?? options.model;
  const messageSources: ModelContextMessageSource[] = [];
  if (options.apiFormat === 'anthropic') {
    const body = buildAnthropicRequestBody(options, request, model, messageSources);
    return {
      system: body.system,
      messages: body.messages as unknown[],
      tools: (body.tools as unknown[] | undefined) ?? [],
      messageSources,
    };
  }
  const profile = resolveModelProviderProfile({
    provider: options.provider ?? stringValue(request.metadata?.provider),
    baseURL: options.baseURL ?? '',
    model,
    profile: options.profile,
  });
  const webSearch = resolveWebSearchConfig({
    options: options.webSearch,
    profile,
    model,
    baseURL: options.baseURL ?? '',
  });
  const system = appendWebSearchSystemPrompt(request.system, webSearch);
  const responses = webSearch?.mode === 'responses_web_search';
  const messages = toOpenAIMessages(
    system,
    request.messages,
    {
      profile,
      replayReasoningContent: options.replayReasoningContent,
    },
    messageSources,
  );
  return {
    system,
    messages: messages.slice(1),
    tools: responses
      ? [{ type: 'web_search' }, ...request.tools.map(toOpenAIResponsesTool)]
      : request.tools.map(toOpenAITool),
    reasoningFields: [profile.reasoning?.replayField ?? 'reasoning_content'],
    messageSources: messageSources.slice(1),
  };
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
