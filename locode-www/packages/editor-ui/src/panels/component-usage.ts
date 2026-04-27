export interface ComponentUsageEntry {
  count: number;
  lastUsedAt: number;
}

export type ComponentUsageStats = Record<string, ComponentUsageEntry>;

export const COMPONENT_USAGE_STORAGE_KEY = 'shenbi:editor-ui:component-usage:v1';
export const COMPONENT_USAGE_CHANGED_EVENT = 'shenbi:editor-ui:component-usage-changed';

function getLocalStorage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

function isUsageEntry(value: unknown): value is ComponentUsageEntry {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as ComponentUsageEntry).count === 'number' &&
    typeof (value as ComponentUsageEntry).lastUsedAt === 'number'
  );
}

export function readComponentUsageStats(): ComponentUsageStats {
  const storage = getLocalStorage();
  if (!storage) {
    return {};
  }
  try {
    const raw = storage.getItem(COMPONENT_USAGE_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, ComponentUsageEntry] =>
        isUsageEntry(entry[1]),
      ),
    );
  } catch {
    return {};
  }
}

function writeComponentUsageStats(stats: ComponentUsageStats): void {
  const storage = getLocalStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(COMPONENT_USAGE_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage failures; component usage is only a local convenience.
  }
}

export function recordComponentUsage(componentType: string): void {
  const normalizedType = componentType.trim();
  if (!normalizedType) {
    return;
  }
  const stats = readComponentUsageStats();
  const current = stats[normalizedType];
  stats[normalizedType] = {
    count: (current?.count ?? 0) + 1,
    lastUsedAt: Date.now(),
  };
  writeComponentUsageStats(stats);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COMPONENT_USAGE_CHANGED_EVENT));
  }
}
