import { useRef, useState, useImperativeHandle } from 'react'
import { Form, Radio } from 'antd'
import { userApi } from '@/api'
import { Modal } from '@/components'

export default ({
    ref,
    props: {
        userInfo,
        ok = () => null,
    },
}) => {
    const ModalRef = useRef(null)
    const [form] = Form.useForm()
    const [loading, setLoading] = useState(false)
    const [tenantOptions, setTenantOptions] = useState([])
    const rules = {
        topUnit: [{ required: true, message: '请选择租户' }],
    }
    const before = async () => {
        if (!userInfo || !userInfo?.topUnit) return
        const { data: { code, data } } = await userApi.listTenant()
        if (code === 0 && data.length) {
            setTenantOptions(data)
            return true
        }
        return
    }
    const submit = async () => {
        await form.validateFields()
        setLoading(true)
        const { topUnit } = form.getFieldsValue()
        const res = await userApi.setTenantUser({
            ...userInfo,
            topUnit,
        })
        if (res.data.code === 0) {
            ok()
            return true
        }
        setLoading(false)
    }

    useImperativeHandle(ref, () => {
        return ModalRef.current
    })

    return (
        <Modal ref={ModalRef} attrs={{ title: '选择租户', }} props={{ before, submit }}>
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