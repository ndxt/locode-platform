import type { WebSearchSource } from './types.js'
import type { ModelProviderProfile, ProviderWebSearchMode } from './modelProfiles/types.js'

export type OpenAICompatibleWebSearchMode =
  | 'auto'
  | 'chat_enable_search'
  | 'chat_zhipu_web_search'
  | 'responses_web_search'

export interface ModelNativeWebSearchOptions {
  enabled?: boolean
  mode?: OpenAICompatibleWebSearchMode
  forcedSearch?: boolean
  searchOptions?: Record<string, unknown>
}

export interface OpenAICompatibleWebSearchOptions extends ModelNativeWebSearchOptions {}

export interface ResolvedWebSearchConfig {
  mode: ProviderWebSearchMode
  forcedSearch?: boolean
  searchOptions?: Record<string, unknown>
}

export function resolveWebSearchConfig(input: {
  options?: OpenAICompatibleWebSearchOptions
  profile: ModelProviderProfile
  model: string
  baseURL: string
}): ResolvedWebSearchConfig | undefined {
  const options = input.options
  if (!options || options.enabled === false) return undefined
  if (options.enabled !== true && !options.mode) return undefined

  const requestedMode = options.mode ?? 'auto'
  const resolvedMode =
    requestedMode === 'auto'
      ? resolveAutoWebSearchMode(input.profile, input.model, input.baseURL)
      : requestedMode
  if (!resolvedMode) return undefined
  if (resolvedMode === 'chat_zhipu_web_search' && input.profile.id !== 'zhipu') return undefined

  return {
    mode: resolvedMode,
    ...(options.forcedSearch !== undefined ? { forcedSearch: options.forcedSearch } : {}),
    ...(options.searchOptions ? { searchOptions: options.searchOptions } : {}),
  }
}

export function applyChatWebSearchOptions(
  body: Record<string, unknown>,
  config: ResolvedWebSearchConfig | undefined,
  researchQuery?: string,
): Record<string, unknown> {
  if (config?.mode === 'chat_zhipu_web_search') {
    return {
      ...body,
      tools: [
        ...(Array.isArray(body.tools) ? body.tools : []),
        {
          type: 'web_search',
          web_search: {
            ...(config.searchOptions ?? {}),
            ...(researchQuery ? { search_query: researchQuery } : {}),
            search_result: true,
          },
        },
      ],
    }
  }
  if (config?.mode !== 'chat_enable_search') return body
  const searchOptions = {
    ...(config.searchOptions ?? {}),
    ...(config.forcedSearch !== undefined ? { forced_search: config.forcedSearch } : {}),
  }
  return {
    ...body,
    enable_search: true,
    ...(Object.keys(searchOptions).length > 0 ? { search_options: searchOptions } : {}),
  }
}

export function webSearchSystemPromptBlock(): string {
  return [
    '',
    'Web Search rules:',
    '- Provider-native web search is available for this request.',
    '- Use web search for current events, recent data, live facts, and information beyond the model knowledge cutoff.',
    '- If web search is used, include a "Sources:" section at the end of the answer with relevant markdown links.',
    '- Use the current month and year when searching for recent documentation or current events.',
    '- If the user gives a specific URL, prefer WebFetch for that URL instead of searching for it.',
  ].join('\n')
}

export function appendWebSearchSystemPrompt(
  system: string,
  config: ResolvedWebSearchConfig | undefined,
): string {
  if (!config) return system
  return `${system}${webSearchSystemPromptBlock()}`
}

export function extractWebSearchSources(value: unknown): WebSearchSource[] {
  const sources: WebSearchSource[] = []
  const seen = new Set<string>()
  for (const candidate of sourceCandidates(value)) {
    const source = normalizeSource(candidate)
    if (!source || seen.has(source.url)) continue
    seen.add(source.url)
    sources.push(source)
  }
  return sources
}

export function extractWebSearchQuery(value: unknown): string | undefined {
  const record = objectValue(value)
  if (!record) return undefined
  return stringValue(record.query) ??
    stringValue(record.search_query) ??
    stringValue(record.searchQuery) ??
    nestedSearchQuery(record.web_search) ??
    nestedSearchQuery(record.tool_calls) ??
    queryFromChoices(record.choices) ??
    stringValue(objectValue(record.action)?.query) ??
    stringValue(objectValue(record.input)?.query)
}

function queryFromChoices(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined
  for (const choice of value) {
    const record = objectValue(choice)
    if (!record) continue
    const query =
      nestedSearchQuery(objectValue(record.delta)?.tool_calls) ??
      nestedSearchQuery(objectValue(record.message)?.tool_calls) ??
      nestedSearchQuery(objectValue(record.delta)?.web_search) ??
      nestedSearchQuery(objectValue(record.message)?.web_search)
    if (query) return query
  }
  return undefined
}

function nestedSearchQuery(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const query = nestedSearchQuery(item)
      if (query) return query
    }
    return undefined
  }
  const record = objectValue(value)
  return record ? stringValue(record.search_query) ?? stringValue(record.query) : undefined
}

function resolveAutoWebSearchMode(
  profile: ModelProviderProfile,
  model: string,
  baseURL: string,
): ProviderWebSearchMode | undefined {
  if (!matchesAutoBaseURL(profile, baseURL)) return undefined
  if (matchesAny(profile.webSearch?.responsesWebSearchModelPatterns, model)) {
    return 'responses_web_search'
  }
  if (matchesAny(profile.webSearch?.chatEnableSearchModelPatterns, model)) {
    return 'chat_enable_search'
  }
  return undefined
}

function matchesAutoBaseURL(profile: ModelProviderProfile, baseURL: string): boolean {
  const patterns = profile.webSearch?.autoBaseURLPatterns
  return !patterns?.length || matchesAny(patterns, baseURL)
}

function matchesAny(patterns: RegExp[] | undefined, value: string): boolean {
  return Boolean(patterns?.some(pattern => pattern.test(value)))
}

function sourceCandidates(value: unknown): unknown[] {
  const record = objectValue(value)
  if (!record) return []
  const out: unknown[] = []
  collectNestedSearchResults(out, record.web_search)
  collectNestedSearchResults(out, record.web_search_results)
  collectArray(out, record.search_results)
  collectArray(out, record.searchResults)
  collectArray(out, objectValue(record.search_info)?.search_results)
  collectArray(out, objectValue(record.searchInfo)?.searchResults)
  collectArray(out, objectValue(record.output)?.search_results)
  collectArray(out, objectValue(objectValue(record.output)?.search_info)?.search_results)
  collectNestedSearchResults(out, record.tool_calls)
  const response = objectValue(record.response)
  collectArray(out, response?.search_results)
  collectArray(out, objectValue(response?.search_info)?.search_results)
  collectArray(out, objectValue(record.delta)?.annotations)
  collectArray(out, objectValue(record.message)?.annotations)
  collectArray(out, record.annotations)

  const choices = Array.isArray(record.choices) ? record.choices : []
  for (const choice of choices) {
    const choiceRecord = objectValue(choice)
    if (!choiceRecord) continue
    collectArray(out, objectValue(choiceRecord.delta)?.search_results)
    collectArray(out, objectValue(objectValue(choiceRecord.delta)?.search_info)?.search_results)
    collectArray(out, objectValue(choiceRecord.message)?.search_results)
    collectArray(out, objectValue(objectValue(choiceRecord.message)?.search_info)?.search_results)
    collectArray(out, objectValue(choiceRecord.delta)?.annotations)
    collectArray(out, objectValue(choiceRecord.message)?.annotations)
    collectNestedSearchResults(out, objectValue(choiceRecord.delta)?.web_search)
    collectNestedSearchResults(out, objectValue(choiceRecord.message)?.web_search)
    collectNestedSearchResults(out, objectValue(choiceRecord.delta)?.tool_calls)
    collectNestedSearchResults(out, objectValue(choiceRecord.message)?.tool_calls)
  }

  const output = Array.isArray(record.output) ? record.output : []
  for (const item of output) {
    const itemRecord = objectValue(item)
    if (!itemRecord) continue
    collectArray(out, itemRecord.search_results)
    collectArray(out, itemRecord.results)
    collectArray(out, itemRecord.annotations)
    collectContentSourceCandidates(out, itemRecord.content)
  }
  const responseOutput = Array.isArray(response?.output) ? response.output : []
  for (const item of responseOutput) {
    const itemRecord = objectValue(item)
    if (!itemRecord) continue
    collectArray(out, itemRecord.search_results)
    collectArray(out, itemRecord.results)
    collectArray(out, itemRecord.annotations)
    collectContentSourceCandidates(out, itemRecord.content)
  }

  collectContentSourceCandidates(out, record.content)
  collectArray(out, record.results)
  return out
}

function collectNestedSearchResults(out: unknown[], value: unknown, depth = 0): void {
  if (depth > 3) return
  if (Array.isArray(value)) {
    for (const item of value) collectNestedSearchResults(out, item, depth + 1)
    return
  }
  const record = objectValue(value)
  if (!record) return
  for (const key of ['search_result', 'search_results', 'results']) {
    const nested = record[key]
    if (Array.isArray(nested)) out.push(...nested)
    else if (nested && typeof nested === 'object')
      collectNestedSearchResults(out, nested, depth + 1)
  }
  if (stringValue(record.link) || stringValue(record.url) || stringValue(record.uri)) out.push(record)
}

function collectContentSourceCandidates(out: unknown[], content: unknown): void {
  if (!Array.isArray(content)) return
  for (const item of content) {
    const record = objectValue(item)
    if (!record) continue
    collectArray(out, record.annotations)
    collectArray(out, record.search_results)
    collectArray(out, record.results)
  }
}

function collectArray(out: unknown[], value: unknown): void {
  if (Array.isArray(value)) out.push(...value)
}

function normalizeSource(value: unknown): WebSearchSource | undefined {
  const record = objectValue(value)
  if (!record) return undefined
  const url = stringValue(record.url) ??
    stringValue(record.link) ??
    stringValue(record.uri) ??
    stringValue(objectValue(record.url_citation)?.url)
  if (!url) return undefined
  return {
    url,
    title:
      stringValue(record.title) ??
      stringValue(record.name) ??
      stringValue(objectValue(record.url_citation)?.title),
    snippet:
      stringValue(record.snippet) ??
      stringValue(record.summary) ??
      stringValue(record.text) ??
      stringValue(record.content),
    siteName: stringValue(record.site_name) ?? stringValue(record.siteName),
    index: numberValue(record.index),
  }
}

function objectValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}
