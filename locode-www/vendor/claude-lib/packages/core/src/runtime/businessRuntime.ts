/** Transport into the existing authenticated application business runtime.
 * Credentials and the current person belong to the host, never model arguments.
 */
export interface BusinessRuntimeAdapter {
  request(input: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    /** An allowlisted relative runtime route selected by the service. */
    path: string;
    body?: unknown;
    signal?: AbortSignal;
  }): Promise<unknown>;
}
