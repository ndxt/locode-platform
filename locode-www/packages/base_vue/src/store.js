import { createStore } from 'vuex'
import router from '@/router'
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import { theme } from 'ant-design-vue'
import { authApi, userApi, tenantApi, appApi, personalApi } from '@/api'
import { getCache, setCache, delCache } from '@/utils'

export default createStore({
    state: {
        config: {
            CATCH_CODES: [404, 500, 622, 627, 611, 601],
            AUTH: ['deptUnit', 'deptUser', 'role', 'mobile', 'lessee', 'tenant'],
            NO_AUTH: ['/', 'login', 'retrieve', 'register', 'logicFlow'],
            UPLOAD_SIZE: 120, // mb
            UPLOAD_IMAGE_SUFFIX: '.jpg,.jpeg,.png',
            UPLOAD_IMAGE_TYPE: ['image/jpg', 'image/jpeg', 'image/png'],
            DB: {
                name: 'locode2_db',
                version: 1,
                store: 'cache',
                keys: {
                    logicFlow: 'logicFlowData',
                },
            },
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
        userInfo: null,
        isSystem: true,
        isAdmin: true,
        appInfo: {},
        dict: {     // 以下暂时写死，其它字典会发请求后暂存
            DATABASE_CATEGORY: [
                { dataCode: 'D', dataValue: '关系型数据库' },
                { dataCode: 'H', dataValue: 'Restful服务' },
                { dataCode: 'F', dataValue: 'FTP服务' },
                { dataCode: 'M', dataValue: 'MongoDb' },
                { dataCode: 'R', dataValue: 'Redis' },
                { dataCode: 'E', dataValue: 'ES' },
                { dataCode: 'K', dataValue: 'Kafka' },
                { dataCode: 'L', dataValue: '邮件服务' },
                { dataCode: 'I', dataValue: 'IM服务' },
            ],
            DATABASE_TYPE: [
                { dataCode: 'MySQL', dataValue: 'MySQL' },
                { dataCode: 'PostgreSQL', dataValue: 'PostgreSQL' },
                { dataCode: 'ORACLE', dataValue: 'Oracle' },
                { dataCode: 'DM', dataValue: '达梦' },
                { dataCode: 'SQLServer', dataValue: 'SQLServer' },
                { dataCode: 'DB2', dataValue: 'DB2' },
                { dataCode: 'ClickHouse', dataValue: 'ClickHouse（焦点）' },
                { dataCode: 'kingbase', dataValue: '人大金仓' }
            ],
            FIELD_TYPE: [
                { dataCode: 'identity', dataValue: '自增主键' },
                { dataCode: 'object', dataValue: 'JSON对象' },
                { dataCode: 'string', dataValue: '字符串' },
                { dataCode: 'boolean', dataValue: '布尔型' },
                { dataCode: 'bytes', dataValue: '大字段' },
                { dataCode: 'text', dataValue: '大文本' },
                { dataCode: 'integer', dataValue: '整型' },
                { dataCode: 'long', dataValue: '长整型' },
                { dataCode: 'timestamp', dataValue: '时间戳' },
                { dataCode: 'date', dataValue: '日期型' },
                { dataCode: 'datetime', dataValue: '日期时间型' },
                { dataCode: 'float', dataValue: '浮点型' },
                { dataCode: 'double', dataValue: '双精度浮点型' },
                { dataCode: 'file', dataValue: '文件' },
                { dataCode: 'fileId', dataValue: '文件ID' },
                { dataCode: 'money', dataValue: '金额' },
            ],
            INDEX_TYPE: [
                { dataCode: 'NORMAL', dataValue: 'NORMAL' },
                { dataCode: 'UNIQUE', dataValue: 'UNIQUE' },
                { dataCode: 'BITMAP', dataValue: 'BITMAP' },
                { dataCode: 'HASH', dataValue: 'HASH' },
                { dataCode: 'FULLTEXT', dataValue: 'FULLTEXT' },
            ],
            RULE_TYPE: [
                { dataCode: 'yw', dataValue: '业务类型' },
                { dataCode: 'sz', dataValue: '数值校验' },
                { dataCode: 'sc', dataValue: '字符串校验' },
                { dataCode: 'rl', dataValue: '字段属性关系' },
                { dataCode: 'qt', dataValue: '其他类别' },
            ],
            AUTO_RULE_TYPE: [
                { dataCode: 'N', dataValue: '无' },
                { dataCode: 'C', dataValue: '常量' },
                { dataCode: 'F', dataValue: '表达式' },
                { dataCode: 'S', dataValue: 'sequence' },
                { dataCode: 'A', dataValue: '自增ID' },
                { dataCode: 'O', dataValue: '子表顺序号' },
                { dataCode: 'W', dataValue: '雪花算法' },
            ],
            SENSITIVE_TYPE: [
                { dataCode: 'none', dataValue: '无' },
                { dataCode: 'chineseName', dataValue: '姓名' },
                { dataCode: 'idCard', dataValue: '身份证号' },
                { dataCode: 'phone', dataValue: '电话' },
                { dataCode: 'address', dataValue: '地址' },
                { dataCode: 'email', dataValue: '邮箱' },
                { dataCode: 'bankCard', dataValue: '银行卡号' },
                { dataCode: 'account', dataValue: '虚拟账号（id）' },
                { dataCode: 'password', dataValue: '密码' },
            ],
            QUOTE_TYPE: [
                { dataCode: '0', dataValue: '无' },
                { dataCode: '1', dataValue: '数据字典' },
                { dataCode: '2', dataValue: 'JSON表达式' },
                { dataCode: '3', dataValue: 'SQL语句' },
                { dataCode: '4', dataValue: '多选数据字典' },
            ],
            FOLDER_POWER: [
                { dataCode: 'A', dataValue: '可公开静态资源' },
                { dataCode: 'G', dataValue: '需用户登录' },
                { dataCode: 'T', dataValue: '同租户' },
                { dataCode: 'W', dataValue: '同工作组' },
                { dataCode: 'U', dataValue: '同机构' },
                { dataCode: 'O', dataValue: '仅所有者' },
                { dataCode: 'P', dataValue: '仅平台组件' },
            ],
            DDE_TYPE: [
                { dataCode: 'G', dataValue: 'GET请求' },
                { dataCode: 'P', dataValue: 'POST请求' },
                { dataCode: 'U', dataValue: 'PUT请求' },
                { dataCode: 'D', dataValue: 'DELETE请求' },
                { dataCode: 'T', dataValue: '定时任务' },
                { dataCode: 'M', dataValue: '消息触发任务' },
                { dataCode: 'S', dataValue: '子模块' },
            ],
            DDE_LOG_LEVEL: [
                { dataCode: 1, dataValue: 'ERROR', color: 'blue' },
                { dataCode: 3, dataValue: 'INFO', color: 'orange' },
                { dataCode: 7, dataValue: 'DEBUG', color: 'red' },
            ],
            DDE_BUFFER_PERIOD: [
                { dataCode: -1, dataValue: '不缓存' },
                { dataCode: 1, dataValue: '分' },
                { dataCode: 2, dataValue: '时' },
                { dataCode: 3, dataValue: '日' },
            ],
            FLOW_STATE: [
                { dataCode: 'A', dataValue: '草稿', color: '' },
                { dataCode: 'B', dataValue: '正常', color: 'blue' },
                { dataCode: 'C', dataValue: '过期', color: 'orange' },
                { dataCode: 'D', dataValue: '禁用', color: 'red' },
                { dataCode: 'E', dataValue: '已发布', color: 'green' },
            ],
            FLOW_INSTANCE_STATE: [
                { dataCode: 'N', dataValue: '正常', color: 'blue' },
                { dataCode: 'C', dataValue: '完成', color: 'green' },
                { dataCode: 'P', dataValue: '暂停/挂起', color: 'orange' },
                { dataCode: 'F', dataValue: '强制结束', color: 'red' },
            ],
        },
    },
    getters: {
        userInfo: ({ userInfo }) => {
            const info = userInfo || getCache('userInfo') || {}
            return {
                ...info,
                topUnit: info.appSet?.locode?.topUnit || info.topUnit,
            }
        },
        getDict: ({ dict }) => catalogCode => dict[catalogCode] || [],
        useDark: ({ theme: { algorithm } }) => algorithm.length > 0,
        useHeader: () => {
            const { name, meta } = router.currentRoute.value
            return !!name && !meta?.hideHeader
        },
    },
    mutations: {
        setState(state, obj) {
            if (!obj) return
            Object.keys(obj).forEach(key => {
                state[key] = obj[key]
            })
        },
        clearState(state) {
            state.userInfo = null
            state.appInfo = {}
        },
    },
    actions: {
        async reloadUser({ getters, commit }, mode = 'info') {
            const [
                { code: userCode, data: userData },
                { code: loginCode, data: loginData },
                { code: appSetCode, data: appSetData },
                { code: tenantsCode, data: tenantsData },
            ] = await Promise.all([
                mode === 'info' && authApi.currentUser(),   // 当前用户信息
                mode === 'info' && authApi.loginInfo(), // 当前登录信息
                ['info', 'appSet'].includes(mode) && personalApi.getAppSet(),   // 应用设置信息（locode）
                ['info', 'tenants'].includes(mode) && userApi.listTenant(), // 用户租户列表
            ])
            const userInfo = { ...getters.userInfo }
            if (userCode === 0) {
                Object.assign(userInfo, userData)
            }
            if (loginCode === 0) {
                Object.assign(userInfo, { loginInfo: loginData })
                // { appSet: { locode: { topUnit: loginData.topUnit } } }
            }
            Object.assign(userInfo, { appSet: { locode: {} } })
            if (appSetCode === 0) {
                userInfo.appSet.locode = appSetData
            }
            let topUnit = userInfo.appSet.locode?.topUnit
            if (tenantsCode === 0) {
                Object.assign(userInfo, { tenants: tenantsData })
                if (!topUnit) {
                    topUnit = tenantsData?.[0].topUnit || ''
                    Object.assign(userInfo, { appSet: { locode: { ...userInfo.appSet.locode, topUnit } } })
                }
            }
            if (topUnit) {
                const { code, data } = await tenantApi.get(topUnit)    // 当前租户信息
                if (code === 0) {
                    Object.assign(userInfo, { tenant: data })
                }
            }
            commit('setState', { userInfo })
            setCache('userInfo', userInfo)
            return userInfo
        },
        async reloadApp({ commit }, { params }) {
            const { applicationId, menuId } = params
            const { code, data } = await appApi.get(applicationId)
            if (code === 0) {
                commit('setState', { appInfo: data })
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
        async logout({ commit }) {
            const { code } = await authApi.logout()
            // if (code === 0) {
            // commit('clearState')
            delCache('accessToken')
            delCache('userInfo')
            window.location.href = '/'
            // }
        },
    },
})