import { adminText } from './i18n';
import { message } from 'antd';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { ChangeEvent } from 'react';

import type { AdminCopyTextOptions, AdminLocalCacheEntry, AdminTreeNode } from './types';

export function getAdminCopyTooltip(label: string): string {
  return adminText('copyLabel', { label: label });
}

export async function copyAdminText({ value }: AdminCopyTextOptions): Promise<boolean> {
  if (!value) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(value);
    void message.success(adminText('copied'));
    return true;
  } catch {
    void message.warning(adminText('copyingIsNotSupportedInThisEnvironment'));
    return false;
  }
}

export function getAdminInputEventValue(
  event:
    | ChangeEvent<HTMLInputElement>
    | {
        target?: unknown;
        currentTarget?: unknown;
      },
): string {
  const source =
    event && typeof event === 'object' && 'currentTarget' in event
      ? event.currentTarget
      : undefined;
  const fallback =
    event && typeof event === 'object' && 'target' in event ? event.target : undefined;
  const target = (source ?? fallback) as { value?: unknown } | undefined;
  return typeof target?.value === 'string' ? target.value : String(target?.value ?? '');
}

export function resetAdminFileInputValue(
  input:
    | HTMLInputElement
    | {
        value?: unknown;
        click?: (() => void) | undefined;
      }
    | null
    | undefined,
): void {
  if (!input) {
    return;
  }
  const target = input as { value?: unknown; click?: (() => void) | undefined };
  target.value = '';
}

export function resetAndOpenAdminFileInput(
  input:
    | HTMLInputElement
    | {
        value?: unknown;
        click?: (() => void) | undefined;
      }
    | null
    | undefined,
): void {
  if (!input) {
    return;
  }
  const target = input as { value?: unknown; click?: (() => void) | undefined };
  resetAdminFileInputValue(target);
  target.click?.();
}

export const ADMIN_LOCAL_CACHE_TTL_MS = 5 * 60 * 1000;

export type AdminLocalCache<T> = {
  getOrLoad: (key: string, loader: () => Promise<T>) => Promise<T>;
  get: (key: string) => T | undefined;
  delete: (key: string) => void;
  clear: () => void;
};

export function createAdminLocalCache<T>(
  ttlMs: number = ADMIN_LOCAL_CACHE_TTL_MS,
): AdminLocalCache<T> {
  const cache = new Map<string, AdminLocalCacheEntry<T>>();

  return {
    async getOrLoad(key, loader) {
      const now = Date.now();
      const cachedEntry = cache.get(key);
      if (cachedEntry?.value !== undefined && cachedEntry.expiresAt > now) {
        return cachedEntry.value;
      }

      let valuePromise = cachedEntry?.promise;
      if (!valuePromise) {
        valuePromise = loader().catch((error) => {
          cache.delete(key);
          throw error;
        });
        cache.set(key, {
          expiresAt: now + ttlMs,
          promise: valuePromise,
        });
      }

      const value = await valuePromise;
      cache.set(key, {
        expiresAt: Date.now() + ttlMs,
        value,
      });
      return value;
    },
    get(key) {
      const cachedEntry = cache.get(key);
      if (cachedEntry?.value === undefined || cachedEntry.expiresAt <= Date.now()) {
        return undefined;
      }
      return cachedEntry.value;
    },
    delete(key) {
      cache.delete(key);
    },
    clear() {
      cache.clear();
    },
  };
}

export function getAdminPluginContextCacheKey(pluginContext: PluginContext): string {
  const contextRecord = pluginContext as unknown as Record<string, unknown>;
  const candidates = [
    contextRecord.hostNamespace,
    contextRecord.namespace,
    contextRecord.pluginId,
    contextRecord.id,
  ];
  return (
    candidates
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
      .join(':') || 'default'
  );
}

function cloneNode<T extends AdminTreeNode>(node: T, childrenKey: string): T {
  const source = node as Record<string, unknown>;
  const next = { ...source } as Record<string, unknown>;
  const children = Array.isArray(source[childrenKey]) ? (source[childrenKey] as T[]) : undefined;
  if (children) {
    next[childrenKey] = children.map((child) => cloneNode(child, childrenKey));
  } else {
    delete next[childrenKey];
  }
  return next as T;
}

export function cloneTree<T extends AdminTreeNode>(nodes: T[], childrenKey = 'children'): T[] {
  return nodes.map((node) => cloneNode(node, childrenKey));
}

export function searchTree<T extends AdminTreeNode>(
  nodes: T[],
  keyword: string,
  options: {
    keys: string[];
    childrenKey?: string | undefined;
  },
): T[] {
  if (!Array.isArray(nodes)) return [];
  const lowerKeyword = keyword.trim().toLowerCase();
  const childrenKey = options.childrenKey ?? 'children';
  if (!lowerKeyword) return cloneTree(nodes, childrenKey);

  const result: T[] = [];

  for (const node of nodes) {
    const copied = cloneNode(node, childrenKey);
    let matched = options.keys.some((key) => {
      const value = (copied as Record<string, unknown>)[key];
      return typeof value === 'string' && value.toLowerCase().includes(lowerKeyword);
    });

    const children = Array.isArray((copied as Record<string, unknown>)[childrenKey])
      ? ((copied as Record<string, unknown>)[childrenKey] as T[])
      : [];
    if (children.length > 0) {
      const filteredChildren = searchTree(children, keyword, options);
      if (filteredChildren.length > 0) {
        matched = true;
        (copied as Record<string, unknown>)[childrenKey] = filteredChildren;
      } else {
        delete (copied as Record<string, unknown>)[childrenKey];
      }
    }

    if (matched) {
      result.push(copied);
    }
  }

  return result;
}

export function buildTree<T extends AdminTreeNode>(
  nodes: T[],
  options: {
    key?: string | undefined;
    parentKey?: string | undefined;
    childrenKey?: string | undefined;
  } = {},
): T[] {
  if (!Array.isArray(nodes)) return [];
  const keyField = options.key ?? 'key';
  const parentField = options.parentKey ?? 'parentKey';
  const childrenKey = options.childrenKey ?? 'children';
  const clones = nodes.map((node) => cloneNode(node, childrenKey));
  const nodeMap = new Map<string, T>();

  for (const node of clones) {
    const nodeRecord = node as Record<string, unknown>;
    const nodeKey = String(nodeRecord[keyField] ?? node.key ?? '');
    if (nodeKey) {
      nodeMap.set(nodeKey, node);
    }
  }

  const roots: T[] = [];
  for (const node of clones) {
    const nodeRecord = node as Record<string, unknown>;
    const nodeKey = String(nodeRecord[keyField] ?? node.key ?? '');
    const parentKey = String(nodeRecord[parentField] ?? '');
    if (parentKey && parentKey !== nodeKey && nodeMap.has(parentKey)) {
      const parent = nodeMap.get(parentKey);
      if (!parent) {
        roots.push(node);
        continue;
      }
      const parentRecord = parent as Record<string, unknown>;
      const parentChildren = Array.isArray(parentRecord[childrenKey])
        ? ((parentRecord[childrenKey] as T[]) ?? [])
        : [];
      parentChildren.push(node);
      parentRecord[childrenKey] = parentChildren;
    } else {
      roots.push(node);
    }
  }

  return roots;
}

export function findTreeNode<T extends AdminTreeNode>(
  nodes: T[],
  key: string,
  childrenKey = 'children',
): { node: T; parentKey: string; siblings: T[]; index: number } | undefined {
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    if (!node) {
      continue;
    }
    if (String(node.key) === String(key)) {
      return {
        node,
        parentKey: '',
        siblings: nodes,
        index,
      };
    }

    const children = Array.isArray((node as Record<string, unknown>)[childrenKey])
      ? ((node as Record<string, unknown>)[childrenKey] as T[])
      : [];
    if (children.length > 0) {
      const found = findTreeNode(children, key, childrenKey);
      if (found) {
        return {
          ...found,
          parentKey: String(node.key),
        };
      }
    }
  }

  return undefined;
}

function findPath<T extends AdminTreeNode>(
  nodes: T[],
  key: string,
  childrenKey: string,
  path: number[] = [],
): number[] | undefined {
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    if (!node) {
      continue;
    }
    const nextPath = [...path, index];
    if (String(node.key) === String(key)) {
      return nextPath;
    }
    const children = Array.isArray((node as Record<string, unknown>)[childrenKey])
      ? ((node as Record<string, unknown>)[childrenKey] as T[])
      : [];
    if (children.length > 0) {
      const found = findPath(children, key, childrenKey, nextPath);
      if (found) {
        return found;
      }
    }
  }
  return undefined;
}

function getNodeAtPath<T extends AdminTreeNode>(nodes: T[], path: number[]): T | undefined {
  let current: T[] | undefined = nodes;
  let node: T | undefined;
  for (const index of path) {
    if (!current || index < 0 || index >= current.length) {
      return undefined;
    }
    node = current[index];
    if (!node) {
      return undefined;
    }
    const children: T[] | undefined = Array.isArray((node as Record<string, unknown>).children)
      ? ((node as Record<string, unknown>).children as T[])
      : undefined;
    current = children;
  }
  return node;
}

function removeAtPath<T extends AdminTreeNode>(
  nodes: T[],
  path: number[],
  childrenKey: string,
): { nodes: T[]; removed: T | undefined } {
  if (path.length === 0) {
    return { nodes, removed: undefined };
  }

  const index = path[0];
  if (index === undefined) {
    return { nodes, removed: undefined };
  }
  const rest = path.slice(1);
  const nextNodes = [...nodes];
  if (rest.length === 0) {
    const [removed] = nextNodes.splice(index, 1);
    return { nodes: nextNodes, removed };
  }

  const current = nextNodes[index];
  if (!current) {
    return { nodes, removed: undefined };
  }
  const children: T[] = Array.isArray((current as Record<string, unknown>)[childrenKey])
    ? ((current as Record<string, unknown>)[childrenKey] as T[])
    : [];
  const result = removeAtPath(children, rest, childrenKey);
  const nextCurrent = { ...(current as Record<string, unknown>) } as Record<string, unknown>;
  if (result.nodes.length > 0) {
    nextCurrent[childrenKey] = result.nodes;
  } else {
    delete nextCurrent[childrenKey];
  }
  nextNodes[index] = nextCurrent as T;
  return { nodes: nextNodes, removed: result.removed };
}

function insertAtPath<T extends AdminTreeNode>(
  nodes: T[],
  path: number[],
  childrenKey: string,
  node: T,
  position: 'before' | 'inside' | 'after',
): T[] {
  if (path.length === 0) {
    return nodes;
  }

  const index = path[0];
  if (index === undefined) {
    return nodes;
  }
  const rest = path.slice(1);
  const nextNodes = [...nodes];

  if (rest.length === 0) {
    if (position === 'inside') {
      const target = nextNodes[index];
      if (!target) {
        return nextNodes;
      }
      const targetRecord = target as Record<string, unknown>;
      const children = Array.isArray(targetRecord[childrenKey])
        ? ((targetRecord[childrenKey] as T[]) ?? [])
        : [];
      children.push(node);
      targetRecord[childrenKey] = children;
      nextNodes[index] = targetRecord as T;
      return nextNodes;
    }

    const targetIndex = position === 'before' ? index : index + 1;
    nextNodes.splice(targetIndex, 0, node);
    return nextNodes;
  }

  const current = nextNodes[index];
  if (!current) {
    return nextNodes;
  }
  const currentRecord = current as Record<string, unknown>;
  const children = Array.isArray(currentRecord[childrenKey])
    ? ((currentRecord[childrenKey] as T[]) ?? [])
    : [];
  currentRecord[childrenKey] = insertAtPath(children, rest, childrenKey, node, position);
  nextNodes[index] = currentRecord as T;
  return nextNodes;
}

export function moveTreeNode<T extends AdminTreeNode>(
  nodes: T[],
  activeKey: string,
  overKey: string,
  position: 'before' | 'inside' | 'after',
  childrenKey = 'children',
): T[] {
  if (!activeKey || !overKey || activeKey === overKey) {
    return nodes;
  }

  const activePath = findPath(nodes, activeKey, childrenKey);
  const overPath = findPath(nodes, overKey, childrenKey);
  if (!activePath || !overPath) {
    return nodes;
  }

  const activeNode = getNodeAtPath(nodes, activePath);
  if (!activeNode) {
    return nodes;
  }

  if (findTreeNode([cloneNode(activeNode, childrenKey) as T], overKey, childrenKey)) {
    return nodes;
  }

  const removed = removeAtPath(cloneTree(nodes, childrenKey), activePath, childrenKey);
  if (!removed.removed) {
    return nodes;
  }

  const targetPath = findPath(removed.nodes, overKey, childrenKey);
  if (!targetPath) {
    return nodes;
  }

  return insertAtPath(
    removed.nodes,
    targetPath,
    childrenKey,
    cloneNode(removed.removed, childrenKey),
    position,
  );
}
