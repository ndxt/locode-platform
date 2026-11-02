import { beforeEach, describe, expect, it } from 'vitest';
import type { ValidationIssue } from '@shenbi/schema';
import { useDiagnosticStore } from './diagnosticStore';
import { validationIssueKey } from '../diagnostics/validation-message';

const issue = (path: string, level: ValidationIssue['level'] = 'error'): ValidationIssue => ({
  code: 'test.required',
  level,
  messageKey: 'validation.reportText',
  params: { text: path },
  target: { path, fieldKey: 'value' },
});
beforeEach(() => useDiagnosticStore.getState().clearAllDiagnostics());
describe('validation report store', () => {
  it('replaces the current report and isolates files without suppressing any level', () => {
    const store = useDiagnosticStore.getState();
    store.replaceFileDiagnostics(
      'page',
      { document: [issue('/a'), issue('/b', 'warning'), issue('/c', 'info')] },
      '1',
    );
    store.replaceFileDiagnostics('other', { document: [issue('/d')] });
    expect(store.getFileDiagnostics('page')).toHaveLength(3);
    expect(store.getSummary()).toEqual({ errors: 2, warnings: 1, infos: 1, total: 4 });
    store.replaceFileDiagnostics('page', { document: [] }, '2');
    expect(store.getFileDiagnostics('page')).toEqual([]);
    expect(store.getFileDiagnostics('other')).toHaveLength(1);
  });
  it('counts every level for nested method, action and field badges', () => {
    const store = useDiagnosticStore.getState();
    store.replaceFileDiagnostics('page', {
      document: [
        issue('/methods/save/body/0/else/1/value', 'warning'),
        issue('/methods/save/body/0/else/1/value', 'info'),
        issue('/methods/save/body/0/else/1/value'),
      ],
    });
    const projection = store.getFileProjection('page');
    expect(projection.fileIssueCount).toBe(3);
    expect(projection.methodIssueCount.save).toBe(3);
    expect(projection.actionIssueCount.save?.['0.else.1']).toBe(3);
    expect(projection.fieldIssueCount.save?.['0.else.1']?.value).toBe(3);
    expect(projection.fieldFirstMessage.save?.['0.else.1']?.value).toContain('/methods/save');
  });
  it('keeps file and node badge totals equal to the visible mixed-level report', () => {
    const store = useDiagnosticStore.getState();
    store.replaceFileDiagnostics('api', {
      document: (['warning', 'error', 'info'] as const).map((level) => ({
        ...issue('/nodes/0/config/sql', level),
        params: { text: `${level} detail` },
        target: { path: '/nodes/0/config/sql', nodeId: 'query' },
      })),
    });
    const projection = store.getFileProjection('api');
    expect(projection.fileIssueCount).toBe(store.getFileDiagnostics('api').length);
    expect(projection.nodeIssueCount.query).toBe(3);
    expect(projection.nodeFirstMessage.query).toBe('error detail');
    expect(store.getFileIssueCountMap()).toEqual({ api: 3 });
    expect(store.getSummary()).toEqual({ errors: 1, warnings: 1, infos: 1, total: 3 });
    store.replaceFileDiagnostics('api', { document: [] });
    expect(store.getFileIssueCountMap()).toEqual({});
  });
  it('keeps distinct edges even when code and message are the same', () => {
    const left = issue('/edges/0/properties/value');
    const right = issue('/edges/1/properties/value');
    expect(validationIssueKey(left)).not.toBe(validationIssueKey(right));
    useDiagnosticStore.getState().replaceFileDiagnostics('flow', { document: [left, right] });
    expect(useDiagnosticStore.getState().getFileDiagnostics('flow')).toHaveLength(2);
  });
  it('preserves confirmed issues while checking or after a failure', () => {
    const store = useDiagnosticStore.getState();
    store.replaceFileDiagnostics('page', { document: [issue('/body')] });
    store.setFileStatus('page', 'checking');
    store.setFileStatus('page', 'error');
    expect(store.getFileDiagnostics('page')).toHaveLength(1);
    expect(useDiagnosticStore.getState().files.page?.status).toBe('error');
  });
});
