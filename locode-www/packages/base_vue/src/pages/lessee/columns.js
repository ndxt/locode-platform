const ROLE_MAP = {
  tenantOwner: '租户拥有者',
  tenantAdmin: '租户管理员',
  orgAdmin: '组织管理员',
  resourceAdmin: '资源管理员',
};

export const systemLesseeAdminColumn = [
  { title: '用户代码', dataIndex: 'userCode', align: 'center' },
  { title: '姓名', dataIndex: 'userName', align: 'center' },
  {
    title: '角色',
    dataIndex: 'roleCode',
    align: 'center',
    customRender: ({ text }) => ROLE_MAP[text] || text,
  },
  { title: '授权说明', dataIndex: 'authDesc' },
  { title: '操作', dataIndex: 'operation', width: 100, align: 'center' },
];
