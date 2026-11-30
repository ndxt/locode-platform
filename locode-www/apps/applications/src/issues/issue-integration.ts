export function resolveTrustedIdeOrigin(sourceIdeOrigin?: string): string {
  const configured = import.meta.env.VITE_LOCODE_IDE_ORIGIN?.trim();
  const fallback = import.meta.env.DEV ? 'http://localhost:5173' : window.location.origin;
  const allowed = configured || fallback;
  if (!sourceIdeOrigin) return new URL(allowed, window.location.href).origin;
  try {
    const candidate = new URL(sourceIdeOrigin).origin;
    return candidate === new URL(allowed, window.location.href).origin
      ? candidate
      : new URL(allowed, window.location.href).origin;
  } catch {
    return new URL(allowed, window.location.href).origin;
  }
}

export function buildIssueReturnUrl(
  applicationId: string,
  taskId: string,
  targetOrigin: string,
): string {
  const base =
    import.meta.env.VITE_LOCODE_IDE_URL?.trim() ||
    import.meta.env.VITE_PREVIEW_PUBLIC_BASE?.trim() ||
    '/';
  const url = new URL(base, targetOrigin);
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/ide`;
  url.searchParams.set('id', applicationId);
  url.searchParams.set('issueAction', 'view');
  url.searchParams.set('issueTaskId', taskId);
  url.searchParams.delete('token');
  return url.toString();
}

function postToTrustedOpener(message: Record<string, unknown>, targetOrigin: string): boolean {
  if (!window.opener || window.opener.closed) return false;
  window.opener.postMessage(message, targetOrigin);
  return true;
}

function isTrustedIdeSource(sourceIdeOrigin: string | undefined, targetOrigin: string): boolean {
  if (!sourceIdeOrigin) return false;
  try {
    return new URL(sourceIdeOrigin).origin === targetOrigin;
  } catch {
    return false;
  }
}

export function returnToIssue(
  applicationId: string,
  taskId: string,
  sourceIdeOrigin?: string,
): void {
  const targetOrigin = resolveTrustedIdeOrigin(sourceIdeOrigin);
  if (
    isTrustedIdeSource(sourceIdeOrigin, targetOrigin) &&
    postToTrustedOpener({ type: 'locode:open-issue', applicationId, taskId }, targetOrigin)
  )
    return;
  window.open(buildIssueReturnUrl(applicationId, taskId, targetOrigin), '_blank', 'noopener');
}
