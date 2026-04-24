import { checkRule } from '@/utils';
import type { EnterpriseLoginItemsArgs, FormItemConfig, LoginItemsArgs } from './types';

function buildCommonItems({
  loading,
  onChangeName,
  captchaNode,
}: LoginItemsArgs): FormItemConfig[] {
  return [
    {
      key: 'username',
      type: 'Input',
      validate: true,
      property: { placeholder: '登录名/手机号/邮箱', onChange: onChangeName },
    },
    {
      key: 'password',
      type: 'InputPassword',
      validate: true,
      property: { placeholder: '密码' },
    },
    {
      key: 'checkCode',
      type: 'Input',
      validate: true,
      property: { placeholder: '验证码', suffix: captchaNode },
    },
    {
      key: 'autoLogin',
      type: 'Checkbox',
      property: { text: '记住我' },
    },
    {
      key: 'submit',
      type: 'Button',
      property: { type: 'primary', htmlType: 'submit', block: true, loading, text: '登录' },
    },
  ];
}

export function loginItems(args: LoginItemsArgs): FormItemConfig[] {
  return buildCommonItems(args);
}

export function enterpriseLoginItems(args: EnterpriseLoginItemsArgs): FormItemConfig[] {
  return [
    {
      key: 'directoryId',
      type: 'Select',
      validate: true,
      property: { options: args.directoryOptions, placeholder: '企业用户目录' },
    },
    ...buildCommonItems(args),
  ];
}

export const setPasswordItems: FormItemConfig[] = [
  { key: 'username', label: '登录名', readonly: true },
  { key: 'password', label: '旧密码', type: 'InputPassword', validate: true },
  {
    key: 'newPassword',
    label: '新密码',
    type: 'InputPassword',
    validate: (value: unknown) => checkRule('password', value, '新密码'),
  },
  {
    key: 'password2',
    label: '确认密码',
    type: 'InputPassword',
    validate: (value: unknown, formData: Record<string, unknown>) => {
      if (!value) return '确认密码不能为空';
      if (value !== formData.newPassword) return '密码不一致';
      return true;
    },
  },
];
