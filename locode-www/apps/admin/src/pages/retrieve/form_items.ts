import { checkRule } from '@/utils';

export const retrieveItems = [
  { key: 'loginCode', type: 'Input', validate: true, property: { placeholder: '手机号/邮箱' } },
  { key: 'verifyCode', type: 'Input', validate: true, property: { placeholder: '验证码' } },
  {
    key: 'newPassword',
    type: 'InputPassword',
    validate: (value: unknown) => checkRule('password', value, '新密码'),
    property: { placeholder: '新密码' },
  },
  {
    key: 'password2',
    type: 'InputPassword',
    validate: (value: unknown, data: Record<string, unknown>) => {
      if (value !== data.newPassword) return Promise.reject(new Error('密码不一致'));
      return Promise.resolve(true);
    },
    property: { placeholder: '确认密码' },
  },
];
