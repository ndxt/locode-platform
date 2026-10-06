import { i18n } from '@shenbi/i18n/core';
import { useCurrentLocale } from '@shenbi/i18n';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  buildEditorTree,
  canSchemaNodeAcceptCanvasChildren,
  cloneSchemaNodeWithFreshIds,
  getAncestorChain,
  getContainerNodeCount,
  getInsertedNodeTreeId,
  getDefaultSelectedNodeId,
  getSchemaNodeByTreeId,
  getTreeArrayPosition,
  getTreeIdBySchemaNodeId,
  patchSchemaNodeColumns,
  patchSchemaNodeChildren,
  patchSchemaNodeEventMeta,
  patchSchemaNodeEvents,
  patchSchemaNodeLogic,
  patchSchemaNodeProps,
  patchSchemaNodeStyle,
  removeSchemaNode,
  resolveCanvasDropPosition,
  isCanvasRootLevelTreeId,
} from '@shenbi/editor-core';
import { createSchemaNodeFromContract, getBuiltinContract, type PageSchema } from '@shenbi/schema';
import type { ComponentContract, SchemaNode } from '@shenbi/schema';
import type { CanvasDropTarget } from '../canvas/types';
import {
  applyComponentQuickInsertPreset,
  type ComponentQuickInsertPresetRequest,
} from '../component-presets/quick-insert-presets';
import { useNodePatchDispatch } from './useNodePatchDispatch';
import { useSelectionSync } from './useSelectionSync';
import { useSubviewScope, findTreeNodeById, type SubviewScope } from './useSubviewScope';

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'unknown error';
}

export interface CanvasEditingState {
  treeNodes: ReturnType<typeof buildEditorTree>;
  selectedNodeId?: string | undefined;
  selectedNode?: SchemaNode | undefined;
  selectedContract?: ComponentContract | undefined;
  breadcrumbItems: ReturnType<typeof getAncestorChain>;
  breadcrumbHoveredSchemaId: string | null;
  canDeleteSelectedNode: boolean;
  canDuplicateSelectedNode: boolean;
  canMoveSelectedNodeUp: boolean;
  canMoveSelectedNodeDown: boolean;
  patchSelectedNode: {
    props: (patch: Record<string, unknown>) => void;
    children: (children: unknown) => void;
    columns: (columns: unknown[]) => void;
    style: (patch: Record<string, unknown>) => void;
    events: (patch: Record<string, unknown>) => void;
    eventMeta: (patch: Record<string, unknown>) => void;
    logic: (patch: Record<string, unknown>) => void;
  };
  selectTreeNode: (treeNodeId: string) => void;
  handleCanvasSelectNode: (schemaNodeId: string) => void;
  handleCanvasDeselectNode: () => void;
  handleBreadcrumbSelect: (treeNodeId: string) => void;
  handleBreadcrumbHover: (treeNodeId: string | null) => void;
  handleInsertComponent: (componentType: string) => string | undefined;
  handleInsertComponentPreset: (request: ComponentQuickInsertPresetRequest) => string | undefined;
  handleDeleteSelectedNode: () => void;
  handleDuplicateSelectedNode: () => void;
  moveSelectedNode: (direction: -1 | 1) => void;
  handleCanvasInsertComponent: (componentType: string, target: CanvasDropTarget) => void;
  handleCanvasMoveSelectedNode: (target: CanvasDropTarget) => void;
  canCanvasDropInsideNode: (schemaNodeId: string | undefined) => boolean;
  /** Full (unscoped) tree nodes for the entire page — used by the Modules/Subview panel. */
  fullTreeNodes: ReturnType<typeof buildEditorTree>;
  /** Current subview scope stack. */
  subviewScopeStack: SubviewScope[];
  /** The deepest active subview scope, or null if at root page level. */
  activeSubviewScope: SubviewScope | null;
  /** Drill into a subview (Drawer/Modal) for editing. */
  enterSubview: (treeId: string) => void;
  /** Jump to a specific scope level via breadcrumb. Pass empty string to exit all. */
  exitToSubview: (treeId: string) => void;
  /** Go up one subview level. Returns true if exited, false if already at root. */
  exitOneSubview: () => boolean;
}

export type ComponentContractResolver = (componentType: string) => ComponentContract | undefined;

export interface UseCanvasEditingCommandsOptions {
  appMode: 'shell' | 'scenarios';
  activeSchema: PageSchema;
  executeScenarioCommand: (
    commandId: string,
    payload: Record<string, unknown>,
  ) => Promise<unknown> | unknown;
  shellCommands: {
    execute: (commandId: string, payload?: unknown) => Promise<unknown>;
  };
  notifyCommandLocked: () => boolean;
  scenarioSelectedNodeId?: string | undefined;
  setScenarioSelectedNodeId: (nodeId: string | undefined) => void;
  shellSelectedNodeId?: string | undefined;
  setShellSelectedNodeId: (nodeId: string | undefined) => void;
  updateScenarioSchema: (updater: (schema: PageSchema) => PageSchema) => void;
  getComponentContract?: ComponentContractResolver | undefined;
  onError?: (message: string) => void;
}

export function useCanvasEditingCommands({
  appMode,
  activeSchema,
  executeScenarioCommand,
  shellCommands,
  notifyCommandLocked,
  scenarioSelectedNodeId,
  setScenarioSelectedNodeId,
  shellSelectedNodeId,
  setShellSelectedNodeId,
  updateScenarioSchema,
  getComponentContract = getBuiltinContract,
  onError,
}: UseCanvasEditingCommandsOptions): CanvasEditingState {
  const fullTreeNodes = useMemo(() => buildEditorTree(activeSchema), [activeSchema]);

  const subviewScope = useSubviewScope();

  // When a subview scope is active, show only that scope's children.
  // Otherwise show the full tree.
  const treeNodes = useMemo(() => {
    if (!subviewScope.activeScope) return fullTreeNodes;
    const scopeNode = findTreeNodeById(fullTreeNodes, subviewScope.activeScope.treeId);
    return scopeNode?.children ?? [];
  }, [fullTreeNodes, subviewScope.activeScope]);

  const executeShellCommand = useCallback(
    (commandId: string, payload: Record<string, unknown>) => {
      void shellCommands.execute(commandId, payload).catch((error) => {
        onError?.(`节点更新失败: ${getErrorMessage(error)}`);
      });
    },
    [onError, shellCommands],
  );

  const { selectedNodeId, selectTreeNode, selectSchemaNode, clearSelection } = useSelectionSync({
    mode: appMode,
    schema: activeSchema,
    treeNodes,
    shellSelectedNodeId,
    scenarioSelectedNodeId,
    setShellSelectedNodeId: setShellSelectedNodeId as Dispatch<SetStateAction<string | undefined>>,
    setScenarioSelectedNodeId: setScenarioSelectedNodeId as Dispatch<
      SetStateAction<string | undefined>
    >,
    getNodeByTreeId: getSchemaNodeByTreeId,
    getDefaultSelectedNodeId,
    getTreeIdBySchemaNodeId,
  });
  const pendingMovedSchemaNodeSelectionRef = useRef<string | null>(null);

  useEffect(() => {
    const schemaNodeId = pendingMovedSchemaNodeSelectionRef.current;
    if (!schemaNodeId) {
      return;
    }
    const nextTreeId = getTreeIdBySchemaNodeId(activeSchema, schemaNodeId);
    if (!nextTreeId) {
      return;
    }
    pendingMovedSchemaNodeSelectionRef.current = null;
    selectTreeNode(nextTreeId);
  }, [activeSchema, selectTreeNode]);

  const selectedNode = useMemo(
    () => getSchemaNodeByTreeId(activeSchema, selectedNodeId),
    [activeSchema, selectedNodeId],
  );
  const selectedContract = useMemo(
    () => (selectedNode ? getComponentContract(selectedNode.component) : undefined),
    [getComponentContract, selectedNode],
  );
  const selectedNodePosition = useMemo(
    () => getTreeArrayPosition(selectedNodeId),
    [selectedNodeId],
  );
  const selectedNodeSiblingCount = useMemo(
    () =>
      selectedNodePosition
        ? getContainerNodeCount(activeSchema, selectedNodePosition.targetParentTreeId)
        : 0,
    [activeSchema, selectedNodePosition],
  );
  const canDeleteSelectedNode = Boolean(selectedNodeId);
  const canDuplicateSelectedNode = Boolean(selectedNodeId && selectedNode);
  const canMoveSelectedNodeUp = Boolean(selectedNodePosition && selectedNodePosition.index > 0);
  const canMoveSelectedNodeDown = Boolean(
    selectedNodePosition && selectedNodePosition.index < selectedNodeSiblingCount - 1,
  );
  const locale = useCurrentLocale();
  // Build breadcrumb: scope prefix + normal ancestor chain
  const rawBreadcrumbItems = useMemo(
    () => getAncestorChain(treeNodes, selectedNodeId),
    [treeNodes, selectedNodeId],
  );
  const breadcrumbItems = useMemo(() => {
    if (subviewScope.scopeStack.length === 0) return rawBreadcrumbItems;
    const scopePrefix = [
      {
        id: '__subview_root__',
        label: i18n.t('shellChrome.breadcrumb.mainPage', { ns: 'editorUi' }),
      },
      ...subviewScope.scopeStack.map((scope) => ({
        id: `__subview_scope__${scope.treeId}`,
        label: `${scope.type}: ${scope.label}`,
      })),
    ];
    return [...scopePrefix, ...rawBreadcrumbItems];
  }, [rawBreadcrumbItems, subviewScope.scopeStack, locale]);

  const {
    handlePatchProps,
    handlePatchChildren,
    handlePatchEvents,
    handlePatchEventMeta,
    handlePatchColumns,
    handlePatchStyle,
    handlePatchLogic,
  } = useNodePatchDispatch({
    mode: appMode,
    selectedNodeId,
    executeShellCommand,
    updateScenarioSchema,
    patchSchemaNodeProps,
    patchSchemaNodeChildren,
    patchSchemaNodeEvents,
    patchSchemaNodeEventMeta,
    patchSchemaNodeStyle,
    patchSchemaNodeLogic,
    patchSchemaNodeColumns,
  });

  const patchSelectedNode = useMemo(
    () => ({
      props: (patch: Record<string, unknown>) => {
        if (!notifyCommandLocked()) {
          handlePatchProps?.(patch);
        }
      },
      children: (children: unknown) => {
        if (!notifyCommandLocked()) {
          handlePatchChildren?.(children);
        }
      },
      columns: (columns: unknown[]) => {
        if (!notifyCommandLocked()) {
          handlePatchColumns?.(columns);
        }
      },
      style: (patch: Record<string, unknown>) => {
        if (!notifyCommandLocked()) {
          handlePatchStyle?.(patch);
        }
      },
      events: (patch: Record<string, unknown>) => {
        if (!notifyCommandLocked()) {
          handlePatchEvents?.(patch);
        }
      },
      eventMeta: (patch: Record<string, unknown>) => {
        if (!notifyCommandLocked()) {
          handlePatchEventMeta?.(patch);
        }
      },
      logic: (patch: Record<string, unknown>) => {
        if (!notifyCommandLocked()) {
          handlePatchLogic?.(patch);
        }
      },
    }),
    [
      handlePatchColumns,
      handlePatchChildren,
      handlePatchEvents,
      handlePatchEventMeta,
      handlePatchLogic,
      handlePatchProps,
      handlePatchStyle,
      notifyCommandLocked,
    ],
  );

  const handleCanvasSelectNode = useCallback(
    (schemaNodeId: string) => {
      if (!notifyCommandLocked()) {
        selectSchemaNode(schemaNodeId);
      }
    },
    [notifyCommandLocked, selectSchemaNode],
  );

  const handleCanvasDeselectNode = useCallback(() => {
    if (!notifyCommandLocked()) {
      clearSelection();
    }
  }, [clearSelection, notifyCommandLocked]);

  const handleBreadcrumbSelect = useCallback(
    (treeNodeId: string) => {
      // Handle subview scope breadcrumb clicks
      if (treeNodeId === '__subview_root__') {
        subviewScope.exitAll();
        return;
      }
      if (treeNodeId.startsWith('__subview_scope__')) {
        const scopeTreeId = treeNodeId.replace('__subview_scope__', '');
        subviewScope.exitToScope(scopeTreeId);
        return;
      }
      selectTreeNode(treeNodeId);
    },
    [selectTreeNode, subviewScope],
  );

  const [breadcrumbHoveredSchemaId, setBreadcrumbHoveredSchemaId] = useState<string | null>(null);
  const handleBreadcrumbHover = useCallback(
    (treeNodeId: string | null) => {
      if (!treeNodeId) {
        setBreadcrumbHoveredSchemaId(null);
        return;
      }
      const node = getSchemaNodeByTreeId(activeSchema, treeNodeId);
      setBreadcrumbHoveredSchemaId(node?.id ?? null);
    },
    [activeSchema],
  );

  const executeSchemaCommand = useCallback(
    (commandId: string, payload: Record<string, unknown>) => {
      if (notifyCommandLocked()) {
        return;
      }

      if (appMode === 'shell') {
        void shellCommands.execute(commandId, payload).catch((error) => {
          onError?.(error instanceof Error ? error.message : String(error));
        });
        return;
      }

      void executeScenarioCommand(commandId, payload);
    },
    [appMode, executeScenarioCommand, notifyCommandLocked, onError, shellCommands],
  );

  const insertComponentAtTarget = useCallback(
    (componentType: string, target: CanvasDropTarget) => {
      const contract = getComponentContract(componentType);
      if (!contract || notifyCommandLocked()) {
        return;
      }

      const position = resolveCanvasDropPosition(activeSchema, target, getComponentContract);
      if (!position) {
        return;
      }

      const insertedTreeId = getInsertedNodeTreeId(position);
      const node = createSchemaNodeFromContract(contract);
      executeSchemaCommand('node.insertAt', {
        node,
        ...(position.parentTreeId ? { parentTreeId: position.parentTreeId } : {}),
        index: position.index,
      });

      requestAnimationFrame(() => {
        selectTreeNode(insertedTreeId);
      });
      return insertedTreeId;
    },
    [activeSchema, executeSchemaCommand, getComponentContract, notifyCommandLocked, selectTreeNode],
  );

  const resolveDefaultInsertTarget = useCallback((): CanvasDropTarget => {
    const canAppendInside = selectedNode?.id
      ? canSchemaNodeAcceptCanvasChildren(activeSchema, selectedNode.id, getComponentContract)
      : false;
    return selectedNodeId && canAppendInside && selectedNode?.id
      ? {
          placement: 'inside',
          targetNodeSchemaId: selectedNode.id,
        }
      : {
          placement: selectedNode?.id ? 'after' : 'root',
          ...(selectedNode?.id ? { targetNodeSchemaId: selectedNode.id } : {}),
        };
  }, [activeSchema, getComponentContract, selectedNode, selectedNodeId]);

  const handleInsertComponent = useCallback(
    (componentType: string) => {
      return insertComponentAtTarget(componentType, resolveDefaultInsertTarget());
    },
    [insertComponentAtTarget, resolveDefaultInsertTarget],
  );

  const handleInsertComponentPreset = useCallback(
    (request: ComponentQuickInsertPresetRequest) => {
      const contract = getComponentContract(request.componentType);
      if (!contract || notifyCommandLocked()) {
        return;
      }
      const position = resolveCanvasDropPosition(
        activeSchema,
        resolveDefaultInsertTarget(),
        getComponentContract,
      );
      if (!position) {
        return;
      }

      const result = applyComponentQuickInsertPreset(activeSchema, request, {
        contract,
        insertPosition: position,
      });
      if (!result) {
        return;
      }
      const insertedTreeId = getInsertedNodeTreeId(position);
      executeSchemaCommand('schema.replace', { schema: result.schema });
      requestAnimationFrame(() => {
        selectTreeNode(insertedTreeId);
      });
      return insertedTreeId;
    },
    [
      activeSchema,
      executeSchemaCommand,
      getComponentContract,
      notifyCommandLocked,
      resolveDefaultInsertTarget,
      selectTreeNode,
    ],
  );

  const handleDeleteSelectedNode = useCallback(() => {
    if (!selectedNodeId || notifyCommandLocked()) {
      return;
    }
    const nextSchema = removeSchemaNode(activeSchema, selectedNodeId);
    executeSchemaCommand('node.remove', { treeId: selectedNodeId });
    requestAnimationFrame(() => {
      const nextTree = buildEditorTree(nextSchema);
      selectTreeNode(getDefaultSelectedNodeId(nextTree) ?? '');
    });
  }, [activeSchema, executeSchemaCommand, notifyCommandLocked, selectTreeNode, selectedNodeId]);

  const handleDuplicateSelectedNode = useCallback(() => {
    if (!selectedNodeId || !selectedNode || notifyCommandLocked()) {
      return;
    }
    const position = getTreeArrayPosition(selectedNodeId);
    if (!position) {
      return;
    }
    const insertedTreeId = getInsertedNodeTreeId({
      parentTreeId: position.targetParentTreeId,
      index: position.index + 1,
    });
    const duplicatedNode = cloneSchemaNodeWithFreshIds(selectedNode);
    executeSchemaCommand('node.insertAt', {
      node: duplicatedNode,
      ...(position.targetParentTreeId ? { parentTreeId: position.targetParentTreeId } : {}),
      index: position.index + 1,
    });
    requestAnimationFrame(() => {
      selectTreeNode(insertedTreeId);
    });
  }, [executeSchemaCommand, notifyCommandLocked, selectTreeNode, selectedNode, selectedNodeId]);

  const moveSelectedNode = useCallback(
    (direction: -1 | 1) => {
      if (!selectedNodeId || !selectedNode || notifyCommandLocked()) {
        return;
      }
      const position = getTreeArrayPosition(selectedNodeId);
      if (!position) {
        return;
      }
      const nextIndex = position.index + direction;
      if (nextIndex < 0) {
        return;
      }
      executeSchemaCommand('node.move', {
        sourceTreeId: selectedNodeId,
        ...(position.targetParentTreeId ? { targetParentTreeId: position.targetParentTreeId } : {}),
        index: nextIndex,
      });
      if (selectedNode.id) {
        pendingMovedSchemaNodeSelectionRef.current = selectedNode.id;
      }
    },
    [executeSchemaCommand, notifyCommandLocked, selectedNode, selectedNodeId],
  );

  const handleCanvasInsertComponent = useCallback(
    (componentType: string, target: CanvasDropTarget) => {
      insertComponentAtTarget(componentType, target);
    },
    [insertComponentAtTarget],
  );

  const handleCanvasMoveSelectedNode = useCallback(
    (target: CanvasDropTarget) => {
      if (!selectedNodeId || !selectedNode || notifyCommandLocked()) {
        return;
      }
      if (target.placement === 'root' && isCanvasRootLevelTreeId(activeSchema, selectedNodeId)) {
        return;
      }
      if (target.targetNodeSchemaId) {
        const targetTreeId = getTreeIdBySchemaNodeId(activeSchema, target.targetNodeSchemaId);
        if (
          targetTreeId &&
          (targetTreeId === selectedNodeId ||
            targetTreeId.startsWith(`${selectedNodeId}.children.`))
        ) {
          return;
        }
      }

      const position = resolveCanvasDropPosition(activeSchema, target, getComponentContract);
      if (!position) {
        return;
      }

      executeSchemaCommand('node.move', {
        sourceTreeId: selectedNodeId,
        ...(position.parentTreeId ? { targetParentTreeId: position.parentTreeId } : {}),
        index: position.index,
      });
      if (selectedNode.id) {
        pendingMovedSchemaNodeSelectionRef.current = selectedNode.id;
      }
    },
    [
      activeSchema,
      executeSchemaCommand,
      getComponentContract,
      notifyCommandLocked,
      selectedNode,
      selectedNodeId,
    ],
  );

  const canCanvasDropInsideNode = useCallback(
    (schemaNodeId: string | undefined) => {
      return canSchemaNodeAcceptCanvasChildren(activeSchema, schemaNodeId, getComponentContract);
    },
    [activeSchema, getComponentContract],
  );

  const enterSubview = useCallback(
    (treeId: string) => {
      const node = findTreeNodeById(fullTreeNodes, treeId);
      if (!node) return;
      subviewScope.enterScope(treeId, node.name, node.type);
      // Auto-select the first child inside the entered scope
      if (node.children && node.children.length > 0) {
        selectTreeNode(node.children[0]!.id);
      }
    },
    [fullTreeNodes, selectTreeNode, subviewScope],
  );

  const exitToSubview = useCallback(
    (treeId: string) => {
      if (!treeId) {
        subviewScope.exitAll();
      } else {
        subviewScope.exitToScope(treeId);
      }
    },
    [subviewScope],
  );

  return {
    treeNodes,
    fullTreeNodes,
    selectedNodeId,
    selectedNode,
    selectedContract,
    breadcrumbItems,
    breadcrumbHoveredSchemaId,
    canDeleteSelectedNode,
    canDuplicateSelectedNode,
    canMoveSelectedNodeUp,
    canMoveSelectedNodeDown,
    patchSelectedNode,
    selectTreeNode,
    handleCanvasSelectNode,
    handleCanvasDeselectNode,
    handleBreadcrumbSelect,
    handleBreadcrumbHover,
    handleInsertComponent,
    handleInsertComponentPreset,
    handleDeleteSelectedNode,
    handleDuplicateSelectedNode,
    moveSelectedNode,
    handleCanvasInsertComponent,
    handleCanvasMoveSelectedNode,
    canCanvasDropInsideNode,
    subviewScopeStack: subviewScope.scopeStack,
    activeSubviewScope: subviewScope.activeScope,
    enterSubview,
    exitToSubview,
    exitOneSubview: subviewScope.exitOne,
  };
}
