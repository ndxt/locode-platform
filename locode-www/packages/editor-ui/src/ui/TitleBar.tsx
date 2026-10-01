import React, { useState, useRef, useEffect } from 'react';
import {
  Palette,
  Check,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  PanelBottom,
  PanelRight,
  Terminal,
  Sparkles,
  Maximize,
  Minimize,
  Languages,
  GitBranch,
  LogOut,
  ExternalLink,
  ChevronDown,
  Plus,
  Download,
  Monitor,
  Gitlab,
  PackageCheck,
  PackageOpen,
  PlugZap,
  Braces,
  Skull,
  CircleHelp,
  Building2,
  FolderOpen,
  Search,
} from 'lucide-react';
import { type SupportedLocale, useTranslation } from '@shenbi/i18n';
import { ThemeMode } from './AppShell';
import { FloatingTooltip, TooltipButton } from './FloatingTooltip';
import { resolvePublicAssetUrl } from './publicAssetUrl';

type ProjectSyncStatus = 'normal' | 'cloud' | 'deleted';

export interface ProjectDropdownItem {
  id: string;
  name: string;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  tenantName?: string | undefined;
  gitlabProjectId?: number | undefined;
  branch?: string | undefined;
  syncStatus?: ProjectSyncStatus | undefined;
}

export interface TenantDropdownItem {
  topUnit: string;
  tenantName?: string | undefined;
  creatorName?: string | undefined;
  creatorCode?: string | undefined;
  creator?: string | undefined;
}

export type TitleBarSwitcherVariant = 'project' | 'tenant';

export interface CodexMcpStatus {
  connected: boolean;
  active: boolean;
  lastSeenAt?: string | undefined;
  lastActivityAt?: string | undefined;
  lastToolName?: string | undefined;
}

function getProjectStatusMeta(status?: ProjectSyncStatus): {
  label: string;
  style: React.CSSProperties;
} | null {
  if (status === 'cloud') {
    return {
      label: '云端',
      style: {
        background: 'rgba(75, 158, 250, 0.14)',
        color: 'var(--color-primary)',
      },
    };
  }
  if (status === 'normal') {
    return {
      label: '正常',
      style: {
        background: 'rgba(46, 204, 113, 0.15)',
        color: '#6ee7b7',
      },
    };
  }
  return null;
}

const projectInitialColorByChar: Record<string, React.CSSProperties> = {
  考: { background: '#425466', color: '#ffffff' },
  待: { background: '#5b5fc7', color: '#ffffff' },
  商: { background: '#2563eb', color: '#ffffff' },
  合: { background: '#0f766e', color: '#ffffff' },
  报: { background: '#be4444', color: '#ffffff' },
};

const projectInitialPalette: React.CSSProperties[] = [
  { background: '#425466', color: '#ffffff' },
  { background: '#2563eb', color: '#ffffff' },
  { background: '#0f766e', color: '#ffffff' },
  { background: '#7c3aed', color: '#ffffff' },
  { background: '#be4444', color: '#ffffff' },
  { background: '#b45309', color: '#ffffff' },
];

function getProjectInitialStyle(name: string): React.CSSProperties {
  const initial = name.trim().charAt(0).toUpperCase();
  const preset = projectInitialColorByChar[initial];
  if (preset) {
    return preset;
  }
  const hash = Array.from(name).reduce((total, char) => total + char.charCodeAt(0), 0);
  return (
    projectInitialPalette[hash % projectInitialPalette.length] ?? {
      background: '#425466',
      color: '#ffffff',
    }
  );
}

function formatTenantMetaLabel(tenant: TenantDropdownItem): string | undefined {
  const topUnit = tenant.topUnit.trim();
  if (!topUnit) {
    return undefined;
  }
  const creatorName = tenant.creatorName?.trim();
  const creatorCode = tenant.creatorCode?.trim();
  const legacyCreator = tenant.creator?.trim();
  const creatorLabel =
    creatorName && creatorCode
      ? `${creatorName}/${creatorCode}`
      : creatorName || creatorCode || legacyCreator;
  return creatorLabel ? `${topUnit}（${creatorLabel}）` : topUnit;
}

interface TitleBarProps {
  applicationActions?: React.ReactNode;
  theme: ThemeMode;
  onToggleTheme: (theme: ThemeMode) => void;
  locale: SupportedLocale;
  onChangeLocale: (locale: SupportedLocale) => void;
  showSidebar: boolean;
  onToggleSidebar: () => void;
  showFileContextPanel?: boolean | undefined;
  canToggleFileContextPanel?: boolean | undefined;
  onToggleFileContextPanel?: (() => void) | undefined;
  showInspector: boolean;
  canToggleInspector?: boolean | undefined;
  onToggleInspector: () => void;
  showConsole: boolean;
  canToggleConsole?: boolean | undefined;
  onToggleConsole: () => void;
  assistantPanelButtons?: Array<{
    id: string;
    label: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    activeColorClassName?: string | undefined;
    inactiveColorClassName?: string | undefined;
    activeStyle?: React.CSSProperties | undefined;
    inactiveStyle?: React.CSSProperties | undefined;
    title?: string | undefined;
  }>;
  showAssistantPanel: boolean;
  activeAuxiliaryPanelId?: string | undefined;
  onToggleAssistantPanel: (panelId: string) => void;
  isMaximized: boolean;
  onToggleMaximize: () => void;
  onOpenCommandPalette?: () => void;
  /** Called when user clicks the global file search button */
  onOpenFileSearch?: (() => void) | undefined;
  showContextInfo?: boolean | undefined;
  showWorkbenchControls?: boolean | undefined;
  title?: string | undefined;
  subtitle?: string | undefined;
  tenantName?: string | undefined;
  topUnit?: string | undefined;
  switcherVariant?: TitleBarSwitcherVariant | undefined;
  onOpenTenantWorkbench?: (() => void) | undefined;
  tenantOptions?: TenantDropdownItem[] | undefined;
  selectedTopUnit?: string | undefined;
  onSelectTenant?: ((topUnit: string) => Promise<void> | void) | undefined;
  userAvatarUrl?: string | undefined;
  userName?: string | undefined;
  userTenantRoleName?: string | undefined;
  /** List of branch names for the branch switcher */
  branches?: string[] | undefined;
  /** Called when user selects a different branch */
  onBranchChange?: ((branch: string) => void) | undefined;
  /** Called when user clicks logout */
  onLogout?: (() => void) | undefined;
  /** URL to open the project on GitLab */
  gitlabUrl?: string | undefined;
  /** Called when user clicks project name to open project manager */
  onOpenProjectManager?: (() => void) | undefined;
  /** Project list for dropdown */
  projectList?: ProjectDropdownItem[] | undefined;
  /** Tenant applications for dropdown quick access */
  tenantApplications?: ProjectDropdownItem[] | undefined;
  /** Active project ID */
  activeProjectId?: string | undefined;
  /** Switch to a project */
  onSwitchProject?: ((projectId: string) => void) | undefined;
  /** New Project action */
  onNewProject?: (() => void) | undefined;
  /** Clone Repository action */
  onCloneRepository?: (() => void) | undefined;
  /** Clear local IndexedDB data */
  onClearLocalDatabases?: (() => void) | undefined;
  /** URL to open user-facing IDE documents */
  documentsUrl?: string | undefined;
  /** Called when user clicks the documents help button */
  onOpenDocuments?: (() => void) | undefined;
  /** Called when user clicks the user/avatar area */
  onOpenUserSettings?: (() => void) | undefined;
  /** Called when user imports a project package */
  onImportProject?:
    | ((event: React.ChangeEvent<HTMLInputElement>) => void | Promise<void>)
    | undefined;
  /** Called when user exports the current project package */
  onExportProject?: (() => void | Promise<void>) | undefined;
  /** Called when user opens the current application's Swagger docs */
  onOpenSwaggerDocs?: (() => void) | undefined;
  /** Called when user clicks Codex MCP setup */
  onOpenCodexMcpSetup?: (() => void) | undefined;
  /** Detailed external Codex MCP connection/activity state */
  codexMcpStatus?: CodexMcpStatus | undefined;
  /** Whether an external Codex MCP client has a recent Locode heartbeat */
  codexMcpConnected?: boolean | undefined;
}

export function TitleBar({
  theme,
  onToggleTheme,
  locale,
  onChangeLocale,
  showSidebar,
  onToggleSidebar,
  showFileContextPanel = false,
  canToggleFileContextPanel = false,
  onToggleFileContextPanel,
  showInspector,
  canToggleInspector = true,
  onToggleInspector,
  showConsole,
  canToggleConsole = true,
  onToggleConsole,
  assistantPanelButtons = [],
  showAssistantPanel,
  activeAuxiliaryPanelId,
  onToggleAssistantPanel,
  isMaximized,
  onToggleMaximize,
  onOpenCommandPalette,
  onOpenFileSearch,
  showContextInfo = true,
  applicationActions,
  showWorkbenchControls = true,
  title,
  subtitle,
  tenantName,
  topUnit,
  switcherVariant = 'project',
  onOpenTenantWorkbench,
  tenantOptions = [],
  selectedTopUnit,
  onSelectTenant,
  userAvatarUrl,
  userName,
  userTenantRoleName,
  branches,
  onBranchChange,
  onLogout,
  gitlabUrl,
  onOpenProjectManager,
  projectList,
  tenantApplications,
  activeProjectId,
  onSwitchProject,
  onNewProject,
  onCloneRepository,
  onClearLocalDatabases,
  documentsUrl,
  onOpenDocuments,
  onOpenUserSettings,
  onImportProject,
  onExportProject,
  onOpenSwaggerDocs,
  onOpenCodexMcpSetup,
  codexMcpStatus,
  codexMcpConnected = false,
}: TitleBarProps) {
  const { t } = useTranslation('editorUi');
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string>();
  useEffect(() => {
    setFailedAvatarUrl(undefined);
  }, [userAvatarUrl]);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isLanguageDropdownOpen, setIsLanguageDropdownOpen] = useState(false);
  const [isProjectDropdownOpen, setIsProjectDropdownOpen] = useState(false);
  const locodeLogoUrl = resolvePublicAssetUrl('logo_light_128_transparent.png');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const languageDropdownRef = useRef<HTMLDivElement>(null);
  const projectDropdownRef = useRef<HTMLDivElement>(null);
  const projectZipInputRef = useRef<HTMLInputElement>(null);
  const isTenantSwitcher = switcherVariant === 'tenant';
  const activeProject = [...(projectList ?? []), ...(tenantApplications ?? [])].find(
    (project) => project.id === activeProjectId,
  );
  const activeProjectName = activeProject?.name ?? title ?? 'Locode IDE';
  const isGitLabProject = !!(
    activeProject?.gitlabProjectId ||
    (!activeProjectId && (!!gitlabUrl || !!branches?.length))
  );
  const activeProjectIconStyle = isGitLabProject
    ? { background: '#2b727b', color: 'rgba(255,255,255,0.85)' }
    : getProjectInitialStyle(activeProjectName);
  const visibleTenantApplications = tenantApplications?.slice(0, 5) ?? [];
  const effectiveCodexMcpStatus: CodexMcpStatus = codexMcpStatus ?? {
    connected: codexMcpConnected,
    active: false,
  };
  const isCodexMcpConnected = effectiveCodexMcpStatus.connected || codexMcpConnected;
  const codexMcpLastToolName = effectiveCodexMcpStatus.lastToolName?.trim();
  const isCodexMcpActive =
    isCodexMcpConnected && effectiveCodexMcpStatus.active && Boolean(codexMcpLastToolName);
  const codexMcpLabel = isCodexMcpActive
    ? t('titleBar.codexMcpActive', {
        toolName: codexMcpLastToolName,
      })
    : isCodexMcpConnected
      ? t('titleBar.codexMcpConnected')
      : t('titleBar.codexMcpSetup');
  const codexMcpButtonStyle: React.CSSProperties | undefined = isCodexMcpConnected
    ? {
        color: '#15803d',
        background: 'rgba(34, 197, 94, 0.12)',
        outline: '1px solid rgba(34, 197, 94, 0.45)',
      }
    : undefined;

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
      if (
        languageDropdownRef.current &&
        !languageDropdownRef.current.contains(event.target as Node)
      ) {
        setIsLanguageDropdownOpen(false);
      }
      if (
        projectDropdownRef.current &&
        !projectDropdownRef.current.contains(event.target as Node)
      ) {
        setIsProjectDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [dropdownRef]);

  const themes: { id: ThemeMode; name: string }[] = [
    { id: 'dark', name: t('titleBar.themeOption.dark') },
    { id: 'light', name: t('titleBar.themeOption.light') },
    { id: 'cursor', name: t('titleBar.themeOption.cursor') },
    { id: 'webstorm-dark', name: t('titleBar.themeOption.webstormDark') },
  ];
  const locales: { id: SupportedLocale; name: string }[] = [
    { id: 'zh-CN', name: '简体中文' },
    { id: 'en-US', name: 'English' },
  ];
  const handleOpenDocuments = () => {
    if (onOpenDocuments) {
      onOpenDocuments();
      return;
    }
    if (documentsUrl) {
      window.open(documentsUrl, '_blank', 'noopener,noreferrer');
    }
  };
  const canUseFileContextPanelToggle = Boolean(
    onToggleFileContextPanel && canToggleFileContextPanel,
  );
  const tenantLabel = tenantName ?? topUnit;
  const selectedTenant = tenantOptions.find((tenant) => tenant.topUnit === selectedTopUnit);
  const switcherTenantLabel =
    selectedTenant?.tenantName ?? selectedTenant?.topUnit ?? tenantLabel ?? title ?? 'Locode IDE';
  const switcherTenantIconStyle = getProjectInitialStyle(switcherTenantLabel);
  const canOpenTenantDropdown =
    isTenantSwitcher && Boolean(onSelectTenant) && tenantOptions.length > 0;
  const switcherLabel = isTenantSwitcher ? switcherTenantLabel : (title ?? 'Locode IDE');
  const fileContextPanelLabel = !canToggleFileContextPanel
    ? t('titleBar.noFileContextSidebar')
    : t('titleBar.toggleFileContextSidebar');
  const FileContextPanelIcon = showFileContextPanel ? PanelLeftClose : PanelLeftOpen;
  const consoleToggleClassName = !canToggleConsole
    ? 'cursor-not-allowed text-text-secondary opacity-40'
    : showConsole
      ? 'bg-bg-activity-bar text-primary'
      : 'text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar';
  const inspectorToggleClassName = !canToggleInspector
    ? 'cursor-not-allowed text-text-secondary opacity-40'
    : showInspector
      ? 'bg-bg-activity-bar text-primary'
      : 'text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar';
  const maximizeLabel = isMaximized
    ? t('titleBar.restoreLayout')
    : t('titleBar.maximizeCenterArea');
  // 租户标识前置于应用切换器（Logo 之后）；分支选择模式下仍保持原有位置语义。
  const showTenantChipLeading =
    showContextInfo &&
    !isTenantSwitcher &&
    Boolean(tenantLabel) &&
    !(branches && branches.length > 0 && onBranchChange);
  const tenantChip = tenantLabel ? (
    onOpenTenantWorkbench && topUnit?.trim() ? (
      <TooltipButton
        label="返回租户工作台"
        onClick={onOpenTenantWorkbench}
        className="min-w-0 max-w-[220px] px-2 py-1.5 rounded border-0 bg-transparent text-[13px] font-medium text-text-secondary flex items-center gap-1.5 hover:bg-bg-activity-bar hover:text-text-primary transition-colors cursor-pointer"
      >
        <Building2 size={16} className="opacity-70 stroke-[1.5] shrink-0" />
        <b className="leading-none mt-[1px] truncate">{tenantLabel}</b>
      </TooltipButton>
    ) : (
      <div
        className="min-w-0 max-w-[220px] px-2 py-1.5 rounded text-[13px] font-medium text-text-secondary flex items-center gap-1.5 cursor-default"
        title={tenantLabel}
      >
        <Building2 size={16} className="opacity-70 stroke-[1.5] shrink-0" />
        <b className="leading-none mt-[1px] truncate">{tenantLabel}</b>
      </div>
    )
  ) : null;
  return (
    <div className="relative z-[100] h-8 bg-bg-activity-bar border-b border-border-ide flex items-center justify-between pr-4 shrink-0 select-none">
      <div className="flex min-w-0 items-center h-full">
        {/* ActivityBar Column Header */}
        <div className="w-12 h-full flex items-center justify-center shrink-0">
          <img src={locodeLogoUrl} alt="Locode" className="w-[28px] h-[28px] object-contain" />
        </div>

        {/* Leading Tenant Chip */}
        {showTenantChipLeading ? tenantChip : null}

        {/* Project Switcher Dropdown */}
        <div className="flex min-w-0 shrink-[2] items-center h-full gap-2 pl-2" ref={projectDropdownRef}>
          <div className="relative z-10 flex min-w-0 items-center">
            <button
              className="flex min-w-0 items-center gap-2 px-2.5 py-1.5 rounded bg-transparent hover:bg-[rgba(255,255,255,0.08)] transition-colors cursor-pointer"
              title={switcherLabel}
              onClick={() => {
                if (isTenantSwitcher && !canOpenTenantDropdown) {
                  return;
                }
                setIsProjectDropdownOpen(!isProjectDropdownOpen);
              }}
            >
              {isTenantSwitcher ? (
                <div
                  className="w-[18px] h-[18px] rounded flex items-center justify-center text-[12px] font-medium leading-none shrink-0"
                  style={switcherTenantIconStyle}
                >
                  {switcherTenantLabel.charAt(0).toUpperCase()}
                </div>
              ) : (
                <div className="relative shrink-0 flex items-center">
                  <div
                    className="w-[18px] h-[18px] rounded flex items-center justify-center text-[12px] font-medium leading-none"
                    style={activeProjectIconStyle}
                  >
                    {activeProjectName.charAt(0).toUpperCase()}
                  </div>
                  {isGitLabProject && (
                    <div className="absolute -bottom-1 -right-1 w-3 h-3 bg-bg-activity-bar rounded-full flex items-center justify-center shadow-sm">
                      <Gitlab size={8} className="text-[#fc6d26]" />
                    </div>
                  )}
                </div>
              )}
              <span className="truncate text-[13px] font-medium tracking-wide text-text-primary leading-none mt-[1px]">
                {switcherLabel}
              </span>
              {(!isTenantSwitcher || canOpenTenantDropdown) && (
                <ChevronDown
                  size={14}
                  className="shrink-0 text-text-secondary opacity-50 stroke-[1.5] ml-0.5 mt-[1px]"
                />
              )}
            </button>

            {isProjectDropdownOpen && (
              <div
                className="absolute top-full left-0 mt-1 w-64 bg-bg-panel border border-border-ide rounded-lg shadow-xl py-1 z-50 !text-[14px]"
                style={{
                  boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
                  maxHeight: '90vh',
                  overflow: 'auto',
                }}
              >
                {isTenantSwitcher ? (
                  <>
                    <div className="px-3 py-1.5 text-[10px] font-bold text-text-secondary uppercase tracking-wider">
                      {t('titleBar.tenants')}
                    </div>
                    <div className="max-h-80 overflow-y-auto">
                      {tenantOptions.map((tenant) => {
                        const isActive = tenant.topUnit === selectedTopUnit;
                        const tenantDisplayName = tenant.tenantName ?? tenant.topUnit;
                        const tenantMetaLabel = formatTenantMetaLabel(tenant);
                        return (
                          <button
                            key={tenant.topUnit}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 !text-[14px] transition-colors text-left ${
                              isActive
                                ? 'bg-[rgba(75,158,250,0.12)] text-primary'
                                : 'text-text-primary hover:bg-bg-activity-bar'
                            }`}
                            onClick={() => {
                              if (!isActive && onSelectTenant) {
                                void (async () => {
                                  try {
                                    await onSelectTenant(tenant.topUnit);
                                  } catch {
                                    // The host callback owns user-facing error handling.
                                  }
                                })();
                              }
                              setIsProjectDropdownOpen(false);
                            }}
                          >
                            <div
                              className="w-[18px] h-[18px] rounded flex items-center justify-center text-[11px] font-medium leading-none shrink-0"
                              style={getProjectInitialStyle(tenantDisplayName)}
                            >
                              {tenantDisplayName.charAt(0).toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="truncate font-medium">{tenantDisplayName}</div>
                              {tenantMetaLabel ? (
                                <div className="text-[10px] text-text-muted mt-0.5 truncate">
                                  {tenantMetaLabel}
                                </div>
                              ) : null}
                            </div>
                            {isActive && <Check size={13} className="text-primary shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <>
                    {onNewProject && (
                      <button
                        className="w-full flex items-center gap-2.5 px-3 py-2 !text-[14px] text-text-primary hover:bg-bg-activity-bar transition-colors text-left"
                        onClick={() => {
                          onNewProject();
                          setIsProjectDropdownOpen(false);
                        }}
                      >
                        <Plus size={14} className="text-primary" />
                        {t('titleBar.newProject')}
                      </button>
                    )}

                    {onCloneRepository && (
                      <button
                        className="w-full flex items-center gap-2.5 px-3 py-2 !text-[14px] text-text-primary hover:bg-bg-activity-bar transition-colors text-left"
                        onClick={() => {
                          onCloneRepository();
                          setIsProjectDropdownOpen(false);
                        }}
                      >
                        <Download size={14} className="text-text-secondary" />
                        {t('titleBar.cloneRepository')}
                      </button>
                    )}

                    {onOpenProjectManager && (
                      <button
                        className="w-full flex items-center gap-2.5 px-3 py-2 !text-[14px] text-text-primary hover:bg-bg-activity-bar transition-colors text-left"
                        onClick={() => {
                          onOpenProjectManager();
                          setIsProjectDropdownOpen(false);
                        }}
                      >
                        <FolderOpen size={14} className="text-text-secondary" />
                        {t('titleBar.openTenantApplication')}
                      </button>
                    )}

                    {projectList && projectList.length > 0 && (
                      <>
                        <div className="mx-2 my-1 border-t border-border-ide" />
                        <div className="px-3 py-1.5 text-[10px] font-bold text-text-secondary uppercase tracking-wider">
                          {t('titleBar.openProjects')}
                        </div>
                        {projectList.map((p) => {
                          const isActive = p.id === activeProjectId;
                          const statusMeta = getProjectStatusMeta(p.syncStatus);
                          const tenantLabel = p.tenantName ?? p.topUnit;
                          const shouldShowProjectMeta = Boolean(
                            p.gitlabProjectId || !p.applicationId || tenantLabel || statusMeta,
                          );
                          return (
                            <button
                              key={p.id}
                              className={`w-full flex items-center gap-2.5 px-3 py-2 !text-[14px] transition-colors text-left ${
                                isActive
                                  ? 'bg-[rgba(75,158,250,0.12)] text-primary'
                                  : 'text-text-primary hover:bg-bg-activity-bar'
                              }`}
                              onClick={() => {
                                if (!isActive && onSwitchProject) {
                                  onSwitchProject(p.id);
                                }
                                setIsProjectDropdownOpen(false);
                              }}
                            >
                              <div className="relative shrink-0">
                                <div
                                  className="w-[18px] h-[18px] rounded flex items-center justify-center text-[11px] font-medium"
                                  style={
                                    p.gitlabProjectId
                                      ? {
                                          background: '#2b727b',
                                          color: 'rgba(255,255,255,0.85)',
                                        }
                                      : getProjectInitialStyle(p.name)
                                  }
                                >
                                  {p.name.charAt(0).toUpperCase()}
                                </div>
                                {p.gitlabProjectId && (
                                  <div className="absolute -bottom-1 -right-1 w-3 h-3 bg-bg-panel rounded-full flex items-center justify-center shadow-sm">
                                    <Gitlab size={8} className="text-[#fc6d26]" />
                                  </div>
                                )}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="truncate font-medium">{p.name}</div>
                                {shouldShowProjectMeta ? (
                                  <div className="text-[10px] text-text-muted mt-0.5 flex items-center gap-1.5 flex-wrap">
                                    {p.gitlabProjectId ? (
                                      <span className="flex items-center gap-1">
                                        <GitBranch size={9} /> {p.branch ?? 'main'}
                                      </span>
                                    ) : p.applicationId ? null : (
                                      <span className="flex items-center gap-1">
                                        <Monitor size={9} /> 本地项目
                                      </span>
                                    )}
                                    {p.applicationId && tenantLabel ? (
                                      <span
                                        className="flex min-w-0 max-w-[132px] items-center gap-1"
                                        title={tenantLabel}
                                      >
                                        <Building2 size={9} className="shrink-0" />
                                        <span className="truncate">{tenantLabel}</span>
                                      </span>
                                    ) : null}
                                    {statusMeta ? (
                                      <span
                                        className="rounded px-1.5 py-[1px] text-[9px] font-semibold"
                                        style={statusMeta.style}
                                      >
                                        {statusMeta.label}
                                      </span>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                              {isActive && <Check size={13} className="text-primary shrink-0" />}
                            </button>
                          );
                        })}
                      </>
                    )}

                    {visibleTenantApplications.length > 0 && (
                      <>
                        <div className="mx-2 my-1 border-t border-border-ide" />
                        <div className="px-3 py-1.5 text-[10px] font-bold text-text-secondary uppercase tracking-wider">
                          {t('titleBar.tenantApplications')}
                        </div>
                        {visibleTenantApplications.map((p) => {
                          const tenantLabel = p.tenantName ?? p.topUnit;
                          const statusMeta = getProjectStatusMeta(p.syncStatus);
                          return (
                            <button
                              key={`tenant-${p.id}`}
                              className="w-full flex items-center gap-2.5 px-3 py-2 !text-[14px] transition-colors text-left text-text-primary hover:bg-bg-activity-bar"
                              onClick={() => {
                                if (onSwitchProject) {
                                  onSwitchProject(p.id);
                                }
                                setIsProjectDropdownOpen(false);
                              }}
                            >
                              <div
                                className="w-[18px] h-[18px] rounded flex items-center justify-center text-[11px] font-medium shrink-0"
                                style={getProjectInitialStyle(p.name)}
                              >
                                {p.name.charAt(0).toUpperCase()}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="truncate font-medium">{p.name}</div>
                                <div className="text-[10px] text-text-muted mt-0.5 flex items-center gap-1.5 flex-wrap">
                                  {tenantLabel ? (
                                    <span
                                      className="flex min-w-0 max-w-[132px] items-center gap-1"
                                      title={tenantLabel}
                                    >
                                      <Building2 size={9} className="shrink-0" />
                                      <span className="truncate">{tenantLabel}</span>
                                    </span>
                                  ) : null}
                                  {statusMeta ? (
                                    <span
                                      className="rounded px-1.5 py-[1px] text-[9px] font-semibold"
                                      style={statusMeta.style}
                                    >
                                      {statusMeta.label}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {applicationActions}
          {showContextInfo ? (
            <>
              {branches && branches.length > 0 && onBranchChange ? (
                <div className="relative flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[rgba(255,255,255,0.08)] transition-colors cursor-pointer text-text-secondary">
                  <GitBranch size={14} className="opacity-70 stroke-[1.5]" />
                  <select
                    className="appearance-none bg-transparent cursor-pointer outline-none text-[13px] font-medium z-10 pr-1"
                    value={subtitle ?? ''}
                    onChange={(e) => onBranchChange(e.target.value)}
                  >
                    {branches.map((b) => (
                      <option key={b} value={b} className="bg-bg-panel text-text-primary">
                        {b}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={14}
                    className="opacity-50 stroke-[1.5] -ml-1 z-0 pointer-events-none"
                  />
                </div>
              ) : showTenantChipLeading ? null : subtitle ? (
                <div className="px-2 py-1.5 rounded text-[13px] font-medium text-text-secondary flex items-center gap-1.5 hover:bg-[rgba(255,255,255,0.08)] transition-colors cursor-default">
                  <GitBranch size={14} className="opacity-70 stroke-[1.5]" />
                  <span className="leading-none mt-[1px]">{subtitle}</span>
                </div>
              ) : isTenantSwitcher ? null : (
                <div className="px-2 py-1.5 rounded text-[13px] font-medium text-text-secondary flex items-center gap-1.5 hover:bg-[rgba(255,255,255,0.08)] transition-colors cursor-default">
                  <Monitor size={14} className="opacity-70 stroke-[1.5]" />
                  <span className="leading-none mt-[1px]">{t('titleBar.localProject')}</span>
                </div>
              )}
              {gitlabUrl && (
                <FloatingTooltip label={t('titleBar.openGitLab')}>
                  {(tooltipProps) => (
                    <a
                      href={gitlabUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t('titleBar.openGitLab')}
                      aria-describedby={tooltipProps['aria-describedby']}
                      onFocus={tooltipProps.onFocus}
                      onBlur={tooltipProps.onBlur}
                      onMouseEnter={tooltipProps.onMouseEnter}
                      onMouseLeave={tooltipProps.onMouseLeave}
                      className="text-text-secondary hover:text-text-primary transition-colors"
                    >
                      <ExternalLink size={12} />
                    </a>
                  )}
                </FloatingTooltip>
              )}
            </>
          ) : null}
        </div>
      </div>

      <div className="flex-1 text-center text-[11px] text-text-secondary font-medium"></div>

      <div className="flex shrink-0 items-center gap-2 relative">
        {onImportProject ? (
          <input
            ref={projectZipInputRef}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            style={{ display: 'none' }}
            onChange={onImportProject}
          />
        ) : null}
        {onOpenFileSearch ? (
          <TooltipButton
            label={t('titleBar.openFileSearch')}
            onClick={onOpenFileSearch}
            className="p-1.5 rounded transition-colors text-text-secondary hover:text-text-primary hover:bg-bg-panel"
          >
            <Search size={16} />
          </TooltipButton>
        ) : null}
        {onImportProject ? (
          <TooltipButton
            label={t('titleBar.importProjectPackage')}
            onClick={() => projectZipInputRef.current?.click()}
            className="p-1.5 rounded transition-colors text-text-secondary hover:text-text-primary hover:bg-bg-panel"
          >
            <PackageOpen size={16} />
          </TooltipButton>
        ) : null}
        {onExportProject ? (
          <TooltipButton
            label={t('titleBar.exportProjectPackage')}
            onClick={() => {
              void onExportProject();
            }}
            className="p-1.5 rounded transition-colors text-text-secondary hover:text-text-primary hover:bg-bg-panel"
          >
            <PackageCheck size={16} />
          </TooltipButton>
        ) : null}
        {onOpenSwaggerDocs ? (
          <TooltipButton
            label="Swagger 文档"
            onClick={onOpenSwaggerDocs}
            className="p-1.5 rounded transition-colors text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
          >
            <Braces size={16} />
          </TooltipButton>
        ) : null}
        {onOpenCodexMcpSetup ? (
          <TooltipButton
            label={codexMcpLabel}
            onClick={onOpenCodexMcpSetup}
            className="relative p-1.5 rounded transition-colors text-text-secondary hover:text-text-primary hover:bg-bg-panel"
            style={codexMcpButtonStyle}
          >
            <PlugZap size={16} />
            {isCodexMcpConnected ? (
              <span
                aria-hidden="true"
                className={`locode-mcp-led ${isCodexMcpActive ? 'locode-mcp-led--active' : ''}`}
              />
            ) : null}
          </TooltipButton>
        ) : null}

        {onOpenDocuments || documentsUrl ? (
          <TooltipButton
            label={t('titleBar.openDocuments')}
            onClick={handleOpenDocuments}
            className="p-1.5 rounded transition-colors text-text-secondary hover:text-text-primary hover:bg-bg-panel"
          >
            <CircleHelp size={16} />
          </TooltipButton>
        ) : null}

        {showWorkbenchControls ? (
          <div className="flex items-center gap-1 bg-bg-panel border border-border-ide rounded p-0.5 mr-2">
            <TooltipButton
              label={t('titleBar.toggleSidebar')}
              onClick={onToggleSidebar}
              className={`p-1 rounded transition-colors ${showSidebar ? 'bg-bg-activity-bar text-primary' : 'text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar'}`}
            >
              <PanelLeft size={14} />
            </TooltipButton>
            {onToggleFileContextPanel ? (
              <TooltipButton
                label={fileContextPanelLabel}
                onClick={onToggleFileContextPanel}
                disabled={!canUseFileContextPanelToggle}
                className={`p-1 rounded transition-colors ${
                  !canUseFileContextPanelToggle
                    ? 'cursor-not-allowed text-text-secondary opacity-40'
                    : showFileContextPanel
                      ? 'bg-bg-activity-bar text-primary'
                      : 'text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar'
                }`}
                aria-pressed={canToggleFileContextPanel ? showFileContextPanel : undefined}
              >
                <FileContextPanelIcon size={14} />
              </TooltipButton>
            ) : null}
            <TooltipButton
              label={t('titleBar.toggleConsole')}
              onClick={onToggleConsole}
              disabled={!canToggleConsole}
              className={`p-1 rounded transition-colors ${consoleToggleClassName}`}
            >
              <PanelBottom size={14} />
            </TooltipButton>
            <TooltipButton
              label={t('titleBar.toggleInspector')}
              onClick={onToggleInspector}
              disabled={!canToggleInspector}
              className={`p-1 rounded transition-colors ${inspectorToggleClassName}`}
            >
              <PanelRight size={14} />
            </TooltipButton>
            {assistantPanelButtons.length > 0 ? (
              <>
                {assistantPanelButtons.map((panel) => {
                  const isActive = showAssistantPanel && activeAuxiliaryPanelId === panel.id;
                  const activeClasses =
                    panel.activeColorClassName ?? 'bg-bg-activity-bar text-primary';
                  const inactiveClasses =
                    panel.inactiveColorClassName ??
                    'text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar';
                  const Icon = panel.icon;
                  const panelLabel = panel.title ?? panel.label;
                  return (
                    <TooltipButton
                      key={panel.id}
                      label={panelLabel}
                      aria-pressed={isActive}
                      onClick={() => onToggleAssistantPanel(panel.id)}
                      className={`p-1 rounded transition-colors ${isActive ? activeClasses : inactiveClasses}`}
                      style={isActive ? panel.activeStyle : panel.inactiveStyle}
                    >
                      <Icon size={14} />
                    </TooltipButton>
                  );
                })}
              </>
            ) : (
              <TooltipButton
                label={t('titleBar.toggleAssistantPanel')}
                onClick={() => onToggleAssistantPanel('')}
                className={`p-1 rounded transition-colors ${showAssistantPanel ? 'bg-bg-activity-bar text-primary' : 'text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar'}`}
              >
                <Sparkles size={14} />
              </TooltipButton>
            )}
            <div className="w-[1px] h-3 bg-border-ide mx-0.5" />
            <TooltipButton
              label={t('titleBar.openCommandPalette')}
              onClick={onOpenCommandPalette}
              className="p-1 rounded transition-colors text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
            >
              <Terminal size={14} />
            </TooltipButton>
          </div>
        ) : null}

        {showWorkbenchControls ? (
          <>
            <TooltipButton
              label={maximizeLabel}
              onClick={onToggleMaximize}
              className={`p-1.5 rounded transition-colors ${isMaximized ? 'bg-bg-panel text-primary' : 'text-text-secondary hover:text-text-primary hover:bg-bg-panel'}`}
            >
              {isMaximized ? <Minimize size={16} /> : <Maximize size={16} />}
            </TooltipButton>

            {onClearLocalDatabases ? (
              <TooltipButton
                label={t('titleBar.clearLocalDatabases')}
                onClick={onClearLocalDatabases}
                className="p-1.5 rounded transition-colors text-red-400 hover:text-red-300 hover:bg-red-500/12"
              >
                <Skull size={16} />
              </TooltipButton>
            ) : null}

            <div className="relative" ref={languageDropdownRef}>
              <TooltipButton
                label={t('titleBar.changeLanguage')}
                aria-label={t('statusBar.language')}
                onClick={() => setIsLanguageDropdownOpen(!isLanguageDropdownOpen)}
                className={`flex items-center gap-1.5 p-1.5 rounded transition-colors ${
                  isLanguageDropdownOpen
                    ? 'bg-bg-panel text-primary'
                    : 'text-text-secondary hover:text-text-primary hover:bg-bg-panel'
                }`}
              >
                <Languages size={16} />
              </TooltipButton>

              {isLanguageDropdownOpen && (
                <div className="absolute top-full right-0 mt-1 w-40 bg-bg-panel border border-border-ide rounded shadow-lg py-1 z-50 !text-[14px]">
                  <div className="px-3 py-1.5 text-[10px] font-bold text-text-secondary uppercase tracking-wider border-b border-border-ide mb-1">
                    {t('titleBar.selectLanguage')}
                  </div>
                  {locales.map((option) => (
                    <button
                      key={option.id}
                      onClick={() => {
                        onChangeLocale(option.id);
                        setIsLanguageDropdownOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 !text-[14px] text-text-primary hover:bg-bg-activity-bar transition-colors text-left"
                    >
                      <div className="w-4 flex justify-center">
                        {locale === option.id ? <Check size={14} className="text-primary" /> : null}
                      </div>
                      {option.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : null}

        <div className="relative" ref={dropdownRef}>
          <TooltipButton
            label={t('titleBar.changeTheme')}
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="flex items-center gap-1.5 p-1.5 rounded hover:bg-bg-panel transition-colors text-text-secondary hover:text-text-primary"
          >
            <Palette size={16} />
          </TooltipButton>

          {isDropdownOpen && (
            <div className="absolute top-full right-0 mt-1 w-48 bg-bg-panel border border-border-ide rounded shadow-lg py-1 z-50 !text-[14px]">
              <div className="px-3 py-1.5 text-[10px] font-bold text-text-secondary uppercase tracking-wider border-b border-border-ide mb-1">
                {t('titleBar.selectTheme')}
              </div>
              {themes.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    onToggleTheme(t.id);
                    setIsDropdownOpen(false);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 !text-[14px] text-text-primary hover:bg-bg-activity-bar transition-colors text-left"
                >
                  <div className="w-4 flex justify-center">
                    {theme === t.id && <Check size={14} className="text-primary" />}
                  </div>
                  {t.name}
                </button>
              ))}
            </div>
          )}
        </div>
        {userAvatarUrl || userName ? (
          <div className="flex items-center gap-1.5 pl-2 border-l border-border-ide ml-1">
            {onOpenUserSettings ? (
              <TooltipButton
                label={t('titleBar.personalSettings')}
                onClick={onOpenUserSettings}
                className="flex items-center gap-1.5 rounded px-0.5 py-0.5 text-left text-text-secondary hover:text-text-primary hover:bg-bg-panel"
              >
                {userAvatarUrl && failedAvatarUrl !== userAvatarUrl ? (
                  <img
                    src={userAvatarUrl}
                    alt=""
                    className="w-5 h-5 rounded-full"
                    onError={() => setFailedAvatarUrl(userAvatarUrl)}
                  />
                ) : (
                  <div className="w-5 h-5 rounded-full bg-[#4b9efa] text-white text-[10px] font-semibold flex items-center justify-center">
                    {Array.from(userName?.trim() || '?')[0]}
                  </div>
                )}
                {userName && (
                  <span className="max-w-[180px] truncate text-[13px] text-text-secondary">
                    {userTenantRoleName ? `${userName}「${userTenantRoleName}」` : userName}
                  </span>
                )}
              </TooltipButton>
            ) : (
              <>
                {userAvatarUrl && failedAvatarUrl !== userAvatarUrl ? (
                  <img
                    src={userAvatarUrl}
                    alt=""
                    className="w-5 h-5 rounded-full"
                    onError={() => setFailedAvatarUrl(userAvatarUrl)}
                  />
                ) : (
                  <div className="w-5 h-5 rounded-full bg-[#4b9efa] text-white text-[10px] font-semibold flex items-center justify-center">
                    {Array.from(userName?.trim() || '?')[0]}
                  </div>
                )}
                {userName && (
                  <span className="max-w-[180px] truncate text-[13px] text-text-secondary">
                    {userTenantRoleName ? `${userName}「${userTenantRoleName}」` : userName}
                  </span>
                )}
              </>
            )}
            {onLogout && (
              <TooltipButton
                label={t('titleBar.logout')}
                onClick={onLogout}
                className="p-1 rounded transition-colors text-text-secondary hover:text-text-primary hover:bg-bg-panel"
              >
                <LogOut size={13} />
              </TooltipButton>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
