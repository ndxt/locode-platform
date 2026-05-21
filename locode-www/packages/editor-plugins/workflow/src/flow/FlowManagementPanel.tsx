import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { buildFSTree, type FSNodeMetadata, type FSTreeNode } from '@shenbi/editor-core';
import { FloatingTooltip } from '@shenbi/editor-ui';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  getPluginStorageAccess,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  Copy,
  FilePlus,
  Filter,
  Folder,
  FolderOpen,
  FolderPlus,
  ListTree,
  Loader2,
  Pencil,
  RefreshCw,
  Trash2,
  Workflow,
} from 'lucide-react';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeFsNodes(value: unknown): FSNodeMetadata[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is FSNodeMetadata => {
    if (!isRecord(item)) {
      return false;
    }
    const type = item.type;
    return (
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      (type === 'file' || type === 'directory') &&
      (typeof item.parentId === 'string' || item.parentId === null) &&
      typeof item.path === 'string' &&
      typeof item.createdAt === 'number' &&
      typeof item.updatedAt === 'number'
    );
  });
}

function isFlowFileNode(node: FSTreeNode): boolean {
  return (
    node.type === 'file' &&
    (node.fileType === 'flow' || node.path.endsWith('.flow.json') || node.id.endsWith('.flow.json'))
  );
}

function filterFlowTree(nodes: FSTreeNode[]): FSTreeNode[] {
  return nodes.flatMap((node) => {
    if (node.type === 'directory') {
      const rawChildren = node.children ?? [];
      const children = filterFlowTree(rawChildren);
      if (children.length === 0 && rawChildren.length > 0) {
        return [];
      }
      return [{ ...node, children }];
    }
    return isFlowFileNode(node) ? [node] : [];
  });
}

function buildFallbackFlowTree(options: unknown[]): FSTreeNode[] {
  return options.flatMap((option) => {
    if (!isRecord(option) || typeof option.rawValue !== 'string') {
      return [];
    }
    const label =
      typeof option.label === 'string' && option.label.trim()
        ? option.label.trim()
        : option.rawValue;
    const path = typeof option.path === 'string' ? option.path : option.rawValue;
    return [
      {
        id: option.rawValue,
        name: label,
        type: 'file',
        fileType: 'flow',
        path,
      } satisfies FSTreeNode,
    ];
  });
}

function buildParentLookup(nodes: FSTreeNode[]): Map<string, string | null> {
  const lookup = new Map<string, string | null>();
  const walk = (items: FSTreeNode[], parentId: string | null) => {
    for (const item of items) {
      lookup.set(item.id, parentId);
      if (item.children) {
        walk(item.children, item.id);
      }
    }
  };
  walk(nodes, null);
  return lookup;
}

function collectDirectoryIds(nodes: FSTreeNode[]): string[] {
  const ids: string[] = [];
  const walk = (items: FSTreeNode[]) => {
    for (const item of items) {
      if (item.type === 'directory') {
        ids.push(item.id);
        walk(item.children ?? []);
      }
    }
  };
  walk(nodes);
  return ids;
}

function getCommandResultId(value: unknown): string | undefined {
  if (isRecord(value) && typeof value.id === 'string') {
    return value.id;
  }
  return undefined;
}

function cloneRecord(value: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

type FlowManagementContextMenu =
  | { open: false }
  | {
      open: true;
      x: number;
      y: number;
      kind: 'blank';
      parentId: string | null;
      node?: FSTreeNode;
    }
  | {
      open: true;
      x: number;
      y: number;
      kind: 'flow';
      node: FSTreeNode;
      parentId: string | null;
    };

type FlowCreatingState = {
  parentId: string | null;
  kind: 'flow' | 'folder';
};

type FlowCopyingState = {
  sourceNode: FSTreeNode;
  parentId: string | null;
};

type FlowDropZone = 'before' | 'after' | 'inside';

type FlowDragState = {
  dragNodeId: string;
  targetNodeId: string | null;
  zone: FlowDropZone;
};

type FlowSortOrder = 'asc' | 'desc';
type FlowSortBy = 'name' | 'type' | 'updatedAt';

let cachedFlowTree: FSTreeNode[] | undefined;
let cachedExpandedFolderIds: Set<string> | undefined;
let cachedFlowTreeLoaded = false;

function getFlowTypeOrder(node: FSTreeNode): number {
  if (node.type === 'directory') {
    return 0;
  }
  return 1;
}

function sortFlowTree(nodes: FSTreeNode[], sortBy: FlowSortBy, order: FlowSortOrder): FSTreeNode[] {
  const direction = order === 'asc' ? 1 : -1;
  return [...nodes]
    .sort((left, right) => {
      if (left.type !== right.type) {
        return left.type === 'directory' ? -1 : 1;
      }
      let result = 0;
      if (sortBy === 'type') {
        result = getFlowTypeOrder(left) - getFlowTypeOrder(right);
      } else if (sortBy === 'updatedAt') {
        result = (left.updatedAt ?? 0) - (right.updatedAt ?? 0);
      }
      if (result === 0) {
        result = left.name.localeCompare(right.name, 'zh-Hans-CN', { numeric: true });
      }
      return result * direction;
    })
    .map((node) => {
      if (node.type !== 'directory') {
        return node;
      }
      return {
        ...node,
        children: sortFlowTree(node.children ?? [], sortBy, order),
      };
    });
}

function FlowSortDropdown({
  top,
  left,
  sortBy,
  sortOrder,
  onChangeSortBy,
  onChangeSortOrder,
}: {
  top: number;
  left: number;
  sortBy: FlowSortBy;
  sortOrder: FlowSortOrder;
  onChangeSortBy: (value: FlowSortBy) => void;
  onChangeSortOrder: (value: FlowSortOrder) => void;
}) {
  const sortOptions: Array<{ value: FlowSortBy; label: string }> = [
    { value: 'name', label: '文件名' },
    { value: 'type', label: '类型' },
    { value: 'updatedAt', label: '修改时间' },
  ];
  const orderOptions: Array<{ value: FlowSortOrder; label: string }> = [
    { value: 'asc', label: '升序排列' },
    { value: 'desc', label: '降序排列' },
  ];

  return (
    <div
      className="workflow-sort-menu"
      style={{ top, left }}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="workflow-sort-menu__label">文件排序</div>
      {sortOptions.map((option) => (
        <button
          key={option.value}
          type="button"
          className="workflow-sort-menu__item"
          onClick={() => onChangeSortBy(option.value)}
        >
          <span className="workflow-sort-menu__check">
            {sortBy === option.value ? <Check size={13} /> : null}
          </span>
          <span>{option.label}</span>
        </button>
      ))}
      <div className="workflow-sort-menu__separator" />
      {orderOptions.map((option) => (
        <button
          key={option.value}
          type="button"
          className="workflow-sort-menu__item"
          onClick={() => onChangeSortOrder(option.value)}
        >
          <span className="workflow-sort-menu__check">
            {sortOrder === option.value ? <Check size={13} /> : null}
          </span>
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

function FlowInlineCreateInput({
  depth,
  kind,
  initialValue = '',
  onCommit,
  onCancel,
}: {
  depth: number;
  kind: FlowCreatingState['kind'];
  initialValue?: string;
  onCommit: (name: string) => void | Promise<void>;
  onCancel: () => void;
}) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const committedRef = React.useRef(false);
  const [value, setValue] = useState(initialValue);
  const Icon = kind === 'folder' ? Folder : Workflow;
  const iconClassName =
    kind === 'folder' ? 'workflow-panel__folder-icon' : 'workflow-panel__flow-icon';

  useEffect(() => {
    inputRef.current?.focus();
    if (initialValue) {
      inputRef.current?.select();
    }
  }, [initialValue]);

  const commit = () => {
    if (committedRef.current) {
      return;
    }
    committedRef.current = true;
    const nextName = value.trim();
    if (!nextName) {
      onCancel();
      return;
    }
    void Promise.resolve(onCommit(nextName));
  };

  return (
    <div className="workflow-panel__inline-create" style={{ paddingLeft: 22 + depth * 16 }}>
      <Icon size={16} className={iconClassName} />
      <input
        ref={inputRef}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            committedRef.current = true;
            onCancel();
          }
        }}
      />
    </div>
  );
}

export function FlowManagementPanel({ context }: { context: SidebarTabRenderContext }) {
  const pluginContext = context.environment.pluginContext;
  const storageAccess = useMemo(
    () => (pluginContext ? getPluginStorageAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const feedbackAccess = useMemo(
    () => (pluginContext ? getPluginFeedbackAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const commandAccessRef = React.useRef(commandAccess);
  const storageAccessRef = React.useRef(storageAccess);
  const dragStateRef = React.useRef<FlowDragState | null>(null);
  const autoExpandTimerRef = React.useRef<number | undefined>(undefined);
  commandAccessRef.current = commandAccess;
  storageAccessRef.current = storageAccess;
  const [flowTree, setFlowTree] = useState<FSTreeNode[]>(() => cachedFlowTree ?? []);
  const [hasLoadedFlowTree, setHasLoadedFlowTree] = useState(() => cachedFlowTreeLoaded);
  const [isLoading, setIsLoading] = useState(false);
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(
    () => new Set(cachedExpandedFolderIds ?? []),
  );
  const [contextMenu, setContextMenu] = useState<FlowManagementContextMenu>({ open: false });
  const [creating, setCreating] = useState<FlowCreatingState | null>(null);
  const [copying, setCopying] = useState<FlowCopyingState | null>(null);
  const [renamingNodeId, setRenamingNodeId] = useState<string | null>(null);
  const [dragState, setDragState] = useState<FlowDragState | null>(null);
  const [localSelectedFlowId, setLocalSelectedFlowId] = useState<string | undefined>(undefined);
  const [sortBy, setSortBy] = useState<FlowSortBy>('type');
  const [sortOrder, setSortOrder] = useState<FlowSortOrder>('asc');
  const [sortDropdown, setSortDropdown] = useState<{ top: number; left: number } | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const dirtyFileIds = context.workspace?.dirtyFileIds;
  const savingFileIds = context.workspace?.savingFileIds;
  const activeFileId = context.file?.id;
  const activeFlowFileId = context.file?.type === 'flow' ? activeFileId : undefined;
  const selectedFlowId = activeFileId !== undefined ? activeFlowFileId : localSelectedFlowId;
  const sortedFlowTree = useMemo(
    () => sortFlowTree(flowTree, sortBy, sortOrder),
    [flowTree, sortBy, sortOrder],
  );
  const parentLookup = useMemo(() => buildParentLookup(flowTree), [flowTree]);
  const siblingsMap = useMemo(() => {
    const map = new Map<string | null, FSTreeNode[]>();
    const walk = (nodes: FSTreeNode[], parentId: string | null) => {
      map.set(parentId, nodes);
      for (const node of nodes) {
        if (node.children) {
          walk(node.children, node.id);
        }
      }
    };
    walk(sortedFlowTree, null);
    return map;
  }, [sortedFlowTree]);
  const canMoveFlowNodes = commandAccess?.canExecute?.() ?? false;

  useEffect(() => {
    let cancelled = false;
    let loadingTimer: number | undefined;

    const loadFlowTree = async () => {
      const currentCommandAccess = commandAccessRef.current;
      const currentStorageAccess = storageAccessRef.current;
      if (!currentCommandAccess?.canExecute?.() && !currentStorageAccess?.filesystem) {
        return;
      }

      if (!cachedFlowTreeLoaded) {
        loadingTimer = window.setTimeout(() => {
          if (!cancelled) {
            setIsLoading(true);
          }
        }, 180);
      }
      try {
        const result = await currentCommandAccess?.execute?.('fs.listTree');
        const fsNodes = normalizeFsNodes(result);
        const nextTree =
          fsNodes.length > 0
            ? filterFlowTree(buildFSTree(fsNodes))
            : buildFallbackFlowTree(
                currentStorageAccess?.filesystem?.queryFileOptions?.('flow') ?? [],
              );
        if (!cancelled) {
          cachedFlowTree = nextTree;
          cachedFlowTreeLoaded = true;
          setFlowTree(nextTree);
          setHasLoadedFlowTree(true);
          setExpandedFolderIds((current) => {
            const next = new Set(current);
            for (const id of collectDirectoryIds(nextTree)) {
              next.add(id);
            }
            cachedExpandedFolderIds = new Set(next);
            return next;
          });
        }
      } catch {
        const nextTree = buildFallbackFlowTree(
          currentStorageAccess?.filesystem?.queryFileOptions?.('flow') ?? [],
        );
        if (!cancelled) {
          cachedFlowTree = nextTree;
          cachedFlowTreeLoaded = true;
          setFlowTree(nextTree);
          setHasLoadedFlowTree(true);
        }
      } finally {
        if (loadingTimer !== undefined) {
          window.clearTimeout(loadingTimer);
        }
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadFlowTree();

    return () => {
      cancelled = true;
      if (loadingTimer !== undefined) {
        window.clearTimeout(loadingTimer);
      }
    };
  }, [refreshToken]);

  const refreshFlowTree = useCallback(() => {
    setRefreshToken((value) => value + 1);
  }, []);

  const confirmAction = useCallback(
    async (message: string) => {
      return (await feedbackAccess?.dialogs?.confirm?.(message)) ?? window.confirm(message);
    },
    [feedbackAccess?.dialogs],
  );

  const closeContextMenu = useCallback(() => {
    setContextMenu({ open: false });
  }, []);

  const clearAutoExpandTimer = useCallback(() => {
    if (autoExpandTimerRef.current !== undefined) {
      window.clearTimeout(autoExpandTimerRef.current);
      autoExpandTimerRef.current = undefined;
    }
  }, []);

  const updateDragState = useCallback((next: FlowDragState | null) => {
    dragStateRef.current = next;
    setDragState(next);
  }, []);

  const isAncestor = useCallback(
    (nodeId: string, candidateDescendantId: string): boolean => {
      let cursor: string | null = candidateDescendantId;
      while (cursor !== null) {
        if (cursor === nodeId) {
          return true;
        }
        cursor = parentLookup.get(cursor) ?? null;
      }
      return false;
    },
    [parentLookup],
  );

  useEffect(() => {
    if (!contextMenu.open) {
      return;
    }
    const handlePointerDown = () => closeContextMenu();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeContextMenu();
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeContextMenu, contextMenu.open]);

  useEffect(() => {
    if (!sortDropdown) {
      return;
    }
    const handlePointerDown = () => setSortDropdown(null);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSortDropdown(null);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [sortDropdown]);

  const handleOpenFlow = (fileId: string) => {
    setLocalSelectedFlowId(fileId);
    void commandAccess?.execute('tab.open', { fileId });
  };

  const handleOpenFlowInstances = useCallback(
    (node: FSTreeNode) => {
      void commandAccess?.execute('workbench.openView', {
        viewId: 'workflow.instances',
        label: `【${node.name}】流程实例`,
        instanceId: `flow:${node.id}`,
        params: {
          flowCode: node.id,
          flowName: node.name,
        },
      });
    },
    [commandAccess],
  );

  const handleCreateFlow = useCallback(
    async (parentId: string | null, name: string) => {
      const nextName = name.trim();
      if (!nextName) {
        return;
      }
      try {
        const result = await commandAccess?.execute('fs.createFile', {
          parentId,
          name: nextName,
          fileType: 'flow',
        });
        if (isRecord(result) && typeof result.id === 'string') {
          await commandAccess?.execute('tab.open', { fileId: result.id });
        }
        refreshFlowTree();
      } catch (error) {
        feedbackAccess?.notifications?.error?.(
          error instanceof Error && error.message ? error.message : '创建流程失败',
        );
      }
    },
    [commandAccess, feedbackAccess?.notifications, refreshFlowTree],
  );

  const handleCreateFolder = useCallback(
    async (parentId: string | null, name: string) => {
      const nextName = name.trim();
      if (!nextName) {
        return;
      }
      try {
        await commandAccess?.execute('fs.createDirectory', {
          parentId,
          name: nextName,
        });
        refreshFlowTree();
      } catch (error) {
        feedbackAccess?.notifications?.error?.(
          error instanceof Error && error.message ? error.message : '创建文件夹失败',
        );
      }
    },
    [commandAccess, feedbackAccess?.notifications, refreshFlowTree],
  );

  const handleRenameFlow = useCallback(
    async (node: FSTreeNode, name: string) => {
      const nextName = name.trim();
      setRenamingNodeId(null);
      if (!nextName || nextName === node.name) {
        return;
      }
      try {
        await commandAccess?.execute('fs.rename', { nodeId: node.id, newName: nextName });
        refreshFlowTree();
      } catch (error) {
        feedbackAccess?.notifications?.error?.(
          error instanceof Error && error.message
            ? error.message
            : node.type === 'directory'
              ? '重命名文件夹失败'
              : '重命名流程失败',
        );
      }
    },
    [commandAccess, feedbackAccess?.notifications, refreshFlowTree],
  );

  const handleDeleteFlow = useCallback(
    async (node: FSTreeNode) => {
      const ok = await confirmAction(
        node.type === 'directory'
          ? `确定删除文件夹“${node.name}”及其中的流程吗？`
          : `确定删除流程“${node.name}”吗？`,
      );
      if (!ok) {
        return;
      }
      try {
        await commandAccess?.execute('fs.deleteNode', { nodeId: node.id });
        refreshFlowTree();
      } catch (error) {
        feedbackAccess?.notifications?.error?.(
          error instanceof Error && error.message
            ? error.message
            : node.type === 'directory'
              ? '删除文件夹失败'
              : '删除流程失败',
        );
      }
    },
    [commandAccess, confirmAction, feedbackAccess?.notifications, refreshFlowTree],
  );

  const handleMoveFlowNode = useCallback(
    async (nodeId: string, newParentId: string | null, afterNodeId: string | null) => {
      try {
        await commandAccess?.execute('fs.move', { nodeId, newParentId, afterNodeId });
        refreshFlowTree();
      } catch (error) {
        feedbackAccess?.notifications?.error?.(
          error instanceof Error && error.message ? error.message : '移动流程失败',
        );
      }
    },
    [commandAccess, feedbackAccess?.notifications, refreshFlowTree],
  );

  const handleCopyFlow = useCallback(
    async (node: FSTreeNode, parentId: string | null, name: string) => {
      const nextName = name.trim();
      setCopying(null);
      if (!nextName) {
        return;
      }
      try {
        const sourceContent = await commandAccess?.execute('fs.readFile', { fileId: node.id });
        if (!isRecord(sourceContent)) {
          throw new Error('源流程内容无效');
        }
        const content = cloneRecord(sourceContent);
        content.id = `flow-${Date.now()}`;
        content.name = nextName;
        content.attrs = {
          ...(isRecord(content.attrs) ? content.attrs : {}),
          flowName: nextName,
        };
        const result = await commandAccess?.execute('fs.createFile', {
          parentId,
          name: nextName,
          fileType: 'flow',
          content,
        });
        const fileId = getCommandResultId(result);
        if (fileId) {
          await commandAccess?.execute('tab.open', { fileId });
        }
        refreshFlowTree();
      } catch (error) {
        feedbackAccess?.notifications?.error?.(
          error instanceof Error && error.message ? error.message : '复制流程失败',
        );
      }
    },
    [commandAccess, feedbackAccess?.notifications, refreshFlowTree],
  );

  const toggleFolder = useCallback((folderId: string) => {
    setExpandedFolderIds((current) => {
      const next = new Set(current);
      if (next.has(folderId)) {
        next.delete(folderId);
      } else {
        next.add(folderId);
      }
      cachedExpandedFolderIds = new Set(next);
      return next;
    });
  }, []);

  const collapseAll = useCallback(() => {
    cachedExpandedFolderIds = new Set();
    setExpandedFolderIds(new Set());
  }, []);

  const startCreating = useCallback((parentId: string | null, kind: FlowCreatingState['kind']) => {
    setRenamingNodeId(null);
    setCopying(null);
    setCreating({ parentId, kind });
    if (parentId) {
      setExpandedFolderIds((current) => {
        if (current.has(parentId)) {
          return current;
        }
        const next = new Set(current);
        next.add(parentId);
        cachedExpandedFolderIds = new Set(next);
        return next;
      });
    }
  }, []);

  const startCopying = useCallback((sourceNode: FSTreeNode, parentId: string | null) => {
    setCreating(null);
    setRenamingNodeId(null);
    setCopying({ sourceNode, parentId });
    if (parentId) {
      setExpandedFolderIds((current) => {
        if (current.has(parentId)) {
          return current;
        }
        const next = new Set(current);
        next.add(parentId);
        cachedExpandedFolderIds = new Set(next);
        return next;
      });
    }
  }, []);

  const startRenaming = useCallback((nodeId: string) => {
    setCreating(null);
    setCopying(null);
    setRenamingNodeId(nodeId);
  }, []);

  const cancelCreating = useCallback(() => {
    setCreating(null);
  }, []);

  const cancelCopying = useCallback(() => {
    setCopying(null);
  }, []);

  const cancelRenaming = useCallback(() => {
    setRenamingNodeId(null);
  }, []);

  const commitCreating = useCallback(
    async (name: string) => {
      if (!creating) {
        return;
      }
      const currentCreating = creating;
      setCreating(null);
      if (currentCreating.kind === 'flow') {
        await handleCreateFlow(currentCreating.parentId, name);
      } else {
        await handleCreateFolder(currentCreating.parentId, name);
      }
    },
    [creating, handleCreateFlow, handleCreateFolder],
  );

  const handleBlankContextMenu = useCallback(
    (event: React.MouseEvent, parentId: string | null = null, node?: FSTreeNode) => {
      event.preventDefault();
      event.stopPropagation();
      setContextMenu({
        open: true,
        x: event.clientX,
        y: event.clientY,
        kind: 'blank',
        parentId,
        ...(node ? { node } : {}),
      });
    },
    [],
  );

  const handleFlowContextMenu = useCallback(
    (event: React.MouseEvent, node: FSTreeNode) => {
      event.preventDefault();
      event.stopPropagation();
      setContextMenu({
        open: true,
        x: event.clientX,
        y: event.clientY,
        kind: 'flow',
        node,
        parentId: parentLookup.get(node.id) ?? null,
      });
    },
    [parentLookup],
  );

  const handleDragStart = useCallback(
    (event: React.DragEvent, nodeId: string) => {
      if (renamingNodeId || creating || copying || !canMoveFlowNodes) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', nodeId);
      updateDragState({ dragNodeId: nodeId, targetNodeId: null, zone: 'before' });
    },
    [canMoveFlowNodes, copying, creating, renamingNodeId, updateDragState],
  );

  const handleDragOver = useCallback(
    (event: React.DragEvent, node: FSTreeNode, isExpanded: boolean) => {
      event.preventDefault();
      event.stopPropagation();
      const currentDragState = dragStateRef.current;
      if (!currentDragState) {
        return;
      }
      if (
        node.id === currentDragState.dragNodeId ||
        isAncestor(currentDragState.dragNodeId, node.id)
      ) {
        event.dataTransfer.dropEffect = 'none';
        if (currentDragState.targetNodeId !== null) {
          updateDragState({ ...currentDragState, targetNodeId: null });
        }
        clearAutoExpandTimer();
        return;
      }

      event.dataTransfer.dropEffect = 'move';
      const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
      const ratio = (event.clientY - rect.top) / rect.height;
      const isDirectory = node.type === 'directory';
      let zone: FlowDropZone;
      if (!isDirectory) {
        zone = ratio < 0.5 ? 'before' : 'after';
      } else if (isExpanded) {
        zone = ratio < 0.3 ? 'before' : 'inside';
      } else {
        zone = ratio < 0.3 ? 'before' : ratio > 0.7 ? 'after' : 'inside';
      }

      if (zone === 'inside' && isDirectory && !isExpanded) {
        if (currentDragState.targetNodeId !== node.id || currentDragState.zone !== 'inside') {
          clearAutoExpandTimer();
          autoExpandTimerRef.current = window.setTimeout(() => {
            setExpandedFolderIds((current) => {
              if (current.has(node.id)) {
                return current;
              }
              const next = new Set(current);
              next.add(node.id);
              cachedExpandedFolderIds = new Set(next);
              return next;
            });
          }, 600);
        }
      } else if (currentDragState.targetNodeId !== node.id || currentDragState.zone !== zone) {
        clearAutoExpandTimer();
      }

      if (currentDragState.targetNodeId !== node.id || currentDragState.zone !== zone) {
        updateDragState({ ...currentDragState, targetNodeId: node.id, zone });
      }
    },
    [clearAutoExpandTimer, isAncestor, updateDragState],
  );

  const handleDragLeave = useCallback(
    (event: React.DragEvent) => {
      if ((event.currentTarget as HTMLElement).contains(event.relatedTarget as Node)) {
        return;
      }
      clearAutoExpandTimer();
    },
    [clearAutoExpandTimer],
  );

  const handleDrop = useCallback(
    (event: React.DragEvent, targetNode: FSTreeNode) => {
      event.preventDefault();
      event.stopPropagation();
      clearAutoExpandTimer();
      const currentDragState = dragStateRef.current;
      if (!currentDragState) {
        updateDragState(null);
        return;
      }
      const { dragNodeId, zone } = currentDragState;
      if (targetNode.id === dragNodeId || isAncestor(dragNodeId, targetNode.id)) {
        updateDragState(null);
        return;
      }

      let newParentId: string | null;
      let afterNodeId: string | null;
      if (zone === 'inside') {
        newParentId = targetNode.id;
        afterNodeId = null;
      } else {
        newParentId = parentLookup.get(targetNode.id) ?? null;
        const siblings = siblingsMap.get(newParentId) ?? [];
        if (zone === 'before') {
          const targetIndex = siblings.findIndex((item) => item.id === targetNode.id);
          const previousSibling = targetIndex > 0 ? siblings[targetIndex - 1] : undefined;
          afterNodeId = previousSibling ? previousSibling.id : null;
        } else {
          afterNodeId = targetNode.id;
        }
      }

      const currentParentId = parentLookup.get(dragNodeId) ?? null;
      if (currentParentId === newParentId) {
        const siblings = siblingsMap.get(newParentId) ?? [];
        const dragIndex = siblings.findIndex((item) => item.id === dragNodeId);
        if (afterNodeId === null && dragIndex === 0) {
          updateDragState(null);
          return;
        }
        if (afterNodeId !== null) {
          const afterIndex = siblings.findIndex((item) => item.id === afterNodeId);
          if (afterIndex === dragIndex - 1 || afterIndex === dragIndex) {
            updateDragState(null);
            return;
          }
        }
      }

      void handleMoveFlowNode(dragNodeId, newParentId, afterNodeId);
      updateDragState(null);
    },
    [
      clearAutoExpandTimer,
      handleMoveFlowNode,
      isAncestor,
      parentLookup,
      siblingsMap,
      updateDragState,
    ],
  );

  const handleDragEnd = useCallback(() => {
    clearAutoExpandTimer();
    updateDragState(null);
  }, [clearAutoExpandTimer, updateDragState]);

  const handleTreeContainerDragOver = useCallback((event: React.DragEvent) => {
    if (!dragStateRef.current) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const handleTreeContainerDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      clearAutoExpandTimer();
      const currentDragState = dragStateRef.current;
      if (!currentDragState) {
        updateDragState(null);
        return;
      }
      const { dragNodeId } = currentDragState;
      const rootSiblings = siblingsMap.get(null) ?? [];
      const lastRoot = rootSiblings.length > 0 ? rootSiblings[rootSiblings.length - 1] : null;
      const afterNodeId = lastRoot ? lastRoot.id : null;
      const currentParentId = parentLookup.get(dragNodeId) ?? null;
      if (currentParentId === null && lastRoot?.id === dragNodeId) {
        updateDragState(null);
        return;
      }
      void handleMoveFlowNode(dragNodeId, null, afterNodeId);
      updateDragState(null);
    },
    [clearAutoExpandTimer, handleMoveFlowNode, parentLookup, siblingsMap, updateDragState],
  );

  const renderNode = (node: FSTreeNode, depth: number): React.ReactNode => {
    const leftPadding = 6 + depth * 16;
    if (node.type === 'directory') {
      const expanded = expandedFolderIds.has(node.id);
      const children = node.children ?? [];
      const FolderIcon = expanded ? FolderOpen : Folder;
      const ChevronIcon = expanded ? ChevronDown : ChevronRight;
      const isDragSource = dragState?.dragNodeId === node.id;
      const dropZone = dragState?.targetNodeId === node.id ? dragState.zone : null;
      const isRenaming = renamingNodeId === node.id;
      return (
        <React.Fragment key={node.id}>
          {isRenaming ? (
            <FlowInlineCreateInput
              depth={depth}
              kind="folder"
              initialValue={node.name}
              onCommit={(name) => handleRenameFlow(node, name)}
              onCancel={cancelRenaming}
            />
          ) : (
            <button
              type="button"
              className={`workflow-panel__item workflow-panel__item--folder ${
                isDragSource ? 'workflow-panel__item--dragging' : ''
              } ${dropZone === 'inside' ? 'workflow-panel__item--drop-inside' : ''}`}
              style={{ paddingLeft: leftPadding }}
              draggable={canMoveFlowNodes && !creating && !copying && !renamingNodeId}
              onClick={() => toggleFolder(node.id)}
              onContextMenu={(event) => handleBlankContextMenu(event, node.id, node)}
              onDragStart={(event) => handleDragStart(event, node.id)}
              onDragOver={(event) => handleDragOver(event, node, expanded)}
              onDragLeave={handleDragLeave}
              onDrop={(event) => handleDrop(event, node)}
              onDragEnd={handleDragEnd}
            >
              {dropZone === 'before' ? (
                <span className="workflow-panel__drop-line workflow-panel__drop-line--before" />
              ) : null}
              {dropZone === 'after' ? (
                <span className="workflow-panel__drop-line workflow-panel__drop-line--after" />
              ) : null}
              <ChevronIcon size={16} className="workflow-panel__chevron" />
              <FolderIcon size={16} className="workflow-panel__folder-icon" />
              <span className="workflow-panel__label" title={node.name}>
                {node.name}
              </span>
            </button>
          )}
          {expanded ? (
            <>
              {children.map((child) => renderNode(child, depth + 1))}
              {creating?.parentId === node.id ? (
                <FlowInlineCreateInput
                  depth={depth + 1}
                  kind={creating.kind}
                  onCommit={commitCreating}
                  onCancel={cancelCreating}
                />
              ) : null}
            </>
          ) : null}
        </React.Fragment>
      );
    }

    const isDirty = dirtyFileIds?.has(node.id) ?? false;
    const isSaving = savingFileIds?.has(node.id) ?? false;
    const parentId = parentLookup.get(node.id) ?? null;
    const isRenaming = renamingNodeId === node.id;
    const isCopyingAfterNode = copying?.sourceNode.id === node.id;
    const isDragSource = dragState?.dragNodeId === node.id;
    const dropZone = dragState?.targetNodeId === node.id ? dragState.zone : null;
    const isSelected = selectedFlowId === node.id;

    return (
      <React.Fragment key={node.id}>
        {isRenaming ? (
          <FlowInlineCreateInput
            depth={depth}
            kind="flow"
            initialValue={node.name}
            onCommit={(name) => handleRenameFlow(node, name)}
            onCancel={cancelRenaming}
          />
        ) : (
          <div
            role="button"
            tabIndex={0}
            className={`workflow-panel__item ${
              isSelected ? 'workflow-panel__item--selected' : ''
            } ${
              isDirty ? 'workflow-panel__item--dirty' : ''
            } ${isDragSource ? 'workflow-panel__item--dragging' : ''}`}
            aria-current={isSelected ? 'page' : undefined}
            style={{ paddingLeft: leftPadding + 16 }}
            draggable={canMoveFlowNodes && !creating && !copying && !renamingNodeId}
            onClick={() => handleOpenFlow(node.id)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                handleOpenFlow(node.id);
              }
            }}
            onContextMenu={(event) => handleFlowContextMenu(event, node)}
            onDragStart={(event) => handleDragStart(event, node.id)}
            onDragOver={(event) => handleDragOver(event, node, false)}
            onDragLeave={handleDragLeave}
            onDrop={(event) => handleDrop(event, node)}
            onDragEnd={handleDragEnd}
          >
            {dropZone === 'before' ? (
              <span className="workflow-panel__drop-line workflow-panel__drop-line--before" />
            ) : null}
            {dropZone === 'after' ? (
              <span className="workflow-panel__drop-line workflow-panel__drop-line--after" />
            ) : null}
            <Workflow size={16} className="workflow-panel__flow-icon" />
            <span className="workflow-panel__label" title={node.name}>
              {node.name}
            </span>
            <FloatingTooltip label="流程实例" placement="right">
              {(tooltipProps) => (
                <span
                  role="button"
                  tabIndex={0}
                  className="workflow-panel__item-action"
                  aria-label="流程实例"
                  draggable={false}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    handleOpenFlowInstances(node);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      event.stopPropagation();
                      handleOpenFlowInstances(node);
                    }
                  }}
                  onMouseEnter={tooltipProps.onMouseEnter}
                  onMouseLeave={tooltipProps.onMouseLeave}
                  onFocus={tooltipProps.onFocus}
                  onBlur={tooltipProps.onBlur}
                  aria-describedby={tooltipProps['aria-describedby']}
                >
                  <ListTree size={15} />
                </span>
              )}
            </FloatingTooltip>
            {isSaving ? (
              <Loader2 size={11} className="workflow-panel__saving-icon" aria-label="保存中" />
            ) : isDirty ? (
              <span className="workflow-panel__dirty-dot" title="未保存" />
            ) : null}
          </div>
        )}
        {isCopyingAfterNode ? (
          <FlowInlineCreateInput
            depth={depth}
            kind="flow"
            initialValue={`${node.name}-副本`}
            onCommit={(name) => handleCopyFlow(node, parentId, name)}
            onCancel={cancelCopying}
          />
        ) : null}
      </React.Fragment>
    );
  };
  const showRootCreateInput = creating?.parentId === null;
  const showInitialLoadingBlank =
    !hasLoadedFlowTree && sortedFlowTree.length === 0 && !showRootCreateInput;

  return (
    <div className="workflow-panel" onContextMenu={(event) => handleBlankContextMenu(event)}>
      <div className="workflow-panel__toolbar">
        <button type="button" title="新建流程" onClick={() => startCreating(null, 'flow')}>
          <FilePlus size={15} />
        </button>
        <button type="button" title="新建文件夹" onClick={() => startCreating(null, 'folder')}>
          <FolderPlus size={15} />
        </button>
        <span className="workflow-panel__toolbar-separator" aria-hidden="true" />
        <button
          type="button"
          title="排序设置"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setSortDropdown((current) =>
              current ? null : { top: rect.bottom + 4, left: rect.left },
            );
          }}
        >
          <Filter size={15} />
        </button>
        <button
          type="button"
          title={
            sortOrder === 'asc'
              ? '当前：升序排列（点击切换为降序）'
              : '当前：降序排列（点击切换为升序）'
          }
          onClick={() => setSortOrder((current) => (current === 'asc' ? 'desc' : 'asc'))}
        >
          {sortOrder === 'asc' ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
        </button>
        <span className="workflow-panel__toolbar-separator" aria-hidden="true" />
        <button type="button" title="刷新" onClick={refreshFlowTree}>
          <RefreshCw size={15} />
        </button>
        <button type="button" title="全部折叠" onClick={collapseAll}>
          <ChevronsDownUp size={15} />
        </button>
      </div>
      {showInitialLoadingBlank ? (
        <div className="workflow-panel__empty" aria-busy={isLoading} />
      ) : sortedFlowTree.length === 0 && !showRootCreateInput ? (
        <div className="workflow-panel__empty">暂无流程文件</div>
      ) : (
        <div
          className="workflow-panel__list"
          onDragOver={handleTreeContainerDragOver}
          onDrop={handleTreeContainerDrop}
        >
          {sortedFlowTree.map((node) => renderNode(node, 0))}
          {showRootCreateInput ? (
            <FlowInlineCreateInput
              depth={0}
              kind={creating.kind}
              onCommit={commitCreating}
              onCancel={cancelCreating}
            />
          ) : null}
        </div>
      )}
      {contextMenu.open ? (
        <div
          className="workflow-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          {contextMenu.kind === 'flow' ? (
            <>
              <button
                type="button"
                className="workflow-context-menu__item"
                onClick={() => {
                  const { node, parentId } = contextMenu;
                  closeContextMenu();
                  startCopying(node, parentId);
                }}
              >
                <Copy size={14} />
                <span>复制</span>
              </button>
              <button
                type="button"
                className="workflow-context-menu__item"
                onClick={() => {
                  const { node } = contextMenu;
                  closeContextMenu();
                  startRenaming(node.id);
                }}
              >
                <Pencil size={14} />
                <span>重命名</span>
              </button>
              <div className="workflow-context-menu__separator" />
              <button
                type="button"
                className="workflow-context-menu__item workflow-context-menu__item--danger"
                onClick={() => {
                  const { node } = contextMenu;
                  closeContextMenu();
                  void handleDeleteFlow(node);
                }}
              >
                <Trash2 size={14} />
                <span>删除</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="workflow-context-menu__item"
                onClick={() => {
                  const { parentId } = contextMenu;
                  closeContextMenu();
                  startCreating(parentId, 'flow');
                }}
              >
                <FilePlus size={14} />
                <span>新建流程</span>
              </button>
              <button
                type="button"
                className="workflow-context-menu__item"
                onClick={() => {
                  const { parentId } = contextMenu;
                  closeContextMenu();
                  startCreating(parentId, 'folder');
                }}
              >
                <FolderPlus size={14} />
                <span>新建文件夹</span>
              </button>
              {contextMenu.node ? (
                <>
                  <div className="workflow-context-menu__separator" />
                  <button
                    type="button"
                    className="workflow-context-menu__item"
                    onClick={() => {
                      const { node } = contextMenu;
                      closeContextMenu();
                      if (node) {
                        startRenaming(node.id);
                      }
                    }}
                  >
                    <Pencil size={14} />
                    <span>重命名</span>
                  </button>
                  <button
                    type="button"
                    className="workflow-context-menu__item workflow-context-menu__item--danger"
                    onClick={() => {
                      const { node } = contextMenu;
                      closeContextMenu();
                      if (node) {
                        void handleDeleteFlow(node);
                      }
                    }}
                  >
                    <Trash2 size={14} />
                    <span>删除</span>
                  </button>
                </>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {sortDropdown ? (
        <FlowSortDropdown
          top={sortDropdown.top}
          left={sortDropdown.left}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onChangeSortBy={setSortBy}
          onChangeSortOrder={setSortOrder}
        />
      ) : null}
    </div>
  );
}
