import { useLayoutEffect, useMemo } from 'react';
import { changedWorkspaceAuthIdentity } from '../../../../locode-shell/src/locode/auth-identity';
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
    const authChanged = (event: StorageEvent) => {
      if (
        event.key !== null &&
        (event.key !== 'locode2_store' ||
          !changedWorkspaceAuthIdentity(event.oldValue, event.newValue))
      )
        return;
      invalidate();
      channel?.postMessage('invalidate');
    };
    if (channel) channel.onmessage = invalidate;
    window.addEventListener('storage', authChanged);
    // Focus and visibility changes need no eager work. Each source checks its TTL on use.
    return () => {
      invalidate();
      channel?.close();
      window.removeEventListener('storage', authChanged);
    };
  }, [store]);
  return store;
}
