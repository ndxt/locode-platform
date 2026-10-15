import { describe, expect, it } from 'vitest';
import { buildShellPageUrl } from './page-url';

describe('buildShellPageUrl', () => {
  it('builds an application page url without copying a token from the base address', () => {
    const url = new URL(
      buildShellPageUrl(
        'http://10.0.2.2:8890/applications/?token=top-secret-token#session',
        'app 1',
        'page/2',
      ),
    );

    expect(url.origin).toBe('http://10.0.2.2:8890');
    expect(url.pathname).toBe('/applications/');
    expect(url.search).toBe('');
    expect(url.hash).toBe('#/page/page%2F2?applicationId=app+1&__locodePreview=draft');
    expect(url.toString().includes('top-secret-token')).toBe(false);
    expect(url.searchParams.has('token')).toBe(false);
  });
});
