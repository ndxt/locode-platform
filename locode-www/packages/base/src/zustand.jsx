import { create } from 'zustand'
import zhCN from 'antd/locale/zh_CN'
import { theme } from 'antd'
import { authApi } from '@/api'
import { setCache } from '@/utils'

export default create((set, get) => ({
    config: {
        CATCH_CODES: [404, 500, 622],
    },
    locale: zhCN,
    theme: {
        algorithm: [],
        components: {},
    },
    waiting: false,

    reloadUser: async () => {
        const { data: { code, data } } = await authApi.currentUser()
        if (code === 0) {
            setCache('currentUser_lc', data)
            return data
        }
    },
    logout: async () => {
        const { data: { code } } = await authApi.logout()
        if (code === 0) {
            localStorage.removeItem('accessToken_lc')
            localStorage.removeItem('currentUser_lc')
            window.location.href = '/'
        }
    },
    setTheme: ({ black, small }) => set(state => {
        const algorithm = []
        black && algorithm.push(theme.darkAlgorithm)
        small && algorithm.push(theme.compactAlgorithm)
        return {
            theme: {
                ...state.theme,
                algorithm,
            },
        }
    }),
}))