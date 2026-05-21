import React from 'react';
import { type InspectorTabContribution, type PluginContext } from '@shenbi/editor-plugin-api';
import { SetterPanel } from '@shenbi/editor-plugin-setter';
import type { SchemaNode } from '@shenbi/schema';
import { Activity, CircleAlert, FileSliders, Shield } from 'lucide-react';
import {
  getFlowInspectorState,
  subscribeFlowStore,
  useFlowInspectorState,
  usePublishedFlowDocument,
} from '../flow-store';
import { Field } from '../components/FlowFields';
import { FlowBusinessOptionsProvider } from '../components/FlowBusinessField';
import { FlowConfigPanel } from './FlowConfigPanel';
import { FlowRoleOptionsProvider } from '../components/FlowRoleField';
import { FlowDeadlineField } from '../components/FlowDeadlineField';
import { FlowNodeProgressPanel } from '../instance/FlowNodeProgressPanel';
import { validateFlowDocumentAttrs, type FlowValidationIssue } from './flow-validation';

const noopAttrsChange = () => undefined;
const noopNodePropertiesChange = () => undefined;
const noopEdgePropertiesChange = () => undefined;

function toComponentName(type: string) {
  return `Workflow.${type.slice(0, 1).toUpperCase()}${type.slice(1)}`;
}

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

function FlowInspectorPropsContent({
  pluginContext,
}: {
  pluginContext?: PluginContext | undefined;
}) {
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

  if (inspectorState.selectedNode) {
    return (
      <FlowRoleOptionsProvider pluginContext={pluginContext} document={document}>
        <FlowConfigPanel
          selectedNode={inspectorState.selectedNode}
          document={document}
          unitExpressionOptions={inspectorState.unitExpressionOptions}
          readOnly={inspectorState.readOnly || !inspectorState.onNodePropertiesChange}
          onNodePropertiesChange={inspectorState.onNodePropertiesChange ?? noopNodePropertiesChange}
          onEdgePropertiesChange={inspectorState.onEdgePropertiesChange ?? (() => undefined)}
          variant="inspector"
        />
      </FlowRoleOptionsProvider>
    );
  }

  if (inspectorState.selectedEdge) {
    return (
      <FlowRoleOptionsProvider pluginContext={pluginContext} document={document}>
        <FlowConfigPanel
          selectedEdge={inspectorState.selectedEdge}
          document={document}
          unitExpressionOptions={inspectorState.unitExpressionOptions}
          readOnly={inspectorState.readOnly || !inspectorState.onEdgePropertiesChange}
          onNodePropertiesChange={inspectorState.onNodePropertiesChange ?? noopNodePropertiesChange}
          onEdgePropertiesChange={inspectorState.onEdgePropertiesChange ?? noopEdgePropertiesChange}
          variant="inspector"
        />
      </FlowRoleOptionsProvider>
    );
  }

  if (!document) {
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
          readOnly={inspectorState.readOnly || !patchAttrs}
          onChange={(value) => (patchAttrs ?? noopAttrsChange)({ flowTag: value })}
        />
        <Field
          label="流程描述"
          value={attrs.flowDesc}
          textarea
          readOnly={inspectorState.readOnly || !patchAttrs}
          onChange={(value) => (patchAttrs ?? noopAttrsChange)({ flowDesc: value })}
        />
      </div>
      <div className="flow-inspector__section">
        <div className="flow-inspector__section-title">时间约束</div>
        <FlowDeadlineField
          values={attrs}
          readOnly={inspectorState.readOnly || !patchAttrs}
          required={false}
          warningVisibility="always"
          fieldError={(field) => attrsIssueMap[field]}
          onChange={patchAttrs ?? noopAttrsChange}
        />
      </div>
    </div>
  );
}

function FlowInspectorProgressContent() {
  const inspectorState = useFlowInspectorState();
  return (
    <FlowNodeProgressPanel
      node={inspectorState.progressNode ?? inspectorState.selectedNode}
      records={inspectorState.progressRecords}
      loading={inspectorState.progressLoading}
      error={inspectorState.progressError}
      flowInstId={inspectorState.flowInstId}
    />
  );
}

function FlowInspectorLogicContent() {
  const inspectorState = useFlowInspectorState();
  const selectedNode = inspectorState.selectedNode;
  const setterNode = React.useMemo<SchemaNode | undefined>(() => {
    if (!selectedNode) {
      return undefined;
    }
    return {
      id: selectedNode.id,
      component: toComponentName(selectedNode.data.nodeType),
      props: {
        ...selectedNode.data.properties,
      } as SchemaNode['props'] & Record<string, unknown>,
    };
  }, [selectedNode]);
  const handlePatchProps = React.useCallback(
    (patch: Record<string, unknown>) => {
      if (!selectedNode || !inspectorState.onNodePropertiesChange) {
        return;
      }
      inspectorState.onNodePropertiesChange(selectedNode.id, patch);
    },
    [inspectorState, selectedNode],
  );

  return (
    <SetterPanel
      activeTab="logic"
      logicPanelMode="props-json-only"
      {...(setterNode ? { selectedNode: setterNode } : {})}
      {...(inspectorState.onNodePropertiesChange ? { onPatchProps: handlePatchProps } : {})}
    />
  );
}

export function createFlowInspectorPropsTab(): InspectorTabContribution {
  return {
    id: 'flow-props',
    label: '属性',
    fileTypes: ['flow'],
    order: 10,
    render: (context) => (
      <FlowBusinessOptionsProvider
        pluginContext={context.environment?.pluginContext}
        currentFlowId={context.file?.id}
        currentFlowDocumentId={context.document?.schema?.id}
      >
        <FlowInspectorPropsContent pluginContext={context.environment?.pluginContext} />
      </FlowBusinessOptionsProvider>
    ),
  };
}

export function createFlowInspectorProgressTab(): InspectorTabContribution {
  return {
    id: 'flow-progress',
    label: '进度',
    icon: Activity,
    fileTypes: ['flow'],
    order: 20,
    shouldRender: () => {
      const mode = getFlowInspectorState().mode;
      return mode === 'instance';
    },
    subscribe: subscribeFlowStore,
    render: () => <FlowInspectorProgressContent />,
  };
}

export function createFlowInspectorLogicTab(): InspectorTabContribution {
  return {
    id: 'flow-logic',
    label: '高级',
    icon: Shield,
    fileTypes: ['flow'],
    order: 30,
    render: () => <FlowInspectorLogicContent />,
  };
}
