import type { FormItemConfig } from '@/components/types';
import type { PullDispenseResourceType, UploadOk } from './types';

export const reloadApplicationItems = [
  { key: 'appName', label: '名称', type: 'Input', property: { allowClear: true } },
  {
    key: 'button',
    type: 'Button',
    property: { className: 'blue', htmlType: 'submit', text: '查询' },
  },
];

export const setAppItems = (uploadOk: UploadOk): FormItemConfig[] => [
  { key: 'appName', label: '名称', type: 'Input', validate: true },
  { key: 'projectManager', label: '负责人', type: 'UserSelect', validate: true },
  { key: 'applicationId', label: '指定应用ID', type: 'Input' },
  {
    key: 'logoFileId',
    label: 'Logo',
    type: 'Upload',
    property: {
      listType: 'picture-card',
      libraryId: 'locode',
      folderPath: 'static',
      ok: uploadOk,
    },
  },
];

export const setDispenseItems = [
  { key: 'appName', label: '名称', readonly: true },
  { key: 'creator', label: '负责人', type: 'UserSelect', validate: true },
];

export const pullDispenseItems = ({
  resourceType,
  disabledOption,
}: {
  resourceType: PullDispenseResourceType;
  disabledOption?: string[];
}) => {
  const items: FormItemConfig[] = [{ key: 'appName', label: '名称', readonly: true }];

  if (resourceType === '1') {
    items.push({
      key: 'resourceId',
      label: '资源',
      type: 'ResourceSelect',
      validate: true,
      property: { disabledOption },
    });
  }

  if (resourceType === '2') {
    items.push({
      key: 'resourceId',
      label: '字典',
      type: 'DictListSelect',
      validate: true,
      property: { disabledOption },
    });
  }

  if (resourceType === '3') {
    items.push({
      key: 'resourceId',
      label: '规则',
      type: 'RuleSelect',
      validate: true,
      property: { disabledOption },
    });
  }

  return items;
};
