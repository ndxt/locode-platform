export const applicationColumns = [
  { title: 'Logo', dataIndex: 'logoFileId', align: 'center', width: 110 },
  { title: '应用名称', dataIndex: 'appName' },
  { title: '项目经理', dataIndex: 'projectManagerName', align: 'center', width: 110 },
  { title: '创建人', dataIndex: 'creatorName', align: 'center', width: 90 },
  { title: '创建时间', dataIndex: 'createTime', align: 'center', width: 170 },
  { title: '操作', dataIndex: 'operation', width: 160 },
];

export const dispenseResourceColumns = [
  { title: '名称', dataIndex: 'name' },
  { title: '描述', dataIndex: 'desc' },
  { title: '操作', dataIndex: 'operation', width: 80 },
];

export const dispenseDatabaseColumns = [
  { title: '名称', dataIndex: 'serviceName' },
  { title: 'URL', dataIndex: 'serviceUrl' },
  { title: '类型', dataIndex: 'serviceType' },
  { title: '关联时间', dataIndex: 'allotTime', align: 'center', width: 160 },
  { title: '分配人', dataIndex: 'allotUser', width: 90, align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];

export const dispenseDictColumns = [
  { title: '编码', dataIndex: 'catalogCode' },
  { title: '名称', dataIndex: 'catalogName' },
  { title: '描述', dataIndex: 'catalogDesc' },
  { title: '操作', dataIndex: 'operation', width: 50 },
];
