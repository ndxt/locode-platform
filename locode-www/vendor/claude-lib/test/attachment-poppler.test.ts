import path from 'node:path'
import { access, readFile } from 'node:fs/promises'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }))
vi.mock('node:child_process', () => ({
  execFile: Object.assign(execute, { [Symbol.for('nodejs.util.promisify.custom')]: execute }),
}))
import { extractAttachmentText } from '../packages/node/src/runtime/attachmentExtractors.js'

afterEach(() => { vi.unstubAllEnvs(); execute.mockReset() })

describe('Poppler extraction boundary', () => {
  it('uses a private fixed input path and bounded literal argv, then removes the temporary file', async () => {
    vi.stubEnv('LOCODE_PDF_TEXT_EXTRACTOR', 'poppler')
    vi.stubEnv('LOCODE_PDFTOTEXT_PATH', '/authorized/tools/pdftotext')
    const bytes = Buffer.from('%PDF-synthetic')
    let input = ''
    execute.mockImplementation(async (binary, args, options) => {
      expect(binary).toBe('/authorized/tools/pdftotext')
      expect(args.slice(0, 2)).toEqual(['-enc', 'UTF-8'])
      input = args[2]
      expect(path.basename(input)).toBe('input.pdf')
      expect(args[3]).toBe('-')
      expect(options.shell).toBeUndefined()
      expect(options.timeout).toBe(30_000)
      expect(options.maxBuffer).toBe(16 * 1024 * 1024)
      expect(await readFile(input)).toEqual(bytes)
      return { stdout: '中文合成文本', stderr: '' }
    })
    await expect(extractAttachmentText(bytes, 'name;echo unwanted.pdf')).resolves.toEqual({ text: '中文合成文本', extracted: true })
    await expect(access(path.dirname(input))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('cleans up a failed child process and accepts the next attachment', async () => {
    vi.stubEnv('LOCODE_PDF_TEXT_EXTRACTOR', 'poppler')
    let failedDirectory = ''
    execute.mockImplementationOnce(async (_binary, args) => {
      failedDirectory = path.dirname(args[2])
      throw new Error('bounded child process failed')
    }).mockResolvedValueOnce({ stdout: 'recovered', stderr: '' })
    await expect(extractAttachmentText(Buffer.from('%PDF-bad'), 'bad.pdf')).resolves.toEqual({ text: '', extracted: false, error: 'bounded child process failed' })
    await expect(access(failedDirectory)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(extractAttachmentText(Buffer.from('%PDF-good'), 'good.pdf')).resolves.toEqual({ text: 'recovered', extracted: true })
  })
})
