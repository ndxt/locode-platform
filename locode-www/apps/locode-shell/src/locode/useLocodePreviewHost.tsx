import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { IndexedDBFileSystemAdapter, type VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { IndexedDBWorkspacePersistenceAdapter } from '@shenbi/editor-ui';
import type { ActiveProjectConfig } from '../../../preview/src/constants';
import { loadProjectList, upsertProjectInList } from '../../../preview/src/project-registry';
import type { LocodeShellContext } from './context';
import { LocodeLoginBackground } from '../../../preview/src/locode/LocodeLoginBackground';
import { LocodeLoginDialog } from '../../../preview/src/locode/LocodeLoginDialog';
import { useLocodeAuth } from './auth';
import {
  createAndHydrateLocodeApplication,
  ensureLocodeInternalModules,
  getLocodeApplicationDetail,
  getLocodePersonalAppSet,
  listLocodeApplications,
  listLocodeUserTenants,
  saveLocodePersonalAppSet,
} from './application';
import type { LocodeApplicationListItem, LocodeTenantOption } from './application';
import { LocodeApiClient, resolveLocodeTenantRole } from './client';
import { ensureLocodeProjectBootstrap } from './project-bootstrap';
import { LocodeSyncedVfsAdapter } from './synced-vfs';
import type { LocodeApplicationDetail } from './store';

interface LocodeDialogOptions {
  closable?: boolean;
  maskClosable?: boolean;
  maskContent?: React.ReactNode;
  maskStyle?: React.CSSProperties;
  panelStyle?: React.CSSProperties;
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

type LocodeLoginThemeMode = 'light' | 'dark';

const LOCODE_CACHE_KEY = 'locode2_store';
const LOCODE_WORKSPACE_PERSISTENCE_KEY = 'workspacePersistence';
const LOCODE_SHELL_WORKSPACE_ID = 'shenbi-locode-shell';
const LOCODE_WORKBENCH_PREFERENCES_NAMESPACE = 'preferences';
const LOCODE_WORKBENCH_PREFERENCES_KEY = 'workbench';
const LOCODE_WORKBENCH_PREFERENCES_RECORD_KEY = `${LOCODE_SHELL_WORKSPACE_ID}:preferences:workbench`;
const LOCODE_WORKBENCH_PREFERENCES_DIRECT_KEY = `shenbi:workspace:${LOCODE_WORKBENCH_PREFERENCES_RECORD_KEY}`;

interface LocodeWorkbenchPreferences {
  theme?: string;
}

function parseLocodeWorkbenchPreferences(rawValue: string | null): LocodeWorkbenchPreferences {
  if (!rawValue) {
    return {};
  }
  try {
    return JSON.parse(rawValue) as LocodeWorkbenchPreferences;
  } catch {
    return {};
  }
}

function readLocodeWorkbenchPreferences(): LocodeWorkbenchPreferences {
  if (typeof localStorage === 'undefined') {
    return {};
  }

  const directPreferences = parseLocodeWorkbenchPreferences(
    localStorage.getItem(LOCODE_WORKBENCH_PREFERENCES_DIRECT_KEY),
  );
  if (directPreferences.theme) {
    return directPreferences;
  }

  try {
    const rawCache = localStorage.getItem(LOCODE_CACHE_KEY);
    const cache = rawCache
      ? (JSON.parse(rawCache) as {
          [LOCODE_WORKSPACE_PERSISTENCE_KEY]?: Record<string, LocodeWorkbenchPreferences>;
        })
      : {};
    return cache[LOCODE_WORKSPACE_PERSISTENCE_KEY]?.[LOCODE_WORKBENCH_PREFERENCES_RECORD_KEY] ?? {};
  } catch {
    return {};
  }
}

async function readIndexedDBLocodeWorkbenchPreferences(): Promise<LocodeWorkbenchPreferences> {
  try {
    return (
      (await new IndexedDBWorkspacePersistenceAdapter().getJSON<LocodeWorkbenchPreferences>(
        LOCODE_SHELL_WORKSPACE_ID,
        LOCODE_WORKBENCH_PREFERENCES_NAMESPACE,
        LOCODE_WORKBENCH_PREFERENCES_KEY,
      )) ?? {}
    );
  } catch {
    return {};
  }
}

function isDarkLocodeTheme(theme?: string): boolean {
  const normalizedTheme = theme?.trim().toLowerCase();
  return Boolean(
    normalizedTheme &&
    (normalizedTheme === 'cursor' ||
      normalizedTheme === 'theme-cursor' ||
      normalizedTheme.includes('dark')),
  );
}

function resolveDocumentLocodeLoginThemeMode(): LocodeLoginThemeMode | undefined {
  if (typeof document !== 'undefined') {
    const classList = Array.from(document.documentElement.classList);
    if (classList.some((className) => isDarkLocodeTheme(className))) {
      return 'dark';
    }
    if (classList.some((className) => className.includes('light'))) {
      return 'light';
    }
  }

  return undefined;
}

function resolveLocodeLoginThemeMode(): LocodeLoginThemeMode {
  const documentThemeMode = resolveDocumentLocodeLoginThemeMode();
  if (documentThemeMode) {
    return documentThemeMode;
  }

  return isDarkLocodeTheme(readLocodeWorkbenchPreferences().theme) ? 'dark' : 'light';
}

async function resolvePersistedLocodeLoginThemeMode(): Promise<LocodeLoginThemeMode> {
  const documentThemeMode = resolveDocumentLocodeLoginThemeMode();
  if (documentThemeMode) {
    return documentThemeMode;
  }

  const localPreferences = readLocodeWorkbenchPreferences();
  if (localPreferences.theme) {
    return isDarkLocodeTheme(localPreferences.theme) ? 'dark' : 'light';
  }

  const indexedDBPreferences = await readIndexedDBLocodeWorkbenchPreferences();
  return isDarkLocodeTheme(indexedDBPreferences.theme) ? 'dark' : 'light';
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
    resolvedTenantName?: string | undefined;
    resolvedTenantRole?: string | undefined;
    onLogout: () => void;
    onCreateProject: (config: ActiveProjectConfig) => Promise<ActiveProjectConfig>;
    backendApplications: LocodeApplicationListItem[];
    tenantOptions: LocodeTenantOption[];
    selectedTopUnit?: string | undefined;
    tenantApplicationsLoading: boolean;
    onSelectTenant: (topUnit: string) => Promise<void>;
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
  const [loginDialogSession, setLoginDialogSession] = useState(0);
  const [loginCaptchaRefreshToken, setLoginCaptchaRefreshToken] = useState(0);
  const [backendApplications, setBackendApplications] = useState<LocodeApplicationListItem[]>([]);
  const [applicationCache, setApplicationCache] = useState<
    Record<string, LocodeApplicationListItem[]>
  >({});
  const [tenantApplicationsLoading, setTenantApplicationsLoading] = useState(false);
  const [tenantOptions, setTenantOptions] = useState<LocodeTenantOption[]>([]);
  const [selectedTopUnit, setSelectedTopUnit] = useState<string | undefined>(undefined);
  const [resolvedTenantRole, setResolvedTenantRole] = useState<string | undefined>(undefined);
  const [hydratedLocalApplications, setHydratedLocalApplications] = useState<
    LocodeApplicationListItem[]
  >([]);
  const [bootstrappedApplication, setBootstrappedApplication] = useState<
    LocodeApplicationDetail | undefined
  >(undefined);
  const [loginThemeMode, setLoginThemeMode] = useState<LocodeLoginThemeMode>(() =>
    resolveLocodeLoginThemeMode(),
  );
  const [projectBootstrap, setProjectBootstrap] = useState<LocodeProjectBootstrapState>({
    status: 'idle',
  });
  const locodeClient = useMemo(() => new LocodeApiClient(), []);
  const latestTopUnitRef = useRef<string | undefined>(undefined);
  const latestUserCodeRef = useRef<string | undefined>(undefined);
  const previousAuthStatusRef = useRef(auth.state.status);
  const previousLdapLoadingRef = useRef(auth.ldapDirectoriesLoading);
  latestUserCodeRef.current = auth.state.user?.userCode;

  useEffect(() => {
    if (
      auth.state.status === 'unauthenticated' &&
      previousAuthStatusRef.current !== 'unauthenticated'
    ) {
      setLoginDialogSession((current) => current + 1);
    }
    previousAuthStatusRef.current = auth.state.status;
  }, [auth.state.status]);

  useEffect(() => {
    if (
      auth.state.status === 'unauthenticated' &&
      previousLdapLoadingRef.current &&
      !auth.ldapDirectoriesLoading
    ) {
      setLoginCaptchaRefreshToken((current) => current + 1);
    }
    previousLdapLoadingRef.current = auth.ldapDirectoriesLoading;
  }, [auth.ldapDirectoriesLoading, auth.state.status]);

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
  const knownBackendApplications = useMemo(() => {
    if (hydratedLocalApplications.length === 0) {
      return backendApplications;
    }
    const applicationsById = new Map<string, LocodeApplicationListItem>();
    const appendApplication = (application: LocodeApplicationListItem) => {
      if (!application.applicationId) {
        return;
      }
      const existing = applicationsById.get(application.applicationId);
      applicationsById.set(
        application.applicationId,
        existing
          ? {
              ...existing,
              ...application,
              topUnit: application.topUnit ?? existing.topUnit,
              tenantName: application.tenantName ?? existing.tenantName,
              raw: {
                ...existing.raw,
                ...application.raw,
              },
            }
          : application,
      );
    };
    hydratedLocalApplications.forEach(appendApplication);
    backendApplications.forEach(appendApplication);
    return Array.from(applicationsById.values());
  }, [backendApplications, hydratedLocalApplications]);
  const matchedBackendApplication = useMemo(
    () =>
      knownBackendApplications.find(
        (application) => application.applicationId === matchedApplicationId,
      ),
    [matchedApplicationId, knownBackendApplications],
  );
  const bootstrapFallbackTopUnit = auth.state.loginInfo?.topUnit ?? context.bootstrapTopUnit;
  const selectedTenantName = tenantOptions.find(
    (tenant) => tenant.topUnit === selectedTopUnit,
  )?.tenantName;
  const loginInfoTopUnit =
    auth.state.loginInfo?.topUnit && auth.state.loginInfo.topUnit !== 'system'
      ? auth.state.loginInfo.topUnit
      : undefined;
  const contextBootstrapTopUnit =
    context.bootstrapTopUnit && context.bootstrapTopUnit !== 'system'
      ? context.bootstrapTopUnit
      : undefined;
  const resolvedTopUnit =
    bootstrappedApplication?.topUnit ??
    matchedBackendApplication?.topUnit ??
    selectedTopUnit ??
    loginInfoTopUnit ??
    contextBootstrapTopUnit;
  const resolvedTenantName =
    bootstrappedApplication?.tenantName ??
    matchedBackendApplication?.tenantName ??
    selectedTenantName ??
    auth.state.loginInfo?.tenantName;
  const selectedTenantTopUnit = selectedTopUnit?.trim();
  const effectiveTenantTopUnit = selectedTenantTopUnit ?? resolvedTopUnit;
  const isWaitingForApplicationTopUnit = Boolean(
    resolvedApplicationId && projectBootstrap.status !== 'ready',
  );
  const applicationListTopUnit =
    selectedTopUnit ??
    (!isWaitingForApplicationTopUnit ? (loginInfoTopUnit ?? contextBootstrapTopUnit) : undefined);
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

  useEffect(() => {
    const topUnit = effectiveTenantTopUnit?.trim();
    const userCode = auth.state.user?.userCode?.trim();
    if (!topUnit || !userCode || auth.state.status !== 'authenticated') {
      setResolvedTenantRole(undefined);
      return;
    }
    let cancelled = false;
    void resolveLocodeTenantRole(locodeClient, { userCode, topUnit })
      .then((role) => {
        if (cancelled) {
          return;
        }
        setResolvedTenantRole(typeof role === 'string' && role ? role : undefined);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setResolvedTenantRole(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [auth.state.status, auth.state.user?.userCode, effectiveTenantTopUnit, locodeClient]);

  useEffect(() => {
    let cancelled = false;
    const syncLoginThemeMode = () => {
      setLoginThemeMode(resolveLocodeLoginThemeMode());
      void resolvePersistedLocodeLoginThemeMode().then((themeMode) => {
        if (!cancelled) {
          setLoginThemeMode(themeMode);
        }
      });
    };

    syncLoginThemeMode();

    if (typeof window === 'undefined') {
      return undefined;
    }

    window.addEventListener('storage', syncLoginThemeMode);
    const observer =
      typeof MutationObserver !== 'undefined' && typeof document !== 'undefined'
        ? new MutationObserver(syncLoginThemeMode)
        : undefined;
    observer?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    return () => {
      cancelled = true;
      window.removeEventListener('storage', syncLoginThemeMode);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (auth.state.status !== 'authenticated') {
      setTenantOptions([]);
      setSelectedTopUnit(undefined);
      setApplicationCache({});
      setBackendApplications([]);
      setTenantApplicationsLoading(false);
      return;
    }

    let cancelled = false;
    void (async () => {
      const [appSetResult, tenantsResult] = await Promise.allSettled([
        getLocodePersonalAppSet(locodeClient),
        listLocodeUserTenants(locodeClient),
      ]);
      if (cancelled) {
        return;
      }

      const tenants =
        tenantsResult.status === 'fulfilled'
          ? tenantsResult.value.filter((tenant) => tenant.topUnit !== 'system')
          : [];
      const appSetTopUnit =
        appSetResult.status === 'fulfilled' ? appSetResult.value.topUnit : undefined;
      const loginTopUnit =
        auth.state.loginInfo?.topUnit && auth.state.loginInfo.topUnit !== 'system'
          ? auth.state.loginInfo.topUnit
          : undefined;
      const bootstrapTopUnit =
        context.bootstrapTopUnit && context.bootstrapTopUnit !== 'system'
          ? context.bootstrapTopUnit
          : undefined;
      const fallbackTopUnit =
        (appSetTopUnit && appSetTopUnit !== 'system' ? appSetTopUnit : undefined) ??
        loginTopUnit ??
        bootstrapTopUnit ??
        tenants[0]?.topUnit;

      if (appSetResult.status === 'rejected' || tenantsResult.status === 'rejected') {
        notifyWarning('租户偏好或租户列表加载失败，已使用当前登录租户继续');
      }

      setTenantOptions(tenants);
      setSelectedTopUnit((previous) => {
        if (
          previous &&
          previous !== 'system' &&
          (tenants.length === 0 || tenants.some((tenant) => tenant.topUnit === previous))
        ) {
          return previous;
        }
        return fallbackTopUnit;
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [
    auth.state.loginInfo?.topUnit,
    auth.state.status,
    context.bootstrapTopUnit,
    locodeClient,
    notifyWarning,
  ]);

  const handleSelectTenant = useCallback(
    async (topUnit: string) => {
      const nextTopUnit = topUnit.trim();
      if (!nextTopUnit || nextTopUnit === selectedTopUnit) {
        return;
      }
      setSelectedTopUnit(nextTopUnit);
      try {
        await saveLocodePersonalAppSet(locodeClient, { topUnit: nextTopUnit });
      } catch (error) {
        notifyWarning(
          error instanceof Error && error.message
            ? `租户偏好保存失败：${error.message}`
            : '租户偏好保存失败',
        );
      }
    },
    [locodeClient, notifyWarning, selectedTopUnit],
  );

  const handleCreateLocodeProject = useCallback(
    async (config: ActiveProjectConfig) => {
      try {
        const creationTopUnit = selectedTopUnit ?? resolvedTopUnit ?? auth.state.loginInfo?.topUnit;
        const createdApp = await createAndHydrateLocodeApplication(locodeClient, {
          appName: config.projectName,
          ...(creationTopUnit ? { topUnit: creationTopUnit } : {}),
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
          ...(createdApp.topUnit ? { topUnit: createdApp.topUnit } : {}),
          ...(createdApp.tenantName ? { tenantName: createdApp.tenantName } : {}),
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
    [
      auth.state.loginInfo?.topUnit,
      auth.state.user?.userCode,
      locodeClient,
      notifyWarning,
      resolvedTopUnit,
      selectedTopUnit,
    ],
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
      ...(bootstrapFallbackTopUnit ? { fallbackTopUnit: bootstrapFallbackTopUnit } : {}),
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
        await ensureLocodeInternalModules(locodeClient, {
          applicationId: activeLocodeProjectId,
          ...(resolvedTopUnit ? { topUnit: resolvedTopUnit } : {}),
          ...(auth.state.user?.userCode ? { creator: auth.state.user.userCode } : {}),
          createTime: new Date().toISOString(),
        });
      } catch (error) {
        if (!cancelled) {
          notifyWarning(
            error instanceof Error && error.message
              ? `内部模块初始化失败：${error.message}`
              : '内部模块初始化失败',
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
    if (auth.state.status !== 'authenticated' || !applicationListTopUnit) {
      setBackendApplications([]);
      setTenantApplicationsLoading(false);
      return;
    }
    const cachedApplications = applicationCache[applicationListTopUnit];
    if (cachedApplications) {
      setBackendApplications(
        cachedApplications.map((application) => ({
          ...application,
          ...(application.topUnit ? {} : { topUnit: applicationListTopUnit }),
          ...(application.tenantName || !selectedTenantName
            ? {}
            : { tenantName: selectedTenantName }),
        })),
      );
      setTenantApplicationsLoading(false);
      return;
    }
    let cancelled = false;
    setTenantApplicationsLoading(true);
    void listLocodeApplications(locodeClient, {
      topUnit: applicationListTopUnit,
      involved: true,
    })
      .then((applications) => {
        if (!cancelled) {
          const normalizedApplications = applications.map((application) => ({
            ...application,
            ...(application.topUnit ? {} : { topUnit: applicationListTopUnit }),
            ...(application.tenantName || !selectedTenantName
              ? {}
              : { tenantName: selectedTenantName }),
          }));
          setApplicationCache((previous) => ({
            ...previous,
            [applicationListTopUnit]: normalizedApplications,
          }));
          setBackendApplications(normalizedApplications);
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
      })
      .finally(() => {
        if (!cancelled) {
          setTenantApplicationsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    applicationCache,
    applicationListTopUnit,
    auth.state.status,
    locodeClient,
    notifyWarning,
    selectedTenantName,
  ]);

  useEffect(() => {
    if (auth.state.status !== 'authenticated') {
      setHydratedLocalApplications([]);
      return;
    }
    let cancelled = false;
    const backendApplicationById = new Map(
      backendApplications
        .filter((application) => application.applicationId)
        .map((application) => [application.applicationId!, application]),
    );

    void (async () => {
      const localProjects = await loadProjectList();
      const seenApplicationIds = new Set<string>();
      const projectsToHydrate = localProjects.filter((project) => {
        const applicationId = project.applicationId?.trim();
        if (!applicationId || seenApplicationIds.has(applicationId)) {
          return false;
        }
        seenApplicationIds.add(applicationId);
        const backendApplication = backendApplicationById.get(applicationId);
        return !(
          (project.topUnit && project.tenantName) ||
          (backendApplication?.topUnit && backendApplication.tenantName)
        );
      });

      if (projectsToHydrate.length === 0) {
        if (!cancelled) {
          setHydratedLocalApplications([]);
        }
        return;
      }

      const hydratedApplications = await Promise.all(
        projectsToHydrate.map(async (project): Promise<LocodeApplicationListItem | undefined> => {
          const applicationId = project.applicationId;
          if (!applicationId) {
            return undefined;
          }
          try {
            const detail = await getLocodeApplicationDetail(locodeClient, applicationId);
            const resolvedApplicationId = detail.applicationId ?? applicationId;
            if (cancelled || (!detail.topUnit && !detail.tenantName)) {
              return undefined;
            }
            await upsertProjectInList({
              ...project,
              id: resolvedApplicationId,
              vfsProjectId: resolvedApplicationId,
              applicationId: resolvedApplicationId,
              ...(detail.topUnit ? { topUnit: detail.topUnit } : {}),
              ...(detail.tenantName ? { tenantName: detail.tenantName } : {}),
              ...(detail.appName
                ? { projectName: detail.appName, displayName: detail.appName }
                : {}),
              lastOpenedAt: project.lastOpenedAt,
            });
            const hydratedApplication: LocodeApplicationListItem = {
              ...detail,
              applicationId: resolvedApplicationId,
              ...(detail.appName ? { appName: detail.appName } : { appName: project.projectName }),
            };
            return hydratedApplication;
          } catch {
            return undefined;
          }
        }),
      );

      if (!cancelled) {
        setHydratedLocalApplications(
          hydratedApplications.filter((application): application is LocodeApplicationListItem =>
            Boolean(application),
          ),
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [auth.state.status, backendApplications, locodeClient]);

  useEffect(() => {
    if (auth.state.status === 'unauthenticated') {
      custom({
        closable: false,
        maskClosable: false,
        maskContent: <LocodeLoginBackground themeMode={loginThemeMode} />,
        maskStyle: {
          background: loginThemeMode === 'dark' ? '#07111f' : '#eaf0f8',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
        },
        panelStyle: {
          background: 'transparent',
          border: 'none',
          borderRadius: 12,
          boxShadow: 'none',
        },
        showCloseButton: false,
        maxWidth: 480,
        content: (
          <LocodeLoginDialog
            key={loginDialogSession}
            open
            refreshSeed={loginCaptchaRefreshToken}
            themeMode={loginThemeMode}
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
    loginCaptchaRefreshToken,
    loginDialogSession,
    loginThemeMode,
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
      ...(resolvedTenantName ? { resolvedTenantName } : {}),
      ...(resolvedTenantRole ? { resolvedTenantRole } : {}),
      onLogout: () => {
        void auth.logout();
      },
      onCreateProject: handleCreateLocodeProject,
      backendApplications: knownBackendApplications,
      tenantOptions,
      ...(selectedTopUnit ? { selectedTopUnit } : {}),
      tenantApplicationsLoading,
      onSelectTenant: handleSelectTenant,
    },
  };
}
