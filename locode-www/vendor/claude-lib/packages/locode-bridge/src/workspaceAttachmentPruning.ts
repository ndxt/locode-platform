import type {
  DirEntry,
  RuntimeAttachment,
  WorkspaceAdapter,
} from '@local/claude-code-agent-runtime/browser';
import type { WebAttachmentRecord } from '@local/claude-code-agent-web';
import { isLocodeDatabaseSnapshotReference } from './locodeWorkspaceAdapter.js';

export interface WorkspaceAttachmentPruneResult {
  attachments: RuntimeAttachment[];
  removed: RuntimeAttachment[];
}

export function getWorkspaceAttachmentPath(attachment: RuntimeAttachment): string | undefined {
  const metadata = attachment.metadata ?? {};
  const metadataSource = stringValue(metadata.source);
  const metadataPath = stringValue(metadata.path);
  if (metadataSource === 'workspace') {
    return normalizeWorkspaceContextPath(metadataPath ?? attachment.uri);
  }
  if (metadataPath && isWorkspacePathLike(metadataPath)) {
    return normalizeWorkspaceContextPath(metadataPath);
  }
  if (attachment.uri && isWorkspacePathLike(attachment.uri)) {
    return normalizeWorkspaceContextPath(attachment.uri);
  }
  return undefined;
}

export function normalizeWorkspaceContextPath(path: string | undefined): string | undefined {
  if (!path) return undefined;
  const trimmed = path.trim();
  if (!trimmed || hasUriScheme(trimmed)) return undefined;
  const normalized = trimmed.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/+$/g, '');
  if (!normalized) return undefined;
  if (normalized === '/workspace') return '/workspace';
  if (normalized.startsWith('/workspace/')) return normalized;
  if (normalized === 'workspace') return '/workspace';
  if (normalized.startsWith('workspace/')) return `/${normalized}`;
  return normalized.startsWith('/') ? `/workspace${normalized}` : `/workspace/${normalized}`;
}

export function filterKnownExistingWorkspaceAttachments(
  attachments: RuntimeAttachment[],
  files: DirEntry[],
): RuntimeAttachment[] {
  const visiblePaths = workspaceFilePathSet(files);
  return attachments.filter((attachment) => {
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
  return records.filter((record) => {
    const path = normalizeWorkspaceContextPath(record.sourceUri);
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
    kept.push(attachment);
  }
  return { attachments: removed.length > 0 ? kept : attachments, removed };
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
      kept.push(attachment);
      continue;
    }
    if (workspace && (await workspacePathExists(workspace, path))) {
      kept.push(attachment);
      continue;
    }
    if (!workspace && isHiddenDatabaseWorkspacePath(path)) {
      kept.push(attachment);
      continue;
    }
    removed.push(attachment);
  }
  return { attachments: removed.length > 0 ? kept : attachments, removed };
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

function isWorkspacePathLike(path: string): boolean {
  if (hasUriScheme(path)) return false;
  const normalized = path.trim().replace(/\\/g, '/');
  return (
    normalized.startsWith('/workspace') ||
    normalized.startsWith('workspace/') ||
    normalized.startsWith('/')
  );
}

function hasUriScheme(value: string): boolean {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(value) || value.startsWith('skill:');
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
