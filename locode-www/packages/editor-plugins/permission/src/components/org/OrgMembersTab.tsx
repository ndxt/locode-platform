import { Button, Checkbox, Input, InputNumber, Modal, Select } from 'antd';
import { Check, Link2, Pencil, Search, Unlink, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PermissionOrgMember, PermissionOrgUnit, PermissionUser } from '../../types';
import { getUserInitials } from '../role/role-utils';
import {
  collectOrgDescendantIds,
  filterOrgMembers,
  flattenOrgUnits,
  ORG_DUTY_OPTIONS,
  ORG_POSITION_OPTIONS,
  ORG_RANK_OPTIONS,
  ORG_RELATION_OPTIONS,
  type OrgMemberFilters,
} from './org-utils';

interface OrgMembersTabProps {
  org: PermissionOrgUnit;
  orgUnits: PermissionOrgUnit[];
  users: PermissionUser[];
  members: PermissionOrgMember[];
  onChange: (members: PermissionOrgMember[]) => void;
}

type MemberDraft = Omit<PermissionOrgMember, 'id' | 'orgId'>;

const DEFAULT_MEMBER_DRAFT: MemberDraft = {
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

function userLabel(user: PermissionUser): string {
  return `${user.name} [${user.account}]`;
}

export function OrgMembersTab({ org, orgUnits, users, members, onChange }: OrgMembersTabProps) {
  const [filters, setFilters] = useState<OrgMemberFilters>({
    keyword: '',
    duty: '',
    position: '',
    relation: '',
    includeChildren: false,
  });
  const [pendingUnlinkId, setPendingUnlinkId] = useState<string | null>(null);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [memberDraft, setMemberDraft] = useState<MemberDraft>(DEFAULT_MEMBER_DRAFT);
  const [associateOpen, setAssociateOpen] = useState(false);
  const orgNameMap = useMemo(
    () => new Map(flattenOrgUnits(orgUnits).map((item) => [item.id, item.name])),
    [orgUnits],
  );
  const filteredOrgIds = useMemo(
    () => [org.id, ...(filters.includeChildren ? collectOrgDescendantIds(org) : [])],
    [filters.includeChildren, org],
  );
  const filteredRows = useMemo(
    () => filterOrgMembers(members, users, filteredOrgIds, filters),
    [filteredOrgIds, filters, members, users],
  );
  const userOptions = useMemo(
    () =>
      users.map((user) => ({
        label: userLabel(user),
        value: user.id,
        searchText: [user.name, user.account, user.org].join(' ').toLowerCase(),
      })),
    [users],
  );

  const updateFilter = (patch: Partial<OrgMemberFilters>) => {
    setFilters((previous) => ({ ...previous, ...patch }));
  };

  const updateDraft = (patch: Partial<MemberDraft>) => {
    setMemberDraft((previous) => ({ ...previous, ...patch }));
  };

  const openAssociateModal = () => {
    setMemberDraft({
      ...DEFAULT_MEMBER_DRAFT,
      order: members.filter((member) => member.orgId === org.id).length + 1,
    });
    setAssociateOpen(true);
  };

  const openEditModal = (member: PermissionOrgMember) => {
    setEditingMemberId(member.id);
    setMemberDraft({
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
    if (!memberDraft.userId) {
      return;
    }
    onChange([
      ...members,
      {
        id: createMemberId(),
        orgId: org.id,
        ...memberDraft,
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
              ...memberDraft,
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

  const renderMemberModal = (mode: 'create' | 'edit') => (
    <div className="permission-org-member-modal">
      <label className="permission-menu-form__field permission-menu-form__field--wide">
        <span>
          用户名 <b>*</b>
        </span>
        <Select
          showSearch
          disabled={mode === 'edit'}
          value={memberDraft.userId || undefined}
          options={userOptions}
          optionFilterProp="searchText"
          placeholder="请选择用户"
          onChange={(userId) => updateDraft({ userId: userId ?? '' })}
        />
      </label>
      <label className="permission-menu-form__field">
        <span>
          职务 <b>*</b>
        </span>
        <Select
          value={memberDraft.duty}
          options={ORG_DUTY_OPTIONS.map((value) => ({ label: value, value }))}
          onChange={(duty) => updateDraft({ duty })}
        />
      </label>
      <label className="permission-menu-form__field">
        <span>
          岗位 <b>*</b>
        </span>
        <Select
          value={memberDraft.position}
          options={ORG_POSITION_OPTIONS.map((value) => ({ label: value, value }))}
          onChange={(position) => updateDraft({ position })}
        />
      </label>
      <label className="permission-menu-form__field">
        <span>
          关系 <b>*</b>
        </span>
        <Select
          value={memberDraft.relation}
          options={ORG_RELATION_OPTIONS.map((value) => ({ label: value, value }))}
          onChange={(relation) => updateDraft({ relation })}
        />
      </label>
      <label className="permission-menu-form__field">
        <span>职级</span>
        <Select
          value={memberDraft.rank}
          options={ORG_RANK_OPTIONS.map((value) => ({ label: value, value }))}
          onChange={(rank) => updateDraft({ rank })}
        />
      </label>
      <label className="permission-menu-form__field">
        <span>排序</span>
        <InputNumber
          min={1}
          value={memberDraft.order}
          onChange={(order) => updateDraft({ order: Number(order ?? 1) })}
        />
      </label>
      <label className="permission-menu-form__field permission-menu-form__field--wide">
        <span>描述</span>
        <Input.TextArea
          rows={3}
          value={memberDraft.description}
          placeholder="请输入描述"
          onChange={(event) => updateDraft({ description: event.target.value })}
        />
      </label>
    </div>
  );

  return (
    <div className="permission-org-members">
      <div className="permission-role-tab-toolbar permission-org-members__toolbar">
        <Checkbox
          checked={filters.includeChildren}
          onChange={(event) => updateFilter({ includeChildren: event.target.checked })}
        >
          包含子机构
        </Checkbox>
        <Input
          allowClear
          prefix={<Search size={14} />}
          placeholder="搜索用户、账号或描述"
          value={filters.keyword}
          onChange={(event) => updateFilter({ keyword: event.target.value })}
        />
        <Select
          allowClear
          value={filters.duty || undefined}
          placeholder="请选择职务"
          options={ORG_DUTY_OPTIONS.map((value) => ({ label: value, value }))}
          onChange={(duty) => updateFilter({ duty: duty ?? '' })}
        />
        <Select
          allowClear
          value={filters.position || undefined}
          placeholder="请选择岗位"
          options={ORG_POSITION_OPTIONS.map((value) => ({ label: value, value }))}
          onChange={(position) => updateFilter({ position: position ?? '' })}
        />
        <Select
          allowClear
          value={filters.relation || undefined}
          placeholder="请选择关系"
          options={ORG_RELATION_OPTIONS.map((value) => ({ label: value, value }))}
          onChange={(relation) => updateFilter({ relation: relation ?? '' })}
        />
        <span>共 {filteredRows.length} 条</span>
        <Button type="primary" icon={<Link2 size={14} />} onClick={openAssociateModal}>
          添加人员
        </Button>
      </div>

      <div className="permission-org-member-table">
        <div className="permission-org-member-table__head">
          <span>序号</span>
          <span>用户名</span>
          <span>所属机构</span>
          <span>账号</span>
          <span>职务</span>
          <span>岗位</span>
          <span>关系</span>
          <span>职级</span>
          <span>操作</span>
        </div>
        <div className="permission-org-member-table__body">
          {filteredRows.map(({ member, user }, index) => {
            const memberOrgName = orgNameMap.get(member.orgId) ?? member.orgId;
            const isChildOrgMember = member.orgId !== org.id;
            return (
              <div key={member.id} className="permission-org-member-table__row">
                <span>{index + 1}</span>
                <span className="permission-role-member-list__user">
                  <span className="permission-role-user__avatar">{getUserInitials(user.name)}</span>
                  <span className="permission-role-user__name">{user.name}</span>
                </span>
                <span
                  className="permission-org-member-table__org"
                  title={isChildOrgMember ? `${memberOrgName}，来自子机构` : memberOrgName}
                >
                  <span>{memberOrgName}</span>
                  {isChildOrgMember ? <em>子机构</em> : null}
                </span>
                <span className="permission-role-user__account">{user.account}</span>
                <span>{member.duty}</span>
                <span>{member.position}</span>
                <span>{member.relation}</span>
                <span>{member.rank}</span>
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
            );
          })}
          {!filteredRows.length ? (
            <div className="permission-role-member-list__empty">暂无机构人员</div>
          ) : null}
        </div>
      </div>

      <Modal
        title="添加人员关联"
        open={associateOpen}
        width={680}
        okText="添加"
        cancelText="取消"
        okButtonProps={{ disabled: !memberDraft.userId }}
        onOk={addMember}
        onCancel={() => setAssociateOpen(false)}
      >
        {renderMemberModal('create')}
      </Modal>

      <Modal
        title="修改用户"
        open={Boolean(editingMemberId)}
        width={680}
        okText="确定"
        cancelText="取消"
        onOk={saveMember}
        onCancel={() => setEditingMemberId(null)}
      >
        {renderMemberModal('edit')}
      </Modal>
    </div>
  );
}
