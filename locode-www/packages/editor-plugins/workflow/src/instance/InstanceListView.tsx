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
import type { PluginContext, WorkbenchViewRenderContext } from '@shenbi/editor-plugin-api';
import { getPluginCommandAccess } from '@shenbi/editor-plugin-api';
import {
  executeFlowHostCommand,
  FLOW_HOST_COMMAND_IDS,
  type FlowHostContext,
} from '../flow-host-adapter';
import type {
  FlowDictOption,
  FlowInstanceCreateInput,
  FlowInstanceListItem,
  FlowInstanceListQuery,
  FlowInstanceListResult,
  FlowOrganize,
  FlowRole,
  FlowStage,
  FlowUnitOption,
  FlowUserOption,
  FlowVariable,
} from '../types';

const DEFAULT_PAGE_SIZE = 20;

interface InstanceListViewProps {
  pluginContext: PluginContext;
  tab: WorkbenchViewRenderContext;
}

interface FlowInstanceSearchParams {
  flowInstId?: string | undefined;
  flowOptName?: string | undefined;
  instState?: string | undefined;
  userCode?: string | undefined;
}

type FlowParamSection = 'variables' | 'stages' | 'flowRoleUsers' | 'flowOrganizes';
interface FlowParamLists {
  variables: FlowVariable[];
  stages: FlowStage[];
  roles: FlowRole[];
  organizes: FlowOrganize[];
}

interface CreateFlowInstanceModalProps {
  open: boolean;
  pluginContext: PluginContext;
  flowCode: string;
  flowName: string;
  userOptions: FlowUserOption[];
  unitOptions: FlowUnitOption[];
  onCancel: () => void;
  onCreated: () => void;
}

interface InstanceOperationProps {
  row: FlowInstanceListItem;
  onSuspend: (row: FlowInstanceListItem) => Promise<void>;
  onActivate: (row: FlowInstanceListItem) => Promise<void>;
  onStop: (row: FlowInstanceListItem) => Promise<void>;
  onRestart: (row: FlowInstanceListItem) => Promise<void>;
  onRemove: (row: FlowInstanceListItem) => Promise<void>;
}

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
  const name = getString(row.flowOptName || row.flowInstId);
  const state = getString(row.instState);

  return (
    <Space size="small" className="workflow-instance-list__actions">
      {state === 'N' ? (
        <>
          <Popconfirm
            title={`暂停（${name}）？`}
            placement="left"
            onConfirm={() => void onSuspend(row)}
          >
            <Button type="text" size="small" title="暂停" icon={<PauseCircle size={15} />} />
          </Popconfirm>
          <Popconfirm
            title={`强制结束（${name}）？`}
            placement="left"
            onConfirm={() => void onStop(row)}
          >
            <Button danger type="text" size="small" title="强制结束" icon={<Square size={15} />} />
          </Popconfirm>
        </>
      ) : null}
      {state === 'P' ? (
        <>
          <Popconfirm
            title={`唤醒（${name}）？`}
            placement="left"
            onConfirm={() => void onActivate(row)}
          >
            <Button type="text" size="small" title="唤醒" icon={<PlayCircle size={15} />} />
          </Popconfirm>
          <Popconfirm
            title={`重新运行（${name}）？`}
            placement="left"
            onConfirm={() => void onRestart(row)}
          >
            <Button
              type="text"
              size="small"
              title="重新运行"
              icon={<RotateCcw size={15} />}
              style={{ display: 'none' }}
            />
          </Popconfirm>
        </>
      ) : null}
      {state === 'F' ? (
        <Popconfirm
          title={`重新运行（${name}）？`}
          placement="left"
          onConfirm={() => void onRestart(row)}
        >
          <Button type="text" size="small" title="重新运行" icon={<RotateCcw size={15} />} />
        </Popconfirm>
      ) : null}
      <Popconfirm
        title={`删除（${name}）？`}
        placement="topRight"
        onConfirm={() => void onRemove(row)}
      >
        <Button danger type="text" size="small" title="删除" icon={<Trash2 size={15} />} />
      </Popconfirm>
    </Space>
  );
}

function CreateFlowInstanceModal({
  open,
  pluginContext,
  flowCode,
  flowName,
  userOptions,
  unitOptions,
  onCancel,
  onCreated,
}: CreateFlowInstanceModalProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm<FlowInstanceCreateInput>();
  const [loading, setLoading] = useState(false);
  const [paramLists, setParamLists] = useState<FlowParamLists>(() => getFlowParamLists());
  const [roleErrors, setRoleErrors] = useState<Record<string, string>>({});
  const unitTree = useMemo<NonNullable<TreeSelectProps['treeData']>>(
    () => buildUnitTree(unitOptions) as NonNullable<TreeSelectProps['treeData']>,
    [unitOptions],
  );

  const loadParams = useCallback(async () => {
    const [variables, stages, roles, organizes] = await Promise.all([
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listVariables, undefined),
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listStages, undefined),
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listRoles, undefined),
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listOrganizes, undefined),
    ]);
    setParamLists({ variables, stages, roles, organizes });
  }, [pluginContext]);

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
      message.error(error instanceof Error ? error.message : '流程参数加载失败');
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
        errors[code] = `${getFlowParamLabel(row, ['roleName'], code)}不能为空`;
        return errors;
      }, {});
      setRoleErrors(nextErrors);
      if (Object.keys(nextErrors).length === 0) {
        return true;
      }
      message.error('请设置办件角色');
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
      await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.createInstance, payload);
      message.success('保存成功');
      form.resetFields();
      onCreated();
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        return;
      }
      message.error(error instanceof Error ? error.message : '保存失败');
    } finally {
      setLoading(false);
    }
  }, [flowCode, flowName, form, onCreated, pluginContext, validateRoleUsers]);

  return (
    <Modal
      title="创建流程实例"
      open={open}
      width={900}
      confirmLoading={loading}
      onOk={() => void handleOk()}
      onCancel={onCancel}
      destroyOnHidden
    >
      <Form form={form} className="workflow-instance-create" labelCol={{ span: 8 }}>
        <div className="workflow-instance-create__grid">
          <Form.Item name="flowCode" label="流程代码">
            <Input readOnly />
          </Form.Item>
          <Form.Item name="flowName" label="流程名称">
            <Input readOnly />
          </Form.Item>
          <Form.Item
            name="flowOptName"
            label="实例名称"
            rules={[{ required: true, message: '请输入实例名称' }]}
          >
            <Input disabled={loading} />
          </Form.Item>
          <Form.Item
            name="flowOptTag"
            label="业务号"
            rules={[{ required: true, message: '请输入业务号' }]}
          >
            <Input disabled={loading} />
          </Form.Item>
          <Form.Item
            name="userCode"
            label="发起人"
            rules={[{ required: true, message: '请选择发起人' }]}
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
            label="机构"
            rules={[{ required: true, message: '请选择机构' }]}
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
          title="设置流程变量"
          rows={paramLists.variables}
          section="variables"
          codeKeys={['varName']}
          labelKeys={['varDesc', 'varName']}
          disabled={loading}
          onChange={updateSectionValue}
        />
        <InputSection
          title="设置流程阶段"
          rows={paramLists.stages}
          section="stages"
          codeKeys={['stageCode']}
          labelKeys={['stageName', 'stageCode']}
          disabled={loading}
          onChange={updateSectionValue}
        />
        <SelectSection
          title="设置办件角色"
          rows={paramLists.roles}
          section="flowRoleUsers"
          userOptions={userOptions}
          disabled={loading}
          required
          errors={roleErrors}
          onChange={updateSectionValue}
        />
        <SelectSection
          title="设置组织角色"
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
  const { message } = App.useApp();
  const flowCode = getString(tab.params?.flowCode || tab.instanceId?.replace(/^flow:/, ''));
  const flowName = getString(tab.params?.flowName || tab.fileName || flowCode);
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
    showTotal: (total) => `总共 ${total} 条`,
  });
  const queryRef = useRef<FlowInstanceSearchParams>({});
  const paginationRef = useRef<TablePaginationConfig>(pagination);
  const isStrictModeStableRef = useRef(false);
  const loadRowsRef = useRef<typeof loadRows>(undefined as never);

  const FLOW_INSTANCE_STATES: FlowDictOption[] = [
    { value: 'N', label: '正常', color: 'blue' },
    { value: 'C', label: '完成', color: 'green' },
    { value: 'P', label: '暂停/挂起', color: 'orange' },
    { value: 'F', label: '强制结束', color: 'red' },
  ];

  const TIMER_STATUS_MAP: Record<string, string> = {
    F: '不计时',
    T: '计时中',
    P: '计时暂停',
    W: '已预警',
    E: '已逾期处理',
    N: '未开始',
    S: '同步节点',
  };

  const stateMap = useMemo(() => getInstanceStateMap(FLOW_INSTANCE_STATES), []);
  const stateOptions = useMemo(() => getInstanceStateOptions(FLOW_INSTANCE_STATES), []);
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
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.getModuleContext, undefined),
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listUsers, undefined),
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listUnits, undefined),
    ]);
    setHostContext(moduleContext);
    setUsers(userOptionsResult);
    setUnits(unitOptionsResult);
  }, [pluginContext]);

  useEffect(() => {
    paginationRef.current = pagination;
  }, [pagination]);

  // 标记组件已通过 StrictMode 的双重挂载验证，避免开发模式下重复请求
  useEffect(() => {
    return () => {
      isStrictModeStableRef.current = true;
    };
  }, []);

  const loadRows = useCallback(
    async (
      nextQuery: FlowInstanceSearchParams = queryRef.current,
      nextPage: TablePaginationConfig = paginationRef.current,
    ) => {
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
        message.error(error instanceof Error ? error.message : '实例列表加载失败');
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
    if (!isStrictModeStableRef.current) {
      return;
    }
    void loadMeta().catch((error) => {
      message.error(error instanceof Error ? error.message : '流程实例元数据加载失败');
    });
  }, [loadMeta]);

  useEffect(() => {
    if (!isStrictModeStableRef.current) {
      return;
    }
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
        message.error('实例号不能为空');
        return;
      }
      try {
        await executeFlowHostCommand(pluginContext, commandId, { flowInstId });
        message.success(successText);
        await loadRows();
      } catch (error) {
        message.error(error instanceof Error ? error.message : '操作失败');
      }
    },
    [loadRows, pluginContext],
  );

  const remove = useCallback(
    async (row: FlowInstanceListItem) => {
      const flowInstId = getString(row.flowInstId);
      if (!flowInstId) {
        message.error('实例号不能为空');
        return;
      }
      try {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.deleteInstance, {
          flowInstId,
        });
        message.success('删除成功');
        await loadRows();
      } catch (error) {
        message.error(error instanceof Error ? error.message : '删除失败');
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
      message.success('删除成功');
      await loadRows();
    } catch (error) {
      message.error(error instanceof Error ? error.message : '批量删除失败');
    }
  }, [loadRows, pluginContext, selectedRows]);

  const columns: TableProps<FlowInstanceListItem>['columns'] = useMemo(
    () => [
      { title: '实例号', dataIndex: 'flowInstId', ellipsis: true },
      {
        title: '实例名称',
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
                  label: `【实例】 ${getString(value)}`,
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
      { title: '业务号', dataIndex: 'flowOptTag', ellipsis: true },
      {
        title: '状态',
        dataIndex: 'instState',
        align: 'center',
        render: (value) => <StateTag value={value} stateMap={stateMap} />,
      },
      { title: '发起人', dataIndex: 'userCode', align: 'center' },
      { title: '机构', dataIndex: 'unitCode', align: 'center' },
      {
        title: '计时状态',
        dataIndex: 'timerStatus',
        align: 'center',
        render: (value: unknown) => TIMER_STATUS_MAP[getString(value)] ?? getString(value) ?? '-',
      },
      { title: '预警时间', dataIndex: 'warningTime', align: 'center' },
      { title: '暂停时间', dataIndex: 'pauseTime', align: 'center' },
      { title: '最后期限', dataIndex: 'deadlineTime', align: 'center' },
      { title: '创建时间', dataIndex: 'createTime', align: 'center' },
      {
        title: '操作',
        dataIndex: 'operation',
        fixed: 'right',
        width: 110,
        render: (_value, row) => (
          <FlowInstanceOperation
            row={row}
            onSuspend={(item) => operate(FLOW_HOST_COMMAND_IDS.suspendInstance, item, '已暂停')}
            onActivate={(item) => operate(FLOW_HOST_COMMAND_IDS.activateInstance, item, '已唤醒')}
            onStop={(item) => operate(FLOW_HOST_COMMAND_IDS.stopInstance, item, '已强制结束')}
            onRestart={(item) => operate(FLOW_HOST_COMMAND_IDS.restartInstance, item, '已重新运行')}
            onRemove={remove}
          />
        ),
      },
    ],
    [commandAccess, flowCode, operate, remove, stateMap],
  );

  if (!flowCode) {
    return (
      <div className="workflow-instance-list">
        <Empty description="缺少流程代码，无法打开实例列表" />
      </div>
    );
  }

  return (
    <div className="workflow-instance-list">
      <div className="workflow-instance-list__filters">
        <Input
          size="small"
          allowClear
          placeholder="请输入实例号"
          value={queryRef.current.flowInstId}
          onChange={(event) => {
            queryRef.current = { ...queryRef.current, flowInstId: event.target.value || undefined };
          }}
          onPressEnter={() => void handleSearch()}
        />
        <Input
          size="small"
          allowClear
          placeholder="请输入实例名称"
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
          placeholder="请选择状态"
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
          placeholder="请选择发起人"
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
          搜索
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
          重置
        </Button>
      </div>
      <div className="workflow-instance-list__toolbar">
        <Button type="primary" size="small" onClick={() => setCreateOpen(true)}>
          新建
        </Button>
        <Popconfirm
          title="批量删除选中项？"
          disabled={!selectedRows.length}
          onConfirm={() => void removeBatch()}
        >
          <Button danger size="small" disabled={!selectedRows.length}>
            批量删除
          </Button>
        </Popconfirm>
        <Button size="small" icon={<RefreshCw size={14} />} onClick={() => void loadRows()}>
          刷新
        </Button>
      </div>
      <Spin spinning={loading}>
        <Table<FlowInstanceListItem>
          rowKey={getRowKey}
          size="small"
          dataSource={rows}
          columns={columns}
          pagination={pagination}
          scroll={{ x: 1560 }}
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
