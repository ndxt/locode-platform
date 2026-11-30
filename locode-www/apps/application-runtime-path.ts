import { appendLocodeRuntimeDraftPreviewParam } from './runtime-preview';

export const LOCODE_MOBILE_SHELL_USER_AGENT = 'LocodeMobileShell';

/** Shared by the runtime, the IDE and the mobile WebView. */
export function buildRuntimePath(
  base: string,
  applicationId: string,
  view: 'app' | 'helpdoc' | 'swagger',
): string;
export function buildRuntimePath(
  base: string,
  applicationId: string,
  view: 'page',
  pageId: string,
): string;
export function buildRuntimePath(
  base: string,
  applicationId: string,
  view: 'app' | 'helpdoc' | 'swagger' | 'page',
  pageId?: string,
): string {
  const app = applicationId?.trim();
  if (!app) throw new Error('An application ID is required to build a runtime URL.');
  if (view === 'page' && !pageId?.trim()) throw new Error('A page ID is required to open a page.');
  const page = pageId === undefined ? '' : `/${encodeURIComponent(pageId)}`;
  return `${base.replace(/\/+$/, '')}/${encodeURIComponent(app)}/${view}${page}`;
}

/** Both the IDE and the native WebView launch page previews with this URL. */
export function buildRuntimePageUrl(
  base: URL,
  applicationId: string,
  pageId: string,
  options: { standalone?: boolean; draftPreview?: boolean } = {},
): URL {
  const path = buildRuntimePath(base.pathname, applicationId, 'page', pageId);
  const url = new URL(path, base.origin);
  if (options.standalone) url.searchParams.set('view', 'standalone');
  appendLocodeRuntimeDraftPreviewParam(url.searchParams, options.draftPreview === true);
  return url;
}
