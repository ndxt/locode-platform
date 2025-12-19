import './style.less'
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { message, Spin } from 'antd'
import { getRoute } from '@/router'
import zustand from '@/zustand'
import { setCache } from '@/utils'
import { Header } from '@/components'

export default ({ children }) => {
    const navigate = useNavigate()
    const lastRoute = getRoute()
    const { reloadUser } = zustand.getState()
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        reloadUser().then(res => {
            if (res) {
                setLoading(false)
                setCache('lastRoute_lc', lastRoute)
            } else {
                message.error('暂无当前用户信息')
                // navigate(-1)
            }
        })
    }, [lastRoute.pathname])

    if (loading) {
        return <Spin fullscreen />
    }

    return (
        <>
            <Header />{children}
        </>
    )
}