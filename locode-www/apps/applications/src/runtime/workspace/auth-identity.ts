function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function cache(value: string | null) {
  try {
    return record(JSON.parse(value ?? '{}'));
  } catch {
    return {};
  }
}
/** Theme/currentApplication changes and same-user token renewal must not discard editing state. */
export function changedWorkspaceAuthIdentity(
  oldValue: string | null,
  newValue: string | null,
): boolean {
  const before = cache(oldValue);
  const after = cache(newValue);
  const identity = (value: Record<string, unknown>) => {
    const user = record(value.user);
    const login = record(value.loginInfo);
    const bootstrap = record(value.bootstrapAuth);
    return JSON.stringify([
      user.userCode ?? login.userCode ?? null,
      user.topUnit ?? login.topUnit ?? bootstrap.topUnit ?? null,
    ]);
  };
  return (
    identity(before) !== identity(after) ||
    Boolean(before.accessToken) !== Boolean(after.accessToken)
  );
}
