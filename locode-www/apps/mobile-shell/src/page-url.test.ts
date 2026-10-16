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
    expect(url.pathname).toBe('/applications/');
    expect(url.search).toBe('');
    expect(url.hash).toBe('#/page/page%2F2?applicationId=app+1&__locodePreview=draft');
    expect(url.toString().includes('top-secret-token')).toBe(false);
    expect(url.searchParams.has('token')).toBe(false);
  });
});

describe('buildShellBootstrapDocument', () => {
  it('writes the token for the page origin and opens the page without putting the token in the address', () => {
    const pageUrl = buildShellPageUrl(
      'http://10.0.2.2:8890/applications',
      'TestOnt02',
      '8fc902b78d630ad07ab90569170495f2',
    );
    const document = buildShellBootstrapDocument(pageUrl, 'session-token</script>');

    const navigation = new URL(pageUrl);
    navigation.searchParams.set('__locodePreview', 'draft');
    navigation.searchParams.set('__locodeShell', '1');
    expect(document.baseUrl).toBe('http://10.0.2.2:8890/applications/');
    expect(document.html).toContain('locode2_store');
    expect(document.html).toContain('session-token\\u003c/script>');
    expect(document.html).toContain(`location.replace(${JSON.stringify(navigation.toString())})`);
    expect(navigation.hash).toBe(new URL(pageUrl).hash);
    expect(navigation.toString().includes('session-token')).toBe(false);
  });
});
