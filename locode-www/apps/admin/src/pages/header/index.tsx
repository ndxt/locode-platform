import {
  DatabaseOutlined,
  HomeOutlined,
  LogoutOutlined,
  MoonOutlined,
  SettingOutlined,
  SunOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Avatar, Dropdown, Layout, Tooltip, type MenuProps } from 'antd';
import { useMemo } from 'react';
import { useLocation, useMatches, useNavigate } from 'react-router-dom';
import { fileApi, personalApi } from '@/api';
import type { RouteHandle } from '@/router/types';
import { resolveUserInfo, useStore } from '@/store';
import './style.less';

function getText(data: unknown, key: string): string {
  const record = (data ?? {}) as Record<string, unknown>;
  return String(record[key] ?? '');
}

export default function HeaderPage() {
  const location = useLocation();
  const matches = useMatches();
  const navigate = useNavigate();
  const dict = useStore((state) => state.dict);
  const userInfo = useStore((state) => state.userInfo);
  const themeDark = useStore((state) => state.themeDark);
  const setThemeDark = useStore((state) => state.setThemeDark);
  const reloadUser = useStore((state) => state.reloadUser);
  const logoutStore = useStore((state) => state.logout);
  const resolvedUserInfo = resolveUserInfo(userInfo);

  const routeTitle = useMemo(() => {
    const current = matches[matches.length - 1]?.handle as RouteHandle | undefined;
    return current?.title ?? '';
  }, [matches]);

  const tenantRole = useMemo(() => {
    const roleCode = resolvedUserInfo.tenantRole;
    return (
      dict.TENANT_ROLE?.find((item) => String(item.dataCode) === String(roleCode))?.dataValue ??
      '其他'
    );
  }, [dict.TENANT_ROLE, resolvedUserInfo.tenantRole]);

  const tenantItems = useMemo<MenuProps['items']>(
    () =>
      ((resolvedUserInfo.tenants as Array<Record<string, unknown>> | undefined) ?? []).map(
        (item) => ({
          key: String(item.topUnit ?? ''),
          label: String(item.tenantName ?? ''),
        }),
      ),
    [resolvedUserInfo.tenants],
  );
  const menuItems = tenantItems ?? [];

  const tenantName = getText(resolvedUserInfo.tenant, 'tenantName') || '暂无租户';
  const userName = String(resolvedUserInfo.userName ?? resolvedUserInfo.loginName ?? '');
  const avatarImage = String(resolvedUserInfo.avatarImage ?? '');
  const avatarSrc = avatarImage ? fileApi.preview(avatarImage) : '';
  const showTenantMenu = !location.pathname.startsWith('/app/');

  const goPage = (name: string): void => {
    const pathMap: Record<string, string> = {
      application: '/application',
      database: '/resource/database',
      unit: '/system/unit',
      personal: '/personal',
    };
    navigate(pathMap[name] ?? `/${name}`);
  };

  const selectTenant: MenuProps['onClick'] = async ({ key }) => {
    await personalApi.setAppSet({ topUnit: key });
    await reloadUser('appSet');
  };

  const logout = async (): Promise<void> => {
    await logoutStore();
    navigate('/login', { replace: true });
  };

  return (
    <Layout.Header className={themeDark ? 'header_page useDark' : 'header_page'}>
      <div className="header_page__title">{routeTitle}</div>
      <div className="header_page__other">
        <Tooltip title="应用">
          <HomeOutlined onClick={() => goPage('application')} />
        </Tooltip>
        <Tooltip title="资源">
          <DatabaseOutlined onClick={() => goPage('database')} />
        </Tooltip>
        <Tooltip title="系统">
          <SettingOutlined onClick={() => goPage('unit')} />
        </Tooltip>
        <Tooltip title={themeDark ? '浅色' : '深色'}>
          {themeDark ? (
            <SunOutlined className="header_page__theme" onClick={() => setThemeDark(false)} />
          ) : (
            <MoonOutlined className="header_page__theme" onClick={() => setThemeDark(true)} />
          )}
        </Tooltip>
        <Dropdown
          placement="bottom"
          menu={
            showTenantMenu
              ? {
                  items: menuItems,
                  selectedKeys: [String(resolvedUserInfo.topUnit ?? '')],
                  onClick: selectTenant,
                }
              : { items: [] }
          }
        >
          <span className="tenant">
            {tenantName} / {userName}（{tenantRole}）
          </span>
        </Dropdown>
        <Tooltip title="个人设置">
          <Avatar {...(avatarSrc ? { src: avatarSrc } : {})} onClick={() => goPage('personal')}>
            <UserOutlined />
          </Avatar>
        </Tooltip>
        <Tooltip title="退出">
          <LogoutOutlined onClick={() => void logout()} />
        </Tooltip>
      </div>
    </Layout.Header>
  );
}
