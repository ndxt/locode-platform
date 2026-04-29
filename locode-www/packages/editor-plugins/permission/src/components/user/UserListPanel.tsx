import { Button, Checkbox, Input, Select } from 'antd';
import { Check, Plus, Search, Trash2, UserRound, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PermissionOrgMember, PermissionOrgUnit, PermissionUser } from '../../types';
import { ORG_DUTY_OPTIONS, ORG_POSITION_OPTIONS, flattenOrgUnits } from '../org/org-utils';
import { getUserInitials } from '../role/role-utils';
import { filterUsers, USER_STATUS_LABELS, type UserFilters } from './user-utils';

interface UserListPanelProps {
  users: PermissionUser[];
  orgMembers: PermissionOrgMember[];
  orgUnits: PermissionOrgUnit[];
  selectedUserId: string;
  pendingDeleteId: string | null;
  onSelect: (userId: string) => void;
  onCreate: () => void;
  onRequestDelete: (userId: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (user: PermissionUser) => void;
}

const USER_PAGE_SIZE = 20;

export function UserListPanel({
  users,
  orgMembers,
  orgUnits,
  selectedUserId,
  pendingDeleteId,
  onSelect,
  onCreate,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: UserListPanelProps) {
  const [filters, setFilters] = useState<UserFilters>({
    keyword: '',
    orgId: '',
    duty: '',
    position: '',
    phone: '',
    tag: '',
    includeChildren: false,
  });
  const [page, setPage] = useState(1);
  const orgOptions = useMemo(
    () => flattenOrgUnits(orgUnits).map((org) => ({ label: org.name, value: org.id })),
    [orgUnits],
  );
  const filteredRows = useMemo(
    () => filterUsers(users, orgMembers, orgUnits, filters),
    [filters, orgMembers, orgUnits, users],
  );
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / USER_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filteredRows.slice((safePage - 1) * USER_PAGE_SIZE, safePage * USER_PAGE_SIZE);

  const updateFilter = (patch: Partial<UserFilters>) => {
    setFilters((previous) => ({ ...previous, ...patch }));
    setPage(1);
  };

  return (
    <div className="permission-user-list">
      <div className="permission-section-title">
        <span>人员列表</span>
        <div className="permission-menu-list__tools">
          <Button size="small" type="text" icon={<Plus size={14} />} onClick={onCreate} />
        </div>
      </div>

      <div className="permission-user-list__filters">
        <Input
          size="small"
          allowClear
          placeholder="搜索用户名或登录名"
          prefix={<Search size={13} />}
          value={filters.keyword}
          onChange={(event) => updateFilter({ keyword: event.target.value })}
        />
        <Select
          size="small"
          allowClear
          showSearch
          value={filters.orgId || undefined}
          placeholder="请选择部门"
          options={orgOptions}
          onChange={(orgId) => updateFilter({ orgId: orgId ?? '' })}
        />
        <Select
          size="small"
          allowClear
          value={filters.position || undefined}
          placeholder="请选择岗位"
          options={ORG_POSITION_OPTIONS.map((value) => ({ label: value, value }))}
          onChange={(position) => updateFilter({ position: position ?? '' })}
        />
        <Select
          size="small"
          allowClear
          value={filters.duty || undefined}
          placeholder="请选择职务"
          options={ORG_DUTY_OPTIONS.map((value) => ({ label: value, value }))}
          onChange={(duty) => updateFilter({ duty: duty ?? '' })}
        />
        <Input
          size="small"
          allowClear
          placeholder="搜索电话"
          value={filters.phone}
          onChange={(event) => updateFilter({ phone: event.target.value })}
        />
        <Input
          size="small"
          allowClear
          placeholder="搜索标签"
          value={filters.tag}
          onChange={(event) => updateFilter({ tag: event.target.value })}
        />
        <Checkbox
          checked={filters.includeChildren}
          onChange={(event) => updateFilter({ includeChildren: event.target.checked })}
        >
          包含下级部门
        </Checkbox>
      </div>

      <div className="permission-user-list__head">
        <span>用户名</span>
        <span>登录名</span>
        <span>手机</span>
        <span>状态</span>
        <span>操作</span>
      </div>
      <div className="permission-user-list__body">
        {pagedRows.map(({ user }) => {
          const isSelected = user.id === selectedUserId;
          return (
            <div
              key={user.id}
              role="button"
              tabIndex={0}
              className={`permission-user-list__row ${
                isSelected ? 'permission-user-list__row--selected' : ''
              }`}
              onClick={() => onSelect(user.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  onSelect(user.id);
                }
              }}
            >
              <span className="permission-role-member-list__user">
                <span className="permission-role-user__avatar">{getUserInitials(user.name)}</span>
                <span className="permission-role-user__name">{user.name}</span>
              </span>
              <span className="permission-role-user__account">{user.account}</span>
              <span>{user.phone || '-'}</span>
              <span>
                <span className={`permission-status permission-status--${user.status}`}>
                  {USER_STATUS_LABELS[user.status]}
                </span>
              </span>
              <span className="permission-role-member-list__actions">
                {pendingDeleteId === user.id ? (
                  <>
                    <button
                      type="button"
                      className="permission-role-member-list__confirm"
                      title="确认删除"
                      onClick={(event) => {
                        event.stopPropagation();
                        onConfirmDelete(user);
                      }}
                    >
                      <Check size={13} />
                    </button>
                    <button
                      type="button"
                      title="取消"
                      onClick={(event) => {
                        event.stopPropagation();
                        onCancelDelete();
                      }}
                    >
                      <X size={13} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    title="删除人员"
                    onClick={(event) => {
                      event.stopPropagation();
                      onRequestDelete(user.id);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </span>
            </div>
          );
        })}
        {!pagedRows.length ? (
          <div className="permission-role-member-list__empty">
            <UserRound size={16} />
            <span>没有匹配的人员。</span>
          </div>
        ) : null}
      </div>
      <div className="permission-role-users__pager">
        <span>
          第 {safePage}/{totalPages} 页 · 共 {filteredRows.length} 人
        </span>
        <div>
          <Button size="small" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
            上一页
          </Button>
          <Button
            size="small"
            disabled={safePage >= totalPages}
            onClick={() => setPage(safePage + 1)}
          >
            下一页
          </Button>
        </div>
      </div>
    </div>
  );
}
