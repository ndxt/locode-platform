import { useLayoutEffect, useMemo } from 'react';
import { CapabilityStore } from './capability-store';

let loginEpoch = 0;

/** Scope comes from the loaded application, not the account's login tenant. */
export function resolveCapabilityTenant(
  applicationId: string | undefined,
  ...resources: ({ applicationId?: string | undefined; topUnit?: string | undefined } | undefined)[]
): string | undefined {
  if (!applicationId) return undefined;
  return resources.find(
    (resource) => resource?.applicationId === applicationId && resource.topUnit?.trim(),
  )?.topUnit;
}

export function useCapabilityStore(
  identity: { userCode?: string | undefined } | undefined,
  topUnit: string | undefined,
  applicationId: string | undefined,
  fetcher: typeof fetch,
): CapabilityStore | undefined {
  const store = useMemo(
    () =>
      identity?.userCode && topUnit && applicationId
        ? new CapabilityStore(
            {
              userCode: identity.userCode,
              topUnit,
              applicationId,
              loginEpoch: String(++loginEpoch),
            },
            fetcher,
          )
        : undefined,
    [identity, topUnit, applicationId, fetcher],
  );

  useLayoutEffect(() => {
    const channel =
      typeof BroadcastChannel === 'undefined'
        ? undefined
        : new BroadcastChannel('locode-capability-invalidation');
    const invalidate = () => store?.invalidate();
    const visible = () => {
      if (document.visibilityState === 'visible') invalidate();
    };
    const authChanged = () => {
      invalidate();
      channel?.postMessage('invalidate');
    };
    if (channel) channel.onmessage = invalidate;
    window.addEventListener('focus', invalidate);
    window.addEventListener('storage', authChanged);
    document.addEventListener('visibilitychange', visible);
    return () => {
      authChanged();
      channel?.close();
      window.removeEventListener('focus', invalidate);
      window.removeEventListener('storage', authChanged);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [store]);
  return store;
}
