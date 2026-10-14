export type RuntimeAccessErrorKind = 'login' | 'forbidden';
export type RuntimeAccessScope = 'page' | 'operation';

/** Local request intent. Hosts consume this metadata before sending an HTTP request. */
export interface RuntimeRequestInit extends RequestInit {
  runtimeAccessScope?: RuntimeAccessScope | undefined;
}

export type RuntimeFetcher = (
  input: RequestInfo | URL,
  init?: RuntimeRequestInit,
) => Promise<Response>;

export interface RuntimeRequestContext {
  accessScope?: RuntimeAccessScope | undefined;
}

export interface RuntimeAccessHandledError extends Error {
  readonly runtimeAccessHandled: true;
  readonly kind: RuntimeAccessErrorKind;
  readonly accessScope: RuntimeAccessScope;
}

/** The host has already displayed page feedback or an operation permission toast. */
export function createRuntimeAccessHandledError(
  kind: RuntimeAccessErrorKind,
  message = kind === 'login'
    ? 'Please sign in to continue.'
    : 'You do not have permission to access this page.',
  accessScope: RuntimeAccessScope = 'page',
): RuntimeAccessHandledError {
  return Object.assign(new Error(message), {
    name: 'RuntimeAccessHandledError',
    runtimeAccessHandled: true as const,
    kind,
    accessScope,
  });
}

/** Recognize the explicit host marker across nested runtimes and browser realms. */
export function isRuntimeAccessHandledError(error: unknown): error is RuntimeAccessHandledError {
  if (error === null || typeof error !== 'object') return false;
  const candidate = error as Partial<RuntimeAccessHandledError>;
  return (
    candidate.runtimeAccessHandled === true &&
    (candidate.kind === 'login' || candidate.kind === 'forbidden')
  );
}
