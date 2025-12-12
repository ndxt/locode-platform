import '../style.less'
import './style.less'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { message, Spin, Form, Input, Button } from 'antd'
import { userApi } from '@/api'
import { setSecret, checkRule } from '@/utils'
import { SendVerify } from '@/components'

export default () => {
    const navigate = useNavigate()
    const [form] = Form.useForm()
    const sendValue = Form.useWatch(({ loginCode }) => loginCode, form)
    const [loading, setLoading] = useState(false)
    const rules = {
        loginCode: [{ required: true, message: '请输入手机号/邮箱' }],
        verifyCode: [{ required: true, message: '请输入验证码' }],
        password: [{ required: true, validator: (rule, value) => checkRule('password', value) }],
        password2: [{
            required: true,
            validator: (rule, value) => {
                if (!value) return Promise.reject('请输入确认密码')
                const { password } = form.getFieldsValue()
                if (password !== value) return Promise.reject('密码不一致')
                return Promise.resolve(true)
            },
        }],
    }
    const ok = async () => {
        setLoading(true)
        const { loginCode, verifyCode, password } = form.getFieldsValue()
        const prefix = window.$AESLogin ? 'aescbc:' : 'encode:'
        const params = {
            userCode: loginCode,
            verifyCode,
            password: prefix + setSecret(password),
        }
        if (loginCode.indexOf('@') !== -1) {
            params.verifyChannel = 'E'
            params.emailNo = loginCode
        } else {
            params.verifyChannel = 'P'
            params.phoneNumber = loginCode
        }
        const res = await userApi.resetPassword(params)
        if (res.data.code === 0) {
            message.success('密码已重置')
            back()
        }
        setLoading(false)
    }
    const back = () => navigate('/')

    return (
        <div className="auth_bg">
            <div className="auth_form retrieve">
                <Form form={form} disabled={loading} onFinish={ok}>
                    <Form.Item name="loginCode" rules={rules.loginCode}>
                        <Input placeholder="手机号/邮箱" />
                    </Form.Item>
                    <Form.Item name="verifyCode" rules={rules.verifyCode}>
                        <Input suffix={
                            <SendVerify props={{
                                sendValue,
                                verifyType: 'F',
                                checkValue: async () => form.validateFields(['loginCode']),
                            }} />
                        } placeholder="验证码" />
                    </Form.Item>
                    <Form.Item name="password" rules={rules.password}>
                        <Input.Password placeholder="新密码" />
                    </Form.Item>
                    <Form.Item name="password2" rules={rules.password2}>
                        <Input.Password placeholder="确认密码" />
                    </Form.Item>
                    <div className="other">
                        <Button type="primary" htmlType="submit">确定</Button>
                        <Button onClick={back}>返回</Button>
                    </div>
                </Form>
                {loading && <Spin />}
            </div>
        </div>
    )
}