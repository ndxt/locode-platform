import { useCallback, useEffect, useMemo, useState } from 'react';
import type { InspectorTabRenderContext } from '@shenbi/editor-plugin-api';
import { App, Popconfirm, Select, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Inbox, Loader2, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import { useFlowInspectorState } from '../flow-store';
import type {
  FlowInstanceRole,
  FlowInstanceVariable,
  FlowUserOption,
  InstanceContextEditorState,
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
  const fieldKey = fields.map((field) => getString(row[field])).filter(Boolean).join(':');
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
  const { message } = App.useApp();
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
      message.error(error instanceof Error ? error.message : '用户列表加载失败');
    } finally {
      setLoadingUsers(false);
    }
  }, [message, pluginContext]);

  const loadRoles = useCallback(async (force = false) => {
    if (!pluginContext || !flowInstId) {
      setRoles([]);
      return;
    }
    setLoadingRoles(true);
    try {
      const nextRoles = await executeCachedRows(`roles:${flowInstId}`, force, () =>
        executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listInstanceRoles, { flowInstId }),
      );
      setRoles(nextRoles ?? []);
    } catch (error) {
      message.error(error instanceof Error ? error.message : '角色列表加载失败');
    } finally {
      setLoadingRoles(false);
    }
  }, [flowInstId, message, pluginContext]);

  const loadVariables = useCallback(async (force = false) => {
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
      message.error(error instanceof Error ? error.message : '变量列表加载失败');
    } finally {
      setLoadingVariables(false);
    }
  }, [flowInstId, message, pluginContext]);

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
          ...(userCode ? { userCode } : {}),
        });
        message.success('删除成功');
        await loadRoles(true);
      } catch (error) {
        message.error(error instanceof Error ? error.message : '删除失败');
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
        message.success('删除成功');
        await loadVariables(true);
      } catch (error) {
        message.error(error instanceof Error ? error.message : '删除失败');
      }
    },
    [flowInstId, loadVariables, message, pluginContext],
  );

  const roleColumns = useMemo<ColumnsType<FlowInstanceRole>>(
    () => [
      { title: '角色代码', dataIndex: 'roleCode', ellipsis: true, render: getString },
      {
        title: '用户',
        dataIndex: 'userName',
        ellipsis: true,
        render: (value, row) => getString(value || row.userCode),
      },
      { title: '令牌', dataIndex: 'runToken', ellipsis: true, render: getString },
      {
        title: '操作',
        key: 'operation',
        className: 'flow-context__operation-head',
        render: (_, row) => (
          <div className="flow-context__operation-cell">
            <Popconfirm
              title={`确定删除角色「${getString(row.roleCode) || '角色'}」吗？`}
              okText="删除"
              cancelText="取消"
              okButtonProps={{ danger: true, size: 'small' }}
              cancelButtonProps={{ size: 'small' }}
              placement="left"
              disabled={!canOperate}
              onConfirm={() => removeRole(row)}
            >
              <button
                type="button"
                className="flow-context__icon-button flow-context__icon-button--danger"
                title="删除"
                disabled={!canOperate}
              >
                <Trash2 size={13} />
              </button>
            </Popconfirm>
          </div>
        ),
      },
    ],
    [canOperate, removeRole],
  );

  const variableColumns = useMemo<ColumnsType<FlowInstanceVariable>>(
    () => [
      { title: '变量名称', dataIndex: 'varName', ellipsis: true, render: getString },
      { title: '变量值', dataIndex: 'varValue', ellipsis: true, render: getString },
      { title: '令牌', dataIndex: 'runToken', ellipsis: true, render: getString },
      {
        title: '操作',
        key: 'operation',
        className: 'flow-context__operation-head',
        render: (_, row) => (
          <div className="flow-context__operation-cell">
            <Popconfirm
              title={`确定删除变量「${getString(row.varName) || '变量'}」吗？`}
              okText="删除"
              cancelText="取消"
              okButtonProps={{ danger: true, size: 'small' }}
              cancelButtonProps={{ size: 'small' }}
              placement="left"
              disabled={!canOperate}
              onConfirm={() => removeVariable(row)}
            >
              <button
                type="button"
                className="flow-context__icon-button flow-context__icon-button--danger"
                title="删除"
                disabled={!canOperate}
              >
                <Trash2 size={13} />
              </button>
            </Popconfirm>
          </div>
        ),
      },
    ],
    [canOperate, removeVariable],
  );

  const submitEditor = async () => {
    if (!editor || !pluginContext || !flowInstId) return;
    try {
      if (editor.kind === 'role') {
        const roleCode = editor.draft.roleCode.trim();
        const userCode = editor.draft.userCode.trim();
        if (!roleCode || !userCode) {
          setEditor({ ...editor, error: '角色代码和用户不能为空' });
          return;
        }
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.createInstanceRole, {
          flowInstId,
          roleCode,
          userCode,
          ...(editor.draft.runToken.trim() ? { runToken: editor.draft.runToken.trim() } : {}),
        });
        message.success('新增成功');
        setEditor(null);
        await loadRoles(true);
        return;
      }

      const varName = editor.draft.varName.trim();
      if (!varName) {
        setEditor({ ...editor, error: '变量名称不能为空' });
        return;
      }
      await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.saveInstanceVariable, {
        flowInstId,
        varName,
        varValue: editor.draft.varValue,
        ...(editor.draft.runToken.trim() ? { runToken: editor.draft.runToken.trim() } : {}),
      });
      message.success('保存成功');
      setEditor(null);
      await loadVariables(true);
    } catch (error) {
      message.error(error instanceof Error ? error.message : '操作失败');
    }
  };

  if (!flowInstId) {
    return (
      <div className="flow-context">
        <div className="flow-outline__empty">打开流程实例后显示上下文。</div>
      </div>
    );
  }

  return (
    <div className="flow-context">
      <section className="flow-context__section">
        <div className="flow-context__section-header">
          <button type="button" className="flow-context__section-toggle">
            <span>角色列表</span>
          </button>
          <div className="flow-context__section-actions">
            <button
              type="button"
              className="flow-context__text-button flow-context__text-button--primary"
              title="新增"
              disabled={!canOperate}
              onClick={() => setEditor({ kind: 'role', draft: { roleCode: '', userCode: '', runToken: '' } })}
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              className="flow-context__text-button"
              title="刷新"
              disabled={loadingRoles}
              onClick={() => void loadRoles(true)}
            >
              {loadingRoles ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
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
            locale={{ emptyText: renderEmpty('暂无角色') }}
          />
        </div>
      </section>

      <section className="flow-context__section">
        <div className="flow-context__section-header">
          <button type="button" className="flow-context__section-toggle">
            <span>变量列表</span>
          </button>
          <div className="flow-context__section-actions">
            <button
              type="button"
              className="flow-context__text-button flow-context__text-button--primary"
              title="新增"
              disabled={!canOperate}
              onClick={() => setEditor({ kind: 'variable', draft: { varName: '', varValue: '', runToken: '' } })}
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              className="flow-context__text-button"
              title="刷新"
              disabled={loadingVariables}
              onClick={() => void loadVariables(true)}
            >
              {loadingVariables ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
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
            locale={{ emptyText: renderEmpty('暂无变量') }}
          />
        </div>
      </section>

      {editor ? (
        <div className="flow-context-modal" role="presentation">
          <div className="flow-context-modal__panel" role="dialog" aria-modal="true">
            <div className="flow-context-modal__header">
              <span>{editor.kind === 'role' ? '新增角色' : '新增变量'}</span>
              <button type="button" title="关闭" onClick={() => setEditor(null)}>
                <X size={14} />
              </button>
            </div>
            <div className="flow-context-modal__body">
              {editor.kind === 'role' ? (
                <>
                  <label className="flow-context-modal__field">
                    <span>角色代码<b>*</b></span>
                    <input
                      value={editor.draft.roleCode}
                      onChange={(event) =>
                        setEditor({ ...editor, error: undefined, draft: { ...editor.draft, roleCode: event.target.value } })
                      }
                    />
                  </label>
                  <label className="flow-context-modal__field">
                    <span>用户<b>*</b></span>
                    <Select
                      size="small"
                      allowClear
                      showSearch
                      popupMatchSelectWidth={false}
                      placeholder="请选择用户"
                      value={editor.draft.userCode || undefined}
                      loading={loadingUsers}
                      optionFilterProp="label"
                      options={userSelectOptions}
                      onChange={(value) =>
                        setEditor({ ...editor, error: undefined, draft: { ...editor.draft, userCode: value ?? '' } })
                      }
                    />
                  </label>
                  <label className="flow-context-modal__field">
                    <span>令牌</span>
                    <input
                      value={editor.draft.runToken}
                      onChange={(event) =>
                        setEditor({ ...editor, error: undefined, draft: { ...editor.draft, runToken: event.target.value } })
                      }
                    />
                  </label>
                </>
              ) : (
                <>
                  <label className="flow-context-modal__field">
                    <span>变量名称<b>*</b></span>
                    <input
                      value={editor.draft.varName}
                      onChange={(event) =>
                        setEditor({ ...editor, error: undefined, draft: { ...editor.draft, varName: event.target.value } })
                      }
                    />
                  </label>
                  <label className="flow-context-modal__field">
                    <span>变量值</span>
                    <input
                      value={editor.draft.varValue}
                      onChange={(event) =>
                        setEditor({ ...editor, error: undefined, draft: { ...editor.draft, varValue: event.target.value } })
                      }
                    />
                  </label>
                  <label className="flow-context-modal__field">
                    <span>令牌</span>
                    <input
                      value={editor.draft.runToken}
                      onChange={(event) =>
                        setEditor({ ...editor, error: undefined, draft: { ...editor.draft, runToken: event.target.value } })
                      }
                    />
                  </label>
                </>
              )}
              {editor.error ? <div className="flow-context-modal__error">{editor.error}</div> : null}
            </div>
            <div className="flow-context-modal__footer">
              <button type="button" onClick={() => setEditor(null)}>取消</button>
              <button type="button" disabled={!canOperate} onClick={submitEditor}>确定</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
