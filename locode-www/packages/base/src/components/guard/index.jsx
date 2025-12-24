import './style.less'
import { useEffect } from 'react'
import { message, notification, Layout, Spin } from 'antd'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import zustand from '@/zustand'
import { getCache } from '@/utils'
import { Icons } from '@/components'

export default ({ children }) => {
    const theme_lc = getCache('theme_lc')
    const { setTheme } = zustand.getState()
    const { black } = zustand(state => state.theme)
    notification.config({ className: { black } })

    useEffect(() => {
        dayjs.locale('zh-cn')
        theme_lc && setTheme(theme_lc)
        message.config({ top: '30px' })
        notification.config({
            duration: 20,
            placement: 'bottomRight',
            showProgress: true,
            style: { width: 600 },
        })
        Spin.setDefaultIndicator(<Icons.LoadingOutlined style={{ fontSize: 30 }} />)
    }, [])

    return (
        <Layout className={{ black_scheme: black }}>
            <Layout.Content>{children}</Layout.Content>
        </Layout>
    )
}