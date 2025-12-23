import { useRef, useState, useImperativeHandle } from 'react'
import { Form, Radio } from 'antd'
import { userApi } from '@/api'
import { Icons, Modal } from '@/components'

export default ({
    ref,
    userInfo,
    ok = () => null,
}) => {
    const ModalRef = useRef(null)
    const [form] = Form.useForm()
    const [loading, setLoading] = useState(false)
    const [tenantOptions, setTenantOptions] = useState([])
    const rules = {
        topUnit: [{ required: true, message: '请选择租户' }],
    }
    const before = async () => {
        // if (!userInfo || !userInfo?.topUnit) return
        // const { code, data } = await userApi.listTenant()
        // if (code === 0 && data.length) {
        //     setTenantOptions(data)
            return true
        // }
        // return
    }
    const submit = async () => {
        await form.validateFields()
        setLoading(true)
        const { topUnit } = form.getFieldsValue()
        const { code } = await userApi.setTenantUser({
            ...userInfo,
            topUnit,
        })
        if (code === 0) {
            ok()
            return true
        }
        setLoading(false)
    }

    useImperativeHandle(ref, () => {
        return ModalRef.current
    })

    return (
        <Modal
            attrs={{ title: '修改信息', }}
            props={{ ref: ModalRef, icon: <Icons.EditOutlined className="blue" />, before, submit }}
        >
            <Form form={form} disabled={loading}>
                <Form.Item name="topUnit" rules={rules.topUnit}>
                    <div style={{ textAlign: 'center' }}>
                        <Radio.Group options={tenantOptions} optionType="button" buttonStyle="solid" />
                    </div>
                </Form.Item>
            </Form>
        </Modal>
    )
}