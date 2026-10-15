import { describe, expect, it, vi } from 'vitest';
import {
  readActivePlanReference,
  requestsActivePlan,
  resumeRequestedPlanSession,
} from '../packages/locode-bridge/src/planSessionSelection.js';

describe('file-tree plan selection and original-session continuation', () => {
  it('only selects the visible plan when the user explicitly refers to it', () => {
    for (const prompt of [
      '按照当前计划持续开发',
      '继续这个计划',
      '依据这份研发计划开发',
      '请按当前计划实施',
      '请继续执行当前计划',
      '请执行选中计划，先完成依赖就绪的任务，不要发布',
      '这份开发计划请继续执行',
      '按当前计划执行但不要发布',
      '按照当前计划开发，先不进入T07',
      '按当前计划执行但不要执行T07',
      'resume this plan',
      'Please execute the current plan',
      'Please execute the current plan but do not publish',
      'Please execute the current plan but do not implement T07',
    ])
      expect(requestsActivePlan(prompt)).toBe(true);
    for (const prompt of [
      '继续',
      '重试',
      '打开计划看看',
      '修改这个接口',
      '解释当前计划',
      '根据当前计划说明风险',
      '按照当前计划调整文档',
      '不要执行当前计划',
      '请不要按当前计划开发',
      '评审当前计划，不要执行',
      '当前计划暂不执行',
      '按当前计划不要执行',
      '暂不执行当前计划',
      '请继续这个计划的评审',
      '请按当前计划继续讨论',
      '请按当前计划继续进行分析',
      '当前计划请继续进行评审',
      '请评审当前计划是否适合开发',
      '请执行当前计划吗',
      '执行当前计划前先说明风险',
      '执行当前计划的成本是多少',
      '如何执行当前计划？',
      '文档中的“执行当前计划”是什么意思',
      '请根据需求制定一个研发计划',
      'docs/研发计划.md',
      'Review this plan before deciding whether to execute it',
      'Please do not execute this plan',
      'Continue this plan review',
      'How do I execute this plan?',
    ])
      expect(requestsActivePlan(prompt)).toBe(false);
  });
  it('does not read or resume a visible typed plan for a document-only request', async () => {
    const getNode = vi.fn().mockResolvedValue({
      id: 'visible-plan',
      remoteId: 'saved-plan',
      type: 'file',
      fileType: 'md',
      docType: 'plan',
      path: '/docs/研发计划.md',
    });
    const host = {
      session: { id: 'current-session', dispose: vi.fn() },
      findPlanSession: vi.fn(async () => 'original-session'),
      createSession: vi.fn(),
    };
    for (const text of [
      '根据当前计划说明风险',
      '按照当前计划调整文档',
      '不要执行当前计划',
      '评审当前计划，不要执行',
      '继续',
      'docs/研发计划.md',
    ]) {
      const requested = requestsActivePlan(text)
        ? await readActivePlanReference({
            vfs: { getNode } as never,
            projectId: 'app',
            fileId: 'visible-plan',
          })
        : undefined;
      if (requested) await resumeRequestedPlanSession(host as never, requested.documentId);
    }
    expect(getNode).not.toHaveBeenCalled();
    expect(host.findPlanSession).not.toHaveBeenCalled();
    expect(host.session.dispose).not.toHaveBeenCalled();
    expect(host.createSession).not.toHaveBeenCalled();
    expect(host.session.id).toBe('current-session');
  });
  it('uses the native document identity and does not mistake another Markdown type for a plan', async () => {
    const getNode = vi.fn().mockResolvedValue({
      id: 'node-local',
      remoteId: 'doc-real',
      type: 'file',
      fileType: 'md',
      docType: 'plan',
      path: '/module/plan.md',
    });
    const input = { vfs: { getNode } as never, projectId: 'app', fileId: 'node-local' };
    expect(await readActivePlanReference(input)).toEqual({
      documentId: 'doc-real',
      path: 'module/plan.md',
    });
    getNode.mockResolvedValue({ type: 'file', fileType: 'md', docType: 'requirement' });
    expect(await readActivePlanReference(input)).toBeUndefined();
    getNode.mockResolvedValue({ id: 'node-local', type: 'file', fileType: 'md', docType: 'plan' });
    await expect(readActivePlanReference(input)).rejects.toThrow('保存并同步');
  });
  it('restores the original session before sending and keeps fresh plans in their current session', async () => {
    const dispose = vi.fn(async () => undefined);
    const createSession = vi.fn(async () => ({ id: 'original-session' }));
    const host = {
      session: { id: 'fresh-session', dispose },
      findPlanSession: vi.fn(async () => 'original-session'),
      createSession,
    };
    expect(await resumeRequestedPlanSession(host as never, 'doc-real')).toBe(true);
    expect(dispose).toHaveBeenCalledOnce();
    expect(createSession).toHaveBeenCalledWith({ sessionId: 'original-session', resume: true });
    expect(host.session.id).toBe('original-session');
    expect(await resumeRequestedPlanSession(host as never, 'doc-real')).toBe(false);
    expect(createSession).toHaveBeenCalledOnce();
  });
  it('refuses unsaved or pending plan edits rather than executing an older backend source', async () => {
    const getNode = vi.fn().mockResolvedValue({
      type: 'file',
      fileType: 'md',
      docType: 'plan',
      remoteId: 'doc-real',
      path: '/plan.md',
    });
    const getFileSyncState = vi.fn().mockResolvedValue({ status: 'clean' });
    const input = { vfs: { getNode, getFileSyncState } as never, projectId: 'app', fileId: 'node' };
    await expect(readActivePlanReference({ ...input, isDirty: true })).rejects.toThrow('尚未保存');
    expect(getFileSyncState).not.toHaveBeenCalled();
    for (const status of ['pending', 'syncing', 'conflict', 'error', 'recovery', 'local-only']) {
      getFileSyncState.mockResolvedValue({ status });
      await expect(readActivePlanReference(input)).rejects.toThrow('尚未同步完成');
    }
    getFileSyncState.mockResolvedValue({ status: 'clean' });
    expect(await readActivePlanReference(input)).toEqual({
      documentId: 'doc-real',
      path: 'plan.md',
    });
  });
  it('does not dispose current work when engine/owner lookup rejects recovery', async () => {
    const dispose = vi.fn();
    const host = {
      session: { id: 'fresh', dispose },
      findPlanSession: vi.fn().mockRejectedValue(new Error('original engine required')),
      createSession: vi.fn(),
    };
    await expect(resumeRequestedPlanSession(host as never, 'doc-real')).rejects.toThrow('engine');
    expect(dispose).not.toHaveBeenCalled();
    expect(host.createSession).not.toHaveBeenCalled();
  });
});
