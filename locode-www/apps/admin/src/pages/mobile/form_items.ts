import type { FormItemConfig } from '@/components/types';

export const setMobileItems: FormItemConfig[] = [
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
  { key: 'apkFileId', label: '安装包', validate: true },
  { key: 'publishDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
];
