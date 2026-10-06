import { getFlowNodePresentation } from '../node-presentation';
import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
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
  {
    value: 'A',
    get label() {
      return workflowText('flowNodeConfigPanel.OPT_RUN_TYPE_OPTIONS.label.assignSpecificPerson');
    },
  },
  {
    value: 'B',
    get label() {
      return workflowText('flowNodeConfigPanel.OPT_RUN_TYPE_OPTIONS.label.dynamicAssignment');
    },
  },
];

const AUTO_RUN_TYPE_OPTIONS = [
  {
    value: 'N',
    get label() {
      return workflowText('flowNodeConfigPanel.AUTO_RUN_TYPE_OPTIONS.label.noOperation');
    },
  },
  {
    value: 'S',
    get label() {
      return workflowText('flowNodeConfigPanel.AUTO_RUN_TYPE_OPTIONS.label.script');
    },
  },
  {
    value: 'M',
    get label() {
      return workflowText('flowNodeConfigPanel.AUTO_RUN_TYPE_OPTIONS.label.broadcastEvent');
    },
  },
  {
    value: 'C',
    get label() {
      return workflowText('flowNodeConfigPanel.AUTO_RUN_TYPE_OPTIONS.label.apiCall');
    },
  },
];

const SYNC_TYPE_OPTIONS = [
  {
    value: 'T',
    get label() {
      return workflowText('flowNodeConfigPanel.SYNC_TYPE_OPTIONS.label.synchronizeByTime');
    },
  },
  {
    value: 'M',
    get label() {
      return workflowText('flowNodeConfigPanel.SYNC_TYPE_OPTIONS.label.synchronizeByEvent');
    },
  },
];

const CONVERGE_TYPE_OPTIONS = [
  {
    value: 'A',
    get label() {
      return workflowText('flowNodeConfigPanel.CONVERGE_TYPE_OPTIONS.label.allComplete');
    },
  },
  {
    value: 'R',
    get label() {
      return workflowText('flowNodeConfigPanel.CONVERGE_TYPE_OPTIONS.label.atLeastXPathsComplete');
    },
  },
  {
    value: 'L',
    get label() {
      return workflowText('flowNodeConfigPanel.CONVERGE_TYPE_OPTIONS.label.atMostXPathsIncomplete');
    },
  },
  {
    value: 'V',
    get label() {
      return workflowText(
        'flowNodeConfigPanel.CONVERGE_TYPE_OPTIONS.label.completionRatioReachesX',
      );
    },
  },
];

const MULTI_INST_TYPE_OPTIONS = [
  {
    value: 'D',
    get label() {
      return workflowText('flowNodeConfigPanel.MULTI_INST_TYPE_OPTIONS.label.byOrganization');
    },
  },
  {
    value: 'U',
    get label() {
      return workflowText('flowNodeConfigPanel.MULTI_INST_TYPE_OPTIONS.label.byPerson');
    },
  },
  {
    value: 'V',
    get label() {
      return workflowText('flowNodeConfigPanel.MULTI_INST_TYPE_OPTIONS.label.byVariable');
    },
  },
];

const EXPIRE_OPTIONS = [
  {
    value: 'O',
    get label() {
      return workflowText('flowNodeConfigPanel.EXPIRE_OPTIONS.label.noAction');
    },
  },
  {
    value: 'N',
    get label() {
      return workflowText('flowNodeConfigPanel.EXPIRE_OPTIONS.label.notifyOnly');
    },
  },
  {
    value: 'C',
    get label() {
      return workflowText('flowNodeConfigPanel.EXPIRE_OPTIONS.label.forceSubmission');
    },
  },
  {
    value: 'E',
    get label() {
      return workflowText('flowNodeConfigPanel.EXPIRE_OPTIONS.label.terminateWorkflow');
    },
  },
  {
    value: 'A',
    get label() {
      return workflowText('flowNodeConfigPanel.EXPIRE_OPTIONS.label.callApi');
    },
  },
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
  const locale = useCurrentLocale();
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
    {
      value: '',
      get label() {
        return workflowText('flowNodeConfigPanel.buildFlowRealNodeOptions.label.selectANode');
      },
    },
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

  return [
    {
      value: '',
      get label() {
        return workflowText('flowNodeConfigPanel.buildFlowStageOptions.label.selectAStage');
      },
    },
    ...options,
  ];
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
        ? getFlowNodePresentation(FLOW_NODE_DEFINITION_BY_TYPE[node.type]).label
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
  return getFlowNodePresentation(FLOW_NODE_DEFINITION_BY_TYPE[node.type]).label;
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
  const locale = useCurrentLocale();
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
      title={workflowText('flowNodeConfigPanel.BranchRoutesSection.title.branchExits')}
      action={
        onBranchRouteAdd ? (
          <button
            type="button"
            className="flow-branch-routes__add"
            title={workflowText(
              'flowNodeConfigPanel.BranchRoutesSection.action.title.addBranchExit',
            )}
            disabled={readOnly}
            onClick={() => onBranchRouteAdd(branchNodeId)}
          >
            <Plus size={13} />
            <span>{workflowText('flowNodeConfigPanel.BranchRoutesSection.action.add')}</span>
          </button>
        ) : null
      }
    >
      <IssueList issues={sharedIssues} />
      {outgoingEdges.length === 0 ? (
        <div className="flow-branch-routes__empty">
          {workflowText('flowNodeConfigPanel.BranchRoutesSection.noExits')}
        </div>
      ) : (
        <div className="flow-branch-routes">
          {outgoingEdges.map((edge, index) => {
            const isElseRoute = isFlowBranchElseCondition(edge.properties.transCondition);
            const edgeError = getEdgeError(edge.id);
            return (
              <div key={edge.id} className="flow-branch-route">
                <div className="flow-branch-route__header">
                  <div className="flow-branch-route__target">
                    <span>
                      {workflowText('flowNodeConfigPanel.BranchRoutesSection.exit')}
                      {index + 1}
                    </span>
                    <strong>{getFlowNodeDisplayLabel(document, edge.endNodeId)}</strong>
                  </div>
                  {isElseRoute ? (
                    <div className="flow-branch-route__actions">
                      <span className="flow-branch-route__else">ELSE</span>
                      {onBranchRouteRemove ? (
                        <button
                          type="button"
                          className="flow-branch-route__delete"
                          title={workflowText(
                            'flowNodeConfigPanel.BranchRoutesSection.title.deleteExit',
                          )}
                          aria-label={workflowText('flowNodeConfigPanel.deleteExit', {
                            index: index + 1,
                          })}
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
                        {workflowText('flowNodeConfigPanel.BranchRoutesSection.setAsElse')}
                      </button>
                      {onBranchRouteRemove ? (
                        <button
                          type="button"
                          className="flow-branch-route__delete"
                          title={workflowText(
                            'flowNodeConfigPanel.BranchRoutesSection.title.deleteExit',
                          )}
                          aria-label={workflowText('flowNodeConfigPanel.deleteExit', {
                            index: index + 1,
                          })}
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
                  label={workflowText('flowNodeConfigPanel.BranchRoutesSection.label.exitName')}
                  value={edge.properties.transName}
                  placeholder={
                    isElseRoute
                      ? FLOW_BRANCH_ELSE_LABEL
                      : workflowText(
                          'flowNodeConfigPanel.BranchRoutesSection.placeholder.eGApproved',
                        )
                  }
                  onChange={(value) => onEdgePropertiesChange(edge.id, { transName: value })}
                />
                {isElseRoute ? (
                  <Field
                    label={workflowText(
                      'flowNodeConfigPanel.BranchRoutesSection.label.conditionExpression',
                    )}
                    value={FLOW_BRANCH_ELSE_CONDITION}
                    disabled
                    onChange={() => undefined}
                  />
                ) : (
                  <FlowExpressionVariablesProvider variables={expressionVariables}>
                    <Field
                      label={workflowText(
                        'flowNodeConfigPanel.BranchRoutesSection.label.conditionExpression',
                      )}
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
  const locale = useCurrentLocale();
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
          <button
            type="button"
            className="flow-config__close"
            title={workflowText('close')}
            onClick={onClose}
          >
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
  const locale = useCurrentLocale();
  const expressionVariables = React.useMemo(
    () => buildFlowExpressionVariables(document?.variables, document),
    [document],
  );

  if (selectedStage) {
    const stageCode = getTrimmedText(selectedStage.stageCode);
    const title =
      getTrimmedText(selectedStage.stageName) || workflowText('flowNodeConfigPanel.title.stage');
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
        subtitle={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.subtitle.stage')}
        icon={<Icon size={14} color="#fff" />}
        iconColor="#2563eb"
        ariaLabel={workflowText(
          'flowNodeConfigPanel.FlowNodeConfigPanel.ariaLabel.stageProperties',
        )}
        meta={[
          workflowText('flowNodeConfigPanel.currentComponent', {
            component: toComponentName('stage'),
          }),
          `ID:${stageCode || '-'}`,
        ]}
        variant={variant}
        onClose={onClose}
      >
        <Section
          title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.basicProperties')}
          action={
            onStageDelete ? (
              <button
                type="button"
                className="flow-stage-config__delete"
                title={workflowText(
                  'flowNodeConfigPanel.FlowNodeConfigPanel.action.title.deleteStage',
                )}
                disabled={readOnly || !stageCode}
                onClick={() => onStageDelete(stageCode)}
              >
                <Trash2 size={13} />
              </button>
            ) : null
          }
        >
          <Field
            label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.stageCode')}
            value={selectedStage.stageCode}
            disabled={readOnly}
            onChange={(value) => patchStage({ stageCode: value })}
          />
          <Field
            label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.stageName')}
            value={selectedStage.stageName}
            disabled={readOnly}
            onChange={(value) => patchStage({ stageName: value })}
          />
          <Field
            label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.stageDescription')}
            value={selectedStage.stageDesc}
            textarea
            disabled={readOnly}
            onChange={(value) => patchStage({ stageDesc: value })}
          />
          <Field
            label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.color')}
            value={selectedStage.stageColor}
            placeholder="#e0f2fe"
            disabled={readOnly}
            onChange={(value) => patchStage({ stageColor: value })}
          />
        </Section>
        <Section
          title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.stageLaneLayout')}
        >
          {stageLayoutDirection === 'horizontal' ? (
            <>
              <Field
                label={workflowText(
                  'flowNodeConfigPanel.FlowNodeConfigPanel.label.horizontalPosition',
                )}
                value={selectedStage.laneX}
                disabled={readOnly}
                onChange={(value) => patchStage({ laneX: value })}
              />
              <Field
                label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.stageLaneWidth')}
                value={selectedStage.laneWidth}
                disabled={readOnly}
                onChange={(value) => patchStage({ laneWidth: value })}
              />
            </>
          ) : (
            <>
              <Field
                label={workflowText(
                  'flowNodeConfigPanel.FlowNodeConfigPanel.label.verticalPosition',
                )}
                value={selectedStage.laneY}
                disabled={readOnly}
                onChange={(value) => patchStage({ laneY: value })}
              />
              <Field
                label={workflowText(
                  'flowNodeConfigPanel.FlowNodeConfigPanel.label.stageLaneHeight',
                )}
                value={selectedStage.laneHeight}
                disabled={readOnly}
                onChange={(value) => patchStage({ laneHeight: value })}
              />
            </>
          )}
        </Section>
        <Section
          title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.timeConstraints')}
        >
          <Field
            label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.timeLimit')}
            value={selectedStage.timeLimit}
            placeholder={workflowText(
              'flowNodeConfigPanel.FlowNodeConfigPanel.placeholder.eG3d4h30m',
            )}
            disabled={readOnly}
            onChange={(value) => patchStage({ timeLimit: value })}
          />
          <SelectField
            label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.overdueAction')}
            value={selectedStage.expireOpt}
            options={EXPIRE_OPTIONS}
            disabled={readOnly}
            onChange={(value) => patchStage({ expireOpt: value })}
          />
          <Field
            label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.warningTime')}
            value={selectedStage.warningParam}
            disabled={readOnly}
            onChange={(value) => patchStage({ warningParam: value })}
          />
          <Field
            label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.api')}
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
          subtitle={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.subtitle.group')}
          icon={<Icon size={14} color="#fff" />}
          iconColor="#64748b"
          ariaLabel={workflowText(
            'flowNodeConfigPanel.FlowNodeConfigPanel.ariaLabel.groupProperties',
          )}
          meta={[
            workflowText('flowNodeConfigPanel.currentComponent', {
              component: toComponentName(nodeType),
            }),
            `ID:${selectedNode.id}`,
          ]}
          variant={variant}
          onClose={onClose}
        >
          <Section
            title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.basicProperties')}
          >
            <Field
              label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.groupName')}
              value={properties.name}
              disabled={readOnly}
              onChange={(value) => patchNode({ name: value, label: value || '分组' })}
            />
            <Field
              label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.groupDescription')}
              value={properties.description}
              textarea
              disabled={readOnly}
              onChange={(value) => patchNode({ description: value })}
            />
          </Section>
          <Section
            title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.entryAndExits')}
          >
            <SelectField
              label={workflowText(
                'flowNodeConfigPanel.FlowNodeConfigPanel.label.internalEntryNode',
              )}
              value={properties.entryNodeId}
              options={nodeOptions}
              disabled={readOnly}
              required
              onChange={(value) => patchNode({ entryNodeId: value })}
            />
          </Section>
          <Section
            title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.exitList')}
            action={
              <button
                type="button"
                className="flow-branch-routes__add"
                title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.action.title.addExit')}
                disabled={readOnly}
                onClick={addExit}
              >
                <Plus size={13} />
                <span>{workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.action.add')}</span>
              </button>
            }
          >
            {exits.length === 0 ? (
              <div className="flow-branch-routes__empty">
                {workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.noExits')}
              </div>
            ) : (
              <div className="flow-group-exits">
                {exits.map((exit, index) => (
                  <div key={exit.id} className="flow-group-exit">
                    <div className="flow-branch-route__header">
                      <div className="flow-branch-route__target">
                        <span>
                          {workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.exit')}
                          {index + 1}
                        </span>
                        <strong>{exit.id}</strong>
                      </div>
                      <button
                        type="button"
                        className="flow-branch-route__delete"
                        title={workflowText(
                          'flowNodeConfigPanel.FlowNodeConfigPanel.title.deleteExit',
                        )}
                        aria-label={workflowText('flowNodeConfigPanel.deleteExit', {
                          index: index + 1,
                        })}
                        disabled={readOnly}
                        onClick={() => removeExit(exit.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <Field
                      label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.exitName')}
                      value={exit.name}
                      placeholder={workflowText('flowNodeConfigPanel.exitFallback', {
                        index: index + 1,
                      })}
                      disabled={readOnly}
                      onChange={(value) => updateExit(exit.id, { name: value })}
                    />
                    <SelectField
                      label={workflowText(
                        'flowNodeConfigPanel.FlowNodeConfigPanel.label.internalExitNode',
                      )}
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
        subtitle={getFlowNodePresentation(definition).label}
        icon={<Icon size={14} color="#fff" />}
        iconColor={definition.color}
        ariaLabel={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.ariaLabel.nodeProperties')}
        meta={[
          workflowText('flowNodeConfigPanel.currentNode', {
            component: toComponentName(realNodeType),
          }),
          `ID:${selectedNode.id}`,
        ]}
        issues={issues}
        variant={variant}
        onClose={onClose}
      >
        <Section
          title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.basicProperties')}
        >
          <Field
            label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.nodeName')}
            value={properties.nodeName}
            onChange={(value) => patchNode({ nodeName: value, label: value || definition.label })}
          />
          <Field
            label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.nodeCode')}
            value={properties.nodeCode}
            placeholder={workflowText(
              'flowNodeConfigPanel.FlowNodeConfigPanel.placeholder.generatedAtRuntimeWhenEmpty',
            )}
            onChange={(value) => patchNode({ nodeCode: value })}
          />
          <Field
            label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.nodeDescription')}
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
          <Section
            title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.businessSettings')}
          >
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
              label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.organization')}
              value={properties.unitExp}
              options={unitExpOptions}
              placeholder={workflowText(
                'flowNodeConfigPanel.FlowNodeConfigPanel.placeholder.enterOrSelectAnExpression',
              )}
              onChange={(value) => patchNode({ unitExp: value })}
            />
            <SelectField
              label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.assignmentMode')}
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
              label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.workflowStages')}
              value={properties.stageCode}
              options={flowStageOptions}
              onChange={(value) => patchNode({ stageCode: value })}
            />
          </Section>
        ) : null}

        {nodeType === 'auto' ? (
          <Section
            title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.businessSettings')}
          >
            <SelectField
              label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.executionMode')}
              value={properties.optType}
              options={AUTO_RUN_TYPE_OPTIONS}
              required
              error={fieldError('optType')}
              onChange={(value) => patchNode({ optType: value })}
            />
            {optType === 'S' ? (
              <FlowExpressionVariablesProvider variables={expressionVariables}>
                <Field
                  label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.script')}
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
                label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.eventCode')}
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
                label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.businessBean')}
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
                label={workflowText(
                  'flowNodeConfigPanel.FlowNodeConfigPanel.label.operationParameters',
                )}
                value={properties.optParam}
                textarea
                required
                error={fieldError('optParam')}
                onChange={(value) => patchNode({ optParam: value })}
              />
            ) : null}
            <SelectField
              label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.workflowStages')}
              value={properties.stageCode}
              options={flowStageOptions}
              onChange={(value) => patchNode({ stageCode: value })}
            />
          </Section>
        ) : null}

        {nodeType === 'synchro' ? (
          <Section
            title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.businessSettings')}
          >
            <SelectField
              label={workflowText(
                'flowNodeConfigPanel.FlowNodeConfigPanel.label.synchronizationMode',
              )}
              value={properties.optType}
              options={SYNC_TYPE_OPTIONS}
              required
              error={fieldError('optType')}
              onChange={(value) => patchNode({ optType: value })}
            />
            {optType === 'T' ? (
              <Field
                label={workflowText(
                  'flowNodeConfigPanel.FlowNodeConfigPanel.label.synchronizationTime',
                )}
                value={properties.syncTimeDesc}
                required
                error={fieldError('syncTimeDesc')}
                onChange={(value) => patchNode({ syncTimeDesc: value })}
              />
            ) : null}
            {optType === 'M' ? (
              <Field
                label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.eventCode')}
                value={properties.messageCode}
                required
                error={fieldError('messageCode')}
                onChange={(value) => patchNode({ messageCode: value })}
              />
            ) : null}
            {optType ? (
              <Field
                label={workflowText(
                  'flowNodeConfigPanel.FlowNodeConfigPanel.label.operationParameters',
                )}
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
          <Section
            title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.businessSettings')}
          >
            <FlowBusinessField
              label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.childWorkflow')}
              source="flow"
              value={properties.subFlowCode}
              required
              error={fieldError('subFlowCode')}
              onChange={(value) => patchNode({ subFlowCode: value })}
            />
            {hasBusinessOperation(properties.subFlowCode) ? (
              <Field
                label={workflowText(
                  'flowNodeConfigPanel.FlowNodeConfigPanel.label.operationParameters',
                )}
                value={properties.optParam}
                textarea
                required
                error={fieldError('optParam')}
                onChange={(value) => patchNode({ optParam: value })}
              />
            ) : null}
            <SelectField
              label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.workflowStages')}
              value={properties.stageCode}
              options={flowStageOptions}
              onChange={(value) => patchNode({ stageCode: value })}
            />
          </Section>
        ) : null}

        {['converge', 'instance'].includes(nodeType) ? (
          <Section
            title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.businessSettings')}
          >
            {nodeType === 'converge' ? (
              <>
                <SelectField
                  label={workflowText(
                    'flowNodeConfigPanel.FlowNodeConfigPanel.label.convergenceCondition',
                  )}
                  value={properties.convergeType}
                  options={CONVERGE_TYPE_OPTIONS}
                  required
                  error={fieldError('convergeType')}
                  onChange={(value) => patchNode({ convergeType: value })}
                />
                {convergeType && convergeType !== 'A' ? (
                  <Field
                    label={workflowText(
                      'flowNodeConfigPanel.FlowNodeConfigPanel.label.convergenceThresholdX',
                    )}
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
                  label={workflowText(
                    'flowNodeConfigPanel.FlowNodeConfigPanel.label.multiInstanceType',
                  )}
                  value={properties.multiInstType}
                  options={MULTI_INST_TYPE_OPTIONS}
                  required
                  error={fieldError('multiInstType')}
                  onChange={(value) => patchNode({ multiInstType: value })}
                />
                {multiInstType === 'D' || multiInstType === 'U' ? (
                  <UnitSuggestField
                    label={workflowText(
                      'flowNodeConfigPanel.FlowNodeConfigPanel.label.organization',
                    )}
                    value={properties.unitExp}
                    options={unitExpOptions}
                    placeholder={workflowText(
                      'flowNodeConfigPanel.FlowNodeConfigPanel.placeholder.enterOrSelectAnExpression',
                    )}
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
                    label={workflowText(
                      'flowNodeConfigPanel.FlowNodeConfigPanel.label.approverListVariableName',
                    )}
                    value={properties.multiInstParam}
                    placeholder={workflowText(
                      'flowNodeConfigPanel.FlowNodeConfigPanel.placeholder.workflowVariableContainingTheApproverListEG',
                    )}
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
          <Section
            title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.timeConstraints')}
          >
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
          <Section
            title={workflowText(
              'flowNodeConfigPanel.FlowNodeConfigPanel.title.notificationSettings',
            )}
          >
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
        : workflowText('flowNodeConfigPanel.title.transitionProperties');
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
        subtitle={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.subtitle.edge')}
        icon={<Link2 size={14} color="#fff" />}
        iconColor="#2563eb"
        ariaLabel={workflowText(
          'flowNodeConfigPanel.FlowNodeConfigPanel.ariaLabel.transitionProperties',
        )}
        variant={variant}
        meta={[
          `ID:${selectedEdge.id}`,
          workflowText('flowNodeConfigPanel.sourceNode', {
            node: getFlowNodeMetaLabel(document, selectedEdge.source),
          }),
          workflowText('flowNodeConfigPanel.targetNode', {
            node: getFlowNodeMetaLabel(document, selectedEdge.target),
          }),
        ]}
        issues={edgeIssues}
        onClose={onClose}
      >
        {isBranchEdge ? (
          <Section
            title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.branchExits')}
          >
            <div className="flow-config__notice">
              {workflowText(
                'flowNodeConfigPanel.FlowNodeConfigPanel.maintainExitNamesAndConditionsInBranchExits',
              )}
            </div>
            <Field
              label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.exitName')}
              value={properties.transName}
              disabled
              onChange={() => undefined}
            />
            <Field
              label={workflowText(
                'flowNodeConfigPanel.FlowNodeConfigPanel.label.conditionExpression',
              )}
              value={properties.transCondition}
              textarea
              disabled
              onChange={() => undefined}
            />
            <Field
              label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.description')}
              value={properties.transDesc}
              textarea
              onChange={(value) => patchEdge({ transDesc: value })}
            />
          </Section>
        ) : (
          <Section
            title={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.title.basicProperties')}
          >
            <Field
              label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.transitionName')}
              value={properties.transName}
              onChange={(value) => patchEdge({ transName: value })}
            />
            <FlowExpressionVariablesProvider variables={expressionVariables}>
              <Field
                label={workflowText(
                  'flowNodeConfigPanel.FlowNodeConfigPanel.label.conditionExpression',
                )}
                value={properties.transCondition}
                textarea
                expression
                required={isParallelEdge}
                error={edgeIssueMap.transCondition}
                onChange={(value) => patchEdge({ transCondition: value })}
              />
            </FlowExpressionVariablesProvider>
            <Field
              label={workflowText('flowNodeConfigPanel.FlowNodeConfigPanel.label.description')}
              value={properties.transDesc}
              textarea
              onChange={(value) => patchEdge({ transDesc: value })}
            />
          </Section>
        )}

        <Section
          title={workflowText(
            'flowNodeConfigPanel.FlowNodeConfigPanel.title.targetNodeTimeConstraint',
          )}
        >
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
