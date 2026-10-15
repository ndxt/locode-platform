import type { VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { toWorkspaceRelativePath } from '@shenbi/editor-core';
import type { LocodeRuntimeHost } from './runtimeHost.js';

/** Only an affirmative execution request may select another plan's original session. */
export function requestsActivePlan(userText: string): boolean {
  const reference = '(?:这(?:份|个)?|当前|选中|打开的)\\s*(?:研发|开发|模块)?计划';
  const clause = '[^，,。；;！？!?\\n]';
  const negative = '(?:不要|暂不|先不|先别|不再|不能|无需|禁止|别|勿|不)';
  const negativeExecution = `${negative}\\s*(?:(?:再|继续|开始|持续|逐步|分批|进行)\\s*)*(?:执行|实施|开发|推进|继续|恢复)`;
  if (
    new RegExp(
      `${negative}\\s*(?:按(?:照)?|依据|根据|基于)\\s*${reference}|${negativeExecution}${clause}{0,24}${reference}|${reference}\\s*(?:请\\s*)?(?:我们\\s*)?(?:暂时\\s*)?${negativeExecution}`,
    ).test(userText) ||
    /\b(?:do\s+not|don't|never|avoid)\s+(?:follow|resume|continue|execute|implement)\s+(?:this|the current|selected)\s+plan\b/i.test(
      userText,
    ) ||
    /(?:[？?]|吗|么)\s*$/.test(userText.trim())
  )
    return false;

  const lead = '(?:^|[，,。；;！!\\n])\\s*(?:(?:请你?|请帮我|帮我|麻烦你?|现在|接下来|然后)\\s*)*';
  const execution = '(?:执行|实施|开发|推进|继续|恢复)';
  const modifiers = '(?:(?:开始|继续|持续|逐步|分批|进行)\\s*)*';
  const observation =
    '(?:查看|阅读|解释|说明|评审|审阅|讨论|分析|总结|修改|编辑|完善|编写|编制|制定|设计|规划|翻译|校对)';
  const referenceOnly = `(?:的)?${modifiers}(?:${observation}|成本|风险|可行性)|之前|前`;
  // References, quoted examples and questions are not execution directives.
  return new RegExp(
    `${lead}(?:(?:按(?:照)?|依据|根据|基于)\\s*${reference}\\s*${modifiers}${execution}(?!\\s*${modifiers}${observation})|${modifiers}${execution}\\s*${reference}(?!\\s*(?:${referenceOnly}))|${reference}\\s*(?:[，,：:]\\s*)?(?:请\\s*)?${modifiers}${execution}(?!\\s*${modifiers}${observation}))|(?:^|[.!;\\n])\\s*(?:please\\s+)?(?:follow|resume|continue|execute|implement)\\s+(?:this|the current|selected)\\s+plan(?!\\s+(?:review|explanation|discussion|editing))`,
    'i',
  ).test(userText);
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
