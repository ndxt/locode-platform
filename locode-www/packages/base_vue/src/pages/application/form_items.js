export const reloadApplicationItem = [
  { key: 'appName', label: '名称', type: 'Input', property: { allowClear: true } },
  { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
  { key: 'operation' },
];
export const setAppItem = ({ uploadOk }) => [
  { key: 'appName', label: '名称', type: 'Input', validate: true },
  { key: 'projectManager', label: '负责人', type: 'UserSelect', validate: true },
  { key: 'applicationId', label: '指定应用ID', type: 'Input' },
  {
    key: 'logoFileId',
    label: 'Logo',
    type: 'Upload',
    property: { listType: 'picture-card', libraryId: 'locode', folderPath: 'static', ok: uploadOk },
  },
];
export const setDispenseItem = [
  { key: 'appName', label: '名称', readonly: true },
  { key: 'creator', label: '负责人', type: 'UserSelect', validate: true },
];
export const pullDispenseItem = ({ resourceType, disabledOption }) => [
  { key: 'appName', label: '名称', readonly: true },
  resourceType === '1'
    ? {
        key: 'serviceId',
        label: '资源',
        type: 'ResourceSelect',
        validate: true,
        property: { disabledOption },
      }
    : '',
  resourceType === '2'
    ? {
        key: 'serviceId',
        label: '字典',
        type: 'DictListSelect',
        validate: true,
        property: { disabledOption },
      }
    : '',
  resourceType === '3'
    ? {
        key: 'serviceId',
        label: '规则',
        type: 'RuleSelect',
        validate: true,
        property: { disabledOption },
      }
    : '',
];
