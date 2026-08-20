import type {
  DirEntry,
  FileStat,
  GrepMatch,
  WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/browser';
import type { ClaudeWebDatabase, WebBlobRecord, WebWorkspaceEntryRecord } from './database.js';
import { getDefaultClaudeWebDatabase } from './database.js';
import { globToRegExp, limitItems } from './glob.js';
import { byteLength, sha256Text } from './hash.js';
import {
  basename,
  dirname,
  ensureInsideRoot,
  isSameWorkspacePath,
  normalizeRoot,
  relativePath,
  resolveWorkspacePath,
  trimTrailingSlash,
} from './path.js';

type WorkspaceTextFile = Awaited<ReturnType<WorkspaceAdapter['readTextWithMetadata']>>;
type WorkspaceTextRange = Awaited<ReturnType<WorkspaceAdapter['readTextRange']>>;

const DEFAULT_WORKSPACE_ID = 'default';
const DEFAULT_MAX_BYTES = 256 * 1024;

function workspaceWriteConflict(message: string): Error & { code: string } {
  return Object.assign(new Error(message), { code: 'AGENT_WRITE_CONFLICT' });
}

export interface IndexedDbWorkspaceAdapterOptions {
  db?: ClaudeWebDatabase;
  workspaceId?: string;
  root?: string;
  name?: string;
  maxReadBytes?: number;
}

export type IndexedDbWorkspaceAdapter = WorkspaceAdapter & {
  workspaceId: string;
  root: string;
  clear(): Promise<void>;
  importTextFiles(files: Record<string, string>): Promise<void>;
  listFiles(): Promise<DirEntry[]>;
};

export function createIndexedDbWorkspaceAdapter(
  options: IndexedDbWorkspaceAdapterOptions = {},
): IndexedDbWorkspaceAdapter {
  const db = options.db ?? getDefaultClaudeWebDatabase();
  const workspaceId = options.workspaceId ?? DEFAULT_WORKSPACE_ID;
  const root = normalizeRoot(options.root);
  const maxReadBytes = options.maxReadBytes ?? DEFAULT_MAX_BYTES;

  async function ensureWorkspace(): Promise<void> {
    const existing = await db.workspaces.get(workspaceId);
    const now = new Date().toISOString();
    if (existing) {
      if (existing.root !== root || existing.name !== (options.name ?? existing.name)) {
        await db.workspaces.put({
          ...existing,
          root,
          name: options.name ?? existing.name,
          updatedAt: now,
        });
      }
      return;
    }
    await db.workspaces.put({
      id: workspaceId,
      name: options.name ?? 'Workspace',
      root,
      createdAt: now,
      updatedAt: now,
    });
    await putDirectory(root);
  }

  async function putDirectory(path: string): Promise<void> {
    const fullPath = ensureInsideRoot(path, root);
    const now = Date.now();
    await db.entries.put({
      key: entryKey(workspaceId, fullPath),
      workspaceId,
      path: fullPath,
      parentPath: fullPath === root ? dirname(root) : dirname(fullPath),
      name: fullPath === root ? basename(root) : basename(fullPath),
      kind: 'directory',
      size: 0,
      mtimeMs: now,
      version: `d${now}`,
    });
  }

  async function ensureParentDirectories(path: string): Promise<void> {
    const dirs: string[] = [];
    let current = dirname(path);
    while (current !== '/' && current !== dirname(root)) {
      ensureInsideRoot(current, root);
      dirs.unshift(current);
      if (current === root) break;
      current = dirname(current);
    }
    for (const dir of dirs) {
      const existing = await getEntry(dir);
      if (!existing) await putDirectory(dir);
    }
  }

  async function getEntry(path: string): Promise<WebWorkspaceEntryRecord | undefined> {
    await ensureWorkspace();
    return db.entries.get(entryKey(workspaceId, ensureInsideRoot(path, root)));
  }

  async function readTextRecord(path: string): Promise<{
    entry: WebWorkspaceEntryRecord;
    blob: WebBlobRecord;
    normalized: string;
  }> {
    const fullPath = ensureInsideRoot(path, root);
    const entry = await getEntry(fullPath);
    if (!entry) throw new Error(`ENOENT: file not found ${fullPath}`);
    if (entry.kind === 'directory') throw new Error(`EISDIR: cannot read directory ${fullPath}`);
    const blob = await db.blobs.get(entryKey(workspaceId, fullPath));
    if (!blob || blob.text === undefined) throw new Error(`File has no text content: ${fullPath}`);
    return { entry, blob, normalized: normalizeText(blob.text) };
  }

  async function readTextWithMetadata(input: string): Promise<WorkspaceTextFile> {
    const fullPath = resolveWorkspacePath(input, root, root);
    const entry = await getEntry(fullPath);
    if (!entry || entry.kind !== 'file') {
      return {
        exists: false,
        content: '',
        encoding: 'utf8',
        lineEndings: 'LF',
        mtimeMs: 0,
      };
    }
    const blob = await db.blobs.get(entryKey(workspaceId, fullPath));
    const raw = blob?.text ?? '';
    const normalized = normalizeText(raw);
    return {
      exists: true,
      content: normalized,
      encoding: entry.encoding ?? 'utf8',
      lineEndings: entry.lineEndings ?? detectLineEndings(raw),
      mtimeMs: entry.mtimeMs,
      contentHash: entry.contentHash ?? (await sha256Text(normalized)),
      version: entry.version,
    };
  }

  const adapter: IndexedDbWorkspaceAdapter = {
    workspaceId,
    root,
    capabilities: {
      atomicWriteCas: true,
      atomicDeleteCas: true,
      atomicMoveCas: true,
    },
    cwd: () => root,
    async resolvePath(input, cwd = root) {
      await ensureWorkspace();
      return resolveWorkspacePath(input, cwd, root);
    },
    isSamePath(a, b) {
      return isSameWorkspacePath(a, b);
    },
    async stat(input): Promise<FileStat> {
      const fullPath = resolveWorkspacePath(input, root, root);
      if (fullPath === root) {
        await ensureWorkspace();
        return { exists: true, isFile: false, isDirectory: true, size: 0 };
      }
      const entry = await getEntry(fullPath);
      if (entry) {
        return {
          exists: true,
          isFile: entry.kind === 'file',
          isDirectory: entry.kind === 'directory',
          size: entry.size,
          mtimeMs: entry.mtimeMs,
          version: entry.version,
        };
      }
      const isDirectory = await hasChildren(fullPath);
      return {
        exists: isDirectory,
        isFile: false,
        isDirectory,
        size: 0,
      };
    },
    async readTextRange(input, options): Promise<WorkspaceTextRange> {
      const fullPath = resolveWorkspacePath(input, root, root);
      const { entry, normalized } = await readTextRecord(fullPath);
      const offset = Math.max(1, options.offsetLine ?? 1);
      const startIndex = offset - 1;
      const lines = normalized.split('\n');
      const selected = lines.slice(
        startIndex,
        options.limitLines === undefined ? undefined : startIndex + options.limitLines,
      );
      const content = selected.join('\n');
      const readBytes = byteLength(content);
      const limit =
        options.maxBytes ?? (options.limitLines === undefined ? maxReadBytes : undefined);
      if (limit !== undefined && readBytes > limit) {
        throw new Error('Selected file content exceeds maximum allowed size.');
      }
      return {
        content,
        startLine: offset,
        numLines: selected.length,
        totalLines: lines.length,
        totalBytes: byteLength(normalized),
        readBytes,
        mtimeMs: entry.mtimeMs,
        version: entry.version,
      };
    },
    readTextWithMetadata,
    async writeTextAtomic(input, content, writeOptions) {
      const fullPath = resolveWorkspacePath(input, root, root);
      if (writeOptions.createDirs) await ensureParentDirectories(fullPath);
      const contentHash = await sha256Text(content);
      const now = Date.now();
      const version = `v${now}-${Math.random().toString(36).slice(2)}`;
      await db.transaction('rw', db.entries, db.blobs, db.workspaces, async () => {
        const key = entryKey(workspaceId, fullPath);
        const currentEntry = await db.entries.get(key);
        const currentExists = currentEntry?.kind === 'file';
        if (
          writeOptions.expectedExists !== undefined &&
          writeOptions.expectedExists !== currentExists
        ) {
          throw workspaceWriteConflict('File existence changed since it was read.');
        }
        if (currentEntry?.kind === 'directory') {
          throw workspaceWriteConflict(`Cannot overwrite a directory: ${fullPath}`);
        }
        if (
          writeOptions.expectedVersion !== undefined &&
          writeOptions.expectedVersion !== currentEntry?.version
        ) {
          throw workspaceWriteConflict('File has changed since it was read.');
        }
        if (
          writeOptions.expectedContentHash !== undefined &&
          writeOptions.expectedContentHash !== currentEntry?.contentHash
        ) {
          throw workspaceWriteConflict('File has changed since it was read.');
        }
        if (
          writeOptions.expectedMtimeMs !== undefined &&
          (currentEntry?.mtimeMs === undefined ||
            currentEntry.mtimeMs > writeOptions.expectedMtimeMs) &&
          !writeOptions.expectedContentHash &&
          !writeOptions.expectedVersion
        ) {
          throw workspaceWriteConflict('File has changed since it was read.');
        }
        const lineEndings = writeOptions.lineEndings ?? currentEntry?.lineEndings ?? 'LF';
        const storedText = lineEndings === 'CRLF' ? content.replace(/\n/g, '\r\n') : content;
        await db.entries.put({
          key,
          workspaceId,
          path: fullPath,
          parentPath: dirname(fullPath),
          name: basename(fullPath),
          kind: 'file',
          size: byteLength(storedText),
          mtimeMs: now,
          version,
          encoding: writeOptions.encoding ?? currentEntry?.encoding ?? 'utf8',
          lineEndings,
          contentHash,
        });
        await db.blobs.put({
          key,
          workspaceId,
          path: fullPath,
          text: storedText,
        });
        const workspace = await db.workspaces.get(workspaceId);
        if (workspace)
          await db.workspaces.put({ ...workspace, updatedAt: new Date().toISOString() });
      });
      return { mtimeMs: now, contentHash, version };
    },
    async listDir(input) {
      const fullPath = trimTrailingSlash(resolveWorkspacePath(input, root, root));
      const info = await adapter.stat(fullPath);
      if (!info.exists || !info.isDirectory)
        throw new Error(`ENOTDIR: not a directory ${fullPath}`);
      const children = await db.entries
        .where('workspaceId')
        .equals(workspaceId)
        .filter((entry) => entry.parentPath === fullPath && entry.path !== fullPath)
        .toArray();
      const implicit = await implicitDirectoryEntries(fullPath);
      const byName = new Map<string, DirEntry>();
      for (const entry of [...children, ...implicit]) {
        byName.set(entry.name, {
          name: entry.name,
          path: entry.path,
          isFile: entry.kind === 'file',
          isDirectory: entry.kind === 'directory',
        });
      }
      return [...byName.values()].sort(compareDirEntries);
    },
    async createDirectory(input, createOptions) {
      const fullPath = trimTrailingSlash(resolveWorkspacePath(input, root, root));
      await ensureWorkspace();
      if (fullPath === root) return;

      const existingEntry = await getEntry(fullPath);
      if (existingEntry?.kind === 'file') throw new Error(`EEXIST: file exists at ${fullPath}`);
      if (existingEntry?.kind === 'directory') return;

      const recursive = createOptions?.recursive === true;
      const parentPath = dirname(fullPath);
      const parentInfo = await adapter.stat(parentPath);
      if (!recursive) {
        if (!parentInfo.exists)
          throw new Error(`ENOENT: parent directory does not exist ${parentPath}`);
        if (!parentInfo.isDirectory)
          throw new Error(`ENOTDIR: parent path is not a directory ${parentPath}`);
      } else {
        await ensureParentDirectories(fullPath);
      }

      await putDirectory(fullPath);
      const workspace = await db.workspaces.get(workspaceId);
      if (workspace) await db.workspaces.put({ ...workspace, updatedAt: new Date().toISOString() });
    },
    async glob(pattern, options) {
      const base = trimTrailingSlash(resolveWorkspacePath(options?.cwd ?? root, root, root));
      const re = globToRegExp(pattern);
      const files = await db.entries
        .where('workspaceId')
        .equals(workspaceId)
        .filter((entry) => entry.kind === 'file' && isUnderOrSame(entry.path, base))
        .toArray();
      return limitItems(
        files
          .map((file) => relativeForSearch(base, file.path))
          .filter((file) => re.test(file))
          .sort((a, b) => a.localeCompare(b)),
        options?.maxResults,
      );
    },
    async grep(pattern, options) {
      const base = trimTrailingSlash(resolveWorkspacePath(options?.cwd ?? root, root, root));
      const include = options?.include ? globToRegExp(options.include) : undefined;
      const re = new RegExp(pattern, 'i');
      const files = await db.entries
        .where('workspaceId')
        .equals(workspaceId)
        .filter((entry) => entry.kind === 'file' && isUnderOrSame(entry.path, base))
        .toArray();
      const matches: GrepMatch[] = [];
      for (const entry of files.sort((a, b) => a.path.localeCompare(b.path))) {
        const rel = relativeForSearch(base, entry.path);
        if (include && !include.test(rel)) continue;
        const blob = await db.blobs.get(entry.key);
        const text = normalizeText(blob?.text ?? '');
        text.split('\n').forEach((line, index) => {
          if (re.test(line)) matches.push({ path: rel, line: index + 1, text: line });
        });
        if (options?.maxMatches && matches.length >= options.maxMatches) {
          return matches.slice(0, options.maxMatches);
        }
      }
      return limitItems(matches, options?.maxMatches);
    },
    async deleteFile(input, options) {
      const fullPath = resolveWorkspacePath(input, root, root);
      if (fullPath === root) throw new Error('Cannot delete the workspace root.');
      await ensureWorkspace();
      await db.transaction('rw', db.entries, db.blobs, db.workspaces, async () => {
        const rootEntry = await db.entries.get(entryKey(workspaceId, fullPath));
        const entries = await db.entries
          .where('workspaceId')
          .equals(workspaceId)
          .filter((item) => isUnderOrSame(item.path, fullPath))
          .toArray();
        const exists = entries.length > 0;
        if (options?.expectedExists !== undefined && options.expectedExists !== exists) {
          throw workspaceWriteConflict('File existence changed since it was read.');
        }
        if (!exists) return;
        const isDirectory = rootEntry?.kind === 'directory' || rootEntry === undefined;
        if (isDirectory && options?.recursive !== true) {
          throw new Error(`EISDIR: cannot delete directory without recursive: ${fullPath}`);
        }
        if (
          options?.expectedVersion !== undefined &&
          options.expectedVersion !== rootEntry?.version
        ) {
          throw workspaceWriteConflict('File has changed since it was read.');
        }
        if (
          options?.expectedContentHash !== undefined &&
          options.expectedContentHash !== rootEntry?.contentHash
        ) {
          throw workspaceWriteConflict('File has changed since it was read.');
        }
        if (
          options?.expectedMtimeMs !== undefined &&
          options.expectedMtimeMs !== rootEntry?.mtimeMs
        ) {
          throw workspaceWriteConflict('File has changed since it was read.');
        }
        const keys = entries.map((item) => item.key);
        if (keys.length > 0) await db.entries.bulkDelete(keys);
        const blobKeys = entries.filter((item) => item.kind === 'file').map((item) => item.key);
        if (blobKeys.length > 0) await db.blobs.bulkDelete(blobKeys);
        const workspace = await db.workspaces.get(workspaceId);
        if (workspace)
          await db.workspaces.put({ ...workspace, updatedAt: new Date().toISOString() });
      });
    },
    async movePath(sourceInput, destinationInput, options) {
      const sourcePath = trimTrailingSlash(resolveWorkspacePath(sourceInput, root, root));
      const destinationPath = trimTrailingSlash(resolveWorkspacePath(destinationInput, root, root));
      if (sourcePath === root) throw new Error('Cannot move the workspace root.');
      if (sourcePath === destinationPath)
        throw new Error('Source and destination are the same path.');
      await ensureWorkspace();
      await db.transaction('rw', db.entries, db.blobs, db.workspaces, async () => {
        const allEntries = await db.entries.where('workspaceId').equals(workspaceId).toArray();
        const sourceEntry = allEntries.find((entry) => entry.path === sourcePath);
        const entries = allEntries.filter((entry) => isUnderOrSame(entry.path, sourcePath));
        const sourceExists = entries.length > 0;
        if (
          options?.expectedSourceExists !== undefined &&
          options.expectedSourceExists !== sourceExists
        ) {
          throw workspaceWriteConflict('Source existence changed since it was read.');
        }
        if (!sourceExists) {
          throw new Error(`ENOENT: source path does not exist ${sourcePath}`);
        }
        const sourceIsDirectory = sourceEntry?.kind === 'directory' || sourceEntry === undefined;
        if (sourceIsDirectory && isUnderOrSame(destinationPath, sourcePath)) {
          throw new Error(`Cannot move a directory into itself: ${sourcePath}`);
        }
        if (
          options?.expectedSourceVersion !== undefined &&
          options.expectedSourceVersion !== sourceEntry?.version
        ) {
          throw workspaceWriteConflict('Source has changed since it was read.');
        }
        if (
          options?.expectedSourceContentHash !== undefined &&
          options.expectedSourceContentHash !== sourceEntry?.contentHash
        ) {
          throw workspaceWriteConflict('Source has changed since it was read.');
        }
        if (
          options?.expectedSourceMtimeMs !== undefined &&
          options.expectedSourceMtimeMs !== sourceEntry?.mtimeMs
        ) {
          throw workspaceWriteConflict('Source has changed since it was read.');
        }
        const destinationExists = allEntries.some((entry) =>
          isUnderOrSame(entry.path, destinationPath),
        );
        if (
          options?.expectedDestinationExists !== undefined &&
          options.expectedDestinationExists !== destinationExists
        ) {
          throw workspaceWriteConflict('Destination existence changed since it was read.');
        }
        if (destinationExists) {
          throw new Error(`EEXIST: destination path already exists ${destinationPath}`);
        }
        const destinationParent = dirname(destinationPath);
        const parentEntry = allEntries.find((entry) => entry.path === destinationParent);
        const parentExists =
          destinationParent === root ||
          parentEntry?.kind === 'directory' ||
          allEntries.some((entry) => isUnderOrSame(entry.path, destinationParent));
        if (!parentExists) {
          throw new Error(`ENOENT: destination parent does not exist ${destinationParent}`);
        }
        if (parentEntry?.kind === 'file') {
          throw new Error(`ENOTDIR: destination parent is not a directory ${destinationParent}`);
        }

        const fileEntries = entries.filter((entry) => entry.kind === 'file');
        const blobs = await db.blobs.bulkGet(fileEntries.map((entry) => entry.key));
        const now = Date.now();
        const destinationDirectoryEntry: WebWorkspaceEntryRecord | undefined =
          sourceIsDirectory && !sourceEntry
            ? {
                key: entryKey(workspaceId, destinationPath),
                workspaceId,
                path: destinationPath,
                parentPath: dirname(destinationPath),
                name: basename(destinationPath),
                kind: 'directory',
                size: 0,
                mtimeMs: now,
                version: `d${now}`,
              }
            : undefined;
        const movedEntries = entries.map((entry): WebWorkspaceEntryRecord => {
          const movedPath = replacePathPrefix(entry.path, sourcePath, destinationPath);
          return {
            ...entry,
            key: entryKey(workspaceId, movedPath),
            path: movedPath,
            parentPath: movedPath === root ? dirname(root) : dirname(movedPath),
            name: movedPath === root ? basename(root) : basename(movedPath),
            mtimeMs: now,
            version: `${entry.kind === 'directory' ? 'd' : 'v'}${now}-${Math.random().toString(36).slice(2)}`,
          };
        });
        const movedBlobs = fileEntries.flatMap((entry, index): WebBlobRecord[] => {
          const blob = blobs[index];
          if (!blob) return [];
          const movedPath = replacePathPrefix(entry.path, sourcePath, destinationPath);
          return [
            {
              ...blob,
              key: entryKey(workspaceId, movedPath),
              path: movedPath,
            },
          ];
        });
        const entryKeys = entries.map((entry) => entry.key);
        if (entryKeys.length > 0) await db.entries.bulkDelete(entryKeys);
        const blobKeys = fileEntries.map((entry) => entry.key);
        if (blobKeys.length > 0) await db.blobs.bulkDelete(blobKeys);
        const nextEntries = destinationDirectoryEntry
          ? [destinationDirectoryEntry, ...movedEntries]
          : movedEntries;
        if (nextEntries.length > 0) await db.entries.bulkPut(nextEntries);
        if (movedBlobs.length > 0) await db.blobs.bulkPut(movedBlobs);
        const workspace = await db.workspaces.get(workspaceId);
        if (workspace)
          await db.workspaces.put({ ...workspace, updatedAt: new Date().toISOString() });
      });
    },
    async clear() {
      await ensureWorkspace();
      const entries = await db.entries.where('workspaceId').equals(workspaceId).primaryKeys();
      const blobs = await db.blobs.where('workspaceId').equals(workspaceId).primaryKeys();
      await db.transaction('rw', db.entries, db.blobs, db.workspaces, async () => {
        if (entries.length > 0) await db.entries.bulkDelete(entries as string[]);
        if (blobs.length > 0) await db.blobs.bulkDelete(blobs as string[]);
        await putDirectory(root);
        const workspace = await db.workspaces.get(workspaceId);
        if (workspace)
          await db.workspaces.put({ ...workspace, updatedAt: new Date().toISOString() });
      });
    },
    async importTextFiles(files) {
      for (const [path, content] of Object.entries(files)) {
        await adapter.writeTextAtomic(path, content, { createDirs: true });
      }
    },
    async listFiles() {
      await ensureWorkspace();
      const entries = await db.entries
        .where('workspaceId')
        .equals(workspaceId)
        .filter((entry) => entry.kind === 'file')
        .toArray();
      return entries
        .map((entry) => ({
          name: entry.name,
          path: entry.path,
          isFile: true,
          isDirectory: false,
        }))
        .sort(compareDirEntries);
    },
  };

  return adapter;

  async function hasChildren(path: string): Promise<boolean> {
    await ensureWorkspace();
    const prefix = `${trimTrailingSlash(path)}/`;
    const child = await db.entries
      .where('workspaceId')
      .equals(workspaceId)
      .filter((entry) => entry.path.startsWith(prefix))
      .first();
    return Boolean(child);
  }

  async function implicitDirectoryEntries(parentPath: string): Promise<WebWorkspaceEntryRecord[]> {
    const prefix = `${trimTrailingSlash(parentPath)}/`;
    const entries = await db.entries
      .where('workspaceId')
      .equals(workspaceId)
      .filter((entry) => entry.path.startsWith(prefix) && entry.path !== parentPath)
      .toArray();
    const out = new Map<string, WebWorkspaceEntryRecord>();
    for (const entry of entries) {
      const rel = entry.path.slice(prefix.length);
      const childName = rel.split('/')[0];
      if (!childName || rel === childName) continue;
      const childPath = `${trimTrailingSlash(parentPath)}/${childName}`;
      out.set(childName, {
        key: entryKey(workspaceId, childPath),
        workspaceId,
        path: childPath,
        parentPath,
        name: childName,
        kind: 'directory',
        size: 0,
        mtimeMs: entry.mtimeMs,
        version: entry.version,
      });
    }
    return [...out.values()];
  }
}

export function entryKey(workspaceId: string, path: string): string {
  return `${workspaceId}\u0000${path}`;
}

function normalizeText(input: string): string {
  return input.replace(/\r\n/g, '\n');
}

function detectLineEndings(input: string): 'LF' | 'CRLF' {
  return input.includes('\r\n') ? 'CRLF' : 'LF';
}

function isUnderOrSame(path: string, base: string): boolean {
  const normalizedBase = trimTrailingSlash(base);
  return path === normalizedBase || path.startsWith(`${normalizedBase}/`);
}

function replacePathPrefix(path: string, sourcePrefix: string, destinationPrefix: string): string {
  const normalizedSource = trimTrailingSlash(sourcePrefix);
  const normalizedDestination = trimTrailingSlash(destinationPrefix);
  if (path === normalizedSource) return normalizedDestination;
  return `${normalizedDestination}/${path.slice(normalizedSource.length + 1)}`;
}

function relativeForSearch(base: string, path: string): string {
  const rel = relativePath(base, path);
  return rel || basename(path);
}

function compareDirEntries(a: DirEntry, b: DirEntry): number {
  if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
  return a.name.localeCompare(b.name);
}
