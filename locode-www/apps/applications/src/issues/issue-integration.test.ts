// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildIssueFeedbackUrl,
  buildIssueReturnUrl,
  openIssueFeedback,
  resolveTrustedIdeOrigin,
} from './issue-integration';

describe('applications Issue integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('builds a token-free feedback deep link', () => {
    const url = new URL(
      buildIssueFeedbackUrl(
        {
          applicationId: 'app-a',
          pageId: 'page-1',
          pageName: '订单列表',
        },
        'https://ide.example.com',
      ),
    );
    expect(url.origin).toBe('https://ide.example.com');
    expect(url.searchParams.get('issueAction')).toBe('create');
    expect(url.searchParams.get('issueTemplateId')).toBe('bug');
    expect(url.searchParams.get('issueResourceId')).toBe('page-1');
    expect(url.searchParams.has('token')).toBe(false);
  });

  it('builds a return link and never uses a wildcard postMessage target', () => {
    const url = new URL(buildIssueReturnUrl('app-a', 'task-1', 'https://ide.example.com'));
    expect(url.searchParams.get('issueAction')).toBe('view');
    expect(url.searchParams.get('issueTaskId')).toBe('task-1');

    const postMessage = vi.fn();
    Object.defineProperty(window, 'opener', {
      configurable: true,
      value: { closed: false, postMessage },
    });
    openIssueFeedback(
      { applicationId: 'app-a', pageId: 'p1', pageName: '页面' },
      resolveTrustedIdeOrigin(),
    );
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'locode:create-issue' }),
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

    openIssueFeedback(
      { applicationId: 'app-a', pageId: 'p1', pageName: '页面' },
      'https://untrusted.example.com',
    );

    expect(postMessage).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith(
      expect.stringContaining('issueAction=create'),
      '_blank',
      'noopener',
    );
  });
});
