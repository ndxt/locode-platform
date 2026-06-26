import { describe, expect, it } from 'vitest';
import { createTestCenterStore } from '../test-center-store';
import type { TestCaseDraft, TestTargetFile } from '../types';

function target(id: string, name: string): TestTargetFile {
  return {
    id,
    name,
    fileType: id.startsWith('api') ? 'api' : 'page',
    path: `/${name}.json`,
  };
}

function draft(caseId: string, targetFileId: string): TestCaseDraft {
  return {
    caseId,
    targetFileId,
    targetFileType: targetFileId.startsWith('api') ? 'api' : 'page',
    targetPath: `/${targetFileId}.json`,
    name: caseId,
    enabled: true,
    source: 'manual',
    tags: [],
    content: targetFileId.startsWith('api') ? { kind: 'api' } : { kind: 'page' },
  };
}

describe('test center store', () => {
  it('keeps the active case isolated per target file', () => {
    const store = createTestCenterStore();
    store.setTargets([target('api-1', '接口一'), target('page-1', '页面一')]);
    store.setCases('api-1', [draft('api-case-1', 'api-1'), draft('api-case-2', 'api-1')]);
    store.setCases('page-1', [draft('page-case-1', 'page-1'), draft('page-case-2', 'page-1')]);

    store.setActiveCase('api-1', 'api-case-2');
    store.setActiveCase('page-1', 'page-case-1');

    expect(store.getState().activeCaseIdByTarget).toMatchObject({
      'api-1': 'api-case-2',
      'page-1': 'page-case-1',
    });

    store.removeCase('api-1', 'api-case-2');

    expect(store.getState().activeCaseIdByTarget).toMatchObject({
      'api-1': 'api-case-1',
      'page-1': 'page-case-1',
    });
  });

  it('keeps case loading state isolated per target file', () => {
    const store = createTestCenterStore();
    store.setTargets([target('api-1', '接口一'), target('api-2', '接口二')]);

    store.setCaseLoadState('api-1', 'loading');
    store.setCaseLoadState('api-2', 'failed');
    store.setCases('api-1', [draft('api-case-1', 'api-1')]);

    expect(store.getState().caseLoadStateByTarget).toMatchObject({
      'api-1': 'loaded',
      'api-2': 'failed',
    });
  });
});
