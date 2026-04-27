import type { FormItemConfig } from '@/components/types';

export function setAdminItems({
  isEdit,
  roleCode,
  disabledAdmin,
}: {
  disabledAdmin: string[];
  isEdit?: boolean;
  roleCode?: string;
}): FormItemConfig[] {
  const items: FormItemConfig[] = [
    {
      key: 'userCode',
      label: '用户',
      type: 'UserSelect',
      validate: !isEdit,
      property: { readonly: !!isEdit, disabledOption: disabledAdmin },
    },
    {
      key: 'roleCode',
      label: '角色',
      type: 'DictSelect',
      validate: true,
      property: { catalogCode: 'TENANT_ROLE' },
    },
    { key: 'authDesc', label: '授权说明', type: 'Textarea', property: { rows: 3 } },
  ];

  if (roleCode === 'orgAdmin') {
    items.splice(2, 0, {
      key: 'authParams',
      label: '部门',
      type: 'UnitSelect',
      validate: true,
      property: { treeCheckable: true },
    });
  }

  return items;
}

export const removeTenantItems: FormItemConfig[] = [
  {
    key: 'tenantName',
    label: '租户名称',
    type: 'Input',
    validate: (value, { tenantNameConf }) => {
      if (!value) return Promise.reject(new Error('租户名称不能为空'));
      if (tenantNameConf !== value) return Promise.reject(new Error('当前租户名称不正确'));
      return Promise.resolve(true);
    },
  },
];

export const transferTenantItems = (disabledUser: string[] = []): FormItemConfig[] => [
  { key: 'tenantName', label: '租户名称', readonly: true },
  { key: 'userName', label: '转让人', readonly: true },
  {
    key: 'userCode',
    label: '受让人',
    type: 'UserSelect',
    validate: true,
    property: { disabledOption: disabledUser },
  },
];
