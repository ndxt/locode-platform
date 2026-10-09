// Presentation-only navigation history. It never grants page or API access.
const MENU_CONTEXT_KEY = '__locodeMenuNavigation';
const MAX_SOURCE_PAGES = 16;

interface MenuLocation {
  pathname: string;
  state?: unknown;
}

interface MenuContext {
  applicationId: string;
  targetPageId: string;
  sourcePageIds: string[];
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function pageId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256;
}

function routePageId(pathname: string, applicationId: string): string | undefined {
  const match = /^\/app\/([^/]+)\/page\/([^/]+)\/?$/.exec(pathname);
  if (!match) return undefined;
  try {
    const id = decodeURIComponent(match[2]!);
    return decodeURIComponent(match[1]!) === applicationId && pageId(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

function readMenuContext(
  location: MenuLocation,
  applicationId: string,
  currentPageId: string,
): MenuContext | undefined {
  const context = record(record(location.state)?.[MENU_CONTEXT_KEY]);
  if (
    context?.applicationId !== applicationId ||
    context.targetPageId !== currentPageId ||
    !Array.isArray(context.sourcePageIds) ||
    context.sourcePageIds.length > MAX_SOURCE_PAGES ||
    !context.sourcePageIds.every(pageId)
  ) {
    return undefined;
  }
  return context as unknown as MenuContext;
}

export function buildRuntimeMenuNavigationState(
  location: MenuLocation,
  target: { pathname?: string | undefined } | string,
  applicationId: string | undefined,
): Record<string, unknown> | undefined {
  if (!applicationId) return undefined;
  const current = routePageId(location.pathname, applicationId);
  const destination = typeof target === 'string' ? target.split(/[?#]/, 1)[0] : target.pathname;
  const next = destination ? routePageId(destination, applicationId) : undefined;
  if (!current || !next) return undefined;
  const previous = readMenuContext(location, applicationId, current);
  const sources = previous?.sourcePageIds ?? [];
  const sourcePageIds =
    current === next
      ? sources
      : [...sources.filter((id) => id !== current), current].slice(-MAX_SOURCE_PAGES);
  if (!sourcePageIds.length) return undefined;
  return {
    [MENU_CONTEXT_KEY]: { applicationId, targetPageId: next, sourcePageIds },
  };
}

export function resolveRuntimeMenuPageId(
  modules: readonly { pageCode: string | undefined }[],
  currentPageId: string | undefined,
  location: MenuLocation,
  applicationId: string | undefined,
): string | undefined {
  const visible = new Set(modules.map((item) => item.pageCode).filter(Boolean));
  if (currentPageId && visible.has(currentPageId)) return currentPageId;
  if (!applicationId || !currentPageId) return undefined;
  if (routePageId(location.pathname, applicationId) !== currentPageId) return undefined;
  const context = readMenuContext(location, applicationId, currentPageId);
  return context?.sourcePageIds
    .slice()
    .reverse()
    .find((id) => visible.has(id));
}
