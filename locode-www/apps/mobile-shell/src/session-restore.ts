import type { AutoLoginCredential } from './auto-login';

export interface RestoredSession {
  token: string;
  credential?: AutoLoginCredential;
}

export async function restoreSession(input: {
  sessionToken?: string;
  credential?: AutoLoginCredential;
  currentUser: (token: string) => Promise<void>;
  autoLogin: (credential: AutoLoginCredential) => Promise<{ token: string; userCode: string }>;
}): Promise<RestoredSession | undefined> {
  if (input.sessionToken) {
    try {
      await input.currentUser(input.sessionToken);
      return withCredential(input.sessionToken, input.credential);
    } catch (error) {
      if (!isAuthError(error)) return withCredential(input.sessionToken, input.credential);
    }
  }
  if (!input.credential) return undefined;
  try {
    const next = await input.autoLogin(input.credential);
    return {
      token: next.token,
      credential: {
        userCode: next.userCode,
        accessToken: next.token,
        loginSource: input.credential.loginSource,
      },
    };
  } catch {
    return undefined;
  }
}

function withCredential(
  token: string,
  credential: AutoLoginCredential | undefined,
): RestoredSession {
  return credential ? { token, credential } : { token };
}

function isAuthError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  return (error as { authRequired?: boolean }).authRequired === true;
}
