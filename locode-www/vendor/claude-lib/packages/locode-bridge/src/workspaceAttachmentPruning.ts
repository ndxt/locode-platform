import type {
  DirEntry,
  RuntimeAttachment,
  WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/browser';
import type { WebAttachmentRecord } from '@local/claude-code-agent-web';
import { toWorkspaceRelativePath } from '@shenbi/editor-core';
import { isLocodeDatabaseSnapshotReference } from './locodeWorkspaceAdapter.js';

export interface WorkspaceAttachmentPruneResult {
  attachments: RuntimeAttachment[];
  removed: RuntimeAttachment[];
}

export function getWorkspaceAttachmentPath(attachment: RuntimeAttachment): string | undefined {
  const metadata = attachment.metadata ?? {};
  if (metadata.source !== 'workspace') return undefined;
  return normalizeWorkspaceAttachmentSourcePath(stringValue(metadata.path) ?? attachment.uri);
}

// Mentions are file references, even when a file name happens to read like an instruction.
export function textWithoutFileMentions(
  text: string,
  attachments: RuntimeAttachment[],
  files: DirEntry[],
): string {
  if (!text.includes('@')) return text;
  const labels = new Set<string>();
  for (const attachment of attachments) {
    for (const label of [
      getWorkspaceAttachmentPath(attachment),
      attachment.name ?? attachment.uri,
    ]) {
      if (label && text.includes('@' + label)) labels.add(label);
    }
  }
  for (const file of files) {
    if (file.isFile && text.includes('@' + file.path)) labels.add(file.path);
  }
  if (!labels.size) return text;
  const alternatives = [...labels]
    .sort((a, b) => b.length - a.length)
    .map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return text.replace(
    new RegExp(
      '@(?:' + alternatives.join('|') + ')(?=$|[\\s,!?;:)，。！？、；：）】]|\\.(?=\\s|$))',
      'gu',
    ),
    ' ',
  );
}

export function normalizeWorkspaceContextPath(path: string | undefined): string | undefined {
  if (!path) return undefined;
  const trimmed = path.trim();
  if (!trimmed || hasUriScheme(trimmed)) return undefined;
  return toWorkspaceRelativePath(trimmed).replace(/\/+$/g, '') || undefined;
}

/** Only the explicit Locode workspace attachment source used the old virtual mount prefix. */
function normalizeWorkspaceAttachmentSourcePath(path: string | undefined): string | undefined {
  const normalized = path?.replace(/\\/g, '/');
  return normalizeWorkspaceContextPath(
    normalized?.startsWith('/workspace/') ? normalized.slice('/workspace/'.length) : normalized,
  );
}

export function normalizeWorkspaceAttachment(attachment: RuntimeAttachment): RuntimeAttachment {
  if (attachment.metadata?.source !== 'workspace') return attachment;
  const path = getWorkspaceAttachmentPath(attachment);
  if (!path || (attachment.uri === path && attachment.metadata.path === path)) return attachment;
  return { ...attachment, uri: path, metadata: { ...attachment.metadata, path } };
}

/** These source URIs belong to the authenticated Locode session's workspace attachment history. */
export function normalizeWorkspaceAttachmentRecord(
  record: WebAttachmentRecord,
): WebAttachmentRecord {
  if (!record.sourceUri?.startsWith('/workspace/')) return record;
  const sourceUri = normalizeWorkspaceAttachmentSourcePath(record.sourceUri);
  if (!sourceUri || sourceUri === record.sourceUri) return record;
  return { ...record, sourceUri };
}

export function filterKnownExistingWorkspaceAttachments(
  attachments: RuntimeAttachment[],
  files: DirEntry[],
): RuntimeAttachment[] {
  const visiblePaths = workspaceFilePathSet(files);
  return attachments.map(normalizeWorkspaceAttachment).filter((attachment) => {
    const path = getWorkspaceAttachmentPath(attachment);
    if (!path || visiblePaths.has(path)) return true;
    return isHiddenDatabaseWorkspacePath(path);
  });
}

export function filterWorkspaceAttachmentHistory(
  records: WebAttachmentRecord[],
  files: DirEntry[],
): WebAttachmentRecord[] {
  const visiblePaths = workspaceFilePathSet(files);
  return records.map(normalizeWorkspaceAttachmentRecord).filter((record) => {
    // New workspace references are relative; unrelated absolute upload sources are not VFS files.
    const path = record.sourceUri?.startsWith('/')
      ? undefined
      : normalizeWorkspaceContextPath(record.sourceUri);
    if (!path || visiblePaths.has(path)) return true;
    return isHiddenDatabaseWorkspacePath(path);
  });
}

export function pruneWorkspaceAttachmentsForDeletedPath(
  attachments: RuntimeAttachment[],
  deletedPath: string | undefined,
): WorkspaceAttachmentPruneResult {
  const normalizedDeletedPath = normalizeWorkspaceContextPath(deletedPath);
  if (!normalizedDeletedPath) {
    return { attachments, removed: [] };
  }
  const kept: RuntimeAttachment[] = [];
  const removed: RuntimeAttachment[] = [];
  for (const attachment of attachments) {
    const path = getWorkspaceAttachmentPath(attachment);
    if (path && isSameOrChildWorkspacePath(path, normalizedDeletedPath)) {
      removed.push(attachment);
      continue;
    }
    kept.push(normalizeWorkspaceAttachment(attachment));
  }
  return {
    attachments:
      removed.length > 0 || kept.some((attachment, index) => attachment !== attachments[index])
        ? kept
        : attachments,
    removed,
  };
}

export async function pruneMissingWorkspaceAttachments(
  attachments: RuntimeAttachment[],
  files: DirEntry[],
  workspace?: Pick<WorkspaceAdapter, 'stat'> | undefined,
): Promise<WorkspaceAttachmentPruneResult> {
  const visiblePaths = workspaceFilePathSet(files);
  const kept: RuntimeAttachment[] = [];
  const removed: RuntimeAttachment[] = [];
  for (const attachment of attachments) {
    const path = getWorkspaceAttachmentPath(attachment);
    if (!path || visiblePaths.has(path)) {
      kept.push(normalizeWorkspaceAttachment(attachment));
      continue;
    }
    if (workspace && (await workspacePathExists(workspace, path))) {
      kept.push(normalizeWorkspaceAttachment(attachment));
      continue;
    }
    if (!workspace && isHiddenDatabaseWorkspacePath(path)) {
      kept.push(normalizeWorkspaceAttachment(attachment));
      continue;
    }
    removed.push(attachment);
  }
  return {
    attachments:
      removed.length > 0 || kept.some((attachment, index) => attachment !== attachments[index])
        ? kept
        : attachments,
    removed,
  };
}

export function describeRemovedWorkspaceAttachments(attachments: RuntimeAttachment[]): string {
  const names = attachments
    .map(
      (attachment) => getWorkspaceAttachmentPath(attachment) ?? attachment.name ?? attachment.uri,
    )
    .filter((value): value is string => Boolean(value));
  if (names.length === 0) return '';
  const visibleNames = names.slice(0, 5);
  const suffix = names.length > visibleNames.length ? ` 等 ${names.length} 个` : '';
  return `${visibleNames.join('、')}${suffix}`;
}

function workspaceFilePathSet(files: DirEntry[]): Set<string> {
  const paths = new Set<string>();
  for (const file of files) {
    const path = normalizeWorkspaceContextPath(file.path);
    if (path) paths.add(path);
  }
  return paths;
}

function hasUriScheme(value: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(value);
}

function isHiddenDatabaseWorkspacePath(path: string): boolean {
  const fileName = path.split('/').filter(Boolean).at(-1);
  return isLocodeDatabaseSnapshotReference(fileName);
}

async function workspacePathExists(
  workspace: Pick<WorkspaceAdapter, 'stat'>,
  path: string,
): Promise<boolean> {
  const stat = await workspace.stat(path).catch(() => undefined);
  return Boolean(stat?.exists && stat.isFile);
}

function isSameOrChildWorkspacePath(path: string, parentPath: string): boolean {
  return path === parentPath || path.startsWith(`${parentPath}/`);
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
