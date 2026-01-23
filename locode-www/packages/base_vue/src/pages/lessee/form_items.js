export const removeTenantItem = ({ userInfo }) => [
  {
    key: 'tenantName', label: '租户名称', type: 'Input',
    validate: (value, formData) => {
      if (!value) return Promise.reject('当前租户名称不能为空')
      if (userInfo.topUnitName !== value) return Promise.reject('当前租户名称不正确')
      return Promise.resolve(true)
    },
  },
]
export const transferTenantItem = ({ userInfo }) => [
  { key: 'tenantName', label: '租户名称', type: 'Input', readonly: true },
  { key: 'assignorUserName', label: '转让人', type: 'Input', readonly: true },
  { key: 'assigneeUserCode', label: '受让人', type: 'UserSelect', property: { disabledOption: [userInfo.userCode] } },
  { key: 'businessReason', label: '原因', type: 'Textarea', property: { rows: 3 } },
]
