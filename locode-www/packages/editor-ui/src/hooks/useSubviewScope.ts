import { useCallback, useMemo, useState } from 'react';
import type { EditorTreeNode } from '@shenbi/editor-core';

export interface SubviewScope {
  /** Tree path ID, e.g. "dialogs.0" */
  treeId: string;
  /** Display label, e.g. "attendance-detail (Drawer)" */
  label: string;
  /** Component type, e.g. "Drawer" */
  type: string;
}

export interface SubviewScopeState {
  /** Stack of nested scopes. Empty = editing root page. */
  scopeStack: SubviewScope[];
  /** The deepest active scope, or null if at root. */
  activeScope: SubviewScope | null;
  /** Drill into a subview by tree node ID. */
  enterScope: (treeId: string, label: string, type: string) => void;
  /** Jump back to a specific scope level (breadcrumb click). */
  exitToScope: (treeId: string) => void;
  /** Return to the root page. */
  exitAll: () => void;
  /** Go up one level. Returns true if exited a scope, false if already at root. */
  exitOne: () => boolean;
}

/**
 * Manages the "drill-in" editing scope for subviews (Drawer, Modal, etc.).
 *
 * When the user enters a subview, the scope stack grows.  The active scope
 * determines which subtree the canvas and outline should display.
 */
export function useSubviewScope(): SubviewScopeState {
  const [scopeStack, setScopeStack] = useState<SubviewScope[]>([]);

  const activeScope = useMemo(
    () => (scopeStack.length > 0 ? scopeStack[scopeStack.length - 1]! : null),
    [scopeStack],
  );

  const enterScope = useCallback(
    (treeId: string, label: string, type: string) => {
      setScopeStack((prev) => {
        // Avoid duplicate entries for same treeId
        if (prev.length > 0 && prev[prev.length - 1]!.treeId === treeId) {
          return prev;
        }
        return [...prev, { treeId, label, type }];
      });
    },
    [],
  );

  const exitToScope = useCallback(
    (treeId: string) => {
      setScopeStack((prev) => {
        const index = prev.findIndex((scope) => scope.treeId === treeId);
        if (index < 0) {
          return prev;
        }
        return prev.slice(0, index + 1);
      });
    },
    [],
  );

  const exitAll = useCallback(() => {
    setScopeStack([]);
  }, []);

  const exitOne = useCallback(() => {
    let exited = false;
    setScopeStack((prev) => {
      if (prev.length === 0) {
        return prev;
      }
      exited = true;
      return prev.slice(0, -1);
    });
    return exited;
  }, []);

  return {
    scopeStack,
    activeScope,
    enterScope,
    exitToScope,
    exitAll,
    exitOne,
  };
}

/**
 * Find a node by its tree ID in the editor tree.
 * Tree IDs use dot notation like "dialogs.0", "body.0.children.3".
 */
export function findTreeNodeById(
  nodes: EditorTreeNode[],
  treeId: string,
): EditorTreeNode | undefined {
  for (const node of nodes) {
    if (node.id === treeId) {
      return node;
    }
    if (node.children && node.children.length > 0) {
      const found = findTreeNodeById(node.children, treeId);
      if (found) {
        return found;
      }
    }
  }
  return undefined;
}
