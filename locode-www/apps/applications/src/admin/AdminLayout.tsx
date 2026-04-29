import { useCallback, useEffect, useState } from 'react';
import {
  AppstoreOutlined,
  DownOutlined,
  KeyOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Avatar, ConfigProvider, Dropdown, Layout, Menu, Skeleton, Space, Typography, message } from 'antd';
import type { ItemType, MenuItemType } from 'antd/es/menu/interface';
import zhCN from 'antd/locale/zh_CN';
import type { LocodeSessionUser } from '../../../locode-shell/src/locode/auth';
import { LocodeApiClient } from '../../../locode-shell/src/locode/client';
import { ChangePasswordModal } from './ChangePasswordModal';
import './admin.css';

const { Header, Sider, Content } = Layout;

interface AdminLayoutProps {
  user: LocodeSessionUser;
  onLogout: () => Promise<void>;
}

interface AdminHeaderProps {
  user: LocodeSessionUser;
  onLogout: () => Promise<void>;
}

interface AppInfo {
  applicationId: string;
  appName: string;
}

interface ModuleInfo {
  moduleId: string;
  moduleName: string;
  moduleUrl: string | undefined;
}

const client = new LocodeApiClient();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

async function loadApplications(): Promise<AppInfo[]> {
  const data = await client.request<unknown>('/app/info');
  const dataRecord = isRecord(data) ? data : undefined;
  const list = Array.isArray(data) ? data : (dataRecord && Array.isArray(dataRecord.list) ? dataRecord.list : []);
  return (list as unknown[])
    .filter(isRecord)
    .map((item) => ({
      applicationId: String(item.applicationId ?? item.id ?? ''),
      appName: String(item.appName ?? item.name ?? '未命名应用'),
    }))
    .filter((item) => item.applicationId);
}

async function loadModules(applicationId: string): Promise<ModuleInfo[]> {
  const data = await client.request<unknown>(`/app/module/list/${applicationId}`);
  const list = Array.isArray(data) ? data : [];
  return list
    .filter(isRecord)
    .map((item) => ({
      moduleId: String(item.moduleId ?? item.id ?? ''),
      moduleName: String(item.moduleName ?? item.name ?? '未命名模块'),
      moduleUrl: typeof item.moduleUrl === 'string' ? item.moduleUrl : undefined,
    }))
    .filter((item) => item.moduleId);
}

export function AdminLayout({ user, onLogout }: AdminLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [menuItems, setMenuItems] = useState<ItemType<MenuItemType>[]>([]);
  const [menuLoading, setMenuLoading] = useState(true);

  const siderWidth = collapsed ? 64 : 220;

  useEffect(() => {
    let cancelled = false;
    setMenuLoading(true);

    async function buildMenu() {
      try {
        const apps = await loadApplications();
        if (cancelled) return;

        const items: ItemType<MenuItemType>[] = await Promise.all(
          apps.map(async (app) => {
            let children: ItemType<MenuItemType>[] = [];
            try {
              const modules = await loadModules(app.applicationId);
              if (!cancelled) {
                children = modules.map((mod) => ({
                  key: `module-${mod.moduleId}`,
                  label: mod.moduleName,
                }));
              }
            } catch {
              // ignore module load failure for individual app
            }
            return {
              key: `app-${app.applicationId}`,
              icon: <AppstoreOutlined />,
              label: app.appName,
              children: children.length > 0 ? children : undefined,
            };
          }),
        );

        if (!cancelled) {
          setMenuItems(items);
        }
      } catch {
        if (!cancelled) {
          setMenuItems([]);
        }
      } finally {
        if (!cancelled) {
          setMenuLoading(false);
        }
      }
    }

    void buildMenu();
    return () => {
      cancelled = true;
    };
  }, []);

  const today = new Date().toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  return (
    <ConfigProvider locale={zhCN} theme={{ token: { colorPrimary: '#1677ff' } }}>
      <Layout className="admin-layout">
        <AdminHeader user={user} onLogout={onLogout} />

        {/* Sider */}
        <Sider
          className="admin-sider"
          collapsed={collapsed}
          collapsedWidth={64}
          style={{ width: siderWidth }}
          theme="light"
          width={220}
        >
          {menuLoading ? (
            <div className="admin-menu-skeleton">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton.Button active block key={i} size="default" style={{ borderRadius: 6 }} />
              ))}
            </div>
          ) : (
            <Menu
              className="admin-sider-menu"
              inlineIndent={16}
              items={menuItems}
              mode="inline"
              style={{ height: 'calc(100% - 48px)' }}
            />
          )}

          {/* Collapse toggle */}
          <div
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              height: 48,
              display: 'flex',
              alignItems: 'center',
              justifyContent: collapsed ? 'center' : 'flex-end',
              padding: collapsed ? 0 : '0 16px',
              borderTop: '1px solid #f0f0f0',
              cursor: 'pointer',
              color: '#6b7280',
              fontSize: 16,
              background: '#fff',
            }}
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? <MenuUnfoldOutlined /> : (
              <Space>
                <MenuFoldOutlined />
                {!collapsed && <span style={{ fontSize: 13 }}>收起</span>}
              </Space>
            )}
          </div>
        </Sider>

        {/* Body */}
        <Layout className="admin-body" style={{ marginLeft: siderWidth }}>
          <Content className="admin-content">
            <div className="admin-welcome">
              <Typography.Title className="admin-welcome-title" level={2}>
                欢迎回来，{user.displayName}
              </Typography.Title>
              <Typography.Text className="admin-welcome-sub" type="secondary">
                {today}
              </Typography.Text>
            </div>
          </Content>
        </Layout>
      </Layout>

    </ConfigProvider>
  );
}

export function AdminHeader({ user, onLogout }: AdminHeaderProps) {
  const [changePwdOpen, setChangePwdOpen] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);

  const handleLogout = useCallback(async () => {
    setLogoutLoading(true);
    try {
      await onLogout();
    } catch {
      message.error('退出登录失败');
    } finally {
      setLogoutLoading(false);
    }
  }, [onLogout]);

  const userDropdownItems: ItemType<MenuItemType>[] = [
    {
      key: 'change-password',
      icon: <KeyOutlined />,
      label: '修改密码',
      onClick: () => setChangePwdOpen(true),
    },
    { type: 'divider' },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: logoutLoading ? '退出中...' : '退出登录',
      danger: true,
      onClick: () => void handleLogout(),
    },
  ];

  return (
    <>
      <Header className="admin-header">
        <div className="admin-header-left">
          <img
            alt="logo"
            className="admin-header-logo"
            src="/locode/logo.png"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
          <span className="admin-header-title">乐扣低代码平台</span>
        </div>

        <div className="admin-header-right">
          <Dropdown menu={{ items: userDropdownItems }} placement="bottomRight" trigger={['click']}>
            <div className="admin-user-trigger">
              {user.avatarUrl ? (
                <Avatar size={32} src={user.avatarUrl} />
              ) : (
                <Avatar icon={<UserOutlined />} size={32} style={{ background: '#1677ff' }} />
              )}
              <span className="admin-user-name">{user.displayName}</span>
              <DownOutlined style={{ fontSize: 11, color: '#9ca3af' }} />
            </div>
          </Dropdown>
        </div>
      </Header>

      <ChangePasswordModal open={changePwdOpen} onClose={() => setChangePwdOpen(false)} />
    </>
  );
}
