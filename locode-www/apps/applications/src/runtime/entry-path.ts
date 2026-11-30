import { readRuntimeApplicationId } from './not-found-application-id.mjs';
export { readRuntimeApplicationId };

export interface RuntimeEntryPath {
  applicationId: string;
  pageId?: string;
  swaggerRoute?: boolean;
  documentsRoute?: boolean;
}

export function relativeRuntimePath(pathname: string, publicBase: string): string | undefined {
  const base = new URL(publicBase, 'http://localhost').pathname.replace(/\/+$/, '');
  if (pathname === base) return '/';
  return pathname.startsWith(base + '/') ? pathname.slice(base.length) : undefined;
}

function decodePageId(segment: string): string | undefined {
  try {
    const id = decodeURIComponent(segment);
    if (id.trim() && id !== '.' && id !== '..' && !/[/\\\p{Cc}]/u.test(id)) return id;
  } catch {
    // A malformed URI segment cannot identify a page.
  }
  return undefined;
}

/** Match the entire browser pathname relative to the configured runtime mount. */
export function matchRuntimeEntryPath(pathname: string | undefined): RuntimeEntryPath | undefined {
  if (!pathname?.startsWith('/')) return undefined;
  const parts = pathname.slice(1).replace(/\/$/, '').split('/');
  const [, view, child] = parts;
  const applicationId = readRuntimeApplicationId({ pathname }, '/');
  if (!applicationId) return undefined;
  if (parts.length === 2) {
    if (view === 'app') return { applicationId };
    if (view === 'helpdoc') return { applicationId, documentsRoute: true };
    if (view === 'swagger') return { applicationId, swaggerRoute: true };
  }
  if (parts.length === 3 && view === 'page' && child) {
    const pageId = decodePageId(child);
    if (pageId) return { applicationId, pageId };
  }
  return undefined;
}

export function runtimePublicBase(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).pathname;
}
