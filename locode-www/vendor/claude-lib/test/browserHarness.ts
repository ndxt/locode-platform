import type {
  AgentStreamEvent,
  ModelAdapter,
  PermissionAdapter,
  PermissionDecision,
  WorkspaceAdapter,
} from '../packages/core/src/core.js';

type ModelRequestFor = Parameters<ModelAdapter['stream']>[0];
type ModelEvent = ModelAdapter['stream'] extends (request: never) => AsyncIterable<infer Event>
  ? Event
  : never;

type MemoryFile = {
  content: string;
  lineEndings: 'LF' | 'CRLF';
  version: string;
  mtimeMs: number;
};

type MemoryGrepMatch = {
  path: string;
  line: number;
  text: string;
};

const encoder = new TextEncoder();

export class ScriptedBrowserModel implements ModelAdapter {
  readonly requests: ModelRequestFor[] = [];

  constructor(
    private readonly handler: (
      request: ModelRequestFor,
    ) => AsyncIterable<ModelEvent> | Promise<AsyncIterable<ModelEvent>>,
  ) {}

  async *stream(request: ModelRequestFor): AsyncIterable<ModelEvent> {
    this.requests.push(request);
    yield* await this.handler(request);
  }
}

export function browserAutoPermission(
  decision: PermissionDecision = { behavior: 'allow' },
): PermissionAdapter {
  return {
    async decide() {
      return decision;
    },
  };
}

export async function collectBrowserEvents(
  iterable: AsyncIterable<AgentStreamEvent>,
): Promise<AgentStreamEvent[]> {
  const events: AgentStreamEvent[] = [];
  for await (const event of iterable) events.push(event);
  return events;
}

export async function* browserStreamEvents(events: ModelEvent[]): AsyncIterable<ModelEvent> {
  for (const event of events) yield event;
}

export function createMemoryWorkspaceAdapter(
  files: Record<string, string> = {},
  root = '/workspace',
): WorkspaceAdapter {
  const normalizedRoot = normalizeAbsolutePath(root);
  const store = new Map<string, MemoryFile>();
  const directories = new Set<string>([normalizedRoot]);
  let clock = 1;

  for (const [file, content] of Object.entries(files)) {
    const fullPath = resolvePathSync(file, normalizedRoot);
    ensureDirectorySet(dirname(fullPath), directories, normalizedRoot);
    store.set(fullPath, createMemoryFile(content, clock++));
  }

  const adapter: WorkspaceAdapter = {
    capabilities: {
      atomicWriteCas: true,
      atomicDeleteCas: true,
      atomicMoveCas: true,
    },
    cwd: () => normalizedRoot,
    async resolvePath(input, cwd = normalizedRoot) {
      return resolvePathSync(input, cwd);
    },
    isSamePath(a, b) {
      return normalizeAbsolutePath(a) === normalizeAbsolutePath(b);
    },
    async stat(input) {
      const fullPath = resolvePathSync(input, normalizedRoot);
      const file = store.get(fullPath);
      if (file) {
        return {
          exists: true,
          isFile: true,
          isDirectory: false,
          size: byteLength(file.content),
          mtimeMs: file.mtimeMs,
          version: file.version,
        };
      }
      if (directories.has(fullPath) || isDirectoryPath(fullPath, store)) {
        return {
          exists: true,
          isFile: false,
          isDirectory: true,
          size: 0,
        };
      }
      return {
        exists: false,
        isFile: false,
        isDirectory: false,
        size: 0,
      };
    },
    async readTextRange(input, options) {
      const fullPath = resolvePathSync(input, normalizedRoot);
      const file = store.get(fullPath);
      if (!file) throw new Error(`ENOENT: file not found ${fullPath}`);
      const normalized = normalizeText(file.content);
      const lines = normalized.split('\n');
      const startLine = Math.max(1, options.offsetLine ?? 1);
      const startIndex = startLine - 1;
      const selected = lines.slice(
        startIndex,
        options.limitLines === undefined ? undefined : startIndex + options.limitLines,
      );
      const content = selected.join('\n');
      return {
        content,
        startLine,
        numLines: selected.length,
        totalLines: lines.length,
        totalBytes: byteLength(normalized),
        readBytes: byteLength(content),
        mtimeMs: file.mtimeMs,
        contentHash: stableTextHash(normalized),
        version: file.version,
      };
    },
    async readTextWithMetadata(input) {
      const fullPath = resolvePathSync(input, normalizedRoot);
      const file = store.get(fullPath);
      if (!file) {
        return {
          exists: false,
          content: '',
          encoding: 'utf8',
          lineEndings: 'LF',
        };
      }
      const normalized = normalizeText(file.content);
      return {
        exists: true,
        content: normalized,
        encoding: 'utf8',
        lineEndings: file.lineEndings,
        mtimeMs: file.mtimeMs,
        contentHash: stableTextHash(normalized),
        version: file.version,
      };
    },
    async writeTextAtomic(input, content, options) {
      const fullPath = resolvePathSync(input, normalizedRoot);
      const existing = store.get(fullPath);
      if (existing) {
        const normalized = normalizeText(existing.content);
        if (options.expectedVersion && options.expectedVersion !== existing.version) {
          throw new Error('File has changed since it was read.');
        }
        if (
          options.expectedContentHash &&
          options.expectedContentHash !== stableTextHash(normalized)
        ) {
          throw new Error('File has changed since it was read.');
        }
      }
      const lineEndings = options.lineEndings ?? existing?.lineEndings ?? 'LF';
      const storedContent = lineEndings === 'CRLF' ? content.replace(/\n/g, '\r\n') : content;
      const file = createMemoryFile(storedContent, clock++, lineEndings);
      if (options.createDirs) ensureDirectorySet(dirname(fullPath), directories, normalizedRoot);
      store.set(fullPath, file);
      return {
        mtimeMs: file.mtimeMs,
        contentHash: stableTextHash(content),
        version: file.version,
      };
    },
    async listDir(input) {
      const fullPath = trimTrailingSlash(resolvePathSync(input, normalizedRoot));
      const entries = new Map<string, { path: string; isFile: boolean; isDirectory: boolean }>();
      for (const directoryPath of directories) {
        if (directoryPath === fullPath || directoryPath === normalizedRoot) continue;
        const parent = dirname(directoryPath);
        if (parent === fullPath) {
          entries.set(basename(directoryPath), {
            path: directoryPath,
            isFile: false,
            isDirectory: true,
          });
        }
      }
      for (const filePath of store.keys()) {
        if (filePath === fullPath) continue;
        const parent = dirname(filePath);
        if (parent === fullPath) {
          entries.set(basename(filePath), { path: filePath, isFile: true, isDirectory: false });
          continue;
        }
        if (filePath.startsWith(`${fullPath}/`)) {
          const childName = filePath.slice(fullPath.length + 1).split('/')[0];
          if (childName) {
            entries.set(childName, {
              path: `${fullPath}/${childName}`,
              isFile: false,
              isDirectory: true,
            });
          }
        }
      }
      return [...entries.entries()].map(([name, entry]) => ({
        name,
        path: entry.path,
        isFile: entry.isFile,
        isDirectory: entry.isDirectory,
      }));
    },
    async createDirectory(input, options) {
      const fullPath = trimTrailingSlash(resolvePathSync(input, normalizedRoot));
      if (store.has(fullPath)) throw new Error(`EEXIST: file exists at ${fullPath}`);
      if (options?.recursive === true) {
        ensureDirectorySet(fullPath, directories, normalizedRoot);
        return;
      }
      const parent = dirname(fullPath);
      if (!directories.has(parent) && !isDirectoryPath(parent, store)) {
        throw new Error(`ENOENT: parent directory does not exist ${parent}`);
      }
      directories.add(fullPath);
    },
    async glob(pattern, options) {
      const base = resolvePathSync(options?.cwd ?? normalizedRoot, normalizedRoot);
      const re = globToRegExp(pattern);
      return [...store.keys()]
        .filter((filePath) => filePath.startsWith(`${base}/`) || filePath === base)
        .map((filePath) =>
          filePath === base ? basename(filePath) : filePath.slice(base.length + 1),
        )
        .filter((filePath) => re.test(filePath))
        .slice(0, options?.maxResults);
    },
    async grep(pattern, options) {
      const base = resolvePathSync(options?.cwd ?? normalizedRoot, normalizedRoot);
      const include = options?.include ? globToRegExp(options.include) : undefined;
      const re = new RegExp(pattern, 'i');
      const matches: MemoryGrepMatch[] = [];
      for (const [filePath, file] of store) {
        if (!filePath.startsWith(`${base}/`) && filePath !== base) continue;
        const relativePath =
          filePath === base ? basename(filePath) : filePath.slice(base.length + 1);
        if (include && !include.test(relativePath)) continue;
        normalizeText(file.content)
          .split('\n')
          .forEach((line, index) => {
            if (re.test(line)) {
              matches.push({ path: relativePath, line: index + 1, text: line });
            }
          });
        if (options?.maxMatches && matches.length >= options.maxMatches) {
          return matches.slice(0, options.maxMatches);
        }
      }
      return options?.maxMatches ? matches.slice(0, options.maxMatches) : matches;
    },
    async deleteFile(input, options) {
      const fullPath = resolvePathSync(input, normalizedRoot);
      if (store.has(fullPath)) {
        store.delete(fullPath);
        return;
      }
      if (!directories.has(fullPath) && !isDirectoryPath(fullPath, store)) return;
      if (options?.recursive !== true) {
        throw new Error(`EISDIR: cannot delete directory without recursive: ${fullPath}`);
      }
      const prefix = `${trimTrailingSlash(fullPath)}/`;
      for (const filePath of [...store.keys()]) {
        if (filePath.startsWith(prefix)) store.delete(filePath);
      }
      for (const directoryPath of [...directories]) {
        if (directoryPath === fullPath || directoryPath.startsWith(prefix))
          directories.delete(directoryPath);
      }
    },
    async movePath(sourceInput, destinationInput) {
      const sourcePath = trimTrailingSlash(resolvePathSync(sourceInput, normalizedRoot));
      const destinationPath = trimTrailingSlash(resolvePathSync(destinationInput, normalizedRoot));
      if (sourcePath === normalizedRoot) throw new Error('Cannot move the workspace root.');
      if (sourcePath === destinationPath)
        throw new Error('Source and destination are the same path.');
      if (
        store.has(destinationPath) ||
        directories.has(destinationPath) ||
        isDirectoryPath(destinationPath, store)
      ) {
        throw new Error(`EEXIST: destination path already exists ${destinationPath}`);
      }
      const destinationParent = dirname(destinationPath);
      if (!directories.has(destinationParent) && !isDirectoryPath(destinationParent, store)) {
        throw new Error(`ENOENT: destination parent directory does not exist ${destinationParent}`);
      }

      const sourceFile = store.get(sourcePath);
      if (sourceFile) {
        store.delete(sourcePath);
        const nextMtime = clock++;
        store.set(destinationPath, { ...sourceFile, mtimeMs: nextMtime, version: `v${nextMtime}` });
        return;
      }

      if (!directories.has(sourcePath) && !isDirectoryPath(sourcePath, store)) {
        throw new Error(`ENOENT: source path does not exist ${sourcePath}`);
      }
      if (isUnderOrSame(destinationPath, sourcePath)) {
        throw new Error(`Cannot move a directory into itself: ${sourcePath}`);
      }

      const sourcePrefix = `${sourcePath}/`;
      for (const [filePath, file] of [...store.entries()]) {
        if (filePath.startsWith(sourcePrefix)) {
          store.delete(filePath);
          const nextMtime = clock++;
          store.set(replacePathPrefix(filePath, sourcePath, destinationPath), {
            ...file,
            mtimeMs: nextMtime,
            version: `v${nextMtime}`,
          });
        }
      }
      const movedDirectories: string[] = [];
      for (const directoryPath of [...directories]) {
        if (directoryPath === sourcePath || directoryPath.startsWith(sourcePrefix)) {
          directories.delete(directoryPath);
          movedDirectories.push(replacePathPrefix(directoryPath, sourcePath, destinationPath));
        }
      }
      directories.add(destinationPath);
      for (const directoryPath of movedDirectories) directories.add(directoryPath);
    },
  };

  return adapter;
}

function createMemoryFile(
  content: string,
  mtimeMs: number,
  lineEndings: 'LF' | 'CRLF' = content.includes('\r\n') ? 'CRLF' : 'LF',
): MemoryFile {
  return {
    content,
    lineEndings,
    mtimeMs,
    version: `v${mtimeMs}`,
  };
}

function resolvePathSync(input: string, cwd: string): string {
  const normalizedInput = input.replace(/\\/g, '/');
  const base = normalizeAbsolutePath(cwd);
  const raw = normalizedInput.startsWith('/') ? normalizedInput : `${base}/${normalizedInput}`;
  return normalizeAbsolutePath(raw);
}

function normalizeAbsolutePath(input: string): string {
  const parts: string[] = [];
  const normalized = input.replace(/\\/g, '/');
  for (const part of normalized.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      parts.pop();
      continue;
    }
    parts.push(part);
  }
  return `/${parts.join('/')}`;
}

function normalizeText(input: string): string {
  return input.replace(/\r\n/g, '\n');
}

function stableTextHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index++) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a:${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function byteLength(input: string): number {
  return encoder.encode(input).length;
}

function trimTrailingSlash(input: string): string {
  return input.replace(/\/+$/, '') || '/';
}

function dirname(input: string): string {
  const normalized = trimTrailingSlash(input);
  const index = normalized.lastIndexOf('/');
  return index <= 0 ? '/' : normalized.slice(0, index);
}

function basename(input: string): string {
  const normalized = trimTrailingSlash(input);
  const index = normalized.lastIndexOf('/');
  return index === -1 ? normalized : normalized.slice(index + 1);
}

function isDirectoryPath(input: string, store: Map<string, MemoryFile>): boolean {
  const directory = `${trimTrailingSlash(input)}/`;
  for (const filePath of store.keys()) {
    if (filePath.startsWith(directory)) return true;
  }
  return false;
}

function isUnderOrSame(path: string, base: string): boolean {
  const normalizedPath = trimTrailingSlash(path);
  const normalizedBase = trimTrailingSlash(base);
  return normalizedPath === normalizedBase || normalizedPath.startsWith(`${normalizedBase}/`);
}

function replacePathPrefix(path: string, sourcePrefix: string, destinationPrefix: string): string {
  const source = trimTrailingSlash(sourcePrefix);
  const destination = trimTrailingSlash(destinationPrefix);
  if (path === source) return destination;
  return `${destination}/${path.slice(source.length + 1)}`;
}

function ensureDirectorySet(path: string, directories: Set<string>, root: string): void {
  let current = trimTrailingSlash(normalizeAbsolutePath(path));
  const stack: string[] = [];
  while (current !== '/' && current.startsWith(root)) {
    stack.unshift(current);
    if (current === root) break;
    current = dirname(current);
  }
  for (const directory of stack) directories.add(directory);
}

function globToRegExp(pattern: string): RegExp {
  const normalized = pattern.replace(/\\/g, '/').replace(/^\.\//, '');
  let source = '';
  for (let index = 0; index < normalized.length; index++) {
    const char = normalized[index];
    const next = normalized[index + 1];
    if (char === '*' && next === '*') {
      if (normalized[index + 2] === '/') {
        source += '(?:[^/]+/)*';
        index += 2;
      } else {
        source += '.*';
        index++;
      }
      continue;
    }
    if (char === '*') {
      source += '[^/]*';
      continue;
    }
    if (char === '?') {
      source += '[^/]';
      continue;
    }
    source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`);
}
