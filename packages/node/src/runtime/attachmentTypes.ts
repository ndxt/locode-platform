import type {
  RuntimeAttachment,
  RuntimeContentBlock,
} from '@local/claude-code-agent-core/protocol/events'

export interface PreparedRuntimeAttachments {
  text: string
  contentBlocks?: RuntimeContentBlock[]
  records: AttachmentRecord[]
}

export interface AttachmentRecord {
  id: string
  hash: string
  type: RuntimeAttachment['type']
  name: string
  mimeType?: string
  size: number
  createdAt: string
  updatedAt: string
  sourceUri?: string
  blobPath: string
  textPath?: string
  textChars: number
  textExtracted: boolean
  extractionError?: string
  sessions: string[]
  summary: string
}
