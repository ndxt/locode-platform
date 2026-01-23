const updateRoleItem = [
  { key: 'roleCode', label: '编码', type: 'Input', validate: true },
  { key: 'roleName', label: '名称', type: 'Input', validate: true },
  { key: 'roleDesc', label: '描述', type: 'Textarea', property: { rows: 3 } }
]
export const addRoleItem = [
  { key: 'appName', label: '所属应用', readonly: true },
  ...updateRoleItem,
]
export const setRoleItem = ({ options }) => [
  { key: 'applicationId', label: '所属应用', type: 'Select', validate: true, property: { options, fieldNames: { value: 'applicationId', label: 'appName' } } },
  ...updateRoleItem,
]
export const setRoleUserItem = ({ disabledDate }) => [
  { key: 'roleName', label: '角色名称', readonly: true },
  { key: 'userCode', label: '姓名', type: 'UserSelect', validate: true },
  { key: 'date', label: '生效日期', type: 'DatePicker', validate: true, property: { format: 'YYYY-MM-DD', disabledDate } },
  { key: 'changeDesc', label: '描述', type: 'Textarea', property: { rows: 3 } }
]