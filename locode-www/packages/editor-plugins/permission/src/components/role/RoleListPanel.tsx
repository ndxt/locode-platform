import { permissionText, usePermissionLocale } from '../../i18n';
import { Button, Input, message, Popconfirm, Table, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Check, Copy, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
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

async function copyRoleCode(code: string) {
  try {
    await navigator.clipboard.writeText(code);
    void message.success(permissionText('roleCodeCopied'));
  } catch {
    void message.warning(permissionText('roleCodeCopyFailed'));
  }
}

function createRoleDraft(): PermissionRole {
  return {
    id: CREATE_ROLE_ID,
    name: '',
    code: '',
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
  const locale = usePermissionLocale();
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
        get title() {
          return permissionText('RoleListPanelCode');
        },
        dataIndex: 'code',
        key: 'code',
        ellipsis: true,
        render: (code: string, role) =>
          role.id === editingRoleId ? (
            <Input
              size="small"
              value={editDraft.code}
              placeholder={permissionText('enterCode')}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => updateEditDraft({ code: event.target.value })}
            />
          ) : (
            <span className="permission-role-list__code-cell">
              <span className="permission-role-list__code-text" title={code}>
                {code}
              </span>
              {code ? (
                <Tooltip title={permissionText('copyRoleCode')}>
                  <Button
                    type="text"
                    size="small"
                    className="permission-role-list__copy permission-action--primary"
                    icon={<Copy size={12} />}
                    aria-label={permissionText('copyRoleCode')}
                    onClick={(event) => {
                      event.stopPropagation();
                      void copyRoleCode(code);
                    }}
                  />
                </Tooltip>
              ) : null}
            </span>
          ),
      },
      {
        get title() {
          return permissionText('RoleListPanelName');
        },
        dataIndex: 'name',
        key: 'name',
        ellipsis: true,
        render: (name: string, role) =>
          role.id === editingRoleId ? (
            <Input
              size="small"
              value={editDraft.name}
              placeholder={permissionText('enterName')}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => updateEditDraft({ name: event.target.value })}
            />
          ) : role.code === 'public' || role.code === 'anonymous' ? (
            <strong>{name}</strong>
          ) : (
            name
          ),
      },
      {
        get title() {
          return permissionText('RoleBasicInfoTabDescription');
        },
        dataIndex: 'description',
        key: 'description',
        ellipsis: true,
        render: (description: string, role) =>
          role.id === editingRoleId ? (
            <Input
              size="small"
              value={editDraft.description}
              placeholder={permissionText('enterDescription')}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => updateEditDraft({ description: event.target.value })}
            />
          ) : (
            description || '-'
          ),
      },
      {
        get title() {
          return permissionText('members');
        },
        dataIndex: 'userIds',
        key: 'members',
        width: 72,
        ellipsis: true,
        render: (userIds: string[]) => userIds.length,
      },
      {
        get title() {
          return permissionText('actions');
        },
        key: 'actions',
        width: 70,
        render: (_, role) => {
          if (role.id === editingRoleId) {
            return (
              <span className="permission-role-list__row-actions">
                <Tooltip title={permissionText('common.save')}>
                  <Button
                    size="small"
                    className="permission-action--primary"
                    icon={<Check size={14} />}
                    aria-label={permissionText('common.save')}
                    onClick={(event) => {
                      event.stopPropagation();
                      void saveEdit(role);
                    }}
                  />
                </Tooltip>
                <Tooltip title={permissionText('common.cancel')}>
                  <Button
                    size="small"
                    className="permission-action--danger"
                    icon={<X size={14} />}
                    aria-label={permissionText('common.cancel')}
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
                  <Tooltip title={permissionText('editRole')}>
                    <Button
                      size="small"
                      className="permission-action--primary"
                      icon={<Pencil size={14} />}
                      aria-label={permissionText('editRole')}
                      onClick={(event) => {
                        event.stopPropagation();
                        startEdit(role);
                      }}
                    />
                  </Tooltip>
                  <Tooltip title={permissionText('deleteRole')}>
                    <Popconfirm
                      title={permissionText('deleteRoleConfirm', { name: role.name })}
                      okText={permissionText('common.delete')}
                      cancelText={permissionText('common.cancel')}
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
                        aria-label={permissionText('deleteRole')}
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
      locale,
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
        <span>{permissionText('roleList')}</span>
        <div className="permission-menu-list__tools">
          <Input
            size="small"
            allowClear
            className="permission-menu-list__search"
            placeholder={permissionText('searchRoleNameCodeOrDescription')}
            prefix={<Search size={13} />}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
          <Tooltip title={permissionText('addRole')}>
            <Button
              size="small"
              className="permission-role-list__create permission-action--primary"
              icon={<Plus size={14} />}
              aria-label={permissionText('addRole')}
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
        locale={{ emptyText: permissionText('noMatchingRoles') }}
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
