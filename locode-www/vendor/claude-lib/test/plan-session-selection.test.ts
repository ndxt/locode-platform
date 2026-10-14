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
      'resume this plan',
    ])
      expect(requestsActivePlan(prompt)).toBe(true);
    for (const prompt of ['继续', '打开计划看看', '修改这个接口', '解释当前计划'])
      expect(requestsActivePlan(prompt)).toBe(false);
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
      path: '/module/plan.md',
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
    const getNode = vi
      .fn()
      .mockResolvedValue({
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
      path: '/plan.md',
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
