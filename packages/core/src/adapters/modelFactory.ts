import type { ModelAdapter } from './types.js'
import {
  createAnthropicCompatibleModelAdapter,
  type AnthropicCompatibleModelAdapterOptions,
} from './anthropicModel.js'
import {
  createOpenAICompatibleModelAdapter,
  type OpenAICompatibleModelAdapterOptions,
} from './model.js'

export type ModelApiFormat = 'openai' | 'anthropic'

export interface CreateModelAdapterOptions extends Omit<OpenAICompatibleModelAdapterOptions, 'baseURL'> {
  baseURL?: string
  apiFormat?: ModelApiFormat
  anthropicVersion?: AnthropicCompatibleModelAdapterOptions['anthropicVersion']
  anthropicBeta?: AnthropicCompatibleModelAdapterOptions['anthropicBeta']
}

export function createModelAdapter(options: CreateModelAdapterOptions): ModelAdapter {
  if (options.apiFormat === 'anthropic') {
    return createAnthropicCompatibleModelAdapter(options)
  }
  if (!options.baseURL) {
    throw new Error('baseURL is required for OpenAI-compatible model adapters.')
  }
  return createOpenAICompatibleModelAdapter({
    ...options,
    baseURL: options.baseURL,
  })
}
