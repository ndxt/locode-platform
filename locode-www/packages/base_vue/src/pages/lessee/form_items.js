export const setAdminItem = ({ disabledAdmin, isEdit }) => [
  {
    key: 'userCode',
    label: '用户',
    type: 'UserSelect',
    validate: true,
    property: { disabledOption: disabledAdmin, disabled: isEdit },
  },
  {
    key: 'roleCode',
    label: '角色',
    type: 'Select',
    validate: true,
    property: {
      options: [
        { label: '租户管理员', value: 'tenantAdmin' },
        { label: '组织管理员', value: 'orgAdmin' },
        { label: '资源管理员', value: 'resourceAdmin' },
      ],
    },
  },
  { key: 'authDesc', label: '授权说明', type: 'Textarea', property: { rows: 3 } },
];
