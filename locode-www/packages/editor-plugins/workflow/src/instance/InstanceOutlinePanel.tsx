import { useRefreshWorkflowFormErrors } from '../form-locale';
import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import { i18n } from '@shenbi/i18n/core';
import { getFlowNodePresentation } from '../node-presentation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentType, KeyboardEvent } from 'react';
import {
  App,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Spin,
  Tag,
  TreeSelect,
  Tooltip,
} from 'antd';
import type { TreeSelectProps } from 'antd';
import { TooltipButton } from '@shenbi/editor-ui';
import {
  Bot,
  Circle,
  CircleAlert,
  Edit3,
  GitBranch,
  GitMerge,
  ExternalLink,
  Milestone,
  Play,
  RefreshCw,
  Repeat2,
  RotateCcw,
  Route,
  Send,
  Settings2,
  Split,
  TimerReset,
  Undo2,
  UserRoundCheck,
} from 'lucide-react';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import { extractNodePageBinding, openNodeTaskPage } from '../flow/task-page-link';
import {
  requestFlowNodeProgress,
  useFlowInspectorState,
  usePublishedFlowDocument,
  usePublishedFlowSelection,
} from '../flow-store';
import {
  FLOW_NODE_DEFINITION_BY_TYPE,
  type FlowCanvasNode,
  type FlowDocumentSchema,
  type FlowHostContext,
  type FlowInstanceNodeOperator,
  type FlowInstanceNodeRecord,
  type FlowInstanceOutlineItem,
  type FlowNodeType,
  type FlowRoleOption,
  type FlowUnitOption,
  type FlowUserOption,
  type InstanceNodeStateDraft,
  type InstanceNodeStateModalProps,
  type InstanceNodeSubmitDraft,
  type InstanceNodeSubmitModalProps,
  type InstanceNodeTaskMoveDraft,
  type InstanceNodeTaskMoveModalProps,
  type InstanceOutlinePanelProps,
} from '../types';
import {
  FLOW_INSTANCE_NODE_STATE_OPTIONS,
  getFlowInstanceNodeStateLabel,
  getFlowInstanceNodeStateOption,
} from './instance-runtime';

const NODE_ICONS: Record<FlowNodeType, ComponentType<{ size?: number }>> = {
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

const TASK_ASSIGNED_OPTIONS = [
  {
    value: 'D',
    get label() {
      return workflowText(
        'instanceOutlinePanel.TASK_ASSIGNED_OPTIONS.label.automaticallyMatchByPostRole',
      );
    },
  },
  {
    value: 'S',
    get label() {
      return workflowText('instanceOutlinePanel.TASK_ASSIGNED_OPTIONS.label.staticTaskUsercode');
    },
  },
];

const OUTLINE_NODE_STATE_LABELS: Record<string, string> = {
  get N() {
    return workflowText('instanceOutlinePanel.OUTLINE_NODE_STATE_LABELS.N.normal');
  },
  get B() {
    return workflowText('instanceOutlinePanel.OUTLINE_NODE_STATE_LABELS.B.returned');
  },
  get C() {
    return workflowText('instanceOutlinePanel.OUTLINE_NODE_STATE_LABELS.C.complete');
  },
  get F() {
    return workflowText('instanceOutlinePanel.OUTLINE_NODE_STATE_LABELS.F.forciblyEnded');
  },
  get P() {
    return workflowText('instanceOutlinePanel.OUTLINE_NODE_STATE_LABELS.P.paused');
  },
  get W() {
    return workflowText('instanceOutlinePanel.OUTLINE_NODE_STATE_LABELS.W.waitingForChildWorkflow');
  },
  get S() {
    return workflowText(
      'instanceOutlinePanel.OUTLINE_NODE_STATE_LABELS.S.waitingForPrecedingNodes',
    );
  },
  get T() {
    return workflowText(
      'instanceOutlinePanel.OUTLINE_NODE_STATE_LABELS.T.synchronizationNodeWaitingForAnEvent',
    );
  },
};

function getString(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (value === undefined || value === null) {
    return '';
  }
  return String(value);
}

function getTrimmedString(value: unknown): string {
  return getString(value).trim();
}

function getRecordString(record: Record<string, unknown> | undefined, keys: string[]): string {
  if (!record) {
    return '';
  }
  for (const key of keys) {
    const value = getTrimmedString(record[key]);
    if (value) {
      return value;
    }
  }
  return '';
}

function getRecordNodeId(record: FlowInstanceNodeRecord | undefined): string {
  return getRecordString(record, ['nodeId', 'NODE_ID', 'node_id']);
}

function getRecordNodeInstId(record: FlowInstanceNodeRecord | undefined): string {
  return getRecordString(record, ['nodeInstId', 'NODE_INST_ID', 'node_inst_id']);
}

function getRecordFlowInstId(record: FlowInstanceNodeRecord | undefined): string {
  return getRecordString(record, ['flowInstId', 'FLOW_INST_ID', 'flow_inst_id']);
}

function getRecordNodeName(record: FlowInstanceNodeRecord | undefined): string {
  return getRecordString(record, ['nodeName', 'NODE_NAME', 'node_name', 'nodename']);
}

function getRecordNodeState(record: FlowInstanceNodeRecord | undefined): string {
  return getRecordString(record, ['nodeState', 'NODE_STATE', 'node_state', 'state', 'inststate']);
}

function getRecordUserCode(record: FlowInstanceNodeRecord | undefined): string {
  return getRecordString(record, ['userCode', 'USER_CODE', 'user_code']);
}

function getRecordUserLabel(record: FlowInstanceNodeRecord | undefined): string {
  const userName = getRecordString(record, ['userName', 'USER_NAME', 'user_name', 'users']);
  const userCode = getRecordUserCode(record);
  return userName && userCode && userName !== userCode
    ? `${userName} (${userCode})`
    : userName || userCode;
}

function getRecordUnitLabel(record: FlowInstanceNodeRecord | undefined): string {
  const unitName = getRecordString(record, ['unitName', 'UNIT_NAME', 'unit_name']);
  const unitCode = getRecordString(record, ['unitCode', 'UNIT_CODE', 'unit_code']);
  return unitName && unitCode && unitName !== unitCode
    ? `${unitName} (${unitCode})`
    : unitName || unitCode;
}

function getDocumentNodeLabel(node: {
  properties: Record<string, unknown>;
  type: FlowNodeType;
}): string {
  const definition = FLOW_NODE_DEFINITION_BY_TYPE[node.type];
  return (
    getTrimmedString(node.properties.nodeName) ||
    getTrimmedString(node.properties.label) ||
    getFlowNodePresentation(definition).label
  );
}

function isActiveRecord(record: FlowInstanceNodeRecord | undefined): boolean {
  return getRecordNodeState(record).toUpperCase() === 'N';
}

function formatTime(value: unknown): string {
  if (value === undefined || value === null || value === '') {
    return '';
  }
  const date = value instanceof Date ? value : new Date(value as string | number);
  if (!Number.isNaN(date.getTime())) {
    return date.toLocaleString(i18n.resolvedLanguage);
  }
  return getTrimmedString(value);
}

function getRecordMeta(record: FlowInstanceNodeRecord | undefined): string {
  const user = getRecordUserLabel(record);
  const unit = getRecordUnitLabel(record);
  const time = formatTime(
    record?.startTime ?? record?.createTime ?? record?.lastUpdateTime ?? record?.deadlineTime,
  );
  return [user, unit, time].filter(Boolean).join(' · ');
}

function buildRecordOptions(result: Record<string, string>): FlowRoleOption[] {
  return Object.entries(result)
    .map(([value, label]) => ({
      value,
      label: label.trim() || value,
    }))
    .sort((left, right) => left.value.localeCompare(right.value));
}

function formatUserLabel(option: FlowUserOption): string {
  const userName = getTrimmedString(option.userName || option.label);
  const loginName = getTrimmedString(option.loginName);
  const userCode = getTrimmedString(option.userCode || option.value);
  const name = userName || loginName || userCode;
  const account = loginName || userCode;
  return name && account && name !== account ? `${name} (${account})` : name || account;
}

function formatOperatorLabel(operator: FlowInstanceNodeOperator): string {
  const userName = getTrimmedString(operator.userName);
  const userCode = getTrimmedString(operator.userCode);
  const unitName = getTrimmedString(operator.unitName);
  const roleName = getTrimmedString(operator.roleName);
  const name =
    userName && userCode && userName !== userCode
      ? `${userName} (${userCode})`
      : userName || userCode;
  return [name, unitName, roleName].filter(Boolean).join(' / ');
}

function buildUnitTree(rows: FlowUnitOption[]): FlowUnitOption[] {
  const map = new Map<string, FlowUnitOption>();
  const roots: FlowUnitOption[] = [];

  for (const row of rows) {
    const unitCode = getTrimmedString(row.unitCode || row.value);
    if (!unitCode) {
      continue;
    }
    map.set(unitCode, {
      ...row,
      value: unitCode,
      label: getTrimmedString(row.label || row.unitName || unitCode),
      unitCode,
      unitName: getTrimmedString(row.unitName || row.label || unitCode),
      children: [],
    });
  }

  for (const item of map.values()) {
    const parentUnit = getTrimmedString(item.parentUnit);
    const parent = parentUnit ? map.get(parentUnit) : undefined;
    if (parent && parent !== item) {
      parent.children = [...(parent.children ?? []), item];
    } else {
      roots.push(item);
    }
  }

  const stripEmptyChildren = (item: FlowUnitOption): FlowUnitOption => {
    const children = (item.children ?? []).map(stripEmptyChildren);
    const { children: _children, ...rest } = item;
    return children.length > 0 ? { ...rest, children } : rest;
  };

  return roots.map(stripEmptyChildren);
}

function ensureOption(options: FlowRoleOption[], currentValue: string): FlowRoleOption[] {
  const value = currentValue.trim();
  if (!value || options.some((option) => option.value === value)) {
    return options;
  }
  return [...options, { value, label: value }];
}

function buildUserSelectOptions(
  userOptions: FlowUserOption[],
  operatorOptions: FlowInstanceNodeOperator[] = [],
  currentValue = '',
): FlowRoleOption[] {
  const map = new Map<string, FlowRoleOption>();
  for (const item of userOptions) {
    const value = getTrimmedString(item.userCode || item.value);
    if (!value) {
      continue;
    }
    map.set(value, { value, label: formatUserLabel(item) });
  }
  for (const operator of operatorOptions) {
    const value = getTrimmedString(operator.userCode);
    if (!value || map.has(value)) {
      continue;
    }
    map.set(value, { value, label: formatOperatorLabel(operator) || value });
  }
  const current = currentValue.trim();
  if (current && !map.has(current)) {
    map.set(current, { value: current, label: current });
  }
  return Array.from(map.values());
}

function buildNodeOperationPayload(record: FlowInstanceNodeRecord, fallbackFlowInstId?: string) {
  const nodeInstId = getRecordNodeInstId(record);
  if (!nodeInstId) {
    return undefined;
  }
  const flowInstId = getRecordFlowInstId(record) || fallbackFlowInstId || '';
  const nodeId = getRecordNodeId(record);
  return {
    nodeInstId,
    ...(flowInstId ? { flowInstId } : {}),
    ...(nodeId ? { nodeId } : {}),
  };
}

function buildOutlineItems(
  document: FlowDocumentSchema | undefined,
  records: FlowInstanceNodeRecord[],
  runtimeNodes: FlowCanvasNode[],
): FlowInstanceOutlineItem[] {
  const recordsByNodeId = new Map<string, FlowInstanceNodeRecord[]>();
  const runtimeNodesByNodeId = new Map(runtimeNodes.map((node) => [node.id, node]));
  const consumedRecords = new Set<FlowInstanceNodeRecord>();

  for (const record of records) {
    const nodeId = getRecordNodeId(record);
    if (!nodeId) {
      continue;
    }
    const nextRecords = recordsByNodeId.get(nodeId) ?? [];
    nextRecords.push(record);
    recordsByNodeId.set(nodeId, nextRecords);
  }

  const items: FlowInstanceOutlineItem[] = [];
  for (const node of document?.nodes ?? []) {
    const definition = FLOW_NODE_DEFINITION_BY_TYPE[node.type];
    const documentLabel = getDocumentNodeLabel(node);
    const nodeRecords = recordsByNodeId.get(node.id) ?? [];
    const runtimeNode = runtimeNodesByNodeId.get(node.id);
    if (nodeRecords.length === 0) {
      items.push({
        id: node.id,
        nodeId: node.id,
        nodeType: node.type,
        label: documentLabel,
        typeLabel: getFlowNodePresentation(definition).label,
        runtimeState: runtimeNode?.data.instance?.state,
        documentNode: node,
      });
      continue;
    }
    nodeRecords.forEach((record, index) => {
      consumedRecords.add(record);
      const nodeInstId = getRecordNodeInstId(record);
      items.push({
        id: nodeInstId || `${node.id}:${index}`,
        nodeId: node.id,
        nodeType: node.type,
        label: getRecordNodeName(record) || documentLabel,
        typeLabel:
          nodeRecords.length > 1
            ? `${getFlowNodePresentation(definition).label} #${index + 1}`
            : getFlowNodePresentation(definition).label,
        runtimeState: runtimeNode?.data.instance?.state,
        record,
        documentNode: node,
      });
    });
  }

  records.forEach((record, index) => {
    if (consumedRecords.has(record)) {
      return;
    }
    const nodeInstId = getRecordNodeInstId(record);
    const nodeId = getRecordNodeId(record) || nodeInstId || `runtime-node-${index + 1}`;
    items.push({
      id: nodeInstId || nodeId,
      nodeId,
      nodeType: 'commonly',
      label: getRecordNodeName(record) || nodeId,
      get typeLabel() {
        return workflowText('instanceOutlinePanel.buildOutlineItems.typeLabel.runNode');
      },
      record,
      missingRuntime: true,
    });
  });

  return items;
}

function InstanceStateTag({ value }: { value?: string | undefined }) {
  const locale = useCurrentLocale();
  const option = getFlowInstanceNodeStateOption(value);
  const label = option
    ? (OUTLINE_NODE_STATE_LABELS[option.value] ?? option.label)
    : getFlowInstanceNodeStateLabel(value, workflowText('instanceOutlinePanel.label.notRun'));
  return (
    <Tag
      className="flow-outline__state-tag"
      {...(option?.color ? { color: option.color } : {})}
      variant="filled"
    >
      {label}
    </Tag>
  );
}

function InstanceNodeStateModal({
  open,
  record,
  pluginContext,
  onCancel,
  onSubmitted,
}: InstanceNodeStateModalProps) {
  const locale = useCurrentLocale();
  const { message } = App.useApp();
  const [form] = Form.useForm<InstanceNodeStateDraft>();
  useRefreshWorkflowFormErrors(form);
  const [submitting, setSubmitting] = useState(false);

  const handleOk = useCallback(async () => {
    if (!pluginContext || !record) {
      message.error(
        workflowText('instanceOutlinePanel.handleOk.theCurrentHostDoesNotProvideNodeOperations'),
      );
      return;
    }
    const payload = buildNodeOperationPayload(record);
    if (!payload) {
      message.error(workflowText('instanceOutlinePanel.handleOk.nodeInstanceIdCannotBeEmpty'));
      return;
    }
    try {
      const values = await form.validateFields();
      const newState = getTrimmedString(values.newState);
      if (!newState) {
        message.error(workflowText('instanceOutlinePanel.handleOk.selectANewNodeState'));
        return;
      }
      setSubmitting(true);
      await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.updateInstanceNodeState, {
        ...payload,
        newState,
      });
      message.success(workflowText('instanceOutlinePanel.handleOk.nodeStateUpdated'));
      await onSubmitted();
      onCancel();
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        return;
      }
      message.error(
        error instanceof Error
          ? error.message
          : workflowText('instanceOutlinePanel.handleOk.nodeStateUpdateFailed'),
      );
    } finally {
      setSubmitting(false);
    }
  }, [form, message, onCancel, onSubmitted, pluginContext, record]);

  return (
    <Modal
      mask={{ blur: true, closable: false }}
      title={workflowText('instanceOutlinePanel.InstanceNodeStateModal.title.changeNodeState')}
      open={open}
      centered
      confirmLoading={submitting}
      okButtonProps={{ disabled: !pluginContext || !record }}
      onOk={() => void handleOk()}
      onCancel={onCancel}
      forceRender
      destroyOnHidden
    >
      <Form
        form={form}
        labelCol={{ span: 4 }}
        initialValues={{ newState: getRecordNodeState(record) || undefined }}
      >
        <Form.Item
          label={workflowText('instanceOutlinePanel.InstanceNodeStateModal.label.nodeName')}
        >
          <span>
            {getRecordNodeName(record) ||
              workflowText('instanceOutlinePanel.InstanceNodeStateModal.unnamedNode')}
          </span>
        </Form.Item>
        <Form.Item
          label={workflowText('instanceOutlinePanel.InstanceNodeStateModal.label.currentState')}
        >
          <InstanceStateTag value={getRecordNodeState(record)} />
        </Form.Item>
        <Form.Item
          name="newState"
          label={workflowText('instanceOutlinePanel.InstanceNodeStateModal.label.newState')}
          rules={[
            {
              required: true,
              get message() {
                return workflowText(
                  'instanceOutlinePanel.InstanceNodeStateModal.rules.message.selectANewNodeState',
                );
              },
            },
          ]}
        >
          <Select
            options={FLOW_INSTANCE_NODE_STATE_OPTIONS.filter(
              (option) => option.value.length === 1,
            ).map(({ value, label }) => ({
              value,
              label: OUTLINE_NODE_STATE_LABELS[value] ?? label,
            }))}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/** 节点是否处于"已超时处理"终态（timerStatus=E），可重触发计时（R-C 死信人工重触发） */
function isExpiredTimerNode(record: FlowInstanceNodeRecord): boolean {
  const raw = record as Record<string, unknown>;
  const timerStatus = raw.timerStatus ?? raw.timer_status ?? raw.TIMER_STATUS;
  return typeof timerStatus === 'string' && timerStatus.trim().toUpperCase() === 'E';
}

function InstanceNodeTaskMoveModal({
  open,
  record,
  pluginContext,
  applicationId,
  currentUserCode,
  userOptions,
  unitOptions,
  roleTypeOptions,
  onCancel,
  onSubmitted,
}: InstanceNodeTaskMoveModalProps) {
  const locale = useCurrentLocale();
  const { message } = App.useApp();
  const [form] = Form.useForm<InstanceNodeTaskMoveDraft>();
  useRefreshWorkflowFormErrors(form);
  const [operatorOptions, setOperatorOptions] = useState<FlowInstanceNodeOperator[]>([]);
  const [operatorsLoading, setOperatorsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const unitTree = useMemo<NonNullable<TreeSelectProps['treeData']>>(
    () => buildUnitTree(unitOptions) as NonNullable<TreeSelectProps['treeData']>,
    [unitOptions],
  );
  const userSelectOptions = useMemo(
    () => buildUserSelectOptions(userOptions, operatorOptions, getRecordUserCode(record)),
    [operatorOptions, record, userOptions],
  );
  const effectiveRoleTypeOptions = useMemo(
    () =>
      ensureOption(
        roleTypeOptions,
        getRecordString(record, ['roleType', 'ROLE_TYPE', 'role_type']),
      ),
    [record, roleTypeOptions],
  );
  const operatorText = useMemo(
    () => operatorOptions.map(formatOperatorLabel).filter(Boolean).join('，'),
    [operatorOptions],
  );

  useEffect(() => {
    if (!open || !pluginContext || !record || !applicationId) {
      setOperatorOptions([]);
      return undefined;
    }
    const payload = buildNodeOperationPayload(record);
    if (!payload) {
      setOperatorOptions([]);
      return undefined;
    }
    let cancelled = false;
    setOperatorsLoading(true);
    void executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listInstanceNodeOperators, {
      ...payload,
      applicationId,
    })
      .then((operators) => {
        if (!cancelled) {
          setOperatorOptions(operators);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setOperatorOptions([]);
          message.error(
            error instanceof Error
              ? error.message
              : workflowText(
                  'instanceOutlinePanel.InstanceNodeTaskMoveModal.failedToLoadNodeOperators',
                ),
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setOperatorsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [applicationId, message, open, pluginContext, record]);

  const handleOk = useCallback(async () => {
    if (!pluginContext || !record || !applicationId) {
      message.error(
        workflowText('instanceOutlinePanel.handleOk.theCurrentHostDoesNotProvideNodeOperations'),
      );
      return;
    }
    const payload = buildNodeOperationPayload(record);
    if (!payload) {
      message.error(workflowText('instanceOutlinePanel.handleOk.nodeInstanceIdCannotBeEmpty'));
      return;
    }
    try {
      const values = await form.validateFields();
      const toUser = getTrimmedString(values.toUser);
      if (!toUser) {
        message.error(workflowText('instanceOutlinePanel.handleOk.selectATargetOperator'));
        return;
      }
      setSubmitting(true);
      await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.moveInstanceNodeTasks, {
        ...payload,
        applicationId,
        nodeInstIds: [payload.nodeInstId],
        fromUser: getRecordUserCode(record),
        toUser,
        ...(getTrimmedString(values.taskAssigned)
          ? { taskAssigned: getTrimmedString(values.taskAssigned) }
          : {}),
        ...(getTrimmedString(values.unitCode)
          ? { unitCode: getTrimmedString(values.unitCode) }
          : {}),
        ...(getTrimmedString(values.roleType)
          ? { roleType: getTrimmedString(values.roleType) }
          : {}),
        ...(getTrimmedString(values.roleCode)
          ? { roleCode: getTrimmedString(values.roleCode) }
          : {}),
        ...(getTrimmedString(values.moveDesc)
          ? { moveDesc: getTrimmedString(values.moveDesc) }
          : {}),
      });
      message.success(workflowText('instanceOutlinePanel.handleOk.operatorChanged'));
      await onSubmitted();
      onCancel();
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        return;
      }
      message.error(
        error instanceof Error
          ? error.message
          : workflowText('instanceOutlinePanel.handleOk.operatorChangeFailed'),
      );
    } finally {
      setSubmitting(false);
    }
  }, [applicationId, currentUserCode, form, message, onCancel, onSubmitted, pluginContext, record]);

  return (
    <Modal
      mask={{ blur: true, closable: false }}
      title={workflowText('instanceOutlinePanel.InstanceNodeTaskMoveModal.title.modifyNode')}
      open={open}
      centered
      confirmLoading={submitting}
      okButtonProps={{ disabled: !pluginContext || !record || !applicationId }}
      onOk={() => void handleOk()}
      onCancel={onCancel}
      forceRender
      destroyOnHidden
    >
      <div className="flow-outline__modal-hint">
        {operatorsLoading
          ? workflowText('instanceOutlinePanel.InstanceNodeTaskMoveModal.loadingCurrentOperators')
          : operatorText
            ? workflowText('instanceOutlinePanel.currentOperators', { operators: operatorText })
            : workflowText(
                'instanceOutlinePanel.InstanceNodeTaskMoveModal.noCurrentOperatorInformation',
              )}
      </div>
      <Form
        form={form}
        labelCol={{ span: 4 }}
        initialValues={{
          taskAssigned: getRecordString(record, ['taskAssigned', 'TASK_ASSIGNED', 'task_assign']),
          unitCode: getRecordString(record, ['unitCode', 'UNIT_CODE', 'unit_code']),
          roleType: getRecordString(record, ['roleType', 'ROLE_TYPE', 'role_type']),
          roleCode: getRecordString(record, ['roleCode', 'ROLE_CODE', 'role_code']),
          toUser: getRecordUserCode(record),
          moveDesc: '',
        }}
      >
        <Form.Item
          label={workflowText('instanceOutlinePanel.InstanceNodeTaskMoveModal.label.nodeName')}
        >
          <span>
            {getRecordNodeName(record) ||
              workflowText('instanceOutlinePanel.InstanceNodeTaskMoveModal.unnamedNode')}
          </span>
        </Form.Item>
        <Form.Item
          label={workflowText('instanceOutlinePanel.InstanceNodeTaskMoveModal.label.currentState')}
        >
          <InstanceStateTag value={getRecordNodeState(record)} />
        </Form.Item>
        <Form.Item
          name="taskAssigned"
          label={workflowText(
            'instanceOutlinePanel.InstanceNodeTaskMoveModal.label.assignmentType',
          )}
        >
          <Select allowClear options={TASK_ASSIGNED_OPTIONS} />
        </Form.Item>
        <Form.Item
          name="unitCode"
          label={workflowText('instanceOutlinePanel.InstanceNodeTaskMoveModal.label.organization')}
        >
          <TreeSelect
            showSearch
            allowClear
            treeDefaultExpandAll
            treeNodeFilterProp="label"
            treeData={unitTree}
            fieldNames={{ value: 'value', label: 'label', children: 'children' }}
          />
        </Form.Item>
        <Form.Item
          name="roleType"
          label={workflowText('instanceOutlinePanel.InstanceNodeTaskMoveModal.label.roleType')}
        >
          <Select allowClear options={effectiveRoleTypeOptions} />
        </Form.Item>
        <Form.Item
          name="roleCode"
          label={workflowText('instanceOutlinePanel.InstanceNodeTaskMoveModal.label.roleCode')}
        >
          <Input allowClear />
        </Form.Item>
        <Form.Item
          name="toUser"
          label={workflowText(
            'instanceOutlinePanel.InstanceNodeTaskMoveModal.label.targetPersonnel',
          )}
          rules={[
            {
              required: true,
              get message() {
                return workflowText(
                  'instanceOutlinePanel.InstanceNodeTaskMoveModal.rules.message.selectTargetPersonnel',
                );
              },
            },
          ]}
        >
          <Select showSearch allowClear optionFilterProp="label" options={userSelectOptions} />
        </Form.Item>
        <Form.Item
          name="moveDesc"
          label={workflowText(
            'instanceOutlinePanel.InstanceNodeTaskMoveModal.label.changeDescription',
          )}
        >
          <Input.TextArea rows={3} maxLength={200} showCount />
        </Form.Item>
      </Form>
    </Modal>
  );
}

function InstanceNodeSubmitModal({
  open,
  record,
  pluginContext,
  userOptions,
  unitOptions,
  onCancel,
  onSubmitted,
}: InstanceNodeSubmitModalProps) {
  const locale = useCurrentLocale();
  const { message } = App.useApp();
  const [form] = Form.useForm<InstanceNodeSubmitDraft>();
  useRefreshWorkflowFormErrors(form);
  const [submitting, setSubmitting] = useState(false);
  const unitTree = useMemo<NonNullable<TreeSelectProps['treeData']>>(
    () => buildUnitTree(unitOptions) as NonNullable<TreeSelectProps['treeData']>,
    [unitOptions],
  );
  const userSelectOptions = useMemo(
    () => buildUserSelectOptions(userOptions, [], getRecordUserCode(record)),
    [record, userOptions],
  );

  const handleOk = useCallback(async () => {
    if (!pluginContext || !record) {
      message.error(
        workflowText('instanceOutlinePanel.handleOk.theCurrentHostDoesNotProvideNodeOperations'),
      );
      return;
    }
    const payload = buildNodeOperationPayload(record);
    if (!payload) {
      message.error(workflowText('instanceOutlinePanel.handleOk.nodeInstanceIdCannotBeEmpty'));
      return;
    }
    try {
      const values = await form.validateFields();
      const userCode = getTrimmedString(values.userCode);
      if (!userCode) {
        message.error(workflowText('instanceOutlinePanel.handleOk.selectASubmittingUser'));
        return;
      }
      setSubmitting(true);
      await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.submitInstanceNode, {
        ...payload,
        userCode,
        ...(getTrimmedString(values.unitCode)
          ? { unitCode: getTrimmedString(values.unitCode) }
          : {}),
        variables: values.variables ?? {},
        stages: values.stages ?? {},
        flowRoleUsers: values.flowRoleUsers ?? {},
        flowOrganizes: values.flowOrganizes ?? {},
      });
      message.success(workflowText('instanceOutlinePanel.handleOk.nodeSubmitted'));
      await onSubmitted();
      onCancel();
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        return;
      }
      message.error(
        error instanceof Error
          ? error.message
          : workflowText('instanceOutlinePanel.handleOk.nodeSubmissionFailed'),
      );
    } finally {
      setSubmitting(false);
    }
  }, [form, message, onCancel, onSubmitted, pluginContext, record]);

  return (
    <Modal
      mask={{ blur: true, closable: false }}
      title={workflowText('instanceOutlinePanel.InstanceNodeSubmitModal.title.debugWorkflow')}
      open={open}
      centered
      confirmLoading={submitting}
      okButtonProps={{ disabled: !pluginContext || !record }}
      onOk={() => void handleOk()}
      onCancel={onCancel}
      forceRender
      destroyOnHidden
    >
      <Form
        form={form}
        labelCol={{ span: 4 }}
        initialValues={{
          userCode: getRecordUserCode(record),
          unitCode: getRecordString(record, ['unitCode', 'UNIT_CODE', 'unit_code']),
        }}
      >
        <Form.Item
          name="userCode"
          label={workflowText('instanceOutlinePanel.InstanceNodeSubmitModal.label.submittingUser')}
          rules={[
            {
              required: true,
              get message() {
                return workflowText(
                  'instanceOutlinePanel.InstanceNodeSubmitModal.rules.message.selectASubmittingUser',
                );
              },
            },
          ]}
        >
          <Select showSearch allowClear optionFilterProp="label" options={userSelectOptions} />
        </Form.Item>
        <Form.Item
          name="unitCode"
          label={workflowText('instanceOutlinePanel.InstanceNodeSubmitModal.label.organization')}
        >
          <TreeSelect
            showSearch
            allowClear
            treeDefaultExpandAll
            treeNodeFilterProp="label"
            treeData={unitTree}
            fieldNames={{ value: 'value', label: 'label', children: 'children' }}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export function InstanceOutlinePanel({ context }: InstanceOutlinePanelProps) {
  const locale = useCurrentLocale();
  const { message } = App.useApp();
  const inspectorState = useFlowInspectorState();
  const fileId = context.file?.id ?? inspectorState.fileId;
  const publishedDocument = usePublishedFlowDocument(fileId);
  const selection = usePublishedFlowSelection(fileId);
  const pluginContext = context.environment?.pluginContext;
  const document = publishedDocument ?? inspectorState.document;
  const runtimeNodes = inspectorState.runtimeNodes ?? [];
  const flowInstId = getTrimmedString(inspectorState.flowInstId || document?.attrs?.flowInstId);
  const [nodeRecords, setNodeRecords] = useState<FlowInstanceNodeRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [hostContext, setHostContext] = useState<FlowHostContext>({});
  const [userOptions, setUserOptions] = useState<FlowUserOption[]>([]);
  const [unitOptions, setUnitOptions] = useState<FlowUnitOption[]>([]);
  const [roleTypeOptions, setRoleTypeOptions] = useState<FlowRoleOption[]>([]);
  const [stateRecord, setStateRecord] = useState<FlowInstanceNodeRecord | undefined>();
  const [moveRecord, setMoveRecord] = useState<FlowInstanceNodeRecord | undefined>();
  const [submitRecord, setSubmitRecord] = useState<FlowInstanceNodeRecord | undefined>();
  const [operatingKey, setOperatingKey] = useState('');
  const requestSeqRef = useRef(0);
  const onInstanceRefresh = inspectorState.onInstanceRefresh;

  const handleOpenTaskPage = useCallback(
    async (record: FlowInstanceNodeRecord, viewMode = false) => {
      if (!pluginContext) {
        return;
      }
      try {
        const opened = await openNodeTaskPage(pluginContext, record, { viewMode });
        if (!opened) {
          message.warning(
            workflowText(
              'instanceOutlinePanel.handleOpenTaskPage.thisNodeHasNoBusinessPageBindingOr',
            ),
          );
        }
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : workflowText(
                'instanceOutlinePanel.handleOpenTaskPage.thisNodeHasNoBusinessPageBindingOr',
              ),
        );
      }
    },
    [message, pluginContext],
  );

  const loadNodeRecords = useCallback(async () => {
    if (!pluginContext || !flowInstId) {
      setNodeRecords([]);
      return;
    }
    const requestSeq = ++requestSeqRef.current;
    setLoading(true);
    setLoadError('');
    try {
      const records = await executeFlowHostCommand(
        pluginContext,
        FLOW_HOST_COMMAND_IDS.listInstanceNodes,
        { flowInstId },
      );
      if (requestSeqRef.current === requestSeq) {
        setNodeRecords(records);
      }
    } catch (error) {
      if (requestSeqRef.current !== requestSeq) {
        return;
      }
      const nextMessage =
        error instanceof Error
          ? error.message
          : workflowText('instanceOutlinePanel.nextMessage.failedToLoadNodeInstances');
      setNodeRecords([]);
      setLoadError(nextMessage);
      message.error(nextMessage);
    } finally {
      if (requestSeqRef.current === requestSeq) {
        setLoading(false);
      }
    }
  }, [flowInstId, message, pluginContext]);

  /** R-C 死信重触发：节点计时置回 T（下轮 listExpire* 重扫重试） */
  const handleResetNodeTimer = useCallback(
    async (record: FlowInstanceNodeRecord) => {
      if (!pluginContext) {
        return;
      }
      const nodeInstId = getTrimmedString(
        record.nodeInstId ?? record.nodeInstID ?? (record as Record<string, unknown>).node_inst_id,
      );
      if (!nodeInstId) {
        return;
      }
      setOperatingKey(`resetTimer:${nodeInstId}`);
      try {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.resetNodeTimer, {
          nodeInstId,
        });
        message.success(
          workflowText(
            'instanceOutlinePanel.handleResetNodeTimer.timerRetriggeredWaitingForTheNextScheduledRetry',
          ),
        );
        loadNodeRecords();
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : workflowText('instanceOutlinePanel.handleResetNodeTimer.retriggerFailed'),
        );
      } finally {
        setOperatingKey('');
      }
    },
    [loadNodeRecords, message, pluginContext],
  );

  const handleOperationSubmitted = useCallback(async () => {
    await onInstanceRefresh?.();
    await loadNodeRecords();
  }, [loadNodeRecords, onInstanceRefresh]);

  useEffect(() => {
    void loadNodeRecords();
  }, [inspectorState.instanceRefreshVersion, loadNodeRecords]);

  useEffect(() => {
    if (!pluginContext) {
      setHostContext({});
      setUserOptions([]);
      setUnitOptions([]);
      setRoleTypeOptions([]);
      return undefined;
    }
    let cancelled = false;
    setLookupLoading(true);
    void Promise.allSettled([
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.getModuleContext, undefined),
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listUsers, undefined),
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listUnits, undefined),
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listRoleTypes, undefined),
    ])
      .then(([contextResult, usersResult, unitsResult, roleTypesResult]) => {
        if (cancelled) {
          return;
        }
        if (contextResult.status === 'fulfilled') {
          setHostContext(contextResult.value);
        } else {
          setHostContext({});
        }
        if (usersResult.status === 'fulfilled') {
          setUserOptions(usersResult.value);
        } else {
          setUserOptions([]);
        }
        if (unitsResult.status === 'fulfilled') {
          setUnitOptions(unitsResult.value);
        } else {
          setUnitOptions([]);
        }
        if (roleTypesResult.status === 'fulfilled') {
          setRoleTypeOptions(buildRecordOptions(roleTypesResult.value));
        } else {
          setRoleTypeOptions([]);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHostContext({});
          setUserOptions([]);
          setUnitOptions([]);
          setRoleTypeOptions([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLookupLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pluginContext]);

  const outlineItems = useMemo(
    () => buildOutlineItems(document, nodeRecords, runtimeNodes),
    [document, nodeRecords, runtimeNodes, locale],
  );

  const handleRowActivate = useCallback(
    (nodeId: string) => {
      requestFlowNodeProgress(fileId, nodeId);
    },
    [fileId],
  );

  const handleRowKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>, nodeId: string) => {
      if (event.key !== 'Enter' && event.key !== ' ') {
        return;
      }
      event.preventDefault();
      handleRowActivate(nodeId);
    },
    [handleRowActivate],
  );

  const handleRollback = useCallback(
    async (record: FlowInstanceNodeRecord) => {
      if (!pluginContext) {
        message.error(
          workflowText(
            'instanceOutlinePanel.handleRollback.theCurrentHostDoesNotProvideNodeOperations',
          ),
        );
        return;
      }
      const payload = buildNodeOperationPayload(record, flowInstId);
      if (!payload) {
        message.error(
          workflowText('instanceOutlinePanel.handleRollback.nodeInstanceIdCannotBeEmpty'),
        );
        return;
      }
      const key = `rollback:${payload.nodeInstId}`;
      setOperatingKey(key);
      try {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.rollbackInstanceNode, {
          ...payload,
          managerUserCode: hostContext.userCode || getRecordUserCode(record),
        });
        message.success(workflowText('instanceOutlinePanel.handleRollback.nodeReturned'));
        await handleOperationSubmitted();
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : workflowText('instanceOutlinePanel.handleRollback.nodeReturnFailed'),
        );
      } finally {
        setOperatingKey('');
      }
    },
    [flowInstId, handleOperationSubmitted, hostContext.userCode, message, pluginContext],
  );

  const handleReset = useCallback(
    async (record: FlowInstanceNodeRecord) => {
      if (!pluginContext) {
        message.error(
          workflowText(
            'instanceOutlinePanel.handleReset.theCurrentHostDoesNotProvideNodeOperations',
          ),
        );
        return;
      }
      const payload = buildNodeOperationPayload(record, flowInstId);
      if (!payload) {
        message.error(workflowText('instanceOutlinePanel.handleReset.nodeInstanceIdCannotBeEmpty'));
        return;
      }
      const key = `reset:${payload.nodeInstId}`;
      setOperatingKey(key);
      try {
        await executeFlowHostCommand(
          pluginContext,
          FLOW_HOST_COMMAND_IDS.resetInstanceNode,
          payload,
        );
        message.success(workflowText('instanceOutlinePanel.handleReset.nodeRerun'));
        await handleOperationSubmitted();
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : workflowText('instanceOutlinePanel.handleReset.nodeRerunFailed'),
        );
      } finally {
        setOperatingKey('');
      }
    },
    [flowInstId, handleOperationSubmitted, message, pluginContext],
  );

  if (!document && !nodeRecords.length) {
    return (
      <div className="flow-outline">
        <div className="flow-outline__empty">
          {workflowText(
            'instanceOutlinePanel.InstanceOutlinePanel.openAWorkflowInstanceToViewItsNode',
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="flow-outline">
        <div className="flow-outline__header">
          <div className="flow-outline__section-title">
            {workflowText('instanceOutlinePanel.InstanceOutlinePanel.instanceOutline')}
          </div>
          <TooltipButton
            label={workflowText(
              'instanceOutlinePanel.InstanceOutlinePanel.label.refreshNodeInstances',
            )}
            className="flow-outline__refresh"
            disabled={loading || lookupLoading}
            onClick={() => void loadNodeRecords()}
          >
            <RefreshCw
              size={13}
              className={loading || lookupLoading ? 'flow-outline__spin' : undefined}
            />
          </TooltipButton>
        </div>
        {loadError ? (
          <div className="flow-outline__notice" role="alert">
            <CircleAlert size={14} />
            <span>{loadError}</span>
          </div>
        ) : null}
        <Spin spinning={loading && outlineItems.length === 0} size="small">
          {outlineItems.length > 0 ? (
            <div className="flow-outline__list">
              {outlineItems.map((item) => {
                const Icon = NODE_ICONS[item.nodeType];
                const isSelected = selection.kind === 'node' && selection.id === item.nodeId;
                const record = item.record;
                const nodeInstId = getRecordNodeInstId(record);
                const state = getRecordNodeState(record);
                const displayState = state || item.runtimeState;
                const active = isActiveRecord(record);
                const taskPage = record
                  ? extractNodePageBinding(record, { viewMode: !active })
                  : null;
                const meta = getRecordMeta(record);
                const hasNodeActions = Boolean(record && nodeInstId);
                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    className={`flow-outline__row${hasNodeActions ? ' flow-outline__row--with-actions' : ''}${isSelected ? ' flow-outline__row--selected' : ''}${item.missingRuntime ? ' flow-outline__row--warning' : ''}`}
                    title={item.label}
                    aria-pressed={isSelected}
                    onClick={() => handleRowActivate(item.nodeId)}
                    onKeyDown={(event) => handleRowKeyDown(event, item.nodeId)}
                  >
                    <span className="flow-outline__row-main">
                      <span className="flow-outline__icon">
                        <Icon size={14} />
                      </span>
                      <span className="flow-outline__content">
                        <span className="flow-outline__label">{item.label}</span>
                        <span className="flow-outline__type">
                          {item.typeLabel}
                          {meta
                            ? ` · ${meta}`
                            : record
                              ? ''
                              : workflowText(
                                  'instanceOutlinePanel.InstanceOutlinePanel.noInstanceCreated',
                                )}
                        </span>
                      </span>
                      <InstanceStateTag value={displayState} />
                      {item.missingRuntime ? (
                        <Tooltip
                          title={workflowText(
                            'instanceOutlinePanel.InstanceOutlinePanel.title.runningNodesDoNotMatchTheCurrentWorkflow',
                          )}
                        >
                          <CircleAlert className="flow-outline__warning" size={13} />
                        </Tooltip>
                      ) : null}
                    </span>
                    {record && nodeInstId ? (
                      <span className="flow-outline__actions">
                        {taskPage ? (
                          <TooltipButton
                            label={workflowText(
                              taskPage.mode === 'view'
                                ? 'instanceOutlinePanel.InstanceOutlinePanel.label.viewTaskPage'
                                : 'instanceOutlinePanel.InstanceOutlinePanel.label.taskPage',
                            )}
                            className="flow-outline__action"
                            onClick={() => void handleOpenTaskPage(record, !active)}
                          >
                            <ExternalLink size={13} />
                          </TooltipButton>
                        ) : null}
                        {active ? (
                          <>
                            <Popconfirm
                              title={workflowText('instanceOutlinePanel.confirmReturnNode', {
                                name: item.label,
                              })}
                              placement="left"
                              okButtonProps={{ danger: true, size: 'small' }}
                              cancelButtonProps={{ size: 'small' }}
                              onConfirm={() => handleRollback(record)}
                            >
                              <TooltipButton
                                label={workflowText(
                                  'instanceOutlinePanel.InstanceOutlinePanel.label.return',
                                )}
                                className="flow-outline__action"
                                disabled={operatingKey === `rollback:${nodeInstId}`}
                              >
                                <Undo2 size={13} />
                              </TooltipButton>
                            </Popconfirm>
                            <TooltipButton
                              label={workflowText(
                                'instanceOutlinePanel.InstanceOutlinePanel.label.modify',
                              )}
                              className="flow-outline__action"
                              onClick={() => setMoveRecord(record)}
                            >
                              <Edit3 size={13} />
                            </TooltipButton>
                            <TooltipButton
                              label={workflowText(
                                'instanceOutlinePanel.InstanceOutlinePanel.label.debug',
                              )}
                              className="flow-outline__action flow-outline__action--danger"
                              onClick={() => setSubmitRecord(record)}
                            >
                              <Send size={13} />
                            </TooltipButton>
                            <TooltipButton
                              label={workflowText(
                                'instanceOutlinePanel.InstanceOutlinePanel.label.changeState',
                              )}
                              className="flow-outline__action"
                              onClick={() => setStateRecord(record)}
                            >
                              <Settings2 size={13} />
                            </TooltipButton>
                          </>
                        ) : (
                          <>
                            <TooltipButton
                              label={workflowText(
                                'instanceOutlinePanel.InstanceOutlinePanel.label.changeState',
                              )}
                              className="flow-outline__action"
                              onClick={() => setStateRecord(record)}
                            >
                              <Settings2 size={13} />
                            </TooltipButton>
                            {isExpiredTimerNode(record) ? (
                              <Popconfirm
                                title={workflowText('instanceOutlinePanel.confirmRetrigger', {
                                  name: item.label,
                                })}
                                placement="left"
                                okButtonProps={{ size: 'small' }}
                                cancelButtonProps={{ size: 'small' }}
                                onConfirm={() => void handleResetNodeTimer(record)}
                              >
                                <TooltipButton
                                  label={workflowText(
                                    'instanceOutlinePanel.InstanceOutlinePanel.label.retriggerTimer',
                                  )}
                                  className="flow-outline__action"
                                  disabled={operatingKey === `resetTimer:${nodeInstId}`}
                                >
                                  <TimerReset size={13} />
                                </TooltipButton>
                              </Popconfirm>
                            ) : null}
                            <Popconfirm
                              title={workflowText('instanceOutlinePanel.confirmRerunNode', {
                                name: item.label,
                              })}
                              placement="left"
                              okButtonProps={{ size: 'small' }}
                              cancelButtonProps={{ size: 'small' }}
                              onConfirm={() => handleReset(record)}
                            >
                              <TooltipButton
                                label={workflowText(
                                  'instanceOutlinePanel.InstanceOutlinePanel.label.rerun',
                                )}
                                className="flow-outline__action"
                                disabled={operatingKey === `reset:${nodeInstId}`}
                              >
                                <RotateCcw size={13} />
                              </TooltipButton>
                            </Popconfirm>
                          </>
                        )}
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flow-outline__empty">
              {workflowText('instanceOutlinePanel.InstanceOutlinePanel.noNodeInstances')}
            </div>
          )}
        </Spin>
      </div>
      {stateRecord ? (
        <InstanceNodeStateModal
          open
          record={stateRecord}
          pluginContext={pluginContext}
          onCancel={() => setStateRecord(undefined)}
          onSubmitted={handleOperationSubmitted}
        />
      ) : null}
      {moveRecord ? (
        <InstanceNodeTaskMoveModal
          open
          record={moveRecord}
          pluginContext={pluginContext}
          applicationId={hostContext.applicationId}
          currentUserCode={hostContext.userCode}
          userOptions={userOptions}
          unitOptions={unitOptions}
          roleTypeOptions={roleTypeOptions}
          onCancel={() => setMoveRecord(undefined)}
          onSubmitted={handleOperationSubmitted}
        />
      ) : null}
      {submitRecord ? (
        <InstanceNodeSubmitModal
          open
          record={submitRecord}
          pluginContext={pluginContext}
          userOptions={userOptions}
          unitOptions={unitOptions}
          onCancel={() => setSubmitRecord(undefined)}
          onSubmitted={handleOperationSubmitted}
        />
      ) : null}
    </>
  );
}
