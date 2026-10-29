import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import type { ValidationIssue } from '@shenbi/schema';
import { OPEN_RESOURCE_EDITOR_COMMAND_ID } from './components/DatabaseResourceEditorHost';
import { createDatabaseErPlugin, databaseErPlugin } from './plugin';
import type { DatabaseProblems } from './database-problems';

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
      databaseErPlugin.contributes?.canvasRenderers?.map((renderer) => renderer.docTypes),
    ).toEqual([['tableDesign']]);
    expect(databaseErPlugin.contributes?.bottomPanelTabs?.map((tab) => tab.id)).toEqual([
      'problems',
      'database-design',
    ]);
    expect(databaseErPlugin.contributes?.bottomPanelTabs?.[0]?.docTypes).toEqual(['tableDesign']);
  });

  it('registers the global resource editor command', () => {
    const commands = databaseErPlugin.contributes?.commands ?? [];
    expect(commands.map((command) => command.id)).toContain(OPEN_RESOURCE_EDITOR_COMMAND_ID);
    const command = commands.find((item) => item.id === OPEN_RESOURCE_EDITOR_COMMAND_ID);
    expect(command?.execute).toBeTypeOf('function');
  });

  it('owns reports per plugin instance and counts the same report without duplicating its diagnostics', () => {
    const first = createDatabaseErPlugin();
    const second = createDatabaseErPlugin();
    const context = {
      file: { id: 'file', name: '设计', type: 'tableDesign' },
    } as CanvasRendererRenderContext;
    const registry = (plugin: typeof first) =>
      (
        plugin.contributes!.canvasRenderers![0]!.render(context) as ReactElement<{
          problems: DatabaseProblems;
        }>
      ).props.problems;
    registry(first).updateReport('file', {
      unsavedTableCount: 0,
      tables: [
        {
          key: 'node',
          nodeId: 'node',
          resourceId: 'tableDesign',
          resourceName: '数据库',
          tableName: 'ORDERS',
          unsaved: false,
          problems: [{ code: 'db_missing' }, { code: 'missing_primary_key' }],
        },
      ],
    });
    expect(registry(second).getReport('file').tables).toEqual([]);
    const other: ValidationIssue = {
      level: 'error',
      code: 'extension.issue',
      messageKey: 'validation.reportText',
      params: { text: 'external' },
      target: { path: '' },
    };
    const tab = first.contributes!.bottomPanelTabs!.find((item) => item.id === 'problems')!;
    expect(
      tab.badgeCount?.({
        file: context.file,
        diagnostics: [other, { ...other, code: 'database-er.problems.db_missing' }],
      }),
    ).toBe(3);
  });
});
