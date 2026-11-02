import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
import type { RuntimeAttachment } from '@local/claude-code-agent-core'

const TEXT_EXTENSIONS = new Set([
  '.cjs',
  '.css',
  '.csv',
  '.cts',
  '.html',
  '.htm',
  '.js',
  '.json',
  '.jsx',
  '.md',
  '.mjs',
  '.mts',
  '.py',
  '.rb',
  '.rs',
  '.sass',
  '.scss',
  '.text',
  '.toml',
  '.ts',
  '.tsx',
  '.txt',
  '.xml',
  '.yaml',
  '.yml',
])

export async function extractAttachmentText(
  bytes: Buffer,
  name: string,
  mimeType?: string,
): Promise<{ text: string; extracted: boolean; error?: string }> {
  try {
    const ext = path.extname(name).toLowerCase()
    if (isTextMime(mimeType) || TEXT_EXTENSIONS.has(ext)) {
      return { text: bytes.toString('utf8'), extracted: true }
    }
    if (ext === '.docx' || mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
      const mammoth = await import('mammoth')
      const result = await mammoth.extractRawText({ buffer: bytes })
      return { text: result.value, extracted: true }
    }
    if (ext === '.doc' || mimeType === 'application/msword') {
      const { default: WordExtractor } = await import('word-extractor')
      const extractor = new WordExtractor()
      const document = await extractor.extract(bytes)
      const text = [
        document.getBody(),
        document.getFootnotes(),
        document.getEndnotes(),
        document.getHeaders({ includeFooters: false }),
        document.getFooters(),
        document.getAnnotations(),
        document.getTextboxes(),
      ]
        .map(part => part.trim())
        .filter(Boolean)
        .join('\n\n')
      return { text, extracted: true }
    }
    if (ext === '.pdf' || mimeType === 'application/pdf') {
      if (process.env.LOCODE_PDF_TEXT_EXTRACTOR === 'poppler') {
        if (bytes.length > 100 * 1024 * 1024) throw new Error('PDF exceeds the 100 MiB extraction limit.')
        const directory = await mkdtemp(path.join(tmpdir(), 'locode-pdf-'))
        try {
          const filename = path.join(directory, 'input.pdf')
          await writeFile(filename, bytes, { mode: 0o600 })
          const { stdout } = await promisify(execFile)(
            process.env.LOCODE_PDFTOTEXT_PATH || '/usr/bin/pdftotext',
            ['-enc', 'UTF-8', filename, '-'],
            { timeout: 30_000, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8', windowsHide: true },
          )
          return { text: stdout, extracted: true }
        } finally {
          await rm(directory, { recursive: true, force: true })
        }
      }
      const { PDFParse } = await import('pdf-parse')
      const parser = new PDFParse({ data: bytes })
      try {
        const result = await parser.getText()
        return { text: result.text, extracted: true }
      } finally {
        await parser.destroy()
      }
    }
    return { text: '', extracted: false, error: 'No text extractor is available for this attachment type.' }
  } catch (error) {
    return {
      text: '',
      extracted: false,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export function inferMimeType(name: string, type: RuntimeAttachment['type']): string | undefined {
  const ext = path.extname(name).toLowerCase()
  if (ext === '.pdf') return 'application/pdf'
  if (ext === '.doc') return 'application/msword'
  if (ext === '.docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  if (ext === '.png') return 'image/png'
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  if (ext === '.gif') return 'image/gif'
  if (ext === '.webp') return 'image/webp'
  if (TEXT_EXTENSIONS.has(ext)) return 'text/plain'
  if (type === 'image') return 'image/png'
  return undefined
}

export function isImageMime(mimeType: string | undefined): boolean {
  return Boolean(mimeType?.startsWith('image/'))
}

export function nameFromUri(uri: string | undefined): string | undefined {
  if (!uri) return undefined
  try {
    return path.basename(uri.startsWith('file://') ? fileURLToPath(uri) : uri)
  } catch {
    return path.basename(uri)
  }
}

function isTextMime(mimeType: string | undefined): boolean {
  return Boolean(
    mimeType?.startsWith('text/') ||
      mimeType === 'application/json' ||
      mimeType === 'application/xml' ||
      mimeType === 'application/yaml',
  )
}
