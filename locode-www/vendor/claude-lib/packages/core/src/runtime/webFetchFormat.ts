import type { WebFetchResult } from './services.js'

export function formatWebFetchResult(
  result: WebFetchResult,
  prompt: string,
  processed: string,
): string {
  if (result.type === 'redirect') {
    return [
      'REDIRECT DETECTED: The URL redirects to a different host.',
      '',
      `Original URL: ${result.originalUrl}`,
      `Redirect URL: ${result.redirectUrl}`,
      `Status: ${result.status} ${result.statusText}`,
      '',
      'To complete the request, call WebFetch again with the redirected URL.',
      `Prompt: ${prompt}`,
    ].join('\n')
  }
  return [
    processed,
    '',
    `[WebFetch metadata: url=${result.url}, finalUrl=${result.finalUrl}, status=${result.status}, bytes=${result.bytes}, contentType=${result.contentType || 'unknown'}${result.fromCache ? ', cache=hit' : ''}]`,
    result.persistedPath
      ? `[Binary content also saved to ${result.persistedPath} (${result.persistedSize ?? result.bytes} bytes).]`
      : '',
  ].filter(Boolean).join('\n')
}
