import type { FormItemConfig } from '@/components/types';

export const setTenantItems = (
  uploadOk: (file: Record<string, unknown>) => void,
): FormItemConfig[] => [
  { key: 'tenantName', label: '名称', type: 'Input', validate: true },
  { key: 'ownUser', label: '归属人', type: 'UserSelect', validate: true },
  { key: 'tenantDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
  {
    key: 'logoFileId',
    label: '租户Logo',
    type: 'Upload',
    property: {
      listType: 'picture-card',
      libraryId: 'locode',
      folderPath: 'static',
      ok: uploadOk,
    },
  },
];

export const setQuotaItems: FormItemConfig[] = [
  {
    key: 'appNumberLimit',
    label: '应用数量',
    type: 'InputNumber',
    validate: true,
    property: { min: 1 },
  },
  {
    key: 'databaseNumberLimit',
    label: '数据库数量',
    type: 'InputNumber',
    validate: true,
    property: { min: 1 },
  },
  {
    key: 'userNumberLimit',
    label: '用户数量',
    type: 'InputNumber',
    validate: true,
    property: { min: 1 },
  },
  {
    key: 'unitNumberLimit',
    label: '机构数量',
    type: 'InputNumber',
    validate: true,
    property: { min: 1 },
  },
  {
    key: 'dataSpaceLimit',
    label: '数据空间',
    type: 'InputNumber',
    validate: true,
    property: { min: 1 },
  },
  {
    key: 'fileSpaceLimit',
    label: '文件空间',
    type: 'InputNumber',
    validate: true,
    property: { min: 1 },
  },
];
