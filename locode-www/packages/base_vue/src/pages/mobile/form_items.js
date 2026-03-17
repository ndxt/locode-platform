export const setMobileItem = ({ uploadOk }) => [
  { key: 'ownApp', label: '所属APP', type: 'Input' },
  { key: 'versionId', label: '版本号', type: 'Input' },
  {
    key: 'appType', label: '类型', type: 'RadioGroup',
    property: { options: [{ label: 'Android', value: 'Android' }, { label: 'IOS', value: 'IOS' }] },
  },
  { key: 'fileId', label: '安装包', type: 'Upload', property: { libraryId: 'locode', folderPath: 'static', ok: uploadOk } },
  { key: 'versionDes', label: '描述', type: 'Textarea', property: { rows: 3 } }
]
