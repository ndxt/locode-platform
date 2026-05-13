import { describe, expect, it } from 'vitest'
import {
  extractAttachmentText,
  inferMimeType,
  isImageMime,
} from '../packages/node/src/runtime/attachmentExtractors.js'

describe('attachment extractors', () => {
  it('extracts plain text attachments by extension and MIME type', async () => {
    await expect(extractAttachmentText(Buffer.from('hello'), 'notes.txt')).resolves.toEqual({
      text: 'hello',
      extracted: true,
    })
    await expect(extractAttachmentText(Buffer.from('{"ok":true}'), 'payload.bin', 'application/json')).resolves.toEqual({
      text: '{"ok":true}',
      extracted: true,
    })
  })

  it('classifies image attachments without text extraction', async () => {
    expect(inferMimeType('photo.png', 'image')).toBe('image/png')
    expect(isImageMime('image/png')).toBe(true)

    await expect(extractAttachmentText(Buffer.from([1, 2, 3]), 'photo.png', 'image/png')).resolves.toEqual({
      text: '',
      extracted: false,
      error: 'No text extractor is available for this attachment type.',
    })
  })

  it('reports unsupported binary attachments as not extracted', async () => {
    await expect(extractAttachmentText(Buffer.from([1, 2, 3]), 'archive.bin')).resolves.toEqual({
      text: '',
      extracted: false,
      error: 'No text extractor is available for this attachment type.',
    })
  })
})
