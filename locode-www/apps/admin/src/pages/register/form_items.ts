import { checkRule } from '@/utils';

export const registerItems = [
  { key: 'userName', type: 'Input', validate: true, property: { placeholder: '姓名' } },
  {
    key: 'loginName',
    type: 'Input',
    validate: (value: unknown) => checkRule('loginName', value, '登录名'),
    property: { placeholder: '登录名' },
  },
  { key: 'loginCode', type: 'Input', validate: true, property: { placeholder: '手机号/邮箱' } },
  { key: 'verifyCode', type: 'Input', validate: true, property: { placeholder: '验证码' } },
  {
    key: 'password',
    type: 'InputPassword',
    validate: (value: unknown) => checkRule('password', value, '密码'),
    property: { placeholder: '密码' },
  },
  {
    key: 'password2',
    type: 'InputPassword',
    validate: (value: unknown, data: Record<string, unknown>) => {
      if (value !== data.password) return Promise.reject(new Error('密码不一致'));
      return Promise.resolve(true);
    },
    property: { placeholder: '确认密码' },
  },
  { key: 'agree', type: 'Checkbox', attrs: { valuePropName: 'checked', colon: false } },
];
