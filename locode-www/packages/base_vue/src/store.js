import { createStore } from 'vuex'
import router from '@/router'
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import { theme } from 'ant-design-vue'
import { authApi } from '@/api'

export default createStore({
    state: {
        config: {
            CATCH_CODES: [404, 500, 622, 611, 601],
            AUTH: ['deptUnit', 'deptUser', 'role', 'mobile', 'lessee', 'tenant'],
            NO_AUTH: ['/', 'login', 'retrieve', 'register'],
            UPLOAD_SIZE: 120, // mb
            UPLOAD_IMAGE_SUFFIX: '.jpg,.jpeg,.png',
            UPLOAD_IMAGE_TYPE: ['image/jpg', 'image/jpeg', 'image/png'],
            DATABASE_CATEGORY: [
                { label: '关系型数据库', value: 'D', property: 'databaseProperty' },
                { label: 'Restful服务', value: 'H', property: 'restFulProperty' },
                { label: 'FTP服务', value: 'F', property: 'FTPProperty' },
                { label: 'MongoDb', value: 'M', property: 'MongoDbProperty' },
                { label: 'Redis', value: 'R', property: 'RedisProperty' },
                { label: 'ES', value: 'E', property: 'ESProperty' },
                { label: 'Kafka', value: 'K', property: 'KafkaProperty' },
                { label: 'Rabbitmq', value: 'B', property: 'RabbitmqProperty' },
                { label: '邮件服务', value: 'L', property: 'mailProperty' },
                { label: 'IM服务', value: 'T', property: 'tioImProperty' },
            ],
            DATABASE_TYPE: [
                { value: "MySQL", label: "MySQL" },
                { value: "PostgreSQL", label: "PostgreSQL" },
                { value: "ORACLE", label: "Oracle" },
                { value: "DM", label: "达梦" },
                { value: "SQLServer", label: "SQLServer" },
                { value: "DB2", label: "DB2" },
                { value: "ClickHouse", label: "ClickHouse（焦点）" },
                { value: "kingbase", label: "人大金仓" }
            ],
            DEFAULT_ROLE: [
                {
                    topUnit: 'system',
                    createDate: '2019-12-22 20:44:38',
                    creator: 'U0000000',
                    roleCode: 'public',
                    roleDesc: '所有登录的用户都具备的权限',
                    roleName: '公共角色',
                    rolePowers: [],
                    roleType: 'G',
                },
                {
                    topUnit: 'system',
                    createDate: '2019-12-22 21:44:38',
                    creator: 'U0000000',
                    roleCode: 'anonymous',
                    roleDesc: '开放的接口，不需要登录就可以访问',
                    roleName: '匿名角色',
                    rolePowers: [],
                    roleType: 'G',
                },
            ],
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
        useHeader: ({ config: { NO_AUTH } }) => !NO_AUTH.includes(router.currentRoute.value.name),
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