import React from 'react';
import { Button, Dropdown, Input } from 'antd';
import type { MenuProps } from 'antd';
import {
  Bot,
  ChevronDown,
  Circle,
  CircleAlert,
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
import { validateFlowNodeProperties, type FlowValidationIssue } from '../flow-validation';
import type { FlowCanvasEdge, FlowCanvasNode, FlowDocumentSchema, FlowNodeType } from '../types';
import { FLOW_NODE_DEFINITION_BY_TYPE } from '../types';
import { FlowRoleCodeField } from './FlowRoleCodeField';

interface FlowConfigPanelProps {
  selectedNode?: FlowCanvasNode | undefined;
  selectedEdge?: FlowCanvasEdge | undefined;
  document?: FlowDocumentSchema | undefined;
  pageOperationOptions?: Array<{ value: string; label: string }> | undefined;
  unitExpressionOptions?: Array<{ value: string; label: string }> | undefined;
  roleTypeOptions?: Array<{ value: string; label: string }> | undefined;
  listRoleOptionsByType?: ((roleType: string) => Promise<Array<{ value: string; label: string }>>) | undefined;
  listSystemRoleOptions?: (() => Promise<Array<{ value: string; label: string }>>) | undefined;
  readOnly?: boolean | undefined;
  onNodePropertiesChange: (nodeId: string, patch: Record<string, unknown>) => void;
  onEdgePropertiesChange: (edgeId: string, patch: Record<string, unknown>) => void;
  onClose?: (() => void) | undefined;
  variant?: 'floating' | 'inspector' | undefined;
}

interface FieldProps {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  textarea?: boolean | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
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
  { value: 'A', label: '调用API' },
];

const OPT_RUN_TYPE_OPTIONS = [
  { value: 'A', label: '指定到人' },
  { value: 'B', label: '动态分配' },
];

const AUTO_RUN_TYPE_OPTIONS = [
  { value: 'N', label: '无操作' },
  { value: 'S', label: '脚本Script' },
  { value: 'M', label: '广播消息' },
  { value: 'C', label: '接口调用' },
];

const SYNC_TYPE_OPTIONS = [
  { value: 'T', label: '根据时间同步' },
  { value: 'M', label: '根据消息同步' },
];

const LIMIT_TYPE_OPTIONS = [
  { value: 'N', label: '无期限' },
  { value: 'F', label: '实例固定期限' },
  { value: 'C', label: '节点固定期限' },
];

const LINK_LIMIT_TYPE_OPTIONS = [
  { value: 'I', label: '忽略' },
  { value: 'N', label: '无期限' },
  { value: 'F', label: '实例固定期限' },
  { value: 'C', label: '节点固定期限' },
];

const INHERIT_TYPE_OPTIONS = [
  { value: '0', label: '不继承' },
  { value: '1', label: '继承前一节点' },
  { value: '2', label: '继承指定节点' },
];

const NOTICE_TYPE_OPTIONS = [
  { value: 'N', label: '无' },
  { value: 'D', label: '默认通知方式' },
];

const CAN_IGNORE_OPTIONS = [
  { value: 'T', label: '可以' },
  { value: 'F', label: '不可以' },
];

const CONVERGE_TYPE_OPTIONS = [
  { value: 'A', label: '全部完成' },
  { value: 'R', label: '至少完成 X 条路径' },
  { value: 'L', label: '最多有 X 条路径没有完成' },
  { value: 'V', label: '完成比率达到 X' },
];

const MULTI_INST_TYPE_OPTIONS = [
  { value: 'D', label: '按照机构' },
  { value: 'U', label: '按照人员' },
  { value: 'V', label: '按照变量' },
];

function Field({ label, value, disabled, placeholder, textarea, required, error, onChange }: FieldProps) {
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
    if (disabled || isComposingRef.current || draftValue === lastCommittedValueRef.current) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      lastCommittedValueRef.current = draftValue;
      onChange(draftValue);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [disabled, draftValue, onChange]);

  const flushDraft = React.useCallback(() => {
    if (draftValue === lastCommittedValueRef.current) {
      return;
    }
    lastCommittedValueRef.current = draftValue;
    onChange(draftValue);
  }, [draftValue, onChange]);

  const controlClassName = `${textarea ? 'flow-config__textarea' : 'flow-config__input'}${error ? ' flow-config__control--invalid' : ''
    }`;
  return (
    <label className="flow-config__field">
      <span className="flow-config__field-label">
        {label}
        {required ? <span className="flow-config__field-required">*</span> : null}
      </span>
      {textarea ? (
        <textarea
          value={draftValue}
          disabled={disabled}
          placeholder={placeholder}
          className={controlClassName}
          aria-invalid={Boolean(error)}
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
          disabled={disabled}
          placeholder={placeholder}
          className={controlClassName}
          aria-invalid={Boolean(error)}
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
      {error ? <span className="flow-config__field-error">{error}</span> : null}
    </label>
  );
}

function SelectField({
  label,
  value,
  disabled,
  options,
  error,
  required,
  onChange,
}: {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  options: Array<{ value: string; label: string }>;
  error?: string | undefined;
  required?: boolean | undefined;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flow-config__field">
      <span className="flow-config__field-label">
        {label}
        {required ? <span className="flow-config__field-required">*</span> : null}
      </span>
      <select
        value={typeof value === 'string' ? value : ''}
        disabled={disabled}
        className={`flow-config__select${error ? ' flow-config__control--invalid' : ''}`}
        aria-invalid={Boolean(error)}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error ? <span className="flow-config__field-error">{error}</span> : null}
    </label>
  );
}

function SuggestField({
  label,
  value,
  disabled,
  placeholder,
  options,
  error,
  required,
  onChange,
}: {
  label: string;
  value: unknown;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  options: Array<{ value: string; label: string }>;
  error?: string | undefined;
  required?: boolean | undefined;
  onChange: (value: string) => void;
}) {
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
    if (disabled || isComposingRef.current || draftValue === lastCommittedValueRef.current) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      lastCommittedValueRef.current = draftValue;
      onChange(draftValue);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [disabled, draftValue, onChange]);

  const flushDraft = React.useCallback(() => {
    if (draftValue === lastCommittedValueRef.current) {
      return;
    }
    lastCommittedValueRef.current = draftValue;
    onChange(draftValue);
  }, [draftValue, onChange]);

  const menuItems = React.useMemo<NonNullable<MenuProps['items']>>(
    () =>
      options.map((option) => ({
        key: option.value,
        label: option.label,
      })),
    [options],
  );

  const handleMenuClick = React.useCallback<NonNullable<MenuProps['onClick']>>(
    ({ key }) => {
      const nextValue = String(key);
      setDraftValue(nextValue);
      lastCommittedValueRef.current = nextValue;
      onChange(nextValue);
    },
    [onChange],
  );

  return (
    <label className="flow-config__field">
      <span className="flow-config__field-label">
        {label}
        {required ? <span className="flow-config__field-required">*</span> : null}
      </span>
      <div className="flow-config__suggest">
        <Input
          value={draftValue}
          disabled={Boolean(disabled)}
          placeholder={placeholder}
          {...(error ? { status: 'error' as const } : {})}
          className={`flow-config__suggest-input${error ? ' flow-config__control--invalid' : ''}`}
          aria-invalid={Boolean(error)}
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
        <Dropdown
          menu={{ items: menuItems, onClick: handleMenuClick }}
          trigger={['click']}
          disabled={disabled || menuItems.length === 0}
          classNames={{ root: 'flow-config__suggest-dropdown' }}
        >
          <Button
            type="default"
            disabled={Boolean(disabled)}
            className={`flow-config__suggest-trigger${error ? ' flow-config__control--invalid' : ''}`}
            aria-label="选择内置机构表达式"
            icon={<ChevronDown size={14} />}
          />
        </Dropdown>
      </div>
      {error ? <span className="flow-config__field-error">{error}</span> : null}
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

function IssueList({ issues }: { issues: FlowValidationIssue[] }) {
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

function buildIssueMap(issues: FlowValidationIssue[]): Record<string, string> {
  return issues.reduce<Record<string, string>>((record, issue) => {
    if (!record[issue.field]) {
      record[issue.field] = issue.message;
    }
    return record;
  }, {});
}

function toComponentName(type: FlowNodeType) {
  return `Workflow.${type.slice(0, 1).toUpperCase()}${type.slice(1)}`;
}

function buildFlowStageOptions(document: FlowDocumentSchema | undefined) {
  const stages = Array.isArray(document?.stages) ? document.stages : [];
  const options = stages
    .map((stage) => {
      const value = typeof stage.stageCode === 'string' ? stage.stageCode.trim() : '';
      if (!value) {
        return null;
      }

      const stageName = typeof stage.stageName === 'string' ? stage.stageName.trim() : '';

      return {
        value,
        label: stageName ? `${stageName} (${value})` : value,
      };
    })
    .filter((option): option is { value: string; label: string } => option !== null);

  return [{ value: '', label: '请选择阶段' }, ...options];
}


function buildRoleTypeOptions(
  options: Array<{ value: string; label: string }> | undefined,
  currentValue: unknown,
) {
  const normalizedOptions = Array.isArray(options) ? options.filter((option) => option.value) : [];
  const current = typeof currentValue === 'string' ? currentValue.trim() : '';
  const merged = new Map(normalizedOptions.map((option) => [option.value, option]));
  if (current && !merged.has(current)) {
    merged.set(current, { value: current, label: current });
  }
  return Array.from(merged.values());
}

function buildPageOperationOptions(
  options: Array<{ value: string; label: string }> | undefined,
  currentValue: unknown,
) {
  const normalizedOptions = Array.isArray(options) ? options.filter((option) => option.value) : [];
  const current = typeof currentValue === 'string' ? currentValue.trim() : '';
  const defaultOption = { value: '', label: '\u8bf7\u9009\u62e9\u9875\u9762' };

  if (!current || normalizedOptions.some((option) => option.value === current)) {
    return [defaultOption, ...normalizedOptions];
  }

  return [defaultOption, { value: current, label: current }, ...normalizedOptions];
}

function getFlowNodeMetaLabel(
  document: FlowDocumentSchema | undefined,
  nodeId: string | undefined,
): string {
  if (!nodeId) {
    return '-';
  }
  const node = document?.nodes.find((item) => item.id === nodeId);
  const nodeName = node?.properties.nodeName;
  const label = typeof nodeName === 'string' && nodeName.trim() ? nodeName.trim() : (node ? FLOW_NODE_DEFINITION_BY_TYPE[node.type].label : undefined);
  return label ? `${label}\uFF08${nodeId}\uFF09` : nodeId;
}
function ConfigShell({
  title,
  subtitle,
  icon,
  iconColor,
  ariaLabel,
  meta,
  issues = [],
  children,
  onClose,
  variant,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  iconColor: string;
  ariaLabel: string;
  meta: string[];
  issues?: FlowValidationIssue[] | undefined;
  children: React.ReactNode;
  onClose?: (() => void) | undefined;
  variant: 'floating' | 'inspector';
}) {
  return (
    <aside className={`flow-config flow-config--${variant}`} role="dialog" aria-label={ariaLabel}>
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
        {onClose ? (
          <button type="button" className="flow-config__close" title="关闭" onClick={onClose}>
            <X size={14} />
          </button>
        ) : null}
      </div>
      <div className="flow-config__body">
        <div className="flow-config__meta">
          {meta.map((line, index) => {
            const l = line.split(':')
            return (
              <div key={index}>
                <label>{l[0]}：</label>
                <span>{l[1]}</span>
              </div>
            )
          })}
        </div>
        <IssueList issues={issues} />
        {children}
      </div>
    </aside>
  );
}

export function FlowConfigPanel({
  selectedNode,
  selectedEdge,
  document,
  pageOperationOptions,
  unitExpressionOptions,
  roleTypeOptions,
  listRoleOptionsByType,
  listSystemRoleOptions,
  readOnly,
  onNodePropertiesChange,
  onEdgePropertiesChange,
  onClose,
  variant = 'floating',
}: FlowConfigPanelProps) {
  const disabled = Boolean(readOnly);

  if (selectedNode) {
    const nodeType = selectedNode.data.nodeType;
    const definition = FLOW_NODE_DEFINITION_BY_TYPE[nodeType];
    const Icon = NODE_ICONS[nodeType];
    const properties = selectedNode.data.properties;
    const issues = validateFlowNodeProperties(nodeType, properties);
    const flowStageOptions = buildFlowStageOptions(document);
    const pageOptions = buildPageOperationOptions(pageOperationOptions, properties.optCode);
    const unitExpOptions = unitExpressionOptions ?? [];
    const resolvedRoleTypeOptions = buildRoleTypeOptions(roleTypeOptions, properties.roleType);
    const issueMap = buildIssueMap(issues);
    const fieldError = (field: string) => issueMap[field];
    const title =
      typeof properties.nodeName === 'string' && properties.nodeName.trim()
        ? properties.nodeName.trim()
        : selectedNode.data.label;
    const patchNode = (patch: Record<string, unknown>) => {
      onNodePropertiesChange(selectedNode.id, patch);
    };
    const roleType = typeof properties.roleType === 'string' ? properties.roleType : '';
    const autoRunType = typeof properties.autoRunType === 'string' ? properties.autoRunType : '';
    const expireOpt = typeof properties.expireOpt === 'string' ? properties.expireOpt : '';
    const inheritType = typeof properties.inheritType === 'string' ? properties.inheritType : '';
    const convergeType = typeof properties.convergeType === 'string' ? properties.convergeType : '';
    const multiInstType =
      typeof properties.multiInstType === 'string' ? properties.multiInstType : '';
    const hasNodeRuntimeConfig = ['commonly', 'child'].includes(nodeType);
    const shouldShowMessageNotice = ['commonly', 'auto', 'child'].includes(nodeType);

    return (
      <ConfigShell
        title={title}
        subtitle={definition.label}
        icon={<Icon size={14} color="#fff" />}
        iconColor={definition.color}
        ariaLabel="节点属性配置"
        meta={[`当前节点:${toComponentName(nodeType)}`, `ID:${selectedNode.id}`]}
        issues={issues}
        variant={variant}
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
            label="节点描述"
            value={properties.nodeDesc}
            disabled={disabled}
            textarea
            onChange={(value) => patchNode({ nodeDesc: value })}
          />
        </Section>

        {nodeType === 'commonly' ? (
          <Section title="业务设置">
            <SelectField
              label="业务操作"
              value={properties.optCode}
              disabled={disabled}
              options={pageOptions}
              error={fieldError('optCode')}
              onChange={(value) => patchNode({ optCode: value })}
            />
            <Field
              label="操作参数"
              value={properties.optParam}
              disabled={disabled}
              textarea
              onChange={(value) => patchNode({ optParam: value })}
            />
            <SuggestField
              label="所属机构"
              value={properties.unitExp}
              disabled={disabled}
              options={unitExpOptions}
              placeholder="输入或选择表达式"
              onChange={(value) => patchNode({ unitExp: value })}
            />
            <SelectField
              label="分配方式"
              value={properties.optRunType}
              disabled={disabled}
              options={OPT_RUN_TYPE_OPTIONS}
              required
              error={fieldError('optRunType')}
              onChange={(value) => patchNode({ optRunType: value })}
            />
            <SelectField
              label="角色类别"
              value={properties.roleType}
              disabled={disabled}
              options={resolvedRoleTypeOptions}
              required
              error={fieldError('roleType')}
              onChange={(value) => patchNode({ roleType: value, roleCode: '', powerExp: '' })}
            />
            <FlowRoleCodeField
              document={document}
              roleType={roleType}
              roleCode={properties.roleCode}
              powerExp={properties.powerExp}
              roleTypeOptions={resolvedRoleTypeOptions}
              disabled={disabled}
              roleCodeRequired
              powerExpRequired
              roleCodeError={fieldError('roleCode')}
              powerExpError={fieldError('powerExp')}
              listRoleOptionsByType={listRoleOptionsByType}
              listSystemRoleOptions={listSystemRoleOptions}
              onRoleCodeChange={(value) => patchNode({ roleCode: value })}
              onPowerExpChange={(value) => patchNode({ powerExp: value })}
            />
            <SelectField
              label="流程阶段"
              value={properties.stageCode}
              disabled={disabled}
              options={flowStageOptions}
              onChange={(value) => patchNode({ stageCode: value })}
            />
          </Section>
        ) : null}

        {nodeType === 'auto' ? (
          <Section title="业务设置">
            <SelectField
              label="运行方式"
              value={properties.autoRunType}
              disabled={disabled}
              options={AUTO_RUN_TYPE_OPTIONS}
              required
              error={fieldError('autoRunType')}
              onChange={(value) => patchNode({ autoRunType: value })}
            />
            {autoRunType === 'S' ? (
              <Field
                label="脚本"
                value={properties.optParam}
                disabled={disabled}
                textarea
                required
                error={fieldError('optParam')}
                onChange={(value) => patchNode({ optParam: value })}
              />
            ) : null}
            {autoRunType === 'M' ? (
              <Field
                label="消息代码"
                value={properties.messageCode}
                disabled={disabled}
                required
                error={fieldError('messageCode')}
                onChange={(value) => patchNode({ messageCode: value })}
              />
            ) : null}
            {autoRunType === 'C' ? (
              <Field
                label="业务操作"
                value={properties.optCode}
                disabled={disabled}
                required
                error={fieldError('optCode')}
                onChange={(value) => patchNode({ optCode: value })}
              />
            ) : null}
            {autoRunType === 'B' ? (
              <Field
                label="业务 Bean"
                value={properties.optBean}
                disabled={disabled}
                required
                error={fieldError('optBean')}
                onChange={(value) => patchNode({ optBean: value })}
              />
            ) : null}
            {autoRunType !== 'N' && autoRunType !== 'S' ? (
              <Field
                label="操作参数"
                value={properties.optParam}
                disabled={disabled}
                textarea
                onChange={(value) => patchNode({ optParam: value })}
              />
            ) : null}
            <SelectField
              label="流程阶段"
              value={properties.stageCode}
              disabled={disabled}
              options={flowStageOptions}
              onChange={(value) => patchNode({ stageCode: value })}
            />
          </Section>
        ) : null}

        {nodeType === 'synchro' ? (
          <Section title="业务设置">
            <SelectField
              label="同步方式"
              value={properties.nodeSyncType}
              disabled={disabled}
              options={SYNC_TYPE_OPTIONS}
              required
              error={fieldError('nodeSyncType')}
              onChange={(value) => patchNode({ nodeSyncType: value })}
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

        {nodeType === 'child' ? (
          <Section title="业务设置">
            <Field
              label="子流程"
              value={properties.subFlowCode}
              disabled={disabled}
              required
              error={fieldError('subFlowCode')}
              onChange={(value) => patchNode({ subFlowCode: value })}
            />
            <Field
              label="操作参数"
              value={properties.optParam}
              disabled={disabled}
              textarea
              onChange={(value) => patchNode({ optParam: value })}
            />
            <SelectField
              label="流程阶段"
              value={properties.stageCode}
              disabled={disabled}
              options={flowStageOptions}
              onChange={(value) => patchNode({ stageCode: value })}
            />
          </Section>
        ) : null}

        {['converge', 'instance'].includes(nodeType) ? (
          <Section title="业务设置">
            {nodeType === 'converge' ? (
              <>
                <SelectField
                  label="汇聚条件"
                  value={properties.convergeType}
                  disabled={disabled}
                  options={CONVERGE_TYPE_OPTIONS}
                  onChange={(value) => patchNode({ convergeType: value })}
                />
                {convergeType && convergeType !== 'A' ? (
                  <Field
                    label="汇聚参数 X"
                    value={properties.convergeParam}
                    disabled={disabled}
                    required
                    error={fieldError('convergeParam')}
                    onChange={(value) => patchNode({ convergeParam: value })}
                  />
                ) : null}
              </>
            ) : null}
            {nodeType === 'instance' ? (
              <>
                <SelectField
                  label="多实例类别"
                  value={properties.multiInstType}
                  disabled={disabled}
                  options={MULTI_INST_TYPE_OPTIONS}
                  required
                  error={fieldError('multiInstType')}
                  onChange={(value) => patchNode({ multiInstType: value })}
                />
                {multiInstType === 'D' || multiInstType === 'U' ? (
                  <SuggestField
                    label="所属机构"
                    value={properties.unitExp}
                    disabled={disabled}
                    options={unitExpOptions}
                    placeholder="输入或选择表达式"
                    onChange={(value) => patchNode({ unitExp: value })}
                  />
                ) : null}
                {multiInstType === 'U' ? (
                  <>
                    <SelectField
                      label="角色类别"
                      value={properties.roleType}
                      disabled={disabled}
                      options={resolvedRoleTypeOptions}
                      onChange={(value) => patchNode({ roleType: value, roleCode: '', powerExp: '' })}
                    />
                    <FlowRoleCodeField
                      document={document}
                      roleType={roleType}
                      roleCode={properties.roleCode}
                      powerExp={properties.powerExp}
                      roleTypeOptions={resolvedRoleTypeOptions}
                      disabled={disabled}
                      listRoleOptionsByType={listRoleOptionsByType}
                      listSystemRoleOptions={listSystemRoleOptions}
                      onRoleCodeChange={(value) => patchNode({ roleCode: value })}
                      onPowerExpChange={(value) => patchNode({ powerExp: value })}
                    />
                  </>
                ) : null}
                {multiInstType === 'V' ? (
                  <Field
                    label="变量输入"
                    value={properties.optParam}
                    disabled={disabled}
                    textarea
                    onChange={(value) => patchNode({ optParam: value })}
                  />
                ) : null}
              </>
            ) : null}
          </Section>
        ) : null}

        {hasNodeRuntimeConfig ? (
          <Section title="时间约束">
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
              label="时间继承"
              value={properties.inheritType}
              disabled={disabled}
              options={INHERIT_TYPE_OPTIONS}
              onChange={(value) => patchNode({ inheritType: value })}
            />
            {inheritType === '2' ? (
              <Field
                label="继承节点"
                value={properties.inheritNodeCode}
                disabled={disabled}
                onChange={(value) => patchNode({ inheritNodeCode: value })}
              />
            ) : null}
            <SelectField
              label="逾期处理"
              value={properties.expireOpt}
              disabled={disabled}
              options={EXPIRE_OPTIONS}
              onChange={(value) => patchNode({ expireOpt: value })}
            />
            {expireOpt && expireOpt !== 'O' ? (
              <Field
                label="提前预警时间"
                value={properties.warningParam}
                disabled={disabled}
                placeholder="如 3D4H30M"
                onChange={(value) => patchNode({ warningParam: value })}
              />
            ) : null}
            {expireOpt === 'A' ? (
              <Field
                label="接口 API"
                value={properties.expireCallApi}
                disabled={disabled}
                onChange={(value) => patchNode({ expireCallApi: value })}
              />
            ) : null}
          </Section>
        ) : null}

        {shouldShowMessageNotice ? (
          <Section title="消息设置">
            <SelectField
              label="消息通知"
              value={properties.noticeType}
              disabled={disabled}
              options={NOTICE_TYPE_OPTIONS}
              onChange={(value) => patchNode({ noticeType: value })}
            />
            <Field
              label="接收人"
              value={properties.noticeUserExp}
              disabled={disabled}
              onChange={(value) => patchNode({ noticeUserExp: value })}
            />
            <Field
              label="消息模板"
              value={properties.noticeMessage}
              disabled={disabled}
              textarea
              onChange={(value) => patchNode({ noticeMessage: value })}
            />
          </Section>
        ) : null}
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
        variant={variant}
        meta={[
          `ID:${selectedEdge.id}`,
          `来源:${getFlowNodeMetaLabel(document, selectedEdge.source)}`,
          `目标:${getFlowNodeMetaLabel(document, selectedEdge.target)}`,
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
            label="条件表达式"
            value={properties.transCondition}
            disabled={disabled}
            textarea
            onChange={(value) => patchEdge({ transCondition: value })}
          />
          <Field
            label="描述"
            value={properties.nodeDesc}
            disabled={disabled}
            textarea
            onChange={(value) => patchEdge({ nodeDesc: value })}
          />
        </Section>

        <Section title="目标节点时间约束">
          <SelectField
            label="期限类别"
            value={properties.limitType}
            disabled={disabled}
            options={LINK_LIMIT_TYPE_OPTIONS}
            onChange={(value) => patchEdge({ limitType: value })}
          />
          <Field
            label="期限设置"
            value={properties.timeLimit}
            disabled={disabled}
            onChange={(value) => patchEdge({ timeLimit: value })}
            placeholder="如3D4H30M"
          />
          <SelectField
            label="可以忽略运行"
            value={properties.canIgnore}
            disabled={disabled}
            options={CAN_IGNORE_OPTIONS}
            onChange={(value) => patchEdge({ canIgnore: value })}
          />
        </Section>
      </ConfigShell>
    );
  }

  return null;
}
