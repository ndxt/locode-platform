import { useCallback, useEffect, useState } from 'react';
import { resolveLocodeApiPrefix } from '../../../../locode-shell/src/locode/client';
import type { CapabilityScope } from './capability-store';

export function agentModelPreferenceKey(
  scope: CapabilityScope | undefined,
  profileId: string | undefined,
): string | undefined {
  if (
    !scope?.topUnit.trim() ||
    !scope.userCode.trim() ||
    !scope.applicationId.trim() ||
    !profileId?.trim()
  )
    return undefined;
  return (
    'locode:applications:agent-model:' +
    JSON.stringify([
      resolveLocodeApiPrefix(),
      scope.topUnit,
      scope.userCode,
      scope.applicationId,
      profileId,
    ])
  );
}

function readPreference(key: string | undefined): string | undefined {
  try {
    return key ? (window.localStorage.getItem(key) ?? undefined) : undefined;
  } catch {
    return undefined;
  }
}

export function useAgentModelPreference(
  key: string | undefined,
): [string | undefined, (selection: string | undefined) => void] {
  const [preference, setPreference] = useState(() => ({ key, selection: readPreference(key) }));
  const selection = preference.key === key ? preference.selection : readPreference(key);
  if (preference.key !== key) setPreference({ key, selection });

  useEffect(() => {
    if (!key) return;
    // A tab receives native storage events only for writes made in other tabs.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return;
      try {
        if (event.storageArea === window.localStorage) {
          setPreference({ key, selection: window.localStorage.getItem(key) ?? undefined });
        }
      } catch {
        // Keep the in-memory choice if access to localStorage has been blocked.
      }
    };
    const onSelection = (event: Event) => {
      setPreference({ key, selection: (event as CustomEvent<string | null>).detail ?? undefined });
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(key, onSelection);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(key, onSelection);
    };
  }, [key]);

  const update = useCallback(
    (selection: string | undefined) => {
      setPreference({ key, selection });
      if (!key) return;
      try {
        if (selection === undefined) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, selection);
      } catch {
        // The mounted assistants can still use the choice when browser storage is unavailable.
      }
      window.dispatchEvent(new CustomEvent(key, { detail: selection ?? null }));
    },
    [key],
  );
  return [selection, update];
}
