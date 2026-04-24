import { createHashRouter } from 'react-router-dom';
import Guard from '@/router/Guard';

import Login from '@/pages/login';
import Personal from '@/pages/personal';
import Register from '@/pages/register';
import Retrieve from '@/pages/retrieve';

import SystemPage from '@/pages/system_page';
import Calendar from '@/pages/calendar';
import DeptUnit from '@/pages/deptUnit';
import DeptUser from '@/pages/deptUser';
import Lessee from '@/pages/lessee';
import Log from '@/pages/log';
import Mobile from '@/pages/mobile';
import Role from '@/pages/role';
import Tenant from '@/pages/tenant';
import Unit from '@/pages/unit';
import User from '@/pages/user';

import ResourcePage from '@/pages/resource_page';
import Database from '@/pages/database';
import Dict from '@/pages/dict';
import Formula from '@/pages/formula';
import Rule from '@/pages/rule';

import AppPage from '@/pages/app_page';
import AppDesign from '@/pages/app_page/design';
import AppDevelop from '@/pages/app_page/develop';
import AppRecycle from '@/pages/app_page/recycle';
import AppSetting from '@/pages/app_page/setting';
import Application from '@/pages/application';
import Im from '@/pages/im';

import { NotFound } from '@/components';

export const appRouter = createHashRouter([
  {
    path: '/',
    element: <Guard />,
    children: [
      { index: true, element: <Login />, handle: { name: '/', hideHeader: true, title: '登录' } },
      {
        path: 'login',
        element: <Login />,
        handle: { name: 'login', hideHeader: true, title: '登录' },
      },
      {
        path: 'retrieve',
        element: <Retrieve />,
        handle: { name: 'retrieve', hideHeader: true, title: '找回密码' },
      },
      {
        path: 'register',
        element: <Register />,
        handle: { name: 'register', hideHeader: true, title: '注册账号' },
      },
      {
        path: 'personal',
        element: <Personal />,
        handle: { name: 'personal', title: '个人设置' },
      },
      {
        path: 'system',
        element: <SystemPage />,
        handle: { name: 'system', title: '系统管理' },
        children: [
          { path: 'unit', element: <Unit />, handle: { name: 'unit', title: '机构维护' } },
          { path: 'user', element: <User />, handle: { name: 'user', title: '用户管理' } },
          {
            path: 'log',
            element: <Log />,
            handle: { name: 'log', title: '系统日志' },
          },
          {
            path: 'calendar',
            element: <Calendar />,
            handle: { name: 'calendar', title: '企业日历' },
          },
          {
            path: 'deptUnit',
            element: <DeptUnit />,
            handle: { name: 'deptUnit', title: '部门机构' },
          },
          {
            path: 'deptUser',
            element: <DeptUser />,
            handle: { name: 'deptUser', title: '部门用户' },
          },
          {
            path: 'role',
            element: <Role />,
            handle: { name: 'role', title: '授权管理' },
          },
          {
            path: 'mobile',
            element: <Mobile />,
            handle: { name: 'mobile', title: 'Apk管理' },
          },
          {
            path: 'lessee',
            element: <Lessee />,
            handle: { name: 'lessee', title: '当前租户' },
          },
          {
            path: 'tenant',
            element: <Tenant />,
            handle: { name: 'tenant', title: '租户管理' },
          },
        ],
      },
      {
        path: 'resource',
        element: <ResourcePage />,
        handle: { name: 'resource', title: '资源管理' },
        children: [
          {
            path: 'database',
            element: <Database />,
            handle: { name: 'database', title: '数据与服务' },
          },
          {
            path: 'dict',
            element: <Dict />,
            handle: { name: 'dict', title: '数据字典' },
          },
          {
            path: 'rule',
            element: <Rule />,
            handle: { name: 'rule', title: '校验规则' },
          },
          {
            path: 'formula',
            element: <Formula />,
            handle: { name: 'formula', title: '权限表达式' },
          },
        ],
      },
      {
        path: 'im',
        element: <Im />,
        handle: { name: 'im', title: '即时通讯' },
      },
      {
        path: 'application',
        element: <Application />,
        handle: { name: 'application', title: '我的应用' },
      },
      {
        path: 'app/:applicationId',
        element: <AppPage />,
        handle: { name: 'app', title: '应用工作台' },
        children: [
          {
            path: 'design',
            element: <AppDesign />,
            handle: { name: 'design', title: '应用设计' },
          },
          {
            path: 'develop',
            element: <AppDevelop />,
            handle: { name: 'develop', title: '应用开发' },
          },
          {
            path: 'setting',
            element: <AppSetting />,
            handle: { name: 'setting', title: '应用设置' },
          },
          {
            path: 'recycle',
            element: <AppRecycle />,
            handle: { name: 'recycle', title: '回收站' },
          },
        ],
      },
      { path: '*', element: <NotFound />, handle: { name: 'notFound', title: '404' } },
    ],
  },
]);
