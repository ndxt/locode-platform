import {
  ApartmentOutlined,
  AppstoreOutlined,
  CalendarOutlined,
  ControlOutlined,
  DeploymentUnitOutlined,
  FileSearchOutlined,
  IdcardOutlined,
  SettingOutlined,
  SkinOutlined,
  TeamOutlined,
  UsergroupAddOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Menu, type MenuProps } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { isAdminUser, isSystemUser, resolveUserInfo, useStore } from '@/store';
import './style.less';

function compactItems(
  items: Array<NonNullable<MenuProps['items']>[number] | false | null | undefined | ''>,
): NonNullable<MenuProps['items']> {
  return items.filter(Boolean) as NonNullable<MenuProps['items']>;
}

function getRouteKey(pathname: string): string {
  const key = pathname.split('/').filter(Boolean).at(-1);
  return key && key !== 'system' ? key : 'unit';
}

export default function SystemPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const prevTopUnit = useRef(topUnit);
  const [openKeys, setOpenKeys] = useState(['1', '2', '3', '4']);
  const selectedKey = getRouteKey(location.pathname);
  const isSystem = isSystemUser(info);
  const isAdmin = isAdminUser(info);
  const isOrgAdmin = info.tenantRole === 'orgAdmin';

  const items = useMemo<NonNullable<MenuProps['items']>>(
    () =>
      compactItems([
        {
          key: '1',
          icon: <SettingOutlined />,
          label: '系统管理',
          children: [
            { key: 'unit', icon: <DeploymentUnitOutlined />, label: '机构维护' },
            { key: 'user', icon: <IdcardOutlined />, label: '用户管理' },
            { key: 'log', icon: <FileSearchOutlined />, label: '系统日志' },
            { key: 'calendar', icon: <CalendarOutlined />, label: '企业日历' },
          ],
        },
        isOrgAdmin
          ? {
              key: '2',
              icon: <ApartmentOutlined />,
              label: '部门管理',
              children: [
                { key: 'deptUnit', icon: <DeploymentUnitOutlined />, label: '部门机构' },
                { key: 'deptUser', icon: <IdcardOutlined />, label: '部门用户' },
              ],
            }
          : null,
        isSystem || isAdmin
          ? {
              key: '3',
              icon: <ControlOutlined />,
              label: '应用管理',
              children: [
                { key: 'role', icon: <SkinOutlined />, label: '授权管理' },
                { key: 'mobile', icon: <AppstoreOutlined />, label: 'Apk管理' },
              ],
            }
          : null,
        isAdmin
          ? {
              key: '4',
              icon: <TeamOutlined />,
              label: '租户信息',
              children: compactItems([
                { key: 'lessee', icon: <UserOutlined />, label: '当前租户' },
                isSystem
                  ? { key: 'tenant', icon: <UsergroupAddOutlined />, label: '租户管理' }
                  : null,
              ]),
            }
          : null,
      ]),
    [isAdmin, isOrgAdmin, isSystem],
  );

  useEffect(() => {
    if (prevTopUnit.current && topUnit && prevTopUnit.current !== topUnit) {
      window.location.reload();
    }
    prevTopUnit.current = topUnit;
  }, [topUnit]);

  return (
    <div className="system_page panel">
      <Menu
        items={items}
        mode="inline"
        inlineIndent={10}
        selectedKeys={[selectedKey]}
        openKeys={openKeys}
        onOpenChange={(keys) => setOpenKeys(keys)}
        onSelect={({ key }) => navigate(`/system/${key}`)}
      />
      <Outlet />
    </div>
  );
}
