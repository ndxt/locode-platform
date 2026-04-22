import { useCallback, useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from 'react';

export type SelectionSyncMode = 'shell' | 'scenarios';

export interface UseSelectionSyncOptions<TSchema, TTreeNode> {
  mode: SelectionSyncMode;
  schema: TSchema;
  treeNodes: TTreeNode[];
  shellSelectedNodeId: string | undefined;
  scenarioSelectedNodeId: string | undefined;
  setShellSelectedNodeId: (nextNodeId: string | undefined) => void;
  setScenarioSelectedNodeId: Dispatch<SetStateAction<string | undefined>>;
  getNodeByTreeId: (schema: TSchema, treeId: string) => unknown;
  getDefaultSelectedNodeId: (treeNodes: TTreeNode[]) => string | undefined;
  getTreeIdBySchemaNodeId: (schema: TSchema, schemaNodeId: string) => string | undefined;
}

export interface UseSelectionSyncResult {
  selectedNodeId: string | undefined;
  selectTreeNode: (treeNodeId: string) => void;
  selectSchemaNode: (schemaNodeId: string) => void;
  clearSelection: () => void;
}

export function useSelectionSync<TSchema, TTreeNode>(
  options: UseSelectionSyncOptions<TSchema, TTreeNode>,
): UseSelectionSyncResult {
  const {
    mode,
    schema,
    treeNodes,
    shellSelectedNodeId,
    scenarioSelectedNodeId,
    setShellSelectedNodeId,
    setScenarioSelectedNodeId,
    getNodeByTreeId,
    getDefaultSelectedNodeId,
    getTreeIdBySchemaNodeId,
  } = options;
  const explicitlyClearedRef = useRef<Record<SelectionSyncMode, boolean>>({
    shell: false,
    scenarios: false,
  });

  useEffect(() => {
    if (mode === 'shell') {
      const currentSelected = shellSelectedNodeId;
      if (currentSelected && getNodeByTreeId(schema, currentSelected)) {
        explicitlyClearedRef.current.shell = false;
        return;
      }
      if (!currentSelected && explicitlyClearedRef.current.shell) {
        return;
      }

      const nextDefault = getDefaultSelectedNodeId(treeNodes);
      if (nextDefault !== currentSelected) {
        explicitlyClearedRef.current.shell = false;
        setShellSelectedNodeId(nextDefault);
      }
      return;
    }

    setScenarioSelectedNodeId((previousNodeId) => {
      if (previousNodeId && getNodeByTreeId(schema, previousNodeId)) {
        explicitlyClearedRef.current.scenarios = false;
        return previousNodeId;
      }
      if (!previousNodeId && explicitlyClearedRef.current.scenarios) {
        return previousNodeId;
      }
      explicitlyClearedRef.current.scenarios = false;
      return getDefaultSelectedNodeId(treeNodes);
    });
  }, [
    getDefaultSelectedNodeId,
    getNodeByTreeId,
    mode,
    schema,
    setScenarioSelectedNodeId,
    setShellSelectedNodeId,
    shellSelectedNodeId,
    treeNodes,
  ]);

  const selectedNodeId = useMemo(
    () => (mode === 'shell' ? shellSelectedNodeId : scenarioSelectedNodeId),
    [mode, scenarioSelectedNodeId, shellSelectedNodeId],
  );

  const setSelectedNodeId = useCallback(
    (nextNodeId: string | undefined) => {
      if (mode === 'shell') {
        setShellSelectedNodeId(nextNodeId);
        return;
      }
      setScenarioSelectedNodeId(nextNodeId);
    },
    [mode, setScenarioSelectedNodeId, setShellSelectedNodeId],
  );

  const clearSelection = useCallback(() => {
    explicitlyClearedRef.current[mode] = true;
    setSelectedNodeId(undefined);
  }, [mode, setSelectedNodeId]);

  const selectTreeNode = useCallback(
    (treeNodeId: string) => {
      if (!treeNodeId) {
        clearSelection();
        return;
      }
      explicitlyClearedRef.current[mode] = false;
      setSelectedNodeId(treeNodeId);
    },
    [clearSelection, mode, setSelectedNodeId],
  );

  const selectSchemaNode = useCallback(
    (schemaNodeId: string) => {
      const treeNodeId = getTreeIdBySchemaNodeId(schema, schemaNodeId);
      if (!treeNodeId) {
        return;
      }
      selectTreeNode(treeNodeId);
    },
    [getTreeIdBySchemaNodeId, schema, selectTreeNode],
  );

  return {
    selectedNodeId,
    selectTreeNode,
    selectSchemaNode,
    clearSelection,
  };
}
