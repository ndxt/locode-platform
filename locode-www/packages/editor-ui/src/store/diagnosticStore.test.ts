import { beforeEach, describe, expect, it } from 'vitest';
import type { EditorDiagnostic } from '@shenbi/editor-plugin-api';
import { useDiagnosticStore } from './diagnosticStore';

function createDiagnostic(id: string, fileId = 'page-1', level: EditorDiagnostic['level'] = 'error'): EditorDiagnostic {
  return {
    id,
    level,
    code: 'TEST',
    message: `diagnostic:${id}`,
    file: {
      id: fileId,
      type: 'page',
      name: fileId,
    },
    schemaPath: 'methods.query.body[0]',
    chain: {
      reference: 'state.loading',
      scope: 'method:query',
      page: 'Demo',
    },
  };
}

function createAnchoredDiagnostic(
  id: string,
  options: {
    fileId?: string;
    methodKey?: string;
    actionPath?: string;
    fieldKey?: string;
    nodeId?: string;
  },
): EditorDiagnostic {
  const fileId = options.fileId ?? 'page-1';
  return {
    ...createDiagnostic(id, fileId, 'error'),
    anchors: {
      fileId,
      ...(options.methodKey ? { methodKey: options.methodKey } : {}),
      ...(options.actionPath ? { actionPath: options.actionPath } : {}),
      ...(options.fieldKey ? { fieldKey: options.fieldKey } : {}),
      ...(options.nodeId ? { nodeId: options.nodeId } : {}),
    },
  };
}

describe('diagnosticStore', () => {
  beforeEach(() => {
    useDiagnosticStore.setState({ files: {} });
  });

  it('按 fileId + providerId 全量替换诊断结果', () => {
    const store = useDiagnosticStore.getState();

    store.replaceFileDiagnostics('page-1', {
      'provider.a': [createDiagnostic('a-1')],
      'provider.b': [createDiagnostic('b-1')],
    });
    expect(store.getFileDiagnostics('page-1').map((item) => item.id)).toEqual(['a-1', 'b-1']);

    store.replaceFileDiagnostics('page-1', {
      'provider.a': [createDiagnostic('a-2')],
    });
    expect(store.getFileDiagnostics('page-1').map((item) => item.id)).toEqual(['a-2']);
  });

  it('支持多 provider 多文件聚合计数', () => {
    const store = useDiagnosticStore.getState();

    store.replaceFileDiagnostics('page-1', {
      'provider.page': [
        createDiagnostic('e-1', 'page-1', 'error'),
        createDiagnostic('w-1', 'page-1', 'warning'),
      ],
    });
    store.replaceFileDiagnostics('api-1', {
      'provider.api': [createDiagnostic('i-1', 'api-1', 'info')],
    });

    expect(store.getFileDiagnostics('page-1')).toHaveLength(2);
    expect(store.getFileDiagnostics('api-1')).toHaveLength(1);
    expect(store.getSummary()).toMatchObject({
      errors: 1,
      warnings: 1,
      infos: 1,
      total: 3,
    });
  });

  it('可投影为 method/action/field 三级错误映射', () => {
    const store = useDiagnosticStore.getState();

    store.replaceFileDiagnostics('page-1', {
      'provider.page': [
        createAnchoredDiagnostic('e-1', {
          methodKey: 'query',
          actionPath: '0',
          fieldKey: 'key',
        }),
        createAnchoredDiagnostic('e-2', {
          methodKey: 'query',
          actionPath: '0',
          fieldKey: 'key',
        }),
        createAnchoredDiagnostic('e-3', {
          methodKey: 'query',
          actionPath: '1.onSuccess.0',
          fieldKey: 'value',
        }),
      ],
    });

    const projection = store.getFileProjection('page-1');
    expect(projection.fileErrorCount).toBe(3);
    expect(projection.methodErrorCount.query).toBe(3);
    expect(projection.actionErrorCount.query?.['0']).toBe(2);
    expect(projection.actionErrorCount.query?.['1.onSuccess.0']).toBe(1);
    expect(projection.fieldErrorCount.query?.['0']?.key).toBe(2);
    expect(projection.firstActionPathByMethod.query).toBe('0');
    expect(projection.fieldFirstMessage.query?.['0']?.key).toContain('diagnostic:e-1');
  });

  it('可同时投影组件节点错误与方法错误', () => {
    const store = useDiagnosticStore.getState();

    store.replaceFileDiagnostics('page-1', {
      'provider.page': [
        createAnchoredDiagnostic('component-1', {
          nodeId: 'body.0.children.3',
          fieldKey: 'gatewayFileId',
        }),
        createAnchoredDiagnostic('method-1', {
          methodKey: 'handleBatchApprove',
          actionPath: '0.else.0.onOk.1',
          fieldKey: 'gatewayFileId',
        }),
        createAnchoredDiagnostic('method-2', {
          methodKey: 'handleBatchReject',
          actionPath: '0.else.0.onOk.1',
          fieldKey: 'gatewayFileId',
        }),
      ],
    });

    const projection = store.getFileProjection('page-1');
    expect(projection.fileErrorCount).toBe(3);
    expect(projection.nodeErrorCount['body.0.children.3']).toBe(1);
    expect(projection.nodeFirstMessage['body.0.children.3']).toContain('diagnostic:component-1');
    expect(projection.methodErrorCount.handleBatchApprove).toBe(1);
    expect(projection.methodErrorCount.handleBatchReject).toBe(1);
    expect(projection.hasComponentErrors).toBe(true);
  });
});
