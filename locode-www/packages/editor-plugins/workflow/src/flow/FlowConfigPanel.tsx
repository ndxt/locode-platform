import { useEffect, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { CircleAlert, FileSliders } from 'lucide-react';
import { FlowDeadlineField } from '../components/FlowDeadlineField';
import { Field, SelectField } from '../components/FlowFields';
import type { FlowValidationIssue } from '../types';

interface FlowConfigPanelProps {
  pluginContext?: PluginContext | undefined;
  attrs: Record<string, unknown>;
  layoutDirection?: 'vertical' | 'horizontal' | undefined;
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
  layoutDirection,
  pluginContext,
  attrsIssues,
  attrsIssueMap,
  onAttrsChange,
  hasDocument,
}: FlowConfigPanelProps) {
  const [modules, setModules] = useState<Array<{ value: string; label: string }>>([]);
  const [moduleError, setModuleError] = useState('');
  const backend = pluginContext?.backend;
  useEffect(() => {
    let active = true;
    setModules([]);
    setModuleError('');
    if (backend?.request && backend.applicationId) {
      void backend
        .request<unknown>(`/app/module/list/${encodeURIComponent(backend.applicationId)}`)
        .then((payload) => {
          const rows = Array.isArray(payload) ? payload : (payload as { data?: unknown })?.data;
          if (!Array.isArray(rows)) throw new Error('业务模块列表格式不正确');
          if (active)
            setModules(
              rows.map((row) => ({ value: String(row.moduleId), label: String(row.moduleName) })),
            );
        })
        .catch((error: unknown) => {
          if (active) setModuleError(error instanceof Error ? error.message : '业务模块加载失败');
        });
    }
    return () => {
      active = false;
    };
  }, [backend]);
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
        {moduleError && <div role="alert">业务模块加载失败：{moduleError}</div>}
        <SelectField
          label="所属业务模块"
          value={attrs.moduleId}
          options={modules}
          onChange={(value) => onAttrsChange({ moduleId: value })}
        />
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
          label="排列方式（先预览后应用）"
          value={
            layoutDirection ?? attrs.layoutDirection ?? attrs.stageLayoutDirection ?? 'vertical'
          }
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
