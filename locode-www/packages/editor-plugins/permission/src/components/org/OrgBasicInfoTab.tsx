import { Button, Input, InputNumber, Select, Switch } from 'antd';
import type { PermissionOrgUnit } from '../../types';
import { ORG_CATEGORY_LABELS } from './org-utils';

export interface OrgFormValues {
  id: string;
  parentId: string;
  name: string;
  code: string;
  shortName: string;
  category: PermissionOrgUnit['category'];
  status: PermissionOrgUnit['status'];
  order: number;
  tags: string[];
  description: string;
}

interface OrgBasicInfoTabProps {
  draft: OrgFormValues;
  parentOptions: Array<{ label: string; value: string }>;
  onChange: (patch: Partial<OrgFormValues>) => void;
  onSave: () => void;
  onReset: () => void;
}

export function orgToForm(org: PermissionOrgUnit): OrgFormValues {
  return {
    id: org.id,
    parentId: org.parentId ?? '__root__',
    name: org.name,
    code: org.code,
    shortName: org.shortName,
    category: org.category,
    status: org.status,
    order: org.order,
    tags: [...org.tags],
    description: org.description,
  };
}

export function orgFromForm(base: PermissionOrgUnit, draft: OrgFormValues): PermissionOrgUnit {
  return {
    ...base,
    parentId: draft.parentId === '__root__' ? null : draft.parentId,
    name: draft.name.trim(),
    code: draft.code.trim(),
    shortName: draft.shortName.trim(),
    category: draft.category,
    status: draft.status,
    order: draft.order,
    tags: draft.tags.map((tag) => tag.trim()).filter(Boolean),
    description: draft.description.trim(),
  };
}

export function OrgBasicInfoTab({
  draft,
  parentOptions,
  onChange,
  onSave,
  onReset,
}: OrgBasicInfoTabProps) {
  return (
    <div className="permission-menu-form permission-org-basic-form">
      <label className="permission-menu-form__field">
        <span>编号</span>
        <Input value={draft.id} disabled />
      </label>
      <label className="permission-menu-form__field">
        <span>上级机构</span>
        <Select
          value={draft.parentId}
          options={parentOptions}
          onChange={(parentId) => onChange({ parentId })}
        />
      </label>
      <label className="permission-menu-form__field">
        <span>
          名称 <b>*</b>
        </span>
        <Input value={draft.name} onChange={(event) => onChange({ name: event.target.value })} />
      </label>
      <label className="permission-menu-form__field">
        <span>简称</span>
        <Input
          value={draft.shortName}
          onChange={(event) => onChange({ shortName: event.target.value })}
        />
      </label>
      <label className="permission-menu-form__field">
        <span>编码</span>
        <Input value={draft.code} onChange={(event) => onChange({ code: event.target.value })} />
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
        <span>类别</span>
        <Select
          value={draft.category}
          options={Object.entries(ORG_CATEGORY_LABELS).map(([value, label]) => ({ value, label }))}
          onChange={(category) => onChange({ category })}
        />
      </label>
      <label className="permission-menu-form__switch">
        <span>是否在用</span>
        <Switch
          checked={draft.status === 'enabled'}
          onChange={(checked) => onChange({ status: checked ? 'enabled' : 'disabled' })}
        />
      </label>
      <label className="permission-menu-form__field permission-menu-form__field--wide">
        <span>标签</span>
        <Select
          mode="tags"
          value={draft.tags}
          placeholder="请输入或选择标签"
          onChange={(tags) => onChange({ tags })}
        />
      </label>
      <label className="permission-menu-form__field permission-menu-form__field--wide">
        <span>描述</span>
        <Input.TextArea
          rows={3}
          value={draft.description}
          onChange={(event) => onChange({ description: event.target.value })}
        />
      </label>
      <div className="permission-menu-form__footer">
        <Button type="primary" onClick={onSave}>
          保存
        </Button>
        <Button onClick={onReset}>重置</Button>
      </div>
    </div>
  );
}
