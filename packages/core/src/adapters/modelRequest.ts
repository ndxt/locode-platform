import type { ModelRequest } from './types.js'
import type { ModelProviderProfile } from './modelProfiles/types.js'
import type { RuntimeContentBlock, RuntimeMessage } from '../protocol/events.js'
import type { RuntimeToolSchema } from '../protocol/tools.js'
import type { OpenAICompatibleModelAdapterOptions } from './model.js'

export function buildRequestBody(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
  request: ModelRequest,
  model: string,
  messages: unknown[],
  tools: unknown[],
): Record<string, unknown> {
  return {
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
  }
}

export function resolveMaxTokensField(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
): 'max_tokens' | 'max_completion_tokens' {
  return options.maxTokensField ?? profile.request?.maxTokensField ?? 'max_tokens'
}

export function resolveToolChoice(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
  request: ModelRequest,
): unknown {
  return request.toolChoice ?? options.toolChoice ?? profile.request?.toolChoice ?? 'auto'
}

export function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

export function toOpenAITool(tool: RuntimeToolSchema): unknown {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    },
  }
}

export function toOpenAIMessages(
  system: string,
  messages: RuntimeMessage[],
  options: {
    profile: ModelProviderProfile
    replayReasoningContent?: boolean
  },
): unknown[] {
  const out: unknown[] = [{ role: 'system', content: system }]
  const activeToolCallIds = new Set<string>()

  for (const message of messages) {
    if (message.role === 'assistant') {
      const toolCalls = (message.toolCalls ?? []).filter(call => call.id && call.name)
      const hasText = typeof message.content === 'string' && message.content.length > 0
      if (!hasText && toolCalls.length === 0) continue

      const reasoningContent = reasoningContentFromMessage(message)
      const replayField = reasoningReplayField(message, options.profile, options.replayReasoningContent)
      const openAIMessage: Record<string, unknown> = {
        role: 'assistant',
        content: hasText ? message.content : null,
      }
      if (
        replayField &&
        (reasoningContent !== undefined ||
          shouldReplayEmptyToolCallReasoning(message, options.profile))
      ) {
        openAIMessage[replayField] = reasoningContent ?? ''
      }
      if (toolCalls.length > 0) {
        openAIMessage.tool_calls = toolCalls.map(call => {
          activeToolCallIds.add(call.id)
          return {
            id: call.id,
            type: 'function',
            function: {
              name: call.name,
              arguments: JSON.stringify(call.input ?? {}),
            },
          }
        })
      }
      out.push(openAIMessage)
      continue
    }

    if (message.role === 'tool') {
      if (!message.toolCallId || !activeToolCallIds.has(message.toolCallId)) continue
      out.push({
        role: 'tool',
        tool_call_id: message.toolCallId,
        content: message.content,
      })
      continue
    }

    out.push({
      role: message.role,
      content: message.contentBlocks?.length
        ? toOpenAIContentBlocks(message.contentBlocks)
        : message.content,
    })
  }

  return out
}

function resolveIncludeUsage(
  options: OpenAICompatibleModelAdapterOptions,
  profile: ModelProviderProfile,
): boolean {
  return options.includeUsage ?? profile.request?.includeUsage ?? true
}

function toOpenAIContentBlocks(blocks: RuntimeContentBlock[]): unknown[] {
  return blocks.map(block => {
    if (block.type === 'text') return { type: 'text', text: block.text }
    return {
      type: 'image_url',
      image_url: {
        url: block.data
          ? `data:${block.mimeType ?? 'image/png'};base64,${block.data}`
          : block.uri,
      },
    }
  })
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
        : profile.reasoning?.replay ?? 'never'
  if (replay === 'never') return undefined
  if (replay === 'assistant_tool_calls' && !message.toolCalls?.length) return undefined
  return profile.reasoning?.replayField ?? 'reasoning_content'
}

function reasoningContentFromMessage(message: RuntimeMessage): string | undefined {
  const value = message.metadata?.reasoningContent
  return typeof value === 'string' ? value : undefined
}

function shouldReplayEmptyToolCallReasoning(
  message: RuntimeMessage,
  profile: ModelProviderProfile,
): boolean {
  return Boolean(
    message.toolCalls?.length &&
      profile.reasoning?.replayEmptyToolCallReasoning === true,
  )
}
