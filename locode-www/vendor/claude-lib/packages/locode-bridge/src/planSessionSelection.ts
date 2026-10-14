import type { VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { toWorkspaceRelativePath } from '@shenbi/editor-core';
import type { LocodeRuntimeHost } from './runtimeHost.js';

/** A plain continuation belongs to the current session, even if another file is visible. */
export function requestsActivePlan(userText: string): boolean {
  return /(?:按(?:照)?|依据|根据|继续|执行|推进|恢复)[\s\S]{0,24}(?:这(?:份|个)?|当前|选中|打开的)\s*(?:研发|开发|模块)?计划|(?:这(?:份|个)?|当前|选中|打开的)\s*(?:研发|开发|模块)?计划[\s\S]{0,24}(?:继续|执行|开发|推进|恢复)|(?:follow|resume|continue|execute)\s+(?:this|the current|selected)\s+plan/i.test(
    userText,
  );
}

export async function readActivePlanReference(input: {
  vfs: VirtualFileSystemAdapter;
  projectId: string;
  fileId?: string;
  isDirty?: boolean | undefined;
}): Promise<{ documentId: string; path: string } | undefined> {
  if (!input.fileId) return undefined;
  const node = await input.vfs.getNode(input.projectId, input.fileId);
  if (node?.type !== 'file' || node.fileType !== 'md' || node.docType !== 'plan') return undefined;
  if (input.isDirty) throw new Error('当前计划有尚未保存的修改，请保存并同步后再按此计划开发。');
  const syncState = await input.vfs.getFileSyncState?.(input.projectId, input.fileId);
  if (syncState && !['clean', 'metadata-only'].includes(syncState.status)) {
    throw new Error('当前计划尚未同步完成，请先处理保存或同步状态，再按此计划开发。');
  }
  // A workspace node ID is not a backend document identity.
  if (!node.remoteId) throw new Error('请先保存并同步当前计划文档，再按此计划开发。');
  return { documentId: node.remoteId, path: toWorkspaceRelativePath(node.path) };
}

export async function resumeRequestedPlanSession(
  host: Pick<LocodeRuntimeHost, 'session' | 'findPlanSession' | 'createSession'>,
  documentId: string,
): Promise<boolean> {
  const originalSessionId = await host.findPlanSession(documentId);
  if (!originalSessionId || originalSessionId === host.session.id) return false;
  await host.session.dispose();
  host.session = await host.createSession({ sessionId: originalSessionId, resume: true });
  return true;
}
