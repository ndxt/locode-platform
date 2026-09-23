// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildIssueReturnUrl, returnToIssue, resolveTrustedIdeOrigin } from './issue-integration';

describe('applications Issue integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('builds a return link and never uses a wildcard postMessage target', () => {
    const url = new URL(buildIssueReturnUrl('app-a', 'task-1', 'https://ide.example.com'));
    expect(url.searchParams.get('issueAction')).toBe('view');
    expect(url.searchParams.get('issueTaskId')).toBe('task-1');
    expect(url.searchParams.has('token')).toBe(false);

    const postMessage = vi.fn();
    Object.defineProperty(window, 'opener', {
      configurable: true,
      value: { closed: false, postMessage },
    });
    returnToIssue('app-a', 'task-1', resolveTrustedIdeOrigin());
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'locode:open-issue',
        applicationId: 'app-a',
        taskId: 'task-1',
      }),
      expect.not.stringContaining('*'),
    );
  });

  it('does not message an opener when the declared IDE origin is untrusted', () => {
    const postMessage = vi.fn();
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    Object.defineProperty(window, 'opener', {
      configurable: true,
      value: { closed: false, postMessage },
    });

    returnToIssue('app-a', 'task-1', 'https://untrusted.example.com');

    expect(postMessage).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith(
      expect.stringContaining('issueAction=view'),
      '_blank',
      'noopener',
    );
  });
});
