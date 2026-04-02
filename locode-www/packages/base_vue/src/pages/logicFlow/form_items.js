export const setModuleItem = [
  { key: 'moduleName', label: '模块名称', type: 'Input', validate: true },
  { key: 'requirementDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
];

export const setTableItem = ({ applicationId, isEdit }) => [
  {
    key: 'resourceId',
    label: '资源库',
    type: 'ResourceSelect',
    validate: !isEdit,
    property: { applicationId, resourceType: '1', allowClear: false, readonly: isEdit },
  },
  { key: 'tableLabelName', label: '名称', type: 'Input', validate: true },
  { key: 'tableName', label: '代码', type: 'Input', validate: true },
  { key: 'tableComment', label: '描述', type: 'Textarea', property: { rows: 3 } },
];

export const setRelationItem = [
  { key: 'parentTable', label: '引用表', readonly: true },
  { key: 'childTable', label: '被引用表', readonly: true },
  { key: 'relationsName', label: '引用名称', type: 'Input', validate: true },
  { key: 'relationsDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
  {
    key: 'syncToMetadata',
    label: '同步到元数据',
    type: 'Switch',
    property: { checkedChildren: '是', unCheckedChildren: '否' },
  },
];

export const setVersionItem = [
  { key: 'projectName', label: '项目名称', readonly: true },
  { key: 'versionLabel', label: '标签', type: 'Input', validate: true },
  { key: 'noteInfo', label: '描述', type: 'Textarea', property: { rows: 3 } },
];
