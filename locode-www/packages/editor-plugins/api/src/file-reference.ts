/** Runtime selectors must never use editor IDs, paths or labels as a fallback. */
export function getFileOptionRuntimeId(option: {
  runtimeId?: unknown;
  remoteId?: unknown;
  status?: unknown;
}): string | undefined {
  if (option.status === 'missing') return undefined;
  const remoteId = typeof option.remoteId === 'string' ? option.remoteId.trim() : '';
  const runtimeId = typeof option.runtimeId === 'string' ? option.runtimeId.trim() : '';
  if (remoteId && runtimeId && remoteId !== runtimeId) return undefined;
  return remoteId || runtimeId || undefined;
}
