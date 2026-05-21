import React from 'react';
import {
  Bot,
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
import { validateFlowNodeProperties, validateFlowEdgeProperties, validateEdgeDeadlineProperties, type FlowValidationIssue } from './flow-validation';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowDocumentSchema,
  FlowNodeType,
  FlowVariable,
} from '../types';
import { FLOW_NODE_DEFINITION_BY_TYPE } from '../types';
import {
  Field,
  FlowExpressionVariablesProvider,
  SelectField,
  SuggestField,
} from '../components/FlowFields';
import { FlowBusinessField } from '../components/FlowBusinessField';
import { FlowRoleField } from '../components/FlowRoleField';
import { FlowDeadlineField } from '../components/FlowDeadlineField';
import { FlowMessageField } from '../components/FlowMessageField';

interface FlowConfigPanelProps {
  selectedNode?: FlowCanvasNode | undefined;
  selectedEdge?: FlowCanvasEdge | undefined;
  document?: FlowDocumentSchema | undefined;
  unitExpressionOptions?: Array<{ value: string; label: string }> | undefined;
  readOnly?: boolean | undefined;
  onNodePropertiesChange: (nodeId: string, patch: Record<string, unknown>) => void;
  onEdgePropertiesChange: (edgeId: string, patch: Record<string, unknown>) => void;
  onClose?: (() => void) | undefined;
  variant?: 'floating' | 'inspector' | undefined;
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

const FLOW_VARIABLE_TYPE_LABELS: Record<string, string> = {
  S: '单值',
  E: '集合',
};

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

function hasBusinessOperation(value: unknown): boolean {
  return typeof value === 'string' && Boolean(value.trim()) && value.trim() !== 'NO';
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

type FlowExprVar = {
  key: string;
  name: string;
  label: string;
  type: string;
  value: string;
  insertText: string;
};

function buildFlowExpressionVariables(variables: FlowVariable[] | undefined, document: FlowDocumentSchema | undefined): FlowExprVar[] {
  const result: FlowExprVar[] = [];

  // 1. 流程变量
  for (const variable of variables ?? []) {
    const varName = typeof variable.varName === 'string' ? variable.varName.trim() : '';
    if (!varName) continue;
    const varDesc = typeof variable.varDesc === 'string' ? variable.varDesc.trim() : '';
    const varType = typeof variable.varType === 'string' ? variable.varType.trim() : '';
    const defaultValue =
      variable.defaultValue === undefined || variable.defaultValue === null
        ? ''
        : String(variable.defaultValue);
    result.push({
      key: varName,
      name: varDesc || varName,
      label: varDesc || varName,
      type: varName,
      value: defaultValue,
      insertText: varName,
    });
  }

  // 2. 流程阶段
  for (const stage of document?.stages ?? []) {
    const stageCode = typeof stage.stageCode === 'string' ? stage.stageCode.trim() : '';
    if (!stageCode) continue;
    const stageName = typeof stage.stageName === 'string' ? stage.stageName.trim() : '';
    result.push({
      key: stageCode,
      name: stageName || stageCode,
      label: stageName || stageCode,
      type: stageCode,
      value: '',
      insertText: stageCode,
    });
  }

  // 3. 办件角色
  for (const role of document?.roles ?? []) {
    const roleCode = typeof role.roleCode === 'string' ? role.roleCode.trim() : '';
    if (!roleCode) continue;
    const roleName = typeof role.roleName === 'string' ? role.roleName.trim() : '';
    result.push({
      key: roleCode,
      name: roleName || roleCode,
      label: roleName || roleCode,
      type: roleCode,
      value: '',
      insertText: roleCode,
    });
  }

  // 4. 组织角色
  for (const org of document?.organizes ?? []) {
    const roleCode = typeof org.roleCode === 'string' ? org.roleCode.trim() : '';
    if (!roleCode) continue;
    const roleName = typeof org.roleName === 'string' ? org.roleName.trim() : '';
    result.push({
      key: roleCode,
      name: roleName || roleCode,
      label: roleName || roleCode,
      type: roleCode,
      value: '',
      insertText: roleCode,
    });
  }

  return result;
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
  const label =
    typeof nodeName === 'string' && nodeName.trim()
      ? nodeName.trim()
      : node
        ? FLOW_NODE_DEFINITION_BY_TYPE[node.type].label
        : undefined;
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
            const l = line.split(':');
            return (
              <div key={index}>
                <label>{l[0]}：</label>
                <span>{l[1]}</span>
              </div>
            );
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
  unitExpressionOptions,
  readOnly,
  onNodePropertiesChange,
  onEdgePropertiesChange,
  onClose,
  variant = 'floating',
}: FlowConfigPanelProps) {
  const isReadOnly = Boolean(readOnly);
  const expressionVariables = React.useMemo(
    () => buildFlowExpressionVariables(document?.variables, document),
    [document],
  );

  if (selectedNode) {
    const nodeType = selectedNode.data.nodeType;
    const definition = FLOW_NODE_DEFINITION_BY_TYPE[nodeType];
    const Icon = NODE_ICONS[nodeType];
    const properties = selectedNode.data.properties;
    const issues = validateFlowNodeProperties(nodeType, properties);
    const flowStageOptions = buildFlowStageOptions(document);
    const unitExpOptions = unitExpressionOptions ?? [];
    const issueMap = buildIssueMap(issues);
    const fieldError = (field: string) => issueMap[field];
    const title =
      typeof properties.nodeName === 'string' && properties.nodeName.trim()
        ? properties.nodeName.trim()
        : selectedNode.data.label;
    const patchNode = (patch: Record<string, unknown>) => {
      onNodePropertiesChange(selectedNode.id, patch);
    };
    const optType = typeof properties.optType === 'string' ? properties.optType : '';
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
            readOnly={isReadOnly}
            onChange={(value) => patchNode({ nodeName: value, label: value || definition.label })}
          />
          <Field
            label="节点代码"
            value={properties.nodeCode}
            readOnly={isReadOnly}
            placeholder="留空时运行时生成"
            onChange={(value) => patchNode({ nodeCode: value })}
          />
          <Field
            label="节点描述"
            value={properties.nodeDesc}
            readOnly={isReadOnly}
            textarea
            onChange={(value) => patchNode({ nodeDesc: value })}
          />
        </Section>

        {nodeType === 'commonly' ? (
          <Section title="业务设置">
            <FlowBusinessField
              source="page"
              value={properties.optCode}
              readOnly={isReadOnly}
              error={fieldError('optCode')}
              onChange={(value) => patchNode({ optCode: value })}
            />
            {hasBusinessOperation(properties.optCode) ? (
              <Field
                label="操作参数"
                value={properties.optParam}
                readOnly={isReadOnly}
                textarea
                onChange={(value) => patchNode({ optParam: value })}
              />
            ) : null}
            <SuggestField
              label="所属机构"
              value={properties.unitExp}
              readOnly={isReadOnly}
              options={unitExpOptions}
              placeholder="输入或选择表达式"
              onChange={(value) => patchNode({ unitExp: value })}
            />
            <SelectField
              label="分配方式"
              value={properties.optType}
              readOnly={isReadOnly}
              options={OPT_RUN_TYPE_OPTIONS}
              required
              error={fieldError('optType')}
              onChange={(value) =>
                patchNode(
                  value
                    ? { optType: value }
                    : { optType: value, roleType: '', roleCode: '', powerExp: '' },
                )
              }
            />
            {optType ? (
              <FlowRoleField
                roleType={String(properties.roleType ?? '')}
                roleCode={String(properties.roleCode ?? '')}
                powerExp={String(properties.powerExp ?? '')}
                readOnly={isReadOnly}
                roleTypeMode={optType === 'B' ? 'post-duty-only' : 'all'}
                fieldError={fieldError}
                onChange={(newRoleType, newRoleCode) =>
                  patchNode({ roleType: newRoleType, roleCode: newRoleCode, powerExp: '' })
                }
                onPowerExpChange={(value) => patchNode({ powerExp: value, roleCode: '' })}
              />
            ) : null}
            <SelectField
              label="流程阶段"
              value={properties.stageCode}
              readOnly={isReadOnly}
              options={flowStageOptions}
              onChange={(value) => patchNode({ stageCode: value })}
            />
          </Section>
        ) : null}

        {nodeType === 'auto' ? (
          <Section title="业务设置">
            <SelectField
              label="运行方式"
              value={properties.optType}
              readOnly={isReadOnly}
              options={AUTO_RUN_TYPE_OPTIONS}
              required
              error={fieldError('optType')}
              onChange={(value) => patchNode({ optType: value })}
            />
            {optType === 'S' ? (
              <FlowExpressionVariablesProvider variables={expressionVariables}>
                <Field
                  label="脚本"
                  value={properties.optParam}
                  readOnly={isReadOnly}
                  textarea
                  expression
                  required
                  error={fieldError('optParam')}
                  onChange={(value) => patchNode({ optParam: value })}
                />
              </FlowExpressionVariablesProvider>
            ) : null}
            {optType === 'M' ? (
              <Field
                label="消息代码"
                value={properties.messageCode}
                readOnly={isReadOnly}
                required
                error={fieldError('messageCode')}
                onChange={(value) => patchNode({ messageCode: value })}
              />
            ) : null}
            {optType === 'C' ? (
              <FlowBusinessField
                source="api"
                value={properties.optCode}
                readOnly={isReadOnly}
                required
                error={fieldError('optCode')}
                onChange={(value) => patchNode({ optCode: value })}
              />
            ) : null}
            {optType === 'B' ? (
              <Field
                label="业务 Bean"
                value={properties.optBean}
                readOnly={isReadOnly}
                required
                error={fieldError('optBean')}
                onChange={(value) => patchNode({ optBean: value })}
              />
            ) : null}
            {optType &&
              optType !== 'N' &&
              optType !== 'S' &&
              (optType !== 'C' || hasBusinessOperation(properties.optCode)) ? (
              <Field
                label="操作参数"
                value={properties.optParam}
                readOnly={isReadOnly}
                textarea
                required
                error={fieldError('optParam')}
                onChange={(value) => patchNode({ optParam: value })}
              />
            ) : null}
            <SelectField
              label="流程阶段"
              value={properties.stageCode}
              readOnly={isReadOnly}
              options={flowStageOptions}
              onChange={(value) => patchNode({ stageCode: value })}
            />
          </Section>
        ) : null}

        {nodeType === 'synchro' ? (
          <Section title="业务设置">
            <SelectField
              label="同步方式"
              value={properties.optType}
              readOnly={isReadOnly}
              options={SYNC_TYPE_OPTIONS}
              required
              error={fieldError('optType')}
              onChange={(value) => patchNode({ optType: value })}
            />
            {optType === 'T' ? (
              <Field
                label="同步时间"
                value={properties.syncTimeDesc}
                readOnly={isReadOnly}
                required
                error={fieldError('syncTimeDesc')}
                onChange={(value) => patchNode({ syncTimeDesc: value })}
              />
            ) : null}
            {optType === 'M' ? (
              <Field
                label="消息代码"
                value={properties.messageCode}
                readOnly={isReadOnly}
                required
                error={fieldError('messageCode')}
                onChange={(value) => patchNode({ messageCode: value })}
              />
            ) : null}
            {optType ? (
              <Field
                label="操作参数"
                value={properties.optParam}
                readOnly={isReadOnly}
                textarea
                required
                error={fieldError('optParam')}
                onChange={(value) => patchNode({ optParam: value })}
              />
            ) : null}
          </Section>
        ) : null}

        {nodeType === 'child' ? (
          <Section title="业务设置">
            <FlowBusinessField
              label="子流程"
              source="flow"
              value={properties.subFlowCode}
              readOnly={isReadOnly}
              required
              error={fieldError('subFlowCode')}
              onChange={(value) => patchNode({ subFlowCode: value })}
            />
            {hasBusinessOperation(properties.subFlowCode) ? (
              <Field
                label="操作参数"
                value={properties.optParam}
                readOnly={isReadOnly}
                textarea
                required
                error={fieldError('optParam')}
                onChange={(value) => patchNode({ optParam: value })}
              />
            ) : null}
            <SelectField
              label="流程阶段"
              value={properties.stageCode}
              readOnly={isReadOnly}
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
                  readOnly={isReadOnly}
                  options={CONVERGE_TYPE_OPTIONS}
                  required
                  error={fieldError('convergeType')}
                  onChange={(value) => patchNode({ convergeType: value })}
                />
                {convergeType && convergeType !== 'A' ? (
                  <Field
                    label="汇聚参数 X"
                    value={properties.convergeParam}
                    readOnly={isReadOnly}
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
                  readOnly={isReadOnly}
                  options={MULTI_INST_TYPE_OPTIONS}
                  required
                  error={fieldError('multiInstType')}
                  onChange={(value) => patchNode({ multiInstType: value })}
                />
                {multiInstType === 'D' || multiInstType === 'U' ? (
                  <SuggestField
                    label="所属机构"
                    value={properties.unitExp}
                    readOnly={isReadOnly}
                    options={unitExpOptions}
                    placeholder="输入或选择表达式"
                    required
                    error={fieldError('unitExp')}
                    onChange={(value) => patchNode({ unitExp: value })}
                  />
                ) : null}
                {multiInstType === 'U' ? (
                  <>
                    <FlowRoleField
                      roleType={String(properties.roleType ?? '')}
                      roleCode={String(properties.roleCode ?? '')}
                      powerExp={String(properties.powerExp ?? '')}
                      readOnly={isReadOnly}
                      fieldError={fieldError}
                      onChange={(newRoleType, newRoleCode) =>
                        patchNode({ roleType: newRoleType, roleCode: newRoleCode, powerExp: '' })
                      }
                      onPowerExpChange={(value) => patchNode({ powerExp: value, roleCode: '' })}
                    />
                  </>
                ) : null}
                {multiInstType === 'V' ? (
                  <Field
                    label="变量输入"
                    value={properties.optParam}
                    readOnly={isReadOnly}
                    textarea
                    required
                    error={fieldError('optParam')}
                    onChange={(value) => patchNode({ optParam: value })}
                  />
                ) : null}
              </>
            ) : null}
          </Section>
        ) : null}

        {hasNodeRuntimeConfig ? (
          <Section title="时间约束">
            <FlowDeadlineField
              values={properties}
              readOnly={isReadOnly}
              showLimitType
              showInherit
              fieldError={fieldError}
              onChange={patchNode}
            />
          </Section>
        ) : null}

        {shouldShowMessageNotice ? (
          <Section title="消息设置">
            <FlowMessageField
              values={properties}
              readOnly={isReadOnly}
              onChange={patchNode}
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
    const sourceNode = document?.nodes.find((node) => node.id === selectedEdge.source);
    const sourceNodeType = sourceNode?.type;
    const isBranchOrParallelEdge = sourceNodeType === 'branch' || sourceNodeType === 'parallel';
    const baseEdgeIssues = validateFlowEdgeProperties(sourceNodeType, properties);
    const deadlineEdgeIssues = validateEdgeDeadlineProperties(properties);
    const edgeIssues = [...baseEdgeIssues, ...deadlineEdgeIssues];
    const edgeIssueMap = buildIssueMap(edgeIssues);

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
        issues={edgeIssues}
        onClose={onClose}
      >
        <Section title="基础属性">
          <Field
            label="流转名称"
            value={properties.transName}
            readOnly={isReadOnly}
            onChange={(value) => patchEdge({ transName: value })}
          />
          <Field
            label="条件表达式"
            value={properties.transCondition}
            readOnly={isReadOnly}
            textarea
            required={isBranchOrParallelEdge}
            error={edgeIssueMap.transCondition}
            onChange={(value) => patchEdge({ transCondition: value })}
          />
          <Field
            label="描述"
            value={properties.transDesc}
            readOnly={isReadOnly}
            textarea
            onChange={(value) => patchEdge({ transDesc: value })}
          />
        </Section>

        <Section title="目标节点时间约束">
          <FlowDeadlineField
            values={properties}
            readOnly={isReadOnly}
            showLimitType
            showIgnoreLimitOption
            showExpire={false}
            showCanIgnore
            fieldError={(field) => edgeIssueMap[field]}
            required
            onChange={patchEdge}
          />
        </Section>
      </ConfigShell>
    );
  }

  return null;
}
