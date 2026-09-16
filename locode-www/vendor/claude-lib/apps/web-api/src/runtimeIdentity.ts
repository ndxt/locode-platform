export interface RuntimeIdentity {
  userId: string;
}

export class RuntimeIdentityError extends Error {
  constructor(public readonly status: 401 | 503) {
    super(status === 401 ? 'Authentication required.' : 'Identity verification unavailable.');
  }
}

// Identity headers are assertions from the caller, never credentials.
export function runtimeCredentialHeaders(source: Headers): Headers {
  const headers = new Headers({ Accept: 'application/json' });
  for (const name of ['x-auth-token', 'authorization', 'cookie', 'x-access-token']) {
    const value = source.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

export function createLocodeIdentityVerifier(options: {
  baseUrl: () => string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): (headers: Headers) => Promise<RuntimeIdentity> {
  return async (source) => {
    const headers = runtimeCredentialHeaders(source);
    if (!['x-auth-token', 'authorization', 'cookie', 'x-access-token'].some((key) => headers.has(key))) {
      throw new RuntimeIdentityError(401);
    }
    try {
      const response = await (options.fetch ?? fetch)(
        `${options.baseUrl().replace(/\/+$/, '')}/sys/auth/currentUser`,
        { headers, redirect: 'manual', signal: AbortSignal.timeout(options.timeoutMs ?? 5000) },
      );
      if (response.status >= 500) throw new RuntimeIdentityError(503);
      if (!response.ok) throw new RuntimeIdentityError(401);
      const payload = await response.json() as { code?: unknown; data?: { userCode?: unknown } };
      if (payload?.code !== 0 || typeof payload.data?.userCode !== 'string'
        || !payload.data.userCode.trim() || payload.data.userCode === 'anonymous') {
        throw new RuntimeIdentityError(401);
      }
      return { userId: payload.data.userCode };
    } catch (error) {
      if (error instanceof RuntimeIdentityError) throw error;
      throw new RuntimeIdentityError(503);
    }
  };
}
