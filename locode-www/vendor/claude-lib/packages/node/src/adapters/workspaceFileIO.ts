import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat as fsStat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { sha256Text } from '../utils/hashing.js';
import type {
  DirEntry,
  FileStat,
  WorkspaceAdapter,
  WorkspaceTextEncoding,
  WorkspaceTextFile,
  WorkspaceTextRange,
} from '@local/claude-code-agent-core';

const DEFAULT_MAX_BYTES = 256 * 1024;

type ResolvePath = (input: string, base?: string) => Promise<string>;

export function createWorkspaceFileIO(
  resolvePath: ResolvePath,
): Pick<
  WorkspaceAdapter,
  | 'stat'
  | 'readTextRange'
  | 'readTextWithMetadata'
  | 'writeTextAtomic'
  | 'listDir'
  | 'createDirectory'
  | 'deleteFile'
  | 'movePath'
> {
  async function readTextWithMetadata(input: string): Promise<WorkspaceTextFile> {
    const resolved = await resolvePath(input);
    try {
      const bytes = await readFile(resolved);
      const s = await fsStat(resolved);
      const encoding: WorkspaceTextEncoding =
        bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf16le' : 'utf8';
      const raw = bytes.toString(encoding);
      const lineEndings = raw.includes('\r\n') ? 'CRLF' : 'LF';
      return {
        exists: true,
        content: raw.replace(/\r\n/g, '\n'),
        encoding,
        lineEndings,
        mtimeMs: s.mtimeMs,
        mode: s.mode,
        contentHash: sha256Text(raw.replace(/\r\n/g, '\n')),
      };
    } catch {
      return {
        exists: false,
        content: '',
        encoding: 'utf8',
        lineEndings: 'LF',
        mtimeMs: 0,
      };
    }
  }

  return {
    async stat(input: string): Promise<FileStat> {
      const resolved = await resolvePath(input);
      try {
        const s = await fsStat(resolved);
        return {
          exists: true,
          isFile: s.isFile(),
          isDirectory: s.isDirectory(),
          size: s.size,
          mtimeMs: s.mtimeMs,
          mode: s.mode,
        };
      } catch {
        return {
          exists: false,
          isFile: false,
          isDirectory: false,
          size: 0,
          mtimeMs: 0,
        };
      }
    },
    async readTextRange(input, options): Promise<WorkspaceTextRange> {
      const resolved = await resolvePath(input);
      const offset = Math.max(1, options.offsetLine ?? 1);
      const zeroOffset = offset - 1;
      const maxLines = options.limitLines;
      const maxBytes = options.maxBytes ?? (maxLines === undefined ? DEFAULT_MAX_BYTES : undefined);
      const s = await fsStat(resolved);
      if (s.isDirectory()) throw new Error(`EISDIR: cannot read directory ${resolved}`);
      if (maxBytes !== undefined && s.size > maxBytes && maxLines === undefined) {
        throw new Error(
          `File content exceeds maximum allowed size. Use offset and limit to read a specific range.`,
        );
      }
      if (s.size < 10 * 1024 * 1024) {
        const content = await readFile(resolved, 'utf8');
        return readTextInMemory(content, s.mtimeMs, zeroOffset, maxLines, maxBytes);
      }
      return readTextRangeStreaming(
        resolved,
        s.mtimeMs,
        zeroOffset,
        maxLines,
        maxBytes,
        options.signal,
      );
    },
    readTextWithMetadata,
    async writeTextAtomic(input, content, options) {
      const resolved = await resolvePath(input);
      const existing = await readTextWithMetadata(resolved);
      if (existing.exists) {
        if (
          options.expectedContentHash &&
          existing.contentHash &&
          options.expectedContentHash !== existing.contentHash
        ) {
          throw new Error('File has changed since it was read.');
        }
        if (
          options.expectedVersion &&
          existing.version &&
          options.expectedVersion !== existing.version
        ) {
          throw new Error('File has changed since it was read.');
        }
        if (
          options.expectedMtimeMs !== undefined &&
          existing.mtimeMs !== undefined &&
          existing.mtimeMs > options.expectedMtimeMs &&
          !options.expectedContentHash
        ) {
          throw new Error('File has changed since it was read.');
        }
      }
      if (options.createDirs) await mkdir(path.dirname(resolved), { recursive: true });
      const lineEndings = options.lineEndings ?? existing.lineEndings ?? 'LF';
      const encoded = lineEndings === 'CRLF' ? content.replace(/\n/g, '\r\n') : content;
      const tmp = `${resolved}.tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      await writeFile(tmp, encoded, { encoding: options.encoding ?? existing.encoding ?? 'utf8' });
      await rename(tmp, resolved);
      const s = await fsStat(resolved);
      return { mtimeMs: s.mtimeMs, contentHash: sha256Text(content) };
    },
    async listDir(input) {
      const resolved = await resolvePath(input);
      const entries = await readdir(resolved, { withFileTypes: true });
      return entries.map(
        (entry): DirEntry => ({
          name: entry.name,
          path: path.join(resolved, entry.name),
          isFile: entry.isFile(),
          isDirectory: entry.isDirectory(),
        }),
      );
    },
    async createDirectory(input, options) {
      const resolved = await resolvePath(input);
      await mkdir(resolved, { recursive: options?.recursive === true });
    },
    async deleteFile(input, options) {
      const resolved = await resolvePath(input);
      await rm(resolved, { recursive: options?.recursive === true, force: false });
    },
    async movePath(sourceInput, destinationInput) {
      const source = await resolvePath(sourceInput);
      const destination = await resolvePath(destinationInput);
      await rename(source, destination);
    },
  };
}

function readTextInMemory(
  raw: string,
  mtimeMs: number,
  offset: number,
  maxLines?: number,
  maxBytes?: number,
): WorkspaceTextRange {
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const selected = lines.slice(offset, maxLines === undefined ? undefined : offset + maxLines);
  const content = selected.join('\n');
  if (maxBytes !== undefined && Buffer.byteLength(content, 'utf8') > maxBytes) {
    throw new Error('Selected file content exceeds maximum allowed size.');
  }
  return {
    content,
    startLine: offset + 1,
    numLines: selected.length,
    totalLines: lines.length,
    totalBytes: Buffer.byteLength(text, 'utf8'),
    readBytes: Buffer.byteLength(content, 'utf8'),
    mtimeMs,
    contentHash: sha256Text(raw.replace(/\r\n/g, '\n')),
  };
}

async function readTextRangeStreaming(
  filePath: string,
  mtimeMs: number,
  offset: number,
  maxLines?: number,
  maxBytes?: number,
  signal?: AbortSignal,
): Promise<WorkspaceTextRange> {
  const stream = createReadStream(filePath, { encoding: 'utf8' });
  const selected: string[] = [];
  let buffer = '';
  let lineIndex = 0;
  let totalBytes = 0;
  let readBytes = 0;
  let truncated = false;
  const hash = createHash('sha256');
  let trailingCR = '';
  const endLine = maxLines === undefined ? Infinity : offset + maxLines;

  return await new Promise((resolve, reject) => {
    signal?.addEventListener('abort', () => {
      stream.destroy();
      reject(new Error('Read aborted'));
    });
    stream.on('data', (chunk) => {
      const text = String(chunk);
      const hashText = trailingCR + text;
      trailingCR = hashText.endsWith('\r') ? '\r' : '';
      hash.update((trailingCR ? hashText.slice(0, -1) : hashText).replace(/\r\n/g, '\n'));
      totalBytes += Buffer.byteLength(text, 'utf8');
      buffer += text;
      let idx: number;
      while ((idx = buffer.indexOf('\n')) !== -1) {
        const rawLine = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);
        if (lineIndex >= offset && lineIndex < endLine) {
          const nextBytes =
            readBytes + Buffer.byteLength(rawLine, 'utf8') + (selected.length ? 1 : 0);
          if (maxBytes !== undefined && nextBytes > maxBytes) {
            truncated = true;
            stream.destroy();
            break;
          }
          readBytes = nextBytes;
          selected.push(rawLine);
        }
        lineIndex++;
      }
    });
    stream.on('error', reject);
    stream.on('close', () => {
      if (buffer && !truncated) {
        if (lineIndex >= offset && lineIndex < endLine) selected.push(buffer.replace(/\r$/, ''));
        lineIndex++;
      }
      resolve({
        content: selected.join('\n'),
        startLine: offset + 1,
        numLines: selected.length,
        totalLines: lineIndex,
        totalBytes,
        readBytes,
        mtimeMs,
        truncated,
        ...(!truncated ? { contentHash: hash.update(trailingCR).digest('hex') } : {}),
      });
    });
  });
}
