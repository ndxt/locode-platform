export interface LocodeAgentComposeRequest {
  prompt?: string | undefined;
  /** VFS paths added just like files selected from the composer @ menu. */
  workspacePaths?: string[] | undefined;
  append?: boolean | undefined;
  taskId?: string | undefined;
  mode?: 'page' | 'api' | 'all' | undefined;
  applicationId?: string | undefined;
  context?: Record<string, unknown> | undefined;
  /** Compose requests are always user-confirmed; auto submission is intentionally unsupported. */
  autoSubmit?: false | undefined;
}

type Listener = (request: LocodeAgentComposeRequest) => void | Promise<void>;
type PanelOwner = { applicationId?: string | undefined; userCode?: string | undefined };

const pendingRequests = new Map<LocodeAgentComposeRequest, string | undefined>();
const listeners = new Map<Listener, PanelOwner>();

function matches(
  request: LocodeAgentComposeRequest,
  userCode: string | undefined,
  panel: PanelOwner,
) {
  return (
    userCode === panel.userCode &&
    (!request.applicationId || request.applicationId === panel.applicationId)
  );
}

export async function publishLocodeAgentCompose(
  request: LocodeAgentComposeRequest,
  userCode?: string,
): Promise<{
  accepted: true;
  pending: boolean;
}> {
  const recipients = [...listeners].filter(([, panel]) => matches(request, userCode, panel));
  if (recipients.length === 0) pendingRequests.set(request, userCode);
  else await Promise.all(recipients.map(([listener]) => listener(request)));
  return { accepted: true, pending: recipients.length === 0 };
}

export function subscribeLocodeAgentCompose(
  listener: Listener,
  applicationId?: string,
  userCode?: string,
): () => void {
  const panel = { applicationId, userCode };
  listeners.set(listener, panel);
  for (const [request, owner] of pendingRequests) {
    if (!matches(request, owner, panel)) continue;
    queueMicrotask(() => {
      if (listeners.get(listener) === panel && pendingRequests.delete(request)) listener(request);
    });
  }
  return () => {
    listeners.delete(listener);
  };
}
