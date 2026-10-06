import { permissionText, usePermissionLocale } from '../../i18n';
import { Button, DatePicker, Input, Popconfirm, Select, Table, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { Check, Trash2, X } from 'lucide-react';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useState } from 'react';
import type { PermissionRole, PermissionRoleUserGrant, PermissionUser } from '../../types';

export interface RoleBasicInfoTabRef {
  startAddMember: () => void;
}

interface RoleBasicInfoTabProps {
  memberGrants: PermissionRoleUserGrant[];
  users: PermissionUser[];
  memberEditing: boolean;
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
  function RoleBasicInfoTab({ memberGrants, users, memberEditing, onMemberGrantsChange }, ref) {
    const locale = usePermissionLocale();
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
    const userOptions = useMemo(
      () =>
        users.map((user) => ({
          label: `${user.name}（${user.account || user.id}）`,
          value: user.id,
          disabled: memberGrantMap.has(user.id),
        })),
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
      setPendingMember({
        userId: '',
        effectiveAt: DEFAULT_EFFECTIVE_AT,
        expireAt: '',
        description: '',
      });
      setCurrentPage(1);
    }, []);

    useImperativeHandle(ref, () => ({ startAddMember }), [startAddMember]);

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
          get title() {
            return permissionText('name');
          },
          key: 'userName',
          ellipsis: true,
          render: (_, row) =>
            row.rowType === 'pending' ? (
              <Select
                showSearch
                size="small"
                value={pendingMember?.userId || undefined}
                placeholder={permissionText('selectUsers')}
                popupMatchSelectWidth={false}
                optionFilterProp="label"
                style={{ width: '100%' }}
                options={userOptions}
                onChange={(userId) =>
                  setPendingMember((previous) =>
                    previous ? { ...previous, userId: userId ?? '' } : previous,
                  )
                }
              />
            ) : (
              row.user.name
            ),
        },
        {
          get title() {
            return permissionText('loginName');
          },
          key: 'account',
          ellipsis: true,
          render: (_, row) => (
            <span className="permission-role-user__account">
              {row.rowType === 'pending' ? pendingUser?.account || '-' : row.user.account}
            </span>
          ),
        },
        {
          get title() {
            return permissionText('code');
          },
          key: 'code',
          ellipsis: true,
          render: (_, row) => (
            <span className="permission-role-user__account">
              {row.rowType === 'pending' ? pendingUser?.id || '-' : row.user.id}
            </span>
          ),
        },
        {
          get title() {
            return permissionText('effectiveDate');
          },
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
                {formatGrantDate(row.grant.effectiveAt, permissionText('effectiveImmediately'))}
              </span>
            ),
        },
        {
          get title() {
            return permissionText('RoleBasicInfoTabDescription');
          },
          key: 'description',
          ellipsis: true,
          render: (_, row) =>
            row.rowType === 'pending' ? (
              <Input
                size="small"
                value={pendingMember?.description ?? ''}
                placeholder={permissionText('enterDescription')}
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
          get title() {
            return permissionText('actions');
          },
          key: 'actions',
          width: 70,
          render: (_, row) => {
            if (!memberEditing) {
              return null;
            }
            if (row.rowType === 'pending') {
              return (
                <span className="permission-role-member-list__actions">
                  <Tooltip title={permissionText('saveMembers')}>
                    <Button
                      size="small"
                      className="permission-action--success"
                      icon={<Check size={13} />}
                      aria-label={permissionText('saveMembers')}
                      disabled={!pendingMember?.userId}
                      onClick={savePendingMember}
                    />
                  </Tooltip>
                  <Tooltip title={permissionText('cancelAddition')}>
                    <Button
                      size="small"
                      className="permission-action--danger"
                      icon={<X size={13} />}
                      aria-label={permissionText('cancelAddition')}
                      onClick={cancelAddMember}
                    />
                  </Tooltip>
                </span>
              );
            }
            return (
              <Tooltip title={permissionText('removeMember')}>
                <Popconfirm
                  title={permissionText('deleteMemberConfirm', { name: row.user.name })}
                  okText={permissionText('common.delete')}
                  cancelText={permissionText('common.cancel')}
                  onConfirm={() => unlinkMember(row.user.id)}
                >
                  <Button
                    size="small"
                    className="permission-role-member-list__delete permission-action--danger"
                    icon={<Trash2 size={13} />}
                    aria-label={permissionText('removeMember')}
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
        userOptions,
        unlinkMember,
        locale,
      ],
    );

    return (
      <Table<MemberTableRow>
        size="small"
        rowKey={(row) => (row.rowType === 'pending' ? row.key : row.user.id)}
        className="permission-table--fill permission-role-member-table"
        columns={memberColumns}
        dataSource={memberTableRows}
        scroll={{ y: '100%' }}
        locale={{ emptyText: permissionText('noAssociatedMembers') }}
        pagination={{
          current: safePage,
          pageSize: USER_PAGE_SIZE,
          total: memberTableRows.length,
          showSizeChanger: false,
          size: 'small',
          showTotal: (total) => permissionText('memberTotal', { count: total }),
          onChange: (page) => setCurrentPage(page),
        }}
      />
    );
  },
);
