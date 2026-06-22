import { Button, DatePicker, Input, Popconfirm, Select, Table, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Check, Trash2, X } from 'lucide-react';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useState } from 'react';
import type { PermissionRole, PermissionRoleUserGrant, PermissionUser } from '../../types';
import { getUserInitials } from './role-utils';

export interface RoleBasicInfoTabRef {
  startAddMember: () => void;
}

interface RoleBasicInfoTabProps {
  memberGrants: PermissionRoleUserGrant[];
  users: PermissionUser[];
  memberEditing: boolean;
  onAddMemberStateChange?: (canAddMember: boolean) => void;
  onMemberGrantsChange: (memberGrants: PermissionRoleUserGrant[]) => void | Promise<void>;
}

const USER_PAGE_SIZE = 10;
const DEFAULT_EFFECTIVE_AT = '2026-04-27';

interface MemberRow {
  rowType: 'member';
  user: PermissionUser;
  grant: PermissionRoleUserGrant;
}

interface PendingMemberRow {
  rowType: 'pending';
  key: string;
}

type MemberTableRow = MemberRow | PendingMemberRow;

interface PendingMemberDraft {
  userId: string;
  effectiveAt: string;
  expireAt: string;
  description: string;
}

export function roleToMemberGrants(role: PermissionRole): PermissionRoleUserGrant[] {
  if (role.memberGrants) {
    return role.memberGrants.map((grant) => ({ ...grant, description: grant.description ?? '' }));
  }
  return role.userIds.map((userId) => ({
    userId,
    effectiveAt: '2026-01-01',
    expireAt: '',
    description: '',
  }));
}

function formatGrantDate(value: string, emptyText: string) {
  if (!value) {
    return emptyText;
  }
  return value.replaceAll('-', '/');
}

export const RoleBasicInfoTab = forwardRef<RoleBasicInfoTabRef, RoleBasicInfoTabProps>(
  function RoleBasicInfoTab(
    { memberGrants, users, memberEditing, onAddMemberStateChange, onMemberGrantsChange },
    ref,
  ) {
    const [currentPage, setCurrentPage] = useState(1);
    const [pendingMember, setPendingMember] = useState<PendingMemberDraft | null>(null);
    const memberGrantMap = useMemo(
      () => new Map(memberGrants.map((grant) => [grant.userId, grant])),
      [memberGrants],
    );
    const memberRows = useMemo<MemberRow[]>(
      () =>
        memberGrants
          .map((grant) => {
            const user = users.find((item) => item.id === grant.userId);
            return user ? { rowType: 'member' as const, user, grant } : null;
          })
          .filter((item): item is MemberRow => Boolean(item)),
      [memberGrants, users],
    );
    const selectableUsers = useMemo(
      () => users.filter((user) => !memberGrantMap.has(user.id)),
      [memberGrantMap, users],
    );
    const memberTableRows = useMemo<MemberTableRow[]>(
      () =>
        pendingMember
          ? [{ rowType: 'pending', key: '__pending-member__' }, ...memberRows]
          : memberRows,
      [memberRows, pendingMember],
    );
    const totalPages = Math.max(1, Math.ceil(memberTableRows.length / USER_PAGE_SIZE));
    const safePage = Math.min(currentPage, totalPages);
    const pendingUser = pendingMember
      ? users.find((user) => user.id === pendingMember.userId)
      : undefined;
    const canAddMember = memberEditing && !pendingMember && selectableUsers.length > 0;

    useEffect(() => {
      setPendingMember(null);
      setCurrentPage(1);
    }, [memberGrants]);

    const updateMemberGrants = useCallback(
      (memberGrants: PermissionRoleUserGrant[]) => {
        onMemberGrantsChange(memberGrants);
      },
      [onMemberGrantsChange],
    );

    const startAddMember = useCallback(() => {
      if (!canAddMember) {
        return;
      }
      setPendingMember({
        userId: '',
        effectiveAt: DEFAULT_EFFECTIVE_AT,
        expireAt: '',
        description: '',
      });
      setCurrentPage(1);
    }, [canAddMember]);

    useImperativeHandle(ref, () => ({ startAddMember }), [startAddMember]);

    useEffect(() => {
      onAddMemberStateChange?.(canAddMember);
    }, [canAddMember, onAddMemberStateChange]);

    const cancelAddMember = useCallback(() => {
      setPendingMember(null);
    }, []);

    const savePendingMember = useCallback(() => {
      if (!pendingMember?.userId || memberGrantMap.has(pendingMember.userId)) {
        return;
      }
      updateMemberGrants([...memberGrants, pendingMember]);
      setPendingMember(null);
    }, [memberGrantMap, memberGrants, pendingMember, updateMemberGrants]);

    const unlinkMember = useCallback(
      (userId: string) => {
        updateMemberGrants(memberGrants.filter((grant) => grant.userId !== userId));
      },
      [memberGrants, updateMemberGrants],
    );

    const memberColumns = useMemo<ColumnsType<MemberTableRow>>(
      () => [
        {
          title: '用户',
          key: 'user',
          ellipsis: true,
          render: (_, row) =>
            row.rowType === 'pending' ? (
              <Select
                showSearch
                size="small"
                value={pendingMember?.userId || undefined}
                placeholder="选择用户"
                popupMatchSelectWidth={false}
                optionFilterProp="label"
                style={{ width: '100%' }}
                options={selectableUsers.map((user) => ({
                  label: `${user.name} ${user.account} ${user.org}`,
                  value: user.id,
                }))}
                onChange={(userId) =>
                  setPendingMember((previous) =>
                    previous ? { ...previous, userId: userId ?? '' } : previous,
                  )
                }
              />
            ) : (
              <span className="permission-role-member-list__user">
                <span className="permission-role-user__avatar">
                  {getUserInitials(row.user.name)}
                </span>
                <span className="permission-role-user__name">{row.user.name}</span>
              </span>
            ),
        },
        {
          title: '代码',
          key: 'code',
          ellipsis: true,
          render: (_, row) => (
            <span className="permission-role-user__account">
              {row.rowType === 'pending' ? pendingUser?.id || '-' : row.user.id}
            </span>
          ),
        },
        {
          title: '账号',
          key: 'account',
          ellipsis: true,
          render: (_, row) => (
            <span className="permission-role-user__account">
              {row.rowType === 'pending' ? pendingUser?.account || '-' : row.user.account}
            </span>
          ),
        },
        {
          title: '生效日期',
          key: 'effectiveAt',
          ellipsis: true,
          render: (_, row) =>
            row.rowType === 'pending' ? (
              <DatePicker.RangePicker
                size="small"
                style={{ width: '100%' }}
                onChange={(_, dateStrings) =>
                  setPendingMember((previous) =>
                    previous
                      ? {
                          ...previous,
                          effectiveAt: dateStrings[0] ?? '',
                          expireAt: dateStrings[1] ?? '',
                        }
                      : previous,
                  )
                }
              />
            ) : (
              <span className="permission-role-member-list__date">
                {formatGrantDate(row.grant.effectiveAt, '立即生效')}
              </span>
            ),
        },
        {
          title: '描述',
          key: 'description',
          ellipsis: true,
          render: (_, row) =>
            row.rowType === 'pending' ? (
              <Input
                size="small"
                value={pendingMember?.description ?? ''}
                placeholder="请输入描述"
                onChange={(event) =>
                  setPendingMember((previous) =>
                    previous ? { ...previous, description: event.target.value } : previous,
                  )
                }
              />
            ) : (
              <span className="permission-role-member-list__description">
                {row.grant.description || '-'}
              </span>
            ),
        },
        {
          title: '操作',
          key: 'actions',
          width: 70,
          render: (_, row) => {
            if (!memberEditing) {
              return null;
            }
            if (row.rowType === 'pending') {
              return (
                <span className="permission-role-member-list__actions">
                  <Tooltip title="保存成员">
                    <Button
                      size="small"
                      className="permission-role-member-list__save"
                      icon={<Check size={13} />}
                      aria-label="保存成员"
                      disabled={!pendingMember?.userId}
                      onClick={savePendingMember}
                    />
                  </Tooltip>
                  <Tooltip title="取消新增">
                    <Button
                      size="small"
                      className="permission-role-member-list__cancel"
                      icon={<X size={13} />}
                      aria-label="取消新增"
                      onClick={cancelAddMember}
                    />
                  </Tooltip>
                </span>
              );
            }
            return (
              <Tooltip title="删除成员">
                <Popconfirm
                  title={`确认删除成员“${row.user.name}”吗？`}
                  okText="删除"
                  cancelText="取消"
                  onConfirm={() => unlinkMember(row.user.id)}
                >
                  <Button
                    size="small"
                    className="permission-role-member-list__delete"
                    icon={<Trash2 size={13} />}
                    aria-label="删除成员"
                  />
                </Popconfirm>
              </Tooltip>
            );
          },
        },
      ],
      [
        cancelAddMember,
        memberEditing,
        pendingMember,
        pendingUser,
        savePendingMember,
        selectableUsers,
        unlinkMember,
      ],
    );

    return (
      <div className="permission-role-basic">
        <div className="permission-role-member-panel">
          <div className="permission-role-member-panel__head">
            <strong>成员范围</strong>
          </div>
          <Table<MemberTableRow>
            size="small"
            rowKey={(row) => (row.rowType === 'pending' ? row.key : row.user.id)}
            className="permission-role-member-table"
            columns={memberColumns}
            dataSource={memberTableRows}
            locale={{ emptyText: '暂无已关联成员' }}
            pagination={{
              current: safePage,
              pageSize: USER_PAGE_SIZE,
              total: memberTableRows.length,
              showSizeChanger: false,
              size: 'small',
              showTotal: (total) => `共 ${total} 人`,
              onChange: (page) => setCurrentPage(page),
            }}
          />
        </div>
      </div>
    );
  },
);
