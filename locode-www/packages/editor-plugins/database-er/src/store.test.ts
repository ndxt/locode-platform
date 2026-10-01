import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';
import { create } from 'zustand';
import { describe, expect, it, vi } from 'vitest';
import { ALL_DATABASE_GROUP_ID, createEmptyDatabaseDocument } from './document';
import type { useDatabaseErStore } from './store';

// Evaluate the real module twice, as browser imports with different Vite ?t values do.
// Vite supplies both versions with the same hot.data for their canonical module path.
function loadStoreVersion(data: Record<string, unknown>) {
  const source = readFileSync(resolve('src/store.ts'), 'utf8');
  const compiled = transpileModule(source.replaceAll('import.meta', 'moduleMetadata'), {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  }).outputText;
  const exports = {} as { useDatabaseErStore: typeof useDatabaseErStore };
  new Function('require', 'exports', 'moduleMetadata', compiled)(
    (moduleId: string) => {
      if (moduleId === 'zustand') return { create };
      if (moduleId === './document') return { ALL_DATABASE_GROUP_ID };
      throw new Error(`Unexpected store dependency: ${moduleId}`);
    },
    exports,
    { hot: { data } },
  );
  return exports.useDatabaseErStore;
}

describe('database ER store hot updates', () => {
  it('shares selection and documents between differently timestamped module consumers', () => {
    const hotData = {};
    const sidebarStore = loadStoreVersion(hotData);
    const source = createEmptyDatabaseDocument('设计文件');
    source.groups = [{ id: 'business', name: '业务组', order: 10 }];
    sidebarStore.getState().setDocument('ordinary-file-id', source);

    const canvasStore = loadStoreVersion(hotData);
    expect(canvasStore).toBe(sidebarStore);
    const changed = vi.fn();
    const unsubscribe = canvasStore.subscribe(changed);
    sidebarStore.getState().setSelectedGroup('ordinary-file-id', 'business');
    expect(canvasStore.getState().documentsByFileId['ordinary-file-id']).toBe(source);
    expect(canvasStore.getState().selectedGroupByFileId['ordinary-file-id']).toBe('business');
    expect(changed).toHaveBeenCalledOnce();
    unsubscribe();
  });
});
