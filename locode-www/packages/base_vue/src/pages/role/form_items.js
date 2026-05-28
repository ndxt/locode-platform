const addRoleFields = [
  { key: 'roleName', label: '名称', type: 'Input', validate: true },
  { key: 'roleDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
];
export const addRoleItem = [
  { key: 'appName', label: '所属应用', readonly: true },
  ...addRoleFields,
];
export const setRoleItem = ({ options }) => [
  {
    key: 'applicationId',
    label: '所属应用',
    type: 'Select',
    validate: true,
    property: { options, fieldNames: { value: 'applicationId', label: 'appName' } },
  },
  ...addRoleFields,
];
export const reloadRoleUserItem = [
  {
    key: 'userName',
    label: '姓名',
    type: 'Input',
    property: { allowClear: true, style: { width: '130px' } },
  },
  { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
  { key: 'operation' },
];
export const setRoleUserItem = ({ disabledUser }) => [
  { key: 'roleName', label: '角色名称', readonly: true },
  {
    key: 'userCode',
    label: '姓名',
    type: 'UserSelect',
    validate: true,
    property: { disabledOption: disabledUser },
  },
  { key: 'changeDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
];
