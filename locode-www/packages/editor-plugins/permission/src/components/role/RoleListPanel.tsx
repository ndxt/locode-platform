import { Button, Input, Popconfirm, Table, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Check, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import type { PermissionRole } from '../../types';

export interface RoleListEditValues {
  code: string;
  name: string;
  description: string;
}

interface RoleListPanelProps {
  roles: PermissionRole[];
  selectedRoleId: string;
  onSelect: (roleId: string) => void;
  onCreate: (values: RoleListEditValues) => boolean | Promise<boolean>;
  onUpdate: (role: PermissionRole, values: RoleListEditValues) => boolean | Promise<boolean>;
  onConfirmDelete: (role: PermissionRole) => void | Promise<void>;
}

const CREATE_ROLE_ID = '__permission-role-create__';

function createRoleCodeSuffix(): string {
  return Date.now().toString(36);
}

function createRoleDraft(): PermissionRole {
  const suffix = createRoleCodeSuffix();
  return {
    id: CREATE_ROLE_ID,
    name: '',
    code: `role_${suffix}`,
    kind: 'normal',
    status: 'enabled',
    description: '',
    remark: '',
    order: 0,
    userIds: [],
    memberGrants: [],
  };
}

function roleToEditValues(role: PermissionRole): RoleListEditValues {
  return {
    code: role.code,
    name: role.name,
    description: role.description,
  };
}

export function RoleListPanel({
  roles,
  selectedRoleId,
  onSelect,
  onCreate,
  onUpdate,
  onConfirmDelete,
}: RoleListPanelProps) {
  const [keyword, setKeyword] = useState('');
  const [creatingRole, setCreatingRole] = useState<PermissionRole | null>(null);
  const [editingRoleId, setEditingRoleId] = useState('');
  const [editDraft, setEditDraft] = useState<RoleListEditValues>({
    code: '',
    name: '',
    description: '',
  });
  const normalizedKeyword = keyword.trim().toLowerCase();
  const filteredRoles = useMemo(
    () =>
      roles.filter((role) => {
        if (!normalizedKeyword) {
          return true;
        }
        return [role.name, role.code, role.description]
          .join(' ')
          .toLowerCase()
          .includes(normalizedKeyword);
      }),
    [normalizedKeyword, roles],
  );
  const tableRoles = useMemo(
    () => (creatingRole ? [creatingRole, ...filteredRoles] : filteredRoles),
    [creatingRole, filteredRoles],
  );

  const startCreate = useCallback(() => {
    const nextRole = createRoleDraft();
    setCreatingRole(nextRole);
    setEditingRoleId(CREATE_ROLE_ID);
    setEditDraft(roleToEditValues(nextRole));
  }, []);

  const startEdit = useCallback((role: PermissionRole) => {
    if (role.kind !== 'normal') {
      return;
    }
    setCreatingRole(null);
    setEditingRoleId(role.id);
    setEditDraft(roleToEditValues(role));
  }, []);

  const cancelEdit = useCallback(() => {
    setCreatingRole(null);
    setEditingRoleId('');
    setEditDraft({ code: '', name: '', description: '' });
  }, []);

  const updateEditDraft = useCallback((patch: Partial<RoleListEditValues>) => {
    setEditDraft((previous) => ({ ...previous, ...patch }));
  }, []);

  const saveEdit = useCallback(
    async (role: PermissionRole) => {
      const saved =
        role.id === CREATE_ROLE_ID ? await onCreate(editDraft) : await onUpdate(role, editDraft);
      if (saved) {
        cancelEdit();
      }
    },
    [cancelEdit, editDraft, onCreate, onUpdate],
  );

  const columns = useMemo<ColumnsType<PermissionRole>>(
    () => [
      {
        title: '编码',
        dataIndex: 'code',
        key: 'code',
        ellipsis: true,
        render: (code: string, role) =>
          role.id === editingRoleId ? (
            <Input
              size="small"
              value={editDraft.code}
              placeholder="请输入编码"
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => updateEditDraft({ code: event.target.value })}
            />
          ) : (
            code
          ),
      },
      {
        title: '名称',
        dataIndex: 'name',
        key: 'name',
        ellipsis: true,
        render: (name: string, role) =>
          role.id === editingRoleId ? (
            <Input
              size="small"
              value={editDraft.name}
              placeholder="请输入名称"
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => updateEditDraft({ name: event.target.value })}
            />
          ) : (
            name
          ),
      },
      {
        title: '描述',
        dataIndex: 'description',
        key: 'description',
        ellipsis: true,
        render: (description: string, role) =>
          role.id === editingRoleId ? (
            <Input
              size="small"
              value={editDraft.description}
              placeholder="请输入描述"
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => updateEditDraft({ description: event.target.value })}
            />
          ) : (
            description || '-'
          ),
      },
      {
        title: '成员数',
        dataIndex: 'userIds',
        key: 'members',
        width: 72,
        ellipsis: true,
        render: (userIds: string[]) => userIds.length,
      },
      {
        title: '操作',
        key: 'actions',
        width: 70,
        render: (_, role) => {
          if (role.id === editingRoleId) {
            return (
              <span className="permission-role-list__row-actions">
                <Tooltip title="保存">
                  <Button
                    size="small"
                    className="permission-action--primary"
                    icon={<Check size={14} />}
                    aria-label="保存"
                    onClick={(event) => {
                      event.stopPropagation();
                      void saveEdit(role);
                    }}
                  />
                </Tooltip>
                <Tooltip title="取消">
                  <Button
                    size="small"
                    className="permission-action--danger"
                    icon={<X size={14} />}
                    aria-label="取消"
                    onClick={(event) => {
                      event.stopPropagation();
                      cancelEdit();
                    }}
                  />
                </Tooltip>
              </span>
            );
          }
          return (
            <span className="permission-role-list__row-actions">
              {role.kind === 'normal' ? (
                <>
                  <Tooltip title="编辑角色">
                    <Button
                      size="small"
                      className="permission-action--primary"
                      icon={<Pencil size={14} />}
                      aria-label="编辑角色"
                      onClick={(event) => {
                        event.stopPropagation();
                        startEdit(role);
                      }}
                    />
                  </Tooltip>
                  <Tooltip title="删除角色">
                    <Popconfirm
                      title={`确认删除角色“${role.name}”吗？`}
                      okText="删除"
                      cancelText="取消"
                      onConfirm={(event) => {
                        event?.stopPropagation();
                        return onConfirmDelete(role);
                      }}
                      onPopupClick={(event) => event.stopPropagation()}
                    >
                      <Button
                        size="small"
                        className="permission-action--danger"
                        icon={<Trash2 size={14} />}
                        aria-label="删除角色"
                        onClick={(event) => event.stopPropagation()}
                      />
                    </Popconfirm>
                  </Tooltip>
                </>
              ) : null}
            </span>
          );
        },
      },
    ],
    [
      cancelEdit,
      editDraft.code,
      editDraft.description,
      editDraft.name,
      editingRoleId,
      onConfirmDelete,
      saveEdit,
      startEdit,
      updateEditDraft,
    ],
  );

  return (
    <div className="permission-role-list">
      <div className="permission-section-title">
        <span>角色列表</span>
        <div className="permission-menu-list__tools">
          <Input
            size="small"
            allowClear
            className="permission-menu-list__search"
            placeholder="搜索角色名称、编码或描述"
            prefix={<Search size={13} />}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
          <Tooltip title="新增角色">
            <Button
              size="small"
              className="permission-role-list__create permission-action--primary"
              icon={<Plus size={14} />}
              aria-label="新增角色"
              onClick={startCreate}
            />
          </Tooltip>
        </div>
      </div>
      <Table<PermissionRole>
        className="permission-table--fill"
        size="small"
        rowKey="id"
        pagination={false}
        columns={columns}
        dataSource={tableRoles}
        scroll={{ y: '100%' }}
        locale={{ emptyText: '没有匹配的角色。' }}
        rowClassName={(role) =>
          role.id === selectedRoleId || role.id === CREATE_ROLE_ID
            ? 'permission-role-list__table-row--selected'
            : ''
        }
        onRow={(role) => ({
          onClick: () => {
            if (role.id !== CREATE_ROLE_ID) {
              onSelect(role.id);
            }
          },
        })}
      />
    </div>
  );
}
