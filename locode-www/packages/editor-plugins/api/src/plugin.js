import { mergeContributions } from './contributions';
export function defineEditorPlugin(plugin) {
  return plugin;
}
export function collectPluginContributes(plugins) {
  const activityBarItems = [];
  const primaryPanels = [];
  const fileContextPanels = [];
  const sidebarTabs = [];
  const inspectorTabs = [];
  const bottomPanelTabs = [];
  const auxiliaryPanels = [];
  const workbenchViews = [];
  const canvasRenderers = [];
  const diagnosticProviders = [];
  const componentBindingRules = [];
  const menus = [];
  const contextMenus = [];
  const commands = [];
  const shortcuts = [];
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
    inspectorTabs: mergeContributions([], inspectorTabs),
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
