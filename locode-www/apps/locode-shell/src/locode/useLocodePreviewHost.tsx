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
  ensureLocodeFlowModule,
  listLocodeApplications,
} from './application';
import type { LocodeApplicationListItem } from './application';
import { LocodeApiClient } from './client';
import { ensureLocodeProjectBootstrap } from './project-bootstrap';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type { LocodeApplicationDetail } from './store';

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

export interface LocodeProjectBootstrapState {
  status: 'idle' | 'loading' | 'ready';
  projectId?: string | undefined;
  urlProjectIdOverride?: string | null;
}

export interface LocodePreviewHostBindings {
  auth: ReturnType<typeof useLocodeAuth>;
  projectBootstrap: LocodeProjectBootstrapState;
  previewShellProps: {
    title?: string | undefined;
    subtitle?: string | undefined;
    userName?: string | undefined;
    userAvatarUrl?: string | undefined;
    vfsAdapter?: VirtualFileSystemAdapter | undefined;
    resolvedTopUnit?: string | undefined;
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
  const [bootstrappedApplication, setBootstrappedApplication] = useState<
    LocodeApplicationDetail | undefined
  >(undefined);
  const [projectBootstrap, setProjectBootstrap] = useState<LocodeProjectBootstrapState>({
    status: 'idle',
  });
  const locodeClient = useMemo(() => new LocodeApiClient(), []);
  const latestTopUnitRef = useRef<string | undefined>(undefined);
  const latestUserCodeRef = useRef<string | undefined>(undefined);
  latestUserCodeRef.current = auth.state.user?.userCode;
  const resolvedApplicationId = useMemo(() => {
    if (context.applicationId) {
      return context.applicationId;
    }
    if (
      context.projectId &&
      context.projectId !== 'locode-shell' &&
      !context.projectId.startsWith('local-') &&
      !context.projectId.startsWith('gitlab-')
    ) {
      return context.projectId;
    }
    return undefined;
  }, [context.applicationId, context.projectId]);
  const activeLocodeProjectId = projectBootstrap.projectId;
  const matchedApplicationId = activeLocodeProjectId ?? resolvedApplicationId;
  const matchedBackendApplication = useMemo(
    () =>
      backendApplications.find(
        (application) => application.applicationId === matchedApplicationId,
      ),
    [matchedApplicationId, backendApplications],
  );
  const bootstrapFallbackTopUnit =
    matchedBackendApplication?.topUnit ?? auth.state.loginInfo?.topUnit ?? context.bootstrapTopUnit;
  const resolvedTopUnit =
    bootstrappedApplication?.topUnit ??
    matchedBackendApplication?.topUnit ??
    auth.state.loginInfo?.topUnit ??
    context.bootstrapTopUnit;
  latestTopUnitRef.current = resolvedTopUnit;
  const locodeVfsAdapter = useMemo(() => {
    if (!activeLocodeProjectId) {
      return undefined;
    }
    return new LocodeSyncedVfsAdapter({
      applicationId: activeLocodeProjectId,
      client: locodeClient,
      baseVfs: new IndexedDBFileSystemAdapter(),
      getTopUnit: () => latestTopUnitRef.current,
      getUserCode: () => latestUserCodeRef.current,
    });
  }, [activeLocodeProjectId, locodeClient]);

  const handleCreateLocodeProject = useCallback(
    async (config: ActiveProjectConfig) => {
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
    },
    [auth.state.loginInfo?.topUnit, auth.state.user?.userCode, locodeClient, notifyWarning],
  );

  useEffect(() => {
    if (auth.state.status !== 'authenticated') {
      setBootstrappedApplication(undefined);
      setProjectBootstrap({ status: 'idle' });
      return;
    }
    if (!resolvedApplicationId) {
      setBootstrappedApplication(undefined);
      setProjectBootstrap({ status: 'ready' });
      return;
    }
    let cancelled = false;
    setProjectBootstrap({ status: 'loading' });
    void ensureLocodeProjectBootstrap(locodeClient, {
      applicationId: resolvedApplicationId,
      ...(bootstrapFallbackTopUnit
        ? { fallbackTopUnit: bootstrapFallbackTopUnit }
        : {}),
    })
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (result.status === 'missing' || !result.project) {
          setBootstrappedApplication(undefined);
          setProjectBootstrap({ status: 'ready', urlProjectIdOverride: null });
          notifyWarning('项目不存在或无权限访问');
          return;
        }
        setBootstrappedApplication(result.application);
        setProjectBootstrap({
          status: 'ready',
          projectId: result.project.id ?? result.project.vfsProjectId,
        });
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        setBootstrappedApplication(undefined);
        setProjectBootstrap({ status: 'ready', urlProjectIdOverride: null });
        notifyWarning(
          error instanceof Error && error.message
            ? `项目初始化失败：${error.message}`
            : '项目初始化失败',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [
    bootstrapFallbackTopUnit,
    auth.state.status,
    locodeClient,
    notifyWarning,
    resolvedApplicationId,
  ]);

  useEffect(() => {
    if (auth.state.status !== 'authenticated' || !activeLocodeProjectId) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        await ensureLocodeFileModule(locodeClient, {
          applicationId: activeLocodeProjectId,
          ...(resolvedTopUnit ? { topUnit: resolvedTopUnit } : {}),
          ...(auth.state.user?.userCode ? { creator: auth.state.user.userCode } : {}),
          createTime: new Date().toISOString(),
        });
      } catch (error) {
        if (!cancelled) {
          notifyWarning(
            error instanceof Error && error.message
              ? `文件模块初始化失败：${error.message}`
              : '文件模块初始化失败',
          );
        }
      }

      try {
        await ensureLocodeFlowModule(locodeClient, {
          applicationId: activeLocodeProjectId,
          ...(resolvedTopUnit ? { topUnit: resolvedTopUnit } : {}),
          ...(auth.state.user?.userCode ? { creator: auth.state.user.userCode } : {}),
          createTime: new Date().toISOString(),
        });
      } catch (error) {
        if (!cancelled) {
          notifyWarning(
            error instanceof Error && error.message
              ? `流程模块初始化失败：${error.message}`
              : '流程模块初始化失败',
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    resolvedTopUnit,
    auth.state.status,
    auth.state.user?.userCode,
    activeLocodeProjectId,
    locodeClient,
    notifyWarning,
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
    projectBootstrap,
    previewShellProps: {
      ...(context.appName ||
      bootstrappedApplication?.appName ||
      matchedBackendApplication?.appName ||
      activeLocodeProjectId
        ? {
            title:
              context.appName ||
              bootstrappedApplication?.appName ||
              matchedBackendApplication?.appName ||
              activeLocodeProjectId,
          }
        : {}),
      ...(context.moduleName || context.resourceTypeLabel
        ? { subtitle: context.moduleName || context.resourceTypeLabel }
        : {}),
      ...(auth.state.user?.displayName ? { userName: auth.state.user.displayName } : {}),
      ...(auth.state.user?.avatarUrl ? { userAvatarUrl: auth.state.user.avatarUrl } : {}),
      ...(locodeVfsAdapter ? { vfsAdapter: locodeVfsAdapter } : {}),
      ...(resolvedTopUnit ? { resolvedTopUnit } : {}),
      onLogout: () => {
        void auth.logout();
      },
      onCreateProject: handleCreateLocodeProject,
      backendApplications,
    },
  };
}
