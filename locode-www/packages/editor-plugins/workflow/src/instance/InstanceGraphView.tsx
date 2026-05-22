import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearFlowInspectorState,
  publishFlowDocument,
  publishFlowSelection,
  setFlowInspectorState,
} from '../flow-store';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import { buildInstanceGraphView } from './instance-runtime';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowDocumentSchema,
  FlowInstanceDetail,
} from '../types';
import { InstanceCanvas } from './InstanceCanvas';
import '../styles/flow.css';
import type { InstanceGraphViewProps, Selection } from '../types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function InstanceGraphView({ pluginContext, tab }: InstanceGraphViewProps) {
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
  const [instanceLoadError, setInstanceLoadError] = useState<string | undefined>();
  const pluginContextRef = useRef(pluginContext);
  const loadGenRef = useRef(0);
  const isStrictModeStableRef = useRef(false);
  const flowStoreKey = instanceDocument?.id ?? flowCode ?? 'flow';

  useEffect(() => {
    pluginContextRef.current = pluginContext;
  }, [pluginContext]);

  // 标记组件已通过 StrictMode 的双重挂载验证，避免开发模式下重复请求
  useEffect(() => {
    return () => {
      isStrictModeStableRef.current = true;
    };
  }, []);

  useEffect(() => {
    if (!isStrictModeStableRef.current) {
      return;
    }
    if (!flowInstId?.trim()) {
      setInstanceLoadError('请通过 flowInstId 指定流程实例代码');
      return;
    }

    const gen = ++loadGenRef.current;
    setInstanceLoadError(undefined);

    const loadInstanceGraph = async () => {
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
          },
        };

        setInstanceDocument(nextDocument);
        setInstanceDetail(detail);
        setNodes(view.nodes);
        setEdges(view.edges);
        publishFlowDocument(flowCode ?? 'flow', nextDocument);
      } catch (error) {
        if (loadGenRef.current !== gen) return;
        setInstanceLoadError(error instanceof Error ? error.message : '实例图加载失败');
      }
    };

    void loadInstanceGraph();
  }, [flowCode, flowInstId, fileName]);

  useEffect(() => {
    if (instanceDocument) {
      publishFlowDocument(flowCode ?? 'flow', instanceDocument);
    }
  }, [flowCode, instanceDocument]);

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
    });
    return () => clearFlowInspectorState(flowStoreKey);
  }, [flowInstId, flowStoreKey, instanceDetail, instanceDocument, selectedEdge, selectedNode]);

  const handleSelectElement = useCallback(
    (selection: Selection) => {
      setSelectedElement(selection);
      if (selection.kind === 'node') {
        tab.requestInspectorTab?.('instance.progress');
      } else if (selection.kind === 'document') {
        tab.requestInspectorTab?.('flow.props');
      }
    },
    [tab],
  );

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
        onSelectElement={handleSelectElement}
        onNodesChange={setNodes}
        onEdgesChange={setEdges}
      />
    </div>
  );
}
