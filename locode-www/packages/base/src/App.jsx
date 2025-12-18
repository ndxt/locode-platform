import './style.less'
import { RouterProvider } from 'react-router-dom'
import router from '@/router'
import zustand from '@/zustand'
import { message, notification, ConfigProvider, Layout, Spin } from 'antd'
import { Theme, Icons, Header, Footer } from '@/components'

message.config({ top: '30px' })
notification.config({ duration: 20, showProgress: true })
Spin.setDefaultIndicator(<Icons.LoadingOutlined style={{ fontSize: 30 }} />)

export default () => {
    const theme = zustand(state => state.theme)
    const locale = zustand(state => state.locale)

    return (
        <>
            <ConfigProvider theme={theme} locale={locale}>
                {/* <Header /> */}
                <Layout>
                    <RouterProvider router={router} />
                </Layout>
                <Footer />
            </ConfigProvider>
            <Theme />
        </>
    )
}
