export const MOBILE_SHELL_LOGIN_SOURCE = 'mobile-shell';

export interface AutoLoginCredential {
  userCode: string;
  accessToken: string;
  loginSource: string;
}

export function parseAutoLoginCredential(value: unknown): AutoLoginCredential | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const userCode = readText(record.userCode);
  const accessToken = readText(record.accessToken);
  if (!userCode || !accessToken) return undefined;
  return {
    userCode,
    accessToken,
    loginSource: readText(record.loginSource) ?? MOBILE_SHELL_LOGIN_SOURCE,
  };
}

function readText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}
