import type {
  AttachmentRecord,
  RuntimeAttachment,
  RuntimeAttachmentService,
  RuntimeContentBlock,
  RuntimeServiceFactories,
  WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/browser';
import type { ClaudeWebDatabase } from './database.js';
import { getDefaultClaudeWebDatabase, type WebAttachmentRecord } from './database.js';
import { sha256Bytes } from './hash.js';
import { basename, extension } from './path.js';

type PreparedRuntimeAttachments = Awaited<ReturnType<RuntimeAttachmentService['prepare']>>;

const DEFAULT_MAX_SINGLE_BYTES = 50 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES_PER_TURN = 100 * 1024 * 1024;
const DEFAULT_MAX_MODEL_CHARS_PER_ATTACHMENT = 8_000;
const DEFAULT_MAX_MODEL_CHARS_TOTAL = 24_000;
const DEFAULT_INLINE_IMAGE_MAX_BYTES = 1_500_000;

export interface IndexedDbAttachmentServiceOptions {
  db?: ClaudeWebDatabase;
  maxSingleBytes?: number;
  maxTotalBytesPerTurn?: number;
  maxModelCharsPerAttachment?: number;
  maxModelCharsTotal?: number;
  inlineImageMaxBytes?: number;
  serverExtractionEndpoint?: string | false;
}

export function createIndexedDbAttachmentServiceFactory(
  options: IndexedDbAttachmentServiceOptions = {},
): NonNullable<RuntimeServiceFactories['createAttachmentService']> {
  return (input) =>
    new IndexedDbAttachmentService({
      ...input,
      db: options.db ?? getDefaultClaudeWebDatabase(),
      options,
    });
}

export async function runtimeAttachmentFromFile(file: File): Promise<RuntimeAttachment> {
  const data = new Uint8Array(await file.arrayBuffer());
  return {
    type: file.type.startsWith('image/') ? 'image' : inferAttachmentType(file.name),
    name: file.name,
    mimeType: file.type || inferMimeType(file.name, 'file'),
    data,
    metadata: {
      contentHash: await sha256Bytes(data),
      lastModified: file.lastModified,
      size: data.byteLength,
    },
  };
}

class IndexedDbAttachmentService implements RuntimeAttachmentService {
  private readonly db: ClaudeWebDatabase;
  private readonly options: Required<IndexedDbAttachmentServiceOptions>;

  constructor(
    private readonly input: {
      sessionId: string;
      cwd: string;
      currentDirectory: string;
      workspace: WorkspaceAdapter;
      db: ClaudeWebDatabase;
      options?: IndexedDbAttachmentServiceOptions;
    },
  ) {
    this.db = input.db;
    this.options = {
      db: input.db,
      maxSingleBytes: input.options?.maxSingleBytes ?? DEFAULT_MAX_SINGLE_BYTES,
      maxTotalBytesPerTurn: input.options?.maxTotalBytesPerTurn ?? DEFAULT_MAX_TOTAL_BYTES_PER_TURN,
      maxModelCharsPerAttachment:
        input.options?.maxModelCharsPerAttachment ?? DEFAULT_MAX_MODEL_CHARS_PER_ATTACHMENT,
      maxModelCharsTotal: input.options?.maxModelCharsTotal ?? DEFAULT_MAX_MODEL_CHARS_TOTAL,
      inlineImageMaxBytes: input.options?.inlineImageMaxBytes ?? DEFAULT_INLINE_IMAGE_MAX_BYTES,
      serverExtractionEndpoint: input.options?.serverExtractionEndpoint ?? false,
    };
  }

  async prepare(
    text: string,
    attachments: RuntimeAttachment[] | undefined,
  ): Promise<PreparedRuntimeAttachments> {
    if (!attachments?.length) return { text, records: [] };

    let totalBytes = 0;
    let modelChars = 0;
    const records: AttachmentRecord[] = [];
    const blocks: RuntimeContentBlock[] = [];
    const sections: string[] = [];

    for (let index = 0; index < attachments.length; index++) {
      const attachment = attachments[index];
      const bytes = await this.loadAttachmentBytes(attachment);
      const name = attachment.name ?? nameFromUri(attachment.uri) ?? `attachment-${index + 1}`;
      const isExtractedTextAttachment = Boolean(
        attachment.uri && attachmentTextIdFromUri(attachment.uri),
      );
      const mimeType = isExtractedTextAttachment
        ? 'text/plain'
        : (attachment.mimeType ?? inferMimeType(name, attachment.type));
      const overSingleLimit = bytes.byteLength > this.options.maxSingleBytes;
      const overTotalLimit = totalBytes + bytes.byteLength > this.options.maxTotalBytesPerTurn;
      totalBytes += bytes.byteLength;

      const processed =
        overSingleLimit || overTotalLimit
          ? {
              text: '',
              extracted: false,
              error: overSingleLimit
                ? `Attachment exceeds maxSingleBytes (${this.options.maxSingleBytes}).`
                : `Attachment exceeds maxTotalBytesPerTurn (${this.options.maxTotalBytesPerTurn}).`,
            }
          : isExtractedTextAttachment
            ? decodeTextAttachment(bytes)
            : await this.extractAttachmentText(bytes, name, mimeType);

      const record = await this.writeRecord({
        attachment,
        bytes,
        name,
        mimeType,
        text: processed.text,
        textExtracted: processed.extracted,
        extractionError: processed.error,
      });
      records.push(stripRecord(record));

      const section = formatAttachmentForModel(record, this.options.maxModelCharsPerAttachment);
      const remaining = this.options.maxModelCharsTotal - modelChars;
      if (remaining > 0) {
        const visible =
          section.length > remaining
            ? `${section.slice(0, remaining)}\n[Attachment summaries truncated due to per-turn budget.]`
            : section;
        modelChars += visible.length;
        sections.push(visible);
      }

      if (isImageMime(mimeType) && bytes.byteLength <= this.options.inlineImageMaxBytes) {
        blocks.push({
          type: 'image',
          mimeType,
          data: bytesToBase64(bytes),
          uri: attachment.uri,
        });
      }
    }

    const attachmentText =
      sections.length > 0
        ? `${text}\n\n<attachments>\n${sections.join('\n\n')}\n</attachments>`
        : text;
    const contentBlocks =
      blocks.length > 0 ? [{ type: 'text' as const, text: attachmentText }, ...blocks] : undefined;
    return { text: attachmentText, contentBlocks, records };
  }

  async list(): Promise<AttachmentRecord[]> {
    const records = await this.db.attachments
      .where('sessionId')
      .equals(this.input.sessionId)
      .toArray();
    const sortedRecords = records.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const out: AttachmentRecord[] = [];
    for (const record of sortedRecords) {
      out.push(stripRecord(await this.ensureTextExtracted(record)));
    }
    return out;
  }

  async readText(
    id: string,
    options: { offsetLine?: number; limitLines?: number } = {},
  ): Promise<{ record: AttachmentRecord; content: string; startLine: number; totalLines: number }> {
    let record = await this.db.attachments.get(id);
    if (!record || !record.sessions.includes(this.input.sessionId)) {
      throw new Error(`Attachment not found in this session: ${id}`);
    }
    record = await this.ensureTextExtracted(record);
    const content = record.text ?? '';
    const lines = content.split(/\r?\n/);
    const totalLines = content.length === 0 ? 0 : lines.length;
    const startLine = Math.max(1, options.offsetLine ?? 1);
    const startIndex = startLine - 1;
    const endIndex =
      options.limitLines === undefined
        ? lines.length
        : startIndex + Math.max(0, options.limitLines);
    return {
      record: stripRecord(record),
      content: content ? lines.slice(startIndex, endIndex).join('\n') : '',
      startLine,
      totalLines,
    };
  }

  async search(
    query: string,
    options: { maxResults?: number } = {},
  ): Promise<Array<{ record: AttachmentRecord; snippet: string; index: number }>> {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return [];
    const maxResults = options.maxResults ?? 20;
    const records = await this.db.attachments
      .where('sessionId')
      .equals(this.input.sessionId)
      .toArray();
    const out: Array<{ record: AttachmentRecord; snippet: string; index: number }> = [];
    for (const rawRecord of records) {
      const record = await this.ensureTextExtracted(rawRecord);
      const content = record.text ?? '';
      const haystack = content.toLowerCase();
      let from = 0;
      while (out.length < maxResults) {
        const index = haystack.indexOf(normalized, from);
        if (index === -1) break;
        out.push({
          record: stripRecord(record),
          index,
          snippet: snippetAt(content, index, normalized.length),
        });
        from = index + normalized.length;
      }
      if (out.length >= maxResults) break;
    }
    return out;
  }

  private async loadAttachmentBytes(attachment: RuntimeAttachment): Promise<Uint8Array> {
    if (attachment.data) return attachment.data;
    if (!attachment.uri) throw new Error('Attachment must include data or uri.');
    const attachmentTextId = attachmentTextIdFromUri(attachment.uri);
    if (attachmentTextId) {
      let record = await this.db.attachments.get(attachmentTextId);
      if (!record || !record.sessions.includes(this.input.sessionId)) {
        throw new Error(`Attachment history not found in this session: ${attachmentTextId}`);
      }
      record = await this.ensureTextExtracted(record);
      if (!record.text) throw new Error(`Attachment history has no extracted text: ${record.name}`);
      return new TextEncoder().encode(record.text);
    }
    if (/^https?:\/\//i.test(attachment.uri)) {
      throw new Error('URL attachments are not supported here. Use WebFetch for URLs.');
    }
    const file = await this.input.workspace.readTextWithMetadata(attachment.uri);
    if (!file.exists) throw new Error(`Attachment file not found: ${attachment.uri}`);
    return new TextEncoder().encode(file.content);
  }

  private async writeRecord(input: {
    attachment: RuntimeAttachment;
    bytes: Uint8Array;
    name: string;
    mimeType: string;
    text: string;
    textExtracted: boolean;
    extractionError?: string;
  }): Promise<WebAttachmentRecord> {
    const hash = await sha256Bytes(input.bytes);
    const now = new Date().toISOString();
    const existing = await this.findExistingRecordByHash(hash);
    if (existing) {
      const textExtracted = existing.textExtracted || input.textExtracted;
      const text = input.textExtracted ? input.text : (existing.text ?? input.text);
      const extractionError = input.textExtracted
        ? undefined
        : (existing.extractionError ?? input.extractionError);
      const updated: WebAttachmentRecord = {
        ...existing,
        type: input.attachment.type,
        name: input.name,
        mimeType: input.mimeType,
        size: input.bytes.byteLength,
        updatedAt: now,
        sourceUri: input.attachment.uri ?? existing.sourceUri,
        textPath: textExtracted
          ? (existing.textPath ?? `idb://attachments/${existing.id}/text`)
          : undefined,
        textChars: text.length,
        textExtracted,
        extractionError,
        summary: summarizeAttachmentText(text, extractionError),
        text,
        bytes:
          existing.bytes ?? new Blob([bytesToArrayBuffer(input.bytes)], { type: input.mimeType }),
      };
      await this.db.attachments.put(updated);
      return updated;
    }

    const id = `att_${hash.replace(/[^A-Za-z0-9]/g, '').slice(0, 20)}_${Math.random().toString(36).slice(2, 8)}`;
    const textPath = input.textExtracted ? `idb://attachments/${id}/text` : undefined;
    const record: WebAttachmentRecord = {
      id,
      sessionId: this.input.sessionId,
      hash,
      type: input.attachment.type,
      name: input.name,
      mimeType: input.mimeType,
      size: input.bytes.byteLength,
      createdAt: now,
      updatedAt: now,
      sourceUri: input.attachment.uri,
      blobPath: `idb://attachments/${id}/blob`,
      textPath,
      textChars: input.text.length,
      textExtracted: input.textExtracted,
      extractionError: input.extractionError,
      sessions: [this.input.sessionId],
      summary: summarizeAttachmentText(input.text, input.extractionError),
      text: input.text,
      bytes: new Blob([bytesToArrayBuffer(input.bytes)], { type: input.mimeType }),
    };
    await this.db.attachments.put(record);
    return record;
  }

  private async findExistingRecordByHash(hash: string): Promise<WebAttachmentRecord | undefined> {
    const records = await this.db.attachments.where('hash').equals(hash).toArray();
    return records.find((record) => record.sessions.includes(this.input.sessionId));
  }

  private async ensureTextExtracted(record: WebAttachmentRecord): Promise<WebAttachmentRecord> {
    if (
      record.textExtracted ||
      record.text ||
      !record.bytes ||
      !canExtractAttachmentText(
        record.name,
        record.mimeType,
        hasServerExtractionEndpoint(this.options.serverExtractionEndpoint),
      )
    ) {
      return record;
    }
    const mimeType = record.mimeType ?? inferMimeType(record.name, record.type);
    const bytes = new Uint8Array(await record.bytes.arrayBuffer());
    const processed = await this.extractAttachmentText(bytes, record.name, mimeType);
    if (!processed.extracted && processed.error === record.extractionError) return record;

    const updated: WebAttachmentRecord = {
      ...record,
      mimeType,
      updatedAt: new Date().toISOString(),
      text: processed.text,
      textChars: processed.text.length,
      textExtracted: processed.extracted,
      extractionError: processed.error,
      textPath: processed.extracted
        ? (record.textPath ?? `idb://attachments/${record.id}/text`)
        : undefined,
      summary: summarizeAttachmentText(processed.text, processed.error),
    };
    await this.db.attachments.put(updated);
    return updated;
  }

  private async extractAttachmentText(
    bytes: Uint8Array,
    name: string,
    mimeType: string,
  ): Promise<{ text: string; extracted: boolean; error?: string }> {
    return extractAttachmentText(bytes, name, mimeType, this.options.serverExtractionEndpoint);
  }
}

function stripRecord(record: WebAttachmentRecord): AttachmentRecord {
  const { text: _text, bytes: _bytes, ...rest } = record;
  return rest;
}

async function extractAttachmentText(
  bytes: Uint8Array,
  name: string,
  mimeType: string,
  serverExtractionEndpoint: string | false,
): Promise<{ text: string; extracted: boolean; error?: string }> {
  if (isTextMime(mimeType) || isTextExtension(name)) {
    return decodeTextAttachment(bytes);
  }
  if (isDocx(name, mimeType)) {
    try {
      const mammoth = await import('mammoth');
      const arrayBuffer = bytesToArrayBuffer(bytes);
      const result = await mammoth.extractRawText({
        arrayBuffer,
        buffer: arrayBuffer,
      } as unknown as Parameters<typeof mammoth.extractRawText>[0]);
      const text = result.value.replace(/\r\n/g, '\n');
      return {
        text,
        extracted: text.trim().length > 0,
        error: text.trim().length > 0 ? undefined : 'No text content found in docx attachment.',
      };
    } catch (error) {
      return {
        text: '',
        extracted: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
  if (isDoc(name, mimeType) || isPdf(name, mimeType)) {
    if (hasServerExtractionEndpoint(serverExtractionEndpoint)) {
      return extractAttachmentTextFromServer(bytes, name, mimeType, serverExtractionEndpoint);
    }
    return {
      text: '',
      extracted: false,
      error: `Text extraction for ${isPdf(name, mimeType) ? '.pdf' : '.doc'} attachments requires the web-api extraction endpoint.`,
    };
  }
  if (isImageMime(mimeType)) {
    return {
      text: '',
      extracted: false,
      error: 'Images are attached as inline content, not extracted text.',
    };
  }
  return {
    text: '',
    extracted: false,
    error: 'Text extraction is not available for this file type in the browser adapter.',
  };
}

async function extractAttachmentTextFromServer(
  bytes: Uint8Array,
  name: string,
  mimeType: string,
  endpoint: string,
): Promise<{ text: string; extracted: boolean; error?: string }> {
  try {
    const response = await fetch(buildServerExtractionUrl(endpoint, name, mimeType), {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: bytesToArrayBuffer(bytes),
    });
    const payload = await readExtractionResponse(response);
    if (!response.ok) {
      const message = payload.error || response.statusText || `HTTP ${response.status}`;
      return {
        text: '',
        extracted: false,
        error: `Server text extraction failed (${response.status}): ${message}`,
      };
    }
    const text = payload.text.replace(/\r\n/g, '\n');
    const hasText = text.trim().length > 0;
    return {
      text: hasText ? text : '',
      extracted: payload.extracted && hasText,
      error:
        payload.error ??
        (hasText ? undefined : 'No text content found in server-extracted attachment.'),
    };
  } catch (error) {
    return {
      text: '',
      extracted: false,
      error: `Server text extraction failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

async function readExtractionResponse(
  response: Response,
): Promise<{ text: string; extracted: boolean; error?: string }> {
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    return { text: '', extracted: false, error: await response.text() };
  }
  const payload = (await response.json()) as unknown;
  if (!payload || typeof payload !== 'object') {
    return {
      text: '',
      extracted: false,
      error: 'Server text extraction returned an invalid response.',
    };
  }
  const record = payload as Record<string, unknown>;
  const text = typeof record.text === 'string' ? record.text : '';
  const extracted =
    typeof record.extracted === 'boolean' ? record.extracted : text.trim().length > 0;
  const error = typeof record.error === 'string' ? record.error : undefined;
  return { text, extracted, error };
}

function buildServerExtractionUrl(endpoint: string, name: string, mimeType: string): string {
  const base = typeof window === 'undefined' ? 'http://localhost/' : window.location.href;
  const url = new URL(endpoint, base);
  url.searchParams.set('name', name);
  if (mimeType) url.searchParams.set('mimeType', mimeType);
  return url.toString();
}

function decodeTextAttachment(bytes: Uint8Array): {
  text: string;
  extracted: boolean;
  error?: string;
} {
  try {
    return {
      text: new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/\r\n/g, '\n'),
      extracted: true,
    };
  } catch (error) {
    return {
      text: '',
      extracted: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function formatAttachmentForModel(record: WebAttachmentRecord, maxChars: number): string {
  const lines = [
    `<attachment id="${record.id}" name="${escapeXml(record.name)}" type="${record.type}" mime="${record.mimeType ?? ''}" bytes="${record.size}">`,
  ];
  if (record.textExtracted && record.text) {
    const text =
      record.text.length > maxChars
        ? `${record.text.slice(0, maxChars)}\n[Attachment truncated due to maxModelCharsPerAttachment.]`
        : record.text;
    lines.push(text);
  } else {
    lines.push(record.extractionError ?? 'No extracted text is available.');
  }
  lines.push('</attachment>');
  return lines.join('\n');
}

function summarizeAttachmentText(text: string, error?: string): string {
  if (text.trim()) return text.replace(/\s+/g, ' ').trim().slice(0, 300);
  return error ?? 'No extracted text.';
}

function snippetAt(content: string, index: number, length: number): string {
  const start = Math.max(0, index - 80);
  const end = Math.min(content.length, index + length + 80);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < content.length ? '...' : '';
  return `${prefix}${content.slice(start, end).replace(/\s+/g, ' ')}${suffix}`;
}

function inferAttachmentType(name: string): RuntimeAttachment['type'] {
  const ext = extension(name);
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg'].includes(ext)) return 'image';
  if (['.pdf', '.docx', '.doc', '.md', '.markdown', '.txt', '.rtf'].includes(ext))
    return 'document';
  return 'file';
}

function inferMimeType(name: string, type: RuntimeAttachment['type']): string {
  const ext = extension(name);
  const known: Record<string, string> = {
    '.css': 'text/css',
    '.csv': 'text/csv',
    '.gif': 'image/gif',
    '.html': 'text/html',
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.js': 'text/javascript',
    '.json': 'application/json',
    '.md': 'text/markdown',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ts': 'text/typescript',
    '.tsx': 'text/tsx',
    '.txt': 'text/plain',
    '.webp': 'image/webp',
    '.yaml': 'text/yaml',
    '.yml': 'text/yaml',
  };
  return known[ext] ?? (type === 'image' ? 'image/*' : 'application/octet-stream');
}

function isTextMime(mimeType: string): boolean {
  return (
    mimeType.startsWith('text/') ||
    ['application/json', 'application/xml', 'application/yaml'].includes(mimeType)
  );
}

function isImageMime(mimeType: string): boolean {
  return mimeType.startsWith('image/');
}

function canExtractAttachmentText(
  name: string,
  mimeType: string | undefined,
  serverExtractionEnabled: boolean,
): boolean {
  const normalizedMimeType = mimeType ?? '';
  return (
    isTextMime(normalizedMimeType) ||
    isTextExtension(name) ||
    isDocx(name, normalizedMimeType) ||
    (serverExtractionEnabled &&
      (isDoc(name, normalizedMimeType) || isPdf(name, normalizedMimeType)))
  );
}

function isDocx(name: string, mimeType: string): boolean {
  return (
    extension(name) === '.docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
}

function isDoc(name: string, mimeType: string): boolean {
  return extension(name) === '.doc' || mimeType === 'application/msword';
}

function isPdf(name: string, mimeType: string): boolean {
  return extension(name) === '.pdf' || mimeType === 'application/pdf';
}

function hasServerExtractionEndpoint(endpoint: string | false): endpoint is string {
  return typeof endpoint === 'string' && endpoint.trim().length > 0;
}

function isTextExtension(name: string): boolean {
  return [
    '.css',
    '.csv',
    '.html',
    '.js',
    '.json',
    '.jsx',
    '.md',
    '.mjs',
    '.ts',
    '.tsx',
    '.txt',
    '.xml',
    '.yaml',
    '.yml',
  ].includes(extension(name));
}

function nameFromUri(uri: string | undefined): string | undefined {
  if (!uri) return undefined;
  try {
    return basename(new URL(uri).pathname);
  } catch {
    return basename(uri);
  }
}

function attachmentTextIdFromUri(uri: string): string | undefined {
  const match = /^idb:\/\/attachments\/([^/]+)\/text$/i.exec(uri);
  return match?.[1];
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

function bytesToArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
