import { create } from 'zustand'
import zhCN from 'antd/locale/zh_CN'
import { theme } from 'antd'
import { authApi } from '@/api'
import { setCache } from '@/utils'

export default create((set, get) => ({
    config: {
        CATCH_CODES: [404, 500, 622, 611],
    },
    locale: zhCN,
    theme: {
        algorithm: [],
        components: {},
    },

    reloadUser: async () => {
        const { code, data } = await authApi.currentUser()
        if (code === 0) {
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
                    black,
                    small,
                },
            }
        })
    },
    logout: async () => {
        const { code } = await authApi.logout()
        if (code === 0) {
            localStorage.removeItem('accessToken_lc')
            localStorage.removeItem('currentUser_lc')
            window.location.href = '/'
        }
    },
}))