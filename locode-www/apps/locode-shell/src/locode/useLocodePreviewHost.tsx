import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { IndexedDBFileSystemAdapter, type VirtualFileSystemAdapter } from '@shenbi/editor-core';
import type { ActiveProjectConfig } from '../../../preview/src/constants';
import type { LocodeShellContext } from './context';
import { LocodeLoginDialog } from '../../../preview/src/locode/LocodeLoginDialog';
import { useLocodeAuth } from './auth';
import {
  createAndHydrateLocodeApplication,
  ensureLocodeFileModule,
  listLocodeApplications,
} from './application';
import type { LocodeApplicationListItem } from './application';
import { LocodeApiClient } from './client';
import { LocodeSyncedVfsAdapter } from './synced-vfs';

interface LocodeDialogOptions {
  closable?: boolean;
  maskClosable?: boolean;
  showCloseButton?: boolean;
  maxWidth?: number;
  content: React.ReactNode;
}

interface UseLocodePreviewHostOptions {
  context: LocodeShellContext;
  custom: (options: LocodeDialogOptions) => void;
  closeCustom: () => void;
  notifyWarning: (message: string) => void;
}

export interface LocodePreviewHostBindings {
  auth: ReturnType<typeof useLocodeAuth>;
  previewShellProps: {
    title?: string | undefined;
    subtitle?: string | undefined;
    userName?: string | undefined;
    userAvatarUrl?: string | undefined;
    vfsAdapter?: VirtualFileSystemAdapter | undefined;
    onLogout: () => void;
    onCreateProject: (config: ActiveProjectConfig) => Promise<ActiveProjectConfig>;
    backendApplications: LocodeApplicationListItem[];
  };
}

export function useLocodePreviewHost({
  context,
  custom,
  closeCustom,
  notifyWarning,
}: UseLocodePreviewHostOptions): LocodePreviewHostBindings {
  const auth = useLocodeAuth(context);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [backendApplications, setBackendApplications] = useState<LocodeApplicationListItem[]>([]);
  const locodeClient = useMemo(() => new LocodeApiClient(), []);
  const latestTopUnitRef = useRef<string | undefined>(undefined);
  latestTopUnitRef.current = auth.state.loginInfo?.topUnit;
  const latestUserCodeRef = useRef<string | undefined>(undefined);
  latestUserCodeRef.current = auth.state.user?.userCode;
  const resolvedApplicationId = useMemo(() => {
    if (context.applicationId) {
      return context.applicationId;
    }
    if (
      context.projectId
      && context.projectId !== 'locode-shell'
      && !context.projectId.startsWith('local-')
      && !context.projectId.startsWith('gitlab-')
    ) {
      return context.projectId;
    }
    return undefined;
  }, [context.applicationId, context.projectId]);
  const locodeVfsAdapter = useMemo(() => {
    if (!resolvedApplicationId) {
      return undefined;
    }
    return new LocodeSyncedVfsAdapter({
      applicationId: resolvedApplicationId,
      client: locodeClient,
      baseVfs: new IndexedDBFileSystemAdapter(),
      getTopUnit: () => latestTopUnitRef.current,
      getUserCode: () => latestUserCodeRef.current,
    });
  }, [locodeClient, resolvedApplicationId]);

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
        ...(nextProjectId
          ? { id: nextProjectId, vfsProjectId: nextProjectId, applicationId: nextProjectId }
          : {}),
        ...(createdApp.appName ? { displayName: createdApp.appName } : {}),
      };
    } catch (error) {
      notifyWarning(
        error instanceof Error && error.message
          ? `应用创建失败，已保留本地项目：${error.message}`
          : '应用创建失败，已保留本地项目',
      );
      return config;
    }
  }, [auth.state.loginInfo?.topUnit, auth.state.user?.userCode, locodeClient, notifyWarning]);

  useEffect(() => {
    if (auth.state.status !== 'authenticated' || !resolvedApplicationId) {
      return;
    }
    let cancelled = false;
    void ensureLocodeFileModule(locodeClient, {
      applicationId: resolvedApplicationId,
      ...(auth.state.loginInfo?.topUnit ? { topUnit: auth.state.loginInfo.topUnit } : {}),
      ...(auth.state.user?.userCode ? { creator: auth.state.user.userCode } : {}),
      createTime: new Date().toISOString(),
    }).catch((error) => {
      if (!cancelled) {
        notifyWarning(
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
    locodeClient,
    notifyWarning,
    resolvedApplicationId,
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
          notifyWarning(
            error instanceof Error && error.message
              ? `后台项目列表加载失败：${error.message}`
              : '后台项目列表加载失败',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [auth.state.loginInfo?.topUnit, auth.state.status, locodeClient, notifyWarning]);

  const matchedBackendApplication = useMemo(
    () => backendApplications.find((application) => application.applicationId === resolvedApplicationId),
    [backendApplications, resolvedApplicationId],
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
    auth.ldapDirectories,
    auth.ldapDirectoriesLoading,
    auth.loadCaptcha,
    auth.login,
    auth.state.status,
    closeCustom,
    custom,
    loginSubmitting,
  ]);

  return {
    auth,
    previewShellProps: {
      ...(context.appName || matchedBackendApplication?.appName || resolvedApplicationId
        ? { title: context.appName || matchedBackendApplication?.appName || resolvedApplicationId }
        : {}),
      ...(context.moduleName || context.resourceTypeLabel
        ? { subtitle: context.moduleName || context.resourceTypeLabel }
        : {}),
      ...(auth.state.user?.displayName ? { userName: auth.state.user.displayName } : {}),
      ...(auth.state.user?.avatarUrl ? { userAvatarUrl: auth.state.user.avatarUrl } : {}),
      ...(locodeVfsAdapter ? { vfsAdapter: locodeVfsAdapter } : {}),
      onLogout: () => {
        void auth.logout();
      },
      onCreateProject: handleCreateLocodeProject,
      backendApplications,
    },
  };
}
