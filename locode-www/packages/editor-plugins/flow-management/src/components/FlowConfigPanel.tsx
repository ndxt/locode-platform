import React from 'react';
import {
  Bot,
  Circle,
  GitBranch,
  GitMerge,
  Link2,
  Milestone,
  Play,
  Repeat2,
  Route,
  Split,
  TimerReset,
  UserRoundCheck,
  X,
} from 'lucide-react';
import type { FlowCanvasEdge, FlowCanvasNode, FlowNodeType } from '../types';
import { FLOW_NODE_DEFINITION_BY_TYPE } from '../types';

interface FlowConfigPanelProps {
  selectedNode?: FlowCanvasNode | undefined;
  selectedEdge?: FlowCanvasEdge | undefined;
  readOnly?: boolean | undefined;
  onNodePropertiesChange: (nodeId: string, patch: Record<string, unknown>) => void;
  onEdgePropertiesChange: (edgeId: string, patch: Record<string, unknown>) => void;
  onClose: () => void;
}

interface FieldProps {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  textarea?: boolean | undefined;
  onChange: (value: string) => void;
}

const NODE_ICONS: Record<FlowNodeType, React.ComponentType<{ size?: number; color?: string }>> = {
  start: Play,
  commonly: UserRoundCheck,
  auto: Bot,
  child: Milestone,
  synchro: TimerReset,
  end: Circle,
  branch: GitBranch,
  parallel: Split,
  instance: Repeat2,
  converge: GitMerge,
  youli: Route,
};

const EXPIRE_OPTIONS = [
  { value: 'O', label: '不处理' },
  { value: 'N', label: '仅通知' },
  { value: 'C', label: '强制提交' },
  { value: 'E', label: '终止流程' },
  { value: 'A', label: '调用 API' },
];

const ROLE_TYPE_OPTIONS = [
  { value: 'BJ', label: '办件角色' },
  { value: 'XZ', label: '行政职位' },
  { value: 'GW', label: '岗位角色' },
  { value: 'RO', label: '系统角色' },
  { value: 'SF', label: '已定义表达式' },
  { value: 'EN', label: '权限引擎' },
  { value: 'NO', label: '不设置' },
];

const OPT_RUN_TYPE_OPTIONS = [
  { value: 'A', label: '指定到人' },
  { value: 'B', label: '动态分配' },
];

const AUTO_RUN_TYPE_OPTIONS = [
  { value: 'N', label: '无操作' },
  { value: 'S', label: '脚本 Script' },
  { value: 'M', label: '广播消息' },
  { value: 'C', label: '接口调用' },
];

const SYNC_TYPE_OPTIONS = [
  { value: 'T', label: '根据时间同步' },
  { value: 'M', label: '根据消息同步' },
];

const LIMIT_TYPE_OPTIONS = [
  { value: 'I', label: '未设置' },
  { value: 'N', label: '无期限' },
  { value: 'F', label: '实例固定期限' },
  { value: 'C', label: '节点固定期限' },
];

function Field({ label, value, disabled, placeholder, textarea, onChange }: FieldProps) {
  const stringValue = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  return (
    <label className="flow-config__field">
      <span className="flow-config__field-label">{label}</span>
      {textarea ? (
        <textarea
          value={stringValue}
          disabled={disabled}
          placeholder={placeholder}
          className="flow-config__textarea"
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          value={stringValue}
          disabled={disabled}
          placeholder={placeholder}
          className="flow-config__input"
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </label>
  );
}

function SelectField({
  label,
  value,
  disabled,
  options,
  onChange,
}: {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flow-config__field">
      <span className="flow-config__field-label">{label}</span>
      <select
        value={typeof value === 'string' ? value : ''}
        disabled={disabled}
        className="flow-config__select"
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">未设置</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flow-config__section">
      <div className="flow-config__section-title">{title}</div>
      <div className="flow-config__section-body">{children}</div>
    </section>
  );
}

function toComponentName(type: FlowNodeType) {
  return `Workflow.${type.slice(0, 1).toUpperCase()}${type.slice(1)}`;
}

function ConfigShell({
  title,
  subtitle,
  icon,
  iconColor,
  ariaLabel,
  meta,
  children,
  onClose,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  iconColor: string;
  ariaLabel: string;
  meta: string[];
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <aside className="flow-config" role="dialog" aria-label={ariaLabel}>
      <div className="flow-config__header">
        <div className="flow-config__title-row">
          <div className="flow-config__icon" style={{ backgroundColor: iconColor }}>
            {icon}
          </div>
          <div className="flow-config__title">
            <div className="flow-config__name">{title}</div>
            <div className="flow-config__type">{subtitle}</div>
          </div>
        </div>
        <button type="button" className="flow-config__close" title="关闭" onClick={onClose}>
          <X size={14} />
        </button>
      </div>
      <div className="flow-config__body">
        <div className="flow-config__meta">
          {meta.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </div>
        <div className="flow-config__group-title">契约属性</div>
        {children}
      </div>
    </aside>
  );
}

export function FlowConfigPanel({
  selectedNode,
  selectedEdge,
  readOnly,
  onNodePropertiesChange,
  onEdgePropertiesChange,
  onClose,
}: FlowConfigPanelProps) {
  const disabled = Boolean(readOnly);

  if (selectedNode) {
    const definition = FLOW_NODE_DEFINITION_BY_TYPE[selectedNode.data.nodeType];
    const Icon = NODE_ICONS[selectedNode.data.nodeType];
    const properties = selectedNode.data.properties;
    const title =
      typeof properties.nodeName === 'string' && properties.nodeName.trim()
        ? properties.nodeName.trim()
        : selectedNode.data.label;
    const patchNode = (patch: Record<string, unknown>) => {
      onNodePropertiesChange(selectedNode.id, patch);
    };

    return (
      <ConfigShell
        title={title}
        subtitle={definition.label}
        icon={<Icon size={14} color="#fff" />}
        iconColor={definition.color}
        ariaLabel="节点属性配置"
        meta={[
          '当前节点',
          `组件：${toComponentName(selectedNode.data.nodeType)}`,
          `ID：${selectedNode.id}`,
        ]}
        onClose={onClose}
      >
        <Section title="基础属性">
          <Field
            label="节点名称"
            value={properties.nodeName}
            disabled={disabled}
            onChange={(value) => patchNode({ nodeName: value, label: value || definition.label })}
          />
          <Field
            label="节点代码"
            value={properties.nodeCode}
            disabled={disabled}
            placeholder="留空时运行时生成"
            onChange={(value) => patchNode({ nodeCode: value })}
          />
          <Field
            label="阶段代码"
            value={properties.stageCode}
            disabled={disabled}
            onChange={(value) => patchNode({ stageCode: value })}
          />
          <Field
            label="节点描述"
            value={properties.nodeDesc}
            disabled={disabled}
            textarea
            onChange={(value) => patchNode({ nodeDesc: value })}
          />
        </Section>

        {selectedNode.data.nodeType === 'commonly' ? (
          <Section title="交互操作">
            <SelectField
              label="执行方式"
              value={properties.optRunType}
              disabled={disabled}
              options={OPT_RUN_TYPE_OPTIONS}
              onChange={(value) => patchNode({ optRunType: value })}
            />
            <SelectField
              label="角色类别"
              value={properties.roleType}
              disabled={disabled}
              options={ROLE_TYPE_OPTIONS}
              onChange={(value) => patchNode({ roleType: value })}
            />
            <Field
              label="角色代码"
              value={properties.roleCode}
              disabled={disabled}
              onChange={(value) => patchNode({ roleCode: value })}
            />
            <Field
              label="机构表达式"
              value={properties.unitExp}
              disabled={disabled}
              onChange={(value) => patchNode({ unitExp: value })}
            />
            <Field
              label="权限表达式"
              value={properties.powerExp}
              disabled={disabled}
              onChange={(value) => patchNode({ powerExp: value })}
            />
          </Section>
        ) : null}

        {selectedNode.data.nodeType === 'auto' ? (
          <Section title="自动执行">
            <SelectField
              label="执行类型"
              value={properties.autoRunType}
              disabled={disabled}
              options={AUTO_RUN_TYPE_OPTIONS}
              onChange={(value) => patchNode({ autoRunType: value })}
            />
            <Field
              label="操作代码"
              value={properties.optCode}
              disabled={disabled}
              onChange={(value) => patchNode({ optCode: value })}
            />
            <Field
              label="操作参数"
              value={properties.optParam}
              disabled={disabled}
              textarea
              onChange={(value) => patchNode({ optParam: value })}
            />
          </Section>
        ) : null}

        {selectedNode.data.nodeType === 'synchro' ? (
          <Section title="同步">
            <SelectField
              label="同步类型"
              value={properties.nodeSyncType}
              disabled={disabled}
              options={SYNC_TYPE_OPTIONS}
              onChange={(value) => patchNode({ nodeSyncType: value })}
            />
            <Field
              label="同步参数"
              value={properties.optParam}
              disabled={disabled}
              textarea
              onChange={(value) => patchNode({ optParam: value })}
            />
          </Section>
        ) : null}

        {selectedNode.data.nodeType === 'child' ? (
          <Section title="子流程">
            <Field
              label="子流程代码"
              value={properties.subFlowCode}
              disabled={disabled}
              onChange={(value) => patchNode({ subFlowCode: value })}
            />
          </Section>
        ) : null}

        <Section title="期限">
          <SelectField
            label="期限类别"
            value={properties.limitType}
            disabled={disabled}
            options={LIMIT_TYPE_OPTIONS}
            onChange={(value) => patchNode({ limitType: value })}
          />
          <Field
            label="期限设置"
            value={properties.timeLimit}
            disabled={disabled}
            placeholder="如 3D4H30M"
            onChange={(value) => patchNode({ timeLimit: value })}
          />
          <SelectField
            label="逾期处理"
            value={properties.expireOpt}
            disabled={disabled}
            options={EXPIRE_OPTIONS}
            onChange={(value) => patchNode({ expireOpt: value })}
          />
        </Section>
      </ConfigShell>
    );
  }

  if (selectedEdge) {
    const properties = selectedEdge.data?.properties ?? {};
    const title =
      typeof properties.label === 'string' && properties.label.trim()
        ? properties.label.trim()
        : '流转属性';
    const patchEdge = (patch: Record<string, unknown>) => {
      onEdgePropertiesChange(selectedEdge.id, patch);
    };

    return (
      <ConfigShell
        title={title}
        subtitle="连线"
        icon={<Link2 size={14} color="#fff" />}
        iconColor="#2563eb"
        ariaLabel="流转属性配置"
        meta={[
          '当前连线',
          `ID：${selectedEdge.id}`,
          `源节点：${selectedEdge.source}`,
          `目标节点：${selectedEdge.target}`,
        ]}
        onClose={onClose}
      >
        <Section title="基础属性">
          <Field
            label="流转名称"
            value={properties.label}
            disabled={disabled}
            onChange={(value) => patchEdge({ label: value })}
          />
          <Field
            label="流转条件"
            value={properties.transCondition}
            disabled={disabled}
            textarea
            onChange={(value) => patchEdge({ transCondition: value })}
          />
          <SelectField
            label="期限类别"
            value={properties.limitType}
            disabled={disabled}
            options={LIMIT_TYPE_OPTIONS}
            onChange={(value) => patchEdge({ limitType: value })}
          />
          <Field
            label="期限设置"
            value={properties.timeLimit}
            disabled={disabled}
            onChange={(value) => patchEdge({ timeLimit: value })}
          />
        </Section>
      </ConfigShell>
    );
  }

  return null;
}
