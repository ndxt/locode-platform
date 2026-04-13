import { useMemo } from 'react';
import { message, Spin } from 'antd';
import { useDialog } from '@shenbi/editor-ui';
import { PreviewShellApp } from '../../preview/src/App';
import { parseLocodeShellContext } from './locode/context';
import { useLocodePreviewHost } from './locode/useLocodePreviewHost';

const LOCODE_SHELL_WORKSPACE_ID = 'shenbi-locode-shell';

export function App() {
  const context = useMemo(() => parseLocodeShellContext(), []);
  const { custom, closeCustom, DialogPortal } = useDialog();
  const { auth, previewShellProps } = useLocodePreviewHost({
    context,
    custom,
    closeCustom,
    notifyWarning: message.warning,
  });

  const previewProps = {
    workspaceId: LOCODE_SHELL_WORKSPACE_ID,
    ...(context.projectId !== undefined ? { projectId: context.projectId } : {}),
    disableProjectChrome: false,
    enableGitlabSync: true,
    ...(previewShellProps.title !== undefined ? { title: previewShellProps.title } : {}),
    ...(previewShellProps.subtitle !== undefined ? { subtitle: previewShellProps.subtitle } : {}),
    ...(previewShellProps.userName !== undefined ? { userName: previewShellProps.userName } : {}),
    ...(previewShellProps.userAvatarUrl !== undefined
      ? { userAvatarUrl: previewShellProps.userAvatarUrl }
      : {}),
    ...(previewShellProps.vfsAdapter !== undefined ? { vfsAdapter: previewShellProps.vfsAdapter } : {}),
    onLogout: previewShellProps.onLogout,
    onCreateProject: previewShellProps.onCreateProject,
    backendApplications: previewShellProps.backendApplications,
  } satisfies React.ComponentProps<typeof PreviewShellApp>;

  return (
    <>
      {auth.state.status === 'authenticated' ? (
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
