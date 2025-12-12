import { createBrowserRouter } from 'react-router-dom'
import { Login, Retrieve, Register, Application } from '@/pages'

const Guard = ({ children }) => {
    console.log(router)
    return children
}

const router = createBrowserRouter([
    {
        path: '/',
        element: (<Login />),
    },
    {
        path: '/login',
        element: (<Login />),
    },
    {
        path: '/retrieve',
        element: (<Retrieve />),
    },
    {
        path: '/register',
        element: (<Register />),
    },
    {
        path: '/application',
        element: (<Application />),
        handle: { title: '我的应用', requiresAuth: true, breadcrumb: '应用' },
    },
    // {
    //     path: '/',
    //     element: <Login />,
    // children: [
    //   {
    //     index: true, // 默认子路由（对应 Vue 的 path: ''）
    //     element: <Home />,
    //   },
    //   {
    //     path: 'about', // 相对路径，自动拼接为 /about
    //     element: <About />,
    //   },
    //   {
    //     path: 'user/:id',
    //     element: <User />,
    //   },
    // ],
    // },
    //   {
    //     path: '/login',
    //     element: <Login />,
    //   },
    //   {
    //     path: '*', // 404 路由
    //     element: <NotFound />,
    //   },
])

export default router