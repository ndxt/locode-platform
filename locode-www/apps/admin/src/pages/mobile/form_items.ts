import type { FormItemConfig } from '@/components/types';

export const setMobileItems = (
  uploadOk: (file: Record<string, unknown>) => void,
): FormItemConfig[] => [
  { key: 'apkVersion', label: '版本号', type: 'Input', validate: true },
  {
    key: 'apkType',
    label: '类型',
    type: 'RadioGroup',
    validate: true,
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
    validate: true,
    property: { libraryId: 'locode', folderPath: 'static', ok: uploadOk },
  },
  { key: 'publishDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
];
