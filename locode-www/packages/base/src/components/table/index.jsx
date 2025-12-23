import './style.less'
import { useState, useImperativeHandle } from 'react'
import { message, Table } from 'antd'

export default ({
    attrs,
    children,
    props: {
        ref = null,
    } = {},
}) => {
    const [loading, setLoading] = useState(false)
    const reload = () => {
        setLoading(true)
    }

    useImperativeHandle(ref, () => {
        return { reload }
    })

    return (
        <Table
            {...attrs}
            size="small"
            pagination
        />
    )
}