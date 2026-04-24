export const reloadApplicationItems = [
  { key: 'appName', label: '名称', type: 'Input', property: { allowClear: true } },
  {
    key: 'button',
    type: 'Button',
    property: { className: 'blue', htmlType: 'submit', text: '查询' },
  },
];

export const setAppItems = [
  { key: 'appName', label: '名称', type: 'Input', validate: true },
  { key: 'projectManager', label: '负责人', type: 'Input', validate: true },
  { key: 'applicationId', label: '指定应用ID', type: 'Input' },
  { key: 'logoFileId', label: 'Logo文件ID', type: 'Input' },
];
