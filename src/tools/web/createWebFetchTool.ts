import { formatWebFetchResult, RuntimeWebFetchClient } from '../../runtime/webFetch.js'
import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

type WebFetchInput = {
  url?: string
  prompt?: string
}

export function createWebFetchTool(): RuntimeTool {
  return {
    name: 'WebFetch',
    description: [
      'Fetches content from a URL, converts HTML to markdown, and processes it with the prompt.',
      'Use for public web pages. Results may be summarized if content is large.',
      'HTTP URLs are upgraded to HTTPS. Cross-host redirects return a message asking to fetch the redirected URL explicitly.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Fully formed http or https URL to fetch' },
        prompt: { type: 'string', description: 'What information to extract or summarize from the fetched content' },
      },
      required: ['url', 'prompt'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const parsed = input as WebFetchInput
      if (!parsed.url) return toolError('WebFetch failed: url is required.')
      if (!parsed.prompt) return toolError('WebFetch failed: prompt is required.')
      if (!context.container.webFetch?.enabled) return toolError('WebFetch is not enabled.')

      const client = new RuntimeWebFetchClient({
        model: context.container.model,
        modelAdapter: context.container.adapters.model,
        options: context.container.webFetch,
      })
      try {
        const fetched = await client.fetch(parsed.url)
        if (fetched.type === 'redirect') {
          const message = formatWebFetchResult(fetched, parsed.prompt, '')
          return toolResult(message, fetched)
        }
        const processed = await client.applyPrompt(
          parsed.prompt,
          fetched.markdown,
          context.container.abortController.signal,
        )
        const result = formatWebFetchResult(fetched, parsed.prompt, processed)
        return toolResult(result, {
          ...fetched,
          result: processed,
        })
      } catch (error) {
        return toolError(error instanceof Error ? error.message : String(error))
      }
    },
  }
}
