export const loginInfoColumns = [
  { title: '登录时间', dataIndex: 'loginTime', width: 175 },
  { title: '登录设备', dataIndex: 'loginSource' },
  { title: '验证方式', dataIndex: 'loginType', align: 'center', width: 90 },
  { title: '登录IP', dataIndex: 'loginIp', align: 'center', width: 150 },
  { title: '自动登录', dataIndex: 'autoLogin', align: 'center', width: 90 },
  { title: '操作', dataIndex: 'operation', align: 'center', width: 80 },
];

export const personalTenantColumns = [
  { title: '名称', dataIndex: 'tenantName' },
  { title: '描述', dataIndex: 'tenantDesc' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];
