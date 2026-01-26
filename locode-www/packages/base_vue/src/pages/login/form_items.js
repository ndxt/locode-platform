export const loginItem = ({ loading, onChangeName }) => [
    { key: 'username', type: 'Input', validate: true, property: { placeholder: '登录名/手机号/邮箱', onChange: onChangeName } },
    { key: 'password', type: 'InputPassword', validate: true, property: { placeholder: '密码' } },
    { key: 'checkCode', type: 'Input', validate: true, property: { placeholder: '验证码' } },
    { key: 'autoLogin', type: 'Checkbox', property: { text: '记住我' } },
    { key: 'button', type: 'Button', property: { loading, block: true, type: 'primary', htmlType: 'submit', text: '登录' } },
    { key: 'operation' },
]