import { Button, Checkbox, Input, InputNumber, Modal, Select } from 'antd';
import { CalendarClock, Check, Link2, Unlink, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PermissionRole, PermissionRoleUserGrant, PermissionUser } from '../../types';
import { getUserInitials } from './role-utils';

export interface RoleFormValues {
  name: string;
  code: string;
  status: PermissionRole['status'];
  order: number;
  description: string;
  remark: string;
  userIds: string[];
  memberGrants: PermissionRoleUserGrant[];
}

interface RoleBasicInfoTabProps {
  draft: RoleFormValues;
  users: PermissionUser[];
  onChange: (patch: Partial<RoleFormValues>) => void;
  onSave: () => void;
  onReset: () => void;
}

const USER_PAGE_SIZE = 10;
const DEFAULT_EFFECTIVE_AT = '2026-04-27';

interface MemberRow {
  user: PermissionUser;
  grant: PermissionRoleUserGrant;
}

function getRoleMemberGrants(role: PermissionRole): PermissionRoleUserGrant[] {
  if (role.memberGrants) {
    return role.memberGrants.map((grant) => ({ ...grant }));
  }
  return role.userIds.map((userId) => ({
    userId,
    effectiveAt: '2026-01-01',
    expireAt: '',
  }));
}

export function roleToForm(role: PermissionRole): RoleFormValues {
  const memberGrants = getRoleMemberGrants(role);
  return {
    name: role.name,
    code: role.code,
    status: role.status,
    order: role.order,
    description: role.description,
    remark: role.remark,
    userIds: memberGrants.map((grant) => grant.userId),
    memberGrants,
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
  const [pendingUnlinkUserId, setPendingUnlinkUserId] = useState<string | null>(null);
  const [editingGrant, setEditingGrant] = useState<PermissionRoleUserGrant | null>(null);
  const [associateOpen, setAssociateOpen] = useState(false);
  const [associateKeyword, setAssociateKeyword] = useState('');
  const [associatePage, setAssociatePage] = useState(1);
  const [associateUserIds, setAssociateUserIds] = useState<string[]>([]);
  const [associateEffectiveAt, setAssociateEffectiveAt] = useState(DEFAULT_EFFECTIVE_AT);
  const [associateExpireAt, setAssociateExpireAt] = useState('');
  const memberGrantMap = useMemo(
    () => new Map(draft.memberGrants.map((grant) => [grant.userId, grant])),
    [draft.memberGrants],
  );
  const normalizedKeyword = userKeyword.trim().toLowerCase();
  const memberRows = useMemo<MemberRow[]>(
    () =>
      draft.memberGrants
        .map((grant) => {
          const user = users.find((item) => item.id === grant.userId);
          return user ? { user, grant } : null;
        })
        .filter((item): item is MemberRow => Boolean(item)),
    [draft.memberGrants, users],
  );
  const filteredMembers = useMemo(
    () =>
      memberRows.filter(({ user }) => {
        if (!normalizedKeyword) {
          return true;
        }
        return [user.name, user.account, user.org]
          .join(' ')
          .toLowerCase()
          .includes(normalizedKeyword);
      }),
    [memberRows, normalizedKeyword],
  );
  const totalPages = Math.max(1, Math.ceil(filteredMembers.length / USER_PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedMembers = filteredMembers.slice(
    (safePage - 1) * USER_PAGE_SIZE,
    safePage * USER_PAGE_SIZE,
  );
  const normalizedAssociateKeyword = associateKeyword.trim().toLowerCase();
  const associateCandidates = useMemo(
    () =>
      users.filter((user) => {
        if (memberGrantMap.has(user.id)) {
          return false;
        }
        if (!normalizedAssociateKeyword) {
          return true;
        }
        return [user.name, user.account, user.org]
          .join(' ')
          .toLowerCase()
          .includes(normalizedAssociateKeyword);
      }),
    [memberGrantMap, normalizedAssociateKeyword, users],
  );
  const associateTotalPages = Math.max(1, Math.ceil(associateCandidates.length / USER_PAGE_SIZE));
  const safeAssociatePage = Math.min(associatePage, associateTotalPages);
  const pagedAssociateUsers = associateCandidates.slice(
    (safeAssociatePage - 1) * USER_PAGE_SIZE,
    safeAssociatePage * USER_PAGE_SIZE,
  );

  const updateMemberGrants = (memberGrants: PermissionRoleUserGrant[]) => {
    onChange({
      memberGrants,
      userIds: memberGrants.map((grant) => grant.userId),
    });
  };

  const addMembers = () => {
    const nextGrants = associateUserIds
      .filter((userId) => !memberGrantMap.has(userId))
      .map((userId) => ({
        userId,
        effectiveAt: associateEffectiveAt,
        expireAt: associateExpireAt,
      }));
    if (!nextGrants.length) {
      return;
    }
    updateMemberGrants([...draft.memberGrants, ...nextGrants]);
    setAssociateOpen(false);
    setAssociateKeyword('');
    setAssociatePage(1);
    setAssociateUserIds([]);
    setAssociateEffectiveAt(DEFAULT_EFFECTIVE_AT);
    setAssociateExpireAt('');
  };

  const toggleAssociateUser = (userId: string, checked: boolean) => {
    setAssociateUserIds((current) =>
      checked ? [...current, userId] : current.filter((item) => item !== userId),
    );
  };

  const saveEditingGrant = () => {
    if (!editingGrant) {
      return;
    }
    updateMemberGrant(editingGrant.userId, {
      effectiveAt: editingGrant.effectiveAt,
      expireAt: editingGrant.expireAt,
    });
    setEditingGrant(null);
  };

  const openAssociateModal = () => {
    setAssociateOpen(true);
    setAssociateKeyword('');
    setAssociatePage(1);
    setAssociateUserIds([]);
    setAssociateEffectiveAt(DEFAULT_EFFECTIVE_AT);
    setAssociateExpireAt('');
  };

  const formatGrantDate = (value: string, emptyText: string) => {
    if (!value) {
      return emptyText;
    }
    return value.replaceAll('-', '/');
  };

  const getEditingUser = () => users.find((user) => user.id === editingGrant?.userId);

  const updateMemberGrant = (userId: string, patch: Partial<PermissionRoleUserGrant>) => {
    updateMemberGrants(
      draft.memberGrants.map((grant) =>
        grant.userId === userId
          ? {
            ...grant,
            ...patch,
          }
          : grant,
      ),
    );
  };

  const unlinkMember = (userId: string) => {
    updateMemberGrants(draft.memberGrants.filter((grant) => grant.userId !== userId));
    setPendingUnlinkUserId(null);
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
          <span className="permission-role-member-panel__meta">
            已关联 {draft.memberGrants.length} 人
            <button
              type="button"
              className="permission-role-member-panel__add"
              title="添加用户关联"
              onClick={openAssociateModal}
            >
              <Link2 size={13} />
              <span>添加关联</span>
            </button>
          </span>
        </div>
        <div className="permission-role-member-list__head">
          <span>用户</span>
          <span>账号</span>
          <span>机构</span>
          <span>生效时间</span>
          <span>失效时间</span>
          <span>状态</span>
          <span>操作</span>
        </div>
        <div className="permission-role-member-list">
          {pagedMembers.map(({ user, grant }) => {
            return (
              <div
                key={user.id}
                className="permission-role-member-list__row permission-role-member-list__row--linked"
              >
                <span className="permission-role-member-list__user">
                  <span className="permission-role-user__avatar">{getUserInitials(user.name)}</span>
                  <span className="permission-role-user__name">{user.name}</span>
                </span>
                <span className="permission-role-user__account">{user.account}</span>
                <span className="permission-role-user__org">{user.org}</span>
                <span className="permission-role-member-list__date">
                  {formatGrantDate(grant.effectiveAt, '立即生效')}
                </span>
                <span className="permission-role-member-list__date">
                  {formatGrantDate(grant.expireAt, '长期有效')}
                </span>
                <span
                  className={`permission-role-user__status permission-role-user__status--${user.status}`}
                >
                  {user.status === 'active' ? '启用' : '停用'}
                </span>
                <span className="permission-role-member-list__actions">
                  {pendingUnlinkUserId === user.id ? (
                    <>
                      <button
                        type="button"
                        className="permission-role-member-list__confirm"
                        title="确认取消关联"
                        onClick={() => unlinkMember(user.id)}
                      >
                        <Check size={13} />
                      </button>
                      <button
                        type="button"
                        title="取消"
                        onClick={() => setPendingUnlinkUserId(null)}
                      >
                        <X size={13} />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        title="编辑有效期"
                        onClick={() => setEditingGrant({ ...grant })}
                      >
                        <CalendarClock size={13} />
                      </button>
                      <button
                        type="button"
                        title="取消关联"
                        onClick={() => setPendingUnlinkUserId(user.id)}
                      >
                        <Unlink size={13} />
                      </button>
                    </>
                  )}
                </span>
              </div>
            );
          })}
          {!pagedMembers.length && (
            <div className="permission-role-member-list__empty">暂无已关联成员</div>
          )}
        </div>
        <div className="permission-role-users__pager">
          <span>
            第 {safePage}/{totalPages} 页 · 共 {filteredMembers.length} 人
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

      <Modal
        mask={{ blur: true, closable: false }}
        title="编辑关联有效期"
        open={Boolean(editingGrant)}
        width={460}
        okText="保存"
        cancelText="取消"
        onOk={saveEditingGrant}
        onCancel={() => setEditingGrant(null)}
      >
        <div className="permission-role-date-modal">
          <div className="permission-role-date-modal__user">
            {getEditingUser()?.name ?? '当前用户'}
          </div>
          <label className="permission-menu-form__field">
            <span>生效时间</span>
            <Input
              type="date"
              value={editingGrant?.effectiveAt ?? ''}
              onChange={(event) =>
                setEditingGrant((current) =>
                  current ? { ...current, effectiveAt: event.target.value } : current,
                )
              }
            />
          </label>
          <label className="permission-menu-form__field">
            <span>失效时间</span>
            <Input
              type="date"
              value={editingGrant?.expireAt ?? ''}
              onChange={(event) =>
                setEditingGrant((current) =>
                  current ? { ...current, expireAt: event.target.value } : current,
                )
              }
            />
          </label>
        </div>
      </Modal>

      <Modal
        mask={{ blur: true, closable: false }}
        title="添加用户关联"
        open={associateOpen}
        width={680}
        okText="添加关联"
        cancelText="取消"
        okButtonProps={{ disabled: associateUserIds.length === 0 }}
        onOk={addMembers}
        onCancel={() => setAssociateOpen(false)}
      >
        <div className="permission-role-associate-modal">
          <div className="permission-role-associate-modal__toolbar">
            <Input
              size="small"
              allowClear
              placeholder="搜索用户、账号或机构"
              value={associateKeyword}
              onChange={(event) => {
                setAssociateKeyword(event.target.value);
                setAssociatePage(1);
              }}
            />
            <span>已选 {associateUserIds.length} 人</span>
          </div>
          <div className="permission-role-associate-modal__dates">
            <label className="permission-menu-form__field">
              <span>生效时间</span>
              <Input
                size="small"
                type="date"
                value={associateEffectiveAt}
                onChange={(event) => setAssociateEffectiveAt(event.target.value)}
              />
            </label>
            <label className="permission-menu-form__field">
              <span>失效时间</span>
              <Input
                size="small"
                type="date"
                value={associateExpireAt}
                onChange={(event) => setAssociateExpireAt(event.target.value)}
              />
            </label>
          </div>
          <div className="permission-role-associate-list">
            {pagedAssociateUsers.map((user) => (
              <label key={user.id} className="permission-role-associate-list__row">
                <Checkbox
                  checked={associateUserIds.includes(user.id)}
                  onChange={(event) => toggleAssociateUser(user.id, event.target.checked)}
                />
                <span className="permission-role-member-list__user">
                  <span className="permission-role-user__avatar">{getUserInitials(user.name)}</span>
                  <span className="permission-role-user__name">{user.name}</span>
                </span>
                <span className="permission-role-user__account">{user.account}</span>
                <span className="permission-role-user__org">{user.org}</span>
                <span
                  className={`permission-role-user__status permission-role-user__status--${user.status}`}
                >
                  {user.status === 'active' ? '启用' : '停用'}
                </span>
              </label>
            ))}
            {!pagedAssociateUsers.length && (
              <div className="permission-role-member-list__empty">暂无可关联用户</div>
            )}
          </div>
          <div className="permission-role-users__pager">
            <span>
              第 {safeAssociatePage}/{associateTotalPages} 页 · 共 {associateCandidates.length} 人
            </span>
            <div>
              <Button
                size="small"
                disabled={safeAssociatePage <= 1}
                onClick={() => setAssociatePage(safeAssociatePage - 1)}
              >
                上一页
              </Button>
              <Button
                size="small"
                disabled={safeAssociatePage >= associateTotalPages}
                onClick={() => setAssociatePage(safeAssociatePage + 1)}
              >
                下一页
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
