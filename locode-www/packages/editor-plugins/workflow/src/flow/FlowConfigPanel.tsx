import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText, workflowErrorText, WorkflowUiError } from '../i18n';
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
  {
    value: 'vertical',
    get label() {
      return workflowText('flowConfigPanel.FLOW_LAYOUT_OPTIONS.label.verticalLayout');
    },
  },
  {
    value: 'horizontal',
    get label() {
      return workflowText('flowConfigPanel.FLOW_LAYOUT_OPTIONS.label.horizontalLayout');
    },
  },
];

function InspectorIssueList({ issues }: { issues: FlowValidationIssue[] }) {
  const locale = useCurrentLocale();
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
  const locale = useCurrentLocale();
  const [modules, setModules] = useState<Array<{ value: string; label: string }>>([]);
  const [moduleError, setModuleError] = useState<unknown>(null);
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
          if (!Array.isArray(rows))
            throw new WorkflowUiError(
              'flowConfigPanel.FlowConfigPanel.invalidBusinessModuleListFormat',
            );
          if (active)
            setModules(
              rows.map((row) => ({ value: String(row.moduleId), label: String(row.moduleName) })),
            );
        })
        .catch((error: unknown) => {
          if (active) setModuleError(error);
        });
    }
    return () => {
      active = false;
    };
  }, [backend]);
  if (!hasDocument) {
    return (
      <div className="flow-inspector">
        <div className="flow-inspector__empty">
          {workflowText('flowConfigPanel.FlowConfigPanel.openAWorkflowFileToViewItsProperties')}
        </div>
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
          <span>{workflowText('flowConfigPanel.FlowConfigPanel.workflowConfiguration')}</span>
          <small>WORKFLOW.FLOW</small>
        </div>
      </div>
      <div className="flow-inspector__section">
        <InspectorIssueList issues={attrsIssues} />
        {Boolean(moduleError) && (
          <div role="alert">
            {workflowText('flowConfigPanel.FlowConfigPanel.failedToLoadBusinessModules2')}
            {workflowErrorText(
              moduleError,
              'flowConfigPanel.FlowConfigPanel.failedToLoadBusinessModules',
            )}
          </div>
        )}
        <SelectField
          label={workflowText('flowConfigPanel.FlowConfigPanel.label.businessModule')}
          value={attrs.moduleId}
          options={modules}
          onChange={(value) => onAttrsChange({ moduleId: value })}
        />
        <div className="flow-inspector__section-title">
          {workflowText('flowConfigPanel.FlowConfigPanel.basicProperties')}
        </div>
        <Field
          label={workflowText('flowConfigPanel.FlowConfigPanel.label.tags')}
          value={attrs.flowTag}
          placeholder={workflowText(
            'flowConfigPanel.FlowConfigPanel.placeholder.separateMultipleTagsWithCommas',
          )}
          onChange={(value) => onAttrsChange({ flowTag: value })}
        />
        <Field
          label={workflowText('flowConfigPanel.FlowConfigPanel.label.workflowDescription')}
          value={attrs.flowDesc}
          textarea
          onChange={(value) => onAttrsChange({ flowDesc: value })}
        />
      </div>
      <div className="flow-inspector__section">
        <div className="flow-inspector__section-title">
          {workflowText('flowConfigPanel.FlowConfigPanel.timeConstraints')}
        </div>
        <FlowDeadlineField
          values={attrs}
          required={false}
          warningVisibility="always"
          fieldError={(field) => attrsIssueMap[field]}
          onChange={onAttrsChange}
        />
      </div>
      <div className="flow-inspector__section">
        <div className="flow-inspector__section-title">
          {workflowText('flowConfigPanel.FlowConfigPanel.workflowLayout')}
        </div>
        <SelectField
          label={workflowText(
            'flowConfigPanel.FlowConfigPanel.label.arrangementPreviewBeforeApplying',
          )}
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
