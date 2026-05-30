import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_GATEWAY_DEBUG_DRAFT, useExecutionStore } from '@shenbi/editor-ui';
import { GatewayTestPanel } from './GatewayTestPanel';
import type { GatewayHostAdapter } from '../gateway-host-adapter';
import type { GatewayDocumentSchema } from '../types';

function createDocument(): GatewayDocumentSchema {
  return {
    id: 'api-post',
    name: 'Post API',
    type: 'api-gateway',
    nodes: [],
    edges: [],
    meta: {
      taskType: 'P',
      routeUrl: '/orders',
      requestBodyType: 'obj',
    },
  };
}

function resetExecutionStore() {
  useExecutionStore.setState({
    isRunning: false,
    lastResult: null,
    activeExecutionTargetKey: '',
    lastResultTargetKey: '',
    showOutput: false,
    openTestPanelId: 0,
    directExecuteId: 0,
    debugTarget: null,
    debugDraft: DEFAULT_GATEWAY_DEBUG_DRAFT,
    lastRequestParams: { query: '{}', body: '{}' },
    focusedNodeId: null,
    runTargetNodeId: null,
    responseSchemaApplyRequest: null,
  });
}

describe('GatewayTestPanel', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetExecutionStore();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    resetExecutionStore();
  });

  it('按新的调试草稿构造 HTTP 请求', async () => {
    const executeDocument = vi.fn().mockResolvedValue({
      status: 200,
      data: { ok: true },
      logs: [],
      duration: 10,
    });
    const hostAdapter: GatewayHostAdapter = {
      fileId: 'api-post',
      fileName: 'Post API',
      loadDocument: vi.fn(),
      saveDocument: vi.fn(),
      executeDocument,
      notifyError: vi.fn(),
    };

    render(
      <GatewayTestPanel
        document={createDocument() as any}
        fileId="api-post"
        hostAdapter={hostAdapter}
        onClose={vi.fn()}
      />,
    );

    fireEvent.blur(await screen.findByLabelText('Body JSON Key'), {
      target: { value: 'name' },
    });
    fireEvent.change(screen.getByLabelText('Body JSON Value'), {
      target: { value: 'demo' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Query Params' }));
    fireEvent.blur(await screen.findByLabelText('Query Params Key'), {
      target: { value: 'pageNo' },
    });
    fireEvent.change(screen.getByLabelText('Query Params Value'), {
      target: { value: '1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /开始运行/ }));

    await waitFor(() => expect(executeDocument).toHaveBeenCalledTimes(1));
    const [request, options] = executeDocument.mock.calls[0]!;
    expect(request).toMatchObject({
      method: 'POST',
      path: '/orders',
      query: { pageNo: '1' },
      params: {},
      body: { name: 'demo' },
      headers: {},
    });
    expect(options).toMatchObject({
      mode: 'debug',
      method: 'POST',
      query: { pageNo: '1' },
      headers: {},
    });
  });

  it('POST 调试可按 FormData 构造请求', async () => {
    const executeDocument = vi.fn().mockResolvedValue({
      status: 200,
      data: { ok: true },
      logs: [],
      duration: 10,
    });
    const hostAdapter: GatewayHostAdapter = {
      fileId: 'api-post',
      fileName: 'Post API',
      loadDocument: vi.fn(),
      saveDocument: vi.fn(),
      executeDocument,
      notifyError: vi.fn(),
    };

    render(
      <GatewayTestPanel
        document={createDocument() as any}
        fileId="api-post"
        hostAdapter={hostAdapter}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'FormData' }));
    fireEvent.blur(await screen.findByLabelText('FormData Key'), {
      target: { value: 'name' },
    });
    fireEvent.change(screen.getByLabelText('FormData Value'), {
      target: { value: 'demo' },
    });
    fireEvent.click(screen.getByRole('button', { name: /开始运行/ }));

    await waitFor(() => expect(executeDocument).toHaveBeenCalledTimes(1));
    const [request, options] = executeDocument.mock.calls[0]!;
    expect(request).toMatchObject({
      method: 'POST',
      bodyMode: 'formData',
      body: { name: 'demo' },
      formData: { name: 'demo' },
    });
    expect(options).toMatchObject({
      bodyMode: 'formData',
      formData: { name: 'demo' },
    });
  });
});
