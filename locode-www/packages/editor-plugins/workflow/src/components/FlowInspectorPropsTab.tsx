import React from 'react';
import { type InspectorTabContribution } from '@shenbi/editor-plugin-api';
import { SetterPanel } from '@shenbi/editor-plugin-setter';
import type { SchemaNode } from '@shenbi/schema';
import { FileSliders, Shield } from 'lucide-react';
import { useFlowInspectorState, usePublishedFlowDocument } from '../flow-store';
import { FlowConfigPanel } from './FlowConfigPanel';

const EXPIRE_OPTIONS = [
  { value: 'O', label: '不处理' },
  { value: 'N', label: '仅通知' },
  { value: 'C', label: '强制提交' },
  { value: 'E', label: '终止流程' },
  { value: 'A', label: '调用 API' },
];

interface FieldProps {
  label: string;
  value: unknown;
  placeholder?: string | undefined;
  textarea?: boolean | undefined;
  onChange: (value: string) => void;
}

function Field({ label, value, placeholder, textarea, onChange }: FieldProps) {
  const stringValue = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const [draftValue, setDraftValue] = React.useState(stringValue);
  const isComposingRef = React.useRef(false);
  const lastCommittedValueRef = React.useRef(stringValue);

  React.useEffect(() => {
    if (stringValue !== lastCommittedValueRef.current && !isComposingRef.current) {
      setDraftValue(stringValue);
      lastCommittedValueRef.current = stringValue;
    }
  }, [stringValue]);

  React.useEffect(() => {
    if (isComposingRef.current || draftValue === lastCommittedValueRef.current) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      lastCommittedValueRef.current = draftValue;
      onChange(draftValue);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [draftValue, onChange]);

  const flushDraft = React.useCallback(() => {
    if (draftValue === lastCommittedValueRef.current) {
      return;
    }
    lastCommittedValueRef.current = draftValue;
    onChange(draftValue);
  }, [draftValue, onChange]);

  return (
    <label className="flow-inspector__field">
      <span className="flow-inspector__field-label">{label}</span>
      {textarea ? (
        <textarea
          value={draftValue}
          placeholder={placeholder}
          className="flow-inspector__textarea"
          onBlur={flushDraft}
          onChange={(event) => setDraftValue(event.target.value)}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={(event) => {
            isComposingRef.current = false;
            setDraftValue(event.currentTarget.value);
          }}
        />
      ) : (
        <input
          value={draftValue}
          placeholder={placeholder}
          className="flow-inspector__input"
          onBlur={flushDraft}
          onChange={(event) => setDraftValue(event.target.value)}
          onCompositionStart={() => {
            isComposingRef.current = true;
          }}
          onCompositionEnd={(event) => {
            isComposingRef.current = false;
            setDraftValue(event.currentTarget.value);
          }}
        />
      )}
    </label>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: unknown;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flow-inspector__field">
      <span className="flow-inspector__field-label">{label}</span>
      <select
        value={typeof value === 'string' ? value : ''}
        className="flow-inspector__select"
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function toComponentName(type: string) {
  return `Workflow.${type.slice(0, 1).toUpperCase()}${type.slice(1)}`;
}

function FlowInspectorPropsContent() {
  const inspectorState = useFlowInspectorState();
  const publishedDocument = usePublishedFlowDocument(inspectorState.fileId);
  const document = publishedDocument ?? inspectorState.document;
  const attrs = document?.attrs ?? {};
  const patchAttrs = inspectorState.onAttrsChange;

  if (inspectorState.selectedNode && inspectorState.onNodePropertiesChange) {
    return (
      <FlowConfigPanel
        selectedNode={inspectorState.selectedNode}
        document={document}
        pageOperationOptions={inspectorState.pageOperationOptions}
        unitExpressionOptions={inspectorState.unitExpressionOptions}
        roleTypeOptions={inspectorState.roleTypeOptions}
        listRoleOptionsByType={inspectorState.listRoleOptionsByType}
        listSystemRoleOptions={inspectorState.listSystemRoleOptions}
        readOnly={inspectorState.readOnly}
        onNodePropertiesChange={inspectorState.onNodePropertiesChange}
        onEdgePropertiesChange={inspectorState.onEdgePropertiesChange ?? (() => undefined)}
        variant="inspector"
      />
    );
  }

  if (inspectorState.selectedEdge && inspectorState.onEdgePropertiesChange) {
    return (
      <FlowConfigPanel
        selectedEdge={inspectorState.selectedEdge}
        document={document}
        pageOperationOptions={inspectorState.pageOperationOptions}
        unitExpressionOptions={inspectorState.unitExpressionOptions}
        roleTypeOptions={inspectorState.roleTypeOptions}
        listRoleOptionsByType={inspectorState.listRoleOptionsByType}
        listSystemRoleOptions={inspectorState.listSystemRoleOptions}
        readOnly={inspectorState.readOnly}
        onNodePropertiesChange={inspectorState.onNodePropertiesChange ?? (() => undefined)}
        onEdgePropertiesChange={inspectorState.onEdgePropertiesChange}
        variant="inspector"
      />
    );
  }

  if (!document || !patchAttrs) {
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
        <div className="flow-inspector__section-title">基础属性</div>
        <Field
          label="标签"
          value={attrs.flowTag}
          placeholder="多个标签用逗号分隔"
          onChange={(value) => patchAttrs({ flowTag: value })}
        />
        <Field
          label="流程描述"
          value={attrs.flowDesc}
          textarea
          onChange={(value) => patchAttrs({ flowDesc: value })}
        />
      </div>
      <div className="flow-inspector__section">
        <div className="flow-inspector__section-title">时间约束</div>
        <Field
          label="期限设置"
          value={attrs.timeLimit}
          placeholder="如 3D4H30M"
          onChange={(value) => patchAttrs({ timeLimit: value })}
        />
        <SelectField
          label="逾期处理"
          value={attrs.expireOpt}
          options={EXPIRE_OPTIONS}
          onChange={(value) => patchAttrs({ expireOpt: value })}
        />
        <Field
          label="提前预警"
          value={attrs.warningParam}
          placeholder="如 1D"
          onChange={(value) => patchAttrs({ warningParam: value })}
        />
      </div>
    </div>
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
    render: () => <FlowInspectorPropsContent />,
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
