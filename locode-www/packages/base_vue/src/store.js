import { createStore } from 'vuex'
import router from '@/router'
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import { theme } from 'ant-design-vue'
import { authApi, tenantApi } from '@/api'
import { setCache, delCache } from '@/utils'

export default createStore({
    state: {
        config: {
            CATCH_CODES: [404, 500, 622, 627, 611, 601],
            AUTH: ['deptUnit', 'deptUser', 'role', 'mobile', 'lessee', 'tenant'],
            NO_AUTH: ['/', 'login', 'retrieve', 'register'],
            UPLOAD_SIZE: 120, // mb
            UPLOAD_IMAGE_SUFFIX: '.jpg,.jpeg,.png',
            UPLOAD_IMAGE_TYPE: ['image/jpg', 'image/jpeg', 'image/png'],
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
        isSystem: true,
        isAdmin: true,
        dict: {
            DATABASE_CATEGORY: [
                { dataCode: 'database', dataValue: '关系型数据库' },
                { dataCode: 'restFul', dataValue: 'Restful服务' },
                { dataCode: 'FTP', dataValue: 'FTP服务' },
                { dataCode: 'MongoDb', dataValue: 'MongoDb' },
                { dataCode: 'Redis', dataValue: 'Redis' },
                { dataCode: 'ES', dataValue: 'ES' },
                { dataCode: 'Kafka', dataValue: 'Kafka' },
                { dataCode: 'Rabbitmq', dataValue: 'Rabbitmq' },
                { dataCode: 'mail', dataValue: '邮件服务' },
                { dataCode: 'tioIm', dataValue: 'IM服务' },
            ],
            DATABASE_TYPE: [
                { dataCode: "MySQL", dataValue: "MySQL" },
                { dataCode: "PostgreSQL", dataValue: "PostgreSQL" },
                { dataCode: "ORACLE", dataValue: "Oracle" },
                { dataCode: "DM", dataValue: "达梦" },
                { dataCode: "SQLServer", dataValue: "SQLServer" },
                { dataCode: "DB2", dataValue: "DB2" },
                { dataCode: "ClickHouse", dataValue: "ClickHouse（焦点）" },
                { dataCode: "kingbase", dataValue: "人大金仓" }
            ],
        },
    },
    getters: {
        getDict: ({ dict }) => catalogCode => dict[catalogCode] || [],
        useDark: ({ theme: { algorithm } }) => algorithm.length > 0,
        useHeader: ({ config: { NO_AUTH } }) => {
            const { name } = router.currentRoute.value
            return name && !NO_AUTH.includes(name)
        },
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
        async reloadUser() {
            const [
                { code: userCode, data: userData },
                { code: loginCode, data: loginData },
            ] = await Promise.all([authApi.currentUser(), authApi.loginInfo()])
            if (userCode === 0 && loginCode === 0) {
                const userInfo = { ...userData, ...loginData }
                if (loginData.topUnit) {
                    const { code, data } = await tenantApi.get(loginData.topUnit)
                    if (code === 0) {
                        Object.assign(userInfo, data)
                    }
                }
                setCache('userInfo', userInfo)
                return userInfo
            }
        },
        setDict({ commit, state }, { catalogCode, options }) {
            commit('setState', {
                dict: {
                    ...state.dict,
                    [catalogCode]: options,
                },
            })
        },
        setTheme({ commit, state }, dark) {
            commit('setState', {
                theme: {
                    ...state.theme,
                    algorithm: dark ? [theme.darkAlgorithm] : [],
                },
            })
            setCache('dark', dark)
        },
        async logout() {
            const { code } = await authApi.logout()
            if (code === 0) {
                delCache('accessToken')
                delCache('userInfo')
                window.location.href = '/'
            }
        },
    },
})