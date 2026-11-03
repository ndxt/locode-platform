import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';
import { create } from 'zustand';
import { DEFAULT_TABLE_DESIGN_GROUP_ID } from '@shenbi/schema';
import { describe, expect, it, vi } from 'vitest';
import { ALL_DATABASE_GROUP_ID, createEmptyDatabaseDocument } from './document';

// Evaluate the real module twice, as browser imports with different Vite ?t values do.
// Vite supplies both versions with the same hot.data for their canonical module path.
function loadStoreVersion(data: Record<string, unknown>) {
  const source = readFileSync(resolve('src/store.ts'), 'utf8');
  const compiled = transpileModule(source.replaceAll('import.meta', 'moduleMetadata'), {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  }).outputText;
  const exports = {} as typeof import('./store');
  new Function('require', 'exports', 'moduleMetadata', compiled)(
    (moduleId: string) => {
      if (moduleId === 'zustand') return { create };
      if (moduleId === '@shenbi/schema') return { DEFAULT_TABLE_DESIGN_GROUP_ID };
      if (moduleId === './document') return { ALL_DATABASE_GROUP_ID };
      throw new Error(`Unexpected store dependency: ${moduleId}`);
    },
    exports,
    { hot: { data } },
  );
  return exports;
}

describe('database ER store hot updates', () => {
  it('selects the real default group on first open while keeping an explicit overview selection', () => {
    const store = loadStoreVersion({}).useDatabaseErStore;
    const source = {
      ...createEmptyDatabaseDocument('设计文件'),
      groups: [{ id: DEFAULT_TABLE_DESIGN_GROUP_ID, name: '已改名的业务组', order: 10 }],
    };
    store.getState().setDocument('file', source);
    expect(store.getState().selectedGroupByFileId.file).toBe(DEFAULT_TABLE_DESIGN_GROUP_ID);
    expect(store.getState().documentsByFileId.file!.nodes).toEqual([]);

    store.getState().setSelectedGroup('file', ALL_DATABASE_GROUP_ID);
    store.getState().setDocument('file', { ...source });
    expect(store.getState().selectedGroupByFileId.file).toBe(ALL_DATABASE_GROUP_ID);
  });

  it('preserves valid business selections and never creates a missing default group', () => {
    const store = loadStoreVersion({}).useDatabaseErStore;
    const source = {
      ...createEmptyDatabaseDocument('设计文件'),
      groups: [
        { id: DEFAULT_TABLE_DESIGN_GROUP_ID, name: '默认分组', order: 10 },
        { id: 'business', name: '业务组', order: 20 },
      ],
    };
    store.getState().setDocument('file', source);
    store.getState().setSelectedGroup('file', 'business');
    store.getState().setDocument('file', { ...source });
    expect(store.getState().selectedGroupByFileId.file).toBe('business');

    store.getState().setDocument('file', { ...source, groups: source.groups.slice(0, 1) });
    expect(store.getState().selectedGroupByFileId.file).toBe(DEFAULT_TABLE_DESIGN_GROUP_ID);
    store.getState().setDocument('file', { ...source, groups: [] });
    expect(store.getState().selectedGroupByFileId.file).toBe(ALL_DATABASE_GROUP_ID);
    expect(store.getState().documentsByFileId.file!.groups).toEqual([]);
  });

  it('shares selection and documents between differently timestamped module consumers', () => {
    const hotData = {};
    const sidebarStore = loadStoreVersion(hotData).useDatabaseErStore;
    const source = createEmptyDatabaseDocument('设计文件');
    source.groups = [{ id: 'business', name: '业务组', order: 10 }];
    sidebarStore.getState().setDocument('ordinary-file-id', source);

    const canvasStore = loadStoreVersion(hotData).useDatabaseErStore;
    expect(canvasStore).toBe(sidebarStore);
    const changed = vi.fn();
    const unsubscribe = canvasStore.subscribe(changed);
    sidebarStore.getState().setSelectedGroup('ordinary-file-id', 'business');
    expect(canvasStore.getState().documentsByFileId['ordinary-file-id']).toBe(source);
    expect(canvasStore.getState().selectedGroupByFileId['ordinary-file-id']).toBe('business');
    expect(changed).toHaveBeenCalledOnce();
    unsubscribe();
  });

  it('shares local document echoes between sidebar and canvas and clears them when removed', () => {
    const hotData = {};
    const sidebar = loadStoreVersion(hotData);
    const canvas = loadStoreVersion(hotData);
    const content = { graph: { groups: [{ id: 'business', name: '业务组' }] } };
    sidebar.rememberDatabaseDocumentEcho('file', content);

    expect(canvas.getDatabaseDocumentEcho('file', structuredClone(content))).toBeDefined();
    expect(canvas.getDatabaseDocumentEcho('other-file', content)).toBeUndefined();
    expect(canvas.getDatabaseDocumentEcho('file', { graph: { groups: [] } })).toBeUndefined();

    sidebar.useDatabaseErStore.getState().removeDocument('file');
    expect(canvas.getDatabaseDocumentEcho('file', content)).toBeUndefined();
  });

  it('restores the prior echo after failed sync without clearing a newer canvas update', () => {
    const module = loadStoreVersion({});
    const original = { name: 'original' };
    const groupChange = { name: 'group change' };
    const newer = { name: 'newer layout' };
    module.rememberDatabaseDocumentEcho('file', original);
    const rollback = module.rememberDatabaseDocumentEcho('file', groupChange);
    rollback();
    expect(module.getDatabaseDocumentEcho('file', original)).toBeDefined();

    const rollbackOlder = module.rememberDatabaseDocumentEcho('file', groupChange);
    module.rememberDatabaseDocumentEcho('file', newer);
    rollbackOlder();
    expect(module.getDatabaseDocumentEcho('file', newer)).toBeDefined();
  });
});
