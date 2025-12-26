import { useRef, useState } from 'react'
import { message, Button, Form, Input, Popconfirm, Tooltip } from 'antd'
import zustand from '@/zustand'
import { tenantApi } from '@/api'
import { Icons, Modal, Table } from '@/components'

export default ({
    ok = () => null,
}) => {
    const TableRef = useRef(null)
    const userInfo = zustand(state => state.userInfo)
    const [form] = Form.useForm()
    const [loading, setLoading] = useState(false)
    const rules = {
        unitName: [{ required: true, message: '请输入租户名称' }],
    }
    // const after = async read => {
    //     await personalApi.getAppSet('locode')
    // read()
    // }
    const search = async () => {
        const { unitName } = form.getFieldsValue()
        await TableRef.current.reload({
            params: { unitName },
        })
    }
    const apply = async topUnit => {
        debugger
        const { code, data, message: msg } = await tenantApi.applyJoinTenant()
        if (code === 0) {
            message.success(msg)
            ok()
        }
    }
    const submit = async () => {
        //     await form.validateFields()
        //     setLoading(true)
        //     const { topUnit } = form.getFieldsValue()
        //     const { code } = await userApi.updateSelf({
        //         ...userInfo,
        //         topUnit,
        //     })
        //     if (code === 0) {
        //         message.success('保存成功')
        //         ok()
        //         return true
        //     }
        //     setLoading(false)
    }

    return (
        <Modal
            attrs={{ title: '搜索并加入租户', width: 600, footer: null }}
            props={{
                icon: <Button size="small" variant="filled" color="orange">加入租户</Button>,
                submit,
            }}
        >
            <Form form={form} layout="inline" onFinish={search} style={{ marginBottom: 10 }}>
                <Form.Item label="租户名称" name="unitName" rules={rules.unitName}>
                    <Input allowClear />
                </Form.Item>
                <Form.Item>
                    <Button type="primary" htmlType="submit">搜索</Button>
                </Form.Item>
            </Form>
            <Table
                attrs={{ rowKey: 'topUnit' }}
                props={{
                    ref: TableRef,
                    column: 'personalTenantColumn',
                    query: tenantApi.listTopUnit,
                }}
            >{{
                operate: row => (
                    <Popconfirm title={`申请加入租户（${row.tenantName}）?`} onConfirm={() => apply(row.topUnit)}>
                        <Tooltip title="申请加入" placement="right">
                            <Icons.UserAddOutlined className="blue" />
                        </Tooltip>
                    </Popconfirm>
                ),
            }}</Table>
        </Modal>
    )
}