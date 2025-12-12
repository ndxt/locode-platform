import './style.less'
import { useRef, useState, useMemo, useEffect } from 'react'
import { message, Form, Space, Input, Button } from 'antd'
import zustand from '@/zustand'
import { authApi } from '@/api'
import { Icons, Modal, Captcha } from '@/components'

export default ({
    props: {
        sendValue,
        verifyType,
        checkValue = async () => null,
    } = {},
}) => {
    const { user: { userInfo: { userCode } } } = zustand.getState()
    const ModalRef = useRef(null)
    const CaptchaRef = useRef(null)
    const [form] = Form.useForm()
    const title = useMemo(() => {
        switch (sendValue) {
            case 'P':
                return '手机'
            case 'E':
                return '邮箱'
            default:
                return sendValue
        }
    }, [sendValue])
    const [loading, setLoading] = useState(false)
    const [text, setText] = useState('获取验证码')
    const before = async () => {
        if (loading || !await checkValue()) return
        return true
    }
    const rules = {
        captchaCode: [{ required: true, message: '请输入校验码' }],
    }
    let interval, time = 60
    const send = async () => {
        await form.validateFields()
        setLoading(true)
        const { captchaCode } = form.getFieldsValue()
        const params = {
            userCode,
            captchaCode,
            verifyType,
            verifyChannel: sendValue,
        }
        if (!['P', 'E'].includes(sendValue)) {
            if (sendValue.indexOf('@') !== -1) {
                params.verifyChannel = 'E'
                params.emailNo = sendValue
            } else {
                params.verifyChannel = 'P'
                params.phoneNumber = sendValue
            }
        }
        const res = await authApi.sendVerify(params)
        if (res.data.code === 0) {
            setText('已发送 60')
            interval = setInterval(() => {
                time--
                setText(`已发送 ${time}`)
                if (time === 0) {
                    time = 60
                    setText('获取验证码')
                    setLoading(false)
                    clearInterval(interval)
                }
            }, 1000)
            message.success('发送成功')
        } else {
            form.resetFields()
            CaptchaRef.current.getCaptcha()
            setLoading(false)
        }
    }

    useEffect(() => {
        return () => clearInterval(interval)
    }, [])

    return (
        <Modal
            ref={ModalRef}
            attrs={{ title: `发送验证码 - ${title}`, width: 300, footer: null }}
            props={{
                icon: (
                    <span className={`send${loading ? ' loading' : ''}`}>
                        {loading && <Icons.LoadingOutlined />}{text}
                    </span>
                ),
                before,
            }}>
            <Form form={form} disabled={loading}>
                <Form.Item name="captchaCode" rules={rules.captchaCode}>
                    <Space.Compact>
                        <Input suffix={<Captcha ref={CaptchaRef} />} placeholder="验证码" />
                        <Button type="primary" onClick={send}>发送</Button>
                    </Space.Compact>
                </Form.Item>
            </Form>
        </Modal>
    )
}