import { useState } from 'react'
import { Form, Input, Radio, DatePicker } from 'antd'
import dayjs from 'dayjs'
import zustand from '@/zustand'
import { userApi } from '@/api'
import { Icons, Modal, Upload } from '@/components'

export default ({
    ok = () => null,
}) => {
    const userInfo = zustand(state => state.userInfo)
    const [form] = Form.useForm()
    const [loading, setLoading] = useState(false)
    const rules = {
        userName: [{ required: true, message: '请输入姓名' }],
    }
    // const after = async () => {
    // data.value = Object.assign({}, user.value)
    // }
    const submit = async () => {
        await form.validateFields()
        setLoading(true)
        const { topUnit } = form.getFieldsValue()
        const { code } = await userApi.updateSelf({
            ...userInfo,
            topUnit,
        })
        if (code === 0) {
            ok()
            return true
        }
        setLoading(false)
    }

    return (
        <Modal
            attrs={{ title: '修改信息' }}
            props={{
                icon: <Icons.EditOutlined className="blue" />,
                tip: '修改信息',
                submit,
            }}
        >
            <Form form={form} disabled={loading} className="inline_form" labelCol={{ span: 6 }} >
                <Form.Item label="登录名">{userInfo.loginName}</Form.Item>
                <Form.Item label="姓名" name="userName" rules={rules.userName}>
                    <Input />
                </Form.Item>
                <Form.Item label="性别" name="userSex">
                    <Radio.Group options={[{ value: 1, label: '男' }, { value: 0, label: '女' }]} />
                </Form.Item>
                <Form.Item label="生日" name="userBirthday">
                    <DatePicker disabledDate={v => v && v >= dayjs().endOf('day')} />
                </Form.Item>
                <Form.Item label="描述" name="userDesc" labelCol={{ span: 3 }} style={{ flex: '100%' }}>
                    <Input.TextArea rows={3} />
                </Form.Item>
                <Form.Item label="头像" name="userDesc" labelCol={{ span: 3 }} style={{ flex: '100%' }}>
                    <Upload listType="picture-circle" />
                </Form.Item>
            </Form>
        </Modal>
    )
}