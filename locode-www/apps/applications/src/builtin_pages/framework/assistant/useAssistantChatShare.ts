import { useEffect, useRef, useState } from 'react';
import { getCachedUserCode, LocodeApiClient } from '../../../../../locode-shell/src/locode/client';
import {
  readLocodePersonalAppSettings,
  writeLocodePersonalAppSettings,
} from '../../../../../locode-shell/src/locode/application';
import { isRecord } from '../../../../../locode-shell/src/locode/session';
import { applicationPreferenceKey } from '../../../runtime/application_pages/application-layout-settings';

export const MIN_CHAT_SHARE = 0.3;
export const MAX_CHAT_SHARE = 0.7;
const client = new LocodeApiClient(undefined, 'throw');

function validShare(value: unknown): value is number {
  return typeof value === 'number' && value >= MIN_CHAT_SHARE && value <= MAX_CHAT_SHARE;
}

function cacheShare(key: string, share: number) {
  try {
    localStorage.setItem(key, String(share));
  } catch {
    // Browser storage is optional.
  }
}

export function useAssistantChatShare(
  applicationId: string | undefined,
  topUnit: string | undefined,
  userCode: string | undefined,
) {
  const key =
    applicationId && topUnit && userCode
      ? applicationPreferenceKey('assistant-split', topUnit, userCode, applicationId)
      : undefined;
  const [share, setShare] = useState(() => {
    try {
      const local = key && Number(localStorage.getItem(key));
      if (validShare(local)) return local;
    } catch {
      // A signed-in user can still restore the server preference.
    }
    return undefined;
  });
  const latest = useRef(share);
  const writes = useRef(Promise.resolve());

  useEffect(() => {
    if (!key || !applicationId || latest.current !== undefined) return;
    let active = true;
    void readLocodePersonalAppSettings(client, applicationId)
      .then((settings) => {
        const framework = settings?.assistantFramework;
        const stored = isRecord(framework) && framework.chatShare;
        if (active && latest.current === undefined && validShare(stored)) {
          latest.current = stored;
          setShare(stored);
          cacheShare(key, stored);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [key, applicationId]);

  function saveShare(value: number) {
    if (value === latest.current) return;
    latest.current = value;
    setShare(value);
    if (!key || !applicationId) return;
    cacheShare(key, value);
    // The endpoint replaces the whole document. Preserve settings owned by other components.
    writes.current = writes.current
      .then(async () => {
        if (latest.current !== value || getCachedUserCode() !== userCode) return;
        const settings = await readLocodePersonalAppSettings(client, applicationId);
        if (!settings || latest.current !== value || getCachedUserCode() !== userCode) return;
        const framework = settings.assistantFramework;
        if (framework != null && !isRecord(framework)) return;
        await writeLocodePersonalAppSettings(client, applicationId, {
          ...settings,
          assistantFramework: { ...framework, chatShare: value },
        });
      })
      .catch(() => {});
  }

  return [share ?? 1.1 / 2.1, saveShare] as const;
}
