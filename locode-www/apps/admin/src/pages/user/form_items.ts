import { checkRule } from '@/utils';
import type { FormItemConfig } from '@/components/types';

export const reloadUserItems = ({
  reloadLeft,
  banCheckbox,
}: {
  reloadLeft: () => void;
  banCheckbox?: boolean;
}): FormItemConfig[] => [
  {
    key: 'userName',
    label: '姓名',
    type: 'Input',
    property: { allowClear: true, style: { width: 130 } },
  },
  {
    key: 'phoneNumber',
    label: '手机',
    type: 'Input',
    property: { allowClear: true, style: { width: 130 } },
  },
  {
    key: 'unitCode',
    label: '部门',
    type: 'Input',
    property: { allowClear: true, style: { width: 130 }, onPressEnter: reloadLeft },
  },
  {
    key: 'userStation',
    label: '岗位',
    type: 'Input',
    property: { allowClear: true, style: { width: 130 }, onPressEnter: reloadLeft },
  },
  {
    key: 'userRank',
    label: '职务',
    type: 'Input',
    property: { allowClear: true, style: { width: 130 }, onPressEnter: reloadLeft },
  },
  {
    key: 'userTag',
    label: '标签',
    type: 'Input',
    property: { allowClear: true, style: { width: 130 } },
  },
  {
    key: 'subUnit',
    label: '',
    type: 'Checkbox',
    property: { disabled: banCheckbox, children: '包含下级部门', onChange: reloadLeft },
  },
  { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
];

const updateUserItems: FormItemConfig[] = [
  { key: 'jobNumber', label: '工号', type: 'Input' },
  { key: 'phoneNumber', label: '手机', type: 'Input' },
  { key: 'emailId', label: '邮箱', type: 'Input' },
  { key: 'userOrder', label: '排序', type: 'InputNumber' },
  { key: 'userTag', label: '标签', type: 'Input' },
];

const userUnitDictItems: FormItemConfig[] = [
  { key: 'userStation', label: '岗位', type: 'Input', validate: true },
  { key: 'userRank', label: '职务', type: 'Input', validate: true },
  { key: 'postRank', label: '职级', type: 'Input', validate: true },
  { key: 'relType', label: '关系', type: 'Input', validate: true },
];

export const addUserItems: FormItemConfig[] = [
  {
    key: 'loginName',
    label: '登录名',
    type: 'Input',
    validate: (value) => checkRule('loginName', value, '登录名'),
  },
  { key: 'userName', label: '姓名', type: 'Input', validate: true },
  { key: 'unitCode', label: '主机构', type: 'Input', validate: true },
  ...userUnitDictItems,
  ...updateUserItems,
  { key: 'newPassword', label: '密码', validate: true },
  {
    key: 'userStatus',
    label: '启用',
    type: 'Switch',
    property: { checkedValue: 'T', unCheckedValue: 'F' },
  },
];

export const setUserItems: FormItemConfig[] = [
  { key: 'userCode', label: '用户ID', readonly: true },
  { key: 'loginName', label: '登录名', readonly: true },
  { key: 'userName', label: '姓名', type: 'Input', validate: true },
  ...updateUserItems,
  {
    key: 'userStatus',
    label: '启用',
    type: 'Switch',
    property: { checkedValue: 'T', unCheckedValue: 'F' },
  },
];

export const setPasswordItems: FormItemConfig[] = [
  { key: 'userName', label: '姓名', readonly: true },
  { key: 'loginName', label: '登录名', readonly: true },
  { key: 'newPassword', label: '新密码', validate: true },
];

export const acceptUserItems: FormItemConfig[] = [
  { key: 'userName', label: '姓名', readonly: true },
  {
    key: 'isAccept',
    label: '回复',
    type: 'RadioGroup',
    validate: true,
    property: {
      options: [
        { label: '同意', value: true },
        { label: '拒绝', value: false },
      ],
    },
  },
  { key: 'unitCode', label: '部门', type: 'Input', validate: true },
  { key: 'userStation', label: '岗位', type: 'Input', validate: true },
  { key: 'userRank', label: '职务', type: 'Input', validate: true },
];

export const rejectUserItems: FormItemConfig[] = [
  { key: 'userName', label: '姓名', readonly: true },
  {
    key: 'isAccept',
    label: '回复',
    type: 'RadioGroup',
    validate: true,
    property: {
      options: [
        { label: '同意', value: true },
        { label: '拒绝', value: false },
      ],
    },
  },
  { key: 'approveRemark', label: '理由', type: 'Textarea', validate: true, property: { rows: 3 } },
];

export const setUserRoleItems: FormItemConfig[] = [
  { key: 'userName', label: '姓名', readonly: true },
  { key: 'roleCode', label: '角色名称', type: 'Input', validate: true },
  {
    key: 'date',
    label: '生效日期',
    type: 'RangePicker',
    validate: true,
    property: { format: 'YYYY-MM-DD' },
  },
  { key: 'changeDesc', label: '描述', type: 'Textarea', property: { rows: 3 } },
];

const updateUserUnitItems: FormItemConfig[] = [
  ...userUnitDictItems,
  { key: 'userOrder', label: '排序', type: 'InputNumber', property: { min: 1 } },
  {
    key: 'rankMemo',
    label: '描述',
    type: 'Textarea',
    attrs: { className: 'full-width', labelCol: { span: 4 } },
    property: { rows: 3 },
  },
];

export const addUserUnitItems = (disabledOption: string[] = []): FormItemConfig[] => [
  { key: 'userName', label: '姓名', readonly: true },
  {
    key: 'unitCode',
    label: '机构',
    type: 'Input',
    validate: (value) => {
      const text = String(value ?? '').trim();
      if (!text) return Promise.reject(new Error('机构不能为空'));
      if (disabledOption.includes(text)) return Promise.reject(new Error('用户已属于该机构'));
      return Promise.resolve(true);
    },
  },
  ...updateUserUnitItems,
];

export const setUserUnitItems: FormItemConfig[] = [
  { key: 'userName', label: '姓名', readonly: true },
  { key: 'unitName', label: '机构', readonly: true },
  ...updateUserUnitItems,
];
