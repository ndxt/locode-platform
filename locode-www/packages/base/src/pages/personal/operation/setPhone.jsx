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
    const sendValue = Form.useWatch(({ phoneNumber }) => phoneNumber, form)
    const [loading, setLoading] = useState(false)
    const rules = {
        phoneNumber: [{ required: true, validator: (rule, value) => checkRule('phone', value, '新手机号') }],
        verifyCode: [{ required: true, message: '请输入验证码' }],
    }
    const submit = async () => {
        await form.validateFields()
        setLoading(true)
        const { phoneNumber, verifyCode } = form.getFieldsValue()
        const { code } = await userApi.changePhone({
            userCode: userInfo.userCode,
            phoneNumber,
            verifyCode,
            verifyChannel: 'P',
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
            attrs={{ title: '修改手机号', width: 400 }}
            props={{
                icon: <Icons.EditOutlined className="blue" />,
                tip: '修改',
                submit,
            }}
        >
            <Form form={form} disabled={loading} labelCol={{ span: 6 }} >
                <Form.Item label="姓名">{userInfo.userName}</Form.Item>
                <Form.Item label="登录名">{userInfo.loginName}</Form.Item>
                <Form.Item label="原手机号">{userInfo?.phoneNumber ?? '暂无'}</Form.Item>
                <Form.Item label="新手机号" name="phoneNumber" rules={rules.phoneNumber}>
                    <Input />
                </Form.Item>
                <Form.Item label="验证码" name="verifyCode" rules={rules.verifyCode}>
                    <Input suffix={
                        <SendVerify verifyType="C" sendValue={sendValue} checkValue={async () => form.validateFields(['phoneNumber'])} />
                    } />
                </Form.Item>
            </Form>
        </Modal>
    )
}