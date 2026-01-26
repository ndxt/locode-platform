import { checkRule } from '@/utils'

export const registerItem = [
    { key: 'userName', type: 'Input', validate: true, property: { placeholder: '姓名' } },
    {
        key: 'loginName', type: 'Input', validate: true, property: { placeholder: '登录名' },
        validate: (value, formData) => checkRule('loginName', value, '登录名'),
    },
    { key: 'loginCode', type: 'Input', validate: true, property: { placeholder: '手机号/邮箱' } },
    { key: 'verifyCode', type: 'Input', validate: true, property: { placeholder: '验证码' } },
    {
        key: 'password', type: 'InputPassword', validate: true, property: { placeholder: '密码' },
        validate: (value, formData) => checkRule('password', value, '密码'),
    },
    {
        key: 'password2', type: 'InputPassword', validate: true, property: { placeholder: '确认密码' },
        validate: (value, { password }) => {
            if (!value) return Promise.reject('确认密码不能为空')
            if (value !== password) return Promise.reject('密码不一致')
            return Promise.resolve(true)
        },
    },
    { key: 'agree', type: 'Checkbox', property: { text: '同意用户使用协议' } },
    { key: 'operation' },
]