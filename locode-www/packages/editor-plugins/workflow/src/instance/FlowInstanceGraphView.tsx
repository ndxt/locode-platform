import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CanvasRendererDocumentContext,
  CanvasRendererHostRuntime,
  CanvasRendererRenderContext,
  PluginContext,
  WorkbenchViewRenderContext,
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
  FlowInstanceNodeRecord,
} from '../types';
import { InstanceCanvas } from './InstanceCanvas';
import '../styles/flow.css';

interface FlowInstanceGraphViewProps {
  pluginContext: PluginContext;
  tab: WorkbenchViewRenderContext;
}

export function FlowInstanceGraphView({ pluginContext, tab }: FlowInstanceGraphViewProps) {
  const flowCode = useMemo(
    () => (tab.params?.flowCode as string | undefined) ?? '',
    [tab.params],
  );
  const flowInstId = useMemo(
    () => (tab.params?.flowInstId as string | undefined) ?? '',
    [tab.params],
  );
  const fileName = useMemo(
    () => (tab.params?.flowName as string | undefined) ?? tab.fileName ?? '',
    [tab.params, tab.fileName],
  );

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
  const instanceLoadSignatureRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    pluginContextRef.current = pluginContext;
  }, [pluginContext]);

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
        flowInstId: flowInstId.trim(),
        flowCode: flowCode?.trim() || '',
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
            ...(flowCode?.trim() ? { flowCode: flowCode.trim() } : {}),
          },
        );
        if (cancelled) {
          return;
        }
        const fallbackDoc: FlowDocumentSchema = {
          id: flowCode ?? 'flow',
          name: fileName ?? '工作流程',
          type: 'workflow-flow',
          attrs: {},
          nodes: [],
          edges: [],
        };
        const view = buildFlowInstanceGraphView(result, fallbackDoc);
        const nextDocument: FlowDocumentSchema = {
          ...view.document,
          attrs: {
            ...view.document.attrs,
            editorMode: 'instance',
            workflowMode: 'instance',
          },
        };
        setInstanceDocument(nextDocument);
        setNodes(view.nodes);
        setEdges(view.edges);
        publishFlowDocument(nextDocument);
      } catch (error) {
        if (cancelled) return;
        setInstanceLoadError(error instanceof Error ? error.message : '实例图加载失败');
      }
    };
    void loadInstanceGraph();
    return () => {
      cancelled = true;
    };
  }, [flowCode, flowInstId, fileName]);

  useEffect(() => {
    publishFlowDocument(instanceDocument ?? undefined);
  }, [instanceDocument]);

  useEffect(() => {
    return () => {
      clearFlowInspectorState();
    };
  }, []);

  const focusNode = useCallback((node: FlowCanvasNode) => {
    setSelectedElement({ kind: 'node', nodeId: node.id });
    publishFlowSelection({ kind: 'node', nodeId: node.id });
  }, []);

  const focusEdge = useCallback((edge: FlowCanvasEdge) => {
    setSelectedElement({ kind: 'edge', edgeId: edge.id });
    publishFlowSelection({ kind: 'edge', edgeId: edge.id });
  }, []);

  const deselectAll = useCallback(() => {
    setSelectedElement({ kind: 'document' });
    publishFlowSelection({ kind: 'document' });
  }, []);

  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, node: FlowCanvasNode) => {
      focusNode(node);
    },
    [focusNode],
  );

  const handleEdgeClick = useCallback(
    (_event: React.MouseEvent, edge: FlowCanvasEdge) => {
      focusEdge(edge);
    },
    [focusEdge],
  );

  const handlePaneClick = useCallback(() => {
    deselectAll();
  }, [deselectAll]);

  const handleNodeDoubleClick = useCallback(
    (_event: React.MouseEvent, node: FlowCanvasNode) => {
      setProgressPanel({ node, records: [], loading: true });
      void (async () => {
        try {
          const progress = await executeFlowHostCommand(
            pluginContextRef.current,
            FLOW_HOST_COMMAND_IDS.getNodeProgress,
            {
              flowInstId: flowInstId?.trim() ?? '',
              nodeId: node.id,
            },
          );
          const result = buildFlowInstanceNodeProgressResult(
            progress,
            node,
          );
          const filtered = filterNodeProgressRecords(result.records);
          setInstanceProgressRecords((prev) => {
            const next = new Map(prev);
            next.set(node.id, filtered);
            return next;
          });
          setProgressPanel((prev) =>
            prev?.node.id === node.id
              ? { node, records: filtered, loading: false }
              : prev,
          );
        } catch (error) {
          setProgressPanel((prev) =>
            prev?.node.id === node.id
              ? {
                  node,
                  records: prev.records,
                  loading: false,
                  error:
                    error instanceof Error ? error.message : '进度加载失败',
                }
              : prev,
          );
        }
      })();
    },
    [flowInstId],
  );

  const closeProgressPanel = useCallback(() => {
    setProgressPanel(null);
  }, []);

  const handleNodeInstanceReady = useCallback(
    (_runtime: CanvasRendererHostRuntime | null) => {
      // no-op for workbench view
    },
    [],
  );

  const flowUse = useMemo(
    () => ({ nodes, edges, selectedElement }),
    [nodes, edges, selectedElement],
  );

  const progressResult = useMemo(() => {
    if (!progressPanel) return undefined;
    const records = instanceProgressRecords.get(progressPanel.node.id) ?? [];
    return {
      flowInstId: flowInstId ?? '',
      nodeId: progressPanel.node.id,
      records,
    };
  }, [flowInstId, instanceProgressRecords, progressPanel]);

  if (instanceLoadError) {
    return (
      <div className="flow-instance-error" role="alert">
        {instanceLoadError}
      </div>
    );
  }

  return (
    <div className="flow-editor">
      <InstanceCanvas
        nodes={nodes}
        edges={edges}
        readOnly
        selectedElement={selectedElement}
        onNodeClick={handleNodeClick}
        onEdgeClick={handleEdgeClick}
        onPaneClick={handlePaneClick}
        onNodeDoubleClick={handleNodeDoubleClick}
        progressResult={progressResult}
        progressPanel={progressPanel}
        onCloseProgressPanel={closeProgressPanel}
        flowUse={flowUse}
        setFlowUse={() => {}}
        onCanvasRuntimeReady={handleNodeInstanceReady}
        documentContext={undefined}
      />
    </div>
  );
}
