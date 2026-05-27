import { Button, Checkbox, Input, Modal } from 'antd';
import { CalendarClock, Check, Link2, Unlink, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PermissionRole, PermissionRoleUserGrant, PermissionUser } from '../../types';
import { ROLE_STATUS_LABELS } from '../role/role-utils';
import { removeUserRoleGrant, upsertUserRoleGrant } from './user-utils';

interface UserRoleRelationsTabProps {
  user: PermissionUser;
  roles: PermissionRole[];
  onChangeRoles: (roles: PermissionRole[]) => void;
}

interface RoleRow {
  role: PermissionRole;
  grant: PermissionRoleUserGrant;
}

const DEFAULT_EFFECTIVE_AT = '2026-04-27';

function getRoleGrants(role: PermissionRole): PermissionRoleUserGrant[] {
  return (
    role.memberGrants ??
    role.userIds.map((userId) => ({ userId, effectiveAt: '2026-01-01', expireAt: '' }))
  );
}

function formatGrantDate(value: string, emptyText: string) {
  return value ? value.replaceAll('-', '/') : emptyText;
}

export function UserRoleRelationsTab({ user, roles, onChangeRoles }: UserRoleRelationsTabProps) {
  const [pendingUnlinkRoleId, setPendingUnlinkRoleId] = useState<string | null>(null);
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editingGrant, setEditingGrant] = useState<PermissionRoleUserGrant | null>(null);
  const [associateOpen, setAssociateOpen] = useState(false);
  const [associateKeyword, setAssociateKeyword] = useState('');
  const [associateRoleIds, setAssociateRoleIds] = useState<string[]>([]);
  const [associateEffectiveAt, setAssociateEffectiveAt] = useState(DEFAULT_EFFECTIVE_AT);
  const [associateExpireAt, setAssociateExpireAt] = useState('');
  const roleRows = useMemo<RoleRow[]>(
    () =>
      roles.flatMap((role) => {
        const grant = getRoleGrants(role).find((item) => item.userId === user.id);
        return grant ? [{ role, grant }] : [];
      }),
    [roles, user.id],
  );
  const linkedRoleIdSet = useMemo(() => new Set(roleRows.map((row) => row.role.id)), [roleRows]);
  const normalizedAssociateKeyword = associateKeyword.trim().toLowerCase();
  const associateCandidates = useMemo(
    () =>
      roles.filter((role) => {
        if (linkedRoleIdSet.has(role.id)) {
          return false;
        }
        if (!normalizedAssociateKeyword) {
          return true;
        }
        return [role.name, role.code, role.description]
          .join(' ')
          .toLowerCase()
          .includes(normalizedAssociateKeyword);
      }),
    [linkedRoleIdSet, normalizedAssociateKeyword, roles],
  );

  const openEditModal = (roleId: string, grant: PermissionRoleUserGrant) => {
    setEditingRoleId(roleId);
    setEditingGrant({ ...grant });
  };

  const saveEditingGrant = () => {
    if (!editingRoleId || !editingGrant) {
      return;
    }
    onChangeRoles(upsertUserRoleGrant(roles, editingRoleId, editingGrant));
    setEditingRoleId(null);
    setEditingGrant(null);
  };

  const addRoles = () => {
    let nextRoles = roles;
    for (const roleId of associateRoleIds) {
      nextRoles = upsertUserRoleGrant(nextRoles, roleId, {
        userId: user.id,
        effectiveAt: associateEffectiveAt,
        expireAt: associateExpireAt,
      });
    }
    onChangeRoles(nextRoles);
    setAssociateOpen(false);
    setAssociateKeyword('');
    setAssociateRoleIds([]);
    setAssociateEffectiveAt(DEFAULT_EFFECTIVE_AT);
    setAssociateExpireAt('');
  };

  const unlinkRole = (roleId: string) => {
    onChangeRoles(removeUserRoleGrant(roles, roleId, user.id));
    setPendingUnlinkRoleId(null);
  };

  const toggleAssociateRole = (roleId: string, checked: boolean) => {
    setAssociateRoleIds((current) =>
      checked ? [...current, roleId] : current.filter((id) => id !== roleId),
    );
  };

  return (
    <div className="permission-user-relations">
      <div className="permission-role-tab-toolbar">
        <span>已关联 {roleRows.length} 个角色</span>
        <Button type="primary" icon={<Link2 size={14} />} onClick={() => setAssociateOpen(true)}>
          添加角色关联
        </Button>
      </div>
      <div className="permission-user-role-table">
        <div className="permission-user-role-table__head">
          <span>角色名称</span>
          <span>编码</span>
          <span>状态</span>
          <span>生效时间</span>
          <span>失效时间</span>
          <span>操作</span>
        </div>
        <div className="permission-user-role-table__body">
          {roleRows.map(({ role, grant }) => (
            <div key={role.id} className="permission-user-role-table__row">
              <span>{role.name}</span>
              <span className="permission-role-user__account">{role.code}</span>
              <span>
                <span className={`permission-status permission-status--${role.status}`}>
                  {ROLE_STATUS_LABELS[role.status]}
                </span>
              </span>
              <span>{formatGrantDate(grant.effectiveAt, '立即生效')}</span>
              <span>{formatGrantDate(grant.expireAt, '长期有效')}</span>
              <span className="permission-role-member-list__actions">
                {pendingUnlinkRoleId === role.id ? (
                  <>
                    <button
                      type="button"
                      className="permission-role-member-list__confirm"
                      title="确认取消关联"
                      onClick={() => unlinkRole(role.id)}
                    >
                      <Check size={13} />
                    </button>
                    <button type="button" title="取消" onClick={() => setPendingUnlinkRoleId(null)}>
                      <X size={13} />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      title="编辑有效期"
                      onClick={() => openEditModal(role.id, grant)}
                    >
                      <CalendarClock size={13} />
                    </button>
                    <button
                      type="button"
                      title="取消关联"
                      onClick={() => setPendingUnlinkRoleId(role.id)}
                    >
                      <Unlink size={13} />
                    </button>
                  </>
                )}
              </span>
            </div>
          ))}
          {!roleRows.length ? (
            <div className="permission-role-member-list__empty">暂无角色关联</div>
          ) : null}
        </div>
      </div>

      <Modal
        mask={{ blur: true, closable: false }}
        title="编辑角色有效期"
        open={Boolean(editingGrant)}
        width={460}
        okText="保存"
        cancelText="取消"
        onOk={saveEditingGrant}
        onCancel={() => {
          setEditingRoleId(null);
          setEditingGrant(null);
        }}
      >
        <div className="permission-role-date-modal">
          <div className="permission-role-date-modal__user">{user.name}</div>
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
        title="添加角色关联"
        open={associateOpen}
        width={680}
        okText="添加关联"
        cancelText="取消"
        okButtonProps={{ disabled: associateRoleIds.length === 0 }}
        onOk={addRoles}
        onCancel={() => setAssociateOpen(false)}
      >
        <div className="permission-role-associate-modal">
          <div className="permission-role-associate-modal__toolbar">
            <Input
              size="small"
              allowClear
              placeholder="搜索角色名称、编码或说明"
              value={associateKeyword}
              onChange={(event) => setAssociateKeyword(event.target.value)}
            />
            <span>已选 {associateRoleIds.length} 个角色</span>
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
          <div className="permission-user-role-associate-list">
            {associateCandidates.map((role) => (
              <label key={role.id} className="permission-user-role-associate-list__row">
                <Checkbox
                  checked={associateRoleIds.includes(role.id)}
                  onChange={(event) => toggleAssociateRole(role.id, event.target.checked)}
                />
                <span>{role.name}</span>
                <span className="permission-role-user__account">{role.code}</span>
                <span>{role.description}</span>
              </label>
            ))}
            {!associateCandidates.length ? (
              <div className="permission-role-member-list__empty">暂无可关联角色</div>
            ) : null}
          </div>
        </div>
      </Modal>
    </div>
  );
}
