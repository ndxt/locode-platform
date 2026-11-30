import { pointerSegments, valueAtPointer, type ValidationIssue } from '@shenbi/schema';
import { useBottomPanel } from '../hooks/useBottomPanel';
import React, { useCallback } from 'react';
import { Button } from 'antd';
import { useExecutionStore } from '../store/executionStore';
import { usePageDebugStore } from '../store/pageDebugStore';

import { ArrowDown, ArrowUp, Copy, Trash2, Loader2, RotateCw, CircleAlert } from 'lucide-react';
import {
  type CanvasRendererContribution,
  type CanvasRendererMatchContext,
  type CanvasRendererSidebarPointerDragRequest,
  type CanvasRendererRevealRequest,
  type CanvasRendererRevealTarget,
  type ValidationFileContext,
  type FileProblemsPage,
  type InspectorTabRequestOptions,
  type CanvasRendererHostRuntime,
  type CanvasRendererHostContext,
  collectPluginContributes,
  type ContextMenuArea,
  type EditorPluginActivateResult,
  type EditorPluginCleanup,
  type EditorPluginManifest,
  type EventAssistNavigateTarget,
  type PagePanelOpenMethodRequest,
  type PluginContext,
  type WorkbenchModeId,
  type WorkbenchViewContribution,
  mergeContributions,
} from '@shenbi/editor-plugin-api';
import {
  isFileTabState,
  isFileTabUnavailable,
  isPageSchemaDocType,
  isWorkbenchTabState,
  sameFileContent,
  type FileContent,
  type FileTabState,
  type DocType,
  type FSTreeNode,
  type WorkspaceTextSearchResult,
  type TabState,
  getTreeIdBySchemaNodeId,
} from '@shenbi/editor-core';
import { ActivityBar } from './ActivityBar';
import { SelectionOverlay, type SelectionOverlayAction } from './SelectionOverlay';
import { Sidebar } from './Sidebar';
import { WorkbenchToolbar } from './WorkbenchToolbar';
import { EditorTabs } from './EditorTabs';
import { Inspector } from './Inspector';
import { CommandPalette, type CommandPaletteItem } from './CommandPalette';
import { WorkspaceSearchPalette } from './WorkspaceSearchPalette';
import type { WorkspaceTreeNodeOpenInfo } from '../hooks/useWorkspaceHost';
import { ContextMenuOverlay, type ContextMenuItem } from './ContextMenuOverlay';
import { Console } from './Console';
import type { JobStatusController } from './JobStatusPanel';
import { StatusBar } from './StatusBar';
import { resolvePrimaryPanels, type PrimaryPanelContribution } from './primary-panels';
import { PrimaryPanelHost } from './PrimaryPanelHost';
import { WorkbenchViewHost } from './WorkbenchViewHost';
import { MarkdownDocumentEditor } from './MarkdownDocumentEditor';
import { JsonDocumentEditor } from './JsonDocumentEditor';
import '../styles/editor-ui.css';
import { startDocumentResize, useResize } from '../hooks/useResize';
import {
  resolveDockedAuxiliaryPanelSize,
  useDockedAuxiliaryPanelSize,
} from '../hooks/useDockedAuxiliaryPanelSize';
import { useCanvasDocumentContext } from '../hooks/useCanvasDocumentContext';
import { useCanvasRuntime } from '../hooks/useCanvasRuntime';
import { documentValidationProvider } from '../diagnostics/document-validation-provider';
import { fileProblemsInputVersion } from '../diagnostics/file-problems';
import { useFileProblemsReader } from '../hooks/useFileProblemsReader';
import { useDiagnosticStore } from '../store/diagnosticStore';
import {
  createWorkspacePersistenceService,
  LocodeCacheWorkspacePersistenceAdapter,
  LocalWorkspacePersistenceAdapter,
  readWorkbenchLayoutSnapshot,
  readWorkbenchPreferencesSnapshot,
  WORKSPACE_LAYOUT_NAMESPACE,
  WORKSPACE_PREFERENCES_NAMESPACE,
  WORKSPACE_WORKBENCH_KEY,
  type WorkspacePersistenceAdapter,
} from '../persistence/workspace-persistence';
import { createMarkdownViewPreferences } from '../persistence/markdown-view-preferences';
import {
  evaluateShortcutWhen,
  evaluateWhenExpression,
  findMatchingShortcut,
  getShortcutEventContext,
} from '../shortcuts/shortcut-manager';
import {
  createHostCommandRegistry,
  hostCommandsToContextMenus,
  hostCommandsToMenus,
  hostCommandsToShortcuts,
} from '../commands/host-command-registry';
import {
  changeLanguage,
  DEFAULT_LOCALE,
  i18n,
  isSupportedLocale,
  useCurrentLocale,
  useTranslation,
  type SupportedLocale,
} from '@shenbi/i18n';
import type { PageSchema } from '@shenbi/schema';

function translateHostCommand(key: string, values?: Record<string, unknown>): string {
  return i18n.t(key, { ns: 'editorUi', ...values });
}

import { TitleBar } from './TitleBar';
import type {
  ActivityBarItemContribution,
  ActivityBarOrderState,
  ActivityBarProps,
} from './ActivityBar';
import type { SidebarProps } from './Sidebar';
import type { InspectorProps } from './Inspector';
import type { ToolbarMenuItem } from './ToolbarMenus';
import { resolveActivityBarItems } from './activitybar-items';
import type { CanvasDropTarget, CanvasSurfaceHandle, CanvasToolMode } from '../canvas/types';
import { createBuiltinSidebarTabs, type SidebarTabContribution } from './sidebar-tabs';
import { PanelSidecarProvider, type PanelSidecarResizeState } from './PanelSidecar';
import {
  FLOATING_AUXILIARY_PANEL_MARGIN,
  FLOATING_AUXILIARY_PANEL_MIN_HEIGHT,
  FLOATING_AUXILIARY_PANEL_MIN_WIDTH,
  FloatingAuxiliaryPanelFrame,
  clampFloatingAuxiliaryPanelBounds,
  type FloatingAuxiliaryPanelBounds,
} from './FloatingAuxiliaryPanelFrame';
import type { ProjectDropdownItem, TenantDropdownItem, TitleBarSwitcherVariant } from './TitleBar';
import { SchemaJsonViewer } from './SchemaJsonViewer';
import { locodeLogoMaskUrl } from '../assets/branding';
import { ComponentQuickInsertPanel } from '../panels/ComponentQuickInsertPanel';
import { recordComponentUsage } from '../panels/component-usage';
import { getComponentQuickInsertPostAction } from '../component-presets/quick-insert-smart-actions';
import {
  getAvailableInspectorTabs,
  resolveInspectorTabs,
  type InspectorTabRenderContext,
} from './inspector-tabs';
import {
  canUseDesignerPanels as canUseDesignerPanelsForMode,
  getTabWorkbenchModeId,
} from './workbench-mode';
import type { AuxiliaryPanelContribution } from '@shenbi/editor-plugin-api';

const TOOLBAR_DOC_TYPES = new Set<DocType>([
  'page',
  'mobile',
  'api',
  'flow',
  'tableDesign',
  'requirement',
  'plan',
  'react-page',
]);
const IMAGE_EXPORT_DOC_TYPES = new Set<DocType>(['page', 'mobile', 'api', 'flow', 'tableDesign']);
const ADMIN_HIDDEN_AUXILIARY_PANEL_IDS = new Set(['locode-ai-agents']);

export function resolveVisibleAuxiliaryPanels(
  panels: readonly AuxiliaryPanelContribution[],
  activeWorkbenchModeId?: WorkbenchModeId | undefined,
): AuxiliaryPanelContribution[] {
  return [...panels]
    .filter(
      (panel) =>
        !(activeWorkbenchModeId === 'admin' && ADMIN_HIDDEN_AUXILIARY_PANEL_IDS.has(panel.id)),
    )
    .sort((left, right) => (left.order ?? 0) - (right.order ?? 0));
}

export function isRuntimePreviewableDocType(docType: DocType | undefined): boolean {
  return Boolean(docType && (isPageSchemaDocType(docType) || docType === 'react-page'));
}

interface AppShellProps {
  children: React.ReactNode;
  workspaceId: string;
  renderMode?: 'direct' | 'iframe';
  canvasReadOnly?: boolean;
  /** Optional externally-controlled page debug runtime flag */
  pageDebugActive?: boolean;
  /** Optional externally-controlled page debug runtime epoch */
  pageDebugRunEpoch?: number;
  toolbarExtra?: React.ReactNode;
  applicationActions?: React.ReactNode;
  showRuntimePageButton?: boolean | undefined;
  onOpenSwaggerDocs?: (() => void) | undefined;
  activityBarProps?: ActivityBarProps;
  sidebarProps?: SidebarProps;
  inspectorProps?: InspectorProps;
  plugins?: EditorPluginManifest[];
  pluginContext?: PluginContext;
  resourceCommandExecutor?:
    | ((commandId: string, payload?: unknown) => Promise<unknown>)
    | undefined;
  /** 作业控制接口（数据中台定时任务），透传给 Console 的接口日志面板 */
  jobController?: JobStatusController;
  persistenceAdapter?: WorkspacePersistenceAdapter;
  onCanvasSelectNode?: (nodeId: string) => void;
  /** 点击画布空白区域时取消选中 */
  onCanvasDeselectNode?: () => void;
  selectedNodeTreeId?: string;
  /** 当前选中节点的 schema node id（用于画布选中高亮框） */
  selectedNodeSchemaId?: string;
  canCanvasDropInsideNode?: (nodeSchemaId: string) => boolean;
  onCanvasInsertComponent?: (componentType: string, target: CanvasDropTarget) => void;
  onCanvasMoveSelectedNode?: (target: CanvasDropTarget) => void;
  canDeleteSelectedNode?: boolean;
  canDuplicateSelectedNode?: boolean;
  canMoveSelectedNodeUp?: boolean;
  canMoveSelectedNodeDown?: boolean;
  schemaName?: string | undefined;
  breadcrumbItems?: { id: string; label: string }[];
  /** 面包屑项被点击时回调 */
  onBreadcrumbSelect?: (nodeId: string) => void;
  /** 面包屡项 hover 时回调（传入 tree node ID 或 null） */
  onBreadcrumbHover?: (nodeId: string | null) => void;
  /** 面包屑 hover 对应的 schema node id（用于画布 hover 高亮） */
  hoveredNodeSchemaId?: string | null | undefined;
  /** Multi-tab mode */
  tabs?: TabState[] | undefined;
  activeTabId?: string | undefined;
  savingFileIds?: Set<string> | undefined;
  remoteConflictFileIds?: ReadonlySet<string> | undefined;
  remoteChangeConflict?:
    | {
        message: string;
        onCompare: () => void;
        onKeepLocal: () => void;
        onAcceptRemote: () => void;
      }
    | undefined;
  onActivateTab?: ((fileId: string) => void) | undefined;
  onCloseTab?: ((fileId: string) => void) | undefined;
  onCloseOtherTabs?: ((fileId: string) => void) | undefined;
  onCloseRightTabs?: ((fileId: string) => void) | undefined;
  onCloseAllTabs?: (() => void) | undefined;
  onCloseSavedTabs?: (() => void) | undefined;
  onMoveTab?: ((fromIndex: number, toIndex: number) => void) | undefined;
  onPinTab?: ((fileId: string) => void) | undefined;
  onRevealNodeInExplorer?: ((nodeId: string) => void) | undefined;
  /** Called when a non-page canvas renderer changes dirty state (for TabManager integration) */
  onCanvasDocumentDirtyChange?: ((fileId: string, dirty: boolean) => void) | undefined;
  getRendererHistory?:
    | ((
        fileId: string,
      ) => { current: string; undoStack: string[]; redoStack: string[] } | undefined)
    | undefined;
  setRendererHistory?:
    | ((
        fileId: string,
        snapshot: { current: string; undoStack: string[]; redoStack: string[] },
      ) => void)
    | undefined;
  /** Called when a non-page canvas renderer updates its document schema. */
  onCanvasDocumentSchemaChange?: ((fileId: string, schema: FileContent) => void) | undefined;
  /** Called when a non-page canvas renderer updates undo/redo availability. */
  onCanvasDocumentUndoRedoStateChange?:
    | ((fileId: string, state: { canUndo: boolean; canRedo: boolean }) => void)
    | undefined;
  /** Subscribe to successful saves with their file ID, persisted and working bodies.
   * Acknowledge only the matching renderer; never rerun its pre-save callback. */
  onRendererSaveNotify?:
    | ((
        dispatch: (
          fileId: string,
          content: FileContent,
          working: FileContent,
          metadata?: { contentAcknowledged?: boolean },
        ) => void,
      ) => () => void)
    | undefined;
  /** Read initial content for a renderer-owned tab from DocumentSessionManager. */
  getRendererContent?: ((fileId: string) => FileContent | undefined) | undefined;
  /** Invalidation signal for same-tab renderer content updates in the host session. */
  rendererContentVersion?: number | undefined;
  /** Exposes the active renderer document dispatch so host toolbars can trigger save/undo/redo. */
  onRendererDocumentDispatchChange?:
    | ((
        dispatch: {
          fileId: string;
          save: () => Promise<void>;
          undo: () => void;
          redo: () => void;
          getWorkingDocument: () => FileContent;
          replaceWorkingDocument: (content: FileContent) => void;
        } | null,
      ) => void)
    | undefined;
  /** Title displayed in the title bar (defaults to 'Shenbi IDE') */
  title?: string;
  /** Subtitle displayed in the title bar (defaults to 'Editor UI Package') */
  subtitle?: string | undefined;
  /** Tenant display name for backend application projects. */
  tenantName?: string | undefined;
  /** Returns from the application editor to the current tenant workbench. */
  onOpenTenantWorkbench?: (() => void) | undefined;
  /** Tenant code fallback for backend application projects. */
  topUnit?: string | undefined;
  /** Available tenants for the admin-mode title bar switcher. */
  tenantOptions?: TenantDropdownItem[] | undefined;
  /** Currently selected tenant code for the admin-mode title bar switcher. */
  selectedTopUnit?: string | undefined;
  /** Switches the active tenant from the admin-mode title bar switcher. */
  onSelectTenant?: ((topUnit: string) => Promise<void> | void) | undefined;
  /** User avatar URL to show in title bar */
  userAvatarUrl?: string | undefined;
  /** Username to show in title bar */
  userName?: string | undefined;
  /** Current tenant role name to show after the username in title bar */
  userTenantRoleName?: string | undefined;
  /** Called when user logs out */
  onLogout?: (() => void) | undefined;
  /** Called when user clicks project name to open project manager */
  onOpenProjectManager?: (() => void) | undefined;
  onOpenProjectDropdown?: (() => void) | undefined;
  /** Project list for the TitleBar dropdown */
  projectList?: ProjectDropdownItem[] | undefined;
  /** Tenant application quick access list for the TitleBar dropdown */
  tenantApplications?: ProjectDropdownItem[] | undefined;
  /** Active project ID for the TitleBar dropdown */
  activeProjectId?: string | undefined;
  /** Switch to a project from the TitleBar dropdown */
  onSwitchProject?: ((projectId: string) => void) | undefined;
  /** Opens the active page file in the standalone applications runtime. */
  onOpenRuntimePage?: ((file: FileTabState) => void) | undefined;
  /** URL of the product documentation center. */
  documentsUrl?: string | undefined;
  /** Opens the current project's documents from the IDE title bar. */
  onOpenDocuments?: (() => void) | undefined;
  /** Preferred workbench mode for entries that intentionally start outside the designer. */
  initialWorkbenchModeId?: WorkbenchModeId | undefined;
  /** Workbench view to open when the shell starts without an active tab. */
  initialWorkbenchView?:
    | {
        viewId: string;
        label?: string | undefined;
        instanceId?: string | undefined;
        preview?: boolean | undefined;
        params?: Record<string, unknown> | undefined;
      }
    | undefined;
  /** Workspace file tree backing file-name and full-text search. */
  searchFiles?: FSTreeNode[] | undefined;
  /** Opens a file chosen in the workspace search palette. */
  onSearchOpenFile?: ((fileId: string, node?: WorkspaceTreeNodeOpenInfo) => void) | undefined;
  /** Searches the selected visible files, including current working documents. */
  searchText?:
    | ((
        query: string,
        files: readonly FSTreeNode[],
        signal: AbortSignal,
      ) => Promise<WorkspaceTextSearchResult>)
    | undefined;
}

export type ThemeMode = 'light' | 'dark' | 'cursor' | 'webstorm-dark';

const MAX_RECENT_COMMANDS = 6;

const THEME_CLASSES = [
  'theme-light',
  'theme-dark',
  'theme-cursor',
  'theme-webstorm-light',
  'theme-webstorm-dark',
] as const;

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'cursor' || value === 'webstorm-dark';
}

function resolveThemeModeFromDocument(): ThemeMode | undefined {
  if (typeof document === 'undefined') {
    return undefined;
  }

  if (document.documentElement.classList.contains('theme-light')) {
    return 'light';
  }
  if (document.documentElement.classList.contains('theme-dark')) {
    return 'dark';
  }
  if (document.documentElement.classList.contains('theme-cursor')) {
    return 'cursor';
  }
  if (document.documentElement.classList.contains('theme-webstorm-dark')) {
    return 'webstorm-dark';
  }
  return undefined;
}

function resolveInitialTheme(
  workspaceId: string,
  persistenceAdapter: WorkspacePersistenceAdapter,
): ThemeMode {
  const documentTheme = resolveThemeModeFromDocument();
  if (documentTheme) {
    return documentTheme;
  }

  const storedPreferences = readWorkbenchPreferencesSnapshot(workspaceId, {
    preferredSource:
      persistenceAdapter instanceof LocodeCacheWorkspacePersistenceAdapter
        ? 'locode-cache'
        : 'local-storage',
  });
  return isThemeMode(storedPreferences?.theme) ? storedPreferences.theme : 'light';
}

const EMPTY_WORKSPACE_SHORTCUTS = [
  { id: 'openSearch', keybinding: 'Mod+Shift+F' },
  { id: 'openCommandPalette', keybinding: 'Mod+Shift+P' },
  { id: 'toggleSidebar', keybinding: 'Mod+B' },
  { id: 'showConsole', keybinding: 'Mod+J' },
  { id: 'showInspector', keybinding: 'Mod+Shift+I' },
  { id: 'showAssistantPanel', keybinding: 'Mod+Shift+A' },
] as const;

function debugAppShellPersistence(message: string, details: Record<string, unknown>): void {
  if (typeof console === 'undefined' || !isLocodePersistenceDebugEnabled()) {
    return;
  }
  console.info(`[AppShellPersistence] ${message}`, details);
}

function warnAppShellPersistence(message: string, details: Record<string, unknown>): void {
  if (typeof console === 'undefined') {
    return;
  }
  console.warn(`[AppShellPersistence] ${message}`, details);
}

function isLocodePersistenceDebugEnabled(): boolean {
  if (typeof localStorage === 'undefined') {
    return false;
  }
  try {
    return localStorage.getItem('locode.persistenceDebug') === '1';
  } catch {
    return false;
  }
}

function isApplePlatform() {
  if (typeof navigator === 'undefined') {
    return false;
  }
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    '';
  return /(Mac|iPhone|iPad|iPod)/i.test(platform);
}

function formatShortcutKeybinding(keybinding: string, isApple: boolean): string[] {
  return keybinding.split('+').map((segment) => {
    switch (segment) {
      case 'Mod':
        return isApple ? 'Cmd' : 'Ctrl';
      default:
        return segment;
    }
  });
}

function EmptyWorkspaceShortcutKey({ keys }: { keys: readonly string[] }) {
  return (
    <div className="flex items-center gap-[4px]">
      {keys.map((key, index) => (
        <React.Fragment key={`${key}-${index}`}>
          {index > 0 ? <span className="text-text-muted text-[11px]">+</span> : null}
          <kbd className="flex h-[20px] min-w-[20px] items-center justify-center rounded-[3px] border border-border-ide bg-active-bg px-[5px] text-[11px] text-text-muted">
            {key}
          </kbd>
        </React.Fragment>
      ))}
    </div>
  );
}

class CanvasRendererErrorBoundary extends React.Component<
  { children: React.ReactNode; resetKey?: string | undefined },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(previousProps: { resetKey?: string | undefined }) {
    if (previousProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Canvas renderer crashed', error, errorInfo);
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center bg-bg-canvas p-6">
        <div className="max-w-[520px] rounded-lg border border-red-500/30 bg-bg-panel p-4 text-left shadow-sm">
          <div className="mb-2 text-[13px] font-semibold text-red-500">
            {i18n.t('hostMessages.canvasRenderFailed', { ns: 'editorUi' })}
          </div>
          <div className="mb-3 text-[12px] leading-5 text-text-secondary">
            {i18n.t('hostMessages.canvasRenderFailedDescription', { ns: 'editorUi' })}
          </div>
          <pre className="max-h-[160px] overflow-auto rounded border border-border-ide bg-bg-sidebar p-2 text-[11px] leading-5 text-text-secondary">
            {this.state.error.message || String(this.state.error)}
          </pre>
        </div>
      </div>
    );
  }
}

function EmptyWorkspaceState() {
  const { t } = useTranslation('editorUi');
  const applePlatform = isApplePlatform();
  return (
    <div className="flex-1 flex flex-col items-center justify-center bg-bg-canvas px-8 py-12 select-none">
      <div
        className="pointer-events-none mb-7 h-48 w-48 bg-gradient-to-br from-[#F7C84A] via-[#F0A722] to-[#D8890A] opacity-20 dark:opacity-25"
        style={{
          WebkitMaskImage: locodeLogoMaskUrl,
          WebkitMaskSize: 'contain',
          WebkitMaskRepeat: 'no-repeat',
          WebkitMaskPosition: 'center',
          maskImage: locodeLogoMaskUrl,
          maskSize: 'contain',
          maskRepeat: 'no-repeat',
          maskPosition: 'center',
        }}
      />
      <div className="mb-6 text-center">
        <div className="text-[15px] font-medium text-text-secondary mb-1">
          {t('emptyWorkspace.title')}
        </div>
        <div className="text-[12px] text-text-muted max-w-[360px] leading-[1.6]">
          {t('emptyWorkspace.description')}
        </div>
      </div>
      <div className="flex flex-col gap-[8px]">
        {EMPTY_WORKSPACE_SHORTCUTS.map((shortcut) => (
          <div
            key={shortcut.id}
            className="flex items-center justify-between gap-[40px] min-w-[300px]"
          >
            <span className="text-[12px] text-text-secondary">
              {t(`hostCommands.${shortcut.id}`)}
            </span>
            <EmptyWorkspaceShortcutKey
              keys={formatShortcutKeybinding(shortcut.keybinding, applePlatform)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function isPromiseLike(value: unknown): value is Promise<unknown> {
  return Boolean(value) && typeof (value as Promise<unknown>).then === 'function';
}

function isCleanup(value: unknown): value is EditorPluginCleanup {
  return typeof value === 'function';
}

const FILES_PRIMARY_PANEL_ID = 'files';

const EMPTY_SEARCH_TREE: FSTreeNode[] = [];

function resolveActivityItemPanelId(
  item: ActivityBarItemContribution,
  panels: PrimaryPanelContribution[],
): string | undefined {
  const targetPanelId =
    item.target?.type === 'panel'
      ? item.target.panelId
      : item.target?.type === 'workbenchMode'
        ? item.target.panelId
        : item.target?.type === 'action'
          ? item.id
          : undefined;
  if (!targetPanelId) {
    return undefined;
  }
  return panels.some((panel) => panel.id === targetPanelId) ? targetPanelId : undefined;
}

function resolveWorkbenchViewActivityPanelId(
  viewId: string | undefined,
  modeId: WorkbenchModeId,
  items: ActivityBarItemContribution[],
): string | null | undefined {
  if (!viewId) {
    return undefined;
  }
  const activityItem = items.find((item) => {
    if ((item.modeId ?? 'ide') !== modeId) {
      return false;
    }
    if (item.relatedViewIds?.includes(viewId)) {
      return true;
    }
    if (item.target?.type === 'workbenchMode') {
      return item.target.viewId === viewId;
    }
    return item.target?.type === 'workbenchView' && item.target.viewId === viewId;
  });
  if (!activityItem) {
    return undefined;
  }
  if (activityItem.target?.type === 'panel') {
    return activityItem.target.panelId;
  }
  if (activityItem.target?.type === 'workbenchMode') {
    return activityItem.target.panelId ?? null;
  }
  return null;
}

function resolveWorkbenchViewActivityItem(
  viewId: string | undefined,
  modeId: WorkbenchModeId,
  items: ActivityBarItemContribution[],
): ActivityBarItemContribution | undefined {
  if (!viewId) {
    return undefined;
  }
  return items.find((item) => {
    if ((item.modeId ?? 'ide') !== modeId) {
      return false;
    }
    if (item.relatedViewIds?.includes(viewId)) {
      return true;
    }
    if (item.target?.type === 'workbenchMode') {
      return item.target.viewId === viewId;
    }
    return item.target?.type === 'workbenchView' && item.target.viewId === viewId;
  });
}

function resolvePanelActivityItem(
  panelId: string,
  items: ActivityBarItemContribution[],
  panels: PrimaryPanelContribution[],
): ActivityBarItemContribution | undefined {
  return items.find((item) => resolveActivityItemPanelId(item, panels) === panelId);
}

function resolveFileTabActivityPanel(
  docType: string | undefined,
  items: ActivityBarItemContribution[],
  panels: PrimaryPanelContribution[],
): { activityItem: ActivityBarItemContribution; panelId: string } | undefined {
  const relatedActivityItem = docType
    ? items.find((item) => item.relatedDocTypes?.includes(docType))
    : undefined;
  const relatedPanelId = relatedActivityItem
    ? resolveActivityItemPanelId(relatedActivityItem, panels)
    : undefined;
  if (relatedActivityItem && relatedPanelId) {
    return { activityItem: relatedActivityItem, panelId: relatedPanelId };
  }

  const filesActivityItem = resolvePanelActivityItem(FILES_PRIMARY_PANEL_ID, items, panels);
  const filesPanelId = filesActivityItem
    ? resolveActivityItemPanelId(filesActivityItem, panels)
    : undefined;
  if (!filesActivityItem || !filesPanelId) {
    return undefined;
  }
  return { activityItem: filesActivityItem, panelId: filesPanelId };
}

function isElementTarget(target: EventTarget | null): target is HTMLElement {
  return (
    Boolean(target) &&
    typeof (target as Node).nodeType === 'number' &&
    (target as Node).nodeType === 1 &&
    typeof (target as HTMLElement).closest === 'function'
  );
}

const CANVAS_INTERACTIVE_TARGET_SELECTOR = [
  'input',
  'textarea',
  'button',
  'select',
  '[contenteditable="true"]',
  '[role="combobox"]',
  '.ant-select',
  '.ant-picker',
  '.ant-cascader-picker',
  '.ant-input',
  '.ant-input-number',
  '.ant-mentions',
].join(',');

function isCanvasInteractiveTarget(target: HTMLElement): boolean {
  return Boolean(target.closest(CANVAS_INTERACTIVE_TARGET_SELECTOR));
}

function getInitialActiveEditorTab(
  tabs: TabState[] | undefined,
  activeTabId: string | undefined,
): TabState | undefined {
  return tabs?.find((tab) => tab.fileId === activeTabId) ?? tabs?.[0];
}

function activityClosesConsole(
  item: ActivityBarItemContribution,
  views: readonly WorkbenchViewContribution[],
): boolean {
  const viewIds = [...(item.relatedViewIds ?? [])];
  if (item.target?.type === 'workbenchView' || item.target?.type === 'workbenchMode') {
    if (item.target.viewId) viewIds.push(item.target.viewId);
  }
  return views.some((view) => view.consolePolicy && viewIds.includes(view.id));
}

function resolveInitialWorkbenchModeId(
  workspaceId: string,
  tabs: TabState[] | undefined,
  activeTabId: string | undefined,
  plugins: EditorPluginManifest[] | undefined,
  persistenceAdapter: WorkspacePersistenceAdapter,
  initialWorkbenchModeId?: WorkbenchModeId | undefined,
): WorkbenchModeId {
  const initialTab = getInitialActiveEditorTab(tabs, activeTabId);
  if (!initialTab) {
    if (initialWorkbenchModeId) {
      return initialWorkbenchModeId;
    }
    const preferredSource =
      persistenceAdapter instanceof LocodeCacheWorkspacePersistenceAdapter
        ? 'locode-cache'
        : persistenceAdapter instanceof LocalWorkspacePersistenceAdapter
          ? 'local-storage'
          : undefined;
    const storedLayout = preferredSource
      ? readWorkbenchLayoutSnapshot(workspaceId, { preferredSource })
      : undefined;
    return typeof storedLayout?.activeWorkbenchModeId === 'string'
      ? storedLayout.activeWorkbenchModeId
      : 'ide';
  }
  const workbenchViews = mergeContributions([], collectPluginContributes(plugins).workbenchViews);
  return getTabWorkbenchModeId(initialTab, workbenchViews);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isCanvasRendererRevealTarget(value: unknown): value is CanvasRendererRevealTarget {
  if (!isRecord(value)) return false;
  if (value.kind === 'schema-node' || value.kind === 'gateway-node') {
    return typeof value.id === 'string' && Boolean(value.id.trim());
  }
  if (value.kind === 'database-table') {
    return typeof value.tableName === 'string' && Boolean(value.tableName.trim());
  }
  return (
    value.kind === 'database-relation' &&
    typeof value.sourceTable === 'string' &&
    Boolean(value.sourceTable.trim()) &&
    typeof value.targetTable === 'string' &&
    Boolean(value.targetTable.trim())
  );
}

function parseCanvasRendererRevealRequest(value: unknown): CanvasRendererRevealRequest | undefined {
  if (
    !isRecord(value) ||
    typeof value.fileId !== 'string' ||
    !value.fileId.trim() ||
    !isCanvasRendererRevealTarget(value.target)
  ) {
    return undefined;
  }
  return { fileId: value.fileId.trim(), target: value.target };
}

function waitForAnimationFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function isPageSchema(value: unknown): value is PageSchema {
  return isRecord(value) && 'body' in value;
}

function resolveCanvasRenderer(
  renderers: CanvasRendererContribution[],
  context: CanvasRendererMatchContext | null,
): CanvasRendererContribution | undefined {
  if (!context?.file.type) {
    return undefined;
  }
  return renderers.find((renderer) => {
    if (!renderer.docTypes.includes(context.file.type!)) {
      return false;
    }
    return renderer.matches ? renderer.matches(context) : true;
  });
}

function getRendererTabSchema(tab: TabState | undefined): Record<string, unknown> | undefined {
  const schema = (tab as (TabState & { schema?: unknown }) | undefined)?.schema;
  return isRecord(schema) ? schema : undefined;
}

interface StoredLayoutState {
  activeWorkbenchModeId?: WorkbenchModeId;
  showSidebar?: boolean;
  showInspector?: boolean;
  showConsole?: boolean;
  showAssistantPanel?: boolean;
  activeAuxiliaryPanelId?: string;
  activePrimaryPanelId?: string;
  activeActivityItemId?: string;
  showFileContextPanel?: boolean;
  activeFileContextTabId?: string;
  sidebarSize?: number;
  fileContextPanelSize?: number;
  inspectorSize?: number;
  assistantPanelSize?: number;
  auxiliaryPanelLayouts?: Record<string, StoredAuxiliaryPanelLayoutState>;
  consoleSize?: number;
  panelSidecarSizes?: Record<string, number>;
  activityBarOrder?: ActivityBarOrderState;
}

interface StoredAuxiliaryPanelLayoutState {
  mode: 'docked' | 'floating';
  dockedWidth: number;
  floatingBounds: FloatingAuxiliaryPanelBounds;
}

interface StoredWorkbenchPreferences {
  theme?: ThemeMode;
  locale?: SupportedLocale;
}

function normalizeStoredAuxiliaryPanelLayouts(
  value: unknown,
): Record<string, StoredAuxiliaryPanelLayoutState> {
  if (!isRecord(value)) return {};
  const layouts: Record<string, StoredAuxiliaryPanelLayoutState> = {};
  Object.entries(value).forEach(([panelId, candidate]) => {
    if (!panelId || !isRecord(candidate)) return;
    const floatingBounds = isRecord(candidate.floatingBounds) ? candidate.floatingBounds : {};
    layouts[panelId] = {
      mode: candidate.mode === 'floating' ? 'floating' : 'docked',
      dockedWidth: Math.min(Math.max(finitePositive(candidate.dockedWidth, 300), 200), 800),
      floatingBounds: {
        x: finiteNumber(floatingBounds.x, FLOATING_AUXILIARY_PANEL_MARGIN),
        y: finiteNumber(floatingBounds.y, FLOATING_AUXILIARY_PANEL_MARGIN),
        width: finitePositive(floatingBounds.width, FLOATING_AUXILIARY_PANEL_MIN_WIDTH),
        height: finitePositive(floatingBounds.height, FLOATING_AUXILIARY_PANEL_MIN_HEIGHT),
      },
    };
  });
  return layouts;
}

function createDefaultAuxiliaryPanelLayout(
  dockedWidth: number,
  container: HTMLElement | null,
): StoredAuxiliaryPanelLayoutState {
  const rect = container?.getBoundingClientRect();
  const containerWidth = rect?.width || container?.clientWidth || 0;
  const containerHeight = rect?.height || container?.clientHeight || 0;
  const requestedBounds: FloatingAuxiliaryPanelBounds = {
    x: containerWidth || FLOATING_AUXILIARY_PANEL_MARGIN,
    y: FLOATING_AUXILIARY_PANEL_MARGIN,
    width: Math.max(FLOATING_AUXILIARY_PANEL_MIN_WIDTH, dockedWidth),
    height: Math.max(
      FLOATING_AUXILIARY_PANEL_MIN_HEIGHT,
      containerHeight > 0
        ? Math.min(720, containerHeight - FLOATING_AUXILIARY_PANEL_MARGIN * 2)
        : 720,
    ),
  };
  return {
    mode: 'docked',
    dockedWidth,
    floatingBounds: clampFloatingAuxiliaryPanelBounds(requestedBounds, {
      width: containerWidth,
      height: containerHeight,
    }),
  };
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function finitePositive(value: unknown, fallback: number): number {
  const number = finiteNumber(value, fallback);
  return number > 0 ? number : fallback;
}

type FileContextSidebarTabContribution = SidebarTabContribution & {
  defaultActive?: boolean;
};

export function AppShell({
  children,
  workspaceId,
  renderMode = 'direct',
  canvasReadOnly = false,
  pageDebugActive,
  pageDebugRunEpoch,
  toolbarExtra,
  applicationActions,
  showRuntimePageButton = true,
  onOpenSwaggerDocs,
  activityBarProps,
  sidebarProps,
  inspectorProps,
  plugins,
  pluginContext,
  resourceCommandExecutor,
  jobController,
  persistenceAdapter,
  onCanvasSelectNode,
  onCanvasDeselectNode,
  selectedNodeTreeId,
  selectedNodeSchemaId,
  canCanvasDropInsideNode,
  onCanvasInsertComponent,
  onCanvasMoveSelectedNode,
  canDeleteSelectedNode,
  canDuplicateSelectedNode,
  canMoveSelectedNodeUp,
  canMoveSelectedNodeDown,
  schemaName,
  breadcrumbItems,
  onBreadcrumbSelect,
  onBreadcrumbHover,
  hoveredNodeSchemaId,
  tabs,
  activeTabId,
  savingFileIds,
  remoteConflictFileIds,
  remoteChangeConflict,
  onActivateTab,
  onCloseTab,
  onCloseOtherTabs,
  onCloseRightTabs,
  onCloseAllTabs,
  onCloseSavedTabs,
  onMoveTab,
  onPinTab,
  onRevealNodeInExplorer,
  onCanvasDocumentDirtyChange,
  onCanvasDocumentSchemaChange,
  onCanvasDocumentUndoRedoStateChange,
  getRendererHistory,
  setRendererHistory,
  onRendererSaveNotify,
  getRendererContent,
  rendererContentVersion,
  onRendererDocumentDispatchChange,
  title,
  subtitle,
  tenantName,
  onOpenTenantWorkbench,
  topUnit,
  tenantOptions,
  selectedTopUnit,
  onSelectTenant,
  userAvatarUrl,
  userName,
  userTenantRoleName,
  onLogout,
  onOpenProjectManager,
  onOpenProjectDropdown,
  projectList,
  tenantApplications,
  activeProjectId,
  onSwitchProject,
  onOpenRuntimePage,
  documentsUrl,
  onOpenDocuments,
  initialWorkbenchModeId,
  initialWorkbenchView,
  searchFiles,
  onSearchOpenFile,
  searchText,
}: AppShellProps) {
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const auxiliaryPanelContainerRef = React.useRef<HTMLDivElement | null>(null);
  const {
    canvasSurface,
    setCanvasSurface,
    canvasRuntime,
    handleCanvasRuntimeReady,
    activeCanvasTool,
    setActiveCanvasTool,
    canvasScale,
    isCanvasPanning,
    isSpacePressed,
    canvasDragSession,
    zoomCanvasIn,
    zoomCanvasOut,
    resetCanvasZoom,
    fitCanvasToViewport,
    focusCanvasSelection,
    handleSidebarStartDragComponent,
    handleSidebarStartPointerDragComponent,
    handleSidebarEndDragComponent,
    exportCanvasImage,
  } = useCanvasRuntime();
  const pendingCanvasRevealTargetsRef = React.useRef(new Map<string, CanvasRendererRevealTarget>());
  const deliveringCanvasRevealTargetsRef = React.useRef(
    new Map<string, CanvasRendererRevealTarget>(),
  );
  const [canvasRevealRequestEpoch, setCanvasRevealRequestEpoch] = React.useState(0);
  const enqueueCanvasRevealTarget = React.useCallback((payload: unknown) => {
    const request = parseCanvasRendererRevealRequest(payload);
    if (!request) {
      return { queued: false, reason: 'invalid-request' };
    }
    pendingCanvasRevealTargetsRef.current.set(request.fileId, request.target);
    setCanvasRevealRequestEpoch((value) => value + 1);
    return { queued: true, fileId: request.fileId };
  }, []);
  const resolvedPersistenceAdapter = React.useMemo(
    () => persistenceAdapter ?? new LocalWorkspacePersistenceAdapter(),
    [persistenceAdapter],
  );
  const persistence = React.useMemo(
    () => createWorkspacePersistenceService(workspaceId, resolvedPersistenceAdapter),
    [resolvedPersistenceAdapter, workspaceId],
  );
  const markdownViewPreferences = React.useMemo(
    () =>
      createMarkdownViewPreferences(persistence, {
        applicationId: pluginContext?.backend?.applicationId ?? workspaceId,
        topUnit: pluginContext?.backend?.topUnit,
        userCode: pluginContext?.backend?.userCode,
      }),
    [
      persistence,
      workspaceId,
      pluginContext?.backend?.applicationId,
      pluginContext?.backend?.topUnit,
      pluginContext?.backend?.userCode,
    ],
  );
  React.useEffect(() => {
    const pruneExpired = () => void markdownViewPreferences.pruneExpired().catch(() => undefined);
    pruneExpired();
    const timer = window.setInterval(pruneExpired, 60 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [markdownViewPreferences]);
  const [loadedLayoutState, setLoadedLayoutState] = React.useState<StoredLayoutState | null>(null);
  const [layoutHydrated, setLayoutHydrated] = React.useState(false);
  const [preferencesHydrated, setPreferencesHydrated] = React.useState(false);
  const [theme, setTheme] = React.useState<ThemeMode>(() =>
    resolveInitialTheme(workspaceId, resolvedPersistenceAdapter),
  );
  const currentLocale = useCurrentLocale();
  const currentLocaleRef = React.useRef(currentLocale);
  const localeInteractionVersionRef = React.useRef(0);
  const localeHydrationScopeRef = React.useRef<{
    workspaceId: string;
    interactionVersion: number;
  } | null>(null);
  const currentWorkspaceIdRef = React.useRef(workspaceId);
  currentWorkspaceIdRef.current = workspaceId;
  const [showJsonViewer, setShowJsonViewer] = React.useState(false);
  const [validationJsonTarget, setValidationJsonTarget] = React.useState<string | undefined>();
  const validationRevealRequest = React.useRef(0);
  const [workbenchContentByTabId, setWorkbenchContentByTabId] = React.useState<
    Record<string, Record<string, unknown> | undefined>
  >({});
  const [diagnosticSaveEpoch, setDiagnosticSaveEpoch] = React.useState(0);
  const [diagnosticReportEpoch, setDiagnosticReportEpoch] = React.useState(0);
  currentLocaleRef.current = currentLocale;
  const { t } = useTranslation('editorUi');
  const replaceFileDiagnostics = useDiagnosticStore((state) => state.replaceFileDiagnostics);
  const clearFileDiagnostics = useDiagnosticStore((state) => state.clearFileDiagnostics);
  const clearAllDiagnostics = useDiagnosticStore((state) => state.clearAllDiagnostics);
  const diagnosticFiles = useDiagnosticStore((state) => state.files);

  // Panel Visibility State
  const [showSidebar, setShowSidebar] = React.useState(true);
  const [showInspector, setShowInspector] = React.useState(true);
  const [showConsole, setShowConsole] = React.useState(false);
  const [showAssistantPanel, setShowAssistantPanel] = React.useState(false);
  const [showCommandPalette, setShowCommandPalette] = React.useState(false);
  const [showSearch, setShowSearch] = React.useState(false);
  const [showComponentQuickInsert, setShowComponentQuickInsert] = React.useState(false);
  const [internalPageDebugActive, setInternalPageDebugActive] = React.useState(false);
  const [internalPageDebugRunEpoch, setInternalPageDebugRunEpoch] = React.useState(0);
  const handleGlobalRunRef = React.useRef<() => void>(() => undefined);
  const [problemFocusTick, setProblemFocusTick] = React.useState(0);
  const [contextMenuState, setContextMenuState] = React.useState<{
    open: boolean;
    area: ContextMenuArea;
    position: { x: number; y: number };
  }>({
    open: false,
    area: 'canvas',
    position: { x: 0, y: 0 },
  });
  const [activePrimaryPanelId, setActivePrimaryPanelId] = React.useState('');
  const [showFileContextPanel, setShowFileContextPanel] = React.useState(true);
  const [activeFileContextTabId, setActiveFileContextTabId] = React.useState('components');
  const [activityBarOrder, setActivityBarOrder] = React.useState<ActivityBarOrderState>({});
  const [pagePanelOpenMethodRequest, setPagePanelOpenMethodRequest] = React.useState<
    PagePanelOpenMethodRequest | undefined
  >();
  const [inspectorActiveTabRequest, setInspectorActiveTabRequest] = React.useState<
    { tabId: string; requestId: number } | undefined
  >();
  const [activeInspectorTabId, setActiveInspectorTabId] = React.useState<string | undefined>();
  const [eventAssistOpenRequest, setEventAssistOpenRequest] = React.useState<
    { eventName: string; requestId: number } | undefined
  >();
  const [selectedOverlayTarget, setSelectedOverlayTarget] = React.useState<{
    ownerId: string;
    overlayId: string;
  } | null>(null);
  const [activeActivityItemId, setActiveActivityItemId] = React.useState('');
  const [activeWorkbenchModeId, setActiveWorkbenchModeId] = React.useState<WorkbenchModeId>(() =>
    resolveInitialWorkbenchModeId(
      workspaceId,
      tabs,
      activeTabId,
      plugins,
      resolvedPersistenceAdapter,
      initialWorkbenchModeId,
    ),
  );
  const initialWorkbenchViewOpenKeyRef = React.useRef('');
  const [activeAuxiliaryPanelId, setActiveAuxiliaryPanelId] = React.useState<string | undefined>();
  const [auxiliaryPanelLayouts, setAuxiliaryPanelLayouts] = React.useState<
    Record<string, StoredAuxiliaryPanelLayoutState>
  >({});
  const mountedAuxiliaryPanelIdsRef = React.useRef(new Set<string>());
  const quickInsertFollowupIdRef = React.useRef(0);
  const appliedDefaultFileContextKeyRef = React.useRef('');
  const lastAutoSyncedWorkbenchPanelKeyRef = React.useRef('');
  const layoutInteractionVersionRef = React.useRef(0);
  const auxiliaryPanelInteractionVersionRef = React.useRef(0);
  const touchedAuxiliaryPanelLayoutIdsRef = React.useRef(new Set<string>());
  const markAuxiliaryPanelInteraction = React.useCallback((panelId?: string) => {
    auxiliaryPanelInteractionVersionRef.current += 1;
    if (panelId) touchedAuxiliaryPanelLayoutIdsRef.current.add(panelId);
  }, []);
  const auxiliaryDockResizeCleanupRef = React.useRef<(() => void) | null>(null);
  const optimisticActiveEditorTabIdRef = React.useRef<string | undefined>(activeTabId);
  const lastActiveFileTabIdRef = React.useRef<string | undefined>(
    tabs?.find((tab) => isFileTabState(tab) && tab.fileId === activeTabId)?.fileId ??
      tabs?.find(isFileTabState)?.fileId,
  );
  const pendingFilePanelSyncTabIdRef = React.useRef<string | undefined>(undefined);

  const [isMaximized, setIsMaximized] = React.useState(false);
  const recentCommandIdsRef = React.useRef<string[]>([]);
  const [previousPanelState, setPreviousPanelState] = React.useState({
    sidebar: true,
    fileContextPanel: true,
    inspector: true,
    console: false,
    assistantPanel: false,
  });

  // Panel Size State
  const {
    size: sidebarSize,
    startResize: startSidebarResize,
    setSize: setSidebarSize,
  } = useResize(256, 160, 600);
  const {
    size: inspectorSize,
    startResize: startInspectorResize,
    setSize: setInspectorSize,
  } = useResize(256, 160, 600);
  const {
    size: fileContextPanelSize,
    startResize: startFileContextPanelResize,
    setSize: setFileContextPanelSize,
  } = useResize(256, 180, 600);
  const [auxiliaryPanelSize, setAuxiliaryPanelSize] = React.useState(300);
  const {
    size: consoleSize,
    startResize: startConsoleResize,
    setSize: setConsoleSize,
  } = useResize(192, 100, 800);
  const [panelSidecarSizes, setPanelSidecarSizes] = React.useState<Record<string, number>>({});
  const handlePanelSidecarSizeChange = React.useCallback((key: string, size: number) => {
    setPanelSidecarSizes((current) =>
      current[key] === size
        ? current
        : {
            ...current,
            [key]: size,
          },
    );
  }, []);
  const panelSidecarResize = React.useMemo<PanelSidecarResizeState>(
    () => ({
      sizes: panelSidecarSizes,
      onSizeChange: handlePanelSidecarSizeChange,
      minSize: 280,
      maxSize: 1100,
    }),
    [handlePanelSidecarSizeChange, panelSidecarSizes],
  );
  // ---------- Infinite canvas: large static workspace ----------
  // Use a generously-sized workspace so the user can pan far in every direction.
  // Height grows dynamically only when content is very tall.
  const pluginContributes = React.useMemo(() => collectPluginContributes(plugins), [plugins]);
  const workbenchViews = React.useMemo(() => {
    return mergeContributions([], pluginContributes.workbenchViews);
  }, [pluginContributes.workbenchViews]);
  const diagnosticProviders = React.useMemo(
    () => mergeContributions([documentValidationProvider], pluginContributes.diagnosticProviders),
    [pluginContributes.diagnosticProviders],
  );
  const activityItems = React.useMemo(
    () => [...pluginContributes.activityBarItems, ...(activityBarProps?.items ?? [])],
    [activityBarProps?.items, pluginContributes.activityBarItems],
  );
  const allPrimaryPanels = React.useMemo(
    () => resolvePrimaryPanels(pluginContributes.primaryPanels),
    [pluginContributes.primaryPanels],
  );
  const allResolvedActivityItems = React.useMemo(
    () => resolveActivityBarItems(activityItems),
    [activityItems],
  );
  const primaryPanels = React.useMemo(
    () => allPrimaryPanels.filter((panel) => (panel.modeId ?? 'ide') === activeWorkbenchModeId),
    [activeWorkbenchModeId, allPrimaryPanels],
  );
  const resolvedActivityItems = React.useMemo(
    () =>
      allResolvedActivityItems.filter((item) => (item.modeId ?? 'ide') === activeWorkbenchModeId),
    [activeWorkbenchModeId, allResolvedActivityItems],
  );
  const defaultActivityItemId = React.useMemo(() => {
    // 默认激活项必须可见：隐藏项（hidden）不应成为激活目标，否则活动栏会出现无高亮项的状态
    const visibleItems = resolvedActivityItems.filter((item) => !item.hidden);
    const preferred = visibleItems.find((item) => item.active)?.id;
    return preferred ?? visibleItems[0]?.id ?? '';
  }, [resolvedActivityItems]);
  const defaultPrimaryPanelId = React.useMemo(() => {
    const preferredItem = resolvedActivityItems.find((item) => item.id === defaultActivityItemId);
    return (
      (preferredItem ? resolveActivityItemPanelId(preferredItem, primaryPanels) : undefined) ??
      primaryPanels[0]?.id ??
      ''
    );
  }, [defaultActivityItemId, primaryPanels, resolvedActivityItems]);
  const activeActivityItem = React.useMemo(
    () => resolvedActivityItems.find((item) => item.id === activeActivityItemId),
    [activeActivityItemId, resolvedActivityItems],
  );
  const activeActivityPanelId = React.useMemo(
    () =>
      activeActivityItem
        ? resolveActivityItemPanelId(activeActivityItem, primaryPanels)
        : undefined,
    [activeActivityItem, primaryPanels],
  );
  const legacySidebarTabs = React.useMemo(
    () => [
      ...createBuiltinSidebarTabs(),
      ...pluginContributes.sidebarTabs,
      ...(sidebarProps?.tabs ?? []),
    ],
    [pluginContributes.sidebarTabs, sidebarProps?.tabs],
  );
  const fileContextLegacyTabs = React.useMemo(
    () => legacySidebarTabs.filter((tab) => !primaryPanels.some((panel) => panel.id === tab.id)),
    [legacySidebarTabs, primaryPanels],
  );
  const inspectorTabs = React.useMemo(
    () => [...pluginContributes.inspectorTabs, ...(inspectorProps?.tabs ?? [])],
    [inspectorProps?.tabs, pluginContributes.inspectorTabs],
  );
  const resolvedInspectorTabs = React.useMemo(
    () => resolveInspectorTabs(inspectorTabs),
    [inspectorTabs],
  );
  const [inspectorTabAvailabilityVersion, setInspectorTabAvailabilityVersion] = React.useState(0);
  React.useEffect(() => {
    const unsubscribers = resolvedInspectorTabs
      .map((tab) => tab.subscribe?.(() => setInspectorTabAvailabilityVersion((value) => value + 1)))
      .filter((unsubscribe): unsubscribe is () => void => typeof unsubscribe === 'function');
    if (unsubscribers.length === 0) {
      return undefined;
    }
    return () => {
      for (const unsubscribe of unsubscribers) {
        unsubscribe();
      }
    };
  }, [resolvedInspectorTabs]);
  const isTabWorkspace = tabs !== undefined;
  const activeEditorTab = React.useMemo(
    () => getInitialActiveEditorTab(tabs, activeTabId),
    [activeTabId, tabs],
  );
  const activeFileTab = React.useMemo(
    () => (isFileTabState(activeEditorTab) ? activeEditorTab : undefined),
    [activeEditorTab],
  );
  const fileUnavailable = isFileTabUnavailable(activeFileTab);
  React.useEffect(() => {
    if (activeFileTab) {
      lastActiveFileTabIdRef.current = activeFileTab.fileId;
    }
  }, [activeFileTab]);
  const panelDirtyFileIds = React.useMemo(
    () =>
      new Set(
        (tabs ?? []).filter((tab) => isFileTabState(tab) && tab.isDirty).map((tab) => tab.fileId),
      ),
    [tabs],
  );
  const resolvedPageDebugActive = pageDebugActive ?? internalPageDebugActive;
  const resolvedPageDebugRunEpoch = pageDebugRunEpoch ?? internalPageDebugRunEpoch;
  const isPageSurfaceActive = !fileUnavailable && isPageSchemaDocType(activeFileTab?.docType);
  const isRuntimePreviewableActive =
    !fileUnavailable && isRuntimePreviewableDocType(activeFileTab?.docType);
  const pageDebugLockActive = isPageSurfaceActive && resolvedPageDebugActive;
  const effectiveCanvasReadOnly = canvasReadOnly || pageDebugLockActive || fileUnavailable;
  const canOpenComponentQuickInsert = Boolean(
    isPageSurfaceActive &&
    !effectiveCanvasReadOnly &&
    sidebarProps?.contracts?.length &&
    sidebarProps?.onInsertComponent,
  );

  React.useEffect(() => {
    if (!canOpenComponentQuickInsert) {
      setShowComponentQuickInsert(false);
    }
  }, [canOpenComponentQuickInsert]);
  const activeWorkbenchTab = React.useMemo(
    () => (isWorkbenchTabState(activeEditorTab) ? activeEditorTab : undefined),
    [activeEditorTab],
  );
  const activeWorkbenchView = React.useMemo(
    () => workbenchViews.find((view) => view.id === activeWorkbenchTab?.viewId),
    [activeWorkbenchTab?.viewId, workbenchViews],
  );
  const consolePolicy = activeWorkbenchView?.consolePolicy;
  const consolePolicyRef = React.useRef(consolePolicy);
  consolePolicyRef.current = consolePolicy;
  React.useLayoutEffect(() => {
    if (consolePolicy) {
      setShowConsole(false);
      setPreviousPanelState((previous) => ({ ...previous, console: false }));
    }
  }, [workspaceId, activeWorkbenchTab?.fileId, consolePolicy]);
  const canvasRuntimeBindingRef = React.useRef<{
    fileId: string;
    runtime: CanvasRendererHostRuntime;
  } | null>(null);
  const activeCanvasRuntimeFileId = activeFileTab?.fileId ?? activeWorkbenchTab?.fileId;
  const handleActiveCanvasRuntimeReady = React.useCallback(
    (runtime: CanvasRendererHostRuntime | null) => {
      if (runtime && activeCanvasRuntimeFileId) {
        canvasRuntimeBindingRef.current = { fileId: activeCanvasRuntimeFileId, runtime };
        handleCanvasRuntimeReady(runtime);
        return;
      }
      if (
        !runtime &&
        activeCanvasRuntimeFileId &&
        canvasRuntimeBindingRef.current?.fileId === activeCanvasRuntimeFileId
      ) {
        canvasRuntimeBindingRef.current = null;
        handleCanvasRuntimeReady(null);
      }
    },
    [activeCanvasRuntimeFileId, handleCanvasRuntimeReady],
  );
  const activeWorkbenchActivitySync = React.useMemo(() => {
    if (!activeWorkbenchTab || !activeWorkbenchView) {
      return {
        activityItem: undefined,
        modeId: undefined,
        panelId: undefined,
      };
    }
    const modeId = activeWorkbenchView.modeId ?? 'ide';
    const modeActivityItems = allResolvedActivityItems.filter(
      (item) => (item.modeId ?? 'ide') === modeId,
    );
    return {
      activityItem: resolveWorkbenchViewActivityItem(
        activeWorkbenchTab.viewId,
        modeId,
        modeActivityItems,
      ),
      modeId,
      panelId: resolveWorkbenchViewActivityPanelId(
        activeWorkbenchTab.viewId,
        modeId,
        modeActivityItems,
      ),
    };
  }, [activeWorkbenchTab, activeWorkbenchView, allResolvedActivityItems]);
  React.useEffect(() => {
    if (!activeEditorTab) {
      return;
    }
    optimisticActiveEditorTabIdRef.current = activeEditorTab.fileId;
    setActiveWorkbenchModeId(getTabWorkbenchModeId(activeEditorTab, workbenchViews));
  }, [activeEditorTab, workbenchViews]);
  React.useEffect(() => {
    if (!activeWorkbenchTab || !activeWorkbenchView) {
      lastAutoSyncedWorkbenchPanelKeyRef.current = '';
      return;
    }
    if (
      optimisticActiveEditorTabIdRef.current &&
      activeWorkbenchTab.fileId !== optimisticActiveEditorTabIdRef.current
    ) {
      return;
    }
    const modeId = activeWorkbenchActivitySync.modeId ?? activeWorkbenchView.modeId ?? 'ide';
    const activityItem = activeWorkbenchActivitySync.activityItem;
    const activityPanelId = activeWorkbenchActivitySync.panelId;
    const workbenchPanelSyncKey = [
      modeId,
      activeWorkbenchModeId,
      activeWorkbenchTab.fileId,
      activeWorkbenchTab.viewId,
      layoutHydrated ? 'hydrated' : 'pending',
      activityPanelId ?? '',
    ].join(':');
    const isNewWorkbenchPanelTarget =
      lastAutoSyncedWorkbenchPanelKeyRef.current !== workbenchPanelSyncKey;
    if (!isNewWorkbenchPanelTarget) {
      return;
    }
    lastAutoSyncedWorkbenchPanelKeyRef.current = workbenchPanelSyncKey;
    if (activityItem && activeActivityItemId !== activityItem.id) {
      setActiveActivityItemId(activityItem.id);
    }
    if (activityPanelId === null && activeWorkbenchModeId === modeId) {
      setActivePrimaryPanelId('');
      setShowSidebar(false);
      return;
    }
    if (typeof activityPanelId === 'string' && activeWorkbenchModeId === modeId) {
      if (activePrimaryPanelId !== activityPanelId) {
        setActivePrimaryPanelId(activityPanelId);
      }
      if (!showFileContextPanel) {
        setShowFileContextPanel(true);
      }
      if (!showSidebar) {
        setShowSidebar(true);
        setIsMaximized(false);
      }
    }
  }, [
    activeActivityItemId,
    activePrimaryPanelId,
    activeWorkbenchActivitySync,
    activeWorkbenchModeId,
    activeWorkbenchTab,
    activeWorkbenchView,
    layoutHydrated,
    showFileContextPanel,
    showSidebar,
  ]);
  const isWorkflowInstanceWorkbench = activeWorkbenchTab?.viewId === 'workflow.instance';
  const canExportActiveCanvasImage = React.useMemo(() => {
    if (activeFileTab) {
      return IMAGE_EXPORT_DOC_TYPES.has(activeFileTab.docType);
    }
    return isWorkflowInstanceWorkbench;
  }, [activeFileTab, isWorkflowInstanceWorkbench]);
  const handleExportActiveCanvasImage = React.useCallback(async () => {
    const activeName =
      activeFileTab?.fileName ?? activeWorkbenchTab?.fileName ?? schemaName ?? 'canvas';
    await exportCanvasImage(activeName);
  }, [activeFileTab?.fileName, activeWorkbenchTab?.fileName, exportCanvasImage, schemaName]);
  const handleWorkbenchContentChange = React.useCallback(
    (fileId: string, content: Record<string, unknown>) => {
      setWorkbenchContentByTabId((previous) => {
        if (previous[fileId] === content) return previous;
        return { ...previous, [fileId]: content };
      });
    },
    [],
  );
  const activeFileContext = React.useMemo(() => {
    if (activeFileTab) {
      return {
        id: activeFileTab.fileId,
        name: activeFileTab.fileName,
        type: activeFileTab.docType,
        path: activeFileTab.filePath,
        isWorkbench: false,
      };
    }
    if (activeWorkbenchTab && activeWorkbenchView) {
      return {
        id: activeWorkbenchTab.fileId,
        name: activeWorkbenchTab.fileName,
        type: activeWorkbenchTab.viewId,
        isWorkbench: true,
      };
    }
    return undefined;
  }, [activeFileTab, activeWorkbenchTab, activeWorkbenchView]);
  const shouldShowWorkbenchToolbar = React.useMemo(() => {
    if (!isTabWorkspace) {
      return true;
    }
    if (activeFileTab) {
      return TOOLBAR_DOC_TYPES.has(activeFileTab.docType);
    }
    return activeWorkbenchView?.showWorkbenchToolbar === true;
  }, [activeFileTab, activeWorkbenchView?.showWorkbenchToolbar, isTabWorkspace]);
  const workbenchIconByViewId = React.useMemo(
    () =>
      Object.fromEntries(
        workbenchViews.filter((view) => Boolean(view.icon)).map((view) => [view.id, view.icon!]),
      ),
    [workbenchViews],
  );
  const workbenchLabelByViewId = React.useMemo(
    () =>
      Object.fromEntries(
        workbenchViews
          .filter((view) => view.useViewLabelForTab || view.getTabLabel)
          .map((view) => [view.id, view.getTabLabel ?? view.label]),
      ),
    [workbenchViews, currentLocale],
  );
  const isDesignerWorkbenchMode = canUseDesignerPanelsForMode(activeWorkbenchModeId);
  const effectiveShowSidebar = showSidebar;
  const setCurrentSidebarVisible = React.useCallback((value: boolean) => {
    setShowSidebar(value);
  }, []);
  const toggleMaximize = React.useCallback(() => {
    markAuxiliaryPanelInteraction();
    setIsMaximized((prevMaximized) => {
      if (prevMaximized) {
        // Restore previous panel state
        setPreviousPanelState((prev) => {
          setCurrentSidebarVisible(prev.sidebar);
          setShowFileContextPanel(prev.fileContextPanel);
          setShowInspector(prev.inspector);
          setShowConsole(prev.console);
          setShowAssistantPanel(prev.assistantPanel);
          return prev;
        });
        return false;
      }
      // Save current panel state before maximizing
      setPreviousPanelState((previous) => ({
        ...previous,
        sidebar: effectiveShowSidebar,
        fileContextPanel: showFileContextPanel,
        inspector: showInspector,
        console: showConsole,
        assistantPanel: showAssistantPanel,
      }));
      setCurrentSidebarVisible(false);
      setShowFileContextPanel(false);
      setShowInspector(false);
      setShowConsole(false);
      setShowAssistantPanel(false);
      return true;
    });
  }, [
    effectiveShowSidebar,
    markAuxiliaryPanelInteraction,
    setCurrentSidebarVisible,
    showAssistantPanel,
    showConsole,
    showFileContextPanel,
    showInspector,
  ]);
  const activeDiagnosticFile = React.useMemo<ValidationFileContext | undefined>(() => {
    if (!activeFileTab?.fileId || fileUnavailable) {
      return undefined;
    }
    return {
      id: activeFileTab.fileId,
      type: activeFileTab.docType,
      ...(activeFileTab.fileName ? { name: activeFileTab.fileName } : {}),
      ...(activeFileTab.filePath ? { path: activeFileTab.filePath } : {}),
    };
  }, [
    activeFileTab?.fileId,
    activeFileTab?.fileName,
    activeFileTab?.filePath,
    activeFileTab?.docType,
    fileUnavailable,
  ]);
  const inspectorActiveFile = React.useMemo<InspectorTabRenderContext['file']>(() => {
    if (activeDiagnosticFile) {
      return activeDiagnosticFile;
    }
    if (!isTabWorkspace) {
      return {
        ...(schemaName ? { name: schemaName } : {}),
        type: 'page',
      };
    }
    return undefined;
  }, [activeDiagnosticFile, isTabWorkspace, schemaName]);
  const canvasRendererMatchContext = React.useMemo<CanvasRendererMatchContext | null>(() => {
    if (fileUnavailable) return null;
    if (activeFileTab?.docType) {
      const matchContent = isPageSchemaDocType(activeFileTab.docType)
        ? undefined
        : (getRendererContent?.(activeFileTab.fileId) ?? getRendererTabSchema(activeFileTab));
      return {
        file: {
          id: activeFileTab.fileId,
          ...(activeFileTab.fileName ? { name: activeFileTab.fileName } : {}),
          type: activeFileTab.docType,
          ...(activeFileTab.filePath ? { path: activeFileTab.filePath } : {}),
        },
        ...(matchContent ? { content: matchContent } : {}),
      };
    }
    if (!isTabWorkspace) {
      return {
        file: {
          ...(schemaName ? { name: schemaName } : {}),
          type: 'page',
        },
      };
    }
    return null;
  }, [
    activeFileTab,
    fileUnavailable,
    activeFileTab?.fileId,
    activeFileTab?.fileName,
    activeFileTab?.filePath,
    activeFileTab?.docType,
    getRendererContent,
    rendererContentVersion,
    isTabWorkspace,
    schemaName,
  ]);
  const hasOpenEditorTab = Boolean(activeEditorTab);
  const problemCountByFileId = React.useMemo(
    () => useDiagnosticStore.getState().getFileIssueCountMap(),
    [diagnosticFiles],
  );
  const activeFileProblemCount = activeFileTab?.fileId
    ? (problemCountByFileId[activeFileTab.fileId] ?? 0)
    : 0;
  const activeCanvasRenderer = React.useMemo(() => {
    if (fileUnavailable || (isTabWorkspace && !activeEditorTab)) {
      return undefined;
    }
    return resolveCanvasRenderer(pluginContributes.canvasRenderers, canvasRendererMatchContext);
  }, [
    activeEditorTab,
    fileUnavailable,
    activeFileTab,
    canvasRendererMatchContext,
    isTabWorkspace,
    pluginContributes.canvasRenderers,
  ]);
  const fileContextTabs = React.useMemo<FileContextSidebarTabContribution[]>(() => {
    const docType = activeFileContext?.type;
    // Show file context panels for page files and for files that have a canvas renderer
    if (!activeFileContext || !docType) {
      return [];
    }
    if (!activeFileContext.isWorkbench && !isPageSchemaDocType(docType) && !activeCanvasRenderer) {
      return [];
    }
    const contextualTabs = pluginContributes.fileContextPanels
      .filter((panel) => {
        if (!panel.docTypes || panel.docTypes.length === 0) {
          return isPageSchemaDocType(docType);
        }
        return panel.docTypes.includes(docType);
      })
      .map((panel) => ({
        id: panel.id,
        get label() {
          return panel.label;
        },
        ...(panel.order !== undefined ? { order: panel.order } : {}),
        ...(panel.allowOverflow !== undefined ? { allowOverflow: panel.allowOverflow } : {}),
        ...(panel.disabled !== undefined ? { disabled: panel.disabled } : {}),
        ...(panel.disabledReason !== undefined ? { disabledReason: panel.disabledReason } : {}),
        ...(panel.defaultActive !== undefined ? { defaultActive: panel.defaultActive } : {}),
        ...(panel.badgeCount
          ? {
              badgeCount: (context: Parameters<NonNullable<typeof panel.badgeCount>>[0]) =>
                panel.badgeCount?.({
                  ...context,
                  file: {
                    id: activeFileContext.id,
                    name: activeFileContext.name,
                    type: activeFileContext.type,
                    ...(activeFileContext.path ? { path: activeFileContext.path } : {}),
                    ...(activeFileContext.isWorkbench
                      ? { isWorkbench: activeFileContext.isWorkbench }
                      : {}),
                  },
                }),
            }
          : {}),
        render: (context: Parameters<typeof panel.render>[0]) =>
          panel.render({
            ...context,
            file: {
              id: activeFileContext.id,
              name: activeFileContext.name,
              type: activeFileContext.type,
              ...(activeFileContext.path ? { path: activeFileContext.path } : {}),
              ...(activeFileContext.isWorkbench
                ? { isWorkbench: activeFileContext.isWorkbench }
                : {}),
            },
          }),
      }));
    if (isPageSchemaDocType(docType)) {
      return [...contextualTabs, ...fileContextLegacyTabs];
    }
    return contextualTabs;
  }, [
    activeFileContext,
    activeCanvasRenderer,
    fileContextLegacyTabs,
    pluginContributes.fileContextPanels,
  ]);
  const defaultFileContextTab = React.useMemo(
    () => fileContextTabs.find((tab) => tab.defaultActive),
    [fileContextTabs],
  );
  const defaultFileContextKey =
    activeFileContext && defaultFileContextTab
      ? `${activeFileContext.id}:${defaultFileContextTab.id}`
      : '';
  React.useEffect(() => {
    if (fileContextTabs.length === 0) {
      appliedDefaultFileContextKeyRef.current = '';
      return;
    }

    const activeTabExists = fileContextTabs.some((tab) => tab.id === activeFileContextTabId);
    const nextActiveTab = activeTabExists
      ? defaultFileContextTab
      : (defaultFileContextTab ?? fileContextTabs[0]);
    if (!nextActiveTab) {
      return;
    }

    if (!activeTabExists) {
      setActiveFileContextTabId(nextActiveTab.id);
    }

    if (
      layoutHydrated &&
      nextActiveTab.defaultActive &&
      defaultFileContextKey &&
      appliedDefaultFileContextKeyRef.current !== defaultFileContextKey
    ) {
      appliedDefaultFileContextKeyRef.current = defaultFileContextKey;
      setActiveFileContextTabId(nextActiveTab.id);
      setShowFileContextPanel(true);
    }
  }, [
    activeFileContextTabId,
    defaultFileContextKey,
    defaultFileContextTab,
    fileContextTabs,
    layoutHydrated,
  ]);
  const activePrimaryPanel = React.useMemo(
    () =>
      activePrimaryPanelId
        ? primaryPanels.find((panel) => panel.id === activePrimaryPanelId)
        : undefined,
    [activePrimaryPanelId, primaryPanels],
  );
  React.useEffect(() => {
    if (!tabs) {
      clearAllDiagnostics();
      return;
    }
    const openFileIds = new Set(tabs.map((tab) => tab.fileId));
    const existingFileIds = Object.keys(useDiagnosticStore.getState().files);
    for (const fileId of existingFileIds) {
      if (!openFileIds.has(fileId)) {
        clearFileDiagnostics(fileId);
      }
    }
  }, [clearAllDiagnostics, clearFileDiagnostics, tabs]);
  React.useEffect(() => {
    if (!activeActivityItemId) {
      setActiveActivityItemId(
        activeWorkbenchActivitySync.activityItem?.id ?? defaultActivityItemId,
      );
      return;
    }
    const exists = resolvedActivityItems.some((item) => item.id === activeActivityItemId);
    if (!exists) {
      setActiveActivityItemId(
        activeWorkbenchActivitySync.activityItem?.id ?? defaultActivityItemId,
      );
    }
  }, [
    activeActivityItemId,
    activeWorkbenchActivitySync.activityItem,
    defaultActivityItemId,
    resolvedActivityItems,
  ]);
  React.useEffect(() => {
    const workbenchPanelSyncActive =
      activeWorkbenchActivitySync.panelId === null ||
      typeof activeWorkbenchActivitySync.panelId === 'string';
    if (!activeActivityItemId) {
      if (workbenchPanelSyncActive) {
        return;
      }
      setActivePrimaryPanelId(defaultPrimaryPanelId);
      return;
    }
    if (!activeActivityPanelId) {
      if (workbenchPanelSyncActive && !activePrimaryPanelId) {
        return;
      }
      if (activePrimaryPanelId !== '') {
        setActivePrimaryPanelId('');
      }
      return;
    }
    if (!activePrimaryPanelId) {
      if (workbenchPanelSyncActive) {
        return;
      }
      setActivePrimaryPanelId(activeActivityPanelId);
      return;
    }
    const exists = primaryPanels.some((panel) => panel.id === activePrimaryPanelId);
    if (!exists) {
      setActivePrimaryPanelId(activeActivityPanelId);
    }
  }, [
    activeActivityItemId,
    activeActivityPanelId,
    activePrimaryPanelId,
    activeWorkbenchActivitySync.panelId,
    defaultPrimaryPanelId,
    primaryPanels,
  ]);
  const canToggleFileContextPanel = Boolean(activeEditorTab) && fileContextTabs.length > 0;
  const canUseDesignerPanels = isDesignerWorkbenchMode;
  const effectiveCanToggleFileContextPanel =
    canUseDesignerPanels && canToggleFileContextPanel && !fileUnavailable;
  const effectiveShowFileContextPanel = effectiveCanToggleFileContextPanel && showFileContextPanel;
  const effectiveShowInspector = canUseDesignerPanels && showInspector && !fileUnavailable;
  const canToggleConsole = canUseDesignerPanels && consolePolicy !== 'disabled';
  const effectiveShowConsole = canToggleConsole && showConsole;
  const canToggleConsoleRef = React.useRef(canToggleConsole);
  canToggleConsoleRef.current = canToggleConsole;
  const setConsoleVisible = React.useCallback((visible: boolean) => {
    if (visible && !canToggleConsoleRef.current) return;
    layoutInteractionVersionRef.current += 1;
    setShowConsole(visible);
    if (!visible) {
      setPreviousPanelState((previous) => ({ ...previous, console: false }));
    }
  }, []);
  const isAdminWorkbenchMode = activeWorkbenchModeId === 'admin';
  const registeredAuxiliaryPanels = React.useMemo(
    () => resolveVisibleAuxiliaryPanels(pluginContributes.auxiliaryPanels, activeWorkbenchModeId),
    [activeWorkbenchModeId, pluginContributes.auxiliaryPanels],
  );
  const auxiliaryPanels = React.useMemo(
    () => resolveVisibleAuxiliaryPanels(pluginContributes.auxiliaryPanels, activeWorkbenchModeId),
    [activeWorkbenchModeId, pluginContributes.auxiliaryPanels],
  );
  const activeAuxiliaryPanel = React.useMemo(
    () =>
      auxiliaryPanels.find((panel) => panel.id === activeAuxiliaryPanelId) ?? auxiliaryPanels[0],
    [activeAuxiliaryPanelId, auxiliaryPanels],
  );
  const auxiliaryPanelPresentationReady =
    auxiliaryPanelInteractionVersionRef.current > 0 ||
    (layoutHydrated &&
      loadedLayoutState !== null &&
      loadedLayoutState.showAssistantPanel !== false);
  if (showAssistantPanel && auxiliaryPanelPresentationReady && activeAuxiliaryPanel) {
    mountedAuxiliaryPanelIdsRef.current.add(activeAuxiliaryPanel.id);
  }
  const mountedAuxiliaryPanels = auxiliaryPanels.filter((panel) =>
    mountedAuxiliaryPanelIdsRef.current.has(panel.id),
  );
  const activeAuxiliaryPanelLayout = activeAuxiliaryPanel
    ? auxiliaryPanelLayouts[activeAuxiliaryPanel.id]
    : undefined;
  const activeAuxiliaryPanelFloatingBounds = React.useMemo(
    () =>
      activeAuxiliaryPanelLayout?.floatingBounds ??
      createDefaultAuxiliaryPanelLayout(
        activeAuxiliaryPanelLayout?.dockedWidth ??
          activeAuxiliaryPanel?.defaultWidth ??
          auxiliaryPanelSize,
        auxiliaryPanelContainerRef.current,
      ).floatingBounds,
    [
      activeAuxiliaryPanel?.defaultWidth,
      activeAuxiliaryPanelLayout?.dockedWidth,
      activeAuxiliaryPanelLayout?.floatingBounds,
      auxiliaryPanelSize,
    ],
  );
  const assistantPanelButtons = React.useMemo(
    () =>
      auxiliaryPanels
        .filter((panel) => panel.titleBarButton)
        .map((panel) => ({
          id: panel.id,
          label: panel.label,
          icon: panel.titleBarButton!.icon,
          ...(panel.titleBarButton?.activeColorClassName
            ? { activeColorClassName: panel.titleBarButton.activeColorClassName }
            : {}),
          ...(panel.titleBarButton?.inactiveColorClassName
            ? { inactiveColorClassName: panel.titleBarButton.inactiveColorClassName }
            : {}),
          ...(panel.titleBarButton?.activeStyle
            ? { activeStyle: panel.titleBarButton.activeStyle }
            : {}),
          ...(panel.titleBarButton?.inactiveStyle
            ? { inactiveStyle: panel.titleBarButton.inactiveStyle }
            : {}),
          ...(panel.titleBarButton?.title ? { title: panel.titleBarButton.title } : {}),
        })),
    [auxiliaryPanels, currentLocale],
  );

  const openPrimaryPanel = React.useCallback(
    (panelId: string, options?: { activityItemId?: string | undefined }) => {
      setActivePrimaryPanelId(panelId);
      const preferredActivityItem = options?.activityItemId
        ? resolvedActivityItems.find((item) => item.id === options.activityItemId)
        : undefined;
      const activeActivityItem = resolvedActivityItems.find(
        (item) => item.id === activeActivityItemId,
      );
      const currentActivityItemPanelId = activeActivityItem
        ? resolveActivityItemPanelId(activeActivityItem, primaryPanels)
        : undefined;
      const activityItem =
        preferredActivityItem ??
        (currentActivityItemPanelId === panelId ? activeActivityItem : undefined) ??
        resolvedActivityItems.find(
          (item) => resolveActivityItemPanelId(item, primaryPanels) === panelId,
        );
      if (activityItem) {
        setActiveActivityItemId(activityItem.id);
        if (activityClosesConsole(activityItem, workbenchViews)) {
          setConsoleVisible(false);
        }
      }
      if (!showSidebar) {
        setCurrentSidebarVisible(true);
        setIsMaximized(false);
      }
    },
    [
      activeActivityItemId,
      primaryPanels,
      resolvedActivityItems,
      setCurrentSidebarVisible,
      showSidebar,
      setConsoleVisible,
      workbenchViews,
    ],
  );
  const syncActivityPanelForMode = React.useCallback(
    (panelId: string, modeId: WorkbenchModeId): boolean => {
      const nextPrimaryPanels = allPrimaryPanels.filter(
        (panel) => (panel.modeId ?? 'ide') === modeId,
      );
      const nextActivityItems = allResolvedActivityItems.filter(
        (item) => (item.modeId ?? 'ide') === modeId,
      );
      const activityItem = resolvePanelActivityItem(panelId, nextActivityItems, nextPrimaryPanels);
      const resolvedPanelId = activityItem
        ? resolveActivityItemPanelId(activityItem, nextPrimaryPanels)
        : undefined;
      if (!activityItem || !resolvedPanelId) {
        return false;
      }
      setActiveActivityItemId(activityItem.id);
      setActivePrimaryPanelId(resolvedPanelId);
      setShowFileContextPanel(true);
      setShowSidebar(true);
      setIsMaximized(false);
      return true;
    },
    [allPrimaryPanels, allResolvedActivityItems],
  );
  const syncFilePrimaryPanelForTab = React.useCallback(
    (fileTab: FileTabState, modeId: WorkbenchModeId): boolean => {
      const nextPrimaryPanels = allPrimaryPanels.filter(
        (panel) => (panel.modeId ?? 'ide') === modeId,
      );
      const nextActivityItems = allResolvedActivityItems.filter(
        (item) => (item.modeId ?? 'ide') === modeId,
      );
      const activityPanel = resolveFileTabActivityPanel(
        fileTab.docType,
        nextActivityItems,
        nextPrimaryPanels,
      );
      if (!activityPanel) {
        return false;
      }
      setActiveActivityItemId(activityPanel.activityItem.id);
      setActivePrimaryPanelId(activityPanel.panelId);
      setShowFileContextPanel(true);
      setShowSidebar(true);
      setIsMaximized(false);
      return true;
    },
    [allPrimaryPanels, allResolvedActivityItems],
  );
  const resolveFilesActivityTab = React.useCallback((): FileTabState | undefined => {
    if (activeFileTab) {
      return activeFileTab;
    }
    const lastActiveFileTabId = lastActiveFileTabIdRef.current;
    const lastActiveFileTab = lastActiveFileTabId
      ? tabs?.find(
          (tab): tab is FileTabState => isFileTabState(tab) && tab.fileId === lastActiveFileTabId,
        )
      : undefined;
    return lastActiveFileTab ?? tabs?.find(isFileTabState);
  }, [activeFileTab, tabs]);
  const enterWorkbenchMode = React.useCallback(
    (payload?: unknown) => {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return;
      }
      const request = payload as {
        modeId?: unknown;
        panelId?: unknown;
        viewId?: unknown;
        label?: unknown;
        params?: unknown;
      };
      const modeId =
        typeof request.modeId === 'string' && request.modeId.trim() ? request.modeId : '';
      if (!modeId) {
        return;
      }
      setActiveWorkbenchModeId(modeId);
      if (modeId === 'ide') {
        const nextIdeTab = tabs?.find((tab) => {
          return getTabWorkbenchModeId(tab, workbenchViews) === 'ide';
        });
        if (nextIdeTab) {
          onActivateTab?.(nextIdeTab.fileId);
        }
      }
      if (typeof request.panelId === 'string' && request.panelId.trim()) {
        openPrimaryPanel(request.panelId);
      }
      if (typeof request.viewId === 'string' && request.viewId.trim()) {
        const view = workbenchViews.find((entry) => entry.id === request.viewId);
        void resolvedPluginContextRef.current.commands?.execute('workbench.openView', {
          viewId: request.viewId,
          label:
            typeof request.label === 'string' && request.label.trim()
              ? request.label
              : (view?.label ?? request.viewId),
          ...(request.params && typeof request.params === 'object' && !Array.isArray(request.params)
            ? { params: request.params as Record<string, unknown> }
            : {}),
        });
      }
    },
    [onActivateTab, openPrimaryPanel, tabs, workbenchViews],
  );
  React.useEffect(() => {
    if (!activeFileTab || pendingFilePanelSyncTabIdRef.current !== activeFileTab.fileId) {
      return;
    }
    const modeId = getTabWorkbenchModeId(activeFileTab, workbenchViews);
    if (syncFilePrimaryPanelForTab(activeFileTab, modeId)) {
      pendingFilePanelSyncTabIdRef.current = undefined;
    }
  }, [activeFileTab, syncFilePrimaryPanelForTab, workbenchViews]);
  const handleActivateEditorTab = React.useCallback(
    (fileId: string) => {
      layoutInteractionVersionRef.current += 1;
      optimisticActiveEditorTabIdRef.current = fileId;
      const nextTab = tabs?.find((tab) => tab.fileId === fileId);
      if (
        isWorkbenchTabState(nextTab) &&
        workbenchViews.find((view) => view.id === nextTab.viewId)?.consolePolicy
      ) {
        setConsoleVisible(false);
      }
      const nextModeId = getTabWorkbenchModeId(nextTab, workbenchViews);
      setActiveWorkbenchModeId(nextModeId);
      if (nextTab && nextTab.fileId !== activeEditorTab?.fileId) {
        const nextActivityItems = allResolvedActivityItems.filter(
          (item) => (item.modeId ?? 'ide') === nextModeId,
        );
        if (isFileTabState(nextTab)) {
          pendingFilePanelSyncTabIdRef.current = nextTab.fileId;
          if (syncFilePrimaryPanelForTab(nextTab, nextModeId)) {
            if (activeTabId === nextTab.fileId) {
              pendingFilePanelSyncTabIdRef.current = undefined;
            }
          }
        } else if (isWorkbenchTabState(nextTab)) {
          const activityItem = resolveWorkbenchViewActivityItem(
            nextTab.viewId,
            nextModeId,
            nextActivityItems,
          );
          const activityPanelId = resolveWorkbenchViewActivityPanelId(
            nextTab.viewId,
            nextModeId,
            nextActivityItems,
          );
          if (activityItem) {
            setActiveActivityItemId(activityItem.id);
          }
          if (activityPanelId === null) {
            setActivePrimaryPanelId('');
            setShowFileContextPanel(false);
            setShowSidebar(false);
            setIsMaximized(false);
          } else if (typeof activityPanelId === 'string') {
            setActivePrimaryPanelId(activityPanelId);
            setShowFileContextPanel(true);
            setShowSidebar(true);
            setIsMaximized(false);
          }
        }
      }
      onActivateTab?.(fileId);
    },
    [
      activeEditorTab?.fileId,
      activeTabId,
      allResolvedActivityItems,
      onActivateTab,
      syncFilePrimaryPanelForTab,
      setConsoleVisible,
      tabs,
      workbenchViews,
    ],
  );
  const hostCommands = React.useMemo(
    () =>
      createHostCommandRegistry({
        pluginContext,
        showSidebar: effectiveShowSidebar,
        showFileContextPanel: effectiveShowFileContextPanel,
        hasFileContextPanel: effectiveCanToggleFileContextPanel,
        showInspector: effectiveShowInspector,
        showConsole: effectiveShowConsole,
        canToggleConsole,
        hasAssistantPanel: auxiliaryPanels.length > 0,
        showAssistantPanel,
        isMaximized,
        setShowSidebar: setCurrentSidebarVisible,
        setShowFileContextPanel: (value) => {
          if (canUseDesignerPanels) {
            setShowFileContextPanel(value);
          }
        },
        setShowInspector: (value) => {
          if (canUseDesignerPanels) {
            setShowInspector(value);
          }
        },
        setShowConsole: setConsoleVisible,
        setShowAssistantPanel: (value) => {
          markAuxiliaryPanelInteraction();
          setShowAssistantPanel(value);
        },
        setShowCommandPalette,
        canOpenSearch: Boolean(onSearchOpenFile) && !isAdminWorkbenchMode,
        setShowSearch,
        openPrimaryPanel,
        openAuxiliaryPanel: (panelId) => {
          const panel = panelId
            ? auxiliaryPanels.find((item) => item.id === panelId)
            : (auxiliaryPanels.find((item) => item.defaultOpen) ?? auxiliaryPanels[0]);
          if (!panel) {
            return false;
          }
          markAuxiliaryPanelInteraction();
          setActiveAuxiliaryPanelId(panel.id);
          setShowAssistantPanel(true);
          setIsMaximized(false);
          return true;
        },
        enterWorkbenchMode,
        revealNodeInExplorer: onRevealNodeInExplorer,
        canOpenComponentQuickInsert,
        openComponentQuickInsert: () => setShowComponentQuickInsert(true),
        toggleMaximize,
        zoomCanvasIn,
        zoomCanvasOut,
        resetCanvasZoom,
        fitCanvasToViewport,
        focusCanvasSelection,
        activeCanvasTool,
        setActiveCanvasTool,
        hasCanvasSelection: Boolean(selectedNodeSchemaId),
        canvasScale,
        t: translateHostCommand,
      }),
    [
      activeCanvasTool,
      canOpenComponentQuickInsert,
      canUseDesignerPanels,
      canToggleConsole,
      setConsoleVisible,
      canvasScale,
      auxiliaryPanels.length,
      auxiliaryPanels,
      effectiveCanToggleFileContextPanel,
      effectiveShowConsole,
      effectiveShowFileContextPanel,
      effectiveShowInspector,
      effectiveShowSidebar,
      fitCanvasToViewport,
      focusCanvasSelection,
      isMaximized,
      markAuxiliaryPanelInteraction,
      onRevealNodeInExplorer,
      openPrimaryPanel,
      enterWorkbenchMode,
      pluginContext,
      resetCanvasZoom,
      selectedNodeSchemaId,
      setCurrentSidebarVisible,
      showAssistantPanel,
      toggleMaximize,
      zoomCanvasIn,
      zoomCanvasOut,
    ],
  );
  const hostCommandMap = React.useMemo(
    () => new Map(hostCommands.map((command) => [command.id, command])),
    [hostCommands],
  );
  const pluginCommandMap = React.useMemo(
    () => new Map(pluginContributes.commands.map((command) => [command.id, command])),
    [pluginContributes.commands],
  );
  const hostShortcuts = React.useMemo(() => hostCommandsToShortcuts(hostCommands), [hostCommands]);
  const hostMenus = React.useMemo(() => hostCommandsToMenus(hostCommands), [hostCommands]);
  const hostContextMenus = React.useMemo(
    () => hostCommandsToContextMenus(hostCommands),
    [hostCommands, currentLocale],
  );
  const allShortcuts = React.useMemo(
    () => [...hostShortcuts, ...pluginContributes.shortcuts],
    [hostShortcuts, pluginContributes.shortcuts],
  );

  const getRuntimeContext = React.useCallback(
    (area?: ContextMenuArea, eventTarget?: EventTarget | null) => {
      const frameDocument =
        canvasSurface?.ownerDocument && canvasSurface.ownerDocument !== document
          ? canvasSurface.ownerDocument
          : null;
      const frameActive = frameDocument?.activeElement ?? null;
      const hostActiveElement = document.activeElement;
      const shouldUseFrameContext = Boolean(
        frameDocument &&
        canvasSurface?.rootElement &&
        ((eventTarget instanceof Node && eventTarget.ownerDocument === frameDocument) ||
          hostActiveElement === canvasSurface.hostElement ||
          (frameActive instanceof Node && canvasSurface.rootElement.contains(frameActive))),
      );
      const activeElement = shouldUseFrameContext ? frameActive : hostActiveElement;
      const shortcutRoot = shouldUseFrameContext
        ? (canvasSurface?.rootElement ?? rootRef.current)
        : rootRef.current;
      const contextTarget = eventTarget ?? activeElement;
      const baseContext = getShortcutEventContext(contextTarget, shortcutRoot, {
        sidebarVisible: effectiveShowSidebar,
        fileContextPanelVisible: effectiveShowFileContextPanel,
        fileContextPanelAvailable: effectiveCanToggleFileContextPanel,
        inspectorVisible: effectiveShowInspector,
        designerWorkbenchMode: isDesignerWorkbenchMode,
        hasSelection: Boolean(
          pluginContext?.selection?.getSelectedNodeId?.() ??
          selectedNodeTreeId ??
          selectedNodeSchemaId,
        ),
        hasCanvasSelection: Boolean(selectedNodeSchemaId),
        canCanvasDeleteSelection:
          canDeleteSelectedNode ?? (Boolean(selectedNodeSchemaId) && !effectiveCanvasReadOnly),
        canCanvasDuplicateSelection:
          canDuplicateSelectedNode ?? (Boolean(selectedNodeSchemaId) && !effectiveCanvasReadOnly),
        canCanvasMoveSelectionUp: canMoveSelectedNodeUp ?? false,
        canCanvasMoveSelectionDown: canMoveSelectedNodeDown ?? false,
        canvasSelectToolActive: activeCanvasTool === 'select',
        canvasPanToolActive: activeCanvasTool === 'pan',
        allowInputFocused: true,
      });
      const paletteInputFocused = Boolean(
        activeElement instanceof Element &&
        activeElement.closest('[data-shenbi-command-palette-input="true"]'),
      );
      const isEditorActive = Boolean(
        area ||
        !activeElement ||
        activeElement === activeElement.ownerDocument.body ||
        activeElement === activeElement.ownerDocument.documentElement ||
        (shortcutRoot && shortcutRoot.contains(activeElement)),
      );

      if (!area) {
        return {
          ...baseContext,
          editorFocused: isEditorActive,
          inputFocused: paletteInputFocused ? false : baseContext.inputFocused,
          canvasReadOnly: effectiveCanvasReadOnly,
        };
      }

      return {
        ...baseContext,
        editorFocused: isEditorActive,
        inputFocused: paletteInputFocused ? false : baseContext.inputFocused,
        canvasReadOnly: effectiveCanvasReadOnly,
        canvasFocused: area === 'canvas',
        sidebarFocused: area === 'sidebar',
        inspectorFocused: area === 'inspector',
        activityBarFocused: area === 'activity-bar',
      };
    },
    [
      activeCanvasTool,
      canvasSurface,
      canDeleteSelectedNode,
      canDuplicateSelectedNode,
      canMoveSelectedNodeDown,
      canMoveSelectedNodeUp,
      effectiveCanvasReadOnly,
      effectiveCanToggleFileContextPanel,
      effectiveShowFileContextPanel,
      effectiveShowInspector,
      effectiveShowSidebar,
      isDesignerWorkbenchMode,
      pluginContext?.selection,
      selectedNodeSchemaId,
      selectedNodeTreeId,
    ],
  );

  React.useEffect(() => {
    if (!canOpenComponentQuickInsert) {
      return;
    }

    const handleComponentQuickInsertKeyDown = (event: KeyboardEvent) => {
      if (
        isElementTarget(event.target) &&
        event.target.closest('[data-definition-view], [data-instance-view]')
      )
        return;
      const isQuickInsertShortcut =
        !event.ctrlKey &&
        !event.metaKey &&
        event.altKey &&
        !event.shiftKey &&
        (event.key.toLowerCase() === 'n' || event.code === 'KeyN');
      if (!isQuickInsertShortcut) {
        return;
      }

      const context = getRuntimeContext(undefined, event.target);
      if (!context.editorFocused) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      if (!context.inputFocused) {
        setShowComponentQuickInsert(true);
      }
    };

    const hostDocument = document;
    const frameDocument =
      canvasSurface?.ownerDocument && canvasSurface.ownerDocument !== hostDocument
        ? canvasSurface.ownerDocument
        : null;
    hostDocument.addEventListener('keydown', handleComponentQuickInsertKeyDown, true);
    frameDocument?.addEventListener('keydown', handleComponentQuickInsertKeyDown, true);
    return () => {
      hostDocument.removeEventListener('keydown', handleComponentQuickInsertKeyDown, true);
      frameDocument?.removeEventListener('keydown', handleComponentQuickInsertKeyDown, true);
    };
  }, [canOpenComponentQuickInsert, canvasSurface, getRuntimeContext]);

  const resolveCommandState = React.useCallback(
    (commandId: string, area?: ContextMenuArea, eventTarget?: EventTarget | null) => {
      const context = getRuntimeContext(area, eventTarget);
      const hostCommand = hostCommandMap.get(commandId);
      if (hostCommand) {
        const visible = evaluateWhenExpression(hostCommand.when, context, true);
        const enabled = visible && evaluateWhenExpression(hostCommand.enabledWhen, context, true);
        return { visible, enabled };
      }

      const pluginCommand = pluginCommandMap.get(commandId);
      if (pluginCommand) {
        const visible = evaluateWhenExpression(pluginCommand.when, context, true);
        const enabled = visible && evaluateWhenExpression(pluginCommand.enabledWhen, context, true);
        return { visible, enabled };
      }

      return { visible: true, enabled: true };
    },
    [getRuntimeContext, hostCommandMap, pluginCommandMap],
  );
  const computeMenus = React.useCallback(
    (): ToolbarMenuItem[] =>
      [...hostMenus, ...pluginContributes.menus]
        .filter((item) => evaluateWhenExpression(item.when, getRuntimeContext(), true))
        .filter((item) => resolveCommandState(item.commandId).visible)
        .map((item) => ({
          id: item.id,
          label: item.label,
          commandId: item.commandId,
          disabled: !(
            evaluateWhenExpression(item.enabledWhen, getRuntimeContext(), true) &&
            resolveCommandState(item.commandId).enabled
          ),
          ...(item.section ? { section: item.section } : {}),
          ...(item.target ? { target: item.target } : {}),
          ...(item.group ? { group: item.group } : {}),
        })),
    [getRuntimeContext, hostMenus, pluginContributes.menus, resolveCommandState],
  );
  const allMenus = computeMenus();
  const getContextMenuItems = React.useCallback(
    (area: ContextMenuArea): ContextMenuItem[] => {
      const context = getRuntimeContext(area);

      return [...hostContextMenus, ...pluginContributes.contextMenus]
        .filter((item) => (item.area ?? 'canvas') === area)
        .filter((item) => evaluateWhenExpression(item.when, context, true))
        .filter((item) => resolveCommandState(item.commandId, area).visible)
        .map((item) => ({
          id: item.id,
          label: item.label,
          commandId: item.commandId,
          ...(item.group ? { group: item.group } : {}),
          disabled: !(
            evaluateWhenExpression(item.enabledWhen, context, true) &&
            resolveCommandState(item.commandId, area).enabled
          ),
        }));
    },
    [getRuntimeContext, hostContextMenus, pluginContributes.contextMenus, resolveCommandState],
  );
  const activeContextMenuItems = React.useMemo(
    () => (contextMenuState.open ? getContextMenuItems(contextMenuState.area) : []),
    [contextMenuState, getContextMenuItems, currentLocale],
  );
  const shortcutMap = React.useMemo(() => {
    const entries = new Map<string, string>();
    for (const shortcut of allShortcuts) {
      if (!entries.has(shortcut.commandId)) {
        entries.set(shortcut.commandId, shortcut.keybinding);
      }
    }
    return entries;
  }, [allShortcuts]);
  const computeCommandPaletteCommands = React.useCallback((): CommandPaletteItem[] => {
    const items: CommandPaletteItem[] = hostCommands
      .filter((command) => resolveCommandState(command.id).visible)
      .map((command) => ({
        id: command.id,
        title: command.title,
        ...(command.category ? { category: command.category } : {}),
        ...(command.description ? { description: command.description } : {}),
        ...(command.aliases ? { aliases: command.aliases } : {}),
        ...(command.keywords ? { keywords: command.keywords } : {}),
        shortcut: shortcutMap.get(command.id),
        source: 'host',
        disabled: !resolveCommandState(command.id).enabled,
      }));
    for (const command of pluginContributes.commands.filter(
      (item) => resolveCommandState(item.id).visible,
    )) {
      items.push({
        id: command.id,
        title: command.title,
        ...(command.category ? { category: command.category } : {}),
        ...(command.description ? { description: command.description } : {}),
        ...(command.aliases ? { aliases: command.aliases } : {}),
        ...(command.keywords ? { keywords: command.keywords } : {}),
        shortcut: shortcutMap.get(command.id),
        source: 'plugin',
        disabled: !resolveCommandState(command.id).enabled,
      });
    }
    return items;
  }, [hostCommands, pluginContributes.commands, resolveCommandState, shortcutMap]);
  const commandPaletteCommands = showCommandPalette ? computeCommandPaletteCommands() : [];
  const recordRecentCommand = React.useCallback((commandId: string) => {
    if (commandId === 'commandPalette.open') {
      return;
    }
    recentCommandIdsRef.current = [
      commandId,
      ...recentCommandIdsRef.current.filter((item) => item !== commandId),
    ].slice(0, MAX_RECENT_COMMANDS);
  }, []);
  // Command availability and tab callbacks change during ordinary host notifications.
  // Keep their current dispatchers in a ref rather than changing every plugin's context identity.
  const readFileProblemsRef = React.useRef<
    ((payload: unknown) => Promise<FileProblemsPage>) | undefined
  >(undefined);
  const pluginCommandDispatchRef = React.useRef({
    readFileProblemsRef,
    enqueueCanvasRevealTarget,
    hostCommandMap,
    pluginCommands: pluginContributes.commands,
    workbenchViews,
  });
  pluginCommandDispatchRef.current = {
    readFileProblemsRef,
    enqueueCanvasRevealTarget,
    hostCommandMap,
    pluginCommands: pluginContributes.commands,
    workbenchViews,
  };
  const resolvedPluginContext = React.useMemo<PluginContext>(() => {
    let context!: PluginContext;
    const execute = (commandId: string, payload?: unknown) => {
      const current = pluginCommandDispatchRef.current;
      if (commandId === 'layout.toggleConsole' && !canToggleConsoleRef.current) return;
      if (
        commandId === 'workbench.openView' &&
        isRecord(payload) &&
        payload.activate !== false &&
        current.workbenchViews.find((view) => view.id === payload.viewId)?.consolePolicy
      ) {
        setConsoleVisible(false);
      }
      if (commandId === 'workspace.readProblems') {
        const read = current.readFileProblemsRef.current;
        if (!read) throw new Error('Problem reading is not ready.');
        return read(payload);
      }
      if (commandId === 'canvas.revealTarget') {
        return current.enqueueCanvasRevealTarget(payload);
      }
      const hostCommand = current.hostCommandMap.get(commandId);
      if (hostCommand) {
        return hostCommand.execute(payload);
      }
      const pluginCommand = current.pluginCommands.find((item) => item.id === commandId);
      if (pluginCommand) {
        return pluginCommand.execute(context, payload);
      }
      return pluginContext?.commands?.execute?.(commandId, payload);
    };
    context = {
      ...pluginContext,
      workspace: {
        getWorkspaceId: () => workspaceId,
      },
      persistence,
      commands: {
        execute,
      },
    };
    return context;
  }, [persistence, pluginContext, setConsoleVisible, workspaceId]);
  React.useEffect(() => {
    if (!initialWorkbenchView) {
      return;
    }
    const view = workbenchViews.find((entry) => entry.id === initialWorkbenchView.viewId);
    if (!view) {
      return;
    }
    const key = [
      workspaceId,
      initialWorkbenchModeId ?? view.modeId ?? 'ide',
      initialWorkbenchView.viewId,
      JSON.stringify(initialWorkbenchView.params ?? {}),
    ].join(':');
    if (initialWorkbenchViewOpenKeyRef.current === key) {
      return;
    }
    initialWorkbenchViewOpenKeyRef.current = key;
    setActiveWorkbenchModeId(initialWorkbenchModeId ?? view.modeId ?? 'ide');
    void resolvedPluginContext.commands?.execute('workbench.openView', {
      viewId: initialWorkbenchView.viewId,
      label: initialWorkbenchView.label ?? view.label ?? initialWorkbenchView.viewId,
      ...(initialWorkbenchView.instanceId ? { instanceId: initialWorkbenchView.instanceId } : {}),
      ...(typeof initialWorkbenchView.preview === 'boolean'
        ? { preview: initialWorkbenchView.preview }
        : {}),
      ...(initialWorkbenchView.params ? { params: initialWorkbenchView.params } : {}),
    });
  }, [
    activeEditorTab,
    initialWorkbenchModeId,
    initialWorkbenchView,
    resolvedPluginContext.commands,
    workbenchViews,
    workspaceId,
  ]);
  const subscribeActivePageDocument = React.useCallback(
    (listener: () => void) => {
      if (!isPageSchemaDocType(activeDiagnosticFile?.type)) {
        return () => {};
      }
      return resolvedPluginContext.document?.subscribe?.(listener) ?? (() => {});
    },
    [activeDiagnosticFile?.id, activeDiagnosticFile?.type, resolvedPluginContext.document],
  );
  const getActivePageDocumentSchema = React.useCallback((): Record<string, unknown> | undefined => {
    if (!isPageSchemaDocType(activeDiagnosticFile?.type)) {
      return undefined;
    }
    const documentSchema = resolvedPluginContext.document?.getSchema?.();
    if (isRecord(documentSchema)) {
      return documentSchema;
    }
    const tabSchema = (activeFileTab as (TabState & { schema?: unknown }) | undefined)?.schema;
    return isRecord(tabSchema) ? tabSchema : undefined;
  }, [activeDiagnosticFile?.type, activeFileTab, resolvedPluginContext.document]);
  const activePageDiagnosticContent = React.useSyncExternalStore(
    subscribeActivePageDocument,
    getActivePageDocumentSchema,
  );
  const activePageSchema = isPageSchema(activePageDiagnosticContent)
    ? activePageDiagnosticContent
    : undefined;
  React.useEffect(() => {
    const fileId = activeFileTab?.fileId;
    if (!fileId) return;
    const target = pendingCanvasRevealTargetsRef.current.get(fileId);
    if (!target) return;

    let cancelled = false;
    void (async () => {
      // Page selection is owned by the preview canvas state, outside the renderer runtime.
      if (target.kind === 'schema-node') {
        const treeId = activePageSchema
          ? getTreeIdBySchemaNodeId(activePageSchema, target.id)
          : undefined;
        if (!treeId) {
          if (activePageSchema && pendingCanvasRevealTargetsRef.current.get(fileId) === target) {
            pendingCanvasRevealTargetsRef.current.delete(fileId);
          }
          return;
        }
        if (treeId.startsWith('dialogs.')) {
          onBreadcrumbSelect?.('__subview_root__');
          const dialogTreeId = treeId.split('.').slice(0, 2).join('.');
          sidebarProps?.onEnterSubview?.(dialogTreeId);
        } else {
          onBreadcrumbSelect?.('__subview_root__');
        }
        onCanvasSelectNode?.(target.id);
        await waitForAnimationFrame();
      }

      const binding = canvasRuntimeBindingRef.current;
      if (cancelled || binding?.fileId !== fileId || !binding.runtime.revealTarget) return;
      if (deliveringCanvasRevealTargetsRef.current.get(fileId) === target) return;
      deliveringCanvasRevealTargetsRef.current.set(fileId, target);
      try {
        await binding.runtime.revealTarget(target);
      } catch (error) {
        console.warn('Canvas reveal target failed', error);
      } finally {
        // A mounted renderer owns its own finite hydrate/retry window. Once it reports a
        // result, consume this delivery so a later tab mount cannot unexpectedly steal focus.
        if (deliveringCanvasRevealTargetsRef.current.get(fileId) === target) {
          deliveringCanvasRevealTargetsRef.current.delete(fileId);
        }
        if (pendingCanvasRevealTargetsRef.current.get(fileId) === target) {
          pendingCanvasRevealTargetsRef.current.delete(fileId);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    activeFileTab?.fileId,
    activePageSchema,
    canvasRevealRequestEpoch,
    canvasRuntime,
    onCanvasSelectNode,
    onBreadcrumbSelect,
    sidebarProps,
  ]);
  const handleInsertComponentWithUsage = React.useCallback(
    (componentType: string) => {
      recordComponentUsage(componentType);
      return sidebarProps?.onInsertComponent?.(componentType);
    },
    [sidebarProps],
  );
  const openQuickInsertPostAction = React.useCallback((componentType: string) => {
    const action = getComponentQuickInsertPostAction(componentType);
    if (!action) {
      return;
    }
    const requestId = quickInsertFollowupIdRef.current + 1;
    quickInsertFollowupIdRef.current = requestId;
    requestAnimationFrame(() => {
      setShowInspector(true);
      setInspectorActiveTabRequest({ tabId: action.inspectorTabId, requestId });
      setEventAssistOpenRequest({ eventName: action.eventName, requestId });
    });
  }, []);
  const handleQuickInsertComponentWithUsage = React.useCallback(
    (componentType: string) => {
      recordComponentUsage(componentType);
      const insertedTreeId = sidebarProps?.onInsertComponent?.(componentType);
      if (insertedTreeId) {
        openQuickInsertPostAction(componentType);
      }
      return insertedTreeId;
    },
    [openQuickInsertPostAction, sidebarProps],
  );
  const handleInsertComponentPresetWithUsage = React.useCallback(
    (request: Parameters<NonNullable<SidebarProps['onInsertComponentPreset']>>[0]) => {
      recordComponentUsage(request.componentType);
      return sidebarProps?.onInsertComponentPreset?.(request);
    },
    [sidebarProps],
  );
  const bottomPanelContext = React.useMemo(
    () => ({
      ...(activeFileTab
        ? {
            file: {
              id: activeFileTab.fileId,
              name: activeFileTab.fileName,
              type: activeFileTab.docType,
              isDirty: activeFileTab.isDirty,
            },
          }
        : {}),
      environment: { pluginContext: resolvedPluginContext },
    }),
    [activeFileTab, resolvedPluginContext],
  );
  const bottomOpenFiles = React.useMemo(
    () => (tabs ?? []).filter(isFileTabState).map((tab) => tab.fileId),
    [tabs],
  );
  const showBottomPanel = React.useCallback(() => setConsoleVisible(true), [setConsoleVisible]);
  const bottomPanel = useBottomPanel({
    workspaceId,
    openFileIds: bottomOpenFiles,
    context: bottomPanelContext,
    contributions: pluginContributes.bottomPanelTabs,
    visible: effectiveShowConsole,
    show: showBottomPanel,
  });
  const handleRequestBottomPanelTab = bottomPanel.request;
  const handleRequestInspectorTab = React.useCallback(
    (tabId: string, options?: InspectorTabRequestOptions) => {
      if (options?.onlyIfActiveTabId && activeInspectorTabId !== options.onlyIfActiveTabId) {
        return;
      }
      const requestId = quickInsertFollowupIdRef.current + 1;
      quickInsertFollowupIdRef.current = requestId;
      setShowInspector(true);
      setInspectorActiveTabRequest({ tabId, requestId });
    },
    [activeInspectorTabId],
  );
  const handleSidebarStartDragComponentWithUsage = React.useCallback(
    (componentType: string, request?: CanvasRendererSidebarPointerDragRequest) => {
      if (request) {
        if (handleSidebarStartPointerDragComponent(request)) {
          recordComponentUsage(componentType);
        }
        return;
      }
      recordComponentUsage(componentType);
      handleSidebarStartDragComponent(componentType);
    },
    [handleSidebarStartDragComponent, handleSidebarStartPointerDragComponent],
  );

  const panelRenderContext = React.useMemo(
    () => ({
      ...(activeFileTab
        ? {
            file: {
              id: activeFileTab.fileId,
              name: activeFileTab.fileName,
              type: activeFileTab.docType,
              path: activeFileTab.filePath,
            },
          }
        : {}),
      ...(!activeFileTab && activeWorkbenchTab && activeWorkbenchView
        ? {
            file: {
              id: activeWorkbenchTab.fileId,
              name: activeWorkbenchTab.fileName,
              type: activeWorkbenchTab.viewId,
              isWorkbench: true,
            },
          }
        : {}),
      selection: {
        ...(sidebarProps?.treeNodes ? { treeNodes: sidebarProps.treeNodes } : {}),
        ...(sidebarProps?.fullTreeNodes ? { fullTreeNodes: sidebarProps.fullTreeNodes } : {}),
        ...(sidebarProps?.selectedNodeId ? { selectedNodeId: sidebarProps.selectedNodeId } : {}),
        ...(sidebarProps?.onSelectNode ? { onSelectNode: sidebarProps.onSelectNode } : {}),
        ...(sidebarProps?.onEnterSubview ? { onEnterSubview: sidebarProps.onEnterSubview } : {}),
      },
      commands: {
        ...(sidebarProps?.onInsertComponent
          ? { onInsertComponent: handleInsertComponentWithUsage }
          : {}),
        ...(sidebarProps?.onStartDragComponent
          ? { onStartDragComponent: handleSidebarStartDragComponentWithUsage }
          : {}),
        ...(sidebarProps?.onEndDragComponent
          ? { onEndDragComponent: sidebarProps.onEndDragComponent }
          : {}),
        ...(pagePanelOpenMethodRequest ? { pagePanelOpenMethodRequest } : {}),
      },
      environment: {
        ...(sidebarProps?.contracts ? { contracts: sidebarProps.contracts } : {}),
        pluginContext: resolvedPluginContext,
      },
      workspace: {
        dirtyFileIds: panelDirtyFileIds,
        savingFileIds,
      },
    }),
    [
      activeFileTab,
      activeWorkbenchTab,
      activeWorkbenchView,
      panelDirtyFileIds,
      resolvedPluginContext,
      savingFileIds,
      sidebarProps?.contracts,
      sidebarProps?.fullTreeNodes,
      handleInsertComponentWithUsage,
      handleSidebarStartDragComponentWithUsage,
      sidebarProps?.onEndDragComponent,
      sidebarProps?.onEnterSubview,
      sidebarProps?.onSelectNode,
      sidebarProps?.selectedNodeId,
      sidebarProps?.treeNodes,
      pagePanelOpenMethodRequest,
    ],
  );
  const resolvedPluginContextRef = React.useRef(resolvedPluginContext);
  resolvedPluginContextRef.current = resolvedPluginContext;
  const runCommand = React.useCallback(
    (commandId: string, payload?: unknown) => {
      recordRecentCommand(commandId);
      return resolvedPluginContext.commands?.execute(commandId, payload);
    },
    [recordRecentCommand, resolvedPluginContext.commands],
  );
  const handleLocateDiagnostic = React.useCallback(
    async (issue: ValidationIssue) => {
      const fileId = activeFileTab?.fileId;
      if (!fileId) return;
      const request = ++validationRevealRequest.current;
      const current = useDiagnosticStore.getState().files[fileId];
      if (current?.status !== 'ready') return;
      const isPage = isPageSchemaDocType(activeFileTab.docType);
      const content = isPage
        ? resolvedPluginContext.document?.getSchema?.()
        : canvasDocDispatchRef.current.getWorkingDocument();
      const parts = pointerSegments(issue.target.path);
      if (isPage && issue.target.nodeId) {
        let ancestor = parts.slice();
        let node: unknown;
        while (ancestor.length) {
          const path =
            '/' + ancestor.map((p) => p.replace(/~/g, '~0').replace(/\//g, '~1')).join('/');
          const candidate = valueAtPointer(content, path);
          if (candidate && typeof candidate === 'object' && 'component' in candidate) {
            node = candidate;
            break;
          }
          ancestor.pop();
        }
        const repeatedId =
          current &&
          Object.values(current.providers)
            .flat()
            .some(
              (item) =>
                item.code === 'page.nodeIdDuplicate' && item.target.nodeId === issue.target.nodeId,
            );
        if (
          !repeatedId &&
          node &&
          typeof node === 'object' &&
          'id' in node &&
          typeof node.id === 'string'
        ) {
          const treeId = ancestor.join('.');
          onBreadcrumbSelect?.('__subview_root__');
          if (treeId.startsWith('dialogs.'))
            sidebarProps?.onEnterSubview?.(ancestor.slice(0, 2).join('.'));
          sidebarProps?.onSelectNode?.(treeId);
          onCanvasSelectNode?.(node.id);
          setShowInspector(true);
          const binding = canvasRuntimeBindingRef.current;
          await binding?.runtime.revealTarget?.({ kind: 'schema-node', id: node.id });
          if (!parts.some((p) => ['columns', 'slots', 'templates'].includes(p))) return;
        }
      }
      const binding = canvasRuntimeBindingRef.current;
      if (!isPage && binding?.fileId === fileId) {
        const result = await binding.runtime.revealDiagnostic?.(issue);
        if (request !== validationRevealRequest.current) return;
        if (result === 'revealed') {
          setShowInspector(true);
          return;
        }
      }
      setValidationJsonTarget(issue.target.path);
      setShowJsonViewer(true);
    },
    [
      activeFileTab,
      resolvedPluginContext.document,
      onCanvasSelectNode,
      sidebarProps,
      onBreadcrumbSelect,
    ],
  );
  React.useEffect(() => {
    validationRevealRequest.current += 1;
    setValidationJsonTarget(undefined);
    setShowJsonViewer(false);
  }, [activeFileTab?.fileId, workspaceId]);

  const handleEventAssistNavigate = React.useCallback(
    (target: EventAssistNavigateTarget) => {
      if (target.type === 'subview') {
        setShowSidebar(true);
        setShowFileContextPanel(true);
        setActiveFileContextTabId('subviews');
        sidebarProps?.onSelectNode?.(target.treeId);
        sidebarProps?.onEnterSubview?.(target.treeId);
        return;
      }

      setShowSidebar(true);
      setShowFileContextPanel(true);
      setActiveFileContextTabId('sidebar-data');
      setPagePanelOpenMethodRequest({
        name: target.name,
        requestId: Date.now(),
      });
    },
    [sidebarProps],
  );
  const toggleTheme = (newTheme: ThemeMode) => {
    setTheme(newTheme);
  };

  React.useEffect(() => {
    if (layoutHydrated) {
      return;
    }
    let cancelled = false;
    // Keep the first read's baseline if layout dependencies restart hydration.
    if (localeHydrationScopeRef.current?.workspaceId !== workspaceId) {
      localeHydrationScopeRef.current = {
        workspaceId,
        interactionVersion: localeInteractionVersionRef.current,
      };
    }
    const localeInteractionVersion = localeHydrationScopeRef.current.interactionVersion;
    const layoutInteractionVersion = layoutInteractionVersionRef.current;
    const auxiliaryPanelInteractionVersion = auxiliaryPanelInteractionVersionRef.current;

    void Promise.all([
      persistence.getJSON<StoredLayoutState>(WORKSPACE_LAYOUT_NAMESPACE, WORKSPACE_WORKBENCH_KEY),
      persistence.getJSON<StoredWorkbenchPreferences>(
        WORKSPACE_PREFERENCES_NAMESPACE,
        WORKSPACE_WORKBENCH_KEY,
      ),
    ])
      .then(async ([storedLayoutState, storedPreferences]) => {
        if (cancelled || currentWorkspaceIdRef.current !== workspaceId) {
          return;
        }

        const nextState = storedLayoutState ?? {};
        debugAppShellPersistence('hydrate', {
          workspaceId,
          layout: nextState,
          preferences: storedPreferences,
        });
        const workbenchPanelSyncId = activeWorkbenchActivitySync.panelId;
        const hasWorkbenchPanelSync =
          workbenchPanelSyncId === null || typeof workbenchPanelSyncId === 'string';
        const shouldApplyLayoutState =
          layoutInteractionVersion === 0 &&
          layoutInteractionVersionRef.current === layoutInteractionVersion;
        const shouldApplyAuxiliaryPanelState =
          auxiliaryPanelInteractionVersion === 0 &&
          auxiliaryPanelInteractionVersionRef.current === auxiliaryPanelInteractionVersion;
        setLoadedLayoutState(nextState);
        if (shouldApplyLayoutState) {
          setShowSidebar(
            hasWorkbenchPanelSync
              ? typeof workbenchPanelSyncId === 'string'
              : (nextState.showSidebar ?? true),
          );
          setShowInspector(nextState.showInspector ?? true);
          setShowConsole(consolePolicyRef.current ? false : (nextState.showConsole ?? false));
          if (hasWorkbenchPanelSync) {
            setActivePrimaryPanelId(
              typeof workbenchPanelSyncId === 'string' ? workbenchPanelSyncId : '',
            );
          } else if (nextState.activePrimaryPanelId !== undefined) {
            setActivePrimaryPanelId(nextState.activePrimaryPanelId);
          }
          if (
            !hasWorkbenchPanelSync &&
            (nextState.activeActivityItemId !== undefined ||
              nextState.activePrimaryPanelId !== undefined)
          ) {
            const restoredActivityItem = resolvedActivityItems.find(
              (item) => item.id === nextState.activeActivityItemId && !item.hidden,
            );
            const activityItemId = restoredActivityItem?.id ?? defaultActivityItemId;
            const activityItem = resolvedActivityItems.find((item) => item.id === activityItemId);
            setActiveActivityItemId(activityItemId);
            if (activityItem) {
              setActivePrimaryPanelId(
                resolveActivityItemPanelId(activityItem, primaryPanels) ?? '',
              );
            }
          }
          if (hasWorkbenchPanelSync) {
            setShowFileContextPanel(typeof workbenchPanelSyncId === 'string');
          } else if (nextState.showFileContextPanel !== undefined) {
            setShowFileContextPanel(nextState.showFileContextPanel);
          }
          if (nextState.activeFileContextTabId !== undefined) {
            setActiveFileContextTabId(nextState.activeFileContextTabId);
          }
        }
        if (shouldApplyAuxiliaryPanelState) {
          if (nextState.showAssistantPanel !== undefined) {
            setShowAssistantPanel(nextState.showAssistantPanel);
          }
          if (nextState.activeAuxiliaryPanelId !== undefined) {
            setActiveAuxiliaryPanelId(nextState.activeAuxiliaryPanelId);
          }
        }
        if (nextState.auxiliaryPanelLayouts !== undefined) {
          const restoredLayouts = normalizeStoredAuxiliaryPanelLayouts(
            nextState.auxiliaryPanelLayouts,
          );
          const touchedPanelIds = new Set(touchedAuxiliaryPanelLayoutIdsRef.current);
          setAuxiliaryPanelLayouts((current) => {
            if (touchedPanelIds.size === 0) return restoredLayouts;
            const merged = { ...restoredLayouts };
            touchedPanelIds.forEach((panelId) => {
              if (current[panelId]) merged[panelId] = current[panelId];
            });
            return merged;
          });
        }
        if (nextState.sidebarSize !== undefined) {
          setSidebarSize(nextState.sidebarSize);
        }
        if (nextState.fileContextPanelSize !== undefined) {
          setFileContextPanelSize(nextState.fileContextPanelSize);
        }
        if (nextState.inspectorSize !== undefined) {
          setInspectorSize(nextState.inspectorSize);
        }
        if (
          nextState.assistantPanelSize !== undefined &&
          touchedAuxiliaryPanelLayoutIdsRef.current.size === 0
        ) {
          setAuxiliaryPanelSize(nextState.assistantPanelSize);
        }
        if (nextState.consoleSize !== undefined) {
          setConsoleSize(nextState.consoleSize);
        }
        if (nextState.panelSidecarSizes !== undefined) {
          setPanelSidecarSizes(nextState.panelSidecarSizes);
        }
        if (nextState.activityBarOrder !== undefined) {
          setActivityBarOrder(nextState.activityBarOrder);
        }
        if (
          nextState.activeWorkbenchModeId !== undefined &&
          !activeEditorTab &&
          !initialWorkbenchModeId
        ) {
          setActiveWorkbenchModeId(nextState.activeWorkbenchModeId);
        }

        setTheme(isThemeMode(storedPreferences?.theme) ? storedPreferences.theme : 'light');

        const nextLocale = isSupportedLocale(storedPreferences?.locale)
          ? storedPreferences.locale
          : DEFAULT_LOCALE;
        if (
          !cancelled &&
          currentWorkspaceIdRef.current === workspaceId &&
          localeInteractionVersionRef.current === localeInteractionVersion &&
          nextLocale !== currentLocaleRef.current
        ) {
          await changeLanguage(nextLocale);
        }
      })
      .catch((error) => {
        if (!cancelled && currentWorkspaceIdRef.current === workspaceId) {
          warnAppShellPersistence('hydrate failed', { workspaceId, error });
          setLoadedLayoutState({});
        }
      })
      .finally(() => {
        if (!cancelled && currentWorkspaceIdRef.current === workspaceId) {
          localeHydrationScopeRef.current = null;
          setLayoutHydrated(true);
          setPreferencesHydrated(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    persistence,
    setAuxiliaryPanelSize,
    setConsoleSize,
    setFileContextPanelSize,
    setInspectorSize,
    setSidebarSize,
    activeEditorTab,
    activeWorkbenchActivitySync.panelId,
    initialWorkbenchModeId,
    layoutHydrated,
    workspaceId,
    resolvedActivityItems,
    defaultActivityItemId,
    primaryPanels,
  ]);

  React.useEffect(() => {
    if (!layoutHydrated) {
      return;
    }
    if (
      auxiliaryPanelInteractionVersionRef.current === 0 &&
      loadedLayoutState?.showAssistantPanel === false
    ) {
      setShowAssistantPanel(false);
      return;
    }

    const nextLayoutState = {
      showSidebar,
      showInspector,
      showConsole,
      activePrimaryPanelId,
      activeActivityItemId,
      activeWorkbenchModeId,
      showFileContextPanel,
      activeFileContextTabId,
      showAssistantPanel,
      sidebarSize,
      fileContextPanelSize,
      inspectorSize,
      assistantPanelSize: auxiliaryPanelSize,
      auxiliaryPanelLayouts,
      consoleSize,
      panelSidecarSizes,
      activityBarOrder,
      ...(activeAuxiliaryPanelId ? { activeAuxiliaryPanelId } : {}),
    };

    void persistence
      .setJSON(WORKSPACE_LAYOUT_NAMESPACE, WORKSPACE_WORKBENCH_KEY, nextLayoutState)
      .then(() => {
        debugAppShellPersistence('save layout', {
          workspaceId,
          layout: nextLayoutState,
        });
      })
      .catch((error) => warnAppShellPersistence('save layout failed', { workspaceId, error }));
  }, [
    activeFileContextTabId,
    activePrimaryPanelId,
    activeActivityItemId,
    activeWorkbenchModeId,
    activeAuxiliaryPanelId,
    activityBarOrder,
    auxiliaryPanelLayouts,
    auxiliaryPanelSize,
    consoleSize,
    fileContextPanelSize,
    layoutHydrated,
    persistence,
    panelSidecarSizes,
    showAssistantPanel,
    showConsole,
    showFileContextPanel,
    showInspector,
    showSidebar,
    inspectorSize,
    sidebarSize,
    workspaceId,
  ]);

  React.useEffect(() => {
    if (!preferencesHydrated) {
      return;
    }

    void persistence
      .setJSON(WORKSPACE_PREFERENCES_NAMESPACE, WORKSPACE_WORKBENCH_KEY, {
        theme,
        locale: currentLocale,
      })
      .then(() => {
        debugAppShellPersistence('save preferences', {
          workspaceId,
          preferences: { theme, locale: currentLocale },
        });
      })
      .catch((error) => warnAppShellPersistence('save preferences failed', { workspaceId, error }));
  }, [currentLocale, persistence, preferencesHydrated, theme, workspaceId]);

  React.useEffect(() => {
    if (registeredAuxiliaryPanels.length === 0) {
      setShowAssistantPanel(false);
      setActiveAuxiliaryPanelId(undefined);
      return;
    }
    if (!layoutHydrated) {
      return;
    }
    const fallbackPanel =
      registeredAuxiliaryPanels.find((panel) => panel.defaultOpen) ?? registeredAuxiliaryPanels[0];
    setActiveAuxiliaryPanelId((prev) =>
      prev && registeredAuxiliaryPanels.some((panel) => panel.id === prev)
        ? prev
        : fallbackPanel?.id,
    );
    if (
      loadedLayoutState?.showAssistantPanel === undefined &&
      registeredAuxiliaryPanels.some((panel) => panel.defaultOpen)
    ) {
      setShowAssistantPanel((prev) => prev || true);
    }
  }, [layoutHydrated, loadedLayoutState?.showAssistantPanel, registeredAuxiliaryPanels]);

  React.useEffect(() => {
    if (!layoutHydrated || !activeAuxiliaryPanel) {
      return;
    }
    const existingLayout = auxiliaryPanelLayouts[activeAuxiliaryPanel.id];
    const dockedWidth =
      existingLayout?.dockedWidth ??
      loadedLayoutState?.assistantPanelSize ??
      activeAuxiliaryPanel.defaultWidth ??
      300;
    setAuxiliaryPanelSize(dockedWidth);
    if (!existingLayout) {
      setAuxiliaryPanelLayouts((current) =>
        current[activeAuxiliaryPanel.id]
          ? current
          : {
              ...current,
              [activeAuxiliaryPanel.id]: createDefaultAuxiliaryPanelLayout(
                dockedWidth,
                auxiliaryPanelContainerRef.current,
              ),
            },
      );
    }
  }, [
    activeAuxiliaryPanel,
    auxiliaryPanelLayouts,
    layoutHydrated,
    loadedLayoutState?.assistantPanelSize,
    setAuxiliaryPanelSize,
  ]);

  React.useEffect(() => {
    const cleanups: EditorPluginCleanup[] = [];
    let disposed = false;
    const reportActivationError = (plugin: EditorPluginManifest, error: unknown) => {
      if (disposed) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      pluginContext?.notifications?.error?.(
        i18n.t('shellChrome.pluginActivationFailed', {
          ns: 'editorUi',
          pluginName: plugin.name,
          message,
        }),
      );
    };
    const registerCleanup = (cleanup: EditorPluginCleanup) => {
      if (disposed) {
        cleanup();
        return;
      }
      cleanups.push(cleanup);
    };
    const collectCleanup = (result: EditorPluginActivateResult, plugin: EditorPluginManifest) => {
      if (isCleanup(result)) {
        registerCleanup(result);
        return;
      }
      if (isPromiseLike(result)) {
        void result
          .then((cleanup) => {
            if (isCleanup(cleanup)) {
              registerCleanup(cleanup);
            }
          })
          .catch((error) => {
            reportActivationError(plugin, error);
          });
      }
    };
    for (const plugin of plugins ?? []) {
      if (!plugin.activate) {
        continue;
      }
      try {
        const result = plugin.activate(resolvedPluginContextRef.current);
        collectCleanup(result, plugin);
      } catch (error) {
        reportActivationError(plugin, error);
      }
    }
    return () => {
      disposed = true;
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }, [pluginContext, plugins]);

  React.useEffect(() => {
    if (allShortcuts.length === 0) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const shortcut = findMatchingShortcut(
        allShortcuts,
        event,
        getRuntimeContext(undefined, event.target),
      );
      if (!shortcut) {
        return;
      }
      const commandState = resolveCommandState(shortcut.commandId, undefined, event.target);
      if (!commandState.visible || !commandState.enabled) {
        return;
      }
      event.preventDefault();
      void runCommand(shortcut.commandId);
    };

    const hostDocument = document;
    const frameDocument =
      canvasSurface?.ownerDocument && canvasSurface.ownerDocument !== hostDocument
        ? canvasSurface.ownerDocument
        : null;
    hostDocument.addEventListener('keydown', handleKeyDown);
    frameDocument?.addEventListener('keydown', handleKeyDown);
    return () => {
      hostDocument.removeEventListener('keydown', handleKeyDown);
      frameDocument?.removeEventListener('keydown', handleKeyDown);
    };
  }, [allShortcuts, canvasSurface, getRuntimeContext, resolveCommandState, runCommand]);

  React.useEffect(() => {
    if (!contextMenuState.open) {
      return;
    }

    const handlePointerDown = () => {
      setContextMenuState((current) => ({ ...current, open: false }));
    };

    window.addEventListener('resize', handlePointerDown);
    return () => {
      window.removeEventListener('resize', handlePointerDown);
    };
  }, [contextMenuState.open]);

  const handleActivitySelectItem = (item: ActivityBarItemContribution) => {
    layoutInteractionVersionRef.current += 1;
    item.onClick?.();
    activityBarProps?.onSelectItem?.(item);
    if (item.target?.type === 'action') {
      if (item.closeAuxiliaryOnSelect) {
        markAuxiliaryPanelInteraction();
        setShowAssistantPanel(false);
      }
      return;
    }
    if (activityClosesConsole(item, workbenchViews)) {
      setConsoleVisible(false);
    }
    setActiveActivityItemId(item.id);
    if (item.closeAuxiliaryOnSelect) {
      markAuxiliaryPanelInteraction();
      setShowAssistantPanel(false);
    }
    if (item.target?.type === 'workbenchView') {
      setActiveActivityItemId(item.id);
      setActiveWorkbenchModeId(item.modeId ?? 'ide');
      const viewId = item.target.viewId;
      const view = workbenchViews.find((entry) => entry.id === viewId);
      setActivePrimaryPanelId('');
      if (showSidebar) {
        setShowSidebar(false);
      }
      if (showFileContextPanel) {
        setShowFileContextPanel(false);
      }
      void resolvedPluginContext.commands?.execute('workbench.openView', {
        viewId,
        ...(view?.label ? { label: view.label } : {}),
      });
      return;
    }
    if (item.target?.type === 'workbenchMode') {
      setActiveActivityItemId(item.id);
      const { modeId, panelId, viewId, label, params } = item.target;
      const openWorkbenchModeTarget = () => {
        setActiveWorkbenchModeId(modeId);
        if (panelId) {
          openPrimaryPanel(panelId, { activityItemId: item.id });
        } else {
          setActivePrimaryPanelId('');
          if (showSidebar) {
            setShowSidebar(false);
          }
        }
        if (viewId) {
          const view = workbenchViews.find((entry) => entry.id === viewId);
          void resolvedPluginContext.commands?.execute('workbench.openView', {
            viewId,
            label: label ?? view?.label ?? viewId,
            ...(params ? { params } : {}),
          });
        }
      };
      if (
        modeId === 'admin' &&
        !panelId &&
        (item.id === 'admin.myApplications' ||
          item.id === 'admin.personalSettings' ||
          item.id.startsWith('admin.group.')) &&
        typeof viewId === 'string' &&
        viewId.startsWith('admin.')
      ) {
        void Promise.resolve(
          resolvedPluginContext.commands?.execute('admin.openView', {
            viewId,
          }),
        )
          .then((result) => {
            if (
              isRecord(result) &&
              result.opened === false &&
              typeof result.reason === 'string' &&
              result.reason.trim()
            ) {
              resolvedPluginContext.notifications?.warning?.(result.reason.trim());
              return;
            }
            if (result === undefined) {
              openWorkbenchModeTarget();
            }
          })
          .catch((error) => {
            const message =
              error instanceof Error ? error.message : t('hostMessages.backendPageOpenFailed');
            resolvedPluginContext.notifications?.warning?.(message);
          });
        return;
      }
      openWorkbenchModeTarget();
      return;
    }
    const panelId = resolveActivityItemPanelId(item, primaryPanels);
    if (panelId) {
      if (panelId === FILES_PRIMARY_PANEL_ID) {
        const filesTab = resolveFilesActivityTab();
        setActiveWorkbenchModeId('ide');
        syncActivityPanelForMode(FILES_PRIMARY_PANEL_ID, 'ide');
        if (filesTab && filesTab.fileId !== activeEditorTab?.fileId) {
          optimisticActiveEditorTabIdRef.current = filesTab.fileId;
          onActivateTab?.(filesTab.fileId);
        }
        return;
      }
      setActiveActivityItemId(item.id);
      setActivePrimaryPanelId(panelId);
      if (!showSidebar) {
        setShowSidebar(true);
        setIsMaximized(false);
      }
      return;
    }
    const tabId = item.target?.type === 'tab' ? item.target.tabId : undefined;
    if (!tabId) {
      return;
    }
    setActiveActivityItemId(item.id);
    setActiveFileContextTabId(tabId);
    if (fileContextTabs.length > 0) {
      setShowFileContextPanel(true);
    }
    if (!showSidebar && item.target?.type === 'panel') {
      setShowSidebar(true);
      setIsMaximized(false);
    }
  };

  const isDebugInteractionLocked = pageDebugActive === true;

  const handleCanvasDeselectNode = React.useCallback(() => {
    setSelectedOverlayTarget(null);
    onCanvasDeselectNode?.();
  }, [onCanvasDeselectNode]);

  const handleSurfacePointerSelection = React.useCallback(
    (target: EventTarget | null) => {
      if (isDebugInteractionLocked) {
        return;
      }
      if (contextMenuState.open) {
        setContextMenuState((current) => ({ ...current, open: false }));
      }
      if (activeCanvasTool === 'pan' || isSpacePressed || isCanvasPanning || canvasDragSession) {
        return;
      }
      if (!isElementTarget(target)) {
        return;
      }
      const hit = target.closest('[data-shenbi-node-id]');
      if (!hit) {
        handleCanvasDeselectNode();
        return;
      }
      const nodeId = hit.getAttribute('data-shenbi-node-id');
      if (!nodeId) {
        handleCanvasDeselectNode();
        return;
      }
      const selectNodeId = hit.getAttribute('data-shenbi-select-node-id') ?? nodeId;
      setSelectedOverlayTarget(
        selectNodeId !== nodeId ? { ownerId: selectNodeId, overlayId: nodeId } : null,
      );
      onCanvasSelectNode?.(selectNodeId);
      if (!showInspector) {
        setShowInspector(true);
        setIsMaximized(false);
      }
    },
    [
      activeCanvasTool,
      canvasDragSession,
      contextMenuState.open,
      isCanvasPanning,
      isSpacePressed,
      handleCanvasDeselectNode,
      onCanvasSelectNode,
      showInspector,
      isDebugInteractionLocked,
    ],
  );

  const openContextMenuAt = React.useCallback(
    (area: ContextMenuArea, x: number, y: number) => {
      const items = getContextMenuItems(area);
      if (items.length === 0) {
        return;
      }
      setContextMenuState({
        open: true,
        area,
        position: {
          x,
          y,
        },
      });
    },
    [getContextMenuItems],
  );

  const openContextMenu = (area: ContextMenuArea, event: React.MouseEvent<HTMLElement>) => {
    event.preventDefault();
    openContextMenuAt(area, event.clientX, event.clientY);
  };

  React.useLayoutEffect(() => {
    if (isDebugInteractionLocked) {
      return;
    }
    if (!canvasSurface?.rootElement || !canvasSurface.ownerDocument) {
      return;
    }

    const rootElement = canvasSurface.rootElement;
    const ownerDocument = canvasSurface.ownerDocument;
    const frameElement =
      canvasSurface.hostElement instanceof HTMLIFrameElement ? canvasSurface.hostElement : null;

    const resolveClientPoint = (event: MouseEvent) => {
      if (!frameElement) {
        return { x: event.clientX, y: event.clientY };
      }
      const frameRect = frameElement.getBoundingClientRect();
      return {
        x: frameRect.left + event.clientX,
        y: frameRect.top + event.clientY,
      };
    };

    const handleClick = (event: MouseEvent) => {
      if (
        !pageDebugLockActive &&
        isElementTarget(event.target) &&
        isCanvasInteractiveTarget(event.target) &&
        event.target.closest('[data-shenbi-node-id]')
      ) {
        // Design canvas should select the node, but interactive controls inside the page
        // must stay inert so clicks do not trigger business handlers or open popups.
        event.preventDefault();
        event.stopPropagation();
      }
      handleSurfacePointerSelection(event.target);
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (
        !pageDebugLockActive &&
        isElementTarget(event.target) &&
        isCanvasInteractiveTarget(event.target) &&
        event.target.closest('[data-shenbi-node-id]')
      ) {
        handleSurfacePointerSelection(event.target);
        // Swallow the earliest pointer interaction so inputs/selects/buttons do not
        // focus, open, or begin native interactions in design mode.
        event.preventDefault();
        event.stopPropagation();
      }
    };

    const handleContextMenuEvent = (event: MouseEvent) => {
      const point = resolveClientPoint(event);
      event.preventDefault();
      openContextMenuAt('canvas', point.x, point.y);
    };

    if (canvasSurface.mode === 'iframe') {
      ownerDocument.addEventListener('pointerdown', handlePointerDown, true);
      ownerDocument.addEventListener('click', handleClick, true);
      ownerDocument.addEventListener('contextmenu', handleContextMenuEvent, true);
    } else {
      rootElement.addEventListener('pointerdown', handlePointerDown, true);
      rootElement.addEventListener('click', handleClick, true);
      rootElement.addEventListener('contextmenu', handleContextMenuEvent, true);
    }
    return () => {
      if (canvasSurface.mode === 'iframe') {
        ownerDocument.removeEventListener('pointerdown', handlePointerDown, true);
        ownerDocument.removeEventListener('click', handleClick, true);
        ownerDocument.removeEventListener('contextmenu', handleContextMenuEvent, true);
      } else {
        rootElement.removeEventListener('pointerdown', handlePointerDown, true);
        rootElement.removeEventListener('click', handleClick, true);
        rootElement.removeEventListener('contextmenu', handleContextMenuEvent, true);
      }
    };
  }, [canvasSurface, handleSurfacePointerSelection, isDebugInteractionLocked, openContextMenuAt]);

  React.useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.remove(...THEME_CLASSES);
    const activeThemeClass = `theme-${theme}`;
    root.classList.add(activeThemeClass);
    return () => {
      root.classList.remove(activeThemeClass);
    };
  }, [theme]);

  const handleChangeLocale = React.useCallback((nextLocale: SupportedLocale) => {
    localeInteractionVersionRef.current += 1;
    void changeLanguage(nextLocale);
  }, []);

  const canvasCursorClassName = isCanvasPanning
    ? 'cursor-grabbing'
    : isSpacePressed || activeCanvasTool === 'pan'
      ? 'canvas-cursor-grab'
      : 'cursor-default';
  const selectionOverlayActions = React.useMemo<SelectionOverlayAction[]>(() => {
    const commonActions: Array<{
      id: string;
      title: string;
      icon: React.ReactNode;
    }> = [
      {
        id: 'canvas.duplicateSelectedNode',
        title: t('selectionActions.duplicate'),
        icon: <Copy size={12} />,
      },
      {
        id: 'canvas.moveSelectedNodeUp',
        title: t('selectionActions.moveUp'),
        icon: <ArrowUp size={12} />,
      },
      {
        id: 'canvas.moveSelectedNodeDown',
        title: t('selectionActions.moveDown'),
        icon: <ArrowDown size={12} />,
      },
      {
        id: 'canvas.deleteSelectedNode',
        title: t('selectionActions.delete'),
        icon: <Trash2 size={12} />,
      },
    ];

    const extraActions: SelectionOverlayAction[] = [];

    return [
      ...commonActions.reduce<SelectionOverlayAction[]>((actions, action) => {
        const commandExists = hostCommandMap.has(action.id) || pluginCommandMap.has(action.id);
        if (!commandExists) {
          return actions;
        }
        const state = resolveCommandState(action.id, 'canvas');
        if (!state.visible) {
          return actions;
        }
        actions.push({
          id: action.id,
          title: action.title,
          icon: action.icon,
          disabled: !state.enabled,
          onRun: () => {
            void runCommand(action.id);
          },
        });
        return actions;
      }, []),
      ...extraActions,
    ];
  }, [hostCommandMap, pluginCommandMap, resolveCommandState, runCommand, t]);
  const canvasHost = React.useMemo<CanvasRendererHostContext>(
    () => ({
      selection: {
        ...(!pageDebugLockActive && onCanvasSelectNode ? { onSelectNode: onCanvasSelectNode } : {}),
        ...(!pageDebugLockActive && onCanvasDeselectNode
          ? { onDeselectNode: handleCanvasDeselectNode }
          : {}),
        ...(!pageDebugLockActive && selectedNodeSchemaId ? { selectedNodeSchemaId } : {}),
        ...(!pageDebugLockActive &&
        selectedNodeSchemaId &&
        selectedOverlayTarget?.ownerId === selectedNodeSchemaId
          ? { selectedOverlayNodeSchemaId: selectedOverlayTarget.overlayId }
          : {}),
        ...(!pageDebugLockActive && selectedNodeTreeId ? { selectedNodeTreeId } : {}),
        ...(!pageDebugLockActive && hoveredNodeSchemaId !== undefined
          ? { hoveredNodeSchemaId }
          : {}),
        ...(!pageDebugLockActive && breadcrumbItems ? { breadcrumbItems } : {}),
        ...(!pageDebugLockActive && onBreadcrumbSelect ? { onBreadcrumbSelect } : {}),
        ...(!pageDebugLockActive && onBreadcrumbHover ? { onBreadcrumbHover } : {}),
      },
      editing: {
        ...(!pageDebugLockActive && canCanvasDropInsideNode
          ? { canDropInsideNode: canCanvasDropInsideNode }
          : {}),
        ...(!pageDebugLockActive && onCanvasInsertComponent
          ? {
              onInsertComponent: onCanvasInsertComponent as (
                componentType: string,
                target: unknown,
              ) => void,
            }
          : {}),
        ...(!pageDebugLockActive && onCanvasMoveSelectedNode
          ? { onMoveSelectedNode: onCanvasMoveSelectedNode as (target: unknown) => void }
          : {}),
        ...(canDeleteSelectedNode !== undefined
          ? { canDeleteSelectedNode: pageDebugLockActive ? false : canDeleteSelectedNode }
          : {}),
        ...(canDuplicateSelectedNode !== undefined
          ? { canDuplicateSelectedNode: pageDebugLockActive ? false : canDuplicateSelectedNode }
          : {}),
        ...(canMoveSelectedNodeUp !== undefined
          ? { canMoveSelectedNodeUp: pageDebugLockActive ? false : canMoveSelectedNodeUp }
          : {}),
        ...(canMoveSelectedNodeDown !== undefined
          ? { canMoveSelectedNodeDown: pageDebugLockActive ? false : canMoveSelectedNodeDown }
          : {}),
      },
      overlay: {
        selectionActions: pageDebugLockActive ? [] : selectionOverlayActions,
        onSurfacePointerSelection: pageDebugLockActive ? undefined : handleSurfacePointerSelection,
        onSurfaceReady: (surface: unknown) =>
          setCanvasSurface(surface as CanvasSurfaceHandle | null),
        onContextMenu: (event: React.MouseEvent) =>
          openContextMenu('canvas', event as React.MouseEvent<HTMLElement>),
        cursorClassName: canvasCursorClassName,
      },
      interaction: {
        activeTool: activeCanvasTool,
        ...(pageDebugLockActive
          ? {}
          : { setActiveTool: setActiveCanvasTool as (mode: string) => void }),
        onRuntimeReady: handleActiveCanvasRuntimeReady,
        requestInspectorTab: handleRequestInspectorTab,
        requestBottomPanelTab: handleRequestBottomPanelTab,
        ...(isPageSurfaceActive
          ? {
              runActive: pageDebugLockActive,
              onRun: () => handleGlobalRunRef.current(),
            }
          : {}),
        ...(isRuntimePreviewableActive && onOpenRuntimePage
          ? {
              onOpenRuntimePage: () => {
                if (activeFileTab && isRuntimePreviewableDocType(activeFileTab.docType)) {
                  onOpenRuntimePage(activeFileTab);
                }
              },
            }
          : {}),
      },
    }),
    [
      activeCanvasTool,
      breadcrumbItems,
      canCanvasDropInsideNode,
      canDeleteSelectedNode,
      canDuplicateSelectedNode,
      canMoveSelectedNodeDown,
      canMoveSelectedNodeUp,
      canvasCursorClassName,
      handleCanvasDeselectNode,
      handleSurfacePointerSelection,
      hoveredNodeSchemaId,
      handleRequestInspectorTab,
      handleRequestBottomPanelTab,
      isRuntimePreviewableActive,
      isPageSurfaceActive,
      activeFileTab,
      pageDebugLockActive,
      onOpenRuntimePage,
      onBreadcrumbHover,
      onBreadcrumbSelect,
      onCanvasDeselectNode,
      onCanvasInsertComponent,
      onCanvasMoveSelectedNode,
      onCanvasSelectNode,
      handleActiveCanvasRuntimeReady,
      selectedNodeSchemaId,
      selectedNodeTreeId,
      selectedOverlayTarget,
      selectionOverlayActions,
    ],
  );
  const canvasRendererFile = React.useMemo(
    () => ({
      ...(activeFileTab?.fileId ? { id: activeFileTab.fileId } : {}),
      ...(activeFileTab?.fileName ? { name: activeFileTab.fileName } : {}),
      ...(activeFileTab?.filePath ? { path: activeFileTab.filePath } : {}),
      ...(activeFileTab ? { isDirty: activeFileTab.isDirty } : {}),
      ...(activeFileTab?.docType
        ? { type: activeFileTab.docType }
        : !isTabWorkspace
          ? { type: 'page' as const }
          : {}),
    }),
    [
      activeFileTab?.fileId,
      activeFileTab?.fileName,
      activeFileTab?.filePath,
      activeFileTab?.isDirty,
      activeFileTab?.docType,
      isTabWorkspace,
    ],
  );
  const canvasRendererSurface = React.useMemo(
    () => ({
      children,
      renderMode,
      theme,
      readOnly: effectiveCanvasReadOnly,
      ...(isPageSurfaceActive
        ? {
            debugActive: resolvedPageDebugActive,
            debugRunEpoch: resolvedPageDebugRunEpoch,
          }
        : {}),
    }),
    [
      effectiveCanvasReadOnly,
      children,
      isPageSurfaceActive,
      renderMode,
      resolvedPageDebugActive,
      resolvedPageDebugRunEpoch,
      theme,
    ],
  );
  const canvasRendererEnvironment = React.useMemo(
    () => ({
      pluginContext: resolvedPluginContext,
    }),
    [resolvedPluginContext],
  );

  // --- Document lifecycle context for non-page canvas renderers ---
  const [canvasDocUndoRedoState, setCanvasDocUndoRedoState] = React.useState({
    canUndo: false,
    canRedo: false,
  });
  const canvasDocContext = useCanvasDocumentContext({
    getHistorySnapshot: () =>
      activeFileTab ? getRendererHistory?.(activeFileTab.fileId) : undefined,
    setHistorySnapshot: (snapshot) => {
      if (activeFileTab) setRendererHistory?.(activeFileTab.fileId, snapshot);
    },
    fileId: activeFileTab?.fileId,
    docType: activeFileTab?.docType,
    onDirtyChange: React.useCallback(
      (dirty: boolean) => {
        const fileId = activeFileTab?.fileId;
        if (fileId && onCanvasDocumentDirtyChange) {
          onCanvasDocumentDirtyChange(fileId, dirty);
        }
      },
      [activeFileTab?.fileId, onCanvasDocumentDirtyChange],
    ),
    onSchemaChange: React.useCallback(
      (schema: FileContent) => {
        const fileId = activeFileTab?.fileId;
        if (fileId && onCanvasDocumentSchemaChange) {
          onCanvasDocumentSchemaChange(fileId, schema);
        }
      },
      [activeFileTab?.fileId, onCanvasDocumentSchemaChange],
    ),
    onUndoRedoStateChange: React.useCallback(
      (state: { canUndo: boolean; canRedo: boolean }) => {
        setCanvasDocUndoRedoState(state);
        const fileId = activeFileTab?.fileId;
        if (fileId && onCanvasDocumentUndoRedoStateChange) {
          onCanvasDocumentUndoRedoStateChange(fileId, state);
        }
      },
      [activeFileTab?.fileId, onCanvasDocumentUndoRedoStateChange],
    ),
  });
  const canvasDocDispatchRef = React.useRef(canvasDocContext.dispatch);
  canvasDocDispatchRef.current = canvasDocContext.dispatch;
  const canvasDocProviderRef = React.useRef(canvasDocContext.provider);
  canvasDocProviderRef.current = canvasDocContext.provider;
  const [rendererSaveReceipt, setRendererSaveReceipt] = React.useState<{
    fileId: string;
    content: FileContent;
    workingContent: FileContent;
    contentAcknowledged: boolean;
  }>();
  const rendererSaveReceiptRef = React.useRef(rendererSaveReceipt);

  React.useEffect(() => {
    if (!onRendererDocumentDispatchChange) {
      return undefined;
    }
    if (activeFileTab?.docType && !isPageSchemaDocType(activeFileTab.docType)) {
      onRendererDocumentDispatchChange(canvasDocContext.dispatch);
    } else {
      onRendererDocumentDispatchChange(null);
    }
    return () => {
      onRendererDocumentDispatchChange(null);
    };
  }, [activeFileTab?.docType, canvasDocContext.dispatch, onRendererDocumentDispatchChange]);

  // When the active tab is a renderer-owned tab, provide its content.
  // Keep provider content aligned with session content, including same-file
  // external updates (e.g. toolbar import into .api files).
  const rendererContentVersionValue = rendererContentVersion ?? 0;
  const lastSyncedRendererDocumentVersionRef = React.useRef(0);
  const lastAppliedRendererContentVersionRef = React.useRef(rendererContentVersionValue);
  const canvasRendererContent = React.useMemo(() => {
    if (!activeFileTab?.docType || isPageSchemaDocType(activeFileTab.docType)) {
      return undefined;
    }
    const provider =
      canvasDocContext.provider as import('@shenbi/editor-core').RendererDocumentProvider;
    const providerDoc = provider.getDocument();
    const sessionDoc =
      getRendererContent && activeFileTab.fileId
        ? getRendererContent(activeFileTab.fileId)
        : undefined;

    const hasExternalRendererContentUpdate =
      rendererContentVersionValue !== lastAppliedRendererContentVersionRef.current;

    if (hasExternalRendererContentUpdate) {
      lastAppliedRendererContentVersionRef.current = rendererContentVersionValue;
      // External recovery has already cleaned the host session, even when its
      // content equals the old body. Imports reuse this signal but remain dirty.
      if (!activeFileTab.isDirty) provider.markClean();
      if (sessionDoc !== undefined && sessionDoc !== providerDoc) {
        provider.replaceDocument(sessionDoc as import('@shenbi/editor-core').FileContent);
        return sessionDoc;
      }
    }

    if (
      providerDoc !== undefined &&
      sessionDoc !== undefined &&
      sessionDoc !== providerDoc &&
      canvasDocContext.documentVersion !== lastSyncedRendererDocumentVersionRef.current
    ) {
      return providerDoc;
    }

    if (sessionDoc !== undefined && sessionDoc !== providerDoc) {
      provider.replaceDocument(sessionDoc as import('@shenbi/editor-core').FileContent);
      return sessionDoc;
    }

    if (providerDoc !== undefined && sessionDoc === providerDoc) {
      lastSyncedRendererDocumentVersionRef.current = canvasDocContext.documentVersion;
    }

    return providerDoc ?? sessionDoc;
  }, [
    activeFileTab,
    canvasDocContext.documentVersion,
    canvasDocContext.provider,
    getRendererContent,
    rendererContentVersionValue,
  ]);
  const currentRendererSaveReceipt = rendererSaveReceiptRef.current;
  if (
    currentRendererSaveReceipt &&
    (currentRendererSaveReceipt.fileId !== activeFileTab?.fileId ||
      !sameFileContent(canvasRendererContent, currentRendererSaveReceipt.workingContent))
  ) {
    // Once the body or file changes, the receipt cannot authenticate a later
    // external replacement that happens to contain the old saved body.
    rendererSaveReceiptRef.current = undefined;
  }
  const rendererContentAcknowledgement = rendererSaveReceiptRef.current?.contentAcknowledged
    ? {
        content: rendererSaveReceiptRef.current.content,
        workingContent: rendererSaveReceiptRef.current.workingContent,
      }
    : undefined;
  // 数据中台定时任务：从当前接口（gateway 文档 meta）提取 taskType，供 Console 接口日志面板的任务状态区判断是否展示。
  const activeApiTaskType = React.useMemo(() => {
    if (!activeFileTab || activeFileTab.docType !== 'api') {
      return undefined;
    }
    const content = getRendererContent?.(activeFileTab.fileId) ?? canvasRendererContent;
    if (!isRecord(content)) {
      return undefined;
    }
    const meta = content.meta;
    const taskType = isRecord(meta) ? meta.taskType : undefined;
    return typeof taskType === 'string' ? taskType : undefined;
  }, [activeFileTab, getRendererContent, canvasRendererContent]);

  const activeJsonViewerData = React.useMemo(() => {
    if (activeFileTab) {
      if (isPageSchemaDocType(activeFileTab.docType)) {
        return resolvedPluginContext.document?.getSchema?.() as Record<string, unknown> | undefined;
      }
      const content = getRendererContent?.(activeFileTab.fileId) ?? canvasRendererContent;
      return isRecord(content) ? content : undefined;
    }
    if (activeWorkbenchTab?.viewId === 'workflow.instance') {
      const workbenchContent = workbenchContentByTabId[activeWorkbenchTab.fileId];
      if (workbenchContent) {
        return workbenchContent;
      }
      const content = getRendererContent?.(activeWorkbenchTab.fileId);
      if (content) {
        return content;
      }
      return activeWorkbenchTab.params
        ? {
            type: 'workflow-instance',
            ...activeWorkbenchTab.params,
          }
        : undefined;
    }
    return undefined;
  }, [
    activeFileTab,
    activeWorkbenchTab?.fileId,
    activeWorkbenchTab?.params,
    activeWorkbenchTab?.viewId,
    canvasRendererContent,
    getRendererContent,
    resolvedPluginContext.document,
    showJsonViewer,
    workbenchContentByTabId,
  ]);

  React.useEffect(() => {
    const unsubscribe = diagnosticProviders.flatMap((provider) =>
      provider.subscribe
        ? [provider.subscribe(() => setDiagnosticReportEpoch((value) => value + 1))]
        : [],
    );
    return () => unsubscribe.forEach((dispose) => dispose());
  }, [diagnosticProviders]);

  const diagnosticRefreshVersion = `${diagnosticSaveEpoch}:${rendererContentVersionValue}`;
  const diagnosticInputContent = isPageSchemaDocType(activeDiagnosticFile?.type)
    ? activePageDiagnosticContent
    : canvasRendererContent;
  const problemsWorkspaceScope = JSON.stringify([
    workspaceId,
    resolvedPluginContext.backend?.applicationId,
    resolvedPluginContext.backend?.topUnit,
    resolvedPluginContext.backend?.userCode,
  ]);
  const diagnosticInputVersion = React.useMemo(
    () =>
      fileProblemsInputVersion(
        problemsWorkspaceScope,
        activeDiagnosticFile?.id ?? '',
        diagnosticInputContent,
      ),
    [problemsWorkspaceScope, activeDiagnosticFile?.id, diagnosticInputContent],
  );
  readFileProblemsRef.current = useFileProblemsReader({
    scope: problemsWorkspaceScope,
    tabs,
    activeTabId: activeEditorTab?.fileId,
    providers: diagnosticProviders,
    pluginContext: resolvedPluginContext,
    refreshVersion: diagnosticRefreshVersion,
    getContent: (tab) =>
      tab.fileId === activeDiagnosticFile?.id
        ? diagnosticInputContent
        : (getRendererContent?.(tab.fileId) ?? getRendererTabSchema(tab)),
  });

  React.useEffect(() => {
    if (!activeDiagnosticFile) {
      return;
    }

    const rawContent = isPageSchemaDocType(activeDiagnosticFile.type)
      ? activePageDiagnosticContent
      : canvasRendererContent;
    const content = isRecord(rawContent) ? rawContent : undefined;
    const availableProviders = diagnosticProviders.filter((provider) => {
      if (!provider.docTypes || provider.docTypes.length === 0) {
        return true;
      }
      return provider.docTypes.includes(activeDiagnosticFile.type);
    });

    if (availableProviders.length === 0) {
      replaceFileDiagnostics(activeDiagnosticFile.id, {}, undefined, diagnosticInputVersion);
      return;
    }

    let disposed = false;
    const runProviders = () => {
      void (async () => {
        const diagnosticsByProvider: Record<string, ValidationIssue[]> = {};
        let failed = false;
        for (const provider of availableProviders) {
          try {
            const diagnostics = await provider.provide({
              file: activeDiagnosticFile,
              content,
              pluginContext: resolvedPluginContext,
              refreshVersion: diagnosticRefreshVersion,
            });
            diagnosticsByProvider[provider.id] = Array.isArray(diagnostics) ? diagnostics : [];
          } catch (error) {
            failed = true;
            diagnosticsByProvider[provider.id] =
              useDiagnosticStore.getState().files[activeDiagnosticFile.id]?.providers[
                provider.id
              ] ?? [];
            console.error(`[diagnostics] provider "${provider.id}" failed`, error);
          }
        }
        if (!disposed) {
          replaceFileDiagnostics(
            activeDiagnosticFile.id,
            diagnosticsByProvider,
            diagnosticRefreshVersion,
            diagnosticInputVersion,
          );
          if (failed) useDiagnosticStore.getState().setFileStatus(activeDiagnosticFile.id, 'error');
        }
      })();
    };

    const debounceMs = process.env.NODE_ENV === 'test' ? 0 : 200;
    if (debounceMs <= 0) {
      runProviders();
      return () => {
        disposed = true;
      };
    }
    useDiagnosticStore.getState().setFileStatus(activeDiagnosticFile.id, 'checking');
    const timeoutId = window.setTimeout(runProviders, debounceMs);

    return () => {
      disposed = true;
      window.clearTimeout(timeoutId);
    };
  }, [
    activeDiagnosticFile,
    activePageDiagnosticContent,
    canvasRendererContent,
    diagnosticSaveEpoch,
    diagnosticReportEpoch,
    diagnosticRefreshVersion,
    diagnosticInputVersion,
    diagnosticProviders,
    replaceFileDiagnostics,
    resolvedPluginContext,
  ]);

  // A late/background save belongs to its own file, not the newly active renderer.
  React.useEffect(() => {
    if (!onRendererSaveNotify) return undefined;
    return onRendererSaveNotify((fileId, content, working, metadata) => {
      if (
        canvasDocDispatchRef.current.fileId !== fileId ||
        isPageSchemaDocType(canvasDocProviderRef.current.docType)
      )
        return;
      setDiagnosticSaveEpoch((value) => value + 1);
      // Use the host-acknowledged working body, including normalization and
      // edits made while saving. Let the renderer receive it before its
      // history acknowledges the saved baseline, avoiding a stale-body echo.
      const provider =
        canvasDocProviderRef.current as import('@shenbi/editor-core').RendererDocumentProvider;
      const receipt = {
        fileId,
        content,
        workingContent: working,
        contentAcknowledged: metadata?.contentAcknowledged === true,
      };
      rendererSaveReceiptRef.current = receipt;
      setRendererSaveReceipt(receipt);
      if (provider.getDocument() !== working) provider.replaceDocument(working);
    });
  }, [onRendererSaveNotify]);
  React.useEffect(() => {
    if (!rendererSaveReceipt || canvasDocDispatchRef.current.fileId !== rendererSaveReceipt.fileId)
      return;
    const working = canvasDocProviderRef.current.getDocument();
    if (working !== undefined) {
      canvasDocDispatchRef.current.notifySaved(rendererSaveReceipt.content, working);
    }
  }, [rendererSaveReceipt]);

  const requestOpenTestPanel = useExecutionStore((state: any) => state.requestOpenTestPanel);
  const clearPageDebugTrace = usePageDebugStore((state) => state.clearTrace);
  const activePageDebugFocusToken = usePageDebugStore((state) => {
    if (!activeFileTab || !isPageSchemaDocType(activeFileTab.docType)) {
      return 0;
    }
    return state.files[activeFileTab.fileId]?.latestFocusToken ?? 0;
  });
  const [debugFocusTick, setDebugFocusTick] = React.useState(0);
  const observedDebugFocusRef = React.useRef<Record<string, number>>({});
  const observedProblemCountRef = React.useRef<Record<string, number>>({});

  React.useEffect(() => {
    const fileId = activeFileTab?.fileId;
    if (!fileId || !isPageSchemaDocType(activeFileTab?.docType)) {
      return;
    }
    const previousToken = observedDebugFocusRef.current[fileId];
    if (previousToken === undefined) {
      observedDebugFocusRef.current[fileId] = activePageDebugFocusToken;
      return;
    }
    if (activePageDebugFocusToken > previousToken) {
      observedDebugFocusRef.current[fileId] = activePageDebugFocusToken;
      setDebugFocusTick((value) => value + 1);
      if (!showConsole) {
        setShowConsole(true);
      }
      return;
    }
    observedDebugFocusRef.current[fileId] = activePageDebugFocusToken;
  }, [
    activeFileTab?.fileId,
    activeFileTab?.docType,
    activePageDebugFocusToken,
    setShowConsole,
    showConsole,
  ]);

  React.useEffect(() => {
    const fileId = activeFileTab?.fileId;
    if (!fileId) {
      return;
    }
    const previous = observedProblemCountRef.current[fileId] ?? 0;
    const current = activeFileProblemCount;
    observedProblemCountRef.current[fileId] = current;
    if (current > previous && showConsole) {
      setProblemFocusTick((value) => value + 1);
    }
  }, [activeFileTab?.fileId, activeFileProblemCount, showConsole]);

  // Reset page-only transient UI when switching tabs.
  React.useEffect(() => {
    setInternalPageDebugActive(false);
    setShowComponentQuickInsert(false);
  }, [activeTabId]);

  const handleGlobalRun = useCallback(() => {
    if (fileUnavailable) return;
    if (activeFileTab?.docType === 'api') {
      requestOpenTestPanel();
      if (!showConsole) {
        setShowConsole(true);
      }
    } else if (isPageSchemaDocType(activeFileTab?.docType)) {
      if (resolvedPageDebugActive) {
        setInternalPageDebugActive(false);
        return;
      }
      if (activeFileTab.fileId) {
        clearPageDebugTrace(activeFileTab.fileId);
      }
      setInternalPageDebugRunEpoch((value) => value + 1);
      setInternalPageDebugActive(true);
      setDebugFocusTick((value) => value + 1);
      if (!showConsole) {
        setShowConsole(true);
      }
    }
  }, [
    activeFileTab?.docType,
    activeFileTab?.fileId,
    fileUnavailable,
    clearPageDebugTrace,
    requestOpenTestPanel,
    resolvedPageDebugActive,
    setShowConsole,
    showConsole,
  ]);
  handleGlobalRunRef.current = handleGlobalRun;

  const updateAuxiliaryPanelLayout = React.useCallback(
    (
      panelId: string,
      update: (layout: StoredAuxiliaryPanelLayoutState) => StoredAuxiliaryPanelLayoutState,
    ) => {
      setAuxiliaryPanelLayouts((current) => {
        const panelDefaultWidth =
          auxiliaryPanels.find((panel) => panel.id === panelId)?.defaultWidth ?? auxiliaryPanelSize;
        const currentLayout =
          current[panelId] ??
          createDefaultAuxiliaryPanelLayout(panelDefaultWidth, auxiliaryPanelContainerRef.current);
        const nextLayout = update(currentLayout);
        if (
          currentLayout.mode === nextLayout.mode &&
          currentLayout.dockedWidth === nextLayout.dockedWidth &&
          currentLayout.floatingBounds.x === nextLayout.floatingBounds.x &&
          currentLayout.floatingBounds.y === nextLayout.floatingBounds.y &&
          currentLayout.floatingBounds.width === nextLayout.floatingBounds.width &&
          currentLayout.floatingBounds.height === nextLayout.floatingBounds.height
        ) {
          return current;
        }
        return { ...current, [panelId]: nextLayout };
      });
    },
    [auxiliaryPanelSize, auxiliaryPanels],
  );

  React.useEffect(() => {
    if (
      !activeAuxiliaryPanel ||
      activeAuxiliaryPanel.floatable === true ||
      activeAuxiliaryPanelLayout?.mode !== 'floating'
    ) {
      return;
    }
    updateAuxiliaryPanelLayout(activeAuxiliaryPanel.id, (layout) => ({
      ...layout,
      mode: 'docked',
    }));
  }, [activeAuxiliaryPanel, activeAuxiliaryPanelLayout?.mode, updateAuxiliaryPanelLayout]);

  React.useEffect(
    () => () => {
      auxiliaryDockResizeCleanupRef.current?.();
      auxiliaryDockResizeCleanupRef.current = null;
    },
    [],
  );

  const handleToggleAuxiliaryPanelFloating = React.useCallback(() => {
    if (!activeAuxiliaryPanel?.floatable) return;
    const panelId = activeAuxiliaryPanel.id;
    markAuxiliaryPanelInteraction(panelId);
    const dockedWidth =
      activeAuxiliaryPanelLayout?.dockedWidth ??
      activeAuxiliaryPanel.defaultWidth ??
      auxiliaryPanelSize;
    if (activeAuxiliaryPanelLayout?.mode === 'floating') {
      setAuxiliaryPanelSize(dockedWidth);
    }
    updateAuxiliaryPanelLayout(panelId, (layout) => {
      if (layout.mode === 'floating') return { ...layout, mode: 'docked' };
      const rect = auxiliaryPanelContainerRef.current?.getBoundingClientRect();
      const containerSize = {
        width: rect?.width || auxiliaryPanelContainerRef.current?.clientWidth || 0,
        height: rect?.height || auxiliaryPanelContainerRef.current?.clientHeight || 0,
      };
      return {
        ...layout,
        mode: 'floating',
        dockedWidth,
        floatingBounds: clampFloatingAuxiliaryPanelBounds(layout.floatingBounds, containerSize),
      };
    });
    setIsMaximized(false);
  }, [
    activeAuxiliaryPanel,
    activeAuxiliaryPanelLayout,
    auxiliaryPanelSize,
    markAuxiliaryPanelInteraction,
    setAuxiliaryPanelSize,
    updateAuxiliaryPanelLayout,
  ]);

  const handleToggleAssistantPanel = React.useCallback(
    (panelId: string) => {
      if (auxiliaryPanels.length === 0) {
        return;
      }

      const fallbackPanel =
        auxiliaryPanels.find((panel) => panel.defaultOpen) ?? auxiliaryPanels[0];
      const nextPanelId = panelId || fallbackPanel?.id;
      if (!nextPanelId) {
        return;
      }
      markAuxiliaryPanelInteraction();

      if (showAssistantPanel && activeAuxiliaryPanelId === nextPanelId) {
        debugAppShellPersistence('toggle assistant panel', {
          workspaceId,
          panelId: nextPanelId,
          showAssistantPanel: false,
        });
        setShowAssistantPanel(false);
        return;
      }

      debugAppShellPersistence('toggle assistant panel', {
        workspaceId,
        panelId: nextPanelId,
        showAssistantPanel: true,
      });
      setActiveAuxiliaryPanelId(nextPanelId);
      setShowAssistantPanel(true);
      setIsMaximized(false);
    },
    [
      activeAuxiliaryPanelId,
      auxiliaryPanels,
      markAuxiliaryPanelInteraction,
      showAssistantPanel,
      workspaceId,
    ],
  );
  const handleOpenUserSettings = React.useCallback(() => {
    if (!isAdminWorkbenchMode) {
      return;
    }
    void Promise.resolve(
      resolvedPluginContext.commands?.execute('admin.openView', {
        viewId: 'admin.personalSettings',
      }),
    )
      .then((result) => {
        if (
          isRecord(result) &&
          result.opened === false &&
          typeof result.reason === 'string' &&
          result.reason.trim()
        ) {
          resolvedPluginContext.notifications?.warning?.(result.reason.trim());
        }
      })
      .catch((error) => {
        const message =
          error instanceof Error ? error.message : t('hostMessages.personalSettingsOpenFailed');
        resolvedPluginContext.notifications?.warning?.(message);
      });
  }, [isAdminWorkbenchMode, resolvedPluginContext.commands, resolvedPluginContext.notifications]);

  const handleActivityBarOrderChange = React.useCallback(
    (order: ActivityBarOrderState) => {
      setActivityBarOrder(order);
      activityBarProps?.onOrderChange?.(order);
    },
    [activityBarProps],
  );

  const shouldRenderFileContextPanel = effectiveShowFileContextPanel;

  const inspectorAvailabilityContext = React.useMemo<InspectorTabRenderContext>(
    () => ({
      ...(inspectorActiveFile ? { file: inspectorActiveFile } : {}),
      document: {
        ...(resolvedPluginContext.document?.getSchema?.()
          ? { schema: resolvedPluginContext.document.getSchema() }
          : {}),
        ...(resolvedPluginContext.document?.replaceSchema
          ? { onPatchSchema: (_patch: Partial<PageSchema>) => undefined }
          : {}),
      },
      selection: {
        ...(inspectorProps?.selectedNode ? { selectedNode: inspectorProps.selectedNode } : {}),
        ...(inspectorProps?.contract ? { contract: inspectorProps.contract } : {}),
        ...(selectedNodeTreeId ? { selectedNodeTreeId } : {}),
        ...(!pageDebugLockActive && onCanvasSelectNode ? { onSelectNode: onCanvasSelectNode } : {}),
      },
      editing: {
        ...(inspectorProps?.onPatchProps ? { onPatchProps: inspectorProps.onPatchProps } : {}),
        ...(inspectorProps?.onPatchChildren
          ? { onPatchChildren: inspectorProps.onPatchChildren }
          : {}),
        ...(inspectorProps?.onPatchColumns
          ? { onPatchColumns: inspectorProps.onPatchColumns }
          : {}),
        ...(inspectorProps?.onPatchStyle ? { onPatchStyle: inspectorProps.onPatchStyle } : {}),
        ...(inspectorProps?.onPatchEvents ? { onPatchEvents: inspectorProps.onPatchEvents } : {}),
        ...(inspectorProps?.onPatchEventMeta
          ? { onPatchEventMeta: inspectorProps.onPatchEventMeta }
          : {}),
        ...(inspectorProps?.onPatchLogic ? { onPatchLogic: inspectorProps.onPatchLogic } : {}),
      },
      commands: {
        onEventAssistNavigate: handleEventAssistNavigate,
        ...(eventAssistOpenRequest ? { eventAssistOpenRequest } : {}),
      },
      environment: { pluginContext: resolvedPluginContext },
    }),
    [
      eventAssistOpenRequest,
      handleEventAssistNavigate,
      inspectorActiveFile,
      inspectorProps?.contract,
      inspectorProps?.onPatchChildren,
      inspectorProps?.onPatchColumns,
      inspectorProps?.onPatchEventMeta,
      inspectorProps?.onPatchEvents,
      inspectorProps?.onPatchLogic,
      inspectorProps?.onPatchProps,
      inspectorProps?.onPatchStyle,
      inspectorProps?.selectedNode,
      onCanvasSelectNode,
      pageDebugLockActive,
      resolvedPluginContext,
      selectedNodeTreeId,
    ],
  );
  const hasVisibleInspectorTabs = React.useMemo(
    () => getAvailableInspectorTabs(resolvedInspectorTabs, inspectorAvailabilityContext).length > 0,
    [inspectorAvailabilityContext, inspectorTabAvailabilityVersion, resolvedInspectorTabs],
  );
  const auxiliaryReservedWidth =
    (shouldRenderFileContextPanel ? fileContextPanelSize : 0) +
    (effectiveShowInspector && hasVisibleInspectorTabs ? inspectorSize : 0);
  const dockedAuxiliaryPanelSize = useDockedAuxiliaryPanelSize({
    container: auxiliaryPanelContainerRef,
    preferredWidth: auxiliaryPanelSize,
    reservedWidth: auxiliaryReservedWidth,
  });
  const handleAuxiliaryDockResizeStart = React.useCallback(
    (event: React.MouseEvent) => {
      if (!activeAuxiliaryPanel) return;
      auxiliaryDockResizeCleanupRef.current?.();
      const panelId = activeAuxiliaryPanel.id;
      markAuxiliaryPanelInteraction(panelId);
      const resolveSize = (width: number) => {
        const container = auxiliaryPanelContainerRef.current;
        const containerWidth = container?.getBoundingClientRect().width || container?.clientWidth;
        return resolveDockedAuxiliaryPanelSize(
          width,
          containerWidth || null,
          auxiliaryReservedWidth,
        );
      };
      const initial = resolveSize(auxiliaryPanelSize);
      const cleanup = startDocumentResize({
        event,
        direction: 'horizontal',
        reverse: true,
        startSize: initial.size,
        minSize: initial.minSize,
        maxSize: initial.maxSize,
        onResize: (width) => setAuxiliaryPanelSize(resolveSize(width).size),
        onResizeEnd: (width) => {
          const dockedWidth = resolveSize(width).size;
          setAuxiliaryPanelSize(dockedWidth);
          updateAuxiliaryPanelLayout(panelId, (layout) => ({ ...layout, dockedWidth }));
          if (auxiliaryDockResizeCleanupRef.current === cleanup) {
            auxiliaryDockResizeCleanupRef.current = null;
          }
        },
      });
      auxiliaryDockResizeCleanupRef.current = cleanup;
    },
    [
      activeAuxiliaryPanel,
      auxiliaryPanelSize,
      auxiliaryReservedWidth,
      markAuxiliaryPanelInteraction,
      setAuxiliaryPanelSize,
      updateAuxiliaryPanelLayout,
    ],
  );
  const visibleDockedAuxiliaryPanel =
    showAssistantPanel &&
    activeAuxiliaryPanel &&
    !(activeAuxiliaryPanel.floatable && activeAuxiliaryPanelLayout?.mode === 'floating');
  const titleBarSwitcherVariant: TitleBarSwitcherVariant = isAdminWorkbenchMode
    ? 'tenant'
    : 'project';

  const shell = (
    <div
      ref={rootRef}
      className="h-screen w-screen flex flex-col bg-bg-canvas text-text-primary overflow-hidden font-inter"
    >
      <TitleBar
        applicationActions={isAdminWorkbenchMode ? undefined : applicationActions}
        theme={theme}
        onToggleTheme={toggleTheme}
        locale={currentLocale}
        onChangeLocale={handleChangeLocale}
        showSidebar={effectiveShowSidebar}
        onToggleSidebar={() => {
          setCurrentSidebarVisible(!effectiveShowSidebar);
          setIsMaximized(false);
        }}
        showFileContextPanel={shouldRenderFileContextPanel}
        canToggleFileContextPanel={effectiveCanToggleFileContextPanel}
        onToggleFileContextPanel={() => {
          if (!effectiveCanToggleFileContextPanel) {
            return;
          }
          setShowFileContextPanel(!showFileContextPanel);
          setIsMaximized(false);
        }}
        showInspector={effectiveShowInspector}
        canToggleInspector={canUseDesignerPanels}
        onToggleInspector={() => {
          if (!canUseDesignerPanels) {
            return;
          }
          setShowInspector(!showInspector);
          setIsMaximized(false);
        }}
        showConsole={effectiveShowConsole}
        canToggleConsole={canToggleConsole}
        onToggleConsole={() => {
          if (!canToggleConsole) {
            return;
          }
          setConsoleVisible(!effectiveShowConsole);
          setIsMaximized(false);
        }}
        assistantPanelButtons={assistantPanelButtons}
        showAssistantPanel={showAssistantPanel}
        activeAuxiliaryPanelId={activeAuxiliaryPanelId}
        onToggleAssistantPanel={handleToggleAssistantPanel}
        isMaximized={isMaximized}
        onToggleMaximize={toggleMaximize}
        onOpenCommandPalette={() => setShowCommandPalette(true)}
        onOpenSearch={
          !isAdminWorkbenchMode && onSearchOpenFile
            ? () => {
                setShowSearch(true);
              }
            : undefined
        }
        showContextInfo={!isAdminWorkbenchMode}
        showWorkbenchControls={!isAdminWorkbenchMode}
        title={title}
        subtitle={subtitle}
        tenantName={tenantName}
        onOpenTenantWorkbench={isAdminWorkbenchMode ? undefined : onOpenTenantWorkbench}
        topUnit={topUnit}
        switcherVariant={titleBarSwitcherVariant}
        tenantOptions={tenantOptions}
        selectedTopUnit={selectedTopUnit}
        onSelectTenant={onSelectTenant}
        userAvatarUrl={userAvatarUrl}
        userName={userName}
        userTenantRoleName={userTenantRoleName}
        onLogout={onLogout}
        onOpenProjectManager={onOpenProjectManager}
        onOpenProjectDropdown={onOpenProjectDropdown}
        projectList={projectList}
        tenantApplications={tenantApplications}
        activeProjectId={activeProjectId}
        onSwitchProject={onSwitchProject}
        documentsUrl={
          documentsUrl ??
          (isAdminWorkbenchMode
            ? `${import.meta.env.BASE_URL}documents/`
            : activeProjectId
              ? `${import.meta.env.BASE_URL}helpdoc?${new URLSearchParams({ id: activeProjectId })}`
              : undefined)
        }
        onOpenDocuments={isAdminWorkbenchMode ? undefined : onOpenDocuments}
        onOpenUserSettings={isAdminWorkbenchMode ? handleOpenUserSettings : undefined}
        onOpenSwaggerDocs={isAdminWorkbenchMode ? undefined : onOpenSwaggerDocs}
      />

      {/* Main Container */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div
          data-shenbi-shortcut-area="activity-bar"
          onContextMenu={(event) => openContextMenu('activity-bar', event)}
        >
          <ActivityBar
            {...activityBarProps}
            items={resolvedActivityItems}
            modeId={activeWorkbenchModeId}
            activeItemId={activeActivityItemId}
            onSelectItem={handleActivitySelectItem}
            orderOverride={activityBarProps?.orderOverride ?? activityBarOrder}
            onOrderChange={handleActivityBarOrderChange}
          />
        </div>

        {effectiveShowSidebar || allPrimaryPanels.some((panel) => panel.keepAlive) ? (
          <div
            hidden={!effectiveShowSidebar}
            style={{ width: sidebarSize, display: effectiveShowSidebar ? undefined : 'none' }}
            className="relative shrink-0 flex flex-col h-full min-h-0 overflow-visible"
            data-shenbi-shortcut-area="sidebar"
            onContextMenu={(event) => openContextMenu('sidebar', event)}
          >
            <PanelSidecarProvider resize={panelSidecarResize}>
              <div
                className={`flex-1 min-h-0 bg-bg-sidebar border-r border-border-ide flex flex-col ${activePrimaryPanel?.allowOverflow ? 'overflow-visible' : 'overflow-hidden'}`}
              >
                {activePrimaryPanel && activePrimaryPanel.id !== 'files' ? (
                  <div className="h-9 shrink-0 flex items-center px-3 border-b border-border-ide bg-bg-panel text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
                    {activePrimaryPanel.label}
                  </div>
                ) : null}
                <div
                  className={`flex-1 min-h-0 ${activePrimaryPanel?.allowOverflow ? 'overflow-visible' : 'overflow-hidden'}`}
                >
                  <PrimaryPanelHost
                    key={workspaceId}
                    panels={allPrimaryPanels}
                    activePanelId={effectiveShowSidebar ? activePrimaryPanel?.id : undefined}
                    context={panelRenderContext}
                  />
                </div>
              </div>
              <div
                className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary z-20 transition-colors"
                onMouseDown={(e) => startSidebarResize(e, 'horizontal', false)}
              />
            </PanelSidecarProvider>
          </div>
        ) : null}

        <div className="flex-1 min-h-0 flex flex-col overflow-hidden min-w-0">
          <EditorTabs
            label={schemaName ?? undefined}
            tabs={tabs}
            activeTabId={activeTabId}
            savingFileIds={savingFileIds}
            remoteConflictFileIds={remoteConflictFileIds}
            problemCountByFileId={problemCountByFileId}
            onActivateTab={handleActivateEditorTab}
            onCloseTab={onCloseTab}
            onCloseOtherTabs={onCloseOtherTabs}
            onCloseRightTabs={onCloseRightTabs}
            onCloseAllTabs={onCloseAllTabs}
            onCloseSavedTabs={onCloseSavedTabs}
            onMoveTab={onMoveTab}
            onPinTab={onPinTab}
            workbenchIconByViewId={workbenchIconByViewId}
            workbenchLabelByViewId={workbenchLabelByViewId}
          />
          {shouldShowWorkbenchToolbar ? (
            <WorkbenchToolbar
              extra={toolbarExtra}
              menus={isWorkflowInstanceWorkbench ? [] : allMenus}
              breadcrumbItems={isWorkflowInstanceWorkbench ? [] : (breadcrumbItems ?? [])}
              onBreadcrumbSelect={isWorkflowInstanceWorkbench ? undefined : onBreadcrumbSelect}
              onBreadcrumbHover={isWorkflowInstanceWorkbench ? undefined : onBreadcrumbHover}
              onRunMenuCommand={(commandId) => {
                void runCommand(commandId);
              }}
              {...(activeJsonViewerData ? { onShowCode: () => setShowJsonViewer(true) } : {})}
              onExportImage={handleExportActiveCanvasImage}
              canExportImage={canExportActiveCanvasImage && Boolean(canvasRuntime?.exportImage)}
              canOpenRuntimePage={Boolean(
                !fileUnavailable &&
                isRuntimePreviewableDocType(activeFileTab?.docType) &&
                onOpenRuntimePage,
              )}
              showRuntimePageButton={
                showRuntimePageButton && isRuntimePreviewableDocType(activeFileTab?.docType)
              }
              onOpenRuntimePage={() => {
                if (activeFileTab && isRuntimePreviewableDocType(activeFileTab.docType)) {
                  onOpenRuntimePage?.(activeFileTab);
                }
              }}
            />
          ) : null}
          {remoteChangeConflict ? (
            <div
              role="alert"
              className="flex shrink-0 items-center gap-3 border-b border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[12px] text-text-primary"
            >
              <span className="min-w-0 flex-1 truncate">{remoteChangeConflict.message}</span>
              <button
                type="button"
                className="text-amber-500 hover:underline"
                onClick={remoteChangeConflict.onCompare}
              >
                {t('hostMessages.compare')}
              </button>
              <button
                type="button"
                className="text-amber-500 hover:underline"
                onClick={remoteChangeConflict.onKeepLocal}
              >
                {t('hostMessages.keepLocal')}
              </button>
              <button
                type="button"
                className="text-red-500 hover:underline"
                onClick={remoteChangeConflict.onAcceptRemote}
              >
                {t('hostMessages.acceptRemote')}
              </button>
            </div>
          ) : null}

          <div
            ref={auxiliaryPanelContainerRef}
            data-shenbi-main-container="true"
            className="relative flex-1 min-h-0 min-w-0 flex overflow-hidden"
          >
            {shouldRenderFileContextPanel ? (
              <div
                style={{ width: fileContextPanelSize }}
                className="relative shrink-0 flex flex-col h-full min-h-0 overflow-visible"
                data-shenbi-shortcut-area="sidebar"
                onContextMenu={(event) => openContextMenu('sidebar', event)}
              >
                <Sidebar
                  {...sidebarProps}
                  {...(sidebarProps?.onInsertComponent
                    ? { onInsertComponent: handleInsertComponentWithUsage }
                    : {})}
                  {...(sidebarProps?.onInsertComponentPreset
                    ? { onInsertComponentPreset: handleInsertComponentPresetWithUsage }
                    : {})}
                  tabs={fileContextTabs}
                  activeTabId={activeFileContextTabId}
                  onChangeActiveTab={setActiveFileContextTabId}
                  {...(activeFileTab
                    ? {
                        activeFile: {
                          id: activeFileTab.fileId,
                          name: activeFileTab.fileName,
                          type: activeFileTab.docType,
                        },
                      }
                    : {})}
                  {...(pageDebugLockActive
                    ? {}
                    : { onStartDragComponent: handleSidebarStartDragComponentWithUsage })}
                  {...(pageDebugLockActive
                    ? {}
                    : { onEndDragComponent: handleSidebarEndDragComponent })}
                  pluginContext={resolvedPluginContext}
                  sidecarResize={panelSidecarResize}
                  {...(pagePanelOpenMethodRequest ? { pagePanelOpenMethodRequest } : {})}
                />
                <div
                  className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary z-20 transition-colors"
                  onMouseDown={(e) => startFileContextPanelResize(e, 'horizontal', false)}
                />
              </div>
            ) : null}
            {/* Editor/Canvas Area Container */}
            <div
              className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden relative bg-bg-canvas"
              style={{
                minWidth: visibleDockedAuxiliaryPanel
                  ? dockedAuxiliaryPanelSize.canvasMinWidth
                  : 320,
              }}
            >
              <WorkbenchViewHost
                key={JSON.stringify([
                  workspaceId,
                  pluginContext?.backend?.applicationId,
                  pluginContext?.backend?.topUnit,
                  pluginContext?.backend?.userCode,
                ])}
                views={workbenchViews}
                tabs={tabs ?? []}
                activeTabId={activeWorkbenchTab?.fileId}
                context={resolvedPluginContext}
                onContentChange={handleWorkbenchContentChange}
                onCanvasRuntimeReady={handleActiveCanvasRuntimeReady}
                requestInspectorTab={handleRequestInspectorTab}
              />
              {fileUnavailable && activeFileTab ? (
                <div
                  className="flex flex-1 min-h-0 flex-col items-center justify-center gap-3 p-6 text-text-secondary"
                  role="status"
                  aria-live="polite"
                  aria-busy={activeFileTab.loadState === 'loading'}
                  data-testid="file-load-state"
                >
                  {activeFileTab.loadState === 'loading' ? (
                    <Loader2 size={22} className="animate-spin text-primary" />
                  ) : (
                    <CircleAlert size={22} />
                  )}
                  <span className="max-w-full truncate text-sm">{activeFileTab.fileName}</span>
                  <span className="max-w-full break-words text-xs">
                    {activeFileTab.loadState === 'loading'
                      ? t('hostMessages.fileLoading')
                      : activeFileTab.loadError || t('hostMessages.fileLoadFailed')}
                  </span>
                  {activeFileTab.loadState === 'error' ? (
                    <Button
                      size="small"
                      icon={<RotateCw size={14} />}
                      onClick={() => {
                        void Promise.resolve(
                          resolvedPluginContext.commands?.execute('tab.open', {
                            fileId: activeFileTab.fileId,
                          }),
                        ).catch(() => undefined);
                      }}
                    >
                      {t('hostMessages.retry')}
                    </Button>
                  ) : null}
                </div>
              ) : !hasOpenEditorTab && isTabWorkspace ? (
                <EmptyWorkspaceState />
              ) : activeWorkbenchView ? null : activeFileTab?.docType === 'requirement' ||
                activeFileTab?.docType === 'plan' ? (
                <MarkdownDocumentEditor
                  key={activeFileTab.fileId}
                  documentId={activeFileTab.fileId}
                  viewPreferences={markdownViewPreferences}
                  fileName={activeFileTab.fileName}
                  content={canvasRendererContent}
                  document={canvasDocContext.context}
                  isDirty={activeFileTab.isDirty}
                  isGenerating={activeFileTab.isGenerating}
                  readOnlyReason={activeFileTab.readOnlyReason}
                />
              ) : activeFileTab?.docType === 'ontoCandidate' ? (
                <JsonDocumentEditor
                  key={activeFileTab.fileId}
                  content={canvasRendererContent}
                  document={canvasDocContext.context}
                  readOnlyReason={activeFileTab.readOnlyReason}
                />
              ) : activeCanvasRenderer ? (
                <div className="flex-1 flex flex-col overflow-hidden">
                  <CanvasRendererErrorBoundary resetKey={activeFileTab?.fileId}>
                    {activeCanvasRenderer.render({
                      file: canvasRendererFile,
                      ...(canvasRendererContent ? { content: canvasRendererContent } : {}),
                      ...(rendererContentAcknowledgement
                        ? { contentAcknowledgement: rendererContentAcknowledgement }
                        : {}),
                      ...(resolvedPluginContext.filesystem
                        ? { filesystem: resolvedPluginContext.filesystem }
                        : {}),
                      surface: canvasRendererSurface,
                      environment: canvasRendererEnvironment,
                      canvasHost,
                      document: canvasDocContext.context,
                    })}
                  </CanvasRendererErrorBoundary>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center text-text-secondary">
                  <span>{i18n.t('shellChrome.shell.unsupportedEditor', { ns: 'editorUi' })}</span>
                </div>
              )}
              {showComponentQuickInsert && canOpenComponentQuickInsert ? (
                <div className="absolute inset-0 z-[70] flex items-center justify-center pointer-events-none">
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-auto"
                    onMouseDown={() => setShowComponentQuickInsert(false)}
                  />
                  <div
                    className="relative pointer-events-auto"
                    onMouseDown={(event) => event.stopPropagation()}
                  >
                    <ComponentQuickInsertPanel
                      contracts={sidebarProps?.contracts}
                      pageSchema={activePageSchema}
                      pluginContext={resolvedPluginContext}
                      onInsert={
                        sidebarProps?.onInsertComponent
                          ? handleQuickInsertComponentWithUsage
                          : undefined
                      }
                      onInsertPreset={
                        sidebarProps?.onInsertComponentPreset
                          ? handleInsertComponentPresetWithUsage
                          : undefined
                      }
                      onClose={() => setShowComponentQuickInsert(false)}
                    />
                  </div>
                </div>
              ) : null}
              <CommandPalette
                commands={commandPaletteCommands}
                recentCommandIds={recentCommandIdsRef.current}
                open={showCommandPalette}
                onClose={() => setShowCommandPalette(false)}
                onRunCommand={(commandId) => {
                  void runCommand(commandId);
                }}
              />
              {onSearchOpenFile ? (
                <WorkspaceSearchPalette
                  tree={searchFiles ?? EMPTY_SEARCH_TREE}
                  open={showSearch}
                  onClose={() => setShowSearch(false)}
                  onOpenFile={onSearchOpenFile}
                  searchText={searchText}
                  scopeId={workspaceId}
                />
              ) : null}
              <ContextMenuOverlay
                items={activeContextMenuItems}
                open={contextMenuState.open}
                position={contextMenuState.position}
                onClose={() => setContextMenuState((current) => ({ ...current, open: false }))}
                onRunCommand={(commandId) => {
                  void runCommand(commandId);
                }}
              />

              {effectiveShowConsole && (
                <div
                  style={{ height: consoleSize }}
                  className="relative shrink-0 flex flex-col w-full"
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-1 -mt-[2px] cursor-row-resize hover:bg-primary z-20 transition-colors"
                    role="separator"
                    aria-label={t('hostMessages.resizeBottomPanel')}
                    aria-orientation="horizontal"
                    aria-valuemin={100}
                    aria-valuemax={800}
                    aria-valuenow={consoleSize}
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                      event.preventDefault();
                      setConsoleSize(
                        Math.max(
                          100,
                          Math.min(800, consoleSize + (event.key === 'ArrowUp' ? 24 : -24)),
                        ),
                      );
                    }}
                    onMouseDown={(e) => startConsoleResize(e, 'vertical', true)}
                  />
                  <Console
                    onLocateDiagnostic={handleLocateDiagnostic}
                    tabs={bottomPanel.tabs}
                    panelContext={bottomPanelContext}
                    selectedTab={bottomPanel.activeTab}
                    onSelectTab={bottomPanel.select}
                    maximized={bottomPanel.maximized}
                    onMaximizedChange={bottomPanel.setMaximized}
                    onClose={() => setShowConsole(false)}
                    resourceCommandExecutor={resourceCommandExecutor}
                    {...(jobController ? { jobController } : {})}
                    debugFocusTick={debugFocusTick}
                    problemFocusTick={problemFocusTick}
                    {...(activeFileTab
                      ? {
                          activeFile: {
                            fileId: activeFileTab.fileId,
                            docType: activeFileTab.docType,
                            fileName: activeFileTab.fileName,
                            ...(activeApiTaskType ? { taskType: activeApiTaskType } : {}),
                          },
                        }
                      : {})}
                  />
                </div>
              )}
            </div>

            {effectiveShowInspector && hasVisibleInspectorTabs && (
              <div
                style={{ width: inspectorSize }}
                className="relative shrink-0 flex flex-col h-full"
                data-shenbi-shortcut-area="inspector"
                onContextMenu={(event) => openContextMenu('inspector', event)}
              >
                <div
                  className="absolute left-0 top-0 bottom-0 w-1 -ml-[2px] cursor-col-resize hover:bg-primary z-20 transition-colors"
                  onMouseDown={(e) => startInspectorResize(e, 'horizontal', true)}
                />
                <Inspector
                  {...inspectorProps}
                  {...(inspectorActiveFile ? { activeFile: inspectorActiveFile } : {})}
                  tabs={inspectorTabs}
                  pluginContext={resolvedPluginContext}
                  {...(selectedNodeTreeId ? { selectedNodeTreeId } : {})}
                  {...(!pageDebugLockActive && onCanvasSelectNode
                    ? { onSelectNode: onCanvasSelectNode }
                    : {})}
                  onEventAssistNavigate={handleEventAssistNavigate}
                  onActiveTabChange={setActiveInspectorTabId}
                  {...(inspectorActiveTabRequest
                    ? { activeTabRequest: inspectorActiveTabRequest }
                    : {})}
                  {...(eventAssistOpenRequest ? { eventAssistOpenRequest } : {})}
                />
              </div>
            )}

            {mountedAuxiliaryPanels.map((panel) => {
              const isActive = panel.id === activeAuxiliaryPanel?.id;
              const panelLayout = auxiliaryPanelLayouts[panel.id];
              const panelDockedWidth = isActive
                ? dockedAuxiliaryPanelSize.size
                : (panelLayout?.dockedWidth ?? panel.defaultWidth ?? 300);
              const panelFloating = Boolean(panel.floatable && panelLayout?.mode === 'floating');
              const panelFloatingBounds = isActive
                ? activeAuxiliaryPanelFloatingBounds
                : (panelLayout?.floatingBounds ??
                  createDefaultAuxiliaryPanelLayout(
                    panelDockedWidth,
                    auxiliaryPanelContainerRef.current,
                  ).floatingBounds);
              return (
                <FloatingAuxiliaryPanelFrame
                  key={panel.id}
                  containerRef={auxiliaryPanelContainerRef}
                  dockedWidth={panelDockedWidth}
                  floatable={panel.floatable === true}
                  floating={panelFloating}
                  floatingBounds={panelFloatingBounds}
                  visible={showAssistantPanel && isActive}
                  label={panel.label}
                  popOutLabel={t('titleBar.popOutAuxiliaryPanel', {
                    label: panel.label,
                  })}
                  restoreDockLabel={t('titleBar.restoreAuxiliaryPanel', {
                    label: panel.label,
                  })}
                  onDockedResizeStart={handleAuxiliaryDockResizeStart}
                  onFloatingBoundsCommit={(bounds) => {
                    markAuxiliaryPanelInteraction(panel.id);
                    updateAuxiliaryPanelLayout(panel.id, (layout) => ({
                      ...layout,
                      floatingBounds: bounds,
                    }));
                  }}
                  onToggleFloating={handleToggleAuxiliaryPanelFloating}
                >
                  {(headerActionsContainer) =>
                    panel.render(resolvedPluginContext, { headerActionsContainer })
                  }
                </FloatingAuxiliaryPanelFrame>
              );
            })}
          </div>
        </div>
      </div>

      <StatusBar />

      {/* Schema JSON Viewer */}
      <SchemaJsonViewer
        open={showJsonViewer}
        onClose={() => {
          setShowJsonViewer(false);
          setValidationJsonTarget(undefined);
        }}
        targetPath={validationJsonTarget}
        schema={activeJsonViewerData as any}
        selectedNode={
          validationJsonTarget === undefined && isPageSchemaDocType(activeFileTab?.docType)
            ? (resolvedPluginContext.selection?.getSelectedNode?.() as any)
            : undefined
        }
        onSave={(newJson) => {
          if (!isPageSchemaDocType(activeFileTab?.docType)) {
            canvasDocDispatchRef.current.replaceWorkingDocument(newJson);
            setShowJsonViewer(false);
            return;
          }
          if (validationJsonTarget !== undefined) {
            resolvedPluginContext.document?.replaceSchema?.(newJson);
            setShowJsonViewer(false);
            return;
          }
          const doc = resolvedPluginContext.document;
          const currentSchema = doc?.getSchema?.() as any;
          if (!currentSchema) return;

          const selectedNode = resolvedPluginContext.selection?.getSelectedNode?.();
          const isRootNode =
            !selectedNode ||
            currentSchema.body?.id === selectedNode.id ||
            selectedNode.id === 'root-container';

          if (isRootNode) {
            doc?.replaceSchema?.(newJson);
          } else {
            // Find and replace inside the schema tree
            const newSchema = JSON.parse(JSON.stringify(currentSchema));
            const traverse = (obj: any): boolean => {
              if (Array.isArray(obj)) {
                for (let i = 0; i < obj.length; i++) {
                  if (obj[i] && typeof obj[i] === 'object' && obj[i].id === selectedNode.id) {
                    obj[i] = newJson;
                    return true;
                  }
                  if (traverse(obj[i])) return true;
                }
              } else if (obj && typeof obj === 'object') {
                for (const key of Object.keys(obj)) {
                  const val = obj[key];
                  if (val && typeof val === 'object' && val.id === selectedNode.id) {
                    obj[key] = newJson;
                    return true;
                  }
                  if (traverse(val)) return true;
                }
              }
              return false;
            };
            traverse(newSchema);
            doc?.replaceSchema?.(newSchema);
          }
          setShowJsonViewer(false);
          resolvedPluginContext.notifications?.success?.(t('hostMessages.pageUpdated'));
        }}
        editable={isPageSchemaDocType(activeFileTab?.docType) || validationJsonTarget !== undefined}
        schemaName={activeFileTab?.fileName}
      />
    </div>
  );
  return shell;
}
