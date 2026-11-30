import { describe, expect, it } from 'vitest';
import { buildShellBootstrapDocument, buildShellPageUrl } from './page-url';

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
    expect(url.pathname).toBe('/applications/app%201/page/page%2F2');
    expect(url.search).toBe('?view=standalone&__locodePreview=draft');
    expect(url.hash).toBe('');
    expect(url.toString().includes('top-secret-token')).toBe(false);
    expect(url.searchParams.has('token')).toBe(false);
  });
});

describe('buildShellBootstrapDocument', () => {
  it('writes the token for the page origin and opens the page without putting the token in the address', () => {
    const pageUrl = buildShellPageUrl(
      'http://10.0.2.2:8890/applications',
      'Pntkpkaw',
      'b47297c03c5fccc96f7f39babff17790',
    );
    const document = buildShellBootstrapDocument(pageUrl, 'session-token</script>');

    expect(document.baseUrl).toBe(
      'http://10.0.2.2:8890/applications/Pntkpkaw/page/b47297c03c5fccc96f7f39babff17790',
    );
    expect(document.html).toContain('locode2_store');
    expect(document.html).toContain('session-token\\u003c/script>');
    expect(document.html).toContain(`location.replace(${JSON.stringify(pageUrl)})`);
    expect(pageUrl).not.toContain('session-token');
  });
});
