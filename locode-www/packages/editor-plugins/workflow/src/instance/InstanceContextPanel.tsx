import { useRefreshWorkflowFormErrors } from '../form-locale';
import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { InspectorTabRenderContext } from '@shenbi/editor-plugin-api';
import { App, Form, Input, Modal, Popconfirm, Select, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Inbox, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import { useFlowInspectorState } from '../flow-store';
import type {
  FlowInstanceRole,
  FlowInstanceVariable,
  FlowUserOption,
  InstanceContextEditorState,
  InstanceRoleDraft,
  InstanceVariableDraft,
} from '../types';

const INSTANCE_CONTEXT_CACHE_TTL = 800;
const instanceContextRequestCache = new Map<
  string,
  { promise: Promise<FlowInstanceRole[] | FlowInstanceVariable[]>; expiresAt: number }
>();

function executeCachedRows<T extends FlowInstanceRole[] | FlowInstanceVariable[]>(
  cacheKey: string,
  force: boolean,
  request: () => Promise<T>,
): Promise<T> {
  const now = Date.now();
  const cached = instanceContextRequestCache.get(cacheKey);
  if (!force && cached && cached.expiresAt > now) {
    return cached.promise as Promise<T>;
  }

  const promise = request();
  instanceContextRequestCache.set(cacheKey, {
    promise,
    expiresAt: now + INSTANCE_CONTEXT_CACHE_TTL,
  });

  promise
    .then(() => {
      const current = instanceContextRequestCache.get(cacheKey);
      if (current?.promise === promise) {
        current.expiresAt = Date.now() + INSTANCE_CONTEXT_CACHE_TTL;
      }
    })
    .catch(() => {
      const current = instanceContextRequestCache.get(cacheKey);
      if (current?.promise === promise) {
        instanceContextRequestCache.delete(cacheKey);
      }
    });

  return promise;
}

function getString(value: unknown): string {
  return typeof value === 'string'
    ? value
    : value === undefined || value === null
      ? ''
      : String(value);
}

function formatUserLabel(option: FlowUserOption): string {
  const userName = getString(option.userName || option.label).trim();
  const loginName = getString(option.loginName).trim();
  const userCode = getString(option.userCode || option.value).trim();
  const name = userName || loginName || userCode;
  const account = loginName || userCode;
  return name && account && name !== account ? `${name} (${account})` : name || account;
}

function getRecordKey(prefix: string, row: Record<string, unknown>, fields: string[]): string {
  const fieldKey = fields
    .map((field) => getString(row[field]))
    .filter(Boolean)
    .join(':');
  return fieldKey || `${prefix}:${JSON.stringify(row)}`;
}

function getRoleRowKey(row: FlowInstanceRole): string {
  return getRecordKey('role', row, ['flowInstId', 'roleCode', 'userCode', 'runToken', 'userOrder']);
}

function getVariableRowKey(row: FlowInstanceVariable): string {
  return getRecordKey('variable', row, ['flowInstId', 'varName', 'runToken']);
}

function renderEmpty(text: string) {
  return (
    <div className="flow-context__empty">
      <Inbox size={20} />
      <span>{text}</span>
    </div>
  );
}

export function InstanceContextPanel({ context }: { context: InspectorTabRenderContext }) {
  const locale = useCurrentLocale();
  const { message } = App.useApp();
  const [form] = Form.useForm<Partial<InstanceRoleDraft & InstanceVariableDraft>>();
  useRefreshWorkflowFormErrors(form);
  const pluginContext = context.environment?.pluginContext;
  const inspectorState = useFlowInspectorState();
  const flowInstId = inspectorState.flowInstId;
  const [roles, setRoles] = useState<FlowInstanceRole[]>([]);
  const [variables, setVariables] = useState<FlowInstanceVariable[]>([]);
  const [loadingRoles, setLoadingRoles] = useState(false);
  const [loadingVariables, setLoadingVariables] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userOptions, setUserOptions] = useState<FlowUserOption[]>([]);
  const [editor, setEditor] = useState<InstanceContextEditorState | null>(null);

  const canOperate = Boolean(pluginContext && flowInstId);

  useEffect(() => {
    if (editor) {
      form.setFieldsValue(editor.draft);
    }
  }, [editor, form]);

  const userSelectOptions = useMemo(
    () =>
      userOptions
        .map((item) => ({
          value: getString(item.userCode || item.value),
          label: formatUserLabel(item),
        }))
        .filter((item) => item.value),
    [userOptions],
  );

  const loadUsers = useCallback(async () => {
    if (!pluginContext) {
      setUserOptions([]);
      return;
    }
    setLoadingUsers(true);
    try {
      const nextUsers = await executeFlowHostCommand(
        pluginContext,
        FLOW_HOST_COMMAND_IDS.listUsers,
        undefined,
      );
      setUserOptions(nextUsers ?? []);
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : workflowText('instanceContextPanel.loadUsers.failedToLoadUsers'),
      );
    } finally {
      setLoadingUsers(false);
    }
  }, [message, pluginContext]);

  const loadRoles = useCallback(
    async (force = false) => {
      if (!pluginContext || !flowInstId) {
        setRoles([]);
        return;
      }
      setLoadingRoles(true);
      try {
        const nextRoles = await executeCachedRows(`roles:${flowInstId}`, force, () =>
          executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listInstanceRoles, {
            flowInstId,
          }),
        );
        setRoles(nextRoles ?? []);
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : workflowText('instanceContextPanel.loadRoles.failedToLoadRoles'),
        );
      } finally {
        setLoadingRoles(false);
      }
    },
    [flowInstId, message, pluginContext],
  );

  const loadVariables = useCallback(
    async (force = false) => {
      if (!pluginContext || !flowInstId) {
        setVariables([]);
        return;
      }
      setLoadingVariables(true);
      try {
        const nextVariables = await executeCachedRows(`variables:${flowInstId}`, force, () =>
          executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listInstanceVariables, {
            flowInstId,
          }),
        );
        setVariables(nextVariables ?? []);
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : workflowText('instanceContextPanel.loadVariables.failedToLoadVariables'),
        );
      } finally {
        setLoadingVariables(false);
      }
    },
    [flowInstId, message, pluginContext],
  );

  useEffect(() => {
    void loadRoles();
    void loadVariables();
  }, [loadRoles, loadVariables]);

  useEffect(() => {
    if (editor?.kind !== 'role' || userOptions.length > 0 || loadingUsers) {
      return;
    }
    void loadUsers();
  }, [editor?.kind, loadUsers, loadingUsers, userOptions.length]);

  const removeRole = useCallback(
    async (row: FlowInstanceRole) => {
      if (!pluginContext || !flowInstId) return;
      const roleCode = getString(row.roleCode).trim();
      const userCode = getString(row.userCode).trim();
      if (!roleCode) return;
      try {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.deleteInstanceRole, {
          flowInstId,
          roleCode,
          runToken: getString(row.runToken).trim() || 'T',
          ...(userCode ? { userCode } : {}),
        });
        message.success(workflowText('instanceContextPanel.removeRole.deletedSuccessfully'));
        await loadRoles(true);
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : workflowText('instanceContextPanel.removeRole.deletionFailed'),
        );
      }
    },
    [flowInstId, loadRoles, message, pluginContext],
  );

  const removeVariable = useCallback(
    async (row: FlowInstanceVariable) => {
      if (!pluginContext || !flowInstId) return;
      const varName = getString(row.varName).trim();
      const runToken = getString(row.runToken).trim();
      if (!varName) return;
      try {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.deleteInstanceVariable, {
          flowInstId,
          varName,
          ...(runToken ? { runToken } : {}),
        });
        message.success(workflowText('instanceContextPanel.removeVariable.deletedSuccessfully'));
        await loadVariables(true);
      } catch (error) {
        message.error(
          error instanceof Error
            ? error.message
            : workflowText('instanceContextPanel.removeVariable.deletionFailed'),
        );
      }
    },
    [flowInstId, loadVariables, message, pluginContext],
  );

  const roleColumns = useMemo<ColumnsType<FlowInstanceRole>>(
    () => [
      {
        get title() {
          return workflowText('instanceContextPanel.roleColumns.title.roleCode');
        },
        dataIndex: 'roleCode',
        ellipsis: true,
        render: getString,
      },
      {
        get title() {
          return workflowText('instanceContextPanel.roleColumns.title.users');
        },
        dataIndex: 'userName',
        ellipsis: true,
        render: (value, row) => getString(value || row.userCode),
      },
      {
        get title() {
          return workflowText('instanceContextPanel.roleColumns.title.token');
        },
        dataIndex: 'runToken',
        ellipsis: true,
        render: getString,
      },
      {
        get title() {
          return workflowText('instanceContextPanel.roleColumns.title.actions');
        },
        key: 'operation',
        className: 'flow-context__operation-head',
        render: (_, row) => (
          <div className="flow-context__operation-cell">
            <Popconfirm
              title={workflowText('instanceContextPanel.confirmDeleteRole', {
                name: getString(row.roleCode) || workflowText('context.roleFallback'),
              })}
              okText={workflowText('delete')}
              cancelText={workflowText('cancel')}
              okButtonProps={{ danger: true, size: 'small' }}
              cancelButtonProps={{ size: 'small' }}
              placement="left"
              disabled={!canOperate}
              onConfirm={() => removeRole(row)}
            >
              <button
                type="button"
                className="flow-context__icon-button flow-context__icon-button--danger"
                title={workflowText('delete')}
                disabled={!canOperate}
              >
                <Trash2 size={13} />
              </button>
            </Popconfirm>
          </div>
        ),
      },
    ],
    [canOperate, removeRole, locale],
  );

  const variableColumns = useMemo<ColumnsType<FlowInstanceVariable>>(
    () => [
      {
        get title() {
          return workflowText('instanceContextPanel.variableColumns.title.variableName');
        },
        dataIndex: 'varName',
        ellipsis: true,
        render: getString,
      },
      {
        get title() {
          return workflowText('instanceContextPanel.variableColumns.title.variableValue');
        },
        dataIndex: 'varValue',
        ellipsis: true,
        render: getString,
      },
      {
        get title() {
          return workflowText('instanceContextPanel.variableColumns.title.token');
        },
        dataIndex: 'runToken',
        ellipsis: true,
        render: getString,
      },
      {
        get title() {
          return workflowText('instanceContextPanel.variableColumns.title.actions');
        },
        key: 'operation',
        className: 'flow-context__operation-head',
        render: (_, row) => (
          <div className="flow-context__operation-cell">
            <Popconfirm
              title={workflowText('instanceContextPanel.confirmDeleteVariable', {
                name: getString(row.varName) || workflowText('context.variableFallback'),
              })}
              okText={workflowText('delete')}
              cancelText={workflowText('cancel')}
              okButtonProps={{ danger: true, size: 'small' }}
              cancelButtonProps={{ size: 'small' }}
              placement="left"
              disabled={!canOperate}
              onConfirm={() => removeVariable(row)}
            >
              <button
                type="button"
                className="flow-context__icon-button flow-context__icon-button--danger"
                title={workflowText('delete')}
                disabled={!canOperate}
              >
                <Trash2 size={13} />
              </button>
            </Popconfirm>
          </div>
        ),
      },
    ],
    [canOperate, removeVariable, locale],
  );

  const submitEditor = async () => {
    if (!editor || !pluginContext || !flowInstId) return;
    let values: Partial<InstanceRoleDraft & InstanceVariableDraft>;
    try {
      values = await form.validateFields();
    } catch (error) {
      return;
    }
    try {
      if (editor.kind === 'role') {
        const draft = { ...editor.draft, ...values };
        const roleCode = draft.roleCode.trim();
        const userCode = draft.userCode.trim();
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.createInstanceRole, {
          flowInstId,
          roleCode,
          userCode,
          ...(draft.runToken.trim() ? { runToken: draft.runToken.trim() } : {}),
        });
        message.success(workflowText('instanceContextPanel.submitEditor.createdSuccessfully'));
        setEditor(null);
        await loadRoles(true);
        return;
      }

      const draft = { ...editor.draft, ...values };
      const varName = draft.varName.trim();
      await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.saveInstanceVariable, {
        flowInstId,
        varName,
        varValue: draft.varValue,
        ...(draft.runToken.trim() ? { runToken: draft.runToken.trim() } : {}),
      });
      message.success(workflowText('instanceContextPanel.submitEditor.savedSuccessfully'));
      setEditor(null);
      await loadVariables(true);
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : workflowText('instanceContextPanel.submitEditor.operationFailed'),
      );
    }
  };

  if (!flowInstId) {
    return (
      <div className="flow-context">
        <div className="flow-outline__empty">
          {workflowText(
            'instanceContextPanel.InstanceContextPanel.openAWorkflowInstanceToViewItsContext',
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flow-context">
      <section className="flow-context__section">
        <div className="flow-context__section-header">
          <button type="button" className="flow-context__section-toggle">
            <span>{workflowText('instanceContextPanel.InstanceContextPanel.roles')}</span>
          </button>
          <div className="flow-context__section-actions">
            <button
              type="button"
              className="flow-context__text-button flow-context__text-button--primary"
              title={workflowText('instanceContextPanel.InstanceContextPanel.title.new')}
              disabled={!canOperate}
              onClick={() =>
                setEditor({ kind: 'role', draft: { roleCode: '', userCode: '', runToken: '' } })
              }
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              className="flow-context__text-button"
              title={workflowText('refresh')}
              disabled={loadingRoles}
              onClick={() => void loadRoles(true)}
            >
              {loadingRoles ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <RefreshCw size={13} />
              )}
            </button>
          </div>
        </div>
        <div className="flow-context__table-wrap">
          <Table<FlowInstanceRole>
            className="flow-context__table"
            rowKey={getRoleRowKey}
            columns={roleColumns}
            dataSource={roles}
            loading={loadingRoles}
            pagination={false}
            size="small"
            locale={{
              emptyText: renderEmpty(
                workflowText('instanceContextPanel.InstanceContextPanel.locale.emptyText.noRoles'),
              ),
            }}
          />
        </div>
      </section>

      <section className="flow-context__section">
        <div className="flow-context__section-header">
          <button type="button" className="flow-context__section-toggle">
            <span>{workflowText('instanceContextPanel.InstanceContextPanel.variables')}</span>
          </button>
          <div className="flow-context__section-actions">
            <button
              type="button"
              className="flow-context__text-button flow-context__text-button--primary"
              title={workflowText('instanceContextPanel.InstanceContextPanel.title.new')}
              disabled={!canOperate}
              onClick={() =>
                setEditor({ kind: 'variable', draft: { varName: '', varValue: '', runToken: '' } })
              }
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              className="flow-context__text-button"
              title={workflowText('refresh')}
              disabled={loadingVariables}
              onClick={() => void loadVariables(true)}
            >
              {loadingVariables ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <RefreshCw size={13} />
              )}
            </button>
          </div>
        </div>
        <div className="flow-context__table-wrap">
          <Table<FlowInstanceVariable>
            className="flow-context__table"
            rowKey={getVariableRowKey}
            columns={variableColumns}
            dataSource={variables}
            loading={loadingVariables}
            pagination={false}
            size="small"
            locale={{
              emptyText: renderEmpty(
                workflowText(
                  'instanceContextPanel.InstanceContextPanel.locale.emptyText.noVariables',
                ),
              ),
            }}
          />
        </div>
      </section>

      {editor ? (
        <Modal
          mask={{ blur: true, closable: false }}
          title={
            editor.kind === 'role'
              ? workflowText('instanceContextPanel.InstanceContextPanel.title.addRole')
              : workflowText('instanceContextPanel.InstanceContextPanel.title.addVariable')
          }
          open
          centered
          onOk={() => void submitEditor()}
          onCancel={() => setEditor(null)}
          okButtonProps={{ disabled: !canOperate }}
          destroyOnHidden
          forceRender
        >
          <Form
            form={form}
            labelCol={{ span: 4 }}
            onValuesChange={(_, values) => {
              if (!editor) return;
              if (editor.kind === 'role') {
                setEditor({
                  ...editor,
                  draft: { ...editor.draft, ...values } as InstanceRoleDraft,
                });
                return;
              }
              setEditor({
                ...editor,
                draft: { ...editor.draft, ...values } as InstanceVariableDraft,
              });
            }}
          >
            {editor.kind === 'role' ? (
              <>
                <Form.Item
                  name="roleCode"
                  label={workflowText('instanceContextPanel.InstanceContextPanel.label.roleCode')}
                  rules={[
                    {
                      required: true,
                      get message() {
                        return workflowText(
                          'instanceContextPanel.InstanceContextPanel.rules.message.enterARoleCode',
                        );
                      },
                    },
                  ]}
                >
                  <Input />
                </Form.Item>
                <Form.Item
                  name="userCode"
                  label={workflowText('instanceContextPanel.InstanceContextPanel.label.users')}
                  rules={[
                    {
                      required: true,
                      get message() {
                        return workflowText(
                          'instanceContextPanel.InstanceContextPanel.rules.message.selectAUser',
                        );
                      },
                    },
                  ]}
                >
                  <Select
                    allowClear
                    showSearch
                    popupMatchSelectWidth={false}
                    placeholder={workflowText(
                      'instanceContextPanel.InstanceContextPanel.placeholder.selectAUser',
                    )}
                    loading={loadingUsers}
                    optionFilterProp="label"
                    options={userSelectOptions}
                  />
                </Form.Item>
                <Form.Item
                  name="runToken"
                  label={workflowText('instanceContextPanel.InstanceContextPanel.label.token')}
                  rules={[
                    {
                      required: true,
                      get message() {
                        return workflowText(
                          'instanceContextPanel.InstanceContextPanel.rules.message.enterAToken',
                        );
                      },
                    },
                  ]}
                >
                  <Input />
                </Form.Item>
              </>
            ) : (
              <>
                <Form.Item
                  name="varName"
                  label={workflowText(
                    'instanceContextPanel.InstanceContextPanel.label.variableName',
                  )}
                  rules={[
                    {
                      required: true,
                      get message() {
                        return workflowText(
                          'instanceContextPanel.InstanceContextPanel.rules.message.enterAVariableName',
                        );
                      },
                    },
                  ]}
                >
                  <Input />
                </Form.Item>
                <Form.Item
                  name="varValue"
                  label={workflowText(
                    'instanceContextPanel.InstanceContextPanel.label.variableValue',
                  )}
                  rules={[
                    {
                      required: true,
                      get message() {
                        return workflowText(
                          'instanceContextPanel.InstanceContextPanel.rules.message.enterAVariableValue',
                        );
                      },
                    },
                  ]}
                >
                  <Input />
                </Form.Item>
                <Form.Item
                  name="runToken"
                  label={workflowText('instanceContextPanel.InstanceContextPanel.label.token')}
                  rules={[
                    {
                      required: true,
                      get message() {
                        return workflowText(
                          'instanceContextPanel.InstanceContextPanel.rules.message.enterAToken',
                        );
                      },
                    },
                  ]}
                >
                  <Input />
                </Form.Item>
              </>
            )}
          </Form>
        </Modal>
      ) : null}
    </div>
  );
}
