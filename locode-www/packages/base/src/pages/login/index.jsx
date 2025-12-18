import '../style.less'
import './style.less'
import { useRef, useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Spin, Form, Input, Checkbox, Button } from 'antd'
import { authApi } from '@/api'
import { getCache, setCache, delCache, getSecret, setSecret } from '@/utils'
import { Captcha } from '@/components'
import ChoiceTenant from './operation/choiceTenant'

export default () => {
    const navigate = useNavigate()
    const CaptchaRef = useRef(null)
    const TenantRef = useRef(null)
    const [form] = Form.useForm()
    const [loading, setLoading] = useState(false)
    const [userInfo, setUserInfo] = useState({})
    const onChangeName = () => {
        const { username } = form.getFieldsValue()
        form.setFieldValue('password', '')
        form.setFieldValue('autoLogin', false)
        const user = getCache('saveMe_lc')
        if (user && user[username]) {
            form.setFieldValue('password', getSecret(user[username]?.pwd))
            form.setFieldValue('autoLogin', true)
        }
    }
    const rules = {
        username: [{ required: true, message: '请输入登录名/手机号/邮箱' }],
        password: [{ required: true, message: '请输入密码' }],
        checkCode: [{ required: true, message: '请输入验证码' }],
    }
    const ok = async () => {
        setLoading(true)
        const { username, password, checkCode, autoLogin, inner } = form.getFieldsValue()
        const prefix = window.$AESLogin ? 'aescbc:' : 'encode:'
        const { data: { code, data } } = await authApi.login({
            username: prefix + setSecret(username),
            password: prefix + setSecret(password),
            checkCode,
            autoLogin,
            // loginSource: 'web'
        })
        if (code === 0) {
            // if (!data?.topUnit) {
            //     setUserInfo(data)
            //     TenantRef.current.open()
            //     setLoading(false)
            //     return
            // }
            saveMe()
            go()
        } else {
            form.setFieldValue('checkCode', '')
            CaptchaRef.current.getCaptcha()
        }
        setLoading(false)
    }
    const saveMe = async () => {
        const { autoLogin, username, password } = form.getFieldsValue()
        if (autoLogin) {
            const { data: { code, data } } = await authApi.loginInfo()
            if (code === 0) {
                setCache('saveMe_lc', {
                    [username]: {
                        ...data,
                        pwd: setSecret(password),
                    },
                })
            }
        } else {
            delCache('saveMe_lc', username)
        }
    }
    const go = () => {
        // window.$TioIm && await loginTio()
        const route = localStorage.getItem('lastRoute_lc')
        if (route) {
            const { pathname } = JSON.parse(route)
            navigate(pathname)
        } else {
            navigate('/application')
        }
    }

    useEffect(() => {
        setTimeout(() => document.getElementById('username')?.focus(), 300)
    }, [])

    return (
        <div className="auth_bg">
            <Form form={form} className="login" disabled={loading} onFinish={ok}>
                <Form.Item name="username" rules={rules.username}>
                    <Input placeholder="登录名/手机号/邮箱" onChange={onChangeName} />
                </Form.Item>
                <Form.Item name="password" rules={rules.password}>
                    <Input.Password placeholder="密码" />
                </Form.Item>
                <Form.Item name="checkCode" rules={rules.checkCode}>
                    <Input suffix={<Captcha ref={CaptchaRef} />} placeholder="验证码" />
                </Form.Item>
                <div className="checkbox">
                    <Form.Item noStyle name="inner" valuePropName="checked">
                        <Checkbox>内部账号登录</Checkbox>
                    </Form.Item>
                    <Form.Item noStyle name="autoLogin" valuePropName="checked">
                        <Checkbox>记住我</Checkbox>
                    </Form.Item>
                </div>
                <Form.Item>
                    <Button block type="primary" htmlType="submit">登录</Button>
                </Form.Item>
                <div className="other">
                    <a onClick={() => navigate('/retrieve', { state: { timestamp: Date.now() } })}>忘记密码？</a>
                    <a onClick={() => navigate('/register')}>注册账号</a>
                </div>
                {loading && <Spin />}
            </Form>
            <ChoiceTenant ref={TenantRef} props={{ userInfo, ok: go }} />
        </div>
    )
}