const storageKey = 'locode.specialty.search.cursors';

function recentPages(): [string, string][] {
  try {
    const entries: unknown = JSON.parse(sessionStorage.getItem(storageKey) || '[]');
    return Array.isArray(entries)
      ? entries.filter(
          (item) =>
            Array.isArray(item) && item.length === 2 && item.every((v) => typeof v === 'string'),
        )
      : [];
  } catch {
    return [];
  }
}

export function previousCursor(current: string) {
  return recentPages().find(([cursor]) => cursor === current)?.[1];
}

export function rememberPreviousCursor(next: string, previous: string) {
  try {
    const entries = recentPages().filter(([cursor]) => cursor !== next);
    entries.push([next, previous]);
    sessionStorage.setItem(storageKey, JSON.stringify(entries.slice(-256)));
  } catch {
    // A shared link or unavailable session storage can always restart the search on its first page.
  }
}
