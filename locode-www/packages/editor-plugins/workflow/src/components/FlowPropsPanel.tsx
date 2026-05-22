import type { PluginContext } from '@shenbi/editor-plugin-api';
import { CircleAlert, FileSliders } from 'lucide-react';
import { useFlowInspectorState, usePublishedFlowDocument } from '../flow-store';
import { FlowConfigPanel } from '../flow/FlowConfigPanel';
import { validateFlowDocumentAttrs, type FlowValidationIssue } from '../flow-validation';
import { FlowBusinessOptionsProvider } from './FlowBusinessField';
import { FlowDeadlineField } from './FlowDeadlineField';
import { Field } from './FlowFields';
import { FlowRoleOptionsProvider } from './FlowRoleField';

const noopAttrsChange = () => undefined;
const noopNodePropertiesChange = () => undefined;
const noopEdgePropertiesChange = () => undefined;

function InspectorIssueList({ issues }: { issues: FlowValidationIssue[] }) {
  if (issues.length === 0) {
    return null;
  }
  return (
    <div className="flow-config__issues" role="status">
      {issues.map((issue) => (
        <div key={`${issue.field}-${issue.message}`} className="flow-config__issue">
          <CircleAlert size={13} />
          <span>{issue.message}</span>
        </div>
      ))}
    </div>
  );
}

export interface FlowPropsPanelProps {
  pluginContext?: PluginContext | undefined;
  currentFlowId?: string | undefined;
  currentFlowDocumentId?: string | undefined;
}

export function FlowPropsPanel({
  pluginContext,
  currentFlowId,
  currentFlowDocumentId,
}: FlowPropsPanelProps) {
  const inspectorState = useFlowInspectorState();
  const publishedDocument = usePublishedFlowDocument(inspectorState.fileId);
  const document = publishedDocument ?? inspectorState.document;
  const attrs = document?.attrs ?? {};
  const patchAttrs = inspectorState.onAttrsChange;
  const attrsIssues = validateFlowDocumentAttrs(attrs);
  const attrsIssueMap = attrsIssues.reduce<Record<string, string>>((record, issue) => {
    if (!record[issue.field]) {
      record[issue.field] = issue.message;
    }
    return record;
  }, {});

  return (
    <FlowBusinessOptionsProvider
      pluginContext={pluginContext}
      currentFlowId={currentFlowId}
      currentFlowDocumentId={currentFlowDocumentId}
    >
      {inspectorState.selectedNode ? (
        <FlowRoleOptionsProvider pluginContext={pluginContext} document={document}>
          <FlowConfigPanel
            selectedNode={inspectorState.selectedNode}
            document={document}
            unitExpressionOptions={inspectorState.unitExpressionOptions}
            readOnly={inspectorState.readOnly || !inspectorState.onNodePropertiesChange}
            onNodePropertiesChange={
              inspectorState.onNodePropertiesChange ?? noopNodePropertiesChange
            }
            onEdgePropertiesChange={
              inspectorState.onEdgePropertiesChange ?? noopEdgePropertiesChange
            }
            variant="inspector"
          />
        </FlowRoleOptionsProvider>
      ) : null}
      {!inspectorState.selectedNode && inspectorState.selectedEdge ? (
        <FlowRoleOptionsProvider pluginContext={pluginContext} document={document}>
          <FlowConfigPanel
            selectedEdge={inspectorState.selectedEdge}
            document={document}
            unitExpressionOptions={inspectorState.unitExpressionOptions}
            readOnly={inspectorState.readOnly || !inspectorState.onEdgePropertiesChange}
            onNodePropertiesChange={
              inspectorState.onNodePropertiesChange ?? noopNodePropertiesChange
            }
            onEdgePropertiesChange={
              inspectorState.onEdgePropertiesChange ?? noopEdgePropertiesChange
            }
            variant="inspector"
          />
        </FlowRoleOptionsProvider>
      ) : null}
      {!inspectorState.selectedNode && !inspectorState.selectedEdge ? (
        <FlowDocumentPropsPanel
          attrs={attrs}
          attrsIssues={attrsIssues}
          attrsIssueMap={attrsIssueMap}
          readOnly={inspectorState.readOnly || !patchAttrs}
          onAttrsChange={patchAttrs ?? noopAttrsChange}
          hasDocument={Boolean(document)}
        />
      ) : null}
    </FlowBusinessOptionsProvider>
  );
}

function FlowDocumentPropsPanel({
  attrs,
  attrsIssues,
  attrsIssueMap,
  readOnly,
  onAttrsChange,
  hasDocument,
}: {
  attrs: Record<string, unknown>;
  attrsIssues: FlowValidationIssue[];
  attrsIssueMap: Record<string, string>;
  readOnly: boolean;
  onAttrsChange: (patch: Record<string, unknown>) => void;
  hasDocument: boolean;
}) {
  if (!hasDocument) {
    return (
      <div className="flow-inspector">
        <div className="flow-inspector__empty">打开流程文件后显示流程属性。</div>
      </div>
    );
  }

  return (
    <div className="flow-inspector">
      <div className="flow-inspector__header">
        <div className="flow-inspector__icon">
          <FileSliders size={14} color="#fff" />
        </div>
        <div className="flow-inspector__title">
          <span>流程配置</span>
          <small>WORKFLOW.FLOW</small>
        </div>
      </div>
      <div className="flow-inspector__section">
        <InspectorIssueList issues={attrsIssues} />
        <div className="flow-inspector__section-title">基础属性</div>
        <Field
          label="标签"
          value={attrs.flowTag}
          placeholder="多个标签用逗号分隔"
          readOnly={readOnly}
          onChange={(value) => onAttrsChange({ flowTag: value })}
        />
        <Field
          label="流程描述"
          value={attrs.flowDesc}
          textarea
          readOnly={readOnly}
          onChange={(value) => onAttrsChange({ flowDesc: value })}
        />
      </div>
      <div className="flow-inspector__section">
        <div className="flow-inspector__section-title">时间约束</div>
        <FlowDeadlineField
          values={attrs}
          readOnly={readOnly}
          required={false}
          warningVisibility="always"
          fieldError={(field) => attrsIssueMap[field]}
          onChange={onAttrsChange}
        />
      </div>
    </div>
  );
}
