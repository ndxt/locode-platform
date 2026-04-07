import { checkRule } from '@/utils';

export const loginItem = ({ loading, onChangeName }) => [
  { key: 'loginTabs', type: 'Input', readonly: true },
  {
    key: 'username',
    type: 'Input',
    validate: true,
    property: { placeholder: '登录名/手机号/邮箱', onChange: onChangeName },
  },
  { key: 'password', type: 'InputPassword', validate: true, property: { placeholder: '密码' } },
  { key: 'checkCode', type: 'Input', validate: true, property: { placeholder: '验证码' } },
  { key: 'autoLogin', type: 'Checkbox', property: { text: '记住我' } },
  {
    key: 'button',
    type: 'Button',
    property: { loading, block: true, type: 'primary', htmlType: 'submit', text: '登录' },
  },
  { key: 'operation' },
];
export const enterpriseLoginItem = ({ loading, onChangeName }) => [
  { key: 'loginTabs', type: 'Input', readonly: true },
  {
    key: 'directoryId',
    type: 'Select',
    validate: true,
    property: { placeholder: '企业用户目录', options: [], onChange: onChangeName },
  },
  {
    key: 'username',
    type: 'Input',
    validate: true,
    property: { placeholder: '登录名/手机号/邮箱', onChange: onChangeName },
  },
  { key: 'password', type: 'InputPassword', validate: true, property: { placeholder: '密码' } },
  { key: 'checkCode', type: 'Input', validate: true, property: { placeholder: '验证码' } },
  { key: 'autoLogin', type: 'Checkbox', property: { text: '记住我' } },
  {
    key: 'button',
    type: 'Button',
    property: { loading, block: true, type: 'primary', htmlType: 'submit', text: '登录' },
  },
  { key: 'operation' },
];
export const setPasswordItem = [
  { key: 'username', label: '登录名', readonly: true },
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
      if (!value) return Promise.reject('确认密码不能为空');
      if (value !== newPassword) return Promise.reject('密码不一致');
      return Promise.resolve(true);
    },
  },
];
