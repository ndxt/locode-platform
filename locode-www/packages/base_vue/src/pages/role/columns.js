export const systemRoleUserColumn = [
    { title: '姓名', dataIndex: 'userName', align: 'center' },
    { title: '登录名', dataIndex: 'loginName', align: 'center' },
    { title: '生效日期', dataIndex: 'obtainDate', align: 'center', sorter: true },
    { title: '失效日期', dataIndex: 'secedeDate', align: 'center', sorter: true },
    { title: '操作', dataIndex: 'operation', width: 50 },
]
export const applicationRoleColumn = [
    { title: '角色名称', dataIndex: 'roleName' },
    { title: '角色描述', dataIndex: 'roleDesc' },
    { title: '操作', dataIndex: 'operation', width: 80 },
]