import { buildRuntimePath } from '../../../../application-runtime-path';
import { ApplicationHeader } from '../../builtin_pages/shared/ApplicationChrome';
import {
  PlatformApplicationPage,
  type PlatformApplicationPageProps,
} from './PlatformApplicationPage';
import {
  readApplicationPageReference,
  DEFAULT_FRAMEWORK_PAGE_REFERENCE,
  isAssistantFramework,
  type ApplicationPageReference,
  readApplicationWorkspaceConfiguration,
} from '@shenbi/schema';
import { builtinFrameworkPages } from '../../builtin_pages/registry';
import {
  ApplicationPageHostProvider,
  type ApplicationPageHost,
} from '@shenbi/locode-runtime-components';
import { applicationsText } from '../../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useRef,
  type ComponentType,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import * as AntdIcons from '@ant-design/icons';
import { Button, ConfigProvider, theme as antdTheme, type ThemeConfig } from 'antd';
import type { ItemType, MenuItemType } from 'antd/es/menu/interface';
import { useHref, useLocation, useNavigate } from 'react-router-dom';
import type { LocodeSessionUser } from '../../../../locode-shell/src/locode/auth';
import { ApplicationSettingsDrawer } from './ApplicationSettingsDrawer';
import {
  applicationLayoutSettingsKey,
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
  buildRuntimePageSearch,
  isRuntimeDraftPreviewSearch,
  RUNTIME_PREVIEW_QUERY_KEY,
} from '../runtime-router';
import type { ApplicationImPlacement } from '@shenbi/im/config';
import { resolveRuntimeMenuPageId } from '../runtime-menu-context';
import {
  ApplicationWorkspace,
  type ApplicationWorkspaceHandle,
  type ApplicationWorkspaceTemporaryTab,
} from '../workspace/ApplicationWorkspace';
import type { WorkspacePageSnapshot } from '../workspace/controller';
import type { CapabilityStore } from '../agent/capability-store';
import type { AgentRuntimeContextValue } from '../agent/agent-runtime-context';
import { AssistantPageWorkspace } from '../agent/assistant-page-workspace';
import { AgentFrameworkAssistant } from './AgentFrameworkAssistant';

const ApplicationIm = lazy(() => import('../../im/ApplicationIm'));
const RuntimeIssueFeedbackModal = lazy(() => import('../../issues/RuntimeIssueFeedbackModal'));

const SIDER_WIDTH_STORAGE_KEY = 'locode:applications:sider-width';
const DEFAULT_SIDER_WIDTH = 220;
const MIN_SIDER_WIDTH = 200;
const MAX_SIDER_WIDTH = 360;
const DEFAULT_DARK_MENU_BACKGROUND = '#0f172a';
const DEFAULT_LIGHT_MENU_BACKGROUND = '#ffffff';
const AGENT_RESERVED_ROUTE_PARAMS = [
  'token',
  'accessToken',
  'unit',
  'applicationId',
  'pageId',
  'fileId',
  RUNTIME_PREVIEW_QUERY_KEY,
];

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

function useApplicationLayoutSettings(
  storageKey: string | undefined,
): [ApplicationLayoutSettings, (settings: ApplicationLayoutSettings) => void] {
  const [settings, setSettings] = useState(() => readApplicationLayoutSettings(storageKey));

  const updateSettings = useCallback(
    (nextSettings: ApplicationLayoutSettings) => {
      const normalizedSettings = normalizeApplicationLayoutSettings(nextSettings);
      setSettings(normalizedSettings);
      writeApplicationLayoutSettings(storageKey, normalizedSettings);
    },
    [storageKey],
  );

  return [settings, updateSettings];
}

export interface ApplicationRuntimeLayoutProps {
  workspacePage?: WorkspacePageSnapshot | undefined;
  onWorkspaceReload?: (() => void) | undefined;
  configuration?: Record<string, unknown> | undefined;
  frameworkPage?: ApplicationPageReference | undefined;
  agentCapabilityStore?: CapabilityStore | undefined;
  roleRuntime?: Omit<PlatformApplicationPageProps, 'pageId' | 'role'> | undefined;
  imEnabled?: boolean | undefined;
  imPlacement?: ApplicationImPlacement | undefined;
  unitAsImGroup?: boolean | undefined;
  topUnit?: string | undefined;
  user?: LocodeSessionUser | undefined;
  onLogin?: (() => void) | undefined;
  onLogout: () => Promise<void>;
  applicationId?: string | undefined;
  applicationName?: string | undefined;
  logoFileId?: string | undefined;
  currentPageId?: string | undefined;
  onCurrentMenuNameChange?: ((menuName: string | undefined) => void) | undefined;
  children: ReactNode;
}

type AntdIconComponent = ComponentType<{ className?: string; style?: CSSProperties }>;
const iconRegistry = AntdIcons as unknown as Record<string, AntdIconComponent | undefined>;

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
  workspaceEnabled = false,
): ItemType<MenuItemType>[] {
  const childrenByParent = groupApplicationMenuModulesByParent(modules, applicationId);

  const toItem = (moduleInfo: ApplicationMenuModule): ItemType<MenuItemType> => {
    const children = childrenByParent.get(moduleInfo.moduleId) ?? [];
    const key = workspaceEnabled
      ? `module-${moduleInfo.moduleId}`
      : getApplicationMenuModuleKey(moduleInfo);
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

export function ApplicationRuntimeLayout(props: ApplicationRuntimeLayoutProps) {
  const { topUnit, user, applicationId } = props;
  const storageKey =
    topUnit && user?.userCode && applicationId
      ? applicationLayoutSettingsKey(topUnit, user.userCode, applicationId)
      : undefined;
  return (
    <ScopedApplicationRuntimeLayout
      key={JSON.stringify([topUnit, user?.userCode, applicationId])}
      {...props}
      settingsStorageKey={storageKey}
    />
  );
}

function ScopedApplicationRuntimeLayout({
  settingsStorageKey,
  workspacePage,
  onWorkspaceReload,
  configuration,
  frameworkPage = DEFAULT_FRAMEWORK_PAGE_REFERENCE,
  agentCapabilityStore,
  roleRuntime,
  user,
  onLogout,
  onLogin,
  applicationId,
  applicationName,
  logoFileId,
  currentPageId,
  onCurrentMenuNameChange,
  children,
  imEnabled = false,
  imPlacement = 'right-bottom',
  unitAsImGroup,
  topUnit,
}: ApplicationRuntimeLayoutProps & { settingsStorageKey: string | undefined }) {
  useCurrentLocale();
  const frameworkReference = useMemo(
    () => readApplicationPageReference(frameworkPage),
    [frameworkPage],
  );
  const assistantFramework = isAssistantFramework(frameworkReference);
  const workspaceConfiguration = useMemo(
    () => readApplicationWorkspaceConfiguration(configuration?.workspace, frameworkReference),
    [configuration?.workspace, frameworkReference],
  );
  const workspaceEnabled =
    workspaceConfiguration.mode === 'tabs' && Boolean(applicationId && workspacePage);
  const workspaceRef = useRef<ApplicationWorkspaceHandle>(null);
  const [formTab, setFormTab] = useState<ApplicationWorkspaceTemporaryTab>();
  const [businessRequest, setBusinessRequest] = useState(0);
  const requestBusinessPane = useCallback(() => setBusinessRequest((request) => request + 1), []);
  useEffect(() => {
    if (formTab?.id) requestBusinessPane();
  }, [formTab?.id, formTab?.openRequest, requestBusinessPane]);
  const pageWorkspace = useMemo(() => new AssistantPageWorkspace(), [agentCapabilityStore]);
  const agentPageRoute = useCallback(
    ({
      applicationId: targetApplication,
      pageId,
      params,
    }: {
      applicationId: string;
      pageId: string;
      params: Record<string, string>;
    }) => {
      if (
        !applicationId ||
        targetApplication !== applicationId ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(pageId)
      ) {
        throw new Error(applicationsText('thePageDoesNotBelongToThe'));
      }
      if (
        AGENT_RESERVED_ROUTE_PARAMS.some((key) => Object.hasOwn(params, key)) ||
        params.view === 'standalone'
      ) {
        throw new Error(applicationsText('assistantFrameworkInvalidPageParameters'));
      }
      if (!workspaceRef.current) {
        throw new Error(applicationsText('theCurrentRuntimeDoesNotSupportPage'));
      }
      return {
        pathname: buildRuntimePath('', applicationId, 'page', pageId),
        search: buildRuntimePageSearch('', params),
        hash: '',
        workspace: { target: 'tab', reuse: 'match' },
      };
    },
    [applicationId],
  );
  const openAgentPage = useCallback<NonNullable<AgentRuntimeContextValue['navigate']>>(
    async (target) => {
      const route = agentPageRoute(target);
      await workspaceRef.current!.open(route);
      requestBusinessPane();
    },
    [agentPageRoute, requestBusinessPane],
  );
  const openActionPage = useCallback<NonNullable<AgentRuntimeContextValue['openActionPage']>>(
    async (target) => {
      const route = agentPageRoute(target);
      const receipt = await workspaceRef.current!.openForAssistant(route, target.definitionDigest);
      if (!receipt) throw new Error(applicationsText('assistantPageChanged'));
      requestBusinessPane();
      const binding = await pageWorkspace.whenReady(
        receipt.tabId,
        target.pageId,
        target.definitionDigest,
        receipt.stillSelected,
      );
      return { target: binding, created: receipt.created };
    },
    [agentPageRoute, requestBusinessPane, pageWorkspace],
  );
  const guardedLogout = useCallback(async () => {
    if (!workspaceRef.current || (await workspaceRef.current.confirmLeave())) await onLogout();
  }, [onLogout]);
  const showIm = Boolean(imEnabled && applicationId && topUnit && user?.userCode);
  const [imHeaderContainer, setImHeaderContainer] = useState<HTMLDivElement | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [siderWidth, handleResizeStart, handleResizeKeyDown] = useResizableSiderWidth();
  const [menuItems, setMenuItems] = useState<ItemType<MenuItemType>[]>([]);
  const [modules, setModules] = useState<ApplicationMenuModule[]>([]);
  const [menuLoading, setMenuLoading] = useState(Boolean(applicationId));
  const [openKeys, setOpenKeys] = useState<string[]>([]);
  const [settings, setSettings] = useApplicationLayoutSettings(settingsStorageKey);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [feedbackSession, setFeedbackSession] = useState<{ scope: string } | null>(null);
  const feedbackScope = JSON.stringify([topUnit, applicationId, user?.userCode]);
  const feedbackAvailable = Boolean(applicationId && topUnit && user?.userCode);
  useEffect(() => setFeedbackSession(null), [feedbackScope]);
  const themeConfig = useMemo(() => createAdminTheme(settings), [settings]);
  const layoutClassName = useMemo(() => getAdminLayoutClassName(settings), [settings]);
  const layoutStyle = useMemo(() => getAdminLayoutStyle(settings), [settings]);
  const sideMenuTheme = getSideMenuTheme(settings);
  const topMenuTheme = getTopMenuTheme(settings);
  const isTopNavigation = settings.navigationMode === 'top';
  const location = useLocation();
  const navigate = useNavigate();
  const projectDocumentsUrl = useHref(
    applicationId ? buildRuntimePath('', applicationId, 'helpdoc') : '/',
  );
  const menuPageId = resolveRuntimeMenuPageId(modules, currentPageId, location, applicationId);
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
          setMenuItems(buildModuleMenuItems(modules, currentApplicationId, workspaceEnabled));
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
  }, [applicationId, user?.userCode, workspaceEnabled]);

  useEffect(() => {
    const keys = findApplicationMenuOpenKeysByPageId(modules, menuPageId);
    setOpenKeys(
      workspaceEnabled
        ? keys.map((key) => {
            const module = modules.find((item) => getApplicationMenuModuleKey(item) === key);
            return module ? `module-${module.moduleId}` : key;
          })
        : keys,
    );
  }, [menuPageId, modules, workspaceEnabled]);

  useEffect(() => {
    const currentMenu = menuPageId
      ? modules.find((moduleInfo) => moduleInfo.pageCode === menuPageId)
      : undefined;
    onCurrentMenuNameChange?.(currentMenu?.moduleName);
  }, [menuPageId, modules, onCurrentMenuNameChange]);

  const handleRuntimeMenuClick = useCallback(
    (key: string) => {
      if (workspaceEnabled && workspaceRef.current) {
        const module = key.startsWith('module-')
          ? modules.find((item) => item.moduleId === key.slice(7))
          : modules.find((item) => item.pageCode === key.slice(5));
        if (!module?.pageCode) return;
        const policy = workspaceConfiguration.menuOverrides[module.moduleId];
        void workspaceRef.current
          .open(
            {
              pageId: module.pageCode,
              search: draftPreviewSearch,
              workspace: {
                target: policy?.open === 'current' ? 'current' : 'tab',
                reuse: policy?.open === 'new' ? 'never' : 'match',
                title: module.moduleName,
                refresh: policy?.refresh,
              },
            },
            undefined,
            false,
            module.moduleId,
          )
          .then(() => {
            if (assistantFramework) requestBusinessPane();
          })
          .catch(() => undefined);
        return;
      }
      const pageId = key.startsWith('page-') ? key.slice(5) : '';
      if (applicationId && pageId && pageId !== currentPageId) {
        navigate({
          pathname: buildRuntimePath('', applicationId, 'page', pageId),
          search: draftPreviewSearch,
          hash: '',
        });
      }
    },
    [
      applicationId,
      currentPageId,
      draftPreviewSearch,
      navigate,
      modules,
      assistantFramework,
      requestBusinessPane,
      workspaceEnabled,
      workspaceConfiguration,
    ],
  );

  const sourceMenuId = (location.state as { __workspace?: { menuId?: string } } | null)?.__workspace
    ?.menuId;
  const selectedMenu =
    modules.find((item) => item.moduleId === sourceMenuId && item.pageCode === menuPageId) ??
    modules.find((item) => item.pageCode === menuPageId);
  const selectedMenuKeys = workspaceEnabled
    ? [selectedMenu?.moduleId].filter(Boolean).map((id) => `module-${id}`)
    : menuPageId
      ? [`page-${menuPageId}`]
      : [];
  const outlet = workspaceEnabled ? (
    <ApplicationWorkspace
      key={JSON.stringify([draftPreviewSearch, workspaceConfiguration.restoreTabs])}
      ref={workspaceRef}
      applicationId={applicationId!}
      temporaryTab={assistantFramework ? formTab : undefined}
      assistantWorkspace={
        assistantFramework && !draftPreviewSearch && agentCapabilityStore
          ? pageWorkspace
          : undefined
      }
      storageKey={
        workspaceConfiguration.restoreTabs && topUnit && user?.userCode
          ? 'locode:applications:workspace:v1:' +
            JSON.stringify([topUnit, user.userCode, applicationId, draftPreviewSearch])
          : undefined
      }
      page={{
        ...workspacePage!,
        title:
          selectedMenu?.pageCode === workspacePage?.pageId
            ? selectedMenu?.moduleName
            : workspacePage?.title,
      }}
      onReload={onWorkspaceReload}
    >
      {children}
    </ApplicationWorkspace>
  ) : (
    children
  );

  const [slotCounts, setSlotCounts] = useState({ outlet: 0, im: 0 });
  const [frameworkAccessDenied, setFrameworkAccessDenied] = useState(false);
  const registerSlot = useCallback((slot: 'outlet' | 'im') => {
    setSlotCounts((value) => ({ ...value, [slot]: value[slot] + 1 }));
    return () => setSlotCounts((value) => ({ ...value, [slot]: Math.max(0, value[slot] - 1) }));
  }, []);
  const outletClaimRef = useRef(0);
  const claimOutlet = useCallback(() => {
    const allowed = outletClaimRef.current === 0;
    outletClaimRef.current += 1;
    const releaseSlot = registerSlot('outlet');
    return {
      allowed,
      release: () => {
        outletClaimRef.current -= 1;
        releaseSlot();
      },
    };
  }, [registerSlot]);
  const hostValue = useMemo<ApplicationPageHost>(
    () => ({
      auth: { status: user ? 'authenticated' : 'unauthenticated', user },
      configuration,
      outlet,
      menuSelectedKeys: selectedMenuKeys,
      onMenuClick: handleRuntimeMenuClick,
      menuItems,
      currentPageId,
      menuPageId,
      menuOpenKeys: openKeys,
      onMenuOpenChange: setOpenKeys,
      menuLoading,
      onNavigate: (pageId) => handleRuntimeMenuClick(`page-${pageId}`),
      userMenu: (
        <ApplicationHeader
          user={user}
          onLogout={guardedLogout}
          onLogin={onLogin}
          onOpenAppearance={() => setAppearanceOpen(true)}
          onOpenFeedback={
            feedbackAvailable ? () => setFeedbackSession({ scope: feedbackScope }) : undefined
          }
        />
      ),
      imEnabled: showIm,
      imPlacement,
      onImContainer: setImHeaderContainer,
      registerSlot,
      claimOutlet,
    }),
    [
      configuration,
      children,
      outlet,
      guardedLogout,
      menuItems,
      currentPageId,
      menuPageId,
      openKeys,
      menuLoading,
      handleRuntimeMenuClick,
      user,
      onLogout,
      onLogin,
      feedbackAvailable,
      feedbackScope,
      showIm,
      imPlacement,
      registerSlot,
      claimOutlet,
    ],
  );
  const agentWorkspace =
    assistantFramework && workspaceEnabled
      ? {
          businessRequest,
          assistant:
            applicationId &&
            topUnit &&
            user?.userCode &&
            agentCapabilityStore &&
            roleRuntime &&
            !draftPreviewSearch ? (
              <AgentFrameworkAssistant
                applicationId={applicationId}
                topUnit={topUnit}
                capabilityStore={agentCapabilityStore}
                fetcher={roleRuntime.fetcher}
                navigate={openAgentPage}
                pageWorkspace={pageWorkspace}
                openActionPage={openActionPage}
                onLogin={onLogin}
                setFormTab={setFormTab}
                onFlushBlocked={requestBusinessPane}
              />
            ) : (
              <div className="assistant-framework-status">
                {draftPreviewSearch ? (
                  <p>{applicationsText('assistantFrameworkPublishedOnly')}</p>
                ) : user ? (
                  <p role="status">{applicationsText('assistantFrameworkPreparing')}</p>
                ) : (
                  <Button onClick={onLogin}>{applicationsText('assistantFrameworkSignIn')}</Button>
                )}
              </div>
            ),
        }
      : undefined;
  const Framework =
    frameworkReference?.source === 'builtin'
      ? builtinFrameworkPages[frameworkReference.id as keyof typeof builtinFrameworkPages]
      : undefined;
  return (
    <ApplicationPageHostProvider value={hostValue}>
      <ConfigProvider theme={themeConfig}>
        {Framework ? (
          <Framework
            configuration={configuration}
            layoutClassName={layoutClassName}
            layoutStyle={layoutStyle}
            showIm={showIm}
            imPlacement={imPlacement}
            isTopNavigation={isTopNavigation}
            collapsed={collapsed}
            logoFileId={logoFileId}
            sideMenuTheme={sideMenuTheme}
            setCollapsed={setCollapsed}
            handleResizeKeyDown={handleResizeKeyDown}
            handleResizeStart={handleResizeStart}
            applicationName={applicationName}
            applicationId={applicationId}
            topUnit={topUnit}
            projectDocumentsUrl={applicationId ? projectDocumentsUrl : undefined}
            siderWidth={siderWidth}
            menuLoading={menuLoading}
            menuItems={menuItems}
            openKeys={openKeys}
            currentPageId={currentPageId}
            menuPageId={menuPageId}
            menuSelectedKeys={selectedMenuKeys}
            handleRuntimeMenuClick={handleRuntimeMenuClick}
            setOpenKeys={setOpenKeys}
            setImHeaderContainer={setImHeaderContainer}
            topMenuTheme={topMenuTheme}
            settings={settings}
            user={user}
            onLogout={guardedLogout}
            onLogin={onLogin}
            setAppearanceOpen={setAppearanceOpen}
            feedbackAvailable={feedbackAvailable}
            setFeedbackSession={setFeedbackSession}
            feedbackScope={feedbackScope}
            agentWorkspace={agentWorkspace}
          >
            {showIm ? (
              <Suspense fallback={null}>
                <ApplicationIm
                  key={`${user?.userCode}:${topUnit}`}
                  applicationId={applicationId!}
                  topUnit={topUnit!}
                  currentUserCode={user?.userCode!}
                  currentUserName={user?.displayName}
                  placement={imPlacement}
                  unitAsImGroup={unitAsImGroup}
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
            {feedbackSession?.scope === feedbackScope && feedbackAvailable ? (
              <Suspense fallback={null}>
                <RuntimeIssueFeedbackModal
                  applicationId={applicationId!}
                  topUnit={topUnit!}
                  userCode={user?.userCode!}
                  currentPageId={currentPageId}
                  modules={modules}
                  editorTheme={settings.pageStyle === 'dark' ? 'dark' : 'classic'}
                  onClose={() => {
                    setFeedbackSession((current) => (current === feedbackSession ? null : current));
                  }}
                />
              </Suspense>
            ) : null}
          </Framework>
        ) : frameworkReference?.source === 'platform' && roleRuntime ? (
          <>
            <PlatformApplicationPage
              {...roleRuntime}
              pageId={frameworkReference.id}
              role="framework"
              onAccessDenied={setFrameworkAccessDenied}
              onLogin={onLogin}
            />
            {!frameworkAccessDenied && slotCounts.outlet > 1 && (
              <div role="alert">{applicationsText('applicationFrameworkOutletRequired')}</div>
            )}
            {!frameworkAccessDenied && showIm && (
              <Suspense fallback={null}>
                <ApplicationIm
                  key={`${user?.userCode}:${topUnit}`}
                  applicationId={applicationId!}
                  topUnit={topUnit!}
                  currentUserCode={user?.userCode!}
                  currentUserName={user?.displayName}
                  placement={imPlacement}
                  unitAsImGroup={unitAsImGroup}
                  headerContainer={imHeaderContainer}
                />
              </Suspense>
            )}
            {!frameworkAccessDenied &&
              showIm &&
              imPlacement === 'header' &&
              slotCounts.im !== 1 && (
                <div role="alert">{applicationsText('applicationImSlotRequired')}</div>
              )}
            <ApplicationSettingsDrawer
              open={appearanceOpen}
              onClose={() => setAppearanceOpen(false)}
              settings={settings}
              onChange={setSettings}
            />
            {!frameworkAccessDenied &&
              feedbackSession?.scope === feedbackScope &&
              feedbackAvailable && (
                <Suspense fallback={null}>
                  <RuntimeIssueFeedbackModal
                    applicationId={applicationId!}
                    topUnit={topUnit!}
                    userCode={user?.userCode!}
                    currentPageId={currentPageId}
                    modules={modules}
                    editorTheme={settings.pageStyle === 'dark' ? 'dark' : 'classic'}
                    onClose={() => setFeedbackSession(null)}
                  />
                </Suspense>
              )}
          </>
        ) : (
          <div role="alert">{applicationsText('applicationPageConfigurationError')}</div>
        )}
      </ConfigProvider>
    </ApplicationPageHostProvider>
  );
}
