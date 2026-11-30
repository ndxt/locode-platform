import { buildRuntimePageUrl } from '../../application-runtime-path';

export function buildShellPageUrl(
  h5BaseUrl: string,
  applicationId: string,
  pageId: string,
): string {
  return buildRuntimePageUrl(new URL(h5BaseUrl), applicationId, pageId, {
    standalone: true,
    draftPreview: true,
  }).href;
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
  const tokenLiteral = JSON.stringify(token).replace(/</g, '\\u003c');
  const pageLiteral = JSON.stringify(target.href).replace(/</g, '\\u003c');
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
