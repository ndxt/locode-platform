import { checkRule } from '@/utils';
import type { FormItemConfig } from '@/components/types';
import type { SetInfoItemsOptions } from './types';

export function setInfoItems({ disabledDate }: SetInfoItemsOptions) {
  return [
    { key: 'loginName', label: '登录名', readonly: true },
    { key: 'userName', label: '姓名', type: 'Input', validate: true },
    {
      key: 'userSex',
      label: '性别',
      type: 'RadioGroup',
      property: {
        options: [
          { label: '男', value: 'M' },
          { label: '女', value: 'W' },
        ],
      },
    },
    {
      key: 'userBirthday',
      label: '生日',
      type: 'DatePicker',
      property: { format: 'YYYY-MM-DD', disabledDate },
    },
    {
      key: 'userDesc',
      label: '描述',
      type: 'Textarea',
      attrs: { className: 'full-width', labelCol: { span: 3 } },
      property: { rows: 3 },
    },
  ] as FormItemConfig[];
}

export const setPasswordItems: FormItemConfig[] = [
  { key: 'userName', label: '姓名', readonly: true },
  { key: 'loginName', label: '登录名', readonly: true },
  { key: 'password', label: '旧密码', type: 'InputPassword', validate: true },
  {
    key: 'newPassword',
    label: '新密码',
    type: 'InputPassword',
    validate: (value) => checkRule('password', value, '新密码'),
  },
  {
    key: 'password2',
    label: '确认密码',
    type: 'InputPassword',
    validate: (value, { newPassword }) => {
      if (!value) return Promise.reject(new Error('确认密码不能为空'));
      if (value !== newPassword) return Promise.reject(new Error('密码不一致'));
      return Promise.resolve(true);
    },
  },
];

export const setLoginNameItems: FormItemConfig[] = [
  { key: 'userName', label: '姓名', readonly: true },
  { key: 'oldLoginName', label: '原登录名', readonly: true },
  {
    key: 'loginName',
    label: '新登录名',
    type: 'Input',
    validate: (value) => checkRule('loginName', value, '新登录名'),
  },
  {
    key: 'verifyChannel',
    label: '发送方式',
    type: 'RadioGroup',
    validate: true,
    property: {
      options: [
        { label: '手机', value: 'P' },
        { label: '邮箱', value: 'E' },
      ],
    },
  },
  { key: 'verifyCode', label: '验证码', type: 'Input' },
];

export const setPhoneItems: FormItemConfig[] = [
  { key: 'userName', label: '姓名', readonly: true },
  { key: 'loginName', label: '登录名', readonly: true },
  { key: 'oldPhone', label: '原手机号', readonly: true },
  {
    key: 'phoneNumber',
    label: '新手机号',
    type: 'Input',
    validate: (value) => checkRule('phone', value, '新手机号'),
  },
  { key: 'verifyCode', label: '验证码', type: 'Input' },
];

export const setEmailItems: FormItemConfig[] = [
  { key: 'userName', label: '姓名', readonly: true },
  { key: 'loginName', label: '登录名', readonly: true },
  { key: 'oldEmail', label: '原邮箱', readonly: true },
  {
    key: 'emailId',
    label: '新邮箱',
    type: 'Input',
    validate: (value) => checkRule('email', value, '新邮箱'),
  },
  { key: 'verifyCode', label: '验证码', type: 'Input' },
];

export const reloadJoinTenantItems: FormItemConfig[] = [
  {
    key: 'tenantName',
    label: '租户名称',
    type: 'Input',
    property: { allowClear: true, style: { width: 180 } },
  },
  { key: 'button', type: 'Button', property: { className: 'blue', htmlType: 'submit' } },
];
