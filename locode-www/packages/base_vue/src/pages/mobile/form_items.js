export const setMobileItem = ({ uploadOk }) => [
  { key: 'apkVersion', label: '版本号', type: 'Input' },
  {
    key: 'apkType',
    label: '类型',
    type: 'RadioGroup',
    property: {
      options: [
        { label: 'Android', value: 'Android' },
        { label: 'IOS', value: 'IOS' },
      ],
    },
  },
  {
    key: 'apkFileId',
    label: '安装包',
    type: 'Upload',
    property: { libraryId: 'locode', folderPath: 'static', ok: uploadOk },
  },
  { key: 'publishDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
];
