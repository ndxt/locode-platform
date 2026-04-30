import { Input } from 'antd';
import { Check, Plus, Search, Trash2, UserCog, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PermissionRole } from '../../types';
import { ROLE_STATUS_LABELS } from './role-utils';

interface RoleListPanelProps {
  roles: PermissionRole[];
  selectedRoleId: string;
  pendingDeleteId: string | null;
  onSelect: (roleId: string) => void;
  onCreate: () => void;
  onRequestDelete: (roleId: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (role: PermissionRole) => void;
}

export function RoleListPanel({
  roles,
  selectedRoleId,
  pendingDeleteId,
  onSelect,
  onCreate,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: RoleListPanelProps) {
  const [keyword, setKeyword] = useState('');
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

  return (
    <div className="permission-role-list">
      <div className="permission-section-title">
        <span>角色列表</span>
        <div className="permission-menu-list__tools">
          <Input
            size="small"
            allowClear
            className="permission-menu-list__search"
            placeholder="搜索角色名称"
            prefix={<Search size={13} />}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
          <button type="button" className="permission-role-list__create" onClick={onCreate}>
            <Plus size={14} />
          </button>
        </div>
      </div>
      <div className="permission-role-list__head">
        <span>角色名称</span>
        <span>状态</span>
        <span>成员</span>
      </div>
      <div className="permission-role-list__body">
        {filteredRoles.map((role) => {
          const isSelected = role.id === selectedRoleId;
          return (
            <div
              key={role.id}
              role="button"
              tabIndex={0}
              className={`permission-role-list__row ${
                isSelected ? 'permission-role-list__row--selected' : ''
              }`}
              onClick={() => onSelect(role.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  onSelect(role.id);
                }
              }}
            >
              <span className="permission-role-list__name">
                <UserCog size={14} />
                <span>{role.name}</span>
                <em>{role.code}</em>
                <span className="permission-role-list__actions">
                  {pendingDeleteId === role.id ? (
                    <>
                      <span
                        role="button"
                        tabIndex={0}
                        className="permission-role-list__action-confirm"
                        title="确认删除"
                        onClick={(event) => {
                          event.stopPropagation();
                          onConfirmDelete(role);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.stopPropagation();
                            onConfirmDelete(role);
                          }
                        }}
                      >
                        <Check size={13} />
                      </span>
                      <span
                        role="button"
                        tabIndex={0}
                        title="取消删除"
                        onClick={(event) => {
                          event.stopPropagation();
                          onCancelDelete();
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.stopPropagation();
                            onCancelDelete();
                          }
                        }}
                      >
                        <X size={13} />
                      </span>
                    </>
                  ) : (
                    <span
                      role="button"
                      tabIndex={0}
                      title="删除角色"
                      onClick={(event) => {
                        event.stopPropagation();
                        onRequestDelete(role.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.stopPropagation();
                          onRequestDelete(role.id);
                        }
                      }}
                    >
                      <Trash2 size={13} />
                    </span>
                  )}
                </span>
              </span>
              <span>
                <span className={`permission-status permission-status--${role.status}`}>
                  {ROLE_STATUS_LABELS[role.status]}
                </span>
              </span>
              <span>{role.userIds.length}</span>
            </div>
          );
        })}
        {filteredRoles.length === 0 ? (
          <div className="permission-role-list__empty">没有匹配的角色。</div>
        ) : null}
      </div>
    </div>
  );
}
