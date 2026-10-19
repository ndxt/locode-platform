import { describe, expect, it, vi } from 'vitest';
import {
  createHostCommandRegistry,
  hostCommandsToContextMenus,
  hostCommandsToShortcuts,
  type HostCommandRegistryOptions,
} from './host-command-registry';

function createOptions(
  overrides: Partial<HostCommandRegistryOptions> = {},
): HostCommandRegistryOptions {
  return {
    pluginContext: undefined,
    showSidebar: false,
    showFileContextPanel: false,
    hasFileContextPanel: false,
    showInspector: true,
    showConsole: true,
    canToggleConsole: true,
    hasAssistantPanel: false,
    showAssistantPanel: false,
    isMaximized: false,
    setShowSidebar: vi.fn(),
    setShowFileContextPanel: vi.fn(),
    setShowInspector: vi.fn(),
    setShowConsole: vi.fn(),
    setShowAssistantPanel: vi.fn(),
    setShowCommandPalette: vi.fn(),
    toggleMaximize: vi.fn(),
    zoomCanvasIn: vi.fn(),
    zoomCanvasOut: vi.fn(),
    resetCanvasZoom: vi.fn(),
    fitCanvasToViewport: vi.fn(),
    focusCanvasSelection: vi.fn(),
    activeCanvasTool: 'select',
    setActiveCanvasTool: vi.fn(),
    hasCanvasSelection: false,
    canvasScale: 1,
    t: (key) => key,
    ...overrides,
  };
}

describe('host-command-registry', () => {
  it('keeps fit view available without a separate center command or shortcut', () => {
    const options = createOptions();
    const commands = createHostCommandRegistry(options);
    const fit = commands.find((command) => command.id === 'canvas.fitView');

    fit?.execute();

    expect(fit?.shortcut).toBe('Shift+1');
    expect(options.fitCanvasToViewport).toHaveBeenCalledOnce();
    expect(commands.some((command) => command.id === 'canvas.centerStage')).toBe(false);
    expect(
      hostCommandsToShortcuts(commands).some((shortcut) => shortcut.keybinding === 'Shift+2'),
    ).toBe(false);
    expect(
      hostCommandsToContextMenus(commands).some((menu) => menu.commandId === 'canvas.centerStage'),
    ).toBe(false);
  });

  it('keeps translated metadata live while command callbacks remain stable', () => {
    let locale = 'zh-CN';
    const t = vi.fn((key: string) => `${locale}:${key}`);
    const execute = vi.fn();
    const commands = createHostCommandRegistry(
      createOptions({ t, pluginContext: { commands: { execute } } }),
    );
    const save = commands.find((item) => item.id === 'file.saveSchema');
    const sidebar = commands.find((item) => item.id === 'layout.toggleSidebar');
    expect(t).not.toHaveBeenCalled();
    expect(Object.getOwnPropertyDescriptor(save!, 'title')?.get).toBeTypeOf('function');
    expect(Object.getOwnPropertyDescriptor(sidebar!, 'description')?.get).toBeTypeOf('function');
    const saveCallback = save?.execute;
    expect(save?.title).toBe('zh-CN:hostCommands.saveFile');
    locale = 'en-US';
    expect(save?.title).toBe('en-US:hostCommands.saveFile');
    expect(sidebar?.description).toBe('en-US:hostCommands.description.toggleSidebar');
    expect(save?.execute).toBe(saveCallback);
    save?.execute();
    expect(execute).toHaveBeenCalledWith('file.saveSchema', undefined);
  });

  it('opens workspace search with both existing shortcuts and content-search keywords', () => {
    const setShowSearch = vi.fn();
    const commands = createHostCommandRegistry(
      createOptions({ canOpenSearch: true, setShowSearch }),
    );
    const command = commands.find((item) => item.id === 'search.open');

    command?.execute();

    expect(command?.title).toBe('hostCommands.openSearch');
    expect(command?.shortcut).toBe('Mod+Shift+F');
    expect(command?.extraShortcuts).toEqual(['Mod+P']);
    expect(command?.keywords).toContain('content');
    expect(setShowSearch).toHaveBeenCalledWith(true);
  });

  it('files.revealNode opens the files panel and focuses the node', () => {
    const openPrimaryPanel = vi.fn();
    const revealNodeInExplorer = vi.fn();
    const commands = createHostCommandRegistry(
      createOptions({ openPrimaryPanel, revealNodeInExplorer }),
    );
    const command = commands.find((item) => item.id === 'files.revealNode');

    const result = command?.execute({ fileId: 'file-1' });

    expect(result).toEqual({ revealed: true });
    expect(openPrimaryPanel).toHaveBeenCalledWith('files');
    expect(revealNodeInExplorer).toHaveBeenCalledWith('file-1');
  });

  it('workbench.openPrimaryPanel opens the requested primary panel', () => {
    const openPrimaryPanel = vi.fn();
    const commands = createHostCommandRegistry(createOptions({ openPrimaryPanel }));
    const command = commands.find((item) => item.id === 'workbench.openPrimaryPanel');

    const result = command?.execute({ panelId: 'issues' });

    expect(result).toEqual({ opened: true, panelId: 'issues' });
    expect(openPrimaryPanel).toHaveBeenCalledWith('issues');
  });

  it('workbench.openAuxiliaryPanel opens a named panel without toggling it', () => {
    const openAuxiliaryPanel = vi.fn(() => true);
    const commands = createHostCommandRegistry(createOptions({ openAuxiliaryPanel }));
    const command = commands.find((item) => item.id === 'workbench.openAuxiliaryPanel');

    const result = command?.execute({ panelId: 'locode-ai-agents' });

    expect(result).toEqual({ opened: true, panelId: 'locode-ai-agents' });
    expect(openAuxiliaryPanel).toHaveBeenCalledWith('locode-ai-agents');
  });

  it('workbench.enterMode delegates mode switching to the shell', () => {
    const enterWorkbenchMode = vi.fn();
    const commands = createHostCommandRegistry(createOptions({ enterWorkbenchMode }));
    const command = commands.find((item) => item.id === 'workbench.enterMode');

    const result = command?.execute({ modeId: 'admin', panelId: 'admin' });

    expect(result).toEqual({ entered: true, modeId: 'admin' });
    expect(enterWorkbenchMode).toHaveBeenCalledWith({ modeId: 'admin', panelId: 'admin' });
  });

  it('designer-only layout commands require designer workbench mode', () => {
    const commands = createHostCommandRegistry(createOptions());
    const toggleConsole = commands.find((item) => item.id === 'layout.toggleConsole');
    const toggleInspector = commands.find((item) => item.id === 'layout.toggleInspector');

    expect(toggleConsole?.when).toBe('designerWorkbenchMode && !inputFocused');
    expect(toggleInspector?.when).toBe('designerWorkbenchMode && !inputFocused');
  });

  it('omits the console command and its context menu and shortcut when the console is disabled', () => {
    const options = createOptions({ canToggleConsole: false });
    const commands = createHostCommandRegistry(options);

    expect(commands.some((command) => command.id === 'layout.toggleConsole')).toBe(false);
    expect(
      hostCommandsToShortcuts(commands).some(
        (shortcut) => shortcut.commandId === 'layout.toggleConsole',
      ),
    ).toBe(false);
    expect(
      hostCommandsToContextMenus(commands).some(
        (menu) => menu.commandId === 'layout.toggleConsole',
      ),
    ).toBe(false);
    expect(commands.some((command) => command.id === 'layout.toggleInspector')).toBe(true);
    expect(options.setShowConsole).not.toHaveBeenCalled();
  });

  it.each([false, true])('toggles an available console from visible=%s', (showConsole) => {
    const options = createOptions({ showConsole });
    const commands = createHostCommandRegistry(options);
    const command = commands.find((item) => item.id === 'layout.toggleConsole');

    command?.execute();

    expect(command?.title).toBe(
      showConsole ? 'hostCommands.hideConsole' : 'hostCommands.showConsole',
    );
    expect(command?.shortcut).toBe('Mod+J');
    expect(hostCommandsToShortcuts(commands)).toContainEqual(
      expect.objectContaining({ commandId: 'layout.toggleConsole', keybinding: 'Mod+J' }),
    );
    expect(hostCommandsToContextMenus(commands)).toContainEqual(
      expect.objectContaining({ commandId: 'layout.toggleConsole', area: 'activity-bar' }),
    );
    expect(options.setShowConsole).toHaveBeenCalledWith(!showConsole);
  });
});
