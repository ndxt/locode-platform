import type { FormItemConfig } from '@/components/types';

const updateRoleItems: FormItemConfig[] = [
  { key: 'roleCode', label: '编码', type: 'Input', validate: true },
  { key: 'roleName', label: '名称', type: 'Input', validate: true },
  { key: 'roleDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
];

export const addRoleItems: FormItemConfig[] = [
  { key: 'appName', label: '所属应用', readonly: true },
  ...updateRoleItems,
];

export const setRoleItems = (
  options: Array<{ applicationId: string; appName: string }>,
): FormItemConfig[] => [
  {
    key: 'applicationId',
    label: '所属应用',
    type: 'Select',
    validate: true,
    property: {
      options,
      fieldNames: { value: 'applicationId', label: 'appName' },
    },
  },
  ...updateRoleItems,
];

export const reloadRoleUserItems: FormItemConfig[] = [
  {
    key: 'userName',
    label: '姓名',
    type: 'Input',
    property: { allowClear: true, style: { width: 130 } },
  },
  { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
];

export const setRoleUserItems = ({
  disabledUser = [],
  disabledDate,
}: {
  disabledUser?: string[];
  disabledDate?: (date: unknown) => boolean;
}): FormItemConfig[] => [
  { key: 'roleName', label: '角色名称', readonly: true },
  {
    key: 'userCode',
    label: '姓名',
    type: 'UserSelect',
    validate: true,
    property: { disabledOption: disabledUser },
  },
  {
    key: 'date',
    label: '生效日期',
    type: 'RangePicker',
    validate: true,
    property: { format: 'YYYY-MM-DD', disabledDate },
  },
  { key: 'changeDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
];
