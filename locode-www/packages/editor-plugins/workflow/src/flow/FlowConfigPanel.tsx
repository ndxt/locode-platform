import { CircleAlert, FileSliders } from 'lucide-react';
import { FlowDeadlineField } from '../components/FlowDeadlineField';
import { Field, SelectField } from '../components/FlowFields';
import type { FlowValidationIssue } from '../types';

interface FlowConfigPanelProps {
  attrs: Record<string, unknown>;
  attrsIssues: FlowValidationIssue[];
  attrsIssueMap: Record<string, string>;
  onAttrsChange: (patch: Record<string, unknown>) => void;
  hasDocument: boolean;
}

const FLOW_LAYOUT_OPTIONS = [
  { value: 'vertical', label: '垂直布局' },
  { value: 'horizontal', label: '水平布局' },
];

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

export function FlowConfigPanel({
  attrs,
  attrsIssues,
  attrsIssueMap,
  onAttrsChange,
  hasDocument,
}: FlowConfigPanelProps) {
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
          onChange={(value) => onAttrsChange({ flowTag: value })}
        />
        <Field
          label="流程描述"
          value={attrs.flowDesc}
          textarea
          onChange={(value) => onAttrsChange({ flowDesc: value })}
        />
      </div>
      <div className="flow-inspector__section">
        <div className="flow-inspector__section-title">时间约束</div>
        <FlowDeadlineField
          values={attrs}
          required={false}
          warningVisibility="always"
          fieldError={(field) => attrsIssueMap[field]}
          onChange={onAttrsChange}
        />
      </div>
      <div className="flow-inspector__section">
        <div className="flow-inspector__section-title">流程布局</div>
        <SelectField
          label="排列方式"
          value={attrs.layoutDirection ?? attrs.stageLayoutDirection ?? 'vertical'}
          options={FLOW_LAYOUT_OPTIONS}
          onChange={(value) => {
            const nextDirection = value || 'vertical';
            onAttrsChange({
              layoutDirection: nextDirection,
              stageLayoutDirection: nextDirection,
            });
          }}
        />
      </div>
    </div>
  );
}
