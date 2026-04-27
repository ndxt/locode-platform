import { Button, Checkbox, Input, InputNumber, Select } from 'antd';
import { useMemo, useState } from 'react';
import type { PermissionRole, PermissionUser } from '../../types';
import { getUserInitials } from './role-utils';

export interface RoleFormValues {
  name: string;
  code: string;
  status: PermissionRole['status'];
  order: number;
  description: string;
  remark: string;
  userIds: string[];
}

interface RoleBasicInfoTabProps {
  draft: RoleFormValues;
  users: PermissionUser[];
  onChange: (patch: Partial<RoleFormValues>) => void;
  onSave: () => void;
  onReset: () => void;
}

const USER_PAGE_SIZE = 10;

export function roleToForm(role: PermissionRole): RoleFormValues {
  return {
    name: role.name,
    code: role.code,
    status: role.status,
    order: role.order,
    description: role.description,
    remark: role.remark,
    userIds: [...role.userIds],
  };
}

export function RoleBasicInfoTab({
  draft,
  users,
  onChange,
  onSave,
  onReset,
}: RoleBasicInfoTabProps) {
  const [userKeyword, setUserKeyword] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const selectedUserIds = useMemo(() => new Set(draft.userIds), [draft.userIds]);
  const normalizedKeyword = userKeyword.trim().toLowerCase();
  const filteredUsers = useMemo(
    () =>
      users.filter((user) => {
        if (!normalizedKeyword) {
          return true;
        }
        return [user.name, user.account, user.org]
          .join(' ')
          .toLowerCase()
          .includes(normalizedKeyword);
      }),
    [normalizedKeyword, users],
  );
  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / USER_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedUsers = filteredUsers.slice(
    (safePage - 1) * USER_PAGE_SIZE,
    safePage * USER_PAGE_SIZE,
  );

  const toggleUser = (userId: string) => {
    const nextUserIds = new Set(draft.userIds);
    if (nextUserIds.has(userId)) {
      nextUserIds.delete(userId);
    } else {
      nextUserIds.add(userId);
    }
    onChange({ userIds: [...nextUserIds] });
  };

  return (
    <div className="permission-role-basic">
      <div className="permission-role-form">
        <label className="permission-menu-form__field">
          <span>
            角色名称 <b>*</b>
          </span>
          <Input value={draft.name} onChange={(event) => onChange({ name: event.target.value })} />
        </label>
        <label className="permission-menu-form__field">
          <span>
            角色编码 <b>*</b>
          </span>
          <Input value={draft.code} onChange={(event) => onChange({ code: event.target.value })} />
        </label>
        <label className="permission-menu-form__field">
          <span>状态</span>
          <Select
            value={draft.status}
            options={[
              { label: '启用', value: 'enabled' },
              { label: '停用', value: 'disabled' },
            ]}
            onChange={(status) => onChange({ status })}
          />
        </label>
        <label className="permission-menu-form__field">
          <span>排序</span>
          <InputNumber
            min={1}
            value={draft.order}
            onChange={(order) => onChange({ order: Number(order ?? 1) })}
          />
        </label>
        <label className="permission-menu-form__field permission-menu-form__field--wide">
          <span>说明</span>
          <Input
            value={draft.description}
            onChange={(event) => onChange({ description: event.target.value })}
          />
        </label>
        <label className="permission-menu-form__field permission-menu-form__field--wide">
          <span>备注</span>
          <Input.TextArea
            rows={2}
            value={draft.remark}
            onChange={(event) => onChange({ remark: event.target.value })}
          />
        </label>
      </div>

      <div className="permission-role-member-panel">
        <div className="permission-role-member-panel__head">
          <strong>成员范围</strong>
          <Input
            size="small"
            allowClear
            placeholder="搜索用户、账号或机构"
            value={userKeyword}
            onChange={(event) => {
              setUserKeyword(event.target.value);
              setCurrentPage(1);
            }}
          />
          <span>已选 {draft.userIds.length} 人</span>
        </div>
        <div className="permission-role-member-list">
          {pagedUsers.map((user) => (
            <label key={user.id} className="permission-role-member-list__row">
              <Checkbox
                checked={selectedUserIds.has(user.id)}
                onChange={() => toggleUser(user.id)}
              />
              <span className="permission-role-user__avatar">{getUserInitials(user.name)}</span>
              <span className="permission-role-user__name">{user.name}</span>
              <span className="permission-role-user__account">{user.account}</span>
              <span className="permission-role-user__org">{user.org}</span>
              <span
                className={`permission-role-user__status permission-role-user__status--${user.status}`}
              >
                {user.status === 'active' ? '启用' : '停用'}
              </span>
            </label>
          ))}
        </div>
        <div className="permission-role-users__pager">
          <span>
            第 {safePage}/{totalPages} 页 · 共 {filteredUsers.length} 人
          </span>
          <div>
            <Button
              size="small"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage(safePage - 1)}
            >
              上一页
            </Button>
            <Button
              size="small"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage(safePage + 1)}
            >
              下一页
            </Button>
          </div>
        </div>
      </div>

      <div className="permission-menu-form__footer">
        <Button type="primary" onClick={onSave}>
          保存
        </Button>
        <Button onClick={onReset}>重置</Button>
      </div>
    </div>
  );
}
