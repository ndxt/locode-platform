import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRuntimeFeedbackContext } from './runtime-feedback-context';

describe('runtime feedback context', () => {
  beforeEach(() => localStorage.clear());

  it('isolates drafts by application, tenant and user and restores the same scope', async () => {
    const scope = { applicationId: 'app-a', topUnit: 'tenant-a', userCode: 'member-a' };
    const request = vi.fn();
    const context = createRuntimeFeedbackContext(scope, { client: { request } });
    await context.persistence!.setJSON('issues.drafts', 'same-key', { title: 'unsent' });
    for (const otherScope of [
      { ...scope, applicationId: 'app-b' },
      { ...scope, userCode: 'member-b' },
      { ...scope, topUnit: 'tenant-b' },
    ]) {
      const other = createRuntimeFeedbackContext(otherScope, { client: { request } });
      expect(await other.persistence!.getJSON('issues.drafts', 'same-key')).toBeUndefined();
      await other.persistence!.remove('issues.drafts', 'same-key');
    }
    const reopened = createRuntimeFeedbackContext(scope, { client: { request } });
    expect(await reopened.persistence!.getJSON('issues.drafts', 'same-key')).toEqual({
      title: 'unsent',
    });
    expect(request).not.toHaveBeenCalled();
  });

  it('uses already loaded runtime pages for hints without querying IDE resources', () => {
    const request = vi.fn();
    const context = createRuntimeFeedbackContext(
      { applicationId: 'app-a', topUnit: 'tenant-a', userCode: 'member-a' },
      { client: { request }, resources: [{ id: 'page-a', name: '订单列表' }] },
    );
    expect(context.filesystem!.queryFileOptions!('page')).toEqual([
      expect.objectContaining({
        rawValue: 'page-a',
        remoteId: 'page-a',
        runtimeId: 'page-a',
        fileType: 'page',
        fileName: '订单列表',
      }),
    ]);
    expect(context.filesystem!.queryFileOptions!('api')).toEqual([]);
    expect(request).not.toHaveBeenCalled();
  });

  it('reports unavailable draft storage without blocking the form or successful submission', async () => {
    const warning = vi.fn();
    const failure = () => {
      throw new Error('Blocked storage');
    };
    const context = createRuntimeFeedbackContext(
      { applicationId: 'app-a', topUnit: 'tenant-a', userCode: 'member-a' },
      {
        client: { request: vi.fn() },
        notifications: { warning },
        storage: { getItem: failure, setItem: failure, removeItem: failure } as unknown as Storage,
      },
    );
    expect(await context.persistence!.getJSON('issues.drafts', 'key')).toBeUndefined();
    await expect(context.persistence!.setJSON('issues.drafts', 'key', {})).resolves.toBeUndefined();
    await expect(context.persistence!.remove('issues.drafts', 'key')).resolves.toBeUndefined();
    expect(warning).toHaveBeenCalledOnce();
  });
});
