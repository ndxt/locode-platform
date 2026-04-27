export const systemUserColumns = [
  { title: '姓名', dataIndex: 'userName', align: 'center', sorter: true },
  { title: '登录名', dataIndex: 'loginName', align: 'center', sorter: true },
  { title: '手机', dataIndex: 'phoneNumber', align: 'center' },
  { title: '邮箱', dataIndex: 'emailId' },
  { title: '操作', dataIndex: 'operation', width: 110 },
];

export const systemUserWaitColumns = [
  { title: '用户ID', dataIndex: 'userCode', align: 'center', sorter: true },
  { title: '姓名', dataIndex: 'userName', align: 'center', sorter: true },
  { title: '登录名', dataIndex: 'loginName', align: 'center' },
  { title: '部门', dataIndex: 'unitName' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];

export const userUnitColumns = [
  { title: '名称', dataIndex: 'unitName' },
  { title: '岗位', dataIndex: 'userStationText', align: 'center' },
  { title: '职务', dataIndex: 'userRankText', align: 'center' },
  { title: '职级', dataIndex: 'userPostText', align: 'center' },
  { title: '关系', dataIndex: 'relTypeText', align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];

export const userRoleColumns = [
  { title: '编码', dataIndex: 'roleCode' },
  { title: '名称', dataIndex: 'roleName' },
  { title: '分配时间', dataIndex: 'createTime', align: 'center', sorter: true },
  { title: '操作', dataIndex: 'operation', width: 50 },
];
