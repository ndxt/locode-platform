export const setRelationItem = [
  { key: 'parentTable', label: '引用表', readonly: true },
  { key: 'childTable', label: '被引用表', readonly: true },
  { key: 'relationsName', label: '引用名称', type: 'Input', validate: true },
  { key: 'relationsDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
]

export const setHistoryVersionItem = [
  { key: 'projectName', label: '项目名称', readonly: true },
  { key: 'versionLabel', label: '标签', type: 'Input', validate: true },
  { key: 'noteInfo', label: '描述', type: 'Textarea', property: { rows: 3 } },
]
