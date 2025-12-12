import { create } from 'zustand'
import { theme } from 'antd'
import zhCN from 'antd/locale/zh_CN'

export default create((set, get) => ({
    config: {},
    theme: {
        // algorithm: theme.darkAlgorithm,
        token: {},
        components: {
            Icon: {
                fontSize: 20,
            },
            Form: {},
        },
    },
    locale: zhCN,
    waiting: false,
    user: {
        userInfo: {},
        tenant: '',
    },

    reloadUser: user => set(state => {
        debugger
        return {
            ...state.user,
            user,
        }
    }),
    // 获取其他状态 (类似 Vuex 的 getters)
    getCompletedTodos: () => {
        const todos = get().todos;
        return todos.filter(todo => todo.completed)
    },
    // 异步 action
    fetchUser: async userId => {
        const response = await fetch(`/api/users/${userId}`)
        const user = await response.json()
        set({ user })
    }
}))