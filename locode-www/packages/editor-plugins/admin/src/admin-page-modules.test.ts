import { describe, expect, it } from 'vitest';
import { getAdminPageModule, listAdminPageModules } from './admin-page-modules';

describe('admin-page-modules', () => {
  it('declares route-free page modules for every admin navigation entry', () => {
    const modules = listAdminPageModules();

    expect(modules.length).toBeGreaterThan(0);
    expect(new Set(modules.map((item) => item.viewId)).size).toBe(modules.length);
    expect(modules.every((item) => item.hostNamespace.startsWith('admin.'))).toBe(true);
    expect(modules.every((item) => item.layout.primaryKey.length > 0)).toBe(true);
    expect(modules.every((item) => item.layout.queryFields.length > 0)).toBe(true);
  });

  it('keeps platform admin and application authorization pages distinguishable', () => {
    expect(getAdminPageModule('admin.resource.dictionary')).toMatchObject({
      businessDomain: 'resource',
      authorizationScope: 'admin',
      hostNamespace: 'admin.resource.dictionary',
    });

    expect(getAdminPageModule('admin.application.authorization')).toMatchObject({
      businessDomain: 'application',
      authorizationScope: 'application',
      hostNamespace: 'admin.application.authorization',
    });
  });

  it('derives toolbar and row action protocols from page capabilities', () => {
    const dictionaryModule = getAdminPageModule('admin.resource.dictionary');
    const logModule = getAdminPageModule('admin.system.log');

    expect(dictionaryModule?.layout.toolbarActions.map((item) => item.action)).toEqual([
      'create',
      'export',
      'refresh',
    ]);
    expect(dictionaryModule?.layout.rowActions.map((item) => item.action)).toEqual([
      'update',
      'delete',
    ]);
    expect(logModule?.layout.rowActions).toEqual([]);
  });

  it('uses dictionary-specific list layout instead of generic admin placeholders', () => {
    const dictionaryModule = getAdminPageModule('admin.resource.dictionary');

    expect(dictionaryModule?.layout.primaryKey).toBe('catalogCode');
    expect(dictionaryModule?.layout.queryFields.map((item) => item.key)).toEqual([
      'catalogCode',
      'catalogName',
      'catalogType',
    ]);
    expect(dictionaryModule?.layout.columns.map((item) => item.key)).toEqual([
      'catalogCode',
      'catalogName',
      'catalogType',
      'catalogDesc',
      'lastUpdateTime',
    ]);
  });
});
