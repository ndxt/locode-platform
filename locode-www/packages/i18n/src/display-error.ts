/** Resolve frontend-owned text at display time; callers keep backend messages unchanged. */
export function createDisplayError(message: () => string): Error {
  const error = new Error();
  Object.defineProperty(error, 'message', { configurable: true, get: message });
  return error;
}
