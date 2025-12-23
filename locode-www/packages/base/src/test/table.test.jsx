import { useRef, useState } from 'react'
import Table from '@/components/table'

const TableTest = () => {
    const TableRef = useRef(null)
    const mockData = Array.from({ length: 50 }, (_, index) => ({
        id: index + 1,
        name: `Item ${index + 1}`,
        category: `Category ${(index % 5) + 1}`,
        price: (Math.random() * 1000).toFixed(2),
        createdAt: new Date(Date.now() - index * 86400000).toLocaleDateString(),
        status: index % 3 === 0 ? 'Active' : index % 3 === 1 ? 'Inactive' : 'Pending'
    }))
    const columns = [
        { title: 'ID', dataIndex: 'id', sorter: true },
        { title: 'Name', dataIndex: 'name', sorter: true },
        { title: 'Category', dataIndex: 'category', sorter: true },
        { title: 'Price', dataIndex: 'price', sorter: true, render: (text) => `$${text}` },
        { title: 'Created At', dataIndex: 'createdAt', sorter: true },
        { title: 'Status', dataIndex: 'status', sorter: true }
    ]

    return (
        <Table
            attrs={{ rowKey: 'id', columns, dataSource: mockData }}
            props={{
                ref: TableRef,
            }}
        />
    )
}

export default TableTest