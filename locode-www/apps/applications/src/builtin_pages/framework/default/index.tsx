import type { CSSProperties } from 'react';
import { Layout, Menu } from 'antd';
import { ApplicationOutlet } from '@shenbi/locode-runtime-components';
import { applicationsText } from '../../../i18n';
import {
  ApplicationHeader,
  ResizableApplicationSider,
  renderMenuSkeleton,
} from '../../shared/ApplicationChrome';
import type { BuiltinFrameworkProps } from '../types';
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
  projectDocumentsUrl,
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
}: BuiltinFrameworkProps) {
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
          projectDocumentsUrl={projectDocumentsUrl}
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
