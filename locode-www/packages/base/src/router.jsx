import { createBrowserRouter, useLocation, useParams, useSearchParams, useLoaderData, useMatches } from 'react-router-dom'
import { Result } from 'antd'
import { Guard } from '@/components'
import { Login, Retrieve, Register, Application } from '@/pages'

const router = createBrowserRouter([
    { path: '*', element: <Result status="404" title="404" subTitle="您访问的页面不存在！" /> },
    { path: '/', element: <Login /> },
    { path: '/login', element: <Login /> },
    { path: '/retrieve', element: <Retrieve /> },
    { path: '/register', element: <Register /> },
    {
        path: 'application',
        element: (<Guard><Application /></Guard>),
    },
    // {
    //     path: '/',
    //     element: <Login />,
    //     children: [
    //         {
    //             index: true, // 默认子路由（对应 Vue 的 path: ''）
    //             element: <Home />,
    //         },
    // {
    //     path: ':id',
    //     element: <Home />,
    // },
    //     ],
    // },
])

export function getRoute() {
    const { pathname, state } = useLocation()
    const params = useParams()
    const [searchParams, setSearchParams] = useSearchParams()
    const query = Object.fromEntries(searchParams.entries())
    const data = useLoaderData()

    return {
        pathname,
        state,
        params,
        query,
        data,
    }
}

export default router