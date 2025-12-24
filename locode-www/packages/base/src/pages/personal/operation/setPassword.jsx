import { useState } from 'react'
import { message, Form, Input } from 'antd'
import zustand from '@/zustand'
import { userApi } from '@/api'
import { setSecret, checkRule } from '@/utils'
import { Icons, Modal } from '@/components'

export default () => {
    const { logout } = zustand.getState()
    const userInfo = zustand(state => state.userInfo)
    const [form] = Form.useForm()
    const [loading, setLoading] = useState(false)
    const rules = {
        password: [{ required: true, message: '请输入旧密码' }],
        newPassword: [{ required: true, validator: (rule, value) => checkRule('password', value, '新密码') }],
        password2: [{
            required: true,
            validator: (rule, value) => {
                if (!value) return Promise.reject('请输入确认密码')
                const { newPassword } = form.getFieldsValue()
                if (newPassword !== value) return Promise.reject('密码不一致')
                return Promise.resolve(true)
            },
        }],
    }
    const submit = async () => {
        await form.validateFields()
        setLoading(true)
        const { password, newPassword } = form.getFieldsValue()
        const prefix = window.$AESLogin ? 'aescbc:' : 'encode:'
        const { code } = await userApi.changePassword({
            username: userInfo.userCode,
            password: prefix + setSecret(password),
            newPassword: prefix + setSecret(newPassword),
        })
        if (code === 0) {
            message.loading('密码已变更，即将重新登录...', 3, async () => {
                logout()
            })
            return true
        }
        setLoading(false)
    }

    return (
        <Modal
            attrs={{ title: '修改密码', width: 400 }}
            props={{
                icon: <Icons.LockOutlined className="orange" />,
                tip: '修改密码',
                submit,
            }}
        >
            <Form form={form} disabled={loading} labelCol={{ span: 6 }} >
                <Form.Item label="姓名">{userInfo.userName}</Form.Item>
                <Form.Item label="登录名">{userInfo.loginName}</Form.Item>
                <Form.Item label="旧密码" name="password" rules={rules.password}>
                    <Input.Password />
                </Form.Item>
                <Form.Item label="新密码" name="newPassword" rules={rules.newPassword}>
                    <Input.Password />
                </Form.Item>
                <Form.Item label="确认密码" name="password2" rules={rules.password2}>
                    <Input.Password />
                </Form.Item>
            </Form>
        </Modal>
    )
}