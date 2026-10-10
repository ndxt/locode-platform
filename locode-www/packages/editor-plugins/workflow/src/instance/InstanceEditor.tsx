import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import { Button } from 'antd';
import { FileDown } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearFlowInspectorState,
  publishFlowDocument,
  publishFlowSelection,
  setFlowInspectorState,
  useFlowFocusRequest,
  useFlowProgressRequest,
} from '../flow-store';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import {
  buildInstanceGraphView,
  buildInstanceNodeProgressResult,
  filterNodeProgressRecords,
} from './instance-runtime';
import {
  buildFlowExportFileName,
  buildFlowInstanceExportPayload,
  downloadFlowJsonFile,
} from '../flow-export';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowDocumentSchema,
  FlowInstanceNodeRecord,
  FlowSelection,
} from '../types';
import { InstanceCanvas } from './InstanceCanvas';
import '../styles/flow.css';
import type { InstanceEditorProps } from '../types';

type InstanceSelection = Extract<
  FlowSelection,
  { kind: 'node' } | { kind: 'edge' } | { kind: 'document' }
>;

export function InstanceEditor({
  documentSchema,
  fileId,
  fileName,
  pluginContext,
  renderContext,
  readOnly,
  flowCode,
  flowInstId,
  mode = 'instance',
  activeCanvasTool,
  setActiveCanvasTool,
  onCanvasRuntimeReady,
  documentContext,
}: InstanceEditorProps) {
  const locale = useCurrentLocale();
  const effectiveReadOnly = readOnly ?? true;
  const [nodes, setNodes] = useState<FlowCanvasNode[]>([]);
  const [edges, setEdges] = useState<FlowCanvasEdge[]>([]);
  const [selectedElement, setSelectedElement] = useState<InstanceSelection>({ kind: 'document' });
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
  const exportImageRef = useRef<((fileName: string) => Promise<void>) | null>(null);
  const instanceLoadSignatureRef = useRef<string | undefined>(undefined);
  const setActiveCanvasToolRef = useRef(setActiveCanvasTool);
  setActiveCanvasToolRef.current = setActiveCanvasTool;

  useEffect(() => {
    setActiveCanvasToolRef.current?.('pan');
  }, [fileId, flowInstId]);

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
        setInstanceLoadError(
          workflowText(
            'instanceEditor.loadInstanceGraph.specifyTheWorkflowInstanceIdUsingFlowinstid',
          ),
        );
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
          name: fileName ?? workflowText('instanceEditor.fallbackDoc.name.workflow'),
          type: 'flow',
          attrs: {},
          nodes: [],
          edges: [],
        };
        const view = buildInstanceGraphView(result, fallbackDoc as FlowDocumentSchema);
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
          error instanceof Error && error.message
            ? error.message
            : workflowText('instanceEditor.message.failedToLoadWorkflowInstance');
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

  const getExportFileName = useCallback(
    () =>
      buildFlowExportFileName({
        kind: 'instance',
        flowInstId,
        document: activeDocument ?? undefined,
      }),
    [activeDocument, flowInstId],
  );

  const handleExportFlowJson = useCallback(() => {
    const payload = buildFlowInstanceExportPayload({
      flowInstId,
      document: activeDocument ?? undefined,
      nodes: nodesRef.current,
      edges: edgesRef.current,
    });
    downloadFlowJsonFile(payload, getExportFileName());
  }, [activeDocument, flowInstId, getExportFileName]);

  const handleExportFlowImage = useCallback(async () => {
    if (!exportImageRef.current) {
      throw new Error(
        workflowText('instanceEditor.handleExportFlowImage.theInstanceCanvasIsNotReadyYet'),
      );
    }
    await exportImageRef.current(getExportFileName());
  }, [getExportFileName]);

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
      onExportFlowImage: handleExportFlowImage,
      runtimeNodes: nodes,
      runtimeEdges: edges,
    });
    return () => clearFlowInspectorState(flowStoreKey);
  }, [
    flowStoreKey,
    activeDocument,
    selectedNode,
    selectedEdge,
    effectiveReadOnly,
    flowInstId,
    handleExportFlowImage,
    mode,
    nodes,
    progressPanel,
  ]);

  const handleOpenNodeProgress = useCallback(
    (node: FlowCanvasNode) => {
      const records = node.data.instance?.records ?? instanceProgressRecords.get(node.id) ?? [];
      setProgressPanel({ node, records, loading: false });
      renderContext?.canvasHost.interaction.requestInspectorTab?.('instance.progress', {
        onlyIfActiveTabId: 'flow.props',
      });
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
          const progress = buildInstanceNodeProgressResult(result);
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
            error:
              error instanceof Error && error.message
                ? error.message
                : workflowText(
                    'instanceEditor.handleOpenNodeProgress.error.failedToLoadNodeProgress',
                  ),
          });
        });
    },
    [flowInstId, instanceProgressRecords, pluginContext],
  );

  const handleSelectElement = useCallback(
    (selection: InstanceSelection) => {
      setSelectedElement(selection);
      if (selection.kind === 'document') {
        renderContext?.canvasHost.interaction.requestInspectorTab?.('flow.props');
      }
    },
    [renderContext],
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
      <Button
        className="flow-instance-download-button"
        icon={<FileDown size={14} />}
        disabled={!instanceDocument}
        onClick={handleExportFlowJson}
      >
        {workflowText('instanceEditor.InstanceEditor.downloadInstanceJson')}
      </Button>
      <InstanceCanvas
        key={flowInstId}
        nodes={activeDocument?.attrs.flowInstId === flowInstId?.trim() ? nodes : []}
        edges={activeDocument?.attrs.flowInstId === flowInstId?.trim() ? edges : []}
        selectedElement={selectedElement}
        focusNodeRequest={focusRequest}
        readOnly={effectiveReadOnly}
        initialViewport={activeDocument?.viewport}
        activeCanvasTool={activeCanvasTool}
        onActiveCanvasToolChange={setActiveCanvasTool}
        onCanvasRuntimeReady={onCanvasRuntimeReady}
        onCanvasExportReady={(exportImage) => {
          exportImageRef.current = exportImage;
        }}
        onNodesChange={setNodes}
        onEdgesChange={setEdges}
        onSelectElement={handleSelectElement}
        onNodeProgressOpen={handleOpenNodeProgress}
      />
      <div className="flow-instance-mode-badge">
        {workflowText('instanceEditor.InstanceEditor.workflowInstanceMode')}
      </div>
      {instanceLoadError ? <div className="flow-instance-error">{instanceLoadError}</div> : null}
    </div>
  );
}
