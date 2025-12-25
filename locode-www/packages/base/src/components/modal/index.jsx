import './style.less'
import { useState, useImperativeHandle } from 'react'
import { message, Modal, Tooltip } from 'antd'

export default ({
    attrs,
    children,
    props: {
        ref = null,
        icon = null,
        tip = '',
        before = async () => true,
        after = async read => read(),
        submit = async () => false,
    } = {},
}) => {
    const [visible, setVisible] = useState(false)
    const [reading, setReading] = useState(false)
    const [loading, setLoading] = useState(false)
    const open = async () => {
        if (!await before()) return
        setVisible(true)
        setReading(true)
    }
    const afterOpenChange = async state => {
        if (state) {
            await after(() => setReading(false))
        } else {
        }
    }
    const ok = async () => {
        setLoading(true)
        try {
            if (!await submit()) {
                setLoading(false)
                return
            }
            cancel()
        } catch ({ errorFields }) {
            setLoading(false)
            if (errorFields && errorFields.length) {
                const errorMsg = errorFields.map(m => m.errors?.join('、'))
                if (errorMsg.length) {
                    message.error(
                        errorMsg.map((v, i) => (
                            <div key={i}>{v}</div>
                        ))
                    )
                    return
                }
            }
            message.error('请检查表单项')
        }
    }
    const cancel = async () => {
        setVisible(false)
        setReading(false)
        setLoading(false)
    }

    useImperativeHandle(ref, () => {
        return { open, cancel }
    })

    return (
        <>
            {icon && (
                <Tooltip title={tip}>
                    <span className="open_span" onClick={open}>{icon}</span>
                </Tooltip>
            )}
            <Modal
                {...attrs}
                centered
                maskClosable={false}
                open={visible}
                afterOpenChange={afterOpenChange}
                loading={reading}
                confirmLoading={loading}
                onOk={ok}
                onCancel={cancel}
            >
                {children}
            </Modal>
        </>
    )
}