import { createRouter, createWebHistory } from 'vue-router'
import store from '@/store'
import { setCache } from '@/utils'
import { NotFound } from '@/components'
import {
    Login,
    Retrieve,
    Register,
    Personal,
    Unit,
    Application,
} from '@/pages'

const router = createRouter({
    history: createWebHistory(),
    routes: [
        { path: '/:pathMatch(.*)*', component: NotFound },
        { path: '/', component: Login },
        { path: '/login', component: Login },
        { path: '/retrieve', component: Retrieve },
        { path: '/register', component: Register },
        { path: '/personal', component: Personal },
        { path: '/unit', component: Unit },
        { path: '/application', component: Application },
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