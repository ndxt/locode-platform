import { useEffect, useMemo, useState } from 'react';
import { Alert, Spin } from 'antd';
import { useDialog } from '@shenbi/editor-ui';
import { PreviewShellApp } from '../../preview/src/App';
import { parseLocodeShellContext } from './locode/context';
import { LocodeBackendVfsAdapter } from './locode/backend-vfs';
import { LocodeLoginDialog } from './locode/LocodeLoginDialog';
import { useLocodeAuth } from './locode/auth';

const LOCODE_SHELL_WORKSPACE_ID = 'shenbi-locode-shell';

export function App() {
  const context = useMemo(() => parseLocodeShellContext(), []);
  const { custom, closeCustom, DialogPortal } = useDialog();
  const auth = useLocodeAuth(context);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const vfs = useMemo(
    () => (context && auth.state.status === 'authenticated'
      ? new LocodeBackendVfsAdapter(context)
      : null),
    [auth.state.status, context],
  );

  if (!context) {
    return (
      <div style={{ padding: 24 }}>
        <Alert
          type="error"
          showIcon
          message="缺少 locode 上下文参数"
          description="请从应用模块树中的页面或接口入口打开后台编辑器。"
        />
      </div>
    );
  }

  useEffect(() => {
    if (auth.state.status === 'unauthenticated') {
      custom({
        closable: false,
        maskClosable: false,
        showCloseButton: false,
        maxWidth: 460,
        content: (
          <LocodeLoginDialog
            open
            loading={loginSubmitting}
            fixedDirectoryId={auth.fixedDirectoryId}
            onRefreshCaptcha={auth.loadCaptcha}
            onSubmit={async (payload) => {
              setLoginSubmitting(true);
              try {
                const success = await auth.login(payload);
                if (!success) {
                  throw new Error('登录失败，请检查账号信息后重试');
                }
                closeCustom();
              } finally {
                setLoginSubmitting(false);
              }
            }}
          />
        ),
      });
      return;
    }
    if (auth.state.status === 'authenticated') {
      closeCustom();
    }
  }, [
    auth.fixedDirectoryId,
    auth.loadCaptcha,
    auth.login,
    auth.state.status,
    closeCustom,
    custom,
    loginSubmitting,
  ]);

  const previewProps = {
    workspaceId: LOCODE_SHELL_WORKSPACE_ID,
    ...(vfs ? { vfsAdapter: vfs } : {}),
    projectId: context.projectId,
    title: context.appName || context.applicationId,
    disableProjectChrome: true,
    enableGitlabSync: false,
    ...(auth.state.user ? { userName: auth.state.user.displayName } : {}),
    ...(auth.state.user?.avatarUrl ? { userAvatarUrl: auth.state.user.avatarUrl } : {}),
    onLogout: () => {
      void auth.logout();
    },
    ...(context.moduleName || context.resourceTypeLabel
      ? { subtitle: context.moduleName || context.resourceTypeLabel }
      : {}),
    ...(context.fileId ? { autoOpenFileId: context.fileId } : {}),
  } satisfies React.ComponentProps<typeof PreviewShellApp>;

  return (
    <>
      {auth.state.status === 'authenticated' && vfs ? (
        <PreviewShellApp {...previewProps} />
      ) : (
        <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Spin
            size="large"
            tip={auth.state.status === 'checking' ? '正在校验乐扣登录状态...' : '请先登录乐扣后台...'}
          />
        </div>
      )}
      {DialogPortal}
    </>
  );
}
