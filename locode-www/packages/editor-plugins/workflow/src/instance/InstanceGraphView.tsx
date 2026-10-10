import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText, WorkflowUiError, workflowErrorText } from '../i18n';
import { Button } from 'antd';
import { FileDown } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearFlowInspectorState,
  publishFlowDocument,
  publishFlowSelection,
  setFlowInspectorState,
  useFlowFocusRequest,
  useFlowProgressRequest,
} from '../flow-store';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import { applyInstanceRuntimeToGraph, buildInstanceGraphView } from './instance-runtime';
import {
  buildFlowExportFileName,
  buildFlowInstanceExportPayload,
  downloadFlowJsonFile,
} from '../flow-export';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowDocumentSchema,
  FlowInstanceGraphResult,
  FlowInstanceDetail,
} from '../types';
import { InstanceCanvas } from './InstanceCanvas';
import '../styles/flow.css';
import type { InstanceGraphViewProps, Selection } from '../types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function InstanceGraphView({ pluginContext, tab }: InstanceGraphViewProps) {
  const locale = useCurrentLocale();
  const flowCode = useMemo(() => (tab.params?.flowCode as string | undefined) ?? '', [tab.params]);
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
  const [selectedElement, setSelectedElement] = useState<Selection>({ kind: 'document' });
  const [instanceDocument, setInstanceDocument] = useState<FlowDocumentSchema | null>(null);
  const [instanceDetail, setInstanceDetail] = useState<FlowInstanceDetail | undefined>();
  const [instanceLoadError, setInstanceLoadError] = useState<Error | undefined>();
  const [instanceRefreshVersion, setInstanceRefreshVersion] = useState(0);
  const pluginContextRef = useRef(pluginContext);
  const nodesRef = useRef<FlowCanvasNode[]>([]);
  const edgesRef = useRef<FlowCanvasEdge[]>([]);
  const exportImageRef = useRef<((fileName: string) => Promise<void>) | null>(null);
  const loadGenRef = useRef(0);
  const lastFocusRequestTokenRef = useRef<number | undefined>(undefined);
  const lastProgressRequestTokenRef = useRef<number | undefined>(undefined);
  const flowStoreKey = tab.fileId || instanceDocument?.id || flowCode || 'flow';

  const applyInstanceGraphResult = useCallback(
    (result: FlowInstanceGraphResult) => {
      const fallbackDoc: FlowDocumentSchema = {
        id: flowCode ?? 'flow',
        name: fileName ?? '工作流程',
        type: 'workflow-flow',
        attrs: {},
        nodes: [],
        edges: [],
      };

      const detail: FlowInstanceDetail | undefined = isRecord(result.flowInst)
        ? result.flowInst
        : undefined;

      const view = buildInstanceGraphView(result, fallbackDoc);

      const nextDocument: FlowDocumentSchema = {
        ...view.document,
        attrs: {
          ...view.document.attrs,
          editorMode: 'instance',
          workflowMode: 'instance',
          flowInstId: flowInstId.trim(),
        },
      };

      setInstanceDocument(nextDocument);
      setInstanceDetail(detail);
      setNodes(view.nodes);
      setEdges(view.edges);
      publishFlowDocument(tab.fileId, nextDocument);
      publishFlowDocument(flowCode || 'flow', nextDocument);
      setInstanceRefreshVersion((version) => version + 1);
    },
    [fileName, flowCode, flowInstId, tab.fileId],
  );

  const loadInstanceGraph = useCallback(async () => {
    if (!flowInstId?.trim()) {
      return;
    }
    const gen = ++loadGenRef.current;
    setInstanceLoadError(undefined);
    try {
      const result = await executeFlowHostCommand(
        pluginContextRef.current,
        FLOW_HOST_COMMAND_IDS.getInstanceGraph,
        {
          flowInstId: flowInstId.trim(),
          ...(flowCode?.trim() ? { flowCode: flowCode.trim() } : {}),
        },
      );

      if (loadGenRef.current !== gen) {
        return;
      }

      applyInstanceGraphResult(result);
    } catch (error) {
      if (loadGenRef.current !== gen) return;
      setInstanceLoadError(
        error instanceof Error ? error : new WorkflowUiError('instanceGraphView.loadFailed'),
      );
    }
  }, [applyInstanceGraphResult, flowCode, flowInstId]);

  const refreshInstanceGraph = useCallback(async () => {
    if (!flowInstId?.trim()) {
      return;
    }
    if (nodesRef.current.length === 0) {
      await loadInstanceGraph();
      return;
    }
    const gen = ++loadGenRef.current;
    setInstanceLoadError(undefined);
    try {
      const result = await executeFlowHostCommand(
        pluginContextRef.current,
        FLOW_HOST_COMMAND_IDS.getInstanceGraph,
        {
          flowInstId: flowInstId.trim(),
          ...(flowCode?.trim() ? { flowCode: flowCode.trim() } : {}),
          runtimeOnly: true,
        },
      );

      if (loadGenRef.current !== gen) {
        return;
      }

      const detail: FlowInstanceDetail | undefined = isRecord(result.flowInst)
        ? result.flowInst
        : undefined;
      const runtimeView = applyInstanceRuntimeToGraph(nodesRef.current, edgesRef.current, result);
      setInstanceDetail(detail);
      setNodes(runtimeView.nodes);
      setEdges(runtimeView.edges);
      setInstanceRefreshVersion((version) => version + 1);
    } catch (error) {
      if (loadGenRef.current !== gen) return;
      setInstanceLoadError(
        error instanceof Error ? error : new WorkflowUiError('instanceGraphView.loadFailed'),
      );
    }
  }, [flowCode, flowInstId, loadInstanceGraph]);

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
    if (!flowInstId?.trim()) {
      setInstanceLoadError(
        new WorkflowUiError(
          'instanceGraphView.InstanceGraphView.specifyTheWorkflowInstanceIdUsingFlowinstid',
        ),
      );
      return;
    }

    void loadInstanceGraph();
    return () => {
      // 实例切换、卸载及 StrictMode 重放时，忽略此前的加载和刷新响应。
      loadGenRef.current += 1;
    };
  }, [flowInstId, loadInstanceGraph]);

  useEffect(() => {
    if (instanceDocument) {
      publishFlowDocument(flowStoreKey, instanceDocument);
      publishFlowDocument(flowCode || 'flow', instanceDocument);
    }
  }, [flowCode, flowStoreKey, instanceDocument]);

  useEffect(() => {
    return () => {
      clearFlowInspectorState();
    };
  }, []);

  useEffect(() => {
    publishFlowSelection(flowStoreKey, selectedElement);
  }, [flowStoreKey, selectedElement]);

  const selectedNode =
    selectedElement.kind === 'node'
      ? nodes.find((node) => node.id === selectedElement.id)
      : undefined;
  const selectedEdge =
    selectedElement.kind === 'edge'
      ? edges.find((edge) => edge.id === selectedElement.id)
      : undefined;
  const hasCurrentGraph = instanceDocument?.attrs.flowInstId === flowInstId.trim();

  const getExportFileName = useCallback(
    () =>
      buildFlowExportFileName({
        kind: 'instance',
        flowInstId,
        instanceDetail,
        document: instanceDocument ?? undefined,
      }),
    [flowInstId, instanceDetail, instanceDocument],
  );

  const handleExportFlowJson = useCallback(() => {
    const payload = buildFlowInstanceExportPayload({
      flowInstId,
      instanceDetail,
      document: instanceDocument ?? undefined,
      nodes,
      edges,
    });
    downloadFlowJsonFile(payload, getExportFileName());
  }, [edges, flowInstId, getExportFileName, instanceDetail, instanceDocument, nodes]);

  useEffect(() => {
    tab.document?.updateContent(
      buildFlowInstanceExportPayload({
        flowInstId,
        instanceDetail,
        document: instanceDocument ?? undefined,
        nodes,
        edges,
      }) as unknown as Record<string, unknown>,
    );
  }, [edges, flowInstId, instanceDetail, instanceDocument, nodes, tab.document]);

  const handleExportFlowImage = useCallback(async () => {
    if (!exportImageRef.current) {
      throw new WorkflowUiError('instanceGraphView.canvasNotReady');
    }
    await exportImageRef.current(getExportFileName());
  }, [getExportFileName]);

  useEffect(() => {
    setFlowInspectorState({
      fileId: flowStoreKey,
      document: instanceDocument ?? undefined,
      selectedNode,
      selectedEdge,
      mode: 'instance',
      flowInstId,
      instanceDetail,
      progressNode: selectedNode,
      progressRecords: selectedNode?.data.instance?.records,
      instanceRefreshVersion,
      onInstanceRefresh: refreshInstanceGraph,
      onExportFlowImage: handleExportFlowImage,
      runtimeNodes: nodes,
      runtimeEdges: edges,
    });
    return () => clearFlowInspectorState(flowStoreKey);
  }, [
    flowInstId,
    flowStoreKey,
    instanceDetail,
    instanceDocument,
    instanceRefreshVersion,
    handleExportFlowImage,
    refreshInstanceGraph,
    nodes,
    selectedEdge,
    selectedNode,
  ]);

  const handleSelectElement = useCallback(
    (selection: Selection) => {
      setSelectedElement(selection);
      if (selection.kind === 'node') {
        tab.requestInspectorTab?.('instance.progress', { onlyIfActiveTabId: 'flow.props' });
      } else if (selection.kind === 'document') {
        tab.requestInspectorTab?.('flow.props');
      }
    },
    [tab],
  );

  const focusRequest = useFlowFocusRequest(flowStoreKey);
  const progressRequest = useFlowProgressRequest(flowStoreKey);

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
      tab.requestInspectorTab?.('instance.progress', { onlyIfActiveTabId: 'flow.props' });
    }
  }, [progressRequest, tab]);

  if (instanceLoadError) {
    return (
      <div className="flow-instance-error" role="alert">
        {workflowErrorText(instanceLoadError, 'instanceGraphView.loadFailed')}
      </div>
    );
  }

  return (
    <div className="flow-editor">
      <Button
        className="flow-instance-download-button"
        icon={<FileDown size={14} />}
        disabled={!instanceDocument}
        onClick={handleExportFlowJson}
      >
        {workflowText('instanceGraphView.InstanceGraphView.downloadInstanceJson')}
      </Button>
      <InstanceCanvas
        key={flowInstId}
        nodes={hasCurrentGraph ? nodes : []}
        edges={hasCurrentGraph ? edges : []}
        readOnly
        selectedElement={selectedElement}
        focusNodeRequest={focusRequest}
        onSelectElement={handleSelectElement}
        onNodesChange={setNodes}
        onEdgesChange={setEdges}
        onCanvasRuntimeReady={tab.onCanvasRuntimeReady}
        onCanvasExportReady={(exportImage) => {
          exportImageRef.current = exportImage;
        }}
      />
    </div>
  );
}
