import { checkRule } from '@/utils';
import type { FormItemConfig } from '@/components/types';

const updateUnitItems: FormItemConfig[] = [
  { key: 'depNo', label: '编码', type: 'Input' },
  { key: 'unitName', label: '名称', type: 'Input', validate: true },
  { key: 'unitShortName', label: '简称', type: 'Input' },
  { key: 'englishName', label: '英文名', type: 'Input' },
  { key: 'unitOrder', label: '排序', type: 'InputNumber', property: { min: 1 } },
  { key: 'unitType', label: '类别', type: 'DictSelect', property: { catalogCode: 'DT' } },
  { key: 'unitTag', label: '标签', type: 'Input' },
  {
    key: 'unitDesc',
    label: '描述',
    type: 'Textarea',
    attrs: { className: 'full-width', labelCol: { span: 3 } },
    property: { rows: 3 },
  },
  {
    key: 'unitStatus',
    label: '启用',
    type: 'Switch',
    property: { checkedValue: 'T', unCheckedValue: 'F' },
  },
];

const updateUnitUserItems: FormItemConfig[] = [
  {
    key: 'userStation',
    label: '岗位',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'ST' },
  },
  {
    key: 'userRank',
    label: '职务',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'RT' },
  },
  { key: 'postRank', label: '职级', type: 'DictSelect', property: { catalogCode: 'PR' } },
  { key: 'relType', label: '关系', type: 'DictSelect', property: { catalogCode: 'relType' } },
  { key: 'userOrder', label: '排序', type: 'InputNumber', property: { min: 1 } },
  {
    key: 'rankMemo',
    label: '描述',
    type: 'Textarea',
    attrs: { className: 'full-width', labelCol: { span: 4 } },
    property: { rows: 3 },
  },
];

export const addUnitItems: FormItemConfig[] = [
  { key: 'parentUnitName', label: '父机构', readonly: true },
  ...updateUnitItems,
];

export function setUnitItems(topUnit: string, unitCode: string): FormItemConfig[] {
  return [
    {
      key: 'parentUnit',
      label: '父机构',
      type: 'UnitSelect',
      validate: (value: unknown) => {
        if (unitCode === topUnit) return Promise.resolve(true);
        return checkRule('text', value, '父机构');
      },
      property: {
        disabledOption: [unitCode],
      },
    },
    ...updateUnitItems,
  ];
}

export function addUnitUserItems(disabledUserCodes: string[] = []): FormItemConfig[] {
  return [
    { key: 'unitName', label: '机构', readonly: true },
    {
      key: 'userCode',
      label: '姓名',
      type: 'UserSelect',
      validate: true,
      property: {
        disabledOption: disabledUserCodes,
      },
    },
    ...updateUnitUserItems,
  ];
}

export const setUnitUserItems: FormItemConfig[] = [
  { key: 'unitName', label: '机构', readonly: true },
  { key: 'userName', label: '姓名', readonly: true },
  ...updateUnitUserItems,
];

export const queryUserItems: FormItemConfig[] = [
  {
    key: 'userName',
    label: '姓名',
    type: 'Input',
    property: { allowClear: true, style: { width: 150 } },
  },
  {
    key: 'loginName',
    label: '登录名',
    type: 'Input',
    property: { allowClear: true, style: { width: 150 } },
  },
  {
    key: 'phoneNumber',
    label: '手机',
    type: 'Input',
    property: { allowClear: true, style: { width: 150 } },
  },
  {
    key: 'emailId',
    label: '邮箱',
    type: 'Input',
    property: { allowClear: true, style: { width: 150 } },
  },
  { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
];

export const reloadUnitUserItems: FormItemConfig[] = [
  {
    key: 'userName',
    label: '姓名',
    type: 'Input',
    property: { allowClear: true, placeholder: '按姓名搜索', style: { width: 220 } },
  },
  { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
];

export const reloadUserWaitItems: FormItemConfig[] = [
  {
    key: 'userName',
    label: '姓名',
    type: 'Input',
    property: { allowClear: true, placeholder: '按姓名搜索', style: { width: 220 } },
  },
  { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
];

export const inviteUserItems: FormItemConfig[] = [
  { key: 'userName', label: '姓名', readonly: true },
  { key: 'unitName', label: '租户', readonly: true },
  {
    key: 'userStation',
    label: '岗位',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'ST' },
  },
  {
    key: 'userRank',
    label: '职务',
    type: 'DictSelect',
    validate: true,
    property: { catalogCode: 'RT' },
  },
];

export const setSyncLdapItems: FormItemConfig[] = [
  { key: 'directoryName', label: '目录名称', type: 'Input', validate: true },
  {
    key: 'directoryType',
    label: '目录类型',
    type: 'Select',
    validate: true,
    property: { options: [{ value: 'LDAP', label: 'LDAP' }] },
  },
  { key: 'userName', label: '用户名', type: 'Input' },
  { key: 'userPwd', label: '密码', type: 'Input' },
  { key: 'directoryUrl', label: '目录地址', type: 'Input' },
  { key: 'defaultStation', label: '默认岗位', type: 'DictSelect', property: { catalogCode: 'ST' } },
  { key: 'defaultRank', label: '默认职务', type: 'DictSelect', property: { catalogCode: 'RT' } },
  { key: 'defaultUserRole', label: '默认角色', type: 'RoleSelect' },
  {
    key: 'extProps',
    label: '扩展参数',
    type: 'CodeEditor',
    attrs: { className: 'full-width', labelCol: { span: 4 } },
    property: { language: 'json', height: 300 },
  },
  { key: 'canLogin', label: '可用于登录', type: 'Switch' },
];
