import { useCallback, useState } from 'react';
import { App, Button } from 'antd';
import { CircleAlert, Download, FileSliders } from 'lucide-react';
import { FlowDeadlineField } from '../components/FlowDeadlineField';
import { Field } from '../components/FlowFields';
import type { FlowValidationIssue } from '../types';

interface FlowConfigPanelProps {
  attrs: Record<string, unknown>;
  attrsIssues: FlowValidationIssue[];
  attrsIssueMap: Record<string, string>;
  onAttrsChange: (patch: Record<string, unknown>) => void;
  hasDocument: boolean;
  onExportFlowImage?: (() => Promise<void>) | undefined;
  onExportFlowJson?: (() => void) | undefined;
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

export function FlowConfigPanel({
  attrs,
  attrsIssues,
  attrsIssueMap,
  onAttrsChange,
  hasDocument,
  onExportFlowImage,
  onExportFlowJson,
}: FlowConfigPanelProps) {
  const { message: msgApi } = App.useApp();
  const [exportingImage, setExportingImage] = useState(false);

  const handleExportImage = useCallback(() => {
    if (!onExportFlowImage) {
      msgApi.warning('流程画布尚未准备好');
      return;
    }
    setExportingImage(true);
    onExportFlowImage()
      .then(() => msgApi.success('图片已导出'))
      .catch((err) => msgApi.error(err instanceof Error ? err.message : '导出图片失败'))
      .finally(() => setExportingImage(false));
  }, [msgApi, onExportFlowImage]);

  const handleExportJson = useCallback(() => {
    if (!onExportFlowJson) {
      msgApi.warning('流程数据尚未准备好');
      return;
    }
    try {
      onExportFlowJson();
      msgApi.success('JSON 已导出');
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : '导出 JSON 失败');
    }
  }, [msgApi, onExportFlowJson]);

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
        <div className="flow-inspector__section-title">导出</div>
        <div className="flow-inspector__actions">
          <Button
            size="small"
            icon={<Download size={13} />}
            loading={exportingImage}
            disabled={!onExportFlowImage}
            onClick={handleExportImage}
          >
            导出图片
          </Button>
          <Button
            size="small"
            icon={<Download size={13} />}
            disabled={!onExportFlowJson}
            onClick={handleExportJson}
          >
            导出 JSON
          </Button>
        </div>
      </div>
    </div>
  );
}
