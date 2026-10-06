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
  t: (key: string) => string;
}

function createDelegatedCommand(
  id: string,
  title: string,
  category: string,
  description: string,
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
    title,
    category,
    aliases,
    keywords,
    description,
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
      title: t('hostCommands.openCommandPalette'),
      category: t('hostCommands.category.workbench'),
      aliases: ['show commands', 'open palette'],
      keywords: ['commands', 'search', 'palette'],
      description: 'Open the command palette to search and run commands.',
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
          title: t('hostCommands.openSearch'),
          category: t('hostCommands.category.workbench'),
          aliases: ['search files', 'search text', 'find file', 'open file'],
          keywords: ['file', 'text', 'content', 'search', 'find', 'goto'],
          description:
            'Search workspace file names, paths, or file contents and open matching files.',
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
          title: t('hostCommands.openComponentQuickInsert'),
          category: t('hostCommands.category.workbench'),
          aliases: ['quick insert component', 'insert component'],
          keywords: ['component', 'insert', 'quick', 'palette'],
          description: 'Open the component quick insert panel.',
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
      t('hostCommands.undo'),
      t('hostCommands.category.edit'),
      'Undo the most recent change.',
      ['undo change'],
      ['history', 'back'],
      'Mod+Z',
      options.pluginContext,
    ),
    createDelegatedCommand(
      'editor.redo',
      t('hostCommands.redo'),
      t('hostCommands.category.edit'),
      'Redo the most recent undone change.',
      ['redo change'],
      ['history', 'forward'],
      'Mod+Shift+Z',
      options.pluginContext,
    ),
    createDelegatedCommand(
      'file.saveSchema',
      t('hostCommands.saveFile'),
      t('hostCommands.category.file'),
      'Save the current schema.',
      ['save'],
      ['schema', 'persist'],
      'Mod+S',
      options.pluginContext,
      'editorFocused && allowInputFocused',
    ),
    createDelegatedCommand(
      'file.saveAs',
      t('hostCommands.saveAs'),
      t('hostCommands.category.file'),
      'Save the current schema as a new file.',
      ['save as'],
      ['schema', 'export'],
      'Mod+Shift+S',
      options.pluginContext,
      'editorFocused && allowInputFocused',
    ),
    {
      id: 'files.revealNode',
      title: 'Reveal In Files',
      category: t('hostCommands.category.file'),
      aliases: ['reveal file', 'show in files'],
      keywords: ['files', 'tree', 'reveal', 'locate'],
      description: 'Reveal a file or folder in the files panel.',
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
      title: 'Open Primary Panel',
      category: t('hostCommands.category.workbench'),
      aliases: ['open sidebar panel', 'show primary panel'],
      keywords: ['sidebar', 'panel', 'activity', 'workbench'],
      description: 'Open a primary sidebar panel by id.',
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
      title: 'Open Auxiliary Panel',
      category: t('hostCommands.category.workbench'),
      aliases: ['open assistant panel', 'show ai agents'],
      keywords: ['assistant', 'auxiliary', 'panel', 'ai'],
      description: 'Open an auxiliary panel by id without toggling it closed.',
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
      title: 'Enter Workbench Mode',
      category: t('hostCommands.category.workbench'),
      aliases: ['switch workbench mode', 'enter admin mode'],
      keywords: ['mode', 'admin', 'workbench', 'activity'],
      description: 'Switch the workbench shell to a named mode.',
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
      title: t('hostCommands.toggleSidebar'),
      category: t('hostCommands.category.layout'),
      aliases: ['toggle sidebar', 'left panel'],
      keywords: ['sidebar', 'layout', 'navigation'],
      description: 'Toggle the visibility of the left sidebar.',
      shortcut: 'Mod+B',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.setShowSidebar(!options.showSidebar);
      },
    },
    {
      id: 'layout.toggleFileContextPanel',
      title: t('hostCommands.toggleFileContextPanel'),
      category: t('hostCommands.category.layout'),
      aliases: ['toggle file context sidebar', 'toggle component panel', 'component sidebar'],
      keywords: ['file context', 'components', 'outline', 'workflow', 'gateway', 'layout'],
      description: 'Toggle the visibility of the active file context sidebar.',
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
    {
      id: 'layout.toggleConsole',
      title: options.showConsole ? t('hostCommands.hideConsole') : t('hostCommands.showConsole'),
      category: t('hostCommands.category.layout'),
      aliases: ['toggle console', 'bottom panel'],
      keywords: ['console', 'layout', 'logs'],
      description: 'Toggle the visibility of the bottom console panel.',
      shortcut: 'Mod+J',
      when: 'designerWorkbenchMode && !inputFocused',
      priority: 10,
      execute: () => {
        options.setShowConsole(!options.showConsole);
      },
    },
    {
      id: 'layout.toggleInspector',
      title: options.showInspector
        ? t('hostCommands.hideInspector')
        : t('hostCommands.showInspector'),
      category: t('hostCommands.category.layout'),
      aliases: ['toggle inspector', 'right panel'],
      keywords: ['inspector', 'layout', 'properties'],
      description: 'Toggle the visibility of the right inspector panel.',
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
          title: options.showAssistantPanel
            ? t('hostCommands.hideAssistantPanel')
            : t('hostCommands.showAssistantPanel'),
          category: t('hostCommands.category.layout'),
          aliases: ['toggle assistant', 'toggle auxiliary panel'],
          keywords: ['assistant', 'auxiliary', 'layout'],
          description: 'Toggle the visibility of the assistant panel.',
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
      title: options.isMaximized
        ? t('hostCommands.restoreLayout')
        : t('hostCommands.maximizeCenter'),
      category: t('hostCommands.category.layout'),
      aliases: ['maximize editor', 'restore panels'],
      keywords: ['maximize', 'layout', 'focus'],
      description: 'Maximize or restore the center editing area.',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.toggleMaximize();
      },
    },
    {
      id: 'canvas.tool.select',
      title: options.activeCanvasTool === 'select' ? 'Selection Tool' : 'Switch to Selection Tool',
      category: t('hostCommands.category.layout'),
      aliases: ['select tool', 'pointer tool'],
      keywords: ['canvas', 'tool', 'select', 'pointer'],
      description: 'Activate the selection tool for editing the canvas.',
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
      title: options.activeCanvasTool === 'pan' ? 'Hand Tool' : 'Switch to Hand Tool',
      category: t('hostCommands.category.layout'),
      aliases: ['hand tool', 'pan tool'],
      keywords: ['canvas', 'tool', 'pan', 'hand'],
      description: 'Activate the hand tool to move around the infinite canvas.',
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
      title: `Zoom In (${Math.round(options.canvasScale * 100)}%)`,
      category: t('hostCommands.category.layout'),
      aliases: ['zoom in canvas'],
      keywords: ['canvas', 'zoom', 'scale'],
      description: 'Zoom in the canvas viewport.',
      shortcut: 'Mod+=',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.zoomCanvasIn();
      },
    },
    {
      id: 'canvas.zoomOut',
      title: 'Zoom Out',
      category: t('hostCommands.category.layout'),
      aliases: ['zoom out canvas'],
      keywords: ['canvas', 'zoom', 'scale'],
      description: 'Zoom out the canvas viewport.',
      shortcut: 'Mod+-',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.zoomCanvasOut();
      },
    },
    {
      id: 'canvas.resetZoom',
      title: 'Reset Zoom',
      category: t('hostCommands.category.layout'),
      aliases: ['canvas 100 percent'],
      keywords: ['canvas', 'zoom', 'reset'],
      description: 'Reset the canvas zoom to 100%.',
      shortcut: 'Mod+0',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.resetCanvasZoom();
      },
    },
    {
      id: 'canvas.fitView',
      title: 'Fit Canvas',
      category: t('hostCommands.category.layout'),
      aliases: ['fit canvas', 'fit view'],
      keywords: ['canvas', 'fit', 'viewport'],
      description: 'Fit the page into the current canvas viewport.',
      shortcut: 'Shift+1',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.fitCanvasToViewport();
      },
    },
    {
      id: 'canvas.centerStage',
      title: 'Center Stage',
      category: t('hostCommands.category.layout'),
      aliases: ['center canvas', 'center stage'],
      keywords: ['canvas', 'center', 'stage', 'viewport'],
      description: 'Center the stage in the current canvas viewport without changing zoom.',
      shortcut: 'Shift+2',
      when: '!inputFocused',
      priority: 10,
      execute: () => {
        options.centerCanvasStage();
      },
    },
    {
      id: 'canvas.focusSelection',
      title: 'Focus Selected Node',
      category: t('hostCommands.category.layout'),
      aliases: ['focus selected', 'scroll to selection'],
      keywords: ['canvas', 'selection', 'focus', 'center'],
      description: 'Center the currently selected node in the viewport.',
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
