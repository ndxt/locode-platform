import type { IdeHistoryOwner } from '@shenbi/editor-core';

const KEY_PREFIX = 'locode:ide:recent-project:v1:';
const UPDATED_EVENT = 'locode:ide:recent-project-updated';

function recentProjectKey(
  owner: IdeHistoryOwner | undefined,
  topUnit: string | undefined,
  applicationId: string | undefined,
): string | undefined {
  if (!owner?.environment || !owner.userCode || !topUnit || !applicationId || !owner.isCurrent()) {
    return undefined;
  }
  return KEY_PREFIX + JSON.stringify([owner.environment, owner.userCode, topUnit, applicationId]);
}

export function recordRecentProject(
  owner: IdeHistoryOwner | undefined,
  application: { topUnit?: string | undefined; applicationId?: string | undefined },
): void {
  const key = recentProjectKey(owner, application.topUnit, application.applicationId);
  if (!key) return;
  try {
    window.localStorage.setItem(key, String(Date.now()));
    window.dispatchEvent(new Event(UPDATED_EVENT));
  } catch {
    // The application still opens when the browser cannot store this preference.
  }
}

export function readProjectLastOpenedAt(
  owner: IdeHistoryOwner | undefined,
  topUnit: string,
  applicationId: string,
): number {
  const key = recentProjectKey(owner, topUnit, applicationId);
  if (!key) return 0;
  try {
    const timestamp = Number(window.localStorage.getItem(key));
    return Number.isSafeInteger(timestamp) && timestamp > 0 ? timestamp : 0;
  } catch {
    return 0;
  }
}

export function subscribeRecentProjects(refresh: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(KEY_PREFIX)) refresh();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(UPDATED_EVENT, refresh);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(UPDATED_EVENT, refresh);
  };
}
