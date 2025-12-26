import { create } from 'zustand'
import zhCN from 'antd/locale/zh_CN'
import { theme } from 'antd'
import { authApi, personalApi } from '@/api'
import { setCache } from '@/utils'

export default create((set, get) => ({
    config: {
        CATCH_CODES: [404, 500, 622, 611, 601],
        UPLOAD_SIZE: 120, // mb
        UPLOAD_IMAGE_SUFFIX: '.jpg,.jpeg,.png',
        UPLOAD_IMAGE_TYPE: ['image/jpg', 'image/jpeg', 'image/png'],
    },
    locale: zhCN,
    theme: {
        algorithm: [],
        token: {},
        components: {
            Form: {
                labelColor: '#878787',
            },
            Tabs: {
                horizontalItemGutter: 10,
                horizontalItemPadding: '8px 10px',
            },
            Card: {
                headerPadding: 10,
            },
            Descriptions: {
                // titleMarginBottom: 10,
            },
        },
    },
    userInfo: {},

    reloadUser: async () => {
        const { code, data } = await authApi.currentUser()
        if (code === 0) {
            await personalApi.getAppSet('locode')
            set({ userInfo: data })
            setCache('currentUser_lc', data)
            return data
        }
    },
    setTheme: ({ black, small }) => {
        set(state => {
            const algorithm = []
            black && algorithm.push(theme.darkAlgorithm)
            small && algorithm.push(theme.compactAlgorithm)
            setCache('theme_lc', { black, small })
            return {
                theme: {
                    ...state.theme,
                    algorithm,
                    token: {
                        colorBgBase: black ? '#141414' : '',
                    },
                    black,
                    small,
                },
            }
        })
    },
    logout: async () => {
        const { code, data } = await authApi.logout()
        if (code === 0) {
            debugger
            set({ userInfo: {} })
            localStorage.removeItem('accessToken_lc')
            localStorage.removeItem('currentUser_lc')
            window.location.href = '/'
        }
    },
}))