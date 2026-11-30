const cleanups = new Set<() => void>();
export function registerImCleanup(cleanup: () => void) {
  cleanups.add(cleanup);
  return () => {
    cleanups.delete(cleanup);
  };
}
export function clearNativeImSessions() {
  for (const cleanup of cleanups) cleanup();
}
