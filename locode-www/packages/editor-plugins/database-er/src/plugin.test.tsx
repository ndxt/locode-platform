import { describe, expect, it, vi } from 'vitest';
import { OPEN_RESOURCE_EDITOR_COMMAND_ID } from './components/DatabaseResourceEditorHost';
import { databaseErPlugin } from './plugin';

vi.mock('./components/ErCanvas', () => ({
  ERCanvasRenderer: () => null,
}));

vi.mock('./components/DatabaseResourceEditorHost', async () => {
  const actual = await vi.importActual<Record<string, unknown>>(
    './components/DatabaseResourceEditorHost',
  );
  return {
    ...actual,
    DatabaseResourceEditorHost: () => null,
  };
});

describe('databaseErPlugin', () => {
  it('contributes database editing and groups while file management remains in Files', () => {
    expect(databaseErPlugin.contributes?.activityBarItems).toBeUndefined();
    expect(databaseErPlugin.contributes?.primaryPanels).toBeUndefined();
    expect(databaseErPlugin.contributes?.fileContextPanels?.map((panel) => panel.id)).toEqual([
      'database.groups',
    ]);
    expect(
      databaseErPlugin.contributes?.canvasRenderers?.map((renderer) => renderer.fileTypes),
    ).toEqual([['db']]);
    expect(databaseErPlugin.contributes?.bottomPanelTabs?.map((tab) => tab.id)).toEqual([
      'database-design',
    ]);
    expect(databaseErPlugin.contributes?.bottomPanelTabs?.[0]?.fileTypes).toEqual(['db']);
  });

  it('registers the global resource editor command', () => {
    const commands = databaseErPlugin.contributes?.commands ?? [];
    expect(commands.map((command) => command.id)).toContain(OPEN_RESOURCE_EDITOR_COMMAND_ID);
    const command = commands.find((item) => item.id === OPEN_RESOURCE_EDITOR_COMMAND_ID);
    expect(command?.execute).toBeTypeOf('function');
  });
});
