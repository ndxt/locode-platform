import { useState } from 'react'
import { message, Form, Input, Radio } from 'antd'
import zustand from '@/zustand'
import { userApi } from '@/api'
import { checkRule } from '@/utils'
import { Icons, Modal, SendVerify } from '@/components'

export default ({
    ok = () => null,
}) => {
    const userInfo = zustand(state => state.userInfo)
    const [form] = Form.useForm()
    const sendValue = Form.useWatch(({ verifyChannel }) => verifyChannel, form)
    const [loading, setLoading] = useState(false)
    const rules = {
        loginName: [{ required: true, validator: async (rule, value) => checkRule('loginName', value, '新登录名') }],
        verifyChannel: [{ required: true, message: '请选择发送方式' }],
        verifyCode: [{ required: true, message: '请输入验证码' }],
    }
    const submit = async () => {
        await form.validateFields()
        setLoading(true)
        const { loginName, verifyChannel, verifyCode } = form.getFieldsValue()
        const { code } = await userApi.changeLoginName({
            userCode: userInfo.userCode,
            loginName,
            verifyChannel,
            verifyCode,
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
            attrs={{ title: '修改登录名', width: 400 }}
            props={{
                icon: <Icons.EditOutlined className="blue" />,
                tip: '修改',
                submit,
            }}
        >
            <Form form={form} disabled={loading} labelCol={{ span: 6 }} >
                <Form.Item label="姓名">{userInfo.userName}</Form.Item>
                <Form.Item label="原登录名">{userInfo.loginName}</Form.Item>
                <Form.Item label="新登录名" name="loginName" rules={rules.loginName}>
                    <Input />
                </Form.Item>
                <Form.Item label="发送方式" name="verifyChannel" rules={rules.verifyChannel}>
                    <Radio.Group options={[{ value: 'P', label: '手机' }, { value: 'E', label: '邮箱' }]} />
                </Form.Item>
                <Form.Item label="验证码" name="verifyCode" rules={rules.verifyCode}>
                    <Input suffix={
                        <SendVerify verifyType="V" sendValue={sendValue} checkValue={async () => form.validateFields(['verifyChannel'])} />
                    } />
                </Form.Item>
            </Form>
        </Modal>
    )
}