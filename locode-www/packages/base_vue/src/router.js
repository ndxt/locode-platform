import { createRouter, createWebHashHistory } from 'vue-router'
import { message } from 'ant-design-vue'
import store from '@/store'
import { setCache } from '@/utils'
import { NotFound } from '@/components'
import {
    Login, Retrieve, Register, Personal,
    System, Unit, User, Log, Calendar, DeptUnit, DeptUser, Role, Mobile, Lessee, Tenant,
    Resource, Database, Dict, Rule, Formula,
    Application,
} from '@/pages'

const { AUTH, NO_AUTH } = store.state.config

const router = createRouter({
    history: createWebHashHistory(),
    routes: [
        { path: '/:pathMatch(.*)*', component: NotFound },
        { path: '/', name: '/', component: Login },
        { path: '/login', name: 'login', component: Login },
        { path: '/retrieve', name: 'retrieve', component: Retrieve },
        { path: '/register', name: 'register', component: Register },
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
                { path: 'database', name: 'database', component: Database },
                { path: 'dict', name: 'dict', component: Dict },
                { path: 'rule', name: 'rule', component: Rule },
                { path: 'formula', name: 'formula', component: Formula },
            ],
        },
        { path: '/application', name: 'application', component: Application, meta: { title: '平台与应用' } },
    ],
})
const beforeAuth = to => {
    const { name, meta: { title } } = to
    let result = true
    const { userInfo, isSystem, isAdmin } = store.state
    // switch (name) {
    //     case 'deptUnit':
    //     case 'deptUser':
    //         result = userInfo?.tenantRole?.includes('orgadmin')
    //         break
    //     case 'tenant':
    //         result = isSystem
    //         break
    //     default:
    //         result = isSystem || isAdmin
    //         break
    // }
    if (!result) {
        message.error(`您暂无权限查看（${title}）页面`)
        router.push({ name: 'unit' })
    }
    return result
}

router.beforeEach(async (to, from, next) => {
    const { name } = to
    if (NO_AUTH.includes(name)) {
        return next()
    }
    if (AUTH.includes(name) && !beforeAuth(to)) {
        return next(false)
    }
    if (await store.dispatch('reloadUser')) {
        setCache('lastRoute_lc', to)
        return next()
    } else {
        return next(false)
    }
})

export default router