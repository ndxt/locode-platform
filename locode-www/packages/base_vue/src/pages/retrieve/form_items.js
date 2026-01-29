import { checkRule } from '@/utils'

export const retrieveItem = [
    { key: 'loginCode', type: 'Input', validate: true, property: { placeholder: '手机号/邮箱' } },
    { key: 'verifyCode', type: 'Input', validate: true, property: { placeholder: '验证码' } },
    {
        key: 'newPassword', type: 'InputPassword', validate: true, property: { placeholder: '新密码' },
        validate: (value, formData) => checkRule('password', value, '新密码'),
    },
    {
        key: 'password2', type: 'InputPassword', validate: true, property: { placeholder: '确认密码' },
        validate: (value, { newPassword }) => {
            if (!value) return Promise.reject('确认密码不能为空')
            if (value !== newPassword) return Promise.reject('密码不一致')
            return Promise.resolve(true)
        },
    },
    { key: 'operation' },
]