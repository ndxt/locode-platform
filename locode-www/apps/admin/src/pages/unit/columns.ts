export const unitUserColumns = [
  { title: '姓名', dataIndex: 'userName', align: 'center', sorter: true },
  { title: '登录名', dataIndex: 'loginName', align: 'center', sorter: true },
  { title: '岗位', dataIndex: 'userStationText', align: 'center' },
  { title: '职务', dataIndex: 'userRankText', align: 'center' },
  { title: '职级', dataIndex: 'userPostText', align: 'center' },
  { title: '关系', dataIndex: 'relTypeText', align: 'center' },
  { title: '操作', dataIndex: 'operation', align: 'center', width: 100 },
];

export const userWaitColumns = [
  { title: '用户ID', dataIndex: 'userCode', align: 'center', sorter: true },
  { title: '姓名', dataIndex: 'userName', align: 'center', sorter: true },
  { title: '登录名', dataIndex: 'loginName', align: 'center' },
  { title: '部门', dataIndex: 'unitName' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];

export const queryUserColumns = [
  { title: '姓名', dataIndex: 'userName', align: 'center', sorter: true },
  { title: '登录名', dataIndex: 'loginName', align: 'center', sorter: true },
  { title: '手机', dataIndex: 'phoneNumber', align: 'center' },
  { title: '邮箱', dataIndex: 'emailId' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];

export const systemSyncLdapColumns = [
  { title: '名称', dataIndex: 'directoryName' },
  { title: '目录地址', dataIndex: 'directoryUrl' },
  { title: '操作', dataIndex: 'operation', width: 110 },
];
