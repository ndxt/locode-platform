export const setAdminItem = ({ disabledAdmin, isEdit, formData: { roleCode } }) => [
  {
    key: 'userCode',
    label: '用户',
    type: 'UserSelect',
    validate: !isEdit,
    property: { readonly: isEdit, disabledOption: disabledAdmin },
  },
  {
    key: 'roleCode',
    label: '角色',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'TENANT_ROLE' },
  },
  roleCode === 'orgAdmin' ? { key: 'authParams', label: '部门', type: 'UnitSelect', validate: true, property: { treeCheckable: true } } : '',
  { key: 'authDesc', label: '授权说明', type: 'Textarea', property: { rows: 3 } },
];
export const removeTenantItem = [
  {
    key: 'tenantName',
    label: '租户名称',
    type: 'Input',
    validate: (value, { tenantNameConf }) => {
      if (!value) return Promise.reject('租户名称不能为空');
      if (tenantNameConf !== value) return Promise.reject('当前租户名称不正确');
      return Promise.resolve(true);
    },
  },
];
export const transferTenantItem = ({ userInfo }) => [
  { key: 'tenantName', label: '租户名称', readonly: true },
  { key: 'userName', label: '转让人', readonly: true },
  {
    key: 'userCode',
    label: '受让人',
    type: 'UserSelect',
    validate: true,
    property: { disabledOption: [userInfo.userCode] },
  },
];
