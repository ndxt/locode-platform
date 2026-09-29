import React from 'react';
import {
  Bot,
  Box,
  Circle,
  Columns3,
  CircleAlert,
  GitBranch,
  GitMerge,
  Link2,
  Milestone,
  Play,
  Plus,
  Repeat2,
  Route,
  Split,
  TimerReset,
  Trash2,
  UserRoundCheck,
  X,
} from 'lucide-react';
import {
  validateFlowNodeProperties,
  validateFlowEdgeProperties,
  validateEdgeDeadlineProperties,
} from '../flow-validation';
import type {
  FlowDocumentGroupExit,
  FlowDocumentSchema,
  FlowExprVar,
  FlowCanvasNodeType,
  FlowNodeType,
  FlowValidationIssue,
  FlowVariable,
} from '../types';
import { FLOW_NODE_DEFINITION_BY_TYPE } from '../types';
import {
  FLOW_BRANCH_ELSE_CONDITION,
  FLOW_BRANCH_ELSE_LABEL,
  collectFlowBranchRouteIssues,
  isFlowBranchElseCondition,
} from '../flow-branch-routes';
import { getFlowStageLayoutDirection } from '../flow-stage-layout';
import {
  Field,
  FlowExpressionVariablesProvider,
  SelectField,
  UnitSuggestField,
} from '../components/FlowFields';
import { FlowBusinessField } from '../components/FlowBusinessField';
import { FlowPageBindingField } from '../components/FlowPageBindingField';
import { FlowRoleField } from '../components/FlowRoleField';
import { FlowDeadlineField } from '../components/FlowDeadlineField';
import { FlowMessageField } from '../components/FlowMessageField';
import type { FlowNodeConfigPanelProps } from '../types';

const NODE_ICONS: Record<
  FlowCanvasNodeType | 'stage',
  React.ComponentType<{ size?: number; color?: string }>
> = {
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
  group: Box,
  stage: Columns3,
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

const EXPIRE_OPTIONS = [
  { value: 'O', label: '不处理' },
  { value: 'N', label: '仅通知' },
  { value: 'C', label: '强制提交' },
  { value: 'E', label: '终止流程' },
  { value: 'A', label: '调用 API' },
];

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode | undefined;
  children: React.ReactNode;
}) {
  return (
    <section className="flow-config__section">
      <div className="flow-config__section-heading">
        <div className="flow-config__section-title">{title}</div>
        {action ? <div className="flow-config__section-action">{action}</div> : null}
      </div>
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

function toComponentName(type: FlowCanvasNodeType | 'stage') {
  return `Workflow.${type.slice(0, 1).toUpperCase()}${type.slice(1)}`;
}

function createGroupExitId(existingExits: FlowDocumentGroupExit[]): string {
  const existingIds = new Set(existingExits.map((exit) => exit.id));
  for (let index = existingExits.length + 1; index < existingExits.length + 100; index += 1) {
    const id = `exit-${index}`;
    if (!existingIds.has(id)) {
      return id;
    }
  }
  return `exit-${Date.now().toString(36)}`;
}

function buildFlowRealNodeOptions(document: FlowDocumentSchema | undefined) {
  const nodes = document?.nodes ?? [];
  return [
    { value: '', label: '请选择节点' },
    ...nodes.map((node) => ({
      value: node.id,
      label: `${getFlowNodeDisplayLabel(document, node.id)} (${node.id})`,
    })),
  ];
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

function buildFlowExpressionVariables(
  variables: FlowVariable[] | undefined,
  document: FlowDocumentSchema | undefined,
): FlowExprVar[] {
  const result: FlowExprVar[] = [];

  // 1. 流程变量
  for (const variable of variables ?? []) {
    const varName = typeof variable.varName === 'string' ? variable.varName.trim() : '';
    if (!varName) continue;
    const varDesc = typeof variable.varDesc === 'string' ? variable.varDesc.trim() : '';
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

function getFlowNodeDisplayLabel(
  document: FlowDocumentSchema | undefined,
  nodeId: string | undefined,
): string {
  if (!nodeId) {
    return '-';
  }
  const node = document?.nodes.find((item) => item.id === nodeId);
  if (!node) {
    return nodeId;
  }
  const nodeName = node.properties.nodeName;
  if (typeof nodeName === 'string' && nodeName.trim()) {
    return nodeName.trim();
  }
  return FLOW_NODE_DEFINITION_BY_TYPE[node.type].label;
}

function getTrimmedText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function BranchRoutesSection({
  branchNodeId,
  document,
  expressionVariables,
  readOnly,
  onEdgePropertiesChange,
  onBranchRouteAdd,
  onBranchRouteRemove,
}: {
  branchNodeId: string;
  document: FlowDocumentSchema | undefined;
  expressionVariables: FlowExprVar[];
  readOnly?: boolean | undefined;
  onEdgePropertiesChange: (edgeId: string, patch: Record<string, unknown>) => void;
  onBranchRouteAdd?: ((branchNodeId: string) => void) | undefined;
  onBranchRouteRemove?: ((edgeId: string) => void) | undefined;
}) {
  const outgoingEdges = document?.edges.filter((edge) => edge.startNodeId === branchNodeId) ?? [];
  const routeIssues = document
    ? collectFlowBranchRouteIssues(document).filter((issue) => issue.branchNodeId === branchNodeId)
    : [];
  const sharedIssues = routeIssues
    .filter((issue) => !issue.edgeId)
    .map((issue) => ({ field: issue.field, message: issue.message }));
  const getEdgeError = (edgeId: string) =>
    routeIssues.find((issue) => issue.edgeId === edgeId)?.message;
  const setElseRoute = (edgeId: string) => {
    if (readOnly) {
      return;
    }
    for (const edge of outgoingEdges) {
      if (edge.id === edgeId) {
        onEdgePropertiesChange(edge.id, {
          transName: getTrimmedText(edge.properties.transName) || FLOW_BRANCH_ELSE_LABEL,
          transCondition: FLOW_BRANCH_ELSE_CONDITION,
        });
      } else if (isFlowBranchElseCondition(edge.properties.transCondition)) {
        onEdgePropertiesChange(edge.id, { transCondition: '' });
      }
    }
  };

  return (
    <Section
      title="分支出口"
      action={
        onBranchRouteAdd ? (
          <button
            type="button"
            className="flow-branch-routes__add"
            title="添加分支出口"
            disabled={readOnly}
            onClick={() => onBranchRouteAdd(branchNodeId)}
          >
            <Plus size={13} />
            <span>添加</span>
          </button>
        ) : null
      }
    >
      <IssueList issues={sharedIssues} />
      {outgoingEdges.length === 0 ? (
        <div className="flow-branch-routes__empty">暂无出口</div>
      ) : (
        <div className="flow-branch-routes">
          {outgoingEdges.map((edge, index) => {
            const isElseRoute = isFlowBranchElseCondition(edge.properties.transCondition);
            const edgeError = getEdgeError(edge.id);
            return (
              <div key={edge.id} className="flow-branch-route">
                <div className="flow-branch-route__header">
                  <div className="flow-branch-route__target">
                    <span>出口 {index + 1}</span>
                    <strong>{getFlowNodeDisplayLabel(document, edge.endNodeId)}</strong>
                  </div>
                  {isElseRoute ? (
                    <div className="flow-branch-route__actions">
                      <span className="flow-branch-route__else">ELSE</span>
                      {onBranchRouteRemove ? (
                        <button
                          type="button"
                          className="flow-branch-route__delete"
                          title="删除出口"
                          aria-label={`删除出口 ${index + 1}`}
                          disabled={readOnly}
                          onClick={() => onBranchRouteRemove(edge.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <div className="flow-branch-route__actions">
                      <button
                        type="button"
                        className="flow-branch-route__else-button"
                        disabled={readOnly}
                        onClick={() => setElseRoute(edge.id)}
                      >
                        设为 ELSE
                      </button>
                      {onBranchRouteRemove ? (
                        <button
                          type="button"
                          className="flow-branch-route__delete"
                          title="删除出口"
                          aria-label={`删除出口 ${index + 1}`}
                          disabled={readOnly}
                          onClick={() => onBranchRouteRemove(edge.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      ) : null}
                    </div>
                  )}
                </div>
                <Field
                  label="出口名称"
                  value={edge.properties.transName}
                  placeholder={isElseRoute ? FLOW_BRANCH_ELSE_LABEL : '如：通过'}
                  onChange={(value) => onEdgePropertiesChange(edge.id, { transName: value })}
                />
                {isElseRoute ? (
                  <Field
                    label="条件表达式"
                    value={FLOW_BRANCH_ELSE_CONDITION}
                    disabled
                    onChange={() => undefined}
                  />
                ) : (
                  <FlowExpressionVariablesProvider variables={expressionVariables}>
                    <Field
                      label="条件表达式"
                      value={edge.properties.transCondition}
                      textarea
                      expression
                      required
                      error={edgeError}
                      onChange={(value) =>
                        onEdgePropertiesChange(edge.id, { transCondition: value })
                      }
                    />
                  </FlowExpressionVariablesProvider>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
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

export function FlowNodeConfigPanel({
  selectedNode,
  selectedEdge,
  selectedStage,
  document,
  unitExpressionOptions,
  readOnly,
  onNodePropertiesChange,
  onEdgePropertiesChange,
  onStageChange,
  onStageDelete,
  onBranchRouteAdd,
  onBranchRouteRemove,
  onClose,
  variant = 'floating',
}: FlowNodeConfigPanelProps) {
  const expressionVariables = React.useMemo(
    () => buildFlowExpressionVariables(document?.variables, document),
    [document],
  );

  if (selectedStage) {
    const stageCode = getTrimmedText(selectedStage.stageCode);
    const title = getTrimmedText(selectedStage.stageName) || '阶段';
    const Icon = NODE_ICONS.stage;
    const stageLayoutDirection = getFlowStageLayoutDirection(
      document?.layout?.direction ??
        document?.attrs.layoutDirection ??
        document?.attrs.stageLayoutDirection,
    );
    const patchStage = (patch: Record<string, unknown>) => {
      if (!stageCode || !onStageChange) {
        return;
      }
      onStageChange(stageCode, patch);
    };

    return (
      <ConfigShell
        title={title}
        subtitle="阶段"
        icon={<Icon size={14} color="#fff" />}
        iconColor="#2563eb"
        ariaLabel="阶段属性配置"
        meta={[`当前组件:${toComponentName('stage')}`, `ID:${stageCode || '-'}`]}
        variant={variant}
        onClose={onClose}
      >
        <Section
          title="基础属性"
          action={
            onStageDelete ? (
              <button
                type="button"
                className="flow-stage-config__delete"
                title="删除阶段"
                disabled={readOnly || !stageCode}
                onClick={() => onStageDelete(stageCode)}
              >
                <Trash2 size={13} />
              </button>
            ) : null
          }
        >
          <Field
            label="阶段代码"
            value={selectedStage.stageCode}
            disabled={readOnly}
            onChange={(value) => patchStage({ stageCode: value })}
          />
          <Field
            label="阶段名称"
            value={selectedStage.stageName}
            disabled={readOnly}
            onChange={(value) => patchStage({ stageName: value })}
          />
          <Field
            label="阶段说明"
            value={selectedStage.stageDesc}
            textarea
            disabled={readOnly}
            onChange={(value) => patchStage({ stageDesc: value })}
          />
          <Field
            label="颜色"
            value={selectedStage.stageColor}
            placeholder="#e0f2fe"
            disabled={readOnly}
            onChange={(value) => patchStage({ stageColor: value })}
          />
        </Section>
        <Section title="泳道布局">
          {stageLayoutDirection === 'horizontal' ? (
            <>
              <Field
                label="横向位置"
                value={selectedStage.laneX}
                disabled={readOnly}
                onChange={(value) => patchStage({ laneX: value })}
              />
              <Field
                label="泳道宽度"
                value={selectedStage.laneWidth}
                disabled={readOnly}
                onChange={(value) => patchStage({ laneWidth: value })}
              />
            </>
          ) : (
            <>
              <Field
                label="纵向位置"
                value={selectedStage.laneY}
                disabled={readOnly}
                onChange={(value) => patchStage({ laneY: value })}
              />
              <Field
                label="泳道高度"
                value={selectedStage.laneHeight}
                disabled={readOnly}
                onChange={(value) => patchStage({ laneHeight: value })}
              />
            </>
          )}
        </Section>
        <Section title="时间约束">
          <Field
            label="时限"
            value={selectedStage.timeLimit}
            placeholder="如 3D4H30M"
            disabled={readOnly}
            onChange={(value) => patchStage({ timeLimit: value })}
          />
          <SelectField
            label="逾期处理"
            value={selectedStage.expireOpt}
            options={EXPIRE_OPTIONS}
            disabled={readOnly}
            onChange={(value) => patchStage({ expireOpt: value })}
          />
          <Field
            label="预警时间"
            value={selectedStage.warningParam}
            disabled={readOnly}
            onChange={(value) => patchStage({ warningParam: value })}
          />
          <Field
            label="接口 API"
            value={selectedStage.expireCallApi}
            disabled={readOnly}
            onChange={(value) => patchStage({ expireCallApi: value })}
          />
        </Section>
      </ConfigShell>
    );
  }

  if (selectedNode) {
    const nodeType = selectedNode.data.nodeType;
    const Icon = NODE_ICONS[nodeType];
    const properties = selectedNode.data.properties;
    const patchNode = (patch: Record<string, unknown>) => {
      onNodePropertiesChange(selectedNode.id, patch);
    };
    if (nodeType === 'group') {
      const exits = Array.isArray(properties.exits)
        ? (properties.exits as FlowDocumentGroupExit[])
        : [];
      const nodeOptions = buildFlowRealNodeOptions(document);
      const groupName =
        typeof properties.name === 'string' && properties.name.trim()
          ? properties.name.trim()
          : selectedNode.data.label;
      const updateExit = (exitId: string, patch: Partial<FlowDocumentGroupExit>) => {
        patchNode({
          exits: exits.map((exit) => (exit.id === exitId ? { ...exit, ...patch } : exit)),
        });
      };
      const addExit = () => {
        const nextExitId = createGroupExitId(exits);
        patchNode({
          exits: [
            ...exits,
            {
              id: nextExitId,
              name: `出口 ${exits.length + 1}`,
              nodeId: '',
            },
          ],
        });
      };
      const removeExit = (exitId: string) => {
        patchNode({ exits: exits.filter((exit) => exit.id !== exitId) });
      };

      return (
        <ConfigShell
          title={groupName}
          subtitle="分组"
          icon={<Icon size={14} color="#fff" />}
          iconColor="#64748b"
          ariaLabel="分组属性配置"
          meta={[`当前组件:${toComponentName(nodeType)}`, `ID:${selectedNode.id}`]}
          variant={variant}
          onClose={onClose}
        >
          <Section title="基础属性">
            <Field
              label="分组名称"
              value={properties.name}
              disabled={readOnly}
              onChange={(value) => patchNode({ name: value, label: value || '分组' })}
            />
            <Field
              label="分组说明"
              value={properties.description}
              textarea
              disabled={readOnly}
              onChange={(value) => patchNode({ description: value })}
            />
          </Section>
          <Section title="入口出口">
            <SelectField
              label="内部入口节点"
              value={properties.entryNodeId}
              options={nodeOptions}
              disabled={readOnly}
              required
              onChange={(value) => patchNode({ entryNodeId: value })}
            />
          </Section>
          <Section
            title="出口列表"
            action={
              <button
                type="button"
                className="flow-branch-routes__add"
                title="添加出口"
                disabled={readOnly}
                onClick={addExit}
              >
                <Plus size={13} />
                <span>添加</span>
              </button>
            }
          >
            {exits.length === 0 ? (
              <div className="flow-branch-routes__empty">暂无出口</div>
            ) : (
              <div className="flow-group-exits">
                {exits.map((exit, index) => (
                  <div key={exit.id} className="flow-group-exit">
                    <div className="flow-branch-route__header">
                      <div className="flow-branch-route__target">
                        <span>出口 {index + 1}</span>
                        <strong>{exit.id}</strong>
                      </div>
                      <button
                        type="button"
                        className="flow-branch-route__delete"
                        title="删除出口"
                        aria-label={`删除出口 ${index + 1}`}
                        disabled={readOnly}
                        onClick={() => removeExit(exit.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <Field
                      label="出口名称"
                      value={exit.name}
                      placeholder={`出口 ${index + 1}`}
                      disabled={readOnly}
                      onChange={(value) => updateExit(exit.id, { name: value })}
                    />
                    <SelectField
                      label="内部出口节点"
                      value={exit.nodeId}
                      options={nodeOptions}
                      disabled={readOnly}
                      required
                      onChange={(value) => updateExit(exit.id, { nodeId: value })}
                    />
                  </div>
                ))}
              </div>
            )}
          </Section>
        </ConfigShell>
      );
    }

    const realNodeType = nodeType as FlowNodeType;
    const definition = FLOW_NODE_DEFINITION_BY_TYPE[realNodeType];
    const issues = validateFlowNodeProperties(realNodeType, properties);
    const flowStageOptions = buildFlowStageOptions(document);
    const unitExpOptions = unitExpressionOptions ?? [];
    const issueMap = buildIssueMap(issues);
    const fieldError = (field: string) => issueMap[field];
    const title =
      typeof properties.nodeName === 'string' && properties.nodeName.trim()
        ? properties.nodeName.trim()
        : selectedNode.data.label;
    const optType = typeof properties.optType === 'string' ? properties.optType : '';
    const convergeType = typeof properties.convergeType === 'string' ? properties.convergeType : '';
    const multiInstType =
      typeof properties.multiInstType === 'string' ? properties.multiInstType : '';
    const hasNodeRuntimeConfig = ['commonly', 'child'].includes(realNodeType);
    const shouldShowMessageNotice = ['commonly', 'auto', 'child'].includes(realNodeType);

    return (
      <ConfigShell
        title={title}
        subtitle={definition.label}
        icon={<Icon size={14} color="#fff" />}
        iconColor={definition.color}
        ariaLabel="节点属性配置"
        meta={[`当前节点:${toComponentName(realNodeType)}`, `ID:${selectedNode.id}`]}
        issues={issues}
        variant={variant}
        onClose={onClose}
      >
        <Section title="基础属性">
          <Field
            label="节点名称"
            value={properties.nodeName}
            onChange={(value) => patchNode({ nodeName: value, label: value || definition.label })}
          />
          <Field
            label="节点代码"
            value={properties.nodeCode}
            placeholder="留空时运行时生成"
            onChange={(value) => patchNode({ nodeCode: value })}
          />
          <Field
            label="节点描述"
            value={properties.nodeDesc}
            textarea
            onChange={(value) => patchNode({ nodeDesc: value })}
          />
        </Section>

        {nodeType === 'branch' ? (
          <BranchRoutesSection
            branchNodeId={selectedNode.id}
            document={document}
            expressionVariables={expressionVariables}
            readOnly={readOnly}
            onEdgePropertiesChange={onEdgePropertiesChange}
            onBranchRouteAdd={onBranchRouteAdd}
            onBranchRouteRemove={onBranchRouteRemove}
          />
        ) : null}

        {nodeType === 'commonly' ? (
          <Section title="业务设置">
            <FlowBusinessField
              source="page"
              value={properties.optCode}
              error={fieldError('optCode')}
              onChange={(value) => patchNode({ optCode: value })}
            />
            {hasBusinessOperation(properties.optCode) ? (
              <FlowPageBindingField
                value={properties.optParam}
                optCode={typeof properties.optCode === 'string' ? properties.optCode : undefined}
                disabled={readOnly}
                onChange={(value) => patchNode({ optParam: value })}
                onOptCodeChange={(pageId) => patchNode({ optCode: pageId })}
              />
            ) : null}
            {!hasBusinessOperation(properties.optCode) ? (
              <FlowPageBindingField
                value={properties.optParam}
                disabled={readOnly}
                onChange={(value) => patchNode({ optParam: value })}
                onOptCodeChange={(pageId) => patchNode({ optCode: pageId })}
              />
            ) : null}
            <UnitSuggestField
              label="所属机构"
              value={properties.unitExp}
              options={unitExpOptions}
              placeholder="输入或选择表达式"
              onChange={(value) => patchNode({ unitExp: value })}
            />
            <SelectField
              label="分配方式"
              value={properties.optType}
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
                required
                error={fieldError('messageCode')}
                onChange={(value) => patchNode({ messageCode: value })}
              />
            ) : null}
            {optType === 'C' ? (
              <FlowBusinessField
                source="api"
                value={properties.optCode}
                required
                error={fieldError('optCode')}
                onChange={(value) => patchNode({ optCode: value })}
              />
            ) : null}
            {optType === 'B' ? (
              <Field
                label="业务 Bean"
                value={properties.optBean}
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
                textarea
                required
                error={fieldError('optParam')}
                onChange={(value) => patchNode({ optParam: value })}
              />
            ) : null}
            <SelectField
              label="流程阶段"
              value={properties.stageCode}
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
              options={SYNC_TYPE_OPTIONS}
              required
              error={fieldError('optType')}
              onChange={(value) => patchNode({ optType: value })}
            />
            {optType === 'T' ? (
              <Field
                label="同步时间"
                value={properties.syncTimeDesc}
                required
                error={fieldError('syncTimeDesc')}
                onChange={(value) => patchNode({ syncTimeDesc: value })}
              />
            ) : null}
            {optType === 'M' ? (
              <Field
                label="消息代码"
                value={properties.messageCode}
                required
                error={fieldError('messageCode')}
                onChange={(value) => patchNode({ messageCode: value })}
              />
            ) : null}
            {optType ? (
              <Field
                label="操作参数"
                value={properties.optParam}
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
              required
              error={fieldError('subFlowCode')}
              onChange={(value) => patchNode({ subFlowCode: value })}
            />
            {hasBusinessOperation(properties.subFlowCode) ? (
              <Field
                label="操作参数"
                value={properties.optParam}
                textarea
                required
                error={fieldError('optParam')}
                onChange={(value) => patchNode({ optParam: value })}
              />
            ) : null}
            <SelectField
              label="流程阶段"
              value={properties.stageCode}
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
                  options={CONVERGE_TYPE_OPTIONS}
                  required
                  error={fieldError('convergeType')}
                  onChange={(value) => patchNode({ convergeType: value })}
                />
                {convergeType && convergeType !== 'A' ? (
                  <Field
                    label="汇聚参数 X"
                    value={properties.convergeParam}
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
                  options={MULTI_INST_TYPE_OPTIONS}
                  required
                  error={fieldError('multiInstType')}
                  onChange={(value) => patchNode({ multiInstType: value })}
                />
                {multiInstType === 'D' || multiInstType === 'U' ? (
                  <UnitSuggestField
                    label="所属机构"
                    value={properties.unitExp}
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
                    label="人员列表变量名"
                    value={properties.multiInstParam}
                    placeholder="值为人员列表的流程变量名（如 approverList）"
                    required
                    error={fieldError('multiInstParam')}
                    onChange={(value) => patchNode({ multiInstParam: value })}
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
              showLimitType
              showInherit
              fieldError={fieldError}
              onChange={patchNode}
            />
          </Section>
        ) : null}

        {shouldShowMessageNotice ? (
          <Section title="消息设置">
            <FlowMessageField values={properties} onChange={patchNode} />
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
    const isBranchEdge = sourceNodeType === 'branch';
    const isParallelEdge = sourceNodeType === 'parallel';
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
        {isBranchEdge ? (
          <Section title="分支出口">
            <div className="flow-config__notice">
              请在源分支节点的“分支出口”中维护出口名称和条件。
            </div>
            <Field
              label="出口名称"
              value={properties.transName}
              disabled
              onChange={() => undefined}
            />
            <Field
              label="条件表达式"
              value={properties.transCondition}
              textarea
              disabled
              onChange={() => undefined}
            />
            <Field
              label="描述"
              value={properties.transDesc}
              textarea
              onChange={(value) => patchEdge({ transDesc: value })}
            />
          </Section>
        ) : (
          <Section title="基础属性">
            <Field
              label="流转名称"
              value={properties.transName}
              onChange={(value) => patchEdge({ transName: value })}
            />
            <FlowExpressionVariablesProvider variables={expressionVariables}>
              <Field
                label="条件表达式"
                value={properties.transCondition}
                textarea
                expression
                required={isParallelEdge}
                error={edgeIssueMap.transCondition}
                onChange={(value) => patchEdge({ transCondition: value })}
              />
            </FlowExpressionVariablesProvider>
            <Field
              label="描述"
              value={properties.transDesc}
              textarea
              onChange={(value) => patchEdge({ transDesc: value })}
            />
          </Section>
        )}

        <Section title="目标节点时间约束">
          <FlowDeadlineField
            values={properties}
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
