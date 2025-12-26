import './style.less'
import { useState, useMemo, useImperativeHandle } from 'react'
import { message, Table } from 'antd'

const colData = {}
const colJs = import.meta.glob('@/pages/**/columns.js')
for (const [key, module] of Object.entries(colJs)) {
    module().then(col => {
        Object.keys(col).forEach(name => colData[name] = col[name])
    })
}

export default ({
    attrs,
    children,
    props: {
        ref = null,
        column = '',
        query = async () => [],
    } = {},
}) => {
    const [loading, setLoading] = useState(false)
    const columns = useMemo(() => {
        const col = colData?.[column] ?? []
        if (children && Object.keys(children).length) {
            Object.keys(children).forEach(key => {
                const c = col.find(f => key === f.dataIndex)
                if (c) {
                    c.render = (v, row, i) => children[key](row)
                }
            })
        }
        return col
    }, [column, children])
    const [dataSource, setDataSource] = useState([])
    const [pagination, setPagination] = useState({
        current: 1,
        pageSize: 20,
        total: 0,
        showTotal: total => `总共 ${total} 条`,
    })
    const reload = async ({ params, page, sort } = {}) => {
        setLoading(true)
        const { code, data: { objList = [], pageDesc = {} } = {} } = await query({ params, page, sort })
        if (code === 0) {
            setDataSource(objList)
            const { totalRows } = pageDesc
            setPagination(value => {
                return {
                    ...value,
                    total: totalRows,
                    showSizeChanger: true,
                }
            })
        }
        setLoading(false)
        return objList
    }

    useImperativeHandle(ref, () => {
        return { reload }
    })

    return (
        <Table
            {...attrs}
            size="small"
            loading={loading}
            columns={columns}
            dataSource={dataSource}
            pagination={pagination}
        />
    )
}