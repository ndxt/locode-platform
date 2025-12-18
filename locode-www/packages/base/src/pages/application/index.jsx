import './style.less'
import { useEffect } from 'react'
import zustand from '@/zustand'
import { authApi } from '@/api'

export default () => {

    useEffect(() => {
        setTimeout(() => {
        }, 3000)
    }, [])

    return (
        <div>application</div>
    )
}