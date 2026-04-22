import { checkRule } from '@/utils';

const updateUnitItems = [
  { key: 'depNo', label: '编码', type: 'Input' },
  { key: 'unitName', label: '名称', type: 'Input', validate: true },
  { key: 'unitShortName', label: '简称', type: 'Input' },
  { key: 'englishName', label: '英文名', type: 'Input' },
  { key: 'unitOrder', label: '排序', type: 'InputNumber', property: { min: 1 } },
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

const updateUnitUserItems = [
  { key: 'userStation', label: '岗位', type: 'Input' },
  { key: 'userRank', label: '职务', type: 'Input' },
  { key: 'postRank', label: '职级', type: 'Input' },
  { key: 'relType', label: '关系', type: 'Input' },
  { key: 'userOrder', label: '排序', type: 'InputNumber', property: { min: 1 } },
  {
    key: 'rankMemo',
    label: '描述',
    type: 'Textarea',
    attrs: { className: 'full-width' },
    property: { rows: 3 },
  },
];

export const addUnitItems = [
  { key: 'parentUnitName', label: '父机构', readonly: true },
  ...updateUnitItems,
];

export function setUnitItems(topUnit: string, unitCode: string) {
  return [
    {
      key: 'parentUnit',
      label: '父机构编码',
      type: 'Input',
      validate: (value: unknown) => {
        if (unitCode === topUnit) return Promise.resolve(true);
        return checkRule('text', value, '父机构编码');
      },
    },
    ...updateUnitItems,
  ];
}

export function addUnitUserItems(disabledUserCodes: string[] = []) {
  return [
    { key: 'unitName', label: '机构', readonly: true },
    {
      key: 'userCode',
      label: '用户编码',
      type: 'Input',
      validate: (value: unknown) => {
        const text = String(value ?? '').trim();
        if (!text) {
          return Promise.reject(new Error('用户编码不能为空'));
        }
        if (disabledUserCodes.includes(text)) {
          return Promise.reject(new Error('该用户已在当前机构中'));
        }
        return Promise.resolve(true);
      },
    },
    ...updateUnitUserItems,
  ];
}

export const setUnitUserItems = [
  { key: 'unitName', label: '机构', readonly: true },
  { key: 'userCode', label: '用户编码', readonly: true },
  { key: 'userName', label: '姓名', readonly: true },
  ...updateUnitUserItems,
];

export const queryUserItems = [
  { key: 'userName', label: '姓名', type: 'Input', property: { allowClear: true } },
  { key: 'loginName', label: '登录名', type: 'Input', property: { allowClear: true } },
  { key: 'phoneNumber', label: '手机', type: 'Input', property: { allowClear: true } },
  { key: 'emailId', label: '邮箱', type: 'Input', property: { allowClear: true } },
];

export const inviteUserItems = [
  { key: 'userName', label: '姓名', readonly: true },
  { key: 'unitName', label: '租户', readonly: true },
  { key: 'userStation', label: '岗位', type: 'Input', validate: true },
  { key: 'userRank', label: '职务', type: 'Input', validate: true },
];

export const setSyncLdapItems = [
  { key: 'directoryName', label: '目录名称', type: 'Input', validate: true },
  {
    key: 'directoryType',
    label: '目录类型',
    type: 'Select',
    validate: true,
    property: { options: [{ value: 'LDAP', label: 'LDAP' }] },
  },
  { key: 'userName', label: '用户名', type: 'Input' },
  { key: 'userPwd', label: '密码', type: 'InputPassword' },
  { key: 'directoryUrl', label: '目录地址', type: 'Input' },
  { key: 'defaultStation', label: '默认岗位', type: 'Input' },
  { key: 'defaultRank', label: '默认职务', type: 'Input' },
  { key: 'defaultUserRole', label: '默认角色', type: 'Input' },
  { key: 'extProps', label: '扩展参数', type: 'Textarea', property: { rows: 8 } },
  { key: 'canLogin', label: '可用于登录', type: 'Switch' },
];
