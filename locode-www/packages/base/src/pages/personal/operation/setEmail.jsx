import { useState } from 'react'
import { message, Form, Input } from 'antd'
import zustand from '@/zustand'
import { userApi } from '@/api'
import { checkRule } from '@/utils'
import { Icons, Modal, SendVerify } from '@/components'

export default ({
    ok = () => null,
}) => {
    const userInfo = zustand(state => state.userInfo)
    const [form] = Form.useForm()
    const sendValue = Form.useWatch(({ emailId }) => emailId, form)
    const [loading, setLoading] = useState(false)
    const rules = {
        emailId: [{ required: true, validator: (rule, value) => checkRule('email', value, '新邮箱') }],
        verifyCode: [{ required: true, message: '请输入验证码' }],
    }
    const submit = async () => {
        await form.validateFields()
        setLoading(true)
        const { emailId, verifyCode } = form.getFieldsValue()
        const { code } = await userApi.changeEmail({
            userCode: userInfo.userCode,
            emailId,
            verifyCode,
            verifyChannel: 'E',
        })
        if (code === 0) {
            message.success('修改成功')
            ok()
            return true
        }
        setLoading(false)
    }

    return (
        <Modal
            attrs={{ title: '修改邮箱', width: 400 }}
            props={{
                icon: <Icons.EditOutlined className="blue" />,
                tip: '修改',
                submit,
            }}
        >
            <Form form={form} disabled={loading} labelCol={{ span: 5 }} >
                <Form.Item label="姓名">{userInfo.userName}</Form.Item>
                <Form.Item label="登录名">{userInfo.loginName}</Form.Item>
                <Form.Item label="原邮箱">{userInfo?.emailId ?? '暂无'}</Form.Item>
                <Form.Item label="新邮箱" name="emailId" rules={rules.emailId}>
                    <Input />
                </Form.Item>
                <Form.Item label="验证码" name="verifyCode" rules={rules.verifyCode}>
                    <Input suffix={
                        <SendVerify verifyType="C" sendValue={sendValue} checkValue={async () => form.validateFields(['emailId'])} />
                    } />
                </Form.Item>
            </Form>
        </Modal>
    )
}