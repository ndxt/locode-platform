import { useState } from 'react'
import { message, Button, Form, Input, Radio, DatePicker } from 'antd'
import dayjs from 'dayjs'
import zustand from '@/zustand'
import { userApi } from '@/api'
import { Modal, Upload } from '@/components'

export default ({
    ok = () => null,
}) => {
    const userInfo = zustand(state => state.userInfo)
    const [form] = Form.useForm()
    const [loading, setLoading] = useState(false)
    const rules = {
        userName: [{ required: true, message: '请输入姓名' }],
    }
    const after = async read => {
        setLoading(false)
        read()
        setTimeout(() => {
            form.setFieldsValue(Object.assign({}, userInfo, { userBirthday: dayjs(userInfo.userBirthday) }))
        }, 0)
    }
    const submit = async () => {
        await form.validateFields()
        setLoading(true)
        const params = form.getFieldsValue()
        const { code } = await userApi.updateSelf({
            ...params,
            userBirthday: dayjs(params.userBirthday).format('YYYY-MM-DD'),
        })
        if (code === 0) {
            message.success('保存成功')
            ok()
            return true
        }
        setLoading(false)
    }

    return (
        <Modal
            attrs={{ title: '修改信息' }}
            props={{
                icon: <Button size="small" variant="filled" color="blue">修改信息</Button>,
                after,
                submit,
            }}
        >
            <Form form={form} disabled={loading} className="inline_form" labelCol={{ span: 6 }} >
                <Form.Item label="登录名">{userInfo.loginName}</Form.Item>
                <Form.Item label="姓名" name="userName" rules={rules.userName}>
                    <Input />
                </Form.Item>
                <Form.Item label="性别" name="userSex">
                    <Radio.Group options={[{ value: 'M', label: '男' }, { value: 'W', label: '女' }]} />
                </Form.Item>
                <Form.Item label="生日" name="userBirthday">
                    <DatePicker format="YYYY-MM-DD" disabledDate={v => v && v >= dayjs().endOf('day')} />
                </Form.Item>
                <Form.Item label="描述" name="userDesc" labelCol={{ span: 3 }} style={{ flex: '100%' }}>
                    <Input.TextArea rows={3} />
                </Form.Item>
                <Form.Item label="头像" name="avatarImage" labelCol={{ span: 3 }} style={{ flex: '100%' }}>
                    <Upload osId="locode" path="avatar" listType="picture-circle" ok={fileId => form.setFieldValue('avatarImage', fileId)} />
                </Form.Item>
            </Form>
        </Modal>
    )
}