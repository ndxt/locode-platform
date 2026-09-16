import {
  type AuxiliaryPanelContribution,
  type CanvasRendererContribution,
  type ComponentBindingRuleContribution,
  type ContextMenuContribution,
  type DiagnosticProviderContribution,
  type FileContextPanelContribution,
  type MenuContribution,
  mergeContributions,
  type ActivityBarItemContribution,
  type InspectorTabContribution,
  type BottomPanelTabContribution,
  type PrimaryPanelContribution,
  type SidebarTabContribution,
  type WorkbenchViewContribution,
} from './contributions';
import type { PluginContext } from './context';

export interface PluginCommandContribution {
  id: string;
  title: string;
  category?: string;
  description?: string;
  aliases?: string[];
  keywords?: string[];
  order?: number;
  when?: string;
  enabledWhen?: string;
  execute: (context: PluginContext, payload?: unknown) => unknown | Promise<unknown>;
}

export interface PluginShortcutContribution {
  id: string;
  commandId: string;
  keybinding: string;
  order?: number;
  priority?: number;
  when?: string;
}

export type EditorPluginCleanup = () => void;
export type EditorPluginActivateResult =
  | void
  | EditorPluginCleanup
  | Promise<void | EditorPluginCleanup>;

export interface PluginContributes {
  activityBarItems?: ActivityBarItemContribution[];
  primaryPanels?: PrimaryPanelContribution[];
  fileContextPanels?: FileContextPanelContribution[];
  sidebarTabs?: SidebarTabContribution[];
  inspectorTabs?: InspectorTabContribution[];
  bottomPanelTabs?: BottomPanelTabContribution[];
  auxiliaryPanels?: AuxiliaryPanelContribution[];
  workbenchViews?: WorkbenchViewContribution[];
  canvasRenderers?: CanvasRendererContribution[];
  diagnosticProviders?: DiagnosticProviderContribution[];
  componentBindingRules?: ComponentBindingRuleContribution[];
  menus?: MenuContribution[];
  contextMenus?: ContextMenuContribution[];
  commands?: PluginCommandContribution[];
  shortcuts?: PluginShortcutContribution[];
}

export interface EditorPluginManifest {
  id: string;
  name: string;
  version?: string;
  contributes?: PluginContributes;
  activate?: (context: PluginContext) => EditorPluginActivateResult;
}

export interface ResolvedPluginContributes {
  activityBarItems: ActivityBarItemContribution[];
  primaryPanels: PrimaryPanelContribution[];
  fileContextPanels: FileContextPanelContribution[];
  sidebarTabs: SidebarTabContribution[];
  inspectorTabs: InspectorTabContribution[];
  bottomPanelTabs: BottomPanelTabContribution[];
  auxiliaryPanels: AuxiliaryPanelContribution[];
  workbenchViews: WorkbenchViewContribution[];
  canvasRenderers: CanvasRendererContribution[];
  diagnosticProviders: DiagnosticProviderContribution[];
  componentBindingRules: ComponentBindingRuleContribution[];
  menus: MenuContribution[];
  contextMenus: ContextMenuContribution[];
  commands: PluginCommandContribution[];
  shortcuts: PluginShortcutContribution[];
}

export function defineEditorPlugin(plugin: EditorPluginManifest): EditorPluginManifest {
  return plugin;
}

export function collectPluginContributes(
  plugins?: readonly EditorPluginManifest[],
): ResolvedPluginContributes {
  const activityBarItems: ActivityBarItemContribution[] = [];
  const primaryPanels: PrimaryPanelContribution[] = [];
  const fileContextPanels: FileContextPanelContribution[] = [];
  const sidebarTabs: SidebarTabContribution[] = [];
  const inspectorTabs: InspectorTabContribution[] = [];
  const bottomPanelTabs: BottomPanelTabContribution[] = [];
  const auxiliaryPanels: AuxiliaryPanelContribution[] = [];
  const workbenchViews: WorkbenchViewContribution[] = [];
  const canvasRenderers: CanvasRendererContribution[] = [];
  const diagnosticProviders: DiagnosticProviderContribution[] = [];
  const componentBindingRules: ComponentBindingRuleContribution[] = [];
  const menus: MenuContribution[] = [];
  const contextMenus: ContextMenuContribution[] = [];
  const commands: PluginCommandContribution[] = [];
  const shortcuts: PluginShortcutContribution[] = [];

  for (const plugin of plugins ?? []) {
    const contributes = plugin.contributes;
    if (!contributes) {
      continue;
    }
    activityBarItems.push(...(contributes.activityBarItems ?? []));
    primaryPanels.push(...(contributes.primaryPanels ?? []));
    fileContextPanels.push(...(contributes.fileContextPanels ?? []));
    sidebarTabs.push(...(contributes.sidebarTabs ?? []));
    inspectorTabs.push(...(contributes.inspectorTabs ?? []));
    bottomPanelTabs.push(...(contributes.bottomPanelTabs ?? []));
    auxiliaryPanels.push(...(contributes.auxiliaryPanels ?? []));
    workbenchViews.push(...(contributes.workbenchViews ?? []));
    canvasRenderers.push(...(contributes.canvasRenderers ?? []));
    diagnosticProviders.push(...(contributes.diagnosticProviders ?? []));
    componentBindingRules.push(...(contributes.componentBindingRules ?? []));
    menus.push(...(contributes.menus ?? []));
    contextMenus.push(...(contributes.contextMenus ?? []));
    commands.push(...(contributes.commands ?? []));
    shortcuts.push(...(contributes.shortcuts ?? []));
  }

  return {
    activityBarItems: mergeContributions([], activityBarItems),
    primaryPanels: mergeContributions([], primaryPanels),
    fileContextPanels: mergeContributions([], fileContextPanels),
    sidebarTabs: mergeContributions([], sidebarTabs),
    inspectorTabs: [...inspectorTabs].sort((left, right) => (left.order ?? 0) - (right.order ?? 0)),
    bottomPanelTabs: mergeContributions([], bottomPanelTabs),
    auxiliaryPanels: mergeContributions([], auxiliaryPanels),
    workbenchViews: mergeContributions([], workbenchViews),
    canvasRenderers: mergeContributions([], canvasRenderers),
    diagnosticProviders: mergeContributions([], diagnosticProviders),
    componentBindingRules: mergeContributions([], componentBindingRules),
    menus: mergeContributions([], menus),
    contextMenus: mergeContributions([], contextMenus),
    commands: mergeContributions([], commands),
    shortcuts: mergeContributions([], shortcuts),
  };
}
