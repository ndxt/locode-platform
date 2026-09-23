type ImportMetaWithEnv = ImportMeta & {
  env?: {
    DEV?: boolean;
    VITE_LOCODE_IDE_URL?: string;
    VITE_LOCODE_IDE_ORIGIN?: string;
  };
};

export function resolveTrustedIdeOrigin(sourceIdeOrigin?: string): string {
  const env = (import.meta as ImportMetaWithEnv).env;
  const configured = env?.VITE_LOCODE_IDE_ORIGIN?.trim();
  const fallback = env?.DEV ? 'http://localhost:5173' : window.location.origin;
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

function resolveIdeBaseUrl(targetOrigin: string): URL {
  const configured = (import.meta as ImportMetaWithEnv).env?.VITE_LOCODE_IDE_URL?.trim();
  return new URL(configured || '/', targetOrigin);
}

export function buildIssueReturnUrl(
  applicationId: string,
  taskId: string,
  targetOrigin: string,
): string {
  const url = resolveIdeBaseUrl(targetOrigin);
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
