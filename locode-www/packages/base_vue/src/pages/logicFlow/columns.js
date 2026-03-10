export const relationColumn = [
  { title: '引用表', dataIndex: 'parentColumn' },
  { title: '被引用表', dataIndex: 'childColumn' },
  { title: '操作', dataIndex: 'action', width: 50, align: 'center' },
]

export const historyVersionColumn = [
  { title: '标签', dataIndex: 'versionLabel' },
  { title: '日期', dataIndex: 'createTime', align: 'center', width: 170 },
  { title: '描述', dataIndex: 'noteInfo' },
  { title: '操作', dataIndex: 'operation', width: 140, align: 'center' },
]
