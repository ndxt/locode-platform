import type { ModelAdapter, ModelStreamEvent, WebSearchSource } from '../adapters/types.js';
import {
  ResearchSourceError,
  parseResearchPublicUrl,
  type ResearchSearchProvider,
} from './researchSources.js';

export interface ModelResearchSearchOptions {
  /** The existing configured host adapter, including its tracing, admission and usage reporting. */
  modelAdapter: ModelAdapter;
  model?: string;
  timeoutMs?: number;
}

/** Only native web_search events are search evidence. Model prose never becomes a citation. */
export function createModelResearchSearchProvider(
  options: ModelResearchSearchOptions,
): ResearchSearchProvider {
  const timeoutMs = options.timeoutMs ?? 60_000;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1)
    throw new ResearchSourceError(
      'RESEARCH_INPUT_INVALID',
      'Research search timeout must be a positive integer.',
    );
  return async ({ query, maxResults, domains, scope, signal }) => {
    signal?.throwIfAborted();
    if (
      typeof query !== 'string' ||
      !query.trim() ||
      query.length > 4_000 ||
      !Number.isSafeInteger(maxResults) ||
      maxResults < 1 ||
      maxResults > 25 ||
      !scope ||
      [scope.applicationId, scope.topUnit, scope.sessionId].some(
        (value) => typeof value !== 'string' || !value.trim(),
      ) ||
      typeof scope.ownerFingerprint !== 'string' ||
      !/^[a-f0-9]{64}$/.test(scope.ownerFingerprint) ||
      (domains &&
        (domains.length < 1 ||
          domains.length > 10 ||
          domains.some((value) => typeof value !== 'string' || !/^[a-z0-9.-]+$/i.test(value))))
    )
      throw new ResearchSourceError(
        'RESEARCH_INPUT_INVALID',
        'Native research search requires bounded input and trusted scope.',
      );
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    const timer = setTimeout(
      () =>
        controller.abort(
          new ResearchSourceError(
            'RESEARCH_SEARCH_FAILED',
            'Configured native search timed out.',
            true,
          ),
        ),
      timeoutMs,
    );
    const searches = new Map<
      string,
      { completed: boolean; sources: Map<string, WebSearchSource> }
    >();
    let iterator: AsyncIterator<ModelStreamEvent> | undefined;
    try {
      iterator = options.modelAdapter
        .stream({
          ...(options.model ? { model: options.model } : {}),
          system:
            'Search the requested domain information using the host configured native web search capability. Do not call any application or filesystem tools. If native search is unavailable, say so; do not invent citations. Search snippets are discovery evidence, not proof of a normative claim.',
          messages: [
            {
              id: 'research_search_query',
              role: 'user',
              content: `${query}\nReturn at most ${maxResults} relevant source citations.${domains?.length ? ` Restrict sources to these domains: ${domains.join(', ')}.` : ''}`,
            },
          ],
          tools: [],
          signal: controller.signal,
          metadata: {
            querySource: 'locode_research_search',
            researchQuery: query,
            applicationId: scope.applicationId,
            topUnit: scope.topUnit,
            sessionId: scope.sessionId,
            ownerFingerprint: scope.ownerFingerprint,
          },
        })
        [Symbol.asyncIterator]();
      while (true) {
        const next = await nextWithAbort(iterator, controller.signal);
        if (next.done) break;
        const event = next.value;
        if (event.type === 'error')
          throw event.error instanceof Error ? event.error : new Error(String(event.error));
        if (event.type === 'tool_use_delta')
          throw new ResearchSourceError(
            'RESEARCH_SEARCH_FAILED',
            'Research search cannot request application tools.',
          );
        if (
          event.type !== 'web_search_start' &&
          event.type !== 'web_search_progress' &&
          event.type !== 'web_search_end'
        )
          continue;
        if (!searches.has(event.webSearchId) && searches.size >= 25)
          throw new ResearchSourceError(
            'RESEARCH_SEARCH_FAILED',
            'Native search exceeds its search-operation budget.',
          );
        const search = searches.get(event.webSearchId) ?? {
          completed: false,
          sources: new Map<string, WebSearchSource>(),
        };
        searches.set(event.webSearchId, search);
        if (event.type === 'web_search_end') search.completed = true;
        if (event.type !== 'web_search_start' && event.sources) {
          for (const source of event.sources) {
            if (search.sources.size >= maxResults) break;
            try {
              const url = parseResearchPublicUrl(source.url);
              if (
                domains &&
                !domains.some(
                  (domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`),
                )
              )
                continue;
              search.sources.set(url.toString(), {
                url: url.toString(),
                ...(typeof source.title === 'string' ? { title: source.title.slice(0, 512) } : {}),
                ...(typeof source.snippet === 'string'
                  ? { snippet: source.snippet.slice(0, 2_000) }
                  : {}),
              });
            } catch {
              /* An invalid citation does not grant fetch or tool access. */
            }
          }
        }
      }
      controller.signal.throwIfAborted();
      if (!searches.size)
        return {
          status: 'unsupported',
          reason:
            'The configured model service did not perform native web search for this request.',
        };
      if ([...searches.values()].some((search) => !search.completed))
        throw new ResearchSourceError(
          'RESEARCH_SEARCH_FAILED',
          'Native search did not return a completed search event.',
          true,
        );
      const sources = new Map<string, WebSearchSource>();
      for (const search of searches.values())
        for (const source of search.sources.values())
          if (sources.size < maxResults) sources.set(source.url, source);
      return { status: 'ok', sources: [...sources.values()] };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      void iterator?.return?.().catch(() => undefined);
    }
  };
}

async function nextWithAbort(
  iterator: AsyncIterator<ModelStreamEvent>,
  signal: AbortSignal,
): Promise<IteratorResult<ModelStreamEvent>> {
  signal.throwIfAborted();
  let abort: (() => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    abort = () =>
      reject(
        signal.reason instanceof Error ? signal.reason : new Error('Research search aborted.'),
      );
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    return await Promise.race([iterator.next(), aborted]);
  } finally {
    if (abort) signal.removeEventListener('abort', abort);
  }
}
