import './style.less'
import { useEffect } from 'react'
import { orgApi } from '@/api'

export default () => {
    const reload = async () => {
        await orgApi.list()
    }

    useEffect(() => {
        reload()
    }, [])

    return (
        <>1</>
    )
}