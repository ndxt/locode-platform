import '../style.less'
import './style.less'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { message, Spin, Form, Input, Checkbox, Button } from 'antd'
import { userApi } from '@/api'
import { setSecret, checkRule } from '@/utils'
import { SendVerify } from '@/components'

export default () => {
    const navigate = useNavigate()
    const [form] = Form.useForm()
    const sendValue = Form.useWatch(({ loginCode }) => loginCode, form)
    const agreeValue = Form.useWatch(({ agree }) => agree, form)
    const [loading, setLoading] = useState(false)
    const rules = {
        userName: [{ required: true, message: '请输入姓名' }],
        loginName: [{ required: true, validator: async (rule, value) => checkRule('loginName', value) }],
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
        const { userName, loginName, loginCode, verifyCode, password } = form.getFieldsValue()
        const prefix = window.$AESLogin ? 'aescbc:' : 'encode:'
        const params = {
            userName,
            loginName,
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
        const res = await userApi.register(params)
        if (res.data.code === 0) {
            message.success('注册成功')
            back()
        }
        setLoading(false)
    }
    const open = () => {
        window.open('https://cloud.centit.com/locode/api/fileserver/fileserver/download/preview/dd16b35cfc7a406dbae1b842b27fa865?closeAuth=true')
    }
    const back = () => navigate('/')

    return (
        <div className="auth_bg">
            <div className="auth_form register">
                <Form form={form} disabled={loading} onFinish={ok}>
                    <Form.Item name="userName" rules={rules.userName}>
                        <Input placeholder="姓名" />
                    </Form.Item>
                    <Form.Item name="loginName" rules={rules.loginName}>
                        <Input placeholder="登录名" />
                    </Form.Item>
                    <Form.Item name="loginCode" rules={rules.loginCode}>
                        <Input placeholder="手机号/邮箱" />
                    </Form.Item>
                    <Form.Item name="verifyCode" rules={rules.verifyCode}>
                        <Input suffix={
                            <SendVerify props={{
                                sendValue,
                                verifyType: 'R',
                                checkValue: async () => form.validateFields(['loginCode']),
                            }} />
                        } placeholder="验证码" />
                    </Form.Item>
                    <Form.Item name="password" rules={rules.password}>
                        <Input.Password placeholder="密码" />
                    </Form.Item>
                    <Form.Item name="password2" rules={rules.password2}>
                        <Input.Password placeholder="确认密码" />
                    </Form.Item>
                    <Form.Item name="agree" valuePropName="checked">
                        <Checkbox>
                            <a href="javascript:void(0)" onClick={open} style={{ textDecoration: 'underline' }}>同意用户使用协议</a>
                        </Checkbox>
                    </Form.Item>
                    <div className="other">
                        <Button type="primary" htmlType="submit" disabled={!agreeValue}>确定</Button>
                        <Button onClick={back}>返回</Button>
                    </div>
                </Form>
                {loading && <Spin />}
            </div >
        </div >
    )
}