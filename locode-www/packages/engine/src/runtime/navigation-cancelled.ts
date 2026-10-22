/** Control flow, not a business error. Preserve finally cleanup when a user cancels leaving. */
export class RuntimeNavigationCancelled extends Error {
  readonly runtimeNavigationCancelled = true;
  constructor() {
    super('Navigation cancelled');
    this.name = 'RuntimeNavigationCancelled';
  }
}
export function isRuntimeNavigationCancelled(error: unknown): boolean {
  return Boolean(
    error &&
    typeof error === 'object' &&
    (error as { runtimeNavigationCancelled?: unknown }).runtimeNavigationCancelled === true,
  );
}
