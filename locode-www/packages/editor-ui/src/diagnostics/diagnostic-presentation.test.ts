import { beforeEach, describe, expect, it } from 'vitest';
import type { EditorDiagnostic } from '@shenbi/editor-plugin-api';
import { useDiagnosticStore } from '../store/diagnosticStore';
import {
  getPresentedDiagnosticSummary,
  getPresentedFileDiagnostics,
  getPresentedFileErrorCountMap,
  getPresentedFileProjection,
} from './diagnostic-presentation';

function diagnostic(type: string, level: EditorDiagnostic['level'] = 'error'): EditorDiagnostic {
  return {
    id: `${type}-${level}`,
    code: 'TEST_DIAGNOSTIC',
    level,
    message: `${type} diagnostic`,
    file: { id: type, type },
    chain: { reference: 'params.id', scope: 'method:save', page: type },
    anchors: {
      fileId: type,
      nodeId: 'node',
      methodKey: 'save',
      actionPath: '0',
      fieldKey: 'value',
    },
  };
}

beforeEach(() => useDiagnosticStore.getState().clearAllDiagnostics());

describe('static diagnostic presentation', () => {
  it.each(['page', 'mobile', 'react-page', 'api'])(
    'hides %s diagnostics without changing stored validation results',
    (type) => {
      const state = useDiagnosticStore.getState();
      state.replaceFileDiagnostics(type, { validator: [diagnostic(type)] });
      const raw = state.getFileProjection(type);

      expect(getPresentedFileDiagnostics(type)).toEqual([]);
      expect(getPresentedFileProjection(type)).toEqual({
        fileId: type,
        diagnostics: [],
        fileErrorCount: 0,
        methodErrorCount: {},
        actionErrorCount: {},
        fieldErrorCount: {},
        fieldFirstMessage: {},
        firstActionPathByMethod: {},
        nodeErrorCount: {},
        nodeFirstMessage: {},
        hasComponentErrors: false,
      });
      expect(getPresentedFileErrorCountMap()).toEqual({});
      expect(getPresentedDiagnosticSummary().total).toBe(0);
      expect(state.getFileProjection(type)).toEqual(raw);
      expect(raw.fileErrorCount).toBe(1);
      expect(raw.fieldFirstMessage.save?.['0']?.value).toBe(`${type} diagnostic`);
    },
  );

  it('preserves other file types and excludes hidden warnings and infos from summaries', () => {
    const state = useDiagnosticStore.getState();
    for (const type of ['api', 'flow']) {
      state.replaceFileDiagnostics(type, {
        validator: ['error', 'warning', 'info'].map((level) =>
          diagnostic(type, level as EditorDiagnostic['level']),
        ),
      });
    }
    expect(getPresentedFileDiagnostics('flow')).toHaveLength(3);
    expect(getPresentedFileProjection('flow').nodeErrorCount).toEqual({ node: 1 });
    expect(getPresentedFileErrorCountMap()).toEqual({ flow: 1 });
    expect(getPresentedDiagnosticSummary()).toEqual({ errors: 1, warnings: 1, infos: 1, total: 3 });
    expect(state.getAllDiagnostics()).toHaveLength(6);
  });

  it('uses the known editor type when a legacy diagnostic omits it', () => {
    const legacy = diagnostic('api');
    legacy.file = { id: 'api' } as EditorDiagnostic['file'];
    useDiagnosticStore.getState().replaceFileDiagnostics('api', { validator: [legacy] });
    expect(getPresentedFileDiagnostics('api', 'api')).toEqual([]);
    expect(getPresentedFileProjection('api', 'api').fileErrorCount).toBe(0);
    expect(useDiagnosticStore.getState().getFileDiagnostics('api')).toHaveLength(1);
  });
});
