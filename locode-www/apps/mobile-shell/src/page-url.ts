export function buildShellPageUrl(
  h5BaseUrl: string,
  applicationId: string,
  pageId: string,
): string {
  const base = new URL(h5BaseUrl);
  const pathname = base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`;
  const url = new URL(`${base.origin}${pathname}`);
  const params = new URLSearchParams();
  params.set('applicationId', applicationId);
  // The editor preview opens saved drafts. Published definitions stay empty until a page is published.
  params.set('__locodePreview', 'draft');
  url.hash = `/page/${encodeURIComponent(pageId)}?${params.toString()}`;
  return url.toString();
}

export interface ShellBootstrapDocument {
  html: string;
  baseUrl: string;
}

/**
 * Android runs the bridge script from onPageStarted, after the page can already
 * read storage and call the API. This document writes the token for the page
 * origin, then opens the page address.
 */
export function buildShellBootstrapDocument(
  pageUrl: string,
  token: string,
): ShellBootstrapDocument {
  const target = new URL(pageUrl);
  // The bootstrap document already occupies this path. A hash-only change would
  // stay on that document, so the preview flag is repeated on the address search
  // to make Android fetch the H5 page.
  const navigation = new URL(`${target.origin}${target.pathname}`);
  navigation.searchParams.set('__locodePreview', 'draft');
  navigation.searchParams.set('__locodeShell', '1');
  navigation.hash = target.hash;
  const tokenLiteral = JSON.stringify(token).replace(/</g, '\\u003c');
  const pageLiteral = JSON.stringify(navigation.toString()).replace(/</g, '\\u003c');
  return {
    baseUrl: `${target.origin}${target.pathname}`,
    html: `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script>
      (function () {
        var key = 'locode2_store';
        try {
          var cache = {};
          try {
            var parsed = JSON.parse(localStorage.getItem(key) || '{}');
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) cache = parsed;
          } catch (error) {}
          document.cookie = 'locodeShell=' + encodeURIComponent(${tokenLiteral}) + '; path=/';
          cache.accessToken = ${tokenLiteral};
          localStorage.setItem(key, JSON.stringify(cache));
        } catch (error) {}
        location.replace(${pageLiteral});
      })();
    </script></body></html>`,
  };
}
