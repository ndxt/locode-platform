/** Reserved transport metadata; never merge these values into business query/body. */
export interface RuntimeResourceScope {
  applicationId?: string | undefined;
  kind?: 'node' | 'resource' | 'legacy' | undefined;
}
export function resourceReferenceHeaders(scope?: RuntimeResourceScope): Record<string, string> {
  return {
    ...(scope?.applicationId ? { 'X-Locode-Application-Id': scope.applicationId } : {}),
    ...(scope?.kind ? { 'X-Locode-Reference-Kind': scope.kind } : {}),
  };
}
