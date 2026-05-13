import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

type ReadAttachmentInput = {
  id?: string
  offset?: number
  limit?: number
}

type SearchAttachmentsInput = {
  query?: string
  max_results?: number
}

export function createListAttachmentsTool(): RuntimeTool {
  return {
    name: 'ListAttachments',
    description: 'Lists files, documents, and images attached to the current session. Use this before ReadAttachment when the attachment id is unknown.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    async *execute(_input, context) {
      const store = context.services.attachmentStore
      if (!store) return toolError('Attachments are not enabled.')
      const records = await store.list()
      if (records.length === 0) return toolResult('No attachments are available.')
      return toolResult(
        records
          .map(record =>
            [
              `- ${record.id}: ${record.name}`,
              `type=${record.type}`,
              `bytes=${record.size}`,
              record.mimeType ? `mime=${record.mimeType}` : undefined,
              `textChars=${record.textChars}`,
              record.textExtracted ? 'text=available' : 'text=unavailable',
            ].filter(Boolean).join(' | '),
          )
          .join('\n'),
        { records },
      )
    },
  }
}

export function createReadAttachmentTool(): RuntimeTool {
  return {
    name: 'ReadAttachment',
    description: 'Reads extracted text from an attached file or document by attachment id. Use this built-in attachment/document reader for uploaded documents such as docx instead of Python, shell commands, filesystem paths, or subagents. Supports offset and limit line ranges.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Attachment id returned in the user message or by ListAttachments' },
        offset: { type: 'number', description: '1-based line number to start reading from' },
        limit: { type: 'number', description: 'Number of lines to read' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const store = context.services.attachmentStore
      if (!store) return toolError('Attachments are not enabled.')
      const parsed = input as ReadAttachmentInput
      if (!parsed.id) return toolError('ReadAttachment failed: id is required.')
      try {
        const result = await store.readText(parsed.id, {
          offsetLine: parsed.offset ?? 1,
          limitLines: parsed.limit,
        })
        if (!result.content) {
          return toolResult(
            `Attachment ${result.record.id} has no extracted text. ${result.record.extractionError ?? ''}`.trim(),
            result,
          )
        }
        return toolResult(
          [
            `Attachment: ${result.record.name} (${result.record.id})`,
            `Lines ${result.startLine}-${result.startLine + result.content.split(/\r?\n/).length - 1} of ${result.totalLines}`,
            '',
            result.content,
          ].join('\n'),
          result,
        )
      } catch (error) {
        return toolError(error instanceof Error ? error.message : String(error))
      }
    },
  }
}

export function createSearchAttachmentsTool(): RuntimeTool {
  return {
    name: 'SearchAttachments',
    description: 'Searches extracted text from attached files and documents using local keyword matching. Use this for uploaded documents before asking another agent to inspect the file.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keyword or phrase to search for' },
        max_results: { type: 'number', description: 'Maximum number of matches to return' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const store = context.services.attachmentStore
      if (!store) return toolError('Attachments are not enabled.')
      const parsed = input as SearchAttachmentsInput
      if (!parsed.query) return toolError('SearchAttachments failed: query is required.')
      const matches = await store.search(parsed.query, { maxResults: parsed.max_results })
      if (matches.length === 0) return toolResult('No attachment matches found.', { matches })
      return toolResult(
        matches
          .map(match => `- ${match.record.id} ${match.record.name} @ char ${match.index}: ${match.snippet}`)
          .join('\n'),
        { matches },
      )
    },
  }
}
