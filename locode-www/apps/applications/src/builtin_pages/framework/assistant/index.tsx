import { useEffect, useId, useState, type CSSProperties } from 'react';
import { AppstoreOutlined, DownOutlined } from '@ant-design/icons';
import { Button, Dropdown, Layout, Segmented, theme } from 'antd';
import { ResizableSplitPane } from '@shenbi/editor-ui/resizable-split-pane';
import { useCurrentLocale } from '@shenbi/i18n';
import { ApplicationOutlet } from '@shenbi/locode-runtime-components';
import { applicationsText } from '../../../i18n';
import { ApplicationHeader } from '../../shared/ApplicationChrome';
import type { BuiltinFrameworkProps } from '../types';
import { MAX_CHAT_SHARE, MIN_CHAT_SHARE, useAssistantChatShare } from './useAssistantChatShare';
import './styles.css';

export function AssistantFramework({
  layoutClassName,
  layoutStyle,
  showIm,
  imPlacement,
  applicationId,
  topUnit,
  applicationName,
  projectDocumentsUrl,
  menuLoading,
  menuItems,
  menuSelectedKeys,
  handleRuntimeMenuClick,
  setImHeaderContainer,
  settings,
  user,
  onLogout,
  onLogin,
  setAppearanceOpen,
  feedbackAvailable,
  setFeedbackSession,
  feedbackScope,
  agentWorkspace,
  currentPageId,
  children,
}: BuiltinFrameworkProps) {
  useCurrentLocale();
  const { token } = theme.useToken();
  const chatId = useId();
  const [savedShare, commitChatShare] = useAssistantChatShare(
    applicationId,
    topUnit,
    user?.userCode,
  );
  const businessRequest = agentWorkspace?.businessRequest;
  const [pane, setPane] = useState<'assistant' | 'business'>(
    currentPageId ? 'business' : 'assistant',
  );
  useEffect(() => {
    if (currentPageId || businessRequest) setPane('business');
  }, [currentPageId, businessRequest]);

  const businessPane = (
    <section
      className="assistant-framework-business"
      aria-label={applicationsText('assistantFrameworkWorkspace')}
    >
      <ApplicationOutlet style={{ height: '100%', minHeight: 0 }} />
    </section>
  );

  return (
    <Layout
      className={`${layoutClassName} assistant-framework`}
      style={
        {
          ...layoutStyle,
          '--assistant-framework-surface': token.colorBgContainer,
          '--assistant-framework-border': token.colorBorderSecondary,
          '--assistant-framework-accent': token.colorPrimary,
          '--assistant-framework-text': token.colorText,
        } as CSSProperties
      }
    >
      <ApplicationHeader
        title={applicationName ?? applicationsText('locodePlatform')}
        navigation={
          <Dropdown
            trigger={['click']}
            menu={{
              items: menuItems,
              selectedKeys: menuSelectedKeys ?? [],
              onClick: ({ key }) => handleRuntimeMenuClick(key),
            }}
          >
            <Button
              type="text"
              icon={<AppstoreOutlined />}
              loading={menuLoading}
              disabled={!menuItems.length}
            >
              {applicationsText('assistantFrameworkBusinessMenu')} <DownOutlined />
            </Button>
          </Dropdown>
        }
        actions={
          showIm && imPlacement === 'header' ? (
            <div className="admin-header-action-slot" ref={setImHeaderContainer} />
          ) : undefined
        }
        primaryColor={settings.primaryColor}
        projectDocumentsUrl={projectDocumentsUrl}
        user={user}
        onLogout={onLogout}
        onLogin={onLogin}
        onOpenAppearance={() => setAppearanceOpen(true)}
        onOpenFeedback={
          feedbackAvailable ? () => setFeedbackSession({ scope: feedbackScope }) : undefined
        }
      />

      {agentWorkspace && (
        <div className="assistant-framework-pane-switch">
          <Segmented
            block
            aria-label={applicationsText('assistantFrameworkWorkspace')}
            options={[
              { value: 'assistant', label: applicationsText('assistantFrameworkConversation') },
              { value: 'business', label: applicationsText('assistantFrameworkWorkspace') },
            ]}
            value={pane}
            onChange={setPane}
          />
        </div>
      )}
      <div
        className="assistant-framework-panes"
        data-pane={agentWorkspace ? pane : 'business-only'}
      >
        {agentWorkspace ? (
          <ResizableSplitPane
            className="assistant-framework-split"
            resizerLabel={applicationsText('assistantFrameworkResize')}
            resizerControls={chatId}
            leftShare={{
              value: savedShare,
              min: MIN_CHAT_SHARE,
              max: MAX_CHAT_SHARE,
              onCommit: commitChatShare,
            }}
          >
            <aside
              id={chatId}
              className="assistant-framework-chat"
              aria-label={applicationsText('assistantFrameworkTitle')}
            >
              {agentWorkspace.assistant}
            </aside>
            {businessPane}
          </ResizableSplitPane>
        ) : (
          businessPane
        )}
      </div>
      {children}
    </Layout>
  );
}
