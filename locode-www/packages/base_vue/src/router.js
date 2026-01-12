import { createRouter, createWebHistory } from 'vue-router'
import { message } from 'ant-design-vue'
import store from '@/store'
import { setCache } from '@/utils'
import { NotFound } from '@/components'
import {
    Login, Retrieve, Register, Personal,
    System, Unit, User, Log, Calendar, DeptUnit, DeptUser, Role, Mobile,
    Application,
} from '@/pages'

const router = createRouter({
    history: createWebHistory(),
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
                {
                    path: 'deptUnit', name: 'deptUnit', component: DeptUnit, meta: { title: '部门机构' },
                    // beforeEnter: async (to, from, next) => {
                    //     if (store.state.userInfo.tenantRole.indexOf('orgadmin') < 0) {
                    //         message.error('您暂无权限查看刚刚访问的页面')
                    //         next('unit')
                    //     }
                    // },
                },
                {
                    path: 'deptUser', name: 'deptUser', component: DeptUser, meta: { title: '部门用户' },
                    // beforeEnter: async (to, from, next) => {
                    //     if (store.state.userInfo.tenantRole.indexOf('orgadmin') < 0) {
                    //         message.error('您暂无权限查看刚刚访问的页面')
                    //         next('unit')
                    //     }
                    // },
                },
                {
                    path: 'role', name: 'role', component: Role, meta: { title: '角色管理' },
                    // beforeEnter: async () => {
                    //     const { isSystem, isAdmin } = store.state
                    //     if (!isSystem && !isAdmin) {
                    //         message.error('您暂无权限查看刚刚访问的页面')
                    //         next('unit')
                    //     }
                    // },
                },
                {
                    path: 'mobile', name: 'mobile', component: Mobile, meta: { title: 'App管理' },
                    // beforeEnter: async (to, from, next) => {
                    //     const { isSystem, isAdmin } = store.state
                    //     if (!isSystem && !isAdmin) {
                    //         message.error('您暂无权限查看刚刚访问的页面')
                    //         next('unit')
                    //     }
                    // },
                },
            ],
        },
        { path: '/application', name: 'application', component: Application, meta: { title: '平台与应用' } },
    ],
})

router.beforeEach(async (to, from, next) => {
    if (store.state.config.NO_AUTH.includes(to.path)) {
        return next()
    }
    if (await store.dispatch('reloadUser')) {
        setCache('lastRoute_lc', to)
        return next()
    } else {
        return next(false)
    }
})

export default router