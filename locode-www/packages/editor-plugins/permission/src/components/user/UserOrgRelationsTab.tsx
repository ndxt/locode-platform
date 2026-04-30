import { Button } from 'antd';
import { Check, Link2, Pencil, Unlink, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PermissionOrgMember, PermissionOrgOption, PermissionUser } from '../../types';
import {
  OrgMemberRelationModal,
  type OrgMemberRelationDraft,
} from '../shared/OrgMemberRelationModal';

interface UserOrgRelationsTabProps {
  user: PermissionUser;
  orgOptions: PermissionOrgOption[];
  users: PermissionUser[];
  members: PermissionOrgMember[];
  onChange: (members: PermissionOrgMember[]) => void;
}

const DEFAULT_RELATION_DRAFT: OrgMemberRelationDraft = {
  orgId: '',
  userId: '',
  duty: '普通员工',
  position: '业务岗位',
  relation: '工作部门',
  rank: '普通级别',
  order: 1,
  description: '',
};

function createMemberId(): string {
  return `org-member-${Date.now().toString(36)}`;
}

export function UserOrgRelationsTab({
  user,
  orgOptions,
  users,
  members,
  onChange,
}: UserOrgRelationsTabProps) {
  const [pendingUnlinkId, setPendingUnlinkId] = useState<string | null>(null);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [associateOpen, setAssociateOpen] = useState(false);
  const [draft, setDraft] = useState<OrgMemberRelationDraft>({
    ...DEFAULT_RELATION_DRAFT,
    userId: user.id,
    orgId: user.primaryOrgId ?? orgOptions[0]?.id ?? '',
  });
  const orgNameMap = useMemo(
    () => new Map(orgOptions.map((org) => [org.id, org.name])),
    [orgOptions],
  );
  const userMembers = useMemo(
    () =>
      members
        .filter((member) => member.userId === user.id)
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    [members, user.id],
  );

  const updateDraft = (patch: Partial<OrgMemberRelationDraft>) => {
    setDraft((previous) => ({ ...previous, ...patch }));
  };

  const openAssociateModal = () => {
    setDraft({
      ...DEFAULT_RELATION_DRAFT,
      userId: user.id,
      orgId: user.primaryOrgId ?? orgOptions[0]?.id ?? '',
      order: userMembers.length + 1,
    });
    setAssociateOpen(true);
  };

  const openEditModal = (member: PermissionOrgMember) => {
    setEditingMemberId(member.id);
    setDraft({
      orgId: member.orgId,
      userId: member.userId,
      duty: member.duty,
      position: member.position,
      relation: member.relation,
      rank: member.rank,
      order: member.order,
      description: member.description,
    });
  };

  const addMember = () => {
    if (!draft.orgId) {
      return;
    }
    onChange([
      ...members,
      {
        id: createMemberId(),
        ...draft,
        userId: user.id,
      },
    ]);
    setAssociateOpen(false);
  };

  const saveMember = () => {
    if (!editingMemberId) {
      return;
    }
    onChange(
      members.map((member) =>
        member.id === editingMemberId
          ? {
              ...member,
              ...draft,
              userId: member.userId,
            }
          : member,
      ),
    );
    setEditingMemberId(null);
  };

  const unlinkMember = (memberId: string) => {
    onChange(members.filter((member) => member.id !== memberId));
    setPendingUnlinkId(null);
  };

  return (
    <div className="permission-user-relations">
      <div className="permission-role-tab-toolbar">
        <span>共 {userMembers.length} 条机构关系</span>
        <Button type="primary" icon={<Link2 size={14} />} onClick={openAssociateModal}>
          添加机构关系
        </Button>
      </div>
      <div className="permission-user-org-table">
        <div className="permission-user-org-table__head">
          <span>所属机构</span>
          <span>职务</span>
          <span>岗位</span>
          <span>关系</span>
          <span>职级</span>
          <span>排序</span>
          <span>描述</span>
          <span>操作</span>
        </div>
        <div className="permission-user-org-table__body">
          {userMembers.map((member) => (
            <div key={member.id} className="permission-user-org-table__row">
              <span>{orgNameMap.get(member.orgId) ?? member.orgId}</span>
              <span>{member.duty}</span>
              <span>{member.position}</span>
              <span>{member.relation}</span>
              <span>{member.rank}</span>
              <span>{member.order}</span>
              <span>{member.description || '-'}</span>
              <span className="permission-role-member-list__actions">
                {pendingUnlinkId === member.id ? (
                  <>
                    <button
                      type="button"
                      className="permission-role-member-list__confirm"
                      title="确认取消关联"
                      onClick={() => unlinkMember(member.id)}
                    >
                      <Check size={13} />
                    </button>
                    <button type="button" title="取消" onClick={() => setPendingUnlinkId(null)}>
                      <X size={13} />
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" title="编辑" onClick={() => openEditModal(member)}>
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      title="取消关联"
                      onClick={() => setPendingUnlinkId(member.id)}
                    >
                      <Unlink size={13} />
                    </button>
                  </>
                )}
              </span>
            </div>
          ))}
          {!userMembers.length ? (
            <div className="permission-role-member-list__empty">暂无机构关系</div>
          ) : null}
        </div>
      </div>
      <OrgMemberRelationModal
        title="添加机构关系"
        open={associateOpen}
        draft={draft}
        users={users}
        orgOptions={orgOptions}
        lockedUserId={user.id}
        okText="添加"
        onChange={updateDraft}
        onOk={addMember}
        onCancel={() => setAssociateOpen(false)}
      />
      <OrgMemberRelationModal
        title="编辑机构关系"
        open={Boolean(editingMemberId)}
        draft={draft}
        users={users}
        orgOptions={orgOptions}
        lockedUserId={user.id}
        okText="保存"
        onChange={updateDraft}
        onOk={saveMember}
        onCancel={() => setEditingMemberId(null)}
      />
    </div>
  );
}
