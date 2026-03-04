export const setRelationItem = [
  { key: 'sourceTableName', label: '引用表', readonly: true },
  { key: 'targetTableName', label: '被引用表', readonly: true },
  { key: 'relationName', label: '引用名称', type: 'Input', validate: true },
  { key: 'relationComment', label: '描述', type: 'Textarea', property: { rows: 3 } },
]
