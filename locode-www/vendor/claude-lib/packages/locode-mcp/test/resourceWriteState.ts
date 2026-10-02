/** Native shared-resource baseline used by database fixtures, never by production dispatch. */
export function resourceWriteStateResponse(
  url: RequestInfo | URL,
  applicationId: string,
): Response | undefined {
  const match = new URL(String(url)).pathname.match(/\/res\/service\/([^/]+)\/write-state$/);
  if (!match) return undefined;
  return Response.json({
    code: 0,
    data: {
      serviceId: decodeURIComponent(match[1]!),
      expectedGenerations: { [applicationId]: '7' },
    },
  });
}

export function withResourceWriteState(
  applicationId: string,
  fetchImpl: typeof fetch,
): typeof fetch {
  return async (url, init) =>
    resourceWriteStateResponse(url, applicationId) ?? (await fetchImpl(url, init));
}
