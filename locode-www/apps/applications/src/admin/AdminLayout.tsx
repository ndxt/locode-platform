import { ApplicationsLanguageSelector } from '../locale';
import { applicationsText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import * as AntdIcons from '@ant-design/icons';
import {
  AppstoreOutlined,
  DownOutlined,
  KeyOutlined,
  LogoutOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import {
  Avatar,
  ConfigProvider,
  Dropdown,
  Layout,
  Menu,
  Skeleton,
  Typography,
  message,
  theme as antdTheme,
  type ThemeConfig,
} from 'antd';
import type { ItemType, MenuItemType } from 'antd/es/menu/interface';
import zhCN from 'antd/locale/zh_CN';
import { useLocation, useNavigate } from 'react-router-dom';
import type { LocodeSessionUser } from '../../../locode-shell/src/locode/auth';
import { resolveLocodeUserAvatarUrl } from '../../../locode-shell/src/locode/auth';
import { LocodeApiClient, resolveLocodeApiPrefix } from '../../../locode-shell/src/locode/client';
import { ApplicationSettingsDrawer } from './ApplicationSettingsDrawer';
import { ChangePasswordModal } from './ChangePasswordModal';
import {
  readApplicationLayoutSettings,
  writeApplicationLayoutSettings,
  normalizeApplicationLayoutSettings,
  type ApplicationLayoutSettings,
} from './application-layout-settings';
import {
  findApplicationMenuOpenKeysByPageId,
  getApplicationMenuModuleKey,
  getApplicationRootMenuModules,
  groupApplicationMenuModulesByParent,
  loadApplicationMenuModules,
  type ApplicationMenuModule,
} from './application-menu';
import {
  buildRuntimeDraftPreviewSearch,
  buildRuntimePagePath,
  isRuntimeDraftPreviewSearch,
} from '../runtime/runtime-router';
import './admin.css';
import type { ApplicationImPlacement } from '@shenbi/im/config';

const ApplicationIm = lazy(() => import('../im/ApplicationIm'));

const { Header, Sider, Content } = Layout;
const SIDER_WIDTH_STORAGE_KEY = 'locode:applications:sider-width';
const DEFAULT_SIDER_WIDTH = 220;
const MIN_SIDER_WIDTH = 200;
const MAX_SIDER_WIDTH = 360;
const DEFAULT_DARK_MENU_BACKGROUND = '#0f172a';
const DEFAULT_LIGHT_MENU_BACKGROUND = '#ffffff';

type MenuTheme = 'dark' | 'light';
type AdminLayoutStyle = CSSProperties & {
  '--applications-primary-color': string;
  '--applications-menu-background': string;
};

function resolveMenuBackground(settings: ApplicationLayoutSettings): string {
  if (settings.menuBackground !== 'auto') {
    return settings.menuBackground;
  }
  return settings.pageStyle === 'light'
    ? DEFAULT_LIGHT_MENU_BACKGROUND
    : DEFAULT_DARK_MENU_BACKGROUND;
}

function getMenuTheme(settings: ApplicationLayoutSettings): MenuTheme {
  return resolveMenuBackground(settings) === DEFAULT_LIGHT_MENU_BACKGROUND ? 'light' : 'dark';
}

function createAdminTheme(settings: ApplicationLayoutSettings): ThemeConfig {
  const darkShell = settings.pageStyle === 'dark';
  const menuBackground = resolveMenuBackground(settings);
  return {
    algorithm: darkShell ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: settings.primaryColor,
    },
    components: {
      Menu: {
        itemHeight: 36,
        itemBorderRadius: 6,
        itemMarginBlock: 3,
        itemMarginInline: 4,
        darkItemBg: menuBackground,
        darkSubMenuItemBg: menuBackground,
        darkItemHoverBg: '#1e293b',
        darkItemSelectedBg: settings.primaryColor,
        darkItemColor: 'rgba(226, 232, 240, 0.78)',
        darkItemHoverColor: '#fff',
        darkItemSelectedColor: '#fff',
      },
    },
  };
}

function getAdminLayoutClassName(settings: ApplicationLayoutSettings): string {
  return [
    'admin-layout',
    `admin-layout-style-${settings.pageStyle}`,
    `admin-layout-nav-${settings.navigationMode}`,
    `admin-layout-content-${settings.contentWidth}`,
    `admin-layout-menu-${getMenuTheme(settings)}`,
    settings.fixedHeader ? 'admin-layout-fixed-header' : '',
    settings.navigationMode === 'side' && settings.fixedSidebar ? 'admin-layout-fixed-sider' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function getAdminLayoutStyle(settings: ApplicationLayoutSettings): AdminLayoutStyle {
  return {
    '--applications-primary-color': settings.primaryColor,
    '--applications-menu-background': resolveMenuBackground(settings),
  };
}

function getSideMenuTheme(settings: ApplicationLayoutSettings): MenuTheme {
  return getMenuTheme(settings);
}

function getTopMenuTheme(settings: ApplicationLayoutSettings): MenuTheme {
  return getMenuTheme(settings);
}

function useApplicationLayoutSettings(): [
  ApplicationLayoutSettings,
  (settings: ApplicationLayoutSettings) => void,
] {
  const [settings, setSettings] = useState(readApplicationLayoutSettings);

  const updateSettings = useCallback((nextSettings: ApplicationLayoutSettings) => {
    const normalizedSettings = normalizeApplicationLayoutSettings(nextSettings);
    setSettings(normalizedSettings);
    writeApplicationLayoutSettings(normalizedSettings);
  }, []);

  return [settings, updateSettings];
}

interface AdminLayoutProps {
  user: LocodeSessionUser;
  onLogout: () => Promise<void>;
}

interface AdminHeaderProps {
  user: LocodeSessionUser;
  onLogout: () => Promise<void>;
  onOpenAppearance?: (() => void) | undefined;
  title?: string | undefined;
  navigation?: ReactNode | undefined;
  primaryColor?: string | undefined;
  actions?: ReactNode;
}

interface ApplicationRuntimeLayoutProps {
  imEnabled?: boolean | undefined;
  imPlacement?: ApplicationImPlacement | undefined;
  topUnit?: string | undefined;
  user: LocodeSessionUser;
  onLogout: () => Promise<void>;
  applicationId?: string | undefined;
  applicationName?: string | undefined;
  logoFileId?: string | undefined;
  currentPageId?: string | undefined;
  onCurrentMenuNameChange?: ((menuName: string | undefined) => void) | undefined;
  children: ReactNode;
}

interface ResizableAdminSiderProps {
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

interface AppInfo {
  applicationId: string;
  appName: string;
}

const client = new LocodeApiClient();
type AntdIconComponent = ComponentType<{ className?: string; style?: CSSProperties }>;
const iconRegistry = AntdIcons as unknown as Record<string, AntdIconComponent | undefined>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function clampSiderWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return DEFAULT_SIDER_WIDTH;
  }
  return Math.min(MAX_SIDER_WIDTH, Math.max(MIN_SIDER_WIDTH, Math.round(width)));
}

function readStoredSiderWidth(): number {
  if (typeof window === 'undefined') {
    return DEFAULT_SIDER_WIDTH;
  }
  try {
    const storedValue = window.localStorage.getItem(SIDER_WIDTH_STORAGE_KEY);
    if (storedValue === null) {
      return DEFAULT_SIDER_WIDTH;
    }
    const storedWidth = Number(storedValue);
    return Number.isFinite(storedWidth) ? clampSiderWidth(storedWidth) : DEFAULT_SIDER_WIDTH;
  } catch {
    return DEFAULT_SIDER_WIDTH;
  }
}

function useResizableSiderWidth(): [
  number,
  (event: ReactPointerEvent<HTMLDivElement>) => void,
  (event: KeyboardEvent<HTMLDivElement>) => void,
] {
  const [siderWidth, setSiderWidth] = useState(readStoredSiderWidth);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDER_WIDTH_STORAGE_KEY, String(siderWidth));
    } catch {
      // Ignore storage failures; dragging should still work for the current session.
    }
  }, [siderWidth]);

  const handleResizeStart = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();

      const startX = event.clientX;
      const startWidth = siderWidth;
      const previousCursor = document.body.style.cursor;
      const previousUserSelect = document.body.style.userSelect;

      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const handlePointerMove = (moveEvent: PointerEvent) => {
        setSiderWidth(clampSiderWidth(startWidth + moveEvent.clientX - startX));
      };

      const cleanup = () => {
        document.removeEventListener('pointermove', handlePointerMove);
        document.removeEventListener('pointerup', cleanup);
        document.removeEventListener('pointercancel', cleanup);
        document.body.style.cursor = previousCursor;
        document.body.style.userSelect = previousUserSelect;
      };

      document.addEventListener('pointermove', handlePointerMove);
      document.addEventListener('pointerup', cleanup);
      document.addEventListener('pointercancel', cleanup);
    },
    [siderWidth],
  );

  const handleResizeKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 10 : -10;
    setSiderWidth((currentWidth) => clampSiderWidth(currentWidth + delta));
  }, []);

  return [siderWidth, handleResizeStart, handleResizeKeyDown];
}

async function loadApplications(): Promise<AppInfo[]> {
  const data = await client.request<unknown>('/app/info');
  const dataRecord = isRecord(data) ? data : undefined;
  const list = Array.isArray(data)
    ? data
    : dataRecord && Array.isArray(dataRecord.list)
      ? dataRecord.list
      : [];
  return (list as unknown[])
    .filter(isRecord)
    .map((item) => ({
      applicationId: String(item.applicationId ?? item.id ?? ''),
      appName: String(item.appName ?? item.name ?? applicationsText('unnamedApplication')),
    }))
    .filter((item) => item.applicationId);
}

function renderMenuIcon(iconUri: string | undefined): ReactNode {
  if (!iconUri) {
    return undefined;
  }
  const Icon = iconRegistry[iconUri];
  return Icon ? <Icon /> : undefined;
}

function buildModuleMenuItems(
  modules: ApplicationMenuModule[],
  applicationId?: string | undefined,
): ItemType<MenuItemType>[] {
  const childrenByParent = groupApplicationMenuModulesByParent(modules, applicationId);

  const toItem = (moduleInfo: ApplicationMenuModule): ItemType<MenuItemType> => {
    const children = childrenByParent.get(moduleInfo.moduleId) ?? [];
    const key = getApplicationMenuModuleKey(moduleInfo);
    return {
      key,
      icon: renderMenuIcon(moduleInfo.iconUri),
      label: moduleInfo.moduleName,
      disabled: !moduleInfo.pageCode && children.length === 0,
      children: children.length > 0 ? children.map(toItem) : undefined,
    };
  };

  return getApplicationRootMenuModules(modules, applicationId, childrenByParent).map(toItem);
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

function ResizableAdminSider({
  collapsed,
  menuTheme,
  logoFileId,
  onCollapse,
  onResizeKeyDown,
  onResizeStart,
  title,
  width,
  children,
}: ResizableAdminSiderProps) {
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

function renderMenuSkeleton() {
  return (
    <div className="admin-menu-skeleton">
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton.Button active block key={i} size="medium" style={{ borderRadius: 6 }} />
      ))}
    </div>
  );
}

export function AdminLayout({ user, onLogout }: AdminLayoutProps) {
  const locale = useCurrentLocale();
  const [collapsed, setCollapsed] = useState(false);
  const [siderWidth, handleResizeStart, handleResizeKeyDown] = useResizableSiderWidth();
  const [menuItems, setMenuItems] = useState<ItemType<MenuItemType>[]>([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [settings, setSettings] = useApplicationLayoutSettings();
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const themeConfig = useMemo(() => createAdminTheme(settings), [settings]);
  const layoutClassName = useMemo(() => getAdminLayoutClassName(settings), [settings]);
  const layoutStyle = useMemo(() => getAdminLayoutStyle(settings), [settings]);
  const sideMenuTheme = getSideMenuTheme(settings);
  const topMenuTheme = getTopMenuTheme(settings);
  const isTopNavigation = settings.navigationMode === 'top';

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
              const modules = await loadApplicationMenuModules(app.applicationId);
              if (!cancelled) {
                children = modules.map((mod) => ({
                  key: `module-${mod.moduleId}`,
                  icon: renderMenuIcon(mod.iconUri),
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

  const today = new Date().toLocaleDateString(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  return (
    <ConfigProvider theme={themeConfig}>
      <Layout className={layoutClassName} style={layoutStyle}>
        {!isTopNavigation ? (
          <ResizableAdminSider
            collapsed={collapsed}
            menuTheme={sideMenuTheme}
            onCollapse={setCollapsed}
            onResizeKeyDown={handleResizeKeyDown}
            onResizeStart={handleResizeStart}
            title={applicationsText('locodePlatform')}
            width={siderWidth}
          >
            {menuLoading ? (
              renderMenuSkeleton()
            ) : (
              <Menu
                className="admin-sider-menu"
                inlineIndent={16}
                items={menuItems}
                mode="inline"
                theme={sideMenuTheme}
              />
            )}
          </ResizableAdminSider>
        ) : null}

        <Layout className="admin-body">
          <AdminHeader
            navigation={
              isTopNavigation && !menuLoading ? (
                <Menu
                  className="admin-top-menu"
                  items={menuItems}
                  mode="horizontal"
                  theme={topMenuTheme}
                />
              ) : null
            }
            primaryColor={settings.primaryColor}
            title={isTopNavigation ? applicationsText('locodePlatform') : undefined}
            user={user}
            onLogout={onLogout}
            onOpenAppearance={() => setAppearanceOpen(true)}
          />
          <Content className="admin-content">
            <div className="admin-welcome">
              <Typography.Title className="admin-welcome-title" level={2}>
                {applicationsText('welcomeBack')}
                {user.displayName}
              </Typography.Title>
              <Typography.Text className="admin-welcome-sub" type="secondary">
                {today}
              </Typography.Text>
            </div>
          </Content>
        </Layout>
        <ApplicationSettingsDrawer
          open={appearanceOpen}
          onClose={() => setAppearanceOpen(false)}
          settings={settings}
          onChange={setSettings}
        />
      </Layout>
    </ConfigProvider>
  );
}

export function AdminHeader({
  user,
  onLogout,
  onOpenAppearance,
  title,
  navigation,
  primaryColor = '#2563eb',
  actions,
}: AdminHeaderProps) {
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
      <Header className="admin-header">
        <div className="admin-header-left">
          {title ? <span className="admin-header-title">{title}</span> : null}
          {navigation ? <div className="admin-header-navigation">{navigation}</div> : null}
        </div>

        <div className="admin-header-right">
          {actions}
          <ApplicationsLanguageSelector />
          <Dropdown menu={{ items: userDropdownItems }} placement="bottomRight" trigger={['click']}>
            <div className="admin-user-trigger">
              <Avatar size={30} src={avatarUrl} style={{ background: primaryColor }}>
                {Array.from(user.displayName?.trim() || '?')[0]}
              </Avatar>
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

export function ApplicationRuntimeLayout({
  user,
  onLogout,
  applicationId,
  applicationName,
  logoFileId,
  currentPageId,
  onCurrentMenuNameChange,
  children,
  imEnabled = false,
  imPlacement = 'right-bottom',
  topUnit,
}: ApplicationRuntimeLayoutProps) {
  useCurrentLocale();
  const showIm = Boolean(imEnabled && applicationId && topUnit && user.userCode);
  const [imHeaderContainer, setImHeaderContainer] = useState<HTMLDivElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [siderWidth, handleResizeStart, handleResizeKeyDown] = useResizableSiderWidth();
  const [menuItems, setMenuItems] = useState<ItemType<MenuItemType>[]>([]);
  const [modules, setModules] = useState<ApplicationMenuModule[]>([]);
  const [menuLoading, setMenuLoading] = useState(Boolean(applicationId));
  const [openKeys, setOpenKeys] = useState<string[]>([]);
  const [settings, setSettings] = useApplicationLayoutSettings();
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const themeConfig = useMemo(() => createAdminTheme(settings), [settings]);
  const layoutClassName = useMemo(() => getAdminLayoutClassName(settings), [settings]);
  const layoutStyle = useMemo(() => getAdminLayoutStyle(settings), [settings]);
  const sideMenuTheme = getSideMenuTheme(settings);
  const topMenuTheme = getTopMenuTheme(settings);
  const isTopNavigation = settings.navigationMode === 'top';
  const location = useLocation();
  const navigate = useNavigate();
  const draftPreviewSearch = buildRuntimeDraftPreviewSearch(
    isRuntimeDraftPreviewSearch(location.search),
  );

  useEffect(() => {
    if (!applicationId) {
      setMenuItems([]);
      setModules([]);
      setMenuLoading(false);
      return;
    }
    const currentApplicationId = applicationId;
    let cancelled = false;
    setMenuLoading(true);
    setModules([]);
    setMenuItems([]);
    onCurrentMenuNameChange?.(undefined);

    async function buildMenu() {
      try {
        const modules = await loadApplicationMenuModules(currentApplicationId);
        if (!cancelled) {
          setModules(modules);
          setMenuItems(buildModuleMenuItems(modules, currentApplicationId));
        }
      } catch {
        if (!cancelled) {
          setModules([]);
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
  }, [applicationId]);

  useEffect(() => {
    setOpenKeys(findApplicationMenuOpenKeysByPageId(modules, currentPageId));
  }, [currentPageId, modules]);

  useEffect(() => {
    const currentMenu = currentPageId
      ? modules.find((moduleInfo) => moduleInfo.pageCode === currentPageId)
      : undefined;
    onCurrentMenuNameChange?.(currentMenu?.moduleName);
  }, [currentPageId, modules, onCurrentMenuNameChange]);

  const handleRuntimeMenuClick = useCallback(
    (key: string) => {
      const pageId = key.startsWith('page-') ? key.slice(5) : '';
      if (pageId && pageId !== currentPageId) {
        navigate({
          pathname: buildRuntimePagePath(applicationId, pageId),
          search: draftPreviewSearch,
          hash: '',
        });
      }
    },
    [applicationId, currentPageId, draftPreviewSearch, navigate],
  );

  return (
    <ConfigProvider theme={themeConfig}>
      <Layout
        className={layoutClassName}
        style={
          {
            ...layoutStyle,
            '--locode-floating-right-bottom-offset':
              showIm && imPlacement === 'right-bottom'
                ? 'calc(68px + env(safe-area-inset-bottom, 0px))'
                : '0px',
            '--locode-floating-left-bottom-offset':
              showIm && imPlacement === 'left-bottom'
                ? 'calc(68px + env(safe-area-inset-bottom, 0px))'
                : '0px',
          } as CSSProperties
        }
      >
        {!isTopNavigation ? (
          <ResizableAdminSider
            collapsed={collapsed}
            logoFileId={logoFileId}
            menuTheme={sideMenuTheme}
            onCollapse={setCollapsed}
            onResizeKeyDown={handleResizeKeyDown}
            onResizeStart={handleResizeStart}
            title={applicationName ?? applicationsText('locodePlatform')}
            width={siderWidth}
          >
            {menuLoading ? (
              renderMenuSkeleton()
            ) : (
              <Menu
                className="admin-sider-menu"
                inlineIndent={16}
                items={menuItems}
                mode="inline"
                openKeys={collapsed ? [] : openKeys}
                selectedKeys={currentPageId ? [`page-${currentPageId}`] : []}
                theme={sideMenuTheme}
                onClick={({ key }) => handleRuntimeMenuClick(String(key))}
                onOpenChange={(keys) => setOpenKeys(keys.map(String))}
              />
            )}
          </ResizableAdminSider>
        ) : null}

        <Layout className="admin-body">
          <AdminHeader
            actions={
              showIm && imPlacement === 'header' ? (
                <div className="admin-header-action-slot" ref={setImHeaderContainer} />
              ) : null
            }
            navigation={
              isTopNavigation && !menuLoading ? (
                <Menu
                  className="admin-top-menu"
                  items={menuItems}
                  mode="horizontal"
                  selectedKeys={currentPageId ? [`page-${currentPageId}`] : []}
                  theme={topMenuTheme}
                  onClick={({ key }) => handleRuntimeMenuClick(String(key))}
                />
              ) : null
            }
            primaryColor={settings.primaryColor}
            title={
              isTopNavigation ? (applicationName ?? applicationsText('locodePlatform')) : undefined
            }
            user={user}
            onLogout={onLogout}
            onOpenAppearance={() => setAppearanceOpen(true)}
          />
          <Content className="admin-content application-runtime-content">
            <div className="application-runtime-card">{children}</div>
          </Content>
        </Layout>
        {showIm ? (
          <Suspense fallback={null}>
            <ApplicationIm
              key={`${user.userCode}:${topUnit}`}
              applicationId={applicationId!}
              topUnit={topUnit!}
              currentUserCode={user.userCode!}
              placement={imPlacement}
              headerContainer={imHeaderContainer}
            />
          </Suspense>
        ) : null}
        <ApplicationSettingsDrawer
          open={appearanceOpen}
          onClose={() => setAppearanceOpen(false)}
          settings={settings}
          onChange={setSettings}
        />
      </Layout>
    </ConfigProvider>
  );
}
