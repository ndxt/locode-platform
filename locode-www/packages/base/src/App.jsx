import { RouterProvider } from 'react-router-dom'
import { ConfigProvider } from 'antd'
import router from '@/router'
import zustand from '@/zustand'
import { Footer } from '@/components'

export default () => {
    const theme = zustand(state => state.theme)
    const locale = zustand(state => state.locale)

    return (
        <ConfigProvider theme={theme} locale={locale}>
            <RouterProvider router={router} />
            <Footer />
        </ConfigProvider>
    )
}
