import { createHashRouter } from 'react-router-dom';
import Guard from '@/router/Guard';

import Login from '@/pages/login';
import Register from '@/pages/register';
import Retrieve from '@/pages/retrieve';

import SystemPage from '@/pages/system_page';
import Unit from '@/pages/unit';
import User from '@/pages/user';

import ResourcePage from '@/pages/resource_page';

import AppPage from '@/pages/app_page';

import Placeholder from '@/pages/PlaceholderPage';
import { NotFound } from '@/components';

export const appRouter = createHashRouter([
  {
    path: '/',
    element: <Guard />,
    children: [
      { index: true, element: <Login />, handle: { name: '/', hideHeader: true, title: '登录' } },
      { path: 'login', element: <Login />, handle: { name: 'login', hideHeader: true, title: '登录' } },
      { path: 'retrieve', element: <Retrieve />, handle: { name: 'retrieve', hideHeader: true, title: '找回密码' } },
      { path: 'register', element: <Register />, handle: { name: 'register', hideHeader: true, title: '注册账号' } },
      { path: 'personal', element: <Placeholder title="个人设置" />, handle: { name: 'personal', title: '个人设置' } },
      {
        path: 'system',
        element: <SystemPage />,
        handle: { name: 'system', title: '系统管理' },
        children: [
          { path: 'unit', element: <Unit />, handle: { name: 'unit', title: '机构维护' } },
          { path: 'user', element: <User />, handle: { name: 'user', title: '用户管理' } },
          { path: 'log', element: <Placeholder title="系统日志" />, handle: { name: 'log', title: '系统日志' } },
          { path: 'calendar', element: <Placeholder title="企业日历" />, handle: { name: 'calendar', title: '企业日历' } },
          { path: 'deptUnit', element: <Placeholder title="部门机构" />, handle: { name: 'deptUnit', title: '部门机构' } },
          { path: 'deptUser', element: <Placeholder title="部门用户" />, handle: { name: 'deptUser', title: '部门用户' } },
          { path: 'role', element: <Placeholder title="授权管理" />, handle: { name: 'role', title: '授权管理' } },
          { path: 'mobile', element: <Placeholder title="Apk管理" />, handle: { name: 'mobile', title: 'Apk管理' } },
          { path: 'lessee', element: <Placeholder title="当前租户" />, handle: { name: 'lessee', title: '当前租户' } },
          { path: 'tenant', element: <Placeholder title="租户管理" />, handle: { name: 'tenant', title: '租户管理' } },
        ],
      },
      {
        path: 'resource',
        element: <ResourcePage />,
        handle: { name: 'resource', title: '资源管理' },
        children: [
          { path: 'database', element: <Placeholder title="数据与服务" />, handle: { name: 'database', title: '数据与服务' } },
          { path: 'dict', element: <Placeholder title="数据字典" />, handle: { name: 'dict', title: '数据字典' } },
          { path: 'rule', element: <Placeholder title="校验规则" />, handle: { name: 'rule', title: '校验规则' } },
          { path: 'formula', element: <Placeholder title="权限表达式" />, handle: { name: 'formula', title: '权限表达式' } },
        ],
      },
      { path: 'im', element: <Placeholder title="即时通讯" />, handle: { name: 'im', title: '即时通讯' } },
      { path: 'application', element: <Placeholder title="我的应用" />, handle: { name: 'application', title: '我的应用' } },
      {
        path: 'app/:applicationId',
        element: <AppPage />,
        handle: { name: 'app', title: '应用工作台' },
        children: [
          { path: 'design', element: <Placeholder title="应用设计" />, handle: { name: 'design', title: '应用设计' } },
          { path: 'develop', element: <Placeholder title="应用开发" />, handle: { name: 'develop', title: '应用开发' } },
          { path: 'setting', element: <Placeholder title="应用设置" />, handle: { name: 'setting', title: '应用设置' } },
          { path: 'recycle', element: <Placeholder title="回收站" />, handle: { name: 'recycle', title: '回收站' } },
        ],
      },
      { path: '*', element: <NotFound />, handle: { name: 'notFound', title: '404' } },
    ],
  },
]);
