export const dictColumns = [
  { title: '编码', dataIndex: 'catalogCode' },
  { title: '名称', dataIndex: 'catalogName' },
  { title: '类别', dataIndex: 'catalogType', width: 80, align: 'center' },
  { title: '所属应用', dataIndex: 'relativeOs' },
  { title: '描述', dataIndex: 'catalogDesc' },
  { title: '更新时间', dataIndex: 'lastUpdateTime' },
  { title: '操作', dataIndex: 'operation', width: 90 },
];

export const dictDetailColumns = [
  { title: '编码', dataIndex: 'dataCode' },
  { title: '名称', dataIndex: 'dataValue' },
  { title: '排序', dataIndex: 'dataOrder', width: 70, align: 'center' },
  { title: '启用', dataIndex: 'dataStatus', width: 60, align: 'center' },
  { title: '备注', dataIndex: 'dataDesc' },
  { title: '父级代码', dataIndex: 'parentCode' },
  { title: '附加代码', dataIndex: 'extraCode2' },
  { title: '操作', dataIndex: 'operation', width: 110 },
];
