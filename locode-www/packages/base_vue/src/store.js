import { createStore } from 'vuex'
import router from '@/router'
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import { theme } from 'ant-design-vue'
import { authApi, personalApi } from '@/api'
import { getCache, setCache } from '@/utils'

export default createStore({
    state: {
        config: {
            CATCH_CODES: [404, 500, 622, 611, 601],
            AUTH: ['deptUnit', 'deptUser', 'role', 'mobile', 'lessee', 'tenant'],
            NO_AUTH: ['/', 'login', 'retrieve', 'register'],
            UPLOAD_SIZE: 120, // mb
            UPLOAD_IMAGE_SUFFIX: '.jpg,.jpeg,.png',
            UPLOAD_IMAGE_TYPE: ['image/jpg', 'image/jpeg', 'image/png'],
        },
        locale: zhCN,
        theme: {
            algorithm: [],
            token: {},
        },
        userInfo: {},
        isSystem: true,
        isAdmin: true,
        power: [],
    },
    getters: {
        useDark: ({ theme: { algorithm } }) => algorithm.length > 0,
        useHeader: ({ config: { NO_AUTH } }) => !NO_AUTH.includes(router.currentRoute.value.path),
    },
    mutations: {
        setState(state, obj) {
            if (!obj) return
            Object.keys(obj).forEach(key => {
                state[key] = obj[key]
            })
        },
    },
    actions: {
        async reloadUser({ commit }) {
            const [
                { code: code1, data: data1 },
                { code: code2, data: data2 },
            ] = await Promise.all([authApi.currentUser(), authApi.loginInfo()])
            if (code1 === 0 && code2 === 0) {
                const userInfo = Object.assign(data1, data2, { tenantRole: 'orgadmin' })
                commit('setState', { userInfo })
                return userInfo
            }
        },
        setTheme({ commit, state }, dark) {
            commit('setState', {
                theme: {
                    ...state.theme,
                    algorithm: dark ? [theme.darkAlgorithm] : [],
                },
            })
            localStorage.setItem('dark_lc', dark)
        },
        async logout({ commit }) {
            const { code } = await authApi.logout()
            if (code === 0) {
                commit('setState', { userInfo: {} })
                localStorage.removeItem('accessToken_lc')
                localStorage.removeItem('loginName_lc')
                window.location.href = '/'
            }
        },
    },
})