import type React from 'react';
import type { McpActivityFocusTarget } from '@shenbi/locode-mcp-activity';
import type { ComponentContract, ContextValueSchema, PageSchema, SchemaNode } from '@shenbi/schema';
import type { PluginContext, PluginFileSystemService } from './context';

export interface OrderedContribution {
  id: string;
  order?: number;
}

export type EditorDiagnosticLevel = 'error' | 'warning' | 'info';

export interface EditorDiagnosticFileContext {
  id: string;
  type: string;
  name?: string | undefined;
  path?: string | undefined;
}

export interface EditorDiagnosticChain {
  reference: string;
  scope: string;
  page: string;
}

export interface EditorDiagnosticAnchor {
  fileId?: string | undefined;
  methodKey?: string | undefined;
  actionPath?: string | undefined;
  fieldKey?: string | undefined;
  nodeId?: string | undefined;
}

export interface EditorDiagnosticTypeContext {
  expected?: ContextValueSchema | undefined;
  actual?: ContextValueSchema | undefined;
  sourceFileId?: string | undefined;
  sourcePath?: string | undefined;
}

export interface EditorDiagnosticFix {
  id: string;
  title: string;
  kind?: 'replace' | 'patch' | 'delete' | 'custom' | undefined;
  payload?: unknown;
}

export interface EditorDiagnostic {
  id: string;
  level: EditorDiagnosticLevel;
  code: string;
  message: string;
  file: EditorDiagnosticFileContext;
  schemaPath?: string | undefined;
  anchors?: EditorDiagnosticAnchor | undefined;
  typeContext?: EditorDiagnosticTypeContext | undefined;
  fixes?: EditorDiagnosticFix[] | undefined;
  chain: EditorDiagnosticChain;
}

export function mergeContributions<T extends OrderedContribution>(
  builtin: readonly T[],
  extensions?: readonly T[],
): T[] {
  const merged = new Map<string, T>();
  for (const item of builtin) {
    merged.set(item.id, item);
  }
  for (const item of extensions ?? []) {
    merged.set(item.id, item);
  }
  return [...merged.values()].sort((left, right) => (left.order ?? 0) - (right.order ?? 0));
}

export type ActivityBarSection = 'main' | 'bottom';

export type WorkbenchModeId = string;

export type ActivityBarTarget =
  | { type: 'panel'; panelId: string }
  | { type: 'action' }
  | { type: 'tab'; tabId: string }
  | { type: 'workbenchView'; viewId: string }
  | {
      type: 'workbenchMode';
      modeId: WorkbenchModeId;
      panelId?: string;
      viewId?: string;
      label?: string;
      params?: Record<string, unknown>;
    };

export interface ActivityBarItemIconProps {
  size?: number;
  strokeWidth?: number;
  className?: string;
}

export interface ActivityBarItemContribution extends OrderedContribution {
  label: string;
  icon: React.ComponentType<ActivityBarItemIconProps>;
  /** Hide the visual activity-bar button while keeping the contribution addressable. */
  hidden?: boolean;
  active?: boolean;
  modeId?: WorkbenchModeId;
  section?: ActivityBarSection;
  target?: ActivityBarTarget;
  relatedViewIds?: string[] | undefined;
  relatedFileTypes?: string[] | undefined;
  closeAuxiliaryOnSelect?: boolean;
  onClick?: () => void;
}

export interface SchemaTreeNode {
  id: string;
  type: string;
  name?: string;
  children?: SchemaTreeNode[];
  isHidden?: boolean;
}

export interface FileContributionContext {
  id?: string | undefined;
  name?: string | undefined;
  type?: string | undefined;
  path?: string | undefined;
  isWorkbench?: boolean | undefined;
  /** Whether the open file currently has local working changes. */
  isDirty?: boolean | undefined;
}

interface PluginEnvironmentContext {
  pluginContext?: PluginContext;
}

interface SidebarTabSelectionContext {
  treeNodes?: SchemaTreeNode[];
  /** Unscoped tree nodes for the entire page (always shows all body + dialogs). */
  fullTreeNodes?: SchemaTreeNode[];
  selectedNodeId?: string | undefined;
  onSelectNode?: ((nodeId: string) => void) | undefined;
  /** Drill into a Drawer/Modal subview for scoped editing. */
  onEnterSubview?: ((treeId: string) => void) | undefined;
}

interface SidebarTabCommandsContext {
  onInsertComponent?: ((componentType: string) => void) | undefined;
  onStartDragComponent?:
    | ((componentType: string, request?: CanvasRendererSidebarPointerDragRequest) => void)
    | undefined;
  onEndDragComponent?: (() => void) | undefined;
  pagePanelOpenMethodRequest?: PagePanelOpenMethodRequest | undefined;
}

interface SidebarTabEnvironmentContext extends PluginEnvironmentContext {
  contracts?: ComponentContract[];
}

export interface SidebarTabDocumentContext {
  schema?: PageSchema | undefined;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
}

export interface SidebarTabWorkspaceContext {
  dirtyFileIds?: Set<string> | undefined;
  savingFileIds?: Set<string> | undefined;
}

export interface SidebarTabRenderContext {
  file?: FileContributionContext;
  document?: SidebarTabDocumentContext;
  workspace?: SidebarTabWorkspaceContext | undefined;
  selection: SidebarTabSelectionContext;
  commands: SidebarTabCommandsContext;
  environment: SidebarTabEnvironmentContext;
}

interface LabeledRenderContribution<TContext> extends OrderedContribution {
  label: string;
  icon?: React.ComponentType<ActivityBarItemIconProps>;
  modeId?: WorkbenchModeId;
  allowOverflow?: boolean;
  disabled?: boolean | ((context: TContext) => boolean);
  disabledReason?: string | ((context: TContext) => string | undefined);
  badgeCount?: (context: TContext) => number | undefined;
  render: (context: TContext) => React.ReactNode;
}

export type SidebarTabContribution = LabeledRenderContribution<SidebarTabRenderContext>;

export interface PrimaryPanelContribution extends LabeledRenderContribution<SidebarTabRenderContext> {
  /** Keep the panel mounted after its first activation, including while the sidebar is hidden. */
  keepAlive?: boolean;
}

export interface FileContextPanelContribution extends LabeledRenderContribution<SidebarTabRenderContext> {
  fileTypes?: string[];
  defaultActive?: boolean;
}

interface InspectorTabSelectionContext {
  selectedNode?: SchemaNode;
  contract?: ComponentContract;
  selectedNodeTreeId?: string | undefined;
  /** Select a schema node from an inspector-owned navigation action. */
  onSelectNode?: ((nodeId: string) => void) | undefined;
}

interface InspectorTabEditingContext {
  onPatchProps?: ((patch: Record<string, unknown>) => void) | undefined;
  onPatchChildren?: ((children: unknown) => void) | undefined;
  onPatchColumns?: ((columns: unknown[]) => void) | undefined;
  onPatchStyle?: ((patch: Record<string, unknown>) => void) | undefined;
  onPatchEvents?: ((patch: Record<string, unknown>) => void) | undefined;
  onPatchEventMeta?: ((patch: Record<string, unknown>) => void) | undefined;
  onPatchLogic?: ((patch: Record<string, unknown>) => void) | undefined;
}

export type EventAssistNavigateTarget =
  | { type: 'subview'; treeId: string }
  | { type: 'method'; name: string };

export interface EventAssistOpenRequest {
  eventName: string;
  requestId: number;
}

export interface PagePanelOpenMethodRequest {
  name: string;
  requestId: number;
}

interface InspectorTabCommandsContext {
  onEventAssistNavigate?: ((target: EventAssistNavigateTarget) => void) | undefined;
  eventAssistOpenRequest?: EventAssistOpenRequest | undefined;
}

export interface InspectorTabRenderContext {
  file?: FileContributionContext;
  document?: SidebarTabDocumentContext;
  selection: InspectorTabSelectionContext;
  editing: InspectorTabEditingContext;
  commands?: InspectorTabCommandsContext | undefined;
  environment?: PluginEnvironmentContext | undefined;
}

export interface InspectorTabContribution extends LabeledRenderContribution<InspectorTabRenderContext> {
  fileTypes?: string[];
  shouldRender?: ((context: InspectorTabRenderContext) => boolean) | undefined;
  subscribe?: ((listener: () => void) => () => void) | undefined;
}

/** Contextual content in the host's shared bottom panel. The renderer owns document state. */
export interface BottomPanelTabRenderContext {
  file?: FileContributionContext;
  environment?: PluginEnvironmentContext;
  /** Current file diagnostics already presented by the host; reading them never triggers validation. */
  diagnostics?: readonly EditorDiagnostic[];
}

export interface BottomPanelTabContribution extends LabeledRenderContribution<BottomPanelTabRenderContext> {
  /** Concise live status shown beside the stable tab label. */
  statusText?: (context: BottomPanelTabRenderContext) => string | undefined;
  fileTypes?: string[];
  shouldRender?: (context: BottomPanelTabRenderContext) => boolean;
  subscribe?: (listener: () => void) => () => void;
  /** Finish a pending cell/input edit before hiding, switching tabs or changing files. */
  onDeactivate?: (context: BottomPanelTabRenderContext) => void;
}

export interface AuxiliaryPanelRenderContext {
  /** Stable host-owned title bar target; null when this panel has no visible title bar. */
  headerActionsContainer: HTMLElement | null;
}

export interface AuxiliaryPanelContribution extends OrderedContribution {
  label: string;
  defaultOpen?: boolean;
  defaultWidth?: number;
  /** Allow the host to present this panel as a movable, resizable in-app window. */
  floatable?: boolean;
  titleBarButton?: {
    icon: React.ComponentType<ActivityBarItemIconProps>;
    activeColorClassName?: string;
    inactiveColorClassName?: string;
    activeStyle?: React.CSSProperties;
    inactiveStyle?: React.CSSProperties;
    title?: string;
  };
  render: (context: PluginContext, panelContext?: AuxiliaryPanelRenderContext) => React.ReactNode;
}

export interface WorkbenchViewRenderContext {
  fileId: string;
  fileName: string;
  viewId: string;
  instanceId?: string | undefined;
  params?: Record<string, unknown> | undefined;
  document?: WorkbenchViewDocumentContext | undefined;
  onCanvasRuntimeReady?: ((runtime: CanvasRendererHostRuntime | null) => void) | undefined;
  requestInspectorTab?: ((tabId: string, options?: InspectorTabRequestOptions) => void) | undefined;
}

export interface WorkbenchViewDocumentContext {
  updateContent: (content: Record<string, unknown>) => void;
}

export interface InspectorTabRequestOptions {
  onlyIfActiveTabId?: string | undefined;
}

export interface WorkbenchViewContribution extends OrderedContribution {
  label: string;
  /** Fixed platform tabs may display the live view label without changing stored tab names. */
  useViewLabelForTab?: boolean;
  /** Project a platform tab label from its existing context without changing stored user titles. */
  getTabLabel?: (tab: WorkbenchViewRenderContext) => string;
  icon?: React.ComponentType<ActivityBarItemIconProps>;
  modeId?: WorkbenchModeId;
  /**
   * Workbench views are management-style pages by default and do not show the global toolbar.
   * Opt in only for views that need the same save/run/import/export controls as editor files.
   */
  showWorkbenchToolbar?: boolean;
  /** Disable the shared console, or close it whenever this view is entered/opened. */
  consolePolicy?: 'disabled' | 'close-on-enter';
  render: (context: PluginContext, tab: WorkbenchViewRenderContext) => React.ReactNode;
}

export type CanvasRendererRevealTarget = McpActivityFocusTarget;

export type CanvasRendererRevealResult = 'revealed' | 'not-found' | 'unsupported';

/** Internal host command used to deliver a reveal request after a resource tab has opened. */
export const CANVAS_REVEAL_TARGET_COMMAND_ID = 'canvas.revealTarget';

export interface CanvasRendererRevealRequest {
  fileId: string;
  target: CanvasRendererRevealTarget;
}

export interface CanvasRendererHostRuntime {
  zoomIn?: (() => void) | undefined;
  zoomOut?: (() => void) | undefined;
  resetZoom?: (() => void) | undefined;
  fitCanvas?: (() => void) | undefined;
  focusSelection?: (() => void) | undefined;
  revealTarget?:
    | ((
        target: CanvasRendererRevealTarget,
      ) => CanvasRendererRevealResult | Promise<CanvasRendererRevealResult>)
    | undefined;
  getScale?: (() => number) | undefined;
  exportImage?: ((fileName: string) => Promise<void>) | undefined;
  startSidebarDragComponent?: ((componentType: string) => void) | undefined;
  startSidebarPointerDragComponent?:
    | ((request: CanvasRendererSidebarPointerDragRequest) => boolean | void)
    | undefined;
  endSidebarDragComponent?: (() => void) | undefined;
  isSpacePanActive?: (() => boolean) | undefined;
  isCanvasPanning?: (() => boolean) | undefined;
  hasCanvasDragSession?: (() => boolean) | undefined;
}

export interface CanvasRendererSidebarPointerDragRequest {
  componentType: string;
  label?: string | undefined;
  pointerId: number;
  clientX: number;
  clientY: number;
  sourceElement: HTMLElement;
}

interface CanvasRendererSelectionContext {
  onSelectNode?: ((nodeId: string) => void) | undefined;
  onDeselectNode?: (() => void) | undefined;
  selectedNodeSchemaId?: string | undefined;
  selectedOverlayNodeSchemaId?: string | undefined;
  selectedNodeTreeId?: string | undefined;
  hoveredNodeSchemaId?: string | null | undefined;
  breadcrumbItems?: Array<{ id: string; label: string }> | undefined;
  onBreadcrumbSelect?: ((nodeId: string) => void) | undefined;
  onBreadcrumbHover?: ((nodeId: string | null) => void) | undefined;
}

interface CanvasRendererEditingContext {
  canDropInsideNode?: ((nodeSchemaId: string) => boolean) | undefined;
  onInsertComponent?: ((componentType: string, target: unknown) => void) | undefined;
  onMoveSelectedNode?: ((target: unknown) => void) | undefined;
  canDeleteSelectedNode?: boolean | undefined;
  canDuplicateSelectedNode?: boolean | undefined;
  canMoveSelectedNodeUp?: boolean | undefined;
  canMoveSelectedNodeDown?: boolean | undefined;
}

interface CanvasRendererOverlayContext {
  selectionActions?:
    | Array<{
        id: string;
        title: string;
        icon?: React.ReactNode;
        disabled?: boolean;
        onRun?: () => void;
      }>
    | undefined;
  onSurfacePointerSelection?: ((target: EventTarget | null) => void) | undefined;
  cursorClassName?: string | undefined;
  onSurfaceReady?: ((surface: unknown) => void) | undefined;
  onContextMenu?: ((event: React.MouseEvent) => void) | undefined;
}

interface CanvasRendererInteractionContext {
  activeTool?: string | undefined;
  setActiveTool?: ((mode: string) => void) | undefined;
  onRuntimeReady?: ((runtime: CanvasRendererHostRuntime | null) => void) | undefined;
  requestBottomPanelTab?: ((tabId: string) => void) | undefined;
  requestInspectorTab?: ((tabId: string, options?: InspectorTabRequestOptions) => void) | undefined;
  runActive?: boolean | undefined;
  onRun?: (() => void) | undefined;
  onOpenRuntimePage?: (() => void) | undefined;
}

export interface CanvasRendererHostContext {
  selection: CanvasRendererSelectionContext;
  editing: CanvasRendererEditingContext;
  overlay: CanvasRendererOverlayContext;
  interaction: CanvasRendererInteractionContext;
}

interface CanvasRendererSurfaceContext {
  /** The actual page content to render inside the canvas surface */
  children?: React.ReactNode;
  /** Render mode: 'direct' DOM or 'iframe' isolation */
  renderMode?: 'direct' | 'iframe';
  /** Current theme name (e.g. 'light', 'dark') */
  theme?: string;
  /** Whether the canvas is read-only */
  readOnly?: boolean;
  /** Whether page debug runtime mode is currently active */
  debugActive?: boolean;
  /** Monotonic run epoch used to force runtime remounts */
  debugRunEpoch?: number;
}

export interface CanvasRendererDocumentContext {
  /** Register live reads and undoable host replacements in the active renderer. */
  registerWorkingDocumentHandlers?:
    | ((handlers: {
        get: () => object | string;
        replace: (content: object | string) => void;
      }) => () => void)
    | undefined;
  /** Open-tab history owned by the host; discarded on close or workspace change. */
  getHistorySnapshot?:
    | (() => { current: string; undoStack: string[]; redoStack: string[] } | undefined)
    | undefined;
  setHistorySnapshot?:
    | ((snapshot: { current: string; undoStack: string[]; redoStack: string[] }) => void)
    | undefined;
  /** Notify the host that the document's dirty state changed */
  markDirty: (dirty: boolean) => void;
  /**
   * Clear the renderer-side dirty mirror after a save was taken by the host,
   * without broadcasting a dirty-change event (the host already knows it is
   * clean). A stale mirror would be re-broadcast by the next unrelated state
   * notify and re-flag the saved file as dirty.
   */
  markClean?: (() => void) | undefined;
  /** Return the latest renderer-owned working document. */
  getDocument?: (() => object | string | undefined) | undefined;
  /** Replace the host-visible working document snapshot for this renderer. */
  replaceDocument?: ((schema: object | string) => void) | undefined;
  /** Backward-compatible alias for replaceDocument. */
  syncSchema?: ((schema: object | string) => void) | undefined;
  /** Register callback for host-initiated save (Ctrl+S). Returns unsubscribe. */
  onSaveRequest: (callback: () => void | Promise<void>) => () => void;
  /** Register callback for host-initiated undo (Ctrl+Z). Returns unsubscribe. */
  onUndoRequest: (callback: () => void) => () => void;
  /** Register callback for host-initiated redo (Ctrl+Y). Returns unsubscribe. */
  onRedoRequest: (callback: () => void) => () => void;
  /** Report undo/redo availability to the host UI (toolbar buttons) */
  reportUndoRedoState: (state: { canUndo: boolean; canRedo: boolean }) => void;
}

export interface CanvasRendererRenderContext {
  file: FileContributionContext;
  content?: object | string | undefined;
  filesystem?: PluginFileSystemService | undefined;
  surface: CanvasRendererSurfaceContext;
  environment: PluginEnvironmentContext;
  canvasHost: CanvasRendererHostContext;
  /** Document lifecycle hooks — save, undo/redo, dirty tracking */
  document?: CanvasRendererDocumentContext;
}

export interface CanvasRendererMatchContext {
  file: FileContributionContext;
  content?: object | string | undefined;
}

export interface CanvasRendererContribution extends OrderedContribution {
  /** File types this renderer handles (e.g. ['api']) */
  fileTypes: string[];
  /** Optional secondary matcher for suffix/content-based renderer selection. */
  matches?: ((context: CanvasRendererMatchContext) => boolean) | undefined;
  render: (context: CanvasRendererRenderContext) => React.ReactNode;
}

export interface DiagnosticProviderContext {
  /** Existing host save/renderer refresh version; domain report notifications do not change it. */
  refreshVersion?: string | undefined;
  file: EditorDiagnosticFileContext;
  content?: Record<string, unknown> | undefined;
  pluginContext?: PluginContext | undefined;
  componentBindingRules?: ComponentBindingRuleContribution[] | undefined;
}

export interface DiagnosticProviderContribution extends OrderedContribution {
  /** Notify the host when a shared domain report changes outside a document edit. */
  subscribe?: ((listener: () => void) => () => void) | undefined;
  /**
   * Optional file type filter. If omitted, the provider runs for every file type.
   */
  fileTypes?: string[] | undefined;
  provide: (context: DiagnosticProviderContext) => EditorDiagnostic[] | Promise<EditorDiagnostic[]>;
}

export interface ComponentBindingDiagnostic {
  code: string;
  message: string;
  level?: EditorDiagnosticLevel | undefined;
  nodePath: string;
  fieldKey?: string | undefined;
  expected?: ContextValueSchema | undefined;
  actual?: ContextValueSchema | undefined;
}

export interface ComponentBindingCheckContext {
  node: SchemaNode;
  nodePath: string;
  page: PageSchema;
  contract?: ComponentContract | undefined;
  resolveExpressionSchema: (value: unknown) => ContextValueSchema | undefined;
  resolvePathSchema: (path: string) => ContextValueSchema | undefined;
  nearestFormDataSchema?: ContextValueSchema | undefined;
}

export interface ComponentBindingRuleContribution extends OrderedContribution {
  componentTypes?: string[] | undefined;
  check: (context: ComponentBindingCheckContext) => ComponentBindingDiagnostic[];
}

export interface MenuContribution extends OrderedContribution {
  label: string;
  commandId: string;
  when?: string;
  enabledWhen?: string;
  section?: 'primary' | 'secondary';
  target?: 'toolbar-start' | 'toolbar-end';
  group?: string;
}

export type ContextMenuArea = 'canvas' | 'sidebar' | 'inspector' | 'activity-bar';

export interface ContextMenuContribution extends OrderedContribution {
  label: string;
  commandId: string;
  when?: string;
  enabledWhen?: string;
  area?: ContextMenuArea;
  group?: string;
}
