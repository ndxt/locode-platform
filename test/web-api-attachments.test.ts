import { describe, expect, it } from 'vitest'
import { app } from '../apps/web-api/src/server.js'

describe('web-api attachment extraction', () => {
  it('extracts text from binary request bodies', async () => {
    const response = await app.request('/api/attachments/extract-text?name=notes.txt&mimeType=text%2Fplain', {
      method: 'POST',
      body: new TextEncoder().encode('hello from attachment'),
    })

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      text: 'hello from attachment',
      extracted: true,
    })
  })

  it('validates file names and attachment extraction size', async () => {
    const missingName = await app.request('/api/attachments/extract-text', {
      method: 'POST',
      body: new Uint8Array([1]),
    })
    expect(missingName.status).toBe(400)
    await expect(missingName.json()).resolves.toEqual({ error: 'name is required' })

    const tooLarge = await app.request('/api/attachments/extract-text?name=large.doc', {
      method: 'POST',
      headers: { 'content-length': String(51 * 1024 * 1024) },
      body: new Uint8Array([1]),
    })
    expect(tooLarge.status).toBe(413)
    await expect(tooLarge.json()).resolves.toEqual({
      error: 'Attachment exceeds max extraction bytes (52428800).',
    })
  })
})
