import type {
  ContextMenuContribution,
  MenuContribution,
  PluginShortcutContribution,
} from '@shenbi/editor-plugin-api';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { CanvasToolMode } from '../canvas/types';

export interface HostCommandDefinition {
  id: string;
  title: string;
  category?: string;
  description?: string;
  aliases?: string[];
  keywords?: string[];
  shortcut?: string;
  /** Additional keybindings that trigger the same command (first `shortcut` stays the display one). */
  extraShortcuts?: string[];
  when?: string;
  enabledWhen?: string;
  priority?: number;
  execute: (payload?: unknown) => unknown | Promise<unknown>;
}

export interface HostCommandRegistryOptions {
  pluginContext: PluginContext | undefined;
  showSidebar: boolean;
  showFileContextPanel: boolean;
  hasFileContextPanel: boolean;
  showInspector: boolean;
  showConsole: boolean;
  canToggleConsole: boolean;
  hasAssistantPanel: boolean;
  showAssistantPanel: boolean;
  isMaximized: boolean;
  setShowSidebar: (value: boolean) => void;
  setShowFileContextPanel: (value: boolean) => void;
  setShowInspector: (value: boolean) => void;
  setShowConsole: (value: boolean) => void;
  setShowAssistantPanel: (value: boolean) => void;
  setShowCommandPalette: (value: boolean) => void;
  canOpenSearch?: boolean | undefined;
  setShowSearch?: ((value: boolean) => void) | undefined;
  openPrimaryPanel?: ((panelId: string) => void) | undefined;
  openAuxiliaryPanel?: ((panelId?: string) => boolean) | undefined;
  enterWorkbenchMode?: ((payload?: unknown) => void) | undefined;
  revealNodeInExplorer?: ((nodeId: string) => void) | undefined;
  openComponentQuickInsert?: (() => void) | undefined;
  canOpenComponentQuickInsert?: boolean | undefined;
  toggleMaximize: () => void;
  zoomCanvasIn: () => void;
  zoomCanvasOut: () => void;
  resetCanvasZoom: () => void;
  fitCanvasToViewport: () => void;
  centerCanvasStage: () => void;
  focusCanvasSelection: () => void;
  activeCanvasTool: CanvasToolMode;
  setActiveCanvasTool: (value: CanvasToolMode) => void;
  hasCanvasSelection: boolean;
  canvasScale: number;
  t: (key: string, values?: Record<string, unknown>) => string;
}

function createDelegatedCommand(
  id: string,
  title: () => string,
  category: () => string,
  description: () => string,
  aliases: string[],
  keywords: string[],
  shortcut: string | undefined,
  pluginContext: PluginContext | undefined,
  when = 'editorFocused && !inputFocused',
): HostCommandDefinition | undefined {
  const execute = pluginContext?.commands?.execute;
  if (!execute) {
    return undefined;
  }
  return {
    id,
    get title() {
      return title();
    },
    get category() {
      return category();
    },
    aliases,
    keywords,
    get description() {
      return description();
    },
    when,
    priority: 50,
    execute: (payload) => execute(id, payload),
    ...(shortcut ? { shortcut } : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function createHostCommandRegistry(
  options: HostCommandRegistryOptions,
): HostCommandDefinition[] {
  const { t } = options;
  const commands: Array<HostCommandDefinition | undefined> = [
    {
      id: 'commandPalette.open',
      get title() {
        return t('hostCommands.openCommandPalette');
      },
      get category() {
        return t('hostCommands.category.workbench');
      },
      aliases: ['show commands', 'open palette'],
      keywords: ['commands', 'search', 'palette'],
      get description() {
        return t('hostCommands.description.openCommandPalette');
      },
      shortcut: 'Mod+Shift+P',
      when: '!inputFocused',
      priority: 100,
      execute: () => {
        options.setShowCommandPalette(true);
      },
    },
    options.canOpenSearch && options.setShowSearch
      ? {
          id: 'search.open',
          get title() {
            return t('hostCommands.openSearch');
          },
          get category() {
            return t('hostCommands.category.workbench');
          },
          aliases: ['search files', 'search text', 'find file', 'open file'],
          keywords: ['file', 'text', 'content', 'search', 'find', 'goto'],
          get description() {
            return t('hostCommands.description.openSearch');
          },
          shortcut: 'Mod+Shift+F',
          extraShortcuts: ['Mod+P'],
          when: '!inputFocused',
          priority: 95,
          execute: () => {
            options.setShowSearch?.(true);
          },
        }
      : undefined,
    options.canOpenComponentQuickInsert && options.openComponentQuickInsert
      ? {
          id: 'componentQuickInsert.open',
          get title() {
            return t('hostCommands.openComponentQuickInsert');
          },
          get category() {
            return t('hostCommands.category.workbench');
          },
          aliases: ['quick insert component', 'insert component'],
          keywords: ['component', 'insert', 'quick', 'palette'],
          get description() {
            return t('hostCommands.description.openComponentQuickInsert');
          },
          shortcut: 'Alt+N',
          when: 'editorFocused && !inputFocused',
          priority: 90,
          execute: () => {
            options.openComponentQuickInsert?.();
          },
        }
      : undefined,
    createDelegatedCommand(
      'editor.undo',
      () => t('hostCommands.undo'),
      () => t('hostCommands.category.edit'),
      () => t('hostCommands.description.undo'),
      ['undo change'],
      ['history', 'back'],
      'Mod+Z',
      options.pluginContext,
    ),
    createDelegatedCommand(
      'editor.redo',
      () => t('hostCommands.redo'),
      () => t('hostCommands.category.edit'),
      () => t('hostCommands.description.redo'),
      ['redo change'],
      ['history', 'forward'],
      'Mod+Shift+Z',
      options.pluginContext,
    ),
    createDelegatedCommand(
      'file.saveSchema',
      () => t('hostCommands.saveFile'),
      () => t('hostCommands.category.file'),
      () => t('hostCommands.description.saveFile'),
      ['save'],
      ['schema', 'persist'],
      'Mod+S',
      options.pluginContext,
      'editorFocused && allowInputFocused',
    ),
    createDelegatedCommand(
      'file.saveAs',
      () => t('hostCommands.saveAs'),
      () => t('hostCommands.category.file'),
      () => t('hostCommands.description.saveAs'),
      ['save as'],
      ['schema', 'export'],
      'Mod+Shift+S',
      options.pluginContext,
      'editorFocused && allowInputFocused',
    ),
    {
      id: 'files.revealNode',
      get title() {
        return t('hostCommands.revealInFiles');
      },
      get category() {
        return t('hostCommands.category.file');
      },
      aliases: ['reveal file', 'show in files'],
      keywords: ['files', 'tree', 'reveal', 'locate'],
      get description() {
        return t('hostCommands.description.revealInFiles');
      },
      priority: 60,
      execute: (payload) => {
        const record = isRecord(payload) ? payload : {};
        const nodeId =
          typeof record.nodeId === 'string'
            ? record.nodeId
            : typeof record.fileId === 'string'
              ? record.fileId
              : undefined;
        if (!nodeId) {
          return { revealed: false };
        }
        options.openPrimaryPanel?.('files');
        options.revealNodeInExplorer?.(nodeId);
        return { revealed: true };
      },
    },
    {
      id: 'workbench.openPrimaryPanel',
      get title() {
        return t('hostCommands.openPrimaryPanel');
      },
      get category() {
        return t('hostCommands.category.workbench');
      },
      aliases: ['open sidebar panel', 'show primary panel'],
      keywords: ['sidebar', 'panel', 'activity', 'workbench'],
      get description() {
        return t('hostCommands.description.openPrimaryPanel');
      },
      priority: 60,
      execute: (payload) => {
        const record = isRecord(payload) ? payload : {};
        const panelId = typeof record.panelId === 'string' ? record.panelId.trim() : '';
        if (!panelId || !options.openPrimaryPanel) {
          return { opened: false };
        }
        options.openPrimaryPanel(panelId);
        return { opened: true, panelId };
      },
    },
    {
      id: 'workbench.openAuxiliaryPanel',
      get title() {
        return t('hostCommands.openAuxiliaryPanel');
      },
      get category() {
        return t('hostCommands.category.workbench');
      },
      aliases: ['open assistant panel', 'show ai agents'],
      keywords: ['assistant', 'auxiliary', 'panel', 'ai'],
      get description() {
        return t('hostCommands.description.openAuxiliaryPanel');
      },
      priority: 60,
      execute: (payload) => {
        const record = isRecord(payload) ? payload : {};
        const panelId = typeof record.panelId === 'string' ? record.panelId.trim() : undefined;
        const opened = options.openAuxiliaryPanel?.(panelId) ?? false;
        return { opened, ...(panelId ? { panelId } : {}) };
      },
    },
    {
      id: 'workbench.enterMode',
      get title() {
        return t('hostCommands.enterWorkbenchMode');
      },
      get category() {
        return t('hostCommands.category.workbench');
      },
      aliases: ['switch workbench mode', 'enter admin mode'],
      keywords: ['mode', 'admin', 'workbench', 'activity'],
      get description() {
        return t('hostCommands.description.enterWorkbenchMode');
      },
      priority: 60,
      execute: (payload) => {
        if (!options.enterWorkbenchMode) {
          return { entered: false };
        }
        options.enterWorkbenchMode(payload);
        const record = isRecord(payload) ? payload : {};
        const modeId = typeof record.modeId === 'string' ? record.modeId.trim() : '';
        return { entered: Boolean(modeId), modeId };
      },
    },
    {
      id: 'layout.toggleSidebar',
      get title() {
        return t('hostCommands.toggleSidebar');
      },
      get category() {
        return t('hostCommands.category.layout');
      },
      aliases: ['toggle sidebar', 'left panel'],
      keywords: ['sidebar', 'layout', 'navigation'],
      get description() {
        return t('hostCommands.description.toggleSidebar');
      },
      shortcut: 'Mod+B',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.setShowSidebar(!options.showSidebar);
      },
    },
    {
      id: 'layout.toggleFileContextPanel',
      get title() {
        return t('hostCommands.toggleFileContextPanel');
      },
      get category() {
        return t('hostCommands.category.layout');
      },
      aliases: ['toggle file context sidebar', 'toggle component panel', 'component sidebar'],
      keywords: ['file context', 'components', 'outline', 'workflow', 'gateway', 'layout'],
      get description() {
        return t('hostCommands.description.toggleFileContextPanel');
      },
      enabledWhen: 'fileContextPanelAvailable',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        if (!options.hasFileContextPanel) {
          return;
        }
        options.setShowFileContextPanel(!options.showFileContextPanel);
      },
    },
    options.canToggleConsole
      ? {
          id: 'layout.toggleConsole',
          get title() {
            return options.showConsole
              ? t('hostCommands.hideConsole')
              : t('hostCommands.showConsole');
          },
          get category() {
            return t('hostCommands.category.layout');
          },
          aliases: ['toggle console', 'bottom panel'],
          keywords: ['console', 'layout', 'logs'],
          get description() {
            return t('hostCommands.description.toggleConsole');
          },
          shortcut: 'Mod+J',
          when: 'designerWorkbenchMode && !inputFocused',
          priority: 10,
          execute: () => {
            options.setShowConsole(!options.showConsole);
          },
        }
      : undefined,
    {
      id: 'layout.toggleInspector',
      get title() {
        return options.showInspector
          ? t('hostCommands.hideInspector')
          : t('hostCommands.showInspector');
      },
      get category() {
        return t('hostCommands.category.layout');
      },
      aliases: ['toggle inspector', 'right panel'],
      keywords: ['inspector', 'layout', 'properties'],
      get description() {
        return t('hostCommands.description.toggleInspector');
      },
      shortcut: 'Mod+Shift+I',
      when: 'designerWorkbenchMode && !inputFocused',
      priority: 10,
      execute: () => {
        options.setShowInspector(!options.showInspector);
      },
    },
    options.hasAssistantPanel
      ? {
          id: 'layout.toggleAssistantPanel',
          get title() {
            return options.showAssistantPanel
              ? t('hostCommands.hideAssistantPanel')
              : t('hostCommands.showAssistantPanel');
          },
          get category() {
            return t('hostCommands.category.layout');
          },
          aliases: ['toggle assistant', 'toggle auxiliary panel'],
          keywords: ['assistant', 'auxiliary', 'layout'],
          get description() {
            return t('hostCommands.description.toggleAssistantPanel');
          },
          shortcut: 'Mod+Shift+A',
          when: '!inputFocused',
          priority: 10,
          execute: () => {
            options.setShowAssistantPanel(!options.showAssistantPanel);
          },
        }
      : undefined,
    {
      id: 'layout.toggleMaximize',
      get title() {
        return options.isMaximized
          ? t('hostCommands.restoreLayout')
          : t('hostCommands.maximizeCenter');
      },
      get category() {
        return t('hostCommands.category.layout');
      },
      aliases: ['maximize editor', 'restore panels'],
      keywords: ['maximize', 'layout', 'focus'],
      get description() {
        return t('hostCommands.description.toggleMaximize');
      },
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.toggleMaximize();
      },
    },
    {
      id: 'canvas.tool.select',
      get title() {
        return options.activeCanvasTool === 'select'
          ? t('hostCommands.selectionTool')
          : t('hostCommands.switchSelectionTool');
      },
      get category() {
        return t('hostCommands.category.layout');
      },
      aliases: ['select tool', 'pointer tool'],
      keywords: ['canvas', 'tool', 'select', 'pointer'],
      get description() {
        return t('hostCommands.description.selectTool');
      },
      shortcut: 'V',
      when: '!inputFocused',
      enabledWhen: '!canvasSelectToolActive',
      priority: 20,
      execute: () => {
        options.setActiveCanvasTool('select');
      },
    },
    {
      id: 'canvas.tool.pan',
      get title() {
        return options.activeCanvasTool === 'pan'
          ? t('hostCommands.handTool')
          : t('hostCommands.switchHandTool');
      },
      get category() {
        return t('hostCommands.category.layout');
      },
      aliases: ['hand tool', 'pan tool'],
      keywords: ['canvas', 'tool', 'pan', 'hand'],
      get description() {
        return t('hostCommands.description.panTool');
      },
      shortcut: 'H',
      when: '!inputFocused',
      enabledWhen: '!canvasPanToolActive',
      priority: 20,
      execute: () => {
        options.setActiveCanvasTool('pan');
      },
    },
    {
      id: 'canvas.zoomIn',
      get title() {
        return t('hostCommands.zoomIn', { scale: Math.round(options.canvasScale * 100) });
      },
      get category() {
        return t('hostCommands.category.layout');
      },
      aliases: ['zoom in canvas'],
      keywords: ['canvas', 'zoom', 'scale'],
      get description() {
        return t('hostCommands.description.zoomIn');
      },
      shortcut: 'Mod+=',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.zoomCanvasIn();
      },
    },
    {
      id: 'canvas.zoomOut',
      get title() {
        return t('hostCommands.zoomOut');
      },
      get category() {
        return t('hostCommands.category.layout');
      },
      aliases: ['zoom out canvas'],
      keywords: ['canvas', 'zoom', 'scale'],
      get description() {
        return t('hostCommands.description.zoomOut');
      },
      shortcut: 'Mod+-',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.zoomCanvasOut();
      },
    },
    {
      id: 'canvas.resetZoom',
      get title() {
        return t('hostCommands.resetZoom');
      },
      get category() {
        return t('hostCommands.category.layout');
      },
      aliases: ['canvas 100 percent'],
      keywords: ['canvas', 'zoom', 'reset'],
      get description() {
        return t('hostCommands.description.resetZoom');
      },
      shortcut: 'Mod+0',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.resetCanvasZoom();
      },
    },
    {
      id: 'canvas.fitView',
      get title() {
        return t('hostCommands.fitView');
      },
      get category() {
        return t('hostCommands.category.layout');
      },
      aliases: ['fit canvas', 'fit view'],
      keywords: ['canvas', 'fit', 'viewport'],
      get description() {
        return t('hostCommands.description.fitView');
      },
      shortcut: 'Shift+1',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.fitCanvasToViewport();
      },
    },
    {
      id: 'canvas.centerStage',
      get title() {
        return t('hostCommands.centerStage');
      },
      get category() {
        return t('hostCommands.category.layout');
      },
      aliases: ['center canvas', 'center stage'],
      keywords: ['canvas', 'center', 'stage', 'viewport'],
      get description() {
        return t('hostCommands.description.centerStage');
      },
      shortcut: 'Shift+2',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.centerCanvasStage();
      },
    },
    {
      id: 'canvas.focusSelection',
      get title() {
        return t('hostCommands.focusSelection');
      },
      get category() {
        return t('hostCommands.category.layout');
      },
      aliases: ['focus selected', 'scroll to selection'],
      keywords: ['canvas', 'selection', 'focus', 'center'],
      get description() {
        return t('hostCommands.description.focusSelection');
      },
      shortcut: 'Shift+3',
      when: '!inputFocused',
      enabledWhen: 'hasCanvasSelection',
      priority: 10,
      execute: () => {
        options.focusCanvasSelection();
      },
    },
  ];

  return commands.filter((command): command is HostCommandDefinition => Boolean(command));
}

export function hostCommandsToShortcuts(
  hostCommands: readonly HostCommandDefinition[],
): PluginShortcutContribution[] {
  return hostCommands
    .filter((command) => Boolean(command.shortcut))
    .flatMap((command) => {
      const primary = {
        id: `host.shortcut.${command.id}`,
        commandId: command.id,
        keybinding: command.shortcut!,
        ...(command.priority !== undefined ? { priority: command.priority } : {}),
        ...(command.when ? { when: command.when } : {}),
      };
      const extras = (command.extraShortcuts ?? []).map((keybinding, index) => ({
        id: `host.shortcut.${command.id}.${index}`,
        commandId: command.id,
        keybinding,
        ...(command.priority !== undefined ? { priority: command.priority } : {}),
        ...(command.when ? { when: command.when } : {}),
      }));
      return [primary, ...extras];
    });
}

export function hostCommandsToMenus(
  hostCommands: readonly HostCommandDefinition[],
): MenuContribution[] {
  void hostCommands;
  // 初始阶段不在工具栏上显示内置命令按钮。
  // 用户仍然可以通过快捷键和命令面板 (Cmd+Shift+P) 访问全部命令。
  return [];
}

export function hostCommandsToContextMenus(
  hostCommands: readonly HostCommandDefinition[],
): ContextMenuContribution[] {
  return hostCommands.reduce<ContextMenuContribution[]>((menus, command, index) => {
    const base = {
      id: `host.context-menu.${command.id}`,
      label: command.title,
      commandId: command.id,
      order: (index + 1) * 10,
      group: command.id.startsWith('file.')
        ? 'file'
        : command.id.startsWith('editor.')
          ? 'edit'
          : command.id.startsWith('layout.')
            ? 'layout'
            : 'workbench',
      ...(command.when ? { when: command.when } : {}),
    };

    switch (command.id) {
      case 'editor.undo':
      case 'editor.redo':
      case 'file.saveSchema':
      case 'file.saveAs':
      case 'commandPalette.open':
        menus.push({ ...base, area: 'canvas' });
        break;
      case 'layout.toggleSidebar':
        menus.push({ ...base, area: 'sidebar' });
        break;
      case 'layout.toggleFileContextPanel':
        menus.push({ ...base, area: 'sidebar' });
        break;
      case 'layout.toggleInspector':
        menus.push({ ...base, area: 'inspector' });
        break;
      case 'layout.toggleConsole':
        menus.push({ ...base, area: 'activity-bar' });
        break;
      case 'canvas.zoomIn':
      case 'canvas.zoomOut':
      case 'canvas.resetZoom':
      case 'canvas.fitView':
      case 'canvas.centerStage':
      case 'canvas.focusSelection':
      case 'canvas.tool.select':
      case 'canvas.tool.pan':
        menus.push({ ...base, area: 'canvas' });
        break;
      default:
        break;
    }
    return menus;
  }, []);
}
