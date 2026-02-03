export const setAdminItem = ({ disabledAdmin }) => [
  { key: 'tenantName', label: '租户名称', readonly: true },
  { key: 'userCode', label: '用户', type: 'UserSelect', validate: true, property: { disabledOption: disabledAdmin } },
  {
    key: 'roleCode', label: '角色', type: 'Select', validate: true,
    property: { options: [{ label: '租户管理员', value: 'ZHGLY' }, { label: '部门管理员', value: 'orgadmin' }] },
  },
  { key: 'authDesc', label: '说明', type: 'Textarea', property: { rows: 3 } },
]
export const removeTenantItem = [
  {
    key: 'tenantName', label: '租户名称', type: 'Input',
    validate: (value, { tenantNameConf }) => {
      if (!value) return Promise.reject('租户名称不能为空')
      if (tenantNameConf !== value) return Promise.reject('当前租户名称不正确')
      return Promise.resolve(true)
    },
  },
]
export const transferTenantItem = ({ userInfo }) => [
  { key: 'tenantName', label: '租户名称', readonly: true },
  { key: 'userName', label: '转让人', readonly: true },
  { key: 'userCode', label: '受让人', type: 'UserSelect', validate: true, property: { disabledOption: [userInfo.userCode] } },
]
