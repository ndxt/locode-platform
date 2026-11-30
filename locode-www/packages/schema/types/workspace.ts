import { isAssistantFramework, type ApplicationPageReference } from './application-runtime';
import type { PropValue } from './expression';

export interface WorkspaceNavigation {
  target?: 'current' | 'tab';
  reuse?: 'match' | 'never';
  key?: string;
  title?: string;
  /** Request the declared data refresh handler when an existing instance is reused. */
  refresh?: boolean;
}

export type WorkspaceRefreshTarget = 'opener' | { key: string } | { pageId: string };

export interface WorkspaceRefreshResult {
  accepted: number;
  unsupported: number;
  missing: boolean;
}

export function isWorkspaceRefreshTarget(value: unknown): value is WorkspaceRefreshTarget {
  if (value === 'opener') return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  const keys = Object.keys(item);
  return (
    keys.length === 1 &&
    (keys[0] === 'key' || keys[0] === 'pageId') &&
    typeof item[keys[0]] === 'string' &&
    Boolean((item[keys[0]] as string).trim())
  );
}

export function isWorkspaceNavigation(value: unknown): value is WorkspaceNavigation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return (
    Object.keys(item).every((key) =>
      ['target', 'reuse', 'key', 'title', 'refresh'].includes(key),
    ) &&
    (item.target === undefined || item.target === 'current' || item.target === 'tab') &&
    (item.reuse === undefined || item.reuse === 'match' || item.reuse === 'never') &&
    (item.key === undefined || (typeof item.key === 'string' && Boolean(item.key.trim()))) &&
    (item.title === undefined || typeof item.title === 'string') &&
    (item.refresh === undefined || typeof item.refresh === 'boolean')
  );
}

export interface PageWorkspaceDefinition {
  title?: PropValue;
  dirty?: PropValue;
}

export interface ApplicationWorkspaceConfiguration {
  mode: 'single' | 'tabs';
  restoreTabs: boolean;
  menuOverrides: Record<string, { open: 'reuse' | 'new' | 'current'; refresh?: boolean }>;
}

export function readApplicationWorkspaceConfiguration(
  value: unknown,
  frameworkPage?: ApplicationPageReference,
): ApplicationWorkspaceConfiguration {
  const record =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const menuOverrides: ApplicationWorkspaceConfiguration['menuOverrides'] = {};
  if (
    record.menuOverrides &&
    typeof record.menuOverrides === 'object' &&
    !Array.isArray(record.menuOverrides)
  ) {
    for (const [id, item] of Object.entries(record.menuOverrides)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const entry = item as Record<string, unknown>;
      if (
        entry.open === undefined ||
        entry.open === 'reuse' ||
        entry.open === 'new' ||
        entry.open === 'current'
      ) {
        menuOverrides[id] = {
          open: entry.open ?? 'reuse',
          ...(typeof entry.refresh === 'boolean' ? { refresh: entry.refresh } : {}),
        };
      }
    }
  }
  return {
    mode: isAssistantFramework(frameworkPage) || record.mode === 'tabs' ? 'tabs' : 'single',
    restoreTabs: record.restoreTabs !== false,
    menuOverrides,
  };
}

/** Optional host bridge. An engine without a workspace keeps the existing single-page behavior. */
export interface RuntimeWorkspaceAdapter {
  /** A host can reject results from a previous authentication identity before UI state catches up. */
  isCurrent?: (() => boolean) | undefined;
  instanceId: string;
  refreshTabs: (target?: WorkspaceRefreshTarget) => Promise<WorkspaceRefreshResult>;
  registerRefresh: (handler: () => Promise<void> | void) => () => void;
  setTitle: (title: string | undefined) => void;
  setDirty: (owner: object, dirty: boolean) => void;
}
