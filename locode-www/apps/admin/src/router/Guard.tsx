import { Layout, message } from 'antd';
import { useEffect, useMemo } from 'react';
import { Outlet, useLocation, useMatches, useNavigate } from 'react-router-dom';
import { appApi } from '@/api';
import FooterPage from '@/pages/footer';
import HeaderPage from '@/pages/header';
import { isAdminUser, isSystemUser, resolveUserInfo, useStore } from '@/store';
import { getCache, setCache } from '@/utils';
import type { RouteHandle } from './types';

function canAccessRoute(routeName: string, info: Record<string, unknown>): boolean {
  const tenantRole = String(info.tenantRole ?? '');
  const isSystem = isSystemUser(info);
  const isAdmin = isAdminUser(info);

  switch (routeName) {
    case 'deptUnit':
    case 'deptUser':
      return tenantRole === 'orgAdmin';
    case 'role':
    case 'mobile':
    case 'lessee':
      return isAdmin;
    case 'tenant':
      return isSystem && isAdmin;
    default:
      return true;
  }
}

export default function Guard() {
  const location = useLocation();
  const matches = useMatches();
  const navigate = useNavigate();

  const noAuth = useStore((state) => state.config.noAuth);
  const authNames = useStore((state) => state.config.auth);
  const userInfo = useStore((state) => state.userInfo);
  const loadedAppId = useStore((state) => state.loadedAppId);
  const setAppInfo = useStore((state) => state.setAppInfo);

  const hideHeader = useMemo(() => {
    const current = matches[matches.length - 1]?.handle as RouteHandle | undefined;
    return !!current?.hideHeader;
  }, [matches]);

  useEffect(() => {
    const current = matches[matches.length - 1]?.handle as RouteHandle | undefined;
    const routeName = current?.name ?? '';
    const isNoAuth = noAuth.includes(routeName);

    if (!isNoAuth && routeName !== 'notFound') {
      setCache('lastRoute', {
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
        name: routeName,
      });
    }

    if (!authNames.includes(routeName)) {
      return;
    }

    const info = resolveUserInfo(userInfo ?? getCache('userInfo'));
    if (!canAccessRoute(routeName, info)) {
      message.error(`您暂无权限查看（${current?.title ?? routeName}）页面`);
      navigate('/system/unit', { replace: true });
    }
  }, [
    authNames,
    location.hash,
    location.pathname,
    location.search,
    matches,
    navigate,
    noAuth,
    userInfo,
  ]);

  useEffect(() => {
    const matched = location.pathname.match(/^\/app\/([^/]+)/);
    const applicationId = matched?.[1];
    if (!applicationId || applicationId === loadedAppId) {
      return;
    }

    appApi
      .getDetail(applicationId)
      .then((response) => {
        const payload = response?.data as
          | { code?: number; data?: Record<string, unknown> }
          | undefined;
        if (payload?.code === 0 && payload.data) {
          setAppInfo(applicationId, payload.data);
        }
      })
      .catch(() => null);
  }, [loadedAppId, location.pathname, setAppInfo]);

  return (
    <Layout style={{ height: '100vh', minHeight: 0 }}>
      {!hideHeader && <HeaderPage />}
      <Layout.Content style={{ flex: 1, minHeight: 0 }}>
        <Outlet />
      </Layout.Content>
      <FooterPage />
    </Layout>
  );
}
