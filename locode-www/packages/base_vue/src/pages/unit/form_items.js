import { message } from 'ant-design-vue';
import { getCache } from '@/utils';

const updateUnitItem = [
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
    attrs: { class: 'full-width', labelCol: { span: 3 } },
    property: { rows: 3 },
  },
  {
    key: 'unitStatus',
    label: '启用',
    type: 'Switch',
    property: { checkedValue: 'T', unCheckedValue: 'F' },
  },
];
export const addUnitItem = [
  { key: 'parentUnitName', label: '父机构', readonly: true },
  ...updateUnitItem,
];
export const setUnitItem = ({ formData: { unitCode } = {} }) => {
  const userInfo = getCache('userInfo');
  const topUnit = userInfo.topUnit;
  return [
    {
      key: 'parentUnit',
      label: '父机构',
      type: 'UnitSelect',
      validate: (_, value) => {
        if (unitCode === topUnit) return Promise.resolve();
        return value ? Promise.resolve() : Promise.reject(new Error('请选择父机构'));
      },
      property: { disabledOption: [unitCode] },
    },
    ...updateUnitItem,
  ];
};
export const reloadUnitUserItem = ({ reload }) => [
  {
    key: 'userName',
    label: '姓名',
    type: 'Input',
    property: { allowClear: true, style: { width: '130px' } },
  },
  {
    key: 'userStation',
    label: '岗位',
    type: 'DictSelect',
    property: { catalogCode: 'ST', onChange: reload, style: { width: '130px' } },
  },
  {
    key: 'userRank',
    label: '职务',
    type: 'DictSelect',
    property: { catalogCode: 'RT', onChange: reload, style: { width: '130px' } },
  },
  {
    key: 'relType',
    label: '关系',
    type: 'DictSelect',
    property: { catalogCode: 'relType', onChange: reload, style: { width: '130px' } },
  },
  { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
  { key: 'operation' },
];
export const reloadUserWaitItem = [
  {
    key: 'userName',
    label: '姓名',
    type: 'Input',
    property: { allowClear: true, style: { width: '130px' } },
  },
  { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
  { key: 'operation' },
];
const updateUnitUserItem = [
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
    attrs: { class: 'full-width', labelCol: { span: 4 } },
    property: { rows: 3 },
  },
];
export const addUnitUserItem = ({ disabledUser }) => [
  { key: 'unitName', label: '机构', readonly: true },
  {
    key: 'userCode',
    label: '姓名',
    type: 'UserSelect',
    validate: true,
    property: { disabledOption: disabledUser },
  },
  ...updateUnitUserItem,
];
export const setUnitUserItem = [
  { key: 'unitName', label: '机构', readonly: true },
  { key: 'userName', label: '姓名', readonly: true },
  ...updateUnitUserItem,
];
export const setSyncLDAPItem = [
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
  { key: 'extProps', label: '扩展参数', attrs: { class: 'full-width', labelCol: { span: 4 } } },
  { key: 'canLogin', label: '可用于登录', type: 'Switch' },
];
export const queryUserItem = [
  {
    key: 'userName',
    label: '姓名',
    type: 'Input',
    property: { allowClear: true, style: { width: '150px' } },
  },
  {
    key: 'loginName',
    label: '登录名',
    type: 'Input',
    property: { allowClear: true, style: { width: '150px' } },
  },
  {
    key: 'phoneNumber',
    label: '手机',
    type: 'Input',
    property: { allowClear: true, style: { width: '150px' } },
  },
  {
    key: 'emailId',
    label: '邮箱',
    type: 'Input',
    property: { allowClear: true, style: { width: '150px' } },
  },
  { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
];
export const inviteUserItem = [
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

