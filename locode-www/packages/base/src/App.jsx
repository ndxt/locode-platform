import './style.less'
import { RouterProvider } from 'react-router-dom'
import router from '@/router'
import zustand from '@/zustand'
import { message, notification, ConfigProvider, Spin } from 'antd'
import { Icons, Header, Footer } from '@/components'

message.config({ top: '30px' })
notification.config({ duration: 0, maxCount: 5, top: '35px' })
Spin.setDefaultIndicator(<Icons.LoadingOutlined style={{ fontSize: 30 }} />)

export default () => {
    const { theme, locale } = zustand.getState()
    
    return (
        <ConfigProvider theme={theme} locale={locale} >
            {/* <Header /> */}
            <main>
                <RouterProvider router={router} />
            </main>
            <Footer />
        </ConfigProvider>
    )
}
