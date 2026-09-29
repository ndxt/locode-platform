import { Trash2 } from 'lucide-react';
import type { FlowPropsPanelProps } from '../types';
import { useFlowInspectorState, usePublishedFlowDocument } from '../flow-store';
import { validateFlowDocumentAttrs } from '../flow-validation';
import { FlowConfigPanel } from '../flow/FlowConfigPanel';
import { FlowNodeConfigPanel } from '../flow/FlowNodeConfigPanel';
import { InstanceConfigPanel } from '../instance/InstanceConfigPanel';
import { FlowBusinessOptionsProvider } from './FlowBusinessField';
import { FlowRoleOptionsProvider } from './FlowRoleField';

const noopAttrsChange = () => undefined;
const noopNodePropertiesChange = () => undefined;
const noopEdgePropertiesChange = () => undefined;
const noopStageChange = () => undefined;
const noopStageDelete = () => undefined;

export function FlowPropsPanel({
  context,
  pluginContext: explicitPluginContext,
  currentFlowId: explicitFlowId,
  currentFlowDocumentId: explicitDocumentId,
}: FlowPropsPanelProps) {
  const pluginContext = explicitPluginContext ?? context?.environment?.pluginContext;
  const currentFlowId = explicitFlowId ?? context?.file?.id;
  const currentFlowDocumentId = explicitDocumentId ?? context?.document?.schema?.id;
  const inspectorState = useFlowInspectorState();
  const publishedDocument = usePublishedFlowDocument(inspectorState.fileId);
  const document = publishedDocument ?? inspectorState.document;

  if (inspectorState.mode === 'instance') {
    return <InstanceConfigPanel context={context} />;
  }

  if (inspectorState.mode !== 'definition') {
    return null;
  }

  const attrs = document?.attrs ?? {};
  const patchAttrs = inspectorState.onAttrsChange;
  const attrsIssues = validateFlowDocumentAttrs(attrs);
  const attrsIssueMap = attrsIssues.reduce<Record<string, string>>((record, issue) => {
    if (!record[issue.field]) {
      record[issue.field] = issue.message;
    }
    return record;
  }, {});
  const selectedNodeIds = inspectorState.selectedNodes?.map((node) => node.id) ?? [];

  return (
    <FlowBusinessOptionsProvider
      pluginContext={pluginContext}
      currentFlowId={currentFlowId}
      currentFlowDocumentId={currentFlowDocumentId}
    >
      {inspectorState.selectedNodes?.length ? (
        <section className="flow-multi-selection-panel" aria-label="多选节点">
          <div className="flow-multi-selection-panel__title">
            已选 {inspectorState.selectedNodes.length} 个节点
          </div>
          <div className="flow-multi-selection-panel__meta">
            可整体拖动、放入分组，或按 Delete / Backspace 删除。
          </div>
          <button
            type="button"
            className="flow-multi-selection-panel__delete"
            disabled={inspectorState.readOnly || selectedNodeIds.length === 0}
            onClick={() => inspectorState.onSelectedNodesDelete?.(selectedNodeIds)}
          >
            <Trash2 size={14} aria-hidden="true" />
            删除所选
          </button>
        </section>
      ) : null}
      {inspectorState.selectedNode ? (
        <FlowRoleOptionsProvider pluginContext={pluginContext} document={document}>
          <FlowNodeConfigPanel
            selectedNode={inspectorState.selectedNode}
            document={document}
            unitExpressionOptions={inspectorState.unitExpressionOptions}
            readOnly={inspectorState.readOnly}
            onNodePropertiesChange={
              inspectorState.onNodePropertiesChange ?? noopNodePropertiesChange
            }
            onEdgePropertiesChange={
              inspectorState.onEdgePropertiesChange ?? noopEdgePropertiesChange
            }
            onStageChange={inspectorState.onStageChange ?? noopStageChange}
            onStageDelete={inspectorState.onStageDelete ?? noopStageDelete}
            onBranchRouteAdd={inspectorState.onBranchRouteAdd}
            onBranchRouteRemove={inspectorState.onBranchRouteRemove}
            variant="inspector"
          />
        </FlowRoleOptionsProvider>
      ) : null}
      {inspectorState.selectedEdge ? (
        <FlowRoleOptionsProvider pluginContext={pluginContext} document={document}>
          <FlowNodeConfigPanel
            selectedEdge={inspectorState.selectedEdge}
            document={document}
            unitExpressionOptions={inspectorState.unitExpressionOptions}
            readOnly={inspectorState.readOnly}
            onNodePropertiesChange={
              inspectorState.onNodePropertiesChange ?? noopNodePropertiesChange
            }
            onEdgePropertiesChange={
              inspectorState.onEdgePropertiesChange ?? noopEdgePropertiesChange
            }
            onStageChange={inspectorState.onStageChange ?? noopStageChange}
            onStageDelete={inspectorState.onStageDelete ?? noopStageDelete}
            onBranchRouteAdd={inspectorState.onBranchRouteAdd}
            onBranchRouteRemove={inspectorState.onBranchRouteRemove}
            variant="inspector"
          />
        </FlowRoleOptionsProvider>
      ) : null}
      {inspectorState.selectedStage ? (
        <FlowRoleOptionsProvider pluginContext={pluginContext} document={document}>
          <FlowNodeConfigPanel
            selectedStage={inspectorState.selectedStage}
            document={document}
            unitExpressionOptions={inspectorState.unitExpressionOptions}
            readOnly={inspectorState.readOnly}
            onNodePropertiesChange={
              inspectorState.onNodePropertiesChange ?? noopNodePropertiesChange
            }
            onEdgePropertiesChange={
              inspectorState.onEdgePropertiesChange ?? noopEdgePropertiesChange
            }
            onStageChange={inspectorState.onStageChange ?? noopStageChange}
            onStageDelete={inspectorState.onStageDelete ?? noopStageDelete}
            onBranchRouteAdd={inspectorState.onBranchRouteAdd}
            onBranchRouteRemove={inspectorState.onBranchRouteRemove}
            variant="inspector"
          />
        </FlowRoleOptionsProvider>
      ) : null}
      {!inspectorState.selectedNode &&
      !inspectorState.selectedNodes?.length &&
      !inspectorState.selectedEdge &&
      !inspectorState.selectedStage ? (
        <FlowConfigPanel
          pluginContext={pluginContext}
          attrs={attrs}
          layoutDirection={inspectorState.document?.layout?.direction}
          attrsIssues={attrsIssues}
          attrsIssueMap={attrsIssueMap}
          onAttrsChange={patchAttrs ?? noopAttrsChange}
          hasDocument={Boolean(document)}
        />
      ) : null}
    </FlowBusinessOptionsProvider>
  );
}
