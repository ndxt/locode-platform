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
