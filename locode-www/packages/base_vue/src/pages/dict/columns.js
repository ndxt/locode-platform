export const resourceDictColumn = [
  { title: '编码', dataIndex: 'catalogCode' },
  { title: '名称', dataIndex: 'catalogName' },
  { title: '类别', dataIndex: 'catalogType', width: 80, align: 'center' },
  { title: '所属应用', dataIndex: 'relativeOs' },
  { title: '描述', dataIndex: 'catalogDesc' },
  { title: '操作', dataIndex: 'operation', width: 80 },
]
export const resourceDictDetailColumn = [
  { title: '编码', dataIndex: 'dataCode' },
  { title: '名称', dataIndex: 'dataValue' },
  { title: '排序', dataIndex: 'dataOrder', width: 50, align: 'center' },
  { title: '启用', dataIndex: 'dataStatus', width: 50, align: 'center' },
  { title: '备注', dataIndex: 'dataDesc' },
  { title: '附加代码', dataIndex: 'parentCode' },
  { title: '附加代码2', dataIndex: 'extraCode2' },
  { title: '操作', dataIndex: 'operation', width: 100 },
]
export const applicationDictColumn = [
  { title: '编码', dataIndex: 'catalogCode' },
  { title: '名称', dataIndex: 'catalogName' },
  { title: '类别', dataIndex: 'catalogType', width: 80, align: 'center' },
  { title: '操作', dataIndex: 'operation', width: 50 },
]