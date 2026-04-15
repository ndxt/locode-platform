import { createRouter, createWebHashHistory } from 'vue-router'
import { message } from 'ant-design-vue'
import store from '@/store'
import { setCache } from '@/utils'
import { NotFound } from '@/components'
import {
    Login, Retrieve, Register, Personal,
    System, Unit, User, Log, Calendar, DeptUnit, DeptUser, Role, Mobile, Lessee, Tenant,
    Resource, Database, Dict, Rule, Formula, LogicFlow, Im,
    Application, App, Design, Develop, Setting, Recycle
} from '@/pages'

const getConfig = () => store.state?.config || {}

const router = createRouter({
    history: createWebHashHistory(),
    routes: [
        { path: '/', name: '/', component: Login, meta: { hideHeader: true } },
        { path: '/login', name: 'login', component: Login, meta: { hideHeader: true } },
        { path: '/retrieve', name: 'retrieve', component: Retrieve, meta: { hideHeader: true } },
        { path: '/register', name: 'register', component: Register, meta: { hideHeader: true } },
        { path: '/personal', name: 'personal', component: Personal, meta: { title: '个人设置' } },
        {
            path: '/system', name: 'system', component: System,
            children: [
                { path: 'unit', name: 'unit', component: Unit, meta: { title: '机构维护' } },
                { path: 'user', name: 'user', component: User, meta: { title: '用户管理' } },
                { path: 'log', name: 'log', component: Log, meta: { title: '系统日志' } },
                { path: 'calendar', name: 'calendar', component: Calendar, meta: { title: '企业日历' } },
                { path: 'deptUnit', name: 'deptUnit', component: DeptUnit, meta: { title: '部门机构' } },
                { path: 'deptUser', name: 'deptUser', component: DeptUser, meta: { title: '部门用户' } },
                { path: 'role', name: 'role', component: Role, meta: { title: '角色管理' } },
                { path: 'mobile', name: 'mobile', component: Mobile, meta: { title: 'App管理' } },
                { path: 'lessee', name: 'lessee', component: Lessee, meta: { title: '当前租户' } },
                { path: 'tenant', name: 'tenant', component: Tenant, meta: { title: '租户管理' } },
            ],
        },
        {
            path: '/resource', name: 'resource', component: Resource,
            children: [
                { path: 'database', name: 'database', component: Database, meta: { title: '数据与服务' } },
                { path: 'dict', name: 'dict', component: Dict, meta: { title: '数据字典' } },
                { path: 'rule', name: 'rule', component: Rule, meta: { title: '校验规则' } },
                { path: 'formula', name: 'formula', component: Formula, meta: { title: '权限表达式' } },
            ],
        },
        { path: '/logicFlow/:applicationId', name: 'logicFlow', component: LogicFlow, meta: { title: '数据编排', hideHeader: true } },
        { path: '/im', name: 'im', component: Im, meta: { title: '即时通讯' } },
        { path: '/application', name: 'application', component: Application, meta: { title: '我的应用' } },
        {
            path: '/app/:applicationId', name: 'app', component: App,
            beforeEnter: async (to, from, next) => {
                await store.dispatch('reloadApp', to)
                return next()
            },
            children: [
                { path: 'design', name: 'design', component: Design, meta: { title: '应用设计' } },
                { path: 'develop', name: 'develop', component: Develop, meta: { title: '应用开发' } },
                { path: 'setting', name: 'setting', component: Setting, meta: { title: '应用设置' } },
                { path: 'recycle', name: 'recycle', component: Recycle, meta: { title: '回收站' } },
            ],
        },
        { path: '/:pathMatch(.*)*', component: NotFound },
    ],
})
const beforeAuth = to => {
    const { name, meta: { title } } = to
    let result = true
    const { tenantRole } = store.getters.userInfo
    const isSystem = store.getters.isSystem
    const isAdmin = store.getters.isAdmin
    switch (name) {
        case 'deptUnit':
        case 'deptUser':
            result = tenantRole === 'orgAdmin'
            break
        case 'role':
        case 'mobile':
        case 'lessee':
            result = isAdmin
            break
        case 'tenant':
            result = isSystem && isAdmin
            break
    }
    if (!result) {
        message.error(`您暂无权限查看（${title}）页面`)
        router.push({ name: 'unit' })
    }
    return result
}

router.beforeEach(async (to, from, next) => {
    const { name } = to
    const { AUTH, NO_AUTH } = getConfig()
    if (NO_AUTH.includes(name)) {
        return next()
    }
    if (AUTH.includes(name) && !beforeAuth(to)) {
        return next(false)
    }
    setCache('lastRoute', to)
    return next()
})

export default router
