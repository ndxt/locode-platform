import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CanvasRendererDocumentContext,
  CanvasRendererHostRuntime,
  CanvasRendererRenderContext,
  PluginContext,
} from '@shenbi/editor-plugin-api';
import type { CanvasToolMode } from '@shenbi/editor-ui';
import {
  clearFlowInspectorState,
  publishFlowDocument,
  publishFlowSelection,
  setFlowInspectorState,
  useFlowFocusRequest,
  useFlowProgressRequest,
  type FlowSelection,
} from '../flow-store';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import {
  buildFlowInstanceGraphView,
  buildFlowInstanceNodeProgressResult,
  filterNodeProgressRecords,
} from './flow-instance-runtime';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowDocumentSchema,
  FlowEditorMode,
  FlowInstanceNodeRecord,
} from '../types';
import { InstanceCanvas } from './InstanceCanvas';
import '../styles/flow.css';

export interface InstanceEditorProps {
  documentSchema?: FlowDocumentSchema | undefined;
  fileId?: string | undefined;
  fileName?: string | undefined;
  pluginContext?: PluginContext | undefined;
  renderContext?: CanvasRendererRenderContext | undefined;
  readOnly?: boolean | undefined;
  flowCode?: string | undefined;
  flowInstId?: string | undefined;
  mode?: FlowEditorMode | undefined;
  activeCanvasTool?: CanvasToolMode | undefined;
  setActiveCanvasTool?: ((mode: CanvasToolMode) => void) | undefined;
  onCanvasRuntimeReady?: ((runtime: CanvasRendererHostRuntime | null) => void) | undefined;
  documentContext?: CanvasRendererDocumentContext | undefined;
}

export function InstanceEditor({
  documentSchema,
  fileId,
  fileName,
  pluginContext,
  renderContext,
  readOnly,
  flowCode,
  flowInstId,
  mode = 'instance-preview',
  activeCanvasTool,
  setActiveCanvasTool,
  onCanvasRuntimeReady,
  documentContext,
}: InstanceEditorProps) {
  const effectiveReadOnly = readOnly ?? true;
  const [nodes, setNodes] = useState<FlowCanvasNode[]>([]);
  const [edges, setEdges] = useState<FlowCanvasEdge[]>([]);
  const [selectedElement, setSelectedElement] = useState<FlowSelection>({ kind: 'document' });
  const [instanceDocument, setInstanceDocument] = useState<FlowDocumentSchema | null>(null);
  const [instanceProgressRecords, setInstanceProgressRecords] = useState<
    Map<string, FlowInstanceNodeRecord[]>
  >(() => new Map());
  const [instanceLoadError, setInstanceLoadError] = useState<string | undefined>();
  const [progressPanel, setProgressPanel] = useState<{
    node: FlowCanvasNode;
    records: FlowInstanceNodeRecord[];
    loading: boolean;
    error?: string | undefined;
  } | null>(null);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const pluginContextRef = useRef(pluginContext);
  const documentContextRef = useRef(documentContext);
  const instanceLoadSignatureRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    pluginContextRef.current = pluginContext;
  }, [pluginContext]);

  useEffect(() => {
    documentContextRef.current = documentContext;
  }, [documentContext]);

  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);

  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  useEffect(() => {
    let cancelled = false;
    const loadInstanceGraph = async () => {
      if (!flowInstId?.trim()) {
        setInstanceLoadError('请通过 flowInstId 指定流程实例代码');
        instanceLoadSignatureRef.current = undefined;
        return;
      }
      const signature = JSON.stringify({
        fileId,
        flowInstId: flowInstId.trim(),
        flowCode: flowCode?.trim() || documentSchema?.id || '',
      });
      if (instanceLoadSignatureRef.current === signature) {
        return;
      }
      instanceLoadSignatureRef.current = signature;
      try {
        setInstanceLoadError(undefined);
        const result = await executeFlowHostCommand(
          pluginContextRef.current,
          FLOW_HOST_COMMAND_IDS.getInstanceGraph,
          {
            flowInstId: flowInstId.trim(),
            ...(flowCode?.trim()
              ? { flowCode: flowCode.trim() }
              : documentSchema?.id
                ? { flowCode: documentSchema.id }
                : {}),
          },
        );
        if (cancelled) {
          return;
        }
        const fallbackDoc = documentSchema ?? {
          id: fileId ?? 'flow',
          name: fileName ?? '工作流程',
          type: 'flow',
          attrs: {},
          nodes: [],
          edges: [],
        };
        const view = buildFlowInstanceGraphView(result, fallbackDoc as FlowDocumentSchema);
        const nextDocument: FlowDocumentSchema = {
          ...view.document,
          attrs: {
            ...view.document.attrs,
            editorMode: 'instance',
            workflowMode: mode,
            flowInstId: flowInstId.trim(),
          },
        };
        setInstanceDocument(nextDocument);
        setInstanceProgressRecords(view.progressRecordsByNodeId);
        setNodes(view.nodes);
        setEdges(view.edges);
        setSelectedElement({ kind: 'document' });
        publishFlowDocument(fileId ?? nextDocument.id, nextDocument);
        documentContextRef.current?.markDirty(false);
        documentContextRef.current?.reportUndoRedoState({ canUndo: false, canRedo: false });
      } catch (error) {
        if (cancelled) {
          return;
        }
        instanceLoadSignatureRef.current = undefined;
        const message =
          error instanceof Error && error.message ? error.message : '流程实例加载失败';
        setInstanceLoadError(message);
      }
    };
    void loadInstanceGraph();
    return () => {
      cancelled = true;
    };
  }, [documentSchema?.id, fileId, flowCode, flowInstId]);

  useEffect(() => {
    publishFlowSelection(fileId ?? instanceDocument?.id ?? 'flow', selectedElement);
  }, [fileId, instanceDocument?.id, selectedElement]);

  const selectedNode =
    selectedElement.kind === 'node'
      ? nodes.find((node) => node.id === selectedElement.id)
      : undefined;
  const selectedEdge =
    selectedElement.kind === 'edge'
      ? edges.find((edge) => edge.id === selectedElement.id)
      : undefined;
  const flowStoreKey = fileId ?? instanceDocument?.id ?? 'flow';
  const activeDocument = instanceDocument;

  useEffect(() => {
    setFlowInspectorState({
      fileId: flowStoreKey,
      document: activeDocument ?? undefined,
      selectedNode,
      selectedEdge,
      readOnly: effectiveReadOnly,
      mode,
      flowInstId,
      progressNode: progressPanel?.node ?? selectedNode,
      progressRecords: progressPanel?.records ?? selectedNode?.data.instance?.records,
      progressLoading: progressPanel?.loading,
      progressError: progressPanel?.error,
    });
    return () => clearFlowInspectorState(flowStoreKey);
  }, [
    flowStoreKey,
    activeDocument,
    selectedNode,
    selectedEdge,
    effectiveReadOnly,
    flowInstId,
    mode,
    progressPanel,
  ]);

  const handleOpenNodeProgress = useCallback(
    (node: FlowCanvasNode) => {
      const records = node.data.instance?.records ?? instanceProgressRecords.get(node.id) ?? [];
      setProgressPanel({ node, records, loading: false });
      renderContext?.canvasHost.interaction.requestInspectorTab?.('flow-progress');
      const nodeInstId = records[0]?.nodeInstId;
      if (!flowInstId?.trim() || !nodeInstId) {
        return;
      }
      setProgressPanel({ node, records, loading: true });
      void executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.getNodeProgress, {
        flowInstId: flowInstId.trim(),
        nodeId: node.id,
        nodeInstId,
      })
        .then((result) => {
          const progress = buildFlowInstanceNodeProgressResult(result);
          const nextRecords = progress.records.length
            ? filterNodeProgressRecords(progress.records, node.id, nodeInstId)
            : records;
          setProgressPanel({
            node,
            records: nextRecords.length ? nextRecords : records,
            loading: false,
          });
        })
        .catch((error) => {
          setProgressPanel({
            node,
            records,
            loading: false,
            error: error instanceof Error && error.message ? error.message : '节点进度加载失败',
          });
        });
    },
    [flowInstId, instanceProgressRecords, pluginContext],
  );

  const focusRequest = useFlowFocusRequest(flowStoreKey);
  const progressRequest = useFlowProgressRequest(flowStoreKey);
  const lastFocusRequestTokenRef = useRef<number | undefined>(undefined);
  const lastProgressRequestTokenRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!focusRequest || lastFocusRequestTokenRef.current === focusRequest.token) {
      return;
    }
    lastFocusRequestTokenRef.current = focusRequest.token;
    if (nodesRef.current.some((node) => node.id === focusRequest.nodeId)) {
      setSelectedElement({ kind: 'node', id: focusRequest.nodeId });
    }
  }, [focusRequest]);

  useEffect(() => {
    if (!progressRequest || lastProgressRequestTokenRef.current === progressRequest.token) {
      return;
    }
    lastProgressRequestTokenRef.current = progressRequest.token;
    const node = nodesRef.current.find((item) => item.id === progressRequest.nodeId);
    if (node) {
      setSelectedElement({ kind: 'node', id: node.id });
      handleOpenNodeProgress(node);
    }
  }, [handleOpenNodeProgress, progressRequest]);

  return (
    <div className="flow-editor">
      <InstanceCanvas
        nodes={nodes}
        edges={edges}
        selectedElement={selectedElement}
        focusNodeRequest={focusRequest}
        readOnly={effectiveReadOnly}
        initialViewport={activeDocument?.viewport}
        activeCanvasTool={activeCanvasTool}
        onActiveCanvasToolChange={setActiveCanvasTool}
        onCanvasRuntimeReady={onCanvasRuntimeReady}
        onNodesChange={setNodes}
        onEdgesChange={setEdges}
        onSelectElement={setSelectedElement}
        onNodeProgressOpen={handleOpenNodeProgress}
      />
      <div className="flow-instance-mode-badge">流程实例模式</div>
      {instanceLoadError ? <div className="flow-instance-error">{instanceLoadError}</div> : null}
    </div>
  );
}
