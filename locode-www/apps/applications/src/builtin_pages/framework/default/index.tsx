import { type ReactNode, type CSSProperties } from 'react';
import { Layout, Menu } from 'antd';
import { ApplicationOutlet } from '@shenbi/locode-runtime-components';
import { applicationsText } from '../../../i18n';
import {
  ApplicationHeader,
  ResizableApplicationSider,
  renderMenuSkeleton,
} from '../../shared/ApplicationChrome';
import './styles.css';
const { Content } = Layout;
export function DefaultFramework({
  layoutClassName,
  layoutStyle,
  showIm,
  imPlacement,
  isTopNavigation,
  collapsed,
  logoFileId,
  sideMenuTheme,
  setCollapsed,
  handleResizeKeyDown,
  handleResizeStart,
  applicationName,
  siderWidth,
  menuLoading,
  menuItems,
  openKeys,
  menuPageId,
  menuSelectedKeys,
  handleRuntimeMenuClick,
  setOpenKeys,
  setImHeaderContainer,
  topMenuTheme,
  settings,
  user,
  onLogout,
  onLogin,
  setAppearanceOpen,
  feedbackAvailable,
  setFeedbackSession,
  feedbackScope,
  children,
}: DefaultFrameworkProps) {
  return (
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
        <ResizableApplicationSider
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
              selectedKeys={menuSelectedKeys ?? (menuPageId ? [`page-${menuPageId}`] : [])}
              theme={sideMenuTheme}
              onClick={({ key }) => handleRuntimeMenuClick(String(key))}
              onOpenChange={(keys) => setOpenKeys(keys.map(String))}
            />
          )}
        </ResizableApplicationSider>
      ) : null}

      <Layout className="admin-body">
        <ApplicationHeader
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
                selectedKeys={menuSelectedKeys ?? (menuPageId ? [`page-${menuPageId}`] : [])}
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
          onLogin={onLogin}
          onOpenAppearance={() => setAppearanceOpen(true)}
          onOpenFeedback={
            feedbackAvailable ? () => setFeedbackSession({ scope: feedbackScope }) : undefined
          }
        />
        <Content className="admin-content application-runtime-content">
          <div className="application-runtime-card">
            <ApplicationOutlet />
          </div>
        </Content>
      </Layout>
      {children}
    </Layout>
  );
}
export interface DefaultFrameworkProps {
  configuration?: Record<string, unknown> | undefined;
  layoutClassName: string;
  layoutStyle: React.CSSProperties;
  showIm: boolean;
  imPlacement: import('@shenbi/im/config').ApplicationImPlacement;
  isTopNavigation: boolean;
  collapsed: boolean;
  logoFileId: string | undefined;
  sideMenuTheme: 'dark' | 'light';
  setCollapsed: (value: boolean) => void;
  handleResizeKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
  handleResizeStart: (event: React.PointerEvent<HTMLDivElement>) => void;
  applicationName: string | undefined;
  siderWidth: number;
  menuLoading: boolean;
  menuItems: NonNullable<import('antd').MenuProps['items']>;
  openKeys: string[];
  currentPageId: string | undefined;
  menuPageId: string | undefined;
  menuSelectedKeys?: string[] | undefined;
  handleRuntimeMenuClick: (key: string) => void;
  setOpenKeys: (keys: string[]) => void;
  setImHeaderContainer: (node: HTMLDivElement | null) => void;
  topMenuTheme: 'dark' | 'light';
  settings: import('../../../runtime/application_pages/application-layout-settings').ApplicationLayoutSettings;
  user: import('../../../../../locode-shell/src/locode/auth').LocodeSessionUser | undefined;
  onLogout: () => Promise<void>;
  onLogin: (() => void) | undefined;
  setAppearanceOpen: (value: boolean) => void;
  feedbackAvailable: boolean;
  setFeedbackSession: (value: { scope: string }) => void;
  feedbackScope: string;
  children: ReactNode;
}
