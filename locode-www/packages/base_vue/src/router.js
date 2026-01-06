import { createRouter, createWebHistory } from 'vue-router'
import store from '@/store'
import { setCache } from '@/utils'
import { NotFound } from '@/components'
import {
    Login,
    Retrieve,
    Register,
    Personal,
    System,
    Unit,
    Log,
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
        { path: '/application', name: 'application', component: Application, meta: { title: '平台与应用' } },
        {
            path: '/system',
            name: 'system',
            component: System,
            children: [
                { path: 'unit', name: 'unit', component: Unit, meta: { title: '机构维护' } },
                { path: 'log', name: 'log', component: Log, meta: { title: '系统日志' } },
            ],
        },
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