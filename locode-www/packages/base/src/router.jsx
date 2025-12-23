import { createBrowserRouter, useLocation, useParams, useSearchParams, useLoaderData, useMatches } from 'react-router-dom'
import { Result } from 'antd'
import { Auth } from '@/components'
import {
    Login,
    Retrieve,
    Register,
    Personal,
    Unit,
    Application,
} from '@/pages'
import TableTest from './test/table.test'

const router = createBrowserRouter([
    { path: '*', element: <Result className="res_404" status="404" title="404" subTitle="您访问的页面不存在！" /> },
    { path: '/', element: <Login /> },
    { path: '/login', element: <Login /> },
    { path: '/retrieve', element: <Retrieve /> },
    { path: '/register', element: <Register /> },
    {
        path: 'personal',
        element: (<Auth><Personal /></Auth>),
        handle: { title: '个人设置' },
    },
    {
        path: 'unit',
        element: (<Auth><Unit /></Auth>),
        handle: { title: '机构' },
    },
    {
        path: 'application',
        element: (<Auth><Application /></Auth>),
        handle: { title: '应用' },
    },
    {
        path: 'table-test',
        element: (<Auth><TableTest /></Auth>),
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
    const matches = useMatches()
    const { handle } = matches[matches.length - 1]

    return {
        pathname,
        state,
        params,
        query,
        data,
        handle,
    }
}

export default router