import React from 'react';
import { FileSliders, Link2, Trash2 } from 'lucide-react';
import type { FlowCanvasEdge, FlowCanvasNode } from '../types';
import { FLOW_NODE_DEFINITION_BY_TYPE } from '../types';

interface FlowConfigPanelProps {
  attrs: Record<string, unknown>;
  selectedNode?: FlowCanvasNode | undefined;
  selectedEdge?: FlowCanvasEdge | undefined;
  readOnly?: boolean | undefined;
  onAttrsChange: (patch: Record<string, unknown>) => void;
  onNodePropertiesChange: (nodeId: string, patch: Record<string, unknown>) => void;
  onEdgePropertiesChange: (edgeId: string, patch: Record<string, unknown>) => void;
  onDeleteSelected: () => void;
}

interface FieldProps {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  textarea?: boolean | undefined;
  onChange: (value: string) => void;
}

function Field({ label, value, disabled, placeholder, textarea, onChange }: FieldProps) {
  const stringValue = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  return (
    <label className="flow-config__field">
      <span>{label}</span>
      {textarea ? (
        <textarea
          value={stringValue}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          value={stringValue}
          disabled={disabled}
          placeholder={placeholder}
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
      <span>{label}</span>
      <select
        value={typeof value === 'string' ? value : ''}
        disabled={disabled}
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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flow-config__section">
      <div className="flow-config__section-title">{title}</div>
      {children}
    </section>
  );
}

export function FlowConfigPanel({
  attrs,
  selectedNode,
  selectedEdge,
  readOnly,
  onAttrsChange,
  onNodePropertiesChange,
  onEdgePropertiesChange,
  onDeleteSelected,
}: FlowConfigPanelProps) {
  const disabled = Boolean(readOnly);
  const hasSelection = Boolean(selectedNode || selectedEdge);

  if (selectedNode) {
    const definition = FLOW_NODE_DEFINITION_BY_TYPE[selectedNode.data.nodeType];
    const properties = selectedNode.data.properties;
    const patchNode = (patch: Record<string, unknown>) => {
      onNodePropertiesChange(selectedNode.id, patch);
    };

    return (
      <aside className="flow-config">
        <div className="flow-config__header">
          <FileSliders size={15} />
          <span>节点属性</span>
          {selectedNode.data.nodeType !== 'start' ? (
            <button
              type="button"
              title="删除节点"
              disabled={disabled}
              className="flow-config__icon-button"
              onClick={onDeleteSelected}
            >
              <Trash2 size={14} />
            </button>
          ) : null}
        </div>
        <Section title={definition.label}>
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
      </aside>
    );
  }

  if (selectedEdge) {
    const properties = selectedEdge.data?.properties ?? {};
    const patchEdge = (patch: Record<string, unknown>) => {
      onEdgePropertiesChange(selectedEdge.id, patch);
    };
    return (
      <aside className="flow-config">
        <div className="flow-config__header">
          <Link2 size={15} />
          <span>流转属性</span>
          <button
            type="button"
            title="删除连线"
            disabled={disabled}
            className="flow-config__icon-button"
            onClick={onDeleteSelected}
          >
            <Trash2 size={14} />
          </button>
        </div>
        <Section title="基本属性">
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
      </aside>
    );
  }

  return (
    <aside className="flow-config">
      <div className="flow-config__header">
        <FileSliders size={15} />
        <span>流程属性</span>
      </div>
      <Section title="基本属性">
        <Field
          label="流程名称"
          value={attrs.flowName}
          disabled={disabled}
          onChange={(value) => onAttrsChange({ flowName: value })}
        />
        <Field
          label="标签"
          value={attrs.flowTag}
          disabled={disabled}
          placeholder="多个标签用逗号分隔"
          onChange={(value) => onAttrsChange({ flowTag: value })}
        />
        <Field
          label="期限设置"
          value={attrs.timeLimit}
          disabled={disabled}
          placeholder="如 3D4H30M"
          onChange={(value) => onAttrsChange({ timeLimit: value })}
        />
        <SelectField
          label="逾期处理"
          value={attrs.expireOpt}
          disabled={disabled}
          options={EXPIRE_OPTIONS}
          onChange={(value) => onAttrsChange({ expireOpt: value })}
        />
        <Field
          label="提前预警"
          value={attrs.warningParam}
          disabled={disabled}
          placeholder="如 1D"
          onChange={(value) => onAttrsChange({ warningParam: value })}
        />
        <Field
          label="流程描述"
          value={attrs.flowDesc}
          disabled={disabled}
          textarea
          onChange={(value) => onAttrsChange({ flowDesc: value })}
        />
      </Section>
      {!hasSelection ? (
        <div className="flow-config__hint">选中节点或连线后可编辑对应属性</div>
      ) : null}
    </aside>
  );
}
