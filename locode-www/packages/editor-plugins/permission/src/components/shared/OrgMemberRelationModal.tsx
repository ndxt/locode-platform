import { Input, InputNumber, Modal, Select, TreeSelect } from 'antd';
import type { PermissionOrgMember, PermissionOrgOption, PermissionUser } from '../../types';
import {
  ORG_DUTY_OPTIONS,
  ORG_POSITION_OPTIONS,
  ORG_RANK_OPTIONS,
  ORG_RELATION_OPTIONS,
} from '../org/org-utils';

export type OrgMemberRelationDraft = Omit<PermissionOrgMember, 'id'>;

interface OrgTreeSelectNode {
  title: string;
  value: string;
  searchText: string;
  children?: OrgTreeSelectNode[];
}

interface OrgMemberRelationModalProps {
  title: string;
  open: boolean;
  draft: OrgMemberRelationDraft;
  users: PermissionUser[];
  orgOptions: PermissionOrgOption[];
  lockedUserId?: string;
  lockedOrgId?: string;
  okText: string;
  onChange: (patch: Partial<OrgMemberRelationDraft>) => void;
  onOk: () => void;
  onCancel: () => void;
}

function userLabel(user: PermissionUser): string {
  return `${user.name} [${user.account}]`;
}

function buildOrgTreeSelectData(orgOptions: PermissionOrgOption[]): OrgTreeSelectNode[] {
  const nodeMap = new Map<string, OrgTreeSelectNode>();
  const roots: OrgTreeSelectNode[] = [];

  for (const org of orgOptions) {
    nodeMap.set(org.id, {
      title: org.name,
      value: org.id,
      searchText: [org.name, org.id].join(' ').toLowerCase(),
    });
  }

  for (const org of orgOptions) {
    const node = nodeMap.get(org.id);
    if (!node) {
      continue;
    }

    const parent = org.parentId ? nodeMap.get(org.parentId) : undefined;
    if (!parent) {
      roots.push(node);
      continue;
    }

    parent.children = [...(parent.children ?? []), node];
  }

  return roots;
}

export function OrgMemberRelationModal({
  title,
  open,
  draft,
  users,
  orgOptions,
  lockedUserId,
  lockedOrgId,
  okText,
  onChange,
  onOk,
  onCancel,
}: OrgMemberRelationModalProps) {
  const userOptions = users.map((user) => ({
    label: userLabel(user),
    value: user.id,
    searchText: [user.name, user.account, user.org].join(' ').toLowerCase(),
  }));
  const organizationOptions = buildOrgTreeSelectData(orgOptions);

  return (
    <Modal
      mask={{ blur: true, closable: false }}
      title={title}
      open={open}
      width={680}
      okText={okText}
      cancelText="取消"
      okButtonProps={{ disabled: !draft.userId || !draft.orgId }}
      onOk={onOk}
      onCancel={onCancel}
    >
      <div className="permission-org-member-modal">
        <label className="permission-menu-form__field">
          <span>
            用户名 <b>*</b>
          </span>
          <Select
            showSearch
            disabled={Boolean(lockedUserId)}
            value={(lockedUserId ?? draft.userId) || undefined}
            options={userOptions}
            optionFilterProp="searchText"
            placeholder="请选择用户"
            onChange={(userId) => onChange({ userId: userId ?? '' })}
          />
        </label>
        <label className="permission-menu-form__field">
          <span>
            所属机构 <b>*</b>
          </span>
          <TreeSelect
            showSearch
            treeDefaultExpandAll
            disabled={Boolean(lockedOrgId)}
            value={(lockedOrgId ?? draft.orgId) || undefined}
            treeData={organizationOptions}
            treeNodeFilterProp="searchText"
            placeholder="请选择机构"
            onChange={(orgId) => onChange({ orgId: orgId ?? '' })}
          />
        </label>
        <label className="permission-menu-form__field">
          <span>
            职务 <b>*</b>
          </span>
          <Select
            value={draft.duty}
            options={ORG_DUTY_OPTIONS.map((value) => ({ label: value, value }))}
            onChange={(duty) => onChange({ duty })}
          />
        </label>
        <label className="permission-menu-form__field">
          <span>
            岗位 <b>*</b>
          </span>
          <Select
            value={draft.position}
            options={ORG_POSITION_OPTIONS.map((value) => ({ label: value, value }))}
            onChange={(position) => onChange({ position })}
          />
        </label>
        <label className="permission-menu-form__field">
          <span>
            关系 <b>*</b>
          </span>
          <Select
            value={draft.relation}
            options={ORG_RELATION_OPTIONS.map((value) => ({ label: value, value }))}
            onChange={(relation) => onChange({ relation })}
          />
        </label>
        <label className="permission-menu-form__field">
          <span>职级</span>
          <Select
            value={draft.rank}
            options={ORG_RANK_OPTIONS.map((value) => ({ label: value, value }))}
            onChange={(rank) => onChange({ rank })}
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
          <span>描述</span>
          <Input.TextArea
            rows={3}
            value={draft.description}
            placeholder="请输入描述"
            onChange={(event) => onChange({ description: event.target.value })}
          />
        </label>
      </div>
    </Modal>
  );
}
