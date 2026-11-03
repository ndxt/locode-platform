import { useRefreshWorkflowFormErrors } from '../form-locale';
import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  App,
  Button,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  TreeSelect,
} from 'antd';
import type { TablePaginationConfig, TableProps, TreeSelectProps } from 'antd';
import {
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import { getPluginCommandAccess } from '@shenbi/editor-plugin-api';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import type {
  FlowDictOption,
  FlowInstanceCreateInput,
  FlowInstanceListItem,
  FlowInstanceListQuery,
  FlowHostContext,
  FlowInstanceListResult,
  FlowUnitOption,
  FlowUserOption,
} from '../types';
import type {
  CreateFlowInstanceModalProps,
  FlowInstanceSearchParams,
  FlowParamLists,
  FlowParamSection,
  InstanceListViewProps,
  InstanceOperationProps,
} from '../types';

const DEFAULT_PAGE_SIZE = 20;

function getString(value: unknown): string {
  return typeof value === 'string'
    ? value
    : value === undefined || value === null
      ? ''
      : String(value);
}

function getTrimmedString(value: unknown): string | undefined {
  const text = getString(value).trim();
  return text || undefined;
}

function hasRequiredValue(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return value !== undefined && value !== null && String(value).trim() !== '';
}

function getFlowParamCode(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = getTrimmedString(row[key]);
    if (value) {
      return value;
    }
  }
  return '';
}

function getFlowParamLabel(row: Record<string, unknown>, keys: string[], fallback: string): string {
  for (const key of keys) {
    const value = getTrimmedString(row[key]);
    if (value) {
      return value;
    }
  }
  return fallback;
}

function getRowKey(row: FlowInstanceListItem): string {
  return getString(row.flowInstId || row.id || row.key || Math.random());
}

function getFlowParamLists(): FlowParamLists {
  return {
    variables: [],
    stages: [],
    roles: [],
    organizes: [],
  };
}

function getInstanceStateOptions(
  states: FlowDictOption[],
): Array<{ label: string; value: string }> {
  return states.flatMap((item) => {
    const value = getTrimmedString(item.value ?? item.dataCode);
    if (!value) {
      return [];
    }
    return [
      {
        value,
        label: getString(item.label ?? item.dataValue ?? value),
      },
    ];
  });
}

function getInstanceStateMap(states: FlowDictOption[]): Record<string, FlowDictOption> {
  return states.reduce<Record<string, FlowDictOption>>((map, item) => {
    const key = getTrimmedString(item.value ?? item.dataCode);
    if (key) {
      map[key] = item;
    }
    return map;
  }, {});
}

function formatUserLabel(option: FlowUserOption): string {
  return getString(
    option.label || option.userName || option.loginName || option.userCode || option.value,
  );
}

function buildUnitTree(rows: FlowUnitOption[]): FlowUnitOption[] {
  const map = new Map<string, FlowUnitOption>();
  const roots: FlowUnitOption[] = [];

  for (const row of rows) {
    const unitCode = getString(row.unitCode || row.value);
    if (!unitCode) {
      continue;
    }
    map.set(unitCode, {
      ...row,
      value: unitCode,
      label: getString(row.label || row.unitName || unitCode),
      unitCode,
      unitName: getString(row.unitName || row.label || unitCode),
      children: [],
    });
  }

  for (const item of map.values()) {
    const parentUnit = getString(item.parentUnit);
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

function StateTag({
  value,
  stateMap,
}: {
  value: unknown;
  stateMap: Record<string, FlowDictOption>;
}) {
  const locale = useCurrentLocale();
  const key = getString(value);
  const item = stateMap[key];
  if (!item) {
    return key ? <span>{key}</span> : null;
  }
  return (
    <Tag color={getString(item.color || 'processing')}>{item.label ?? item.dataValue ?? key}</Tag>
  );
}

function FlowInstanceOperation({
  row,
  onSuspend,
  onActivate,
  onStop,
  onRestart,
  onRemove,
}: InstanceOperationProps) {
  const locale = useCurrentLocale();
  const name = getString(row.flowOptName || row.flowInstId);
  const state = getString(row.instState);

  return (
    <Space size="small" className="workflow-instance-list__actions">
      {state === 'N' ? (
        <>
          <Popconfirm
            title={workflowText('instanceListView.confirmPause', { name: name })}
            placement="left"
            onConfirm={() => void onSuspend(row)}
          >
            <Button
              type="text"
              size="small"
              title={workflowText('instanceListView.FlowInstanceOperation.title.paused')}
              icon={<PauseCircle size={15} />}
            />
          </Popconfirm>
          <Popconfirm
            title={workflowText('instanceListView.confirmForceEnd', { name: name })}
            placement="left"
            onConfirm={() => void onStop(row)}
          >
            <Button
              danger
              type="text"
              size="small"
              title={workflowText('instanceListView.FlowInstanceOperation.title.forceEnd')}
              icon={<Square size={15} />}
            />
          </Popconfirm>
        </>
      ) : null}
      {state === 'P' ? (
        <>
          <Popconfirm
            title={workflowText('instanceListView.confirmResume', { name: name })}
            placement="left"
            onConfirm={() => void onActivate(row)}
          >
            <Button
              type="text"
              size="small"
              title={workflowText('instanceListView.FlowInstanceOperation.title.resume')}
              icon={<PlayCircle size={15} />}
            />
          </Popconfirm>
          <Popconfirm
            title={workflowText('instanceListView.confirmRerun', { name: name })}
            placement="left"
            onConfirm={() => void onRestart(row)}
          >
            <Button
              type="text"
              size="small"
              title={workflowText('instanceListView.FlowInstanceOperation.title.rerun')}
              icon={<RotateCcw size={15} />}
              style={{ display: 'none' }}
            />
          </Popconfirm>
        </>
      ) : null}
      {state === 'F' ? (
        <Popconfirm
          title={workflowText('instanceListView.confirmRerun', { name: name })}
          placement="left"
          onConfirm={() => void onRestart(row)}
        >
          <Button
            type="text"
            size="small"
            title={workflowText('instanceListView.FlowInstanceOperation.title.rerun')}
            icon={<RotateCcw size={15} />}
          />
        </Popconfirm>
      ) : null}
      <Popconfirm
        title={workflowText('instanceListView.confirmDeleteInstance', { name: name })}
        placement="topRight"
        onConfirm={() => void onRemove(row)}
      >
        <Button
          danger
          type="text"
          size="small"
          title={workflowText('delete')}
          icon={<Trash2 size={15} />}
        />
      </Popconfirm>
    </Space>
  );
}

function CreateFlowInstanceModal({
  open,
  pluginContext,
  flowCode,
  flowName,
  moduleId,
  userOptions,
  unitOptions,
  onCancel,
  onCreated,
}: CreateFlowInstanceModalProps) {
  const locale = useCurrentLocale();
  const { message } = App.useApp();
  const [form] = Form.useForm<FlowInstanceCreateInput>();
  useRefreshWorkflowFormErrors(form);
  const [loading, setLoading] = useState(false);
  const [paramLists, setParamLists] = useState<FlowParamLists>(() => getFlowParamLists());
  const [roleErrors, setRoleErrors] = useState<Record<string, string>>({});
  const unitTree = useMemo<NonNullable<TreeSelectProps['treeData']>>(
    () => buildUnitTree(unitOptions) as NonNullable<TreeSelectProps['treeData']>,
    [unitOptions],
  );

  const loadParams = useCallback(async () => {
    const [variables, stages, roles, organizes] = await Promise.all([
      executeFlowHostCommand(
        pluginContext,
        FLOW_HOST_COMMAND_IDS.listVariables,
        undefined,
        moduleId,
      ),
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listStages, undefined, moduleId),
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listRoles, undefined, moduleId),
      executeFlowHostCommand(
        pluginContext,
        FLOW_HOST_COMMAND_IDS.listOrganizes,
        undefined,
        moduleId,
      ),
    ]);
    setParamLists({ variables, stages, roles, organizes });
  }, [moduleId, pluginContext]);

  useEffect(() => {
    if (!open) {
      return;
    }
    form.setFieldsValue({
      flowCode,
      flowName,
      variables: {},
      stages: {},
      flowRoleUsers: {},
      flowOrganizes: {},
    });
    setRoleErrors({});
    void loadParams().catch((error) => {
      message.error(
        error instanceof Error
          ? error.message
          : workflowText('instanceListView.CreateFlowInstanceModal.failedToLoadWorkflowParameters'),
      );
    });
  }, [flowCode, flowName, form, loadParams, open]);

  const updateSectionValue = useCallback(
    (section: FlowParamSection, key: string, value: unknown) => {
      if (section === 'flowRoleUsers' && hasRequiredValue(value)) {
        setRoleErrors((prev) => {
          if (!prev[key]) {
            return prev;
          }
          const { [key]: _removed, ...rest } = prev;
          return rest;
        });
      }
      const currentSection = form.getFieldValue(section) as Record<string, unknown> | undefined;
      form.setFieldValue(section, {
        ...(currentSection ?? {}),
        [key]: value,
      });
    },
    [form],
  );

  const validateRoleUsers = useCallback(
    (roleUsers: Record<string, unknown>): boolean => {
      const nextErrors = paramLists.roles.reduce<Record<string, string>>((errors, row) => {
        const code = getFlowParamCode(row, ['roleCode', 'roleName']);
        if (!code || hasRequiredValue(roleUsers[code])) {
          return errors;
        }
        errors[code] = workflowText('instanceListView.requiredRole', {
          name: getFlowParamLabel(row, ['roleName'], code),
        });
        return errors;
      }, {});
      setRoleErrors(nextErrors);
      if (Object.keys(nextErrors).length === 0) {
        return true;
      }
      message.error(workflowText('instanceListView.validateRoleUsers.configureWorkTeamRoles'));
      return false;
    },
    [paramLists.roles],
  );

  const handleOk = useCallback(async () => {
    try {
      setLoading(true);
      const values = await form.validateFields();
      const roleUsers = (form.getFieldValue('flowRoleUsers') ?? {}) as Record<string, unknown>;
      const organizes = (form.getFieldValue('flowOrganizes') ?? {}) as Record<string, unknown>;
      const payload: FlowInstanceCreateInput = {
        ...values,
        flowCode,
        flowName,
        variables: values.variables ?? {},
        stages: values.stages ?? {},
        flowRoleUsers: roleUsers,
        flowOrganizes: organizes,
      };
      if (!validateRoleUsers(roleUsers)) {
        return;
      }
      await executeFlowHostCommand(
        pluginContext,
        FLOW_HOST_COMMAND_IDS.createInstance,
        payload,
        moduleId,
      );
      message.success(workflowText('instanceListView.handleOk.savedSuccessfully'));
      form.resetFields();
      onCreated();
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        return;
      }
      message.error(
        error instanceof Error
          ? error.message
          : workflowText('instanceListView.handleOk.saveFailed'),
      );
    } finally {
      setLoading(false);
    }
  }, [flowCode, flowName, form, moduleId, onCreated, pluginContext, validateRoleUsers]);

  return (
    <Modal
      mask={{ blur: true, closable: false }}
      title={workflowText('instanceListView.CreateFlowInstanceModal.title.createWorkflowInstance')}
      open={open}
      centered
      width={900}
      confirmLoading={loading}
      onOk={() => void handleOk()}
      onCancel={onCancel}
      destroyOnHidden
    >
      <Form form={form} className="workflow-instance-create" labelCol={{ span: 8 }}>
        <div className="workflow-instance-create__grid">
          <Form.Item
            name="flowCode"
            label={workflowText('instanceListView.CreateFlowInstanceModal.label.workflowCode')}
          >
            <Input readOnly />
          </Form.Item>
          <Form.Item
            name="flowName"
            label={workflowText('instanceListView.CreateFlowInstanceModal.label.workflowName')}
          >
            <Input readOnly />
          </Form.Item>
          <Form.Item
            name="flowOptName"
            label={workflowText('instanceListView.CreateFlowInstanceModal.label.instanceName')}
            rules={[
              {
                required: true,
                get message() {
                  return workflowText(
                    'instanceListView.CreateFlowInstanceModal.rules.message.enterAnInstanceName',
                  );
                },
              },
            ]}
          >
            <Input disabled={loading} />
          </Form.Item>
          <Form.Item
            name="flowOptTag"
            label={workflowText('instanceListView.CreateFlowInstanceModal.label.businessId')}
            rules={[
              {
                required: true,
                get message() {
                  return workflowText(
                    'instanceListView.CreateFlowInstanceModal.rules.message.enterABusinessId',
                  );
                },
              },
            ]}
          >
            <Input disabled={loading} />
          </Form.Item>
          <Form.Item
            name="userCode"
            label={workflowText('instanceListView.CreateFlowInstanceModal.label.initiator')}
            rules={[
              {
                required: true,
                get message() {
                  return workflowText(
                    'instanceListView.CreateFlowInstanceModal.rules.message.selectAnInitiator',
                  );
                },
              },
            ]}
          >
            <Select
              showSearch
              allowClear
              optionFilterProp="label"
              options={userOptions.map((item) => ({
                value: getString(item.userCode || item.value),
                label: formatUserLabel(item),
              }))}
              disabled={loading}
            />
          </Form.Item>
          <Form.Item
            name="unitCode"
            label={workflowText('instanceListView.CreateFlowInstanceModal.label.organization')}
            rules={[
              {
                required: true,
                get message() {
                  return workflowText(
                    'instanceListView.CreateFlowInstanceModal.rules.message.selectAnOrganization',
                  );
                },
              },
            ]}
          >
            <TreeSelect
              showSearch
              allowClear
              treeDefaultExpandAll
              treeNodeFilterProp="label"
              treeData={unitTree}
              fieldNames={{ value: 'value', label: 'label', children: 'children' }}
              disabled={loading}
            />
          </Form.Item>
        </div>
        <InputSection
          title={workflowText(
            'instanceListView.CreateFlowInstanceModal.title.setWorkflowVariables',
          )}
          rows={paramLists.variables}
          section="variables"
          codeKeys={['varName']}
          labelKeys={['varDesc', 'varName']}
          disabled={loading}
          onChange={updateSectionValue}
        />
        <InputSection
          title={workflowText('instanceListView.CreateFlowInstanceModal.title.setWorkflowStages')}
          rows={paramLists.stages}
          section="stages"
          codeKeys={['stageCode']}
          labelKeys={['stageName', 'stageCode']}
          disabled={loading}
          onChange={updateSectionValue}
        />
        <SelectSection
          title={workflowText('instanceListView.CreateFlowInstanceModal.title.setWorkTeamRoles')}
          rows={paramLists.roles}
          section="flowRoleUsers"
          userOptions={userOptions}
          disabled={loading}
          required
          errors={roleErrors}
          onChange={updateSectionValue}
        />
        <SelectSection
          title={workflowText(
            'instanceListView.CreateFlowInstanceModal.title.setOrganizationRoles',
          )}
          rows={paramLists.organizes}
          section="flowOrganizes"
          userOptions={userOptions}
          disabled={loading}
          onChange={updateSectionValue}
        />
      </Form>
    </Modal>
  );
}

function InputSection({
  title,
  rows,
  section,
  codeKeys,
  labelKeys,
  disabled,
  onChange,
}: {
  title: string;
  rows: Array<Record<string, unknown>>;
  section: 'variables' | 'stages';
  codeKeys: string[];
  labelKeys: string[];
  disabled: boolean;
  onChange: (section: FlowParamSection, key: string, value: unknown) => void;
}) {
  const locale = useCurrentLocale();
  if (!rows.length) {
    return null;
  }
  return (
    <>
      <div className="workflow-instance-create__section-title">{title}</div>
      <div className="workflow-instance-create__params">
        {rows.map((row, index) => {
          const code = getFlowParamCode(row, codeKeys);
          return (
            <Form.Item key={`${code}-${index}`} label={getFlowParamLabel(row, labelKeys, code)}>
              <Input
                size="small"
                placeholder={code}
                disabled={disabled}
                onChange={(event) => onChange(section, code, event.target.value)}
              />
            </Form.Item>
          );
        })}
      </div>
    </>
  );
}

function SelectSection({
  title,
  rows,
  section,
  userOptions,
  disabled,
  required = false,
  errors = {},
  onChange,
}: {
  title: string;
  rows: Array<Record<string, unknown>>;
  section: 'flowRoleUsers' | 'flowOrganizes';
  userOptions: FlowUserOption[];
  disabled: boolean;
  required?: boolean;
  errors?: Record<string, string>;
  onChange: (section: FlowParamSection, key: string, value: unknown) => void;
}) {
  const locale = useCurrentLocale();
  if (!rows.length) {
    return null;
  }
  const options = userOptions.map((item) => ({
    value: getString(item.userCode || item.value),
    label: formatUserLabel(item),
  }));
  return (
    <>
      <div className="workflow-instance-create__section-title">{title}</div>
      <div className="workflow-instance-create__params">
        {rows.map((row, index) => {
          const code = getFlowParamCode(row, ['roleCode', 'roleName']);
          const error = errors[code];
          return (
            <Form.Item
              key={`${code}-${index}`}
              label={getFlowParamLabel(row, ['roleName'], code)}
              required={required && Boolean(code)}
              {...(error ? { validateStatus: 'error' as const, help: error } : {})}
            >
              <Select
                allowClear
                showSearch
                size="small"
                disabled={disabled}
                optionFilterProp="label"
                popupMatchSelectWidth={false}
                options={options}
                onChange={(value) => onChange(section, code, value)}
              />
            </Form.Item>
          );
        })}
      </div>
    </>
  );
}

export function InstanceListView({ pluginContext, tab }: InstanceListViewProps) {
  const locale = useCurrentLocale();
  const { message } = App.useApp();
  const flowCode = getString(tab.params?.flowCode || tab.instanceId?.replace(/^flow:/, ''));
  const flowName = getString(tab.params?.flowName || tab.fileName || flowCode);
  const moduleId = getTrimmedString(tab.params?.moduleId);
  const [hostContext, setHostContext] = useState<FlowHostContext>({});
  const [rows, setRows] = useState<FlowInstanceListItem[]>([]);
  const [users, setUsers] = useState<FlowUserOption[]>([]);
  const [units, setUnits] = useState<FlowUnitOption[]>([]);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [selectedRows, setSelectedRows] = useState<FlowInstanceListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [pagination, setPagination] = useState<TablePaginationConfig>({
    current: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    total: 0,
    showTotal: (total) => workflowText('instanceListView.totalRows', { count: total }),
  });
  const queryRef = useRef<FlowInstanceSearchParams>({});
  const paginationRef = useRef<TablePaginationConfig>(pagination);
  const loadRowsRef = useRef<typeof loadRows>(undefined as never);

  const FLOW_INSTANCE_STATES: FlowDictOption[] = [
    {
      value: 'N',
      get label() {
        return workflowText('instanceListView.FLOW_INSTANCE_STATES.label.normal');
      },
      color: 'blue',
    },
    {
      value: 'C',
      get label() {
        return workflowText('instanceListView.FLOW_INSTANCE_STATES.label.complete');
      },
      color: 'green',
    },
    {
      value: 'P',
      get label() {
        return workflowText('instanceListView.FLOW_INSTANCE_STATES.label.pausedSuspended');
      },
      color: 'orange',
    },
    {
      value: 'F',
      get label() {
        return workflowText('instanceListView.FLOW_INSTANCE_STATES.label.forceEnd');
      },
      color: 'red',
    },
  ];

  const TIMER_STATUS_MAP: Record<string, string> = {
    get F() {
      return workflowText('instanceListView.TIMER_STATUS_MAP.F.timerDisabled');
    },
    get T() {
      return workflowText('instanceListView.TIMER_STATUS_MAP.T.timerRunning');
    },
    get P() {
      return workflowText('instanceListView.TIMER_STATUS_MAP.P.timerPaused');
    },
    get W() {
      return workflowText('instanceListView.TIMER_STATUS_MAP.W.warningIssued');
    },
    get E() {
      return workflowText('instanceListView.TIMER_STATUS_MAP.E.overdueActionTaken');
    },
    get N() {
      return workflowText('instanceListView.TIMER_STATUS_MAP.N.notStarted');
    },
    get S() {
      return workflowText('instanceListView.TIMER_STATUS_MAP.S.synchronizationNode');
    },
  };

  const stateMap = useMemo(() => getInstanceStateMap(FLOW_INSTANCE_STATES), [locale]);
  const stateOptions = useMemo(() => getInstanceStateOptions(FLOW_INSTANCE_STATES), [locale]);
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const userOptions = useMemo(
    () =>
      users.map((item) => ({
        value: getString(item.userCode || item.value),
        label: formatUserLabel(item),
      })),
    [users],
  );

  const loadMeta = useCallback(async () => {
    const [moduleContext, userOptionsResult, unitOptionsResult] = await Promise.all([
      executeFlowHostCommand(
        pluginContext,
        FLOW_HOST_COMMAND_IDS.getModuleContext,
        undefined,
        moduleId,
      ),
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listUsers, undefined),
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listUnits, undefined),
    ]);
    setHostContext(moduleContext);
    setUsers(userOptionsResult);
    setUnits(unitOptionsResult);
  }, [moduleId, pluginContext]);

  useEffect(() => {
    paginationRef.current = pagination;
  }, [pagination]);

  const loadRows = useCallback(
    async (
      nextQuery: FlowInstanceSearchParams = queryRef.current,
      nextPage: TablePaginationConfig = paginationRef.current,
    ) => {
      // 应用上下文异步加载，手动刷新/搜索也必须等待其就绪。
      if (!flowCode || !hostContext.applicationId) {
        return;
      }
      const pageNo = Number(nextPage.current ?? 1);
      const pageSize = Number(nextPage.pageSize ?? DEFAULT_PAGE_SIZE);
      setLoading(true);
      try {
        const payload: FlowInstanceListQuery = {
          ...nextQuery,
          applicationId: hostContext.applicationId,
          flowCode,
          pageNo,
          pageSize,
        };
        const result: FlowInstanceListResult = await executeFlowHostCommand(
          pluginContext,
          FLOW_HOST_COMMAND_IDS.listInstances,
          payload,
        );
        setRows(result.rows);
        setPagination((prev) => ({
          ...prev,
          current: result.pageNo ?? pageNo,
          pageSize: result.pageSize ?? pageSize,
          total: result.total,
        }));
        setSelectedRowKeys([]);
        setSelectedRows([]);
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : workflowText('instanceListView.loadRows.failedToLoadInstanceList'),
        );
      } finally {
        setLoading(false);
      }
    },
    [flowCode, hostContext.applicationId, pluginContext],
  );

  useEffect(() => {
    loadRowsRef.current = loadRows;
  }, [loadRows]);

  useEffect(() => {
    void loadMeta().catch((error) => {
      message.error(
        error instanceof Error
          ? error.message
          : workflowText('instanceListView.InstanceListView.failedToLoadWorkflowInstanceMetadata'),
      );
    });
  }, [loadMeta]);

  useEffect(() => {
    if (!flowCode || !hostContext.applicationId) {
      return;
    }
    void loadRowsRef.current({}, { ...paginationRef.current, current: 1 });
  }, [flowCode, hostContext.applicationId]);

  const handleSearch = useCallback(async () => {
    await loadRows(queryRef.current, { ...paginationRef.current, current: 1 });
  }, [loadRows]);

  const operate = useCallback(
    async (
      commandId:
        | typeof FLOW_HOST_COMMAND_IDS.suspendInstance
        | typeof FLOW_HOST_COMMAND_IDS.activateInstance
        | typeof FLOW_HOST_COMMAND_IDS.stopInstance
        | typeof FLOW_HOST_COMMAND_IDS.restartInstance,
      row: FlowInstanceListItem,
      successText: string,
    ) => {
      const flowInstId = getString(row.flowInstId);
      if (!flowInstId) {
        message.error(workflowText('instanceListView.operate.instanceIdCannotBeEmpty'));
        return;
      }
      try {
        await executeFlowHostCommand(pluginContext, commandId, { flowInstId });
        message.success(successText);
        await loadRows();
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : workflowText('instanceListView.operate.operationFailed'),
        );
      }
    },
    [loadRows, pluginContext],
  );

  const remove = useCallback(
    async (row: FlowInstanceListItem) => {
      const flowInstId = getString(row.flowInstId);
      if (!flowInstId) {
        message.error(workflowText('instanceListView.remove.instanceIdCannotBeEmpty'));
        return;
      }
      try {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.deleteInstance, {
          flowInstId,
        });
        message.success(workflowText('instanceListView.remove.deletedSuccessfully'));
        await loadRows();
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : workflowText('instanceListView.remove.deletionFailed'),
        );
      }
    },
    [loadRows, pluginContext],
  );

  const removeBatch = useCallback(async () => {
    const flowInstIds = selectedRows.map((item) => getString(item.flowInstId)).filter(Boolean);
    if (!flowInstIds.length) {
      return;
    }
    try {
      await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.deleteInstances, {
        flowInstIds,
      });
      message.success(workflowText('instanceListView.removeBatch.deletedSuccessfully'));
      await loadRows();
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : workflowText('instanceListView.removeBatch.batchDeletionFailed'),
      );
    }
  }, [loadRows, pluginContext, selectedRows]);

  const columns: TableProps<FlowInstanceListItem>['columns'] = useMemo(
    () => [
      {
        get title() {
          return workflowText('instanceListView.columns.title.instanceId');
        },
        dataIndex: 'flowInstId',
        ellipsis: true,
      },
      {
        get title() {
          return workflowText('instanceListView.columns.title.instanceName');
        },
        dataIndex: 'flowOptName',
        ellipsis: true,
        render: (value: unknown, row) => {
          const flowInstId = getString(row.flowInstId);
          if (!flowInstId) {
            return getString(value);
          }
          return (
            <a
              className="workflow-instance-list__link"
              title={getString(value)}
              onClick={() => {
                void commandAccess?.execute('workbench.openView', {
                  viewId: 'workflow.instance',
                  label: workflowText('instanceListView.instanceTab', { id: getString(value) }),
                  instanceId: `flow:${flowCode}:${flowInstId}`,
                  params: {
                    flowCode,
                    flowInstId,
                    flowName: getString(value),
                  },
                });
              }}
            >
              {getString(value)}
            </a>
          );
        },
      },
      {
        get title() {
          return workflowText('instanceListView.columns.title.businessId');
        },
        dataIndex: 'flowOptTag',
        ellipsis: true,
      },
      {
        get title() {
          return workflowText('instanceListView.columns.title.flowVersion');
        },
        dataIndex: 'flowVersion',
        width: 180,
        ellipsis: true,
        render: (value, row) => {
          const text = value == null ? '-' : `v${value}_${row.flowPublishTime || '-'}`;
          return <span title={text}>{text}</span>;
        },
      },
      {
        get title() {
          return workflowText('instanceListView.columns.title.state');
        },
        dataIndex: 'instState',
        align: 'center',
        width: 100,
        render: (value) => <StateTag value={value} stateMap={stateMap} />,
      },
      {
        get title() {
          return workflowText('instanceListView.columns.title.initiator');
        },
        dataIndex: 'userCode',
        align: 'center',
        width: 120,
        render: (value, row) =>
          row.userName ||
          users.find((user) => getString(user.userCode || user.value) === getString(value))
            ?.userName ||
          userOptions.find((user) => user.value === getString(value))?.label ||
          value ||
          '-',
      },
      {
        get title() {
          return workflowText('instanceListView.columns.title.organization');
        },
        dataIndex: 'unitCode',
        align: 'center',
        width: 180,
        ellipsis: true,
        render: (value, row) =>
          row.unitName ||
          units.find((unit) => getString(unit.unitCode || unit.value) === getString(value))
            ?.unitName ||
          units.find((unit) => getString(unit.unitCode || unit.value) === getString(value))
            ?.label ||
          value ||
          '-',
      },
      {
        get title() {
          return workflowText('instanceListView.columns.title.timerState');
        },
        dataIndex: 'timerStatus',
        align: 'center',
        width: 100,
        render: (value: unknown) => TIMER_STATUS_MAP[getString(value)] ?? getString(value) ?? '-',
      },
      {
        get title() {
          return workflowText('instanceListView.columns.title.deadline');
        },
        dataIndex: 'deadlineTime',
        align: 'center',
      },
      {
        get title() {
          return workflowText('instanceListView.columns.title.createdAt');
        },
        dataIndex: 'createTime',
        align: 'center',
      },
      {
        get title() {
          return workflowText('instanceListView.columns.title.actions');
        },
        dataIndex: 'operation',
        fixed: 'right',
        width: 110,
        render: (_value, row) => (
          <FlowInstanceOperation
            row={row}
            onSuspend={(item) =>
              operate(
                FLOW_HOST_COMMAND_IDS.suspendInstance,
                item,
                workflowText('instanceListView.columns.render.onSuspend.paused'),
              )
            }
            onActivate={(item) =>
              operate(
                FLOW_HOST_COMMAND_IDS.activateInstance,
                item,
                workflowText('instanceListView.columns.render.onActivate.resumed'),
              )
            }
            onStop={(item) =>
              operate(
                FLOW_HOST_COMMAND_IDS.stopInstance,
                item,
                workflowText('instanceListView.columns.render.onStop.forciblyEnded'),
              )
            }
            onRestart={(item) =>
              operate(
                FLOW_HOST_COMMAND_IDS.restartInstance,
                item,
                workflowText('instanceListView.columns.render.onRestart.rerunSuccessfully'),
              )
            }
            onRemove={remove}
          />
        ),
      },
    ],
    [commandAccess, flowCode, operate, remove, stateMap, locale, users, userOptions, units],
  );

  if (!flowCode) {
    return (
      <div className="workflow-instance-list">
        <Empty
          description={workflowText(
            'instanceListView.InstanceListView.description.workflowCodeIsMissingCannotOpenTheInstance',
          )}
        />
      </div>
    );
  }

  return (
    <div className="workflow-instance-list">
      <div className="workflow-instance-list__filters">
        <Input
          size="small"
          allowClear
          placeholder={workflowText(
            'instanceListView.InstanceListView.placeholder.enterAnInstanceId',
          )}
          value={queryRef.current.flowInstId}
          onChange={(event) => {
            queryRef.current = { ...queryRef.current, flowInstId: event.target.value || undefined };
          }}
          onPressEnter={() => void handleSearch()}
        />
        <Input
          size="small"
          allowClear
          placeholder={workflowText(
            'instanceListView.InstanceListView.placeholder.enterAnInstanceName',
          )}
          value={queryRef.current.flowOptName}
          onChange={(event) => {
            queryRef.current = {
              ...queryRef.current,
              flowOptName: event.target.value || undefined,
            };
          }}
          onPressEnter={() => void handleSearch()}
        />
        <Select
          size="small"
          allowClear
          placeholder={workflowText('instanceListView.InstanceListView.placeholder.selectAState')}
          value={queryRef.current.instState || undefined}
          options={stateOptions}
          onChange={(value) => {
            queryRef.current = { ...queryRef.current, instState: value || undefined };
            void handleSearch();
          }}
        />
        <Select
          size="small"
          allowClear
          showSearch
          popupMatchSelectWidth={false}
          placeholder={workflowText(
            'instanceListView.InstanceListView.placeholder.selectAnInitiator',
          )}
          value={queryRef.current.userCode || undefined}
          optionFilterProp="label"
          options={userOptions}
          onChange={(value) => {
            queryRef.current = { ...queryRef.current, userCode: value || undefined };
            void handleSearch();
          }}
        />
        <Button
          size="small"
          type="primary"
          icon={<Search size={13} />}
          onClick={() => void handleSearch()}
        >
          {workflowText('search')}
        </Button>
        <Button
          size="small"
          icon={<RotateCw size={13} />}
          onClick={() => {
            queryRef.current = {};
            setRows([]);
            void loadRows();
          }}
        >
          {workflowText('instanceListView.InstanceListView.reset')}
        </Button>
      </div>
      <div className="workflow-instance-list__toolbar">
        <Button type="primary" size="small" onClick={() => setCreateOpen(true)}>
          {workflowText('instanceListView.InstanceListView.new')}
        </Button>
        <Popconfirm
          title={workflowText('instanceListView.InstanceListView.title.deleteTheSelectedInstances')}
          disabled={!selectedRows.length}
          onConfirm={() => void removeBatch()}
        >
          <Button danger size="small" disabled={!selectedRows.length}>
            {workflowText('instanceListView.InstanceListView.batchDelete')}
          </Button>
        </Popconfirm>
        <Button size="small" icon={<RefreshCw size={14} />} onClick={() => void loadRows()}>
          {workflowText('refresh')}
        </Button>
      </div>
      <Spin spinning={loading}>
        <Table<FlowInstanceListItem>
          rowKey={getRowKey}
          size="small"
          dataSource={rows}
          columns={columns}
          pagination={pagination}
          scroll={{ x: 1850 }}
          rowSelection={{
            type: 'checkbox',
            columnTitle: '',
            selectedRowKeys,
            onChange: (keys, nextRows) => {
              setSelectedRowKeys(keys);
              setSelectedRows(nextRows);
            },
          }}
          onChange={(nextPagination) => {
            void loadRows(queryRef.current, nextPagination);
          }}
        />
      </Spin>
      <CreateFlowInstanceModal
        open={createOpen}
        pluginContext={pluginContext}
        flowCode={flowCode}
        flowName={flowName}
        moduleId={moduleId}
        userOptions={users}
        unitOptions={units}
        onCancel={() => setCreateOpen(false)}
        onCreated={() => {
          setCreateOpen(false);
          void loadRows();
        }}
      />
    </div>
  );
}
