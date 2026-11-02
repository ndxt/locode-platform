import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import { Trash2 } from 'lucide-react';
import type { FlowPropsPanelProps } from '../types';
import { useFlowInspectorState, usePublishedFlowDocument } from '../flow-store';
import { useFlowValidationIssues } from '../use-flow-validation';
import { formatValidationIssue } from '@shenbi/editor-ui';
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
  const locale = useCurrentLocale();
  const pluginContext = explicitPluginContext ?? context?.environment?.pluginContext;
  const currentFlowId = explicitFlowId ?? context?.file?.id;
  const currentFlowDocumentId = explicitDocumentId ?? context?.document?.schema?.id;
  const inspectorState = useFlowInspectorState();
  const report = useFlowValidationIssues(inspectorState.fileId);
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
  const attrsIssueMap = report.reduce<Record<string, string>>((record, issue) => {
    if (
      issue.target.path.startsWith('/attrs/') &&
      issue.target.fieldKey &&
      !record[issue.target.fieldKey]
    ) {
      record[issue.target.fieldKey] = formatValidationIssue(issue);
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
        <section
          className="flow-multi-selection-panel"
          aria-label={workflowText('flowPropsPanel.FlowPropsPanel.aria-label.selectedNodes')}
        >
          <div className="flow-multi-selection-panel__title">
            {workflowText('selection.nodeCount', { count: inspectorState.selectedNodes.length })}
          </div>
          <div className="flow-multi-selection-panel__meta">
            {workflowText('flowPropsPanel.FlowPropsPanel.dragThemTogetherMoveThemIntoAGroup')}
          </div>
          <button
            type="button"
            className="flow-multi-selection-panel__delete"
            disabled={inspectorState.readOnly || selectedNodeIds.length === 0}
            onClick={() => inspectorState.onSelectedNodesDelete?.(selectedNodeIds)}
          >
            <Trash2 size={14} aria-hidden="true" />
            {workflowText('flowPropsPanel.FlowPropsPanel.deleteSelected')}
          </button>
        </section>
      ) : null}
      {inspectorState.selectedNode ? (
        <FlowRoleOptionsProvider pluginContext={pluginContext} document={document}>
          <FlowNodeConfigPanel
            fileId={inspectorState.fileId}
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
            fileId={inspectorState.fileId}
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
            fileId={inspectorState.fileId}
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
          attrsIssueMap={attrsIssueMap}
          onAttrsChange={patchAttrs ?? noopAttrsChange}
          hasDocument={Boolean(document)}
        />
      ) : null}
    </FlowBusinessOptionsProvider>
  );
}
