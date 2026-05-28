import type { FormItemConfig } from '@/components/types';
import type { MobileData } from './types';

export const setMobileItems = (
  appOptions: Array<Record<string, unknown>>,
  uploadOk: (file: Record<string, unknown>) => void,
  formData: MobileData,
): FormItemConfig[] => [
  {
    key: 'applicationId',
    label: '所属应用',
    type: 'Select',
    validate: true,
    property: {
      showSearch: true,
      optionFilterProp: 'label',
      options: appOptions,
      placeholder: '请先选择应用',
    },
  },
  { key: 'apkVersion', label: '版本号', type: 'Input', validate: true },
  {
    key: 'apkType',
    label: '类型',
    type: 'RadioGroup',
    validate: true,
    property: {
      options: [
        { label: 'Android', value: 'Android' },
        { label: 'iOS', value: 'iOS' },
      ],
    },
  },
  ...(formData.applicationId
    ? [
        {
          key: 'apkFileId',
          label: '安装包',
          type: 'Upload',
          validate: true,
          property: {
            libraryId: String(formData.applicationId),
            folderPath: 'static',
            ok: uploadOk,
          },
        },
      ]
    : []),
  {
    key: 'publishDate',
    label: '发行日期',
    type: 'DatePicker',
    validate: true,
  },
  { key: 'publishDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
];
