import { useCallback, useEffect, useMemo, useState } from 'react';
import { message, Spin } from 'antd';
import { useDialog } from '@shenbi/editor-ui';
import { PreviewShellApp } from '../../preview/src/App';
import type { ActiveProjectConfig } from '../../preview/src/constants';
import { parseLocodeShellContext } from './locode/context';
import { LocodeLoginDialog } from '../../preview/src/locode/LocodeLoginDialog';
import { useLocodeAuth } from './locode/auth';
import {
  createAndHydrateLocodeApplication,
  ensureLocodeFileModule,
  listLocodeApplications,
} from './locode/application';
import type { LocodeApplicationListItem } from './locode/application';
import { LocodeApiClient } from './locode/client';

const LOCODE_SHELL_WORKSPACE_ID = 'shenbi-locode-shell';

export function App() {
  const context = useMemo(() => parseLocodeShellContext(), []);
  const { custom, closeCustom, DialogPortal } = useDialog();
  const auth = useLocodeAuth(context);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [backendApplications, setBackendApplications] = useState<LocodeApplicationListItem[]>([]);
  const locodeClient = useMemo(() => new LocodeApiClient(), []);
  const handleCreateLocodeProject = useCallback(async (config: ActiveProjectConfig) => {
    try {
      const createdApp = await createAndHydrateLocodeApplication(locodeClient, {
        appName: config.projectName,
        ...(auth.state.loginInfo?.topUnit ? { topUnit: auth.state.loginInfo.topUnit } : {}),
        ...(auth.state.user?.userCode ? { creator: auth.state.user.userCode } : {}),
        createTime: new Date().toISOString(),
        ...(auth.state.user?.userCode ? { projectManager: auth.state.user.userCode } : {}),
      });
      const nextProjectId = createdApp.applicationId?.trim();
      return {
        ...config,
        ...(nextProjectId ? { id: nextProjectId, vfsProjectId: nextProjectId, applicationId: nextProjectId } : {}),
        ...(createdApp.appName ? { displayName: createdApp.appName } : {}),
      };
    } catch (error) {
      message.warning(
        error instanceof Error && error.message
          ? `应用创建失败，已保留本地项目：${error.message}`
          : '应用创建失败，已保留本地项目',
      );
      return config;
    }
  }, [auth.state.loginInfo?.topUnit, auth.state.user?.userCode, locodeClient]);
  useEffect(() => {
    if (auth.state.status !== 'authenticated' || !context.applicationId) {
      return;
    }
    let cancelled = false;
    void ensureLocodeFileModule(locodeClient, {
      applicationId: context.applicationId,
      ...(auth.state.loginInfo?.topUnit ? { topUnit: auth.state.loginInfo.topUnit } : {}),
      ...(auth.state.user?.userCode ? { creator: auth.state.user.userCode } : {}),
      createTime: new Date().toISOString(),
    }).catch((error) => {
      if (!cancelled) {
        message.warning(
          error instanceof Error && error.message
            ? `文件模块初始化失败：${error.message}`
            : '文件模块初始化失败',
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    auth.state.loginInfo?.topUnit,
    auth.state.status,
    auth.state.user?.userCode,
    context.applicationId,
    locodeClient,
  ]);
  useEffect(() => {
    if (auth.state.status !== 'authenticated' || !auth.state.loginInfo?.topUnit) {
      setBackendApplications([]);
      return;
    }
    let cancelled = false;
    void listLocodeApplications(locodeClient, { topUnit: auth.state.loginInfo.topUnit })
      .then((applications) => {
        if (!cancelled) {
          setBackendApplications(applications);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setBackendApplications([]);
          message.warning(
            error instanceof Error && error.message
              ? `后台项目列表加载失败：${error.message}`
              : '后台项目列表加载失败',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [auth.state.loginInfo?.topUnit, auth.state.status, locodeClient]);
  const matchedBackendApplication = useMemo(
    () => backendApplications.find((application) => application.applicationId === context.applicationId),
    [backendApplications, context.applicationId],
  );

  useEffect(() => {
    if (auth.state.status === 'unauthenticated') {
      custom({
        closable: false,
        maskClosable: false,
        showCloseButton: false,
        maxWidth: 480,
        content: (
          <LocodeLoginDialog
            open
            loading={loginSubmitting}
            onRefreshCaptcha={auth.loadCaptcha}
            ldapDirectories={auth.ldapDirectories}
            ldapDirectoriesLoading={auth.ldapDirectoriesLoading}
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
    auth.loadCaptcha,
    auth.login,
    auth.ldapDirectories,
    auth.ldapDirectoriesLoading,
    auth.state.status,
    closeCustom,
    custom,
    loginSubmitting,
  ]);

  const previewProps = {
    workspaceId: LOCODE_SHELL_WORKSPACE_ID,
    projectId: context.projectId,
    ...(context.appName || matchedBackendApplication?.appName || context.applicationId
      ? { title: context.appName || matchedBackendApplication?.appName || context.applicationId }
      : {}),
    disableProjectChrome: false,
    enableGitlabSync: false,
    ...(auth.state.user ? { userName: auth.state.user.displayName } : {}),
    ...(auth.state.user?.avatarUrl ? { userAvatarUrl: auth.state.user.avatarUrl } : {}),
    onLogout: () => {
      void auth.logout();
    },
    onCreateProject: handleCreateLocodeProject,
    backendApplications,
    ...(context.moduleName || context.resourceTypeLabel
      ? { subtitle: context.moduleName || context.resourceTypeLabel }
      : {}),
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
