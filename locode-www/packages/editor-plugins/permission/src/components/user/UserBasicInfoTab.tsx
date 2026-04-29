import { Button, Input, InputNumber, Select } from 'antd';
import type { PermissionOrgMember, PermissionOrgOption, PermissionUser } from '../../types';
import {
  ORG_DUTY_OPTIONS,
  ORG_POSITION_OPTIONS,
  ORG_RANK_OPTIONS,
  ORG_RELATION_OPTIONS,
} from '../org/org-utils';
import { USER_STATUS_LABELS, USER_TYPE_LABELS } from './user-utils';

export interface UserFormValues {
  name: string;
  account: string;
  status: PermissionUser['status'];
  userType: NonNullable<PermissionUser['userType']>;
  primaryOrgId: string;
  duty: string;
  position: string;
  relation: string;
  rank: string;
  order: number;
  phone: string;
  email: string;
  employeeNo: string;
  tags: string[];
}

interface UserBasicInfoTabProps {
  user: PermissionUser;
  draft: UserFormValues;
  orgOptions: PermissionOrgOption[];
  onChange: (patch: Partial<UserFormValues>) => void;
  onSave: () => void;
  onReset: () => void;
}

export function getUserPrimaryRelation(
  user: PermissionUser,
  orgMembers: PermissionOrgMember[],
): PermissionOrgMember | undefined {
  return (
    orgMembers.find((member) => member.userId === user.id && member.orgId === user.primaryOrgId) ??
    orgMembers.find((member) => member.userId === user.id)
  );
}

export function userToForm(
  user: PermissionUser,
  orgMembers: PermissionOrgMember[],
  fallbackOrgId: string,
): UserFormValues {
  const primaryRelation = getUserPrimaryRelation(user, orgMembers);
  return {
    name: user.name,
    account: user.account,
    status: user.status,
    userType: user.userType ?? 'normal',
    primaryOrgId: user.primaryOrgId ?? primaryRelation?.orgId ?? fallbackOrgId,
    duty: primaryRelation?.duty ?? '普通员工',
    position: primaryRelation?.position ?? '业务岗位',
    relation: primaryRelation?.relation ?? '工作部门',
    rank: primaryRelation?.rank ?? '普通级别',
    order: user.order ?? 1,
    phone: user.phone ?? '',
    email: user.email ?? '',
    employeeNo: user.employeeNo ?? '',
    tags: [...(user.tags ?? [])],
  };
}

export function userFromForm(user: PermissionUser, draft: UserFormValues): PermissionUser {
  return {
    ...user,
    name: draft.name.trim(),
    account: draft.account.trim(),
    status: draft.status,
    userType: draft.userType,
    primaryOrgId: draft.primaryOrgId,
    order: draft.order,
    phone: draft.phone.trim(),
    email: draft.email.trim(),
    employeeNo: draft.employeeNo.trim(),
    tags: draft.tags.map((tag) => tag.trim()).filter(Boolean),
  };
}

export function UserBasicInfoTab({
  user,
  draft,
  orgOptions,
  onChange,
  onSave,
  onReset,
}: UserBasicInfoTabProps) {
  const organizationOptions = orgOptions.map((org) => ({
    label: org.name,
    value: org.id,
  }));

  return (
    <div className="permission-user-basic">
      <div className="permission-role-form">
        <label className="permission-menu-form__field">
          <span>用户ID</span>
          <Input value={user.id} disabled />
        </label>
        <label className="permission-menu-form__field">
          <span>
            用户名 <b>*</b>
          </span>
          <Input value={draft.name} onChange={(event) => onChange({ name: event.target.value })} />
        </label>
        <label className="permission-menu-form__field">
          <span>
            登录名 <b>*</b>
          </span>
          <Input
            value={draft.account}
            onChange={(event) => onChange({ account: event.target.value })}
          />
        </label>
        <label className="permission-menu-form__field">
          <span>主机构</span>
          <Select
            showSearch
            value={draft.primaryOrgId || undefined}
            options={organizationOptions}
            placeholder="请选择主机构"
            onChange={(primaryOrgId) => onChange({ primaryOrgId: primaryOrgId ?? '' })}
          />
        </label>
        <label className="permission-menu-form__field">
          <span>职务</span>
          <Select
            value={draft.duty}
            options={ORG_DUTY_OPTIONS.map((value) => ({ label: value, value }))}
            onChange={(duty) => onChange({ duty })}
          />
        </label>
        <label className="permission-menu-form__field">
          <span>岗位</span>
          <Select
            value={draft.position}
            options={ORG_POSITION_OPTIONS.map((value) => ({ label: value, value }))}
            onChange={(position) => onChange({ position })}
          />
        </label>
        <label className="permission-menu-form__field">
          <span>关系</span>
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
          <span>用户类型</span>
          <Select
            value={draft.userType}
            options={Object.entries(USER_TYPE_LABELS).map(([value, label]) => ({ label, value }))}
            onChange={(userType) => onChange({ userType })}
          />
        </label>
        <label className="permission-menu-form__field">
          <span>状态</span>
          <Select
            value={draft.status}
            options={Object.entries(USER_STATUS_LABELS).map(([value, label]) => ({ label, value }))}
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
        <label className="permission-menu-form__field">
          <span>电话</span>
          <Input
            value={draft.phone}
            onChange={(event) => onChange({ phone: event.target.value })}
          />
        </label>
        <label className="permission-menu-form__field">
          <span>邮箱</span>
          <Input
            value={draft.email}
            onChange={(event) => onChange({ email: event.target.value })}
          />
        </label>
        <label className="permission-menu-form__field">
          <span>工号</span>
          <Input
            value={draft.employeeNo}
            onChange={(event) => onChange({ employeeNo: event.target.value })}
          />
        </label>
        <label className="permission-menu-form__field permission-menu-form__field--wide">
          <span>标签</span>
          <Select
            mode="tags"
            value={draft.tags}
            placeholder="请输入标签"
            onChange={(tags) => onChange({ tags })}
          />
        </label>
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
