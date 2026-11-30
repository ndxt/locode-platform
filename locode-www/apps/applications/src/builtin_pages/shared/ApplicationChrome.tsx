import {
  useCallback,
  useMemo,
  useState,
  type ReactNode,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Button, Avatar, Dropdown, Layout, Skeleton, message } from 'antd';
import {
  BugOutlined,
  DownOutlined,
  KeyOutlined,
  LogoutOutlined,
  QuestionCircleOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import type { ItemType, MenuItemType } from 'antd/es/menu/interface';
import { useCurrentLocale } from '@shenbi/i18n';
import { ApplicationsLanguageSelector } from '../../locale';
import { applicationsText } from '../../i18n';
import {
  resolveLocodeUserAvatarUrl,
  type LocodeSessionUser,
} from '../../../../locode-shell/src/locode/auth';
import { resolveLocodeApiPrefix } from '../../../../locode-shell/src/locode/client';
import { ChangePasswordModal } from '../../runtime/application_pages/ChangePasswordModal';
import './styles.css';
const { Header, Sider } = Layout;
type MenuTheme = 'dark' | 'light';
interface ApplicationHeaderProps {
  user?: LocodeSessionUser | undefined;
  onLogin?: (() => void) | undefined;
  onLogout: (localOnly?: boolean) => Promise<void>;
  onOpenAppearance?: (() => void) | undefined;
  onOpenFeedback?: (() => void) | undefined;
  title?: string | undefined;
  navigation?: ReactNode | undefined;
  primaryColor?: string | undefined;
  projectDocumentsUrl?: string | undefined;
  actions?: ReactNode;
}

interface ResizableApplicationSiderProps {
  collapsed: boolean;
  menuTheme: MenuTheme;
  logoFileId?: string | undefined;
  onCollapse: (collapsed: boolean) => void;
  onResizeKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onResizeStart: (event: ReactPointerEvent<HTMLDivElement>) => void;
  title: string;
  width: number;
  children: ReactNode;
}
function resolveLogoPreviewUrl(logoFileId: string | undefined): string {
  return logoFileId
    ? `${resolveLocodeApiPrefix()}/file/download/preview/${encodeURIComponent(logoFileId)}`
    : '';
}

function SiderBrand({
  title,
  collapsed,
  logoFileId,
}: {
  title: string;
  collapsed: boolean;
  logoFileId?: string | undefined;
}) {
  useCurrentLocale();
  const logoSrc = resolveLogoPreviewUrl(logoFileId) || '/locode/logo.png';
  return (
    <div className="admin-sider-brand">
      <img
        alt={applicationsText('logo')}
        className="admin-sider-logo"
        src={logoSrc}
        onError={(event) => {
          (event.currentTarget as HTMLImageElement).style.display = 'none';
        }}
      />
      {!collapsed && <span className="admin-sider-title">{title}</span>}
    </div>
  );
}

export function ResizableApplicationSider({
  collapsed,
  menuTheme,
  logoFileId,
  onCollapse,
  onResizeKeyDown,
  onResizeStart,
  title,
  width,
  children,
}: ResizableApplicationSiderProps) {
  useCurrentLocale();
  return (
    <Sider
      className="admin-sider"
      collapsible
      collapsed={collapsed}
      collapsedWidth={64}
      onCollapse={onCollapse}
      theme={menuTheme}
      width={width}
    >
      <SiderBrand title={title} collapsed={collapsed} logoFileId={logoFileId} />
      <div className="admin-sider-scroll">{children}</div>
      {!collapsed ? (
        <div
          aria-label={applicationsText('resizeMenu')}
          aria-orientation="vertical"
          className="admin-sider-resize-handle"
          role="separator"
          tabIndex={0}
          onKeyDown={onResizeKeyDown}
          onPointerDown={onResizeStart}
        />
      ) : null}
    </Sider>
  );
}

export function renderMenuSkeleton() {
  return (
    <div className="admin-menu-skeleton">
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton.Button active block key={i} size="medium" style={{ borderRadius: 6 }} />
      ))}
    </div>
  );
}

export function ApplicationHeader({
  user,
  onLogout,
  onLogin,
  onOpenAppearance,
  onOpenFeedback,
  title,
  navigation,
  primaryColor = '#2563eb',
  projectDocumentsUrl,
  actions,
}: ApplicationHeaderProps) {
  useCurrentLocale();
  const [changePwdOpen, setChangePwdOpen] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);

  const avatarUrl = useMemo(() => resolveLocodeUserAvatarUrl(user), [user]);

  const handleLogout = useCallback(async () => {
    setLogoutLoading(true);
    try {
      await onLogout();
    } catch {
      message.error(applicationsText('signOutFailed'));
    } finally {
      setLogoutLoading(false);
    }
  }, [onLogout]);

  const userDropdownItems: ItemType<MenuItemType>[] = [
    {
      key: 'change-password',
      icon: <KeyOutlined />,
      label: applicationsText('changePassword'),
      onClick: () => setChangePwdOpen(true),
    },
    ...(onOpenAppearance
      ? [
          {
            key: 'appearance',
            icon: <SettingOutlined />,
            label: applicationsText('themeSettings'),
            onClick: onOpenAppearance,
          },
        ]
      : []),
    ...(onOpenFeedback
      ? [
          {
            key: 'issue-feedback',
            icon: <BugOutlined />,
            label: applicationsText('issueFeedback'),
            onClick: onOpenFeedback,
          },
        ]
      : []),
    { type: 'divider' },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: logoutLoading ? applicationsText('signingOut') : applicationsText('signOut'),
      danger: true,
      onClick: () => void handleLogout(),
    },
  ];

  return (
    <>
      <Header className="application-chrome admin-header">
        <div className="admin-header-left">
          {title ? <span className="admin-header-title">{title}</span> : null}
          {navigation ? <div className="admin-header-navigation">{navigation}</div> : null}
        </div>

        <div className="admin-header-right">
          {actions}
          <ApplicationsLanguageSelector />
          {projectDocumentsUrl && (
            <Button
              aria-label={applicationsText('projectDocuments')}
              className="admin-header-documents"
              href={projectDocumentsUrl}
              icon={<QuestionCircleOutlined />}
              rel="noopener noreferrer"
              target="_blank"
              title={applicationsText('projectDocuments')}
              type="text"
            />
          )}
          {!user ? (
            <Button onClick={onLogin}>{applicationsText('signIn')}</Button>
          ) : (
            <Dropdown
              menu={{ items: userDropdownItems }}
              placement="bottomRight"
              trigger={['click']}
            >
              <div className="admin-user-trigger">
                <Avatar size={30} src={avatarUrl} style={{ background: primaryColor }}>
                  {Array.from(user?.displayName?.trim() || '?')[0]}
                </Avatar>
                <span className="admin-user-name">{user?.displayName}</span>
                <DownOutlined style={{ fontSize: 11, color: '#9ca3af' }} />
              </div>
            </Dropdown>
          )}
        </div>
      </Header>

      <ChangePasswordModal
        open={changePwdOpen}
        onClose={() => setChangePwdOpen(false)}
        onPasswordChanged={() => onLogout(true)}
      />
    </>
  );
}
