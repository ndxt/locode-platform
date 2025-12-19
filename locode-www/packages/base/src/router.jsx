import { createBrowserRouter, useLocation, useParams, useSearchParams, useLoaderData, useMatches } from 'react-router-dom'
import { Result } from 'antd'
import { Guard, Auth } from '@/components'
import { Login, Retrieve, Register, Application, Unit } from '@/pages'

const router = createBrowserRouter([
    { path: '*', element: (<Guard><Result className="res_404" status="404" title="404" subTitle="您访问的页面不存在！" /></Guard>) },
    { path: '/', element: (<Guard><Login /></Guard>) },
    { path: '/login', element: (<Guard><Login /></Guard>) },
    { path: '/retrieve', element: (<Guard><Retrieve /></Guard>) },
    { path: '/register', element: (<Guard><Register /></Guard>) },
    {
        path: 'application',
        element: (<Guard><Auth><Application /></Auth></Guard>),
    },
    {
        path: 'unit',
        element: (<Guard><Auth><Unit /></Auth></Guard>),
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