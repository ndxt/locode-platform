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
/** A change of account or sign-in state invalidates an open workspace. */
export function changedWorkspaceAuthIdentity(
  oldValue: string | null,
  newValue: string | null,
): boolean {
  const before = cache(oldValue);
  const after = cache(newValue);
  const identity = (value: Record<string, unknown>) => {
    const user = record(value.user);
    const login = record(value.loginInfo);
    return user.userCode ?? login.userCode ?? null;
  };
  const beforeIdentity = identity(before);
  const afterIdentity = identity(after);
  return (
    beforeIdentity !== afterIdentity ||
    (beforeIdentity !== null && Boolean(before.accessToken) !== Boolean(after.accessToken))
  );
}
