import React, { useState, useMemo } from 'react';
import { Play, X, Loader2 } from 'lucide-react';
import { createGatewayRuntime, type GatewayDocument, type GatewayRequest } from '@shenbi/engine';
import { useExecutionStore, useRuntimeLogStore } from '@shenbi/editor-ui';
import type { GatewayHostAdapter } from '../gateway-host-adapter';
import { applyGatewayMetaToDocument, getGatewayDebugHttpMethod, getGatewayRouteUrl, isHttpGatewayTaskType } from '../backend-flow';

export interface GatewayTestPanelProps {
  document: GatewayDocument;
  fileId?: string;
  hostAdapter?: GatewayHostAdapter;
  onClose: () => void;
}

export function GatewayTestPanel({ document, fileId, hostAdapter, onClose }: GatewayTestPanelProps) {
  const { startExecution, setExecutionResult, lastRequestParams, setLastRequestParams, runTargetNodeId } = useExecutionStore();
  const recordGatewayExecutionResult = useRuntimeLogStore((state) => state.recordGatewayExecutionResult);
  const [running, setRunning] = useState(false);

  // Editor states initialized from the unified execution store cache
  const [queryJson, setQueryJson] = useState(lastRequestParams.query || '{}');
  const [bodyJson, setBodyJson] = useState(lastRequestParams.body || '{}');
  const [errorObj, setErrorObj] = useState<Record<string, string>>({});

  const normalizedDocument = useMemo(() => applyGatewayMetaToDocument(document as any), [document]);
  const method = getGatewayDebugHttpMethod(normalizedDocument) || 'GET';
  const path = getGatewayRouteUrl(normalizedDocument);
  const taskType = normalizedDocument.meta?.taskType;
  const canHttpDebug = isHttpGatewayTaskType(taskType);

  const handleRun = async () => {
    let query: Record<string, string> = {};
    let body: any = null;
    const newErrors: Record<string, string> = {};

    try {
      query = JSON.parse(queryJson || '{}');
    } catch {
      newErrors.query = 'query JSON 格式错误';
    }

    try {
      body = JSON.parse(bodyJson || '{}');
    } catch {
      newErrors.body = 'body JSON 格式错误';
    }

    setErrorObj(newErrors);
    if (Object.keys(newErrors).length > 0) return;
    if (!canHttpDebug) return;

    setLastRequestParams({ query: queryJson, body: bodyJson });
    setRunning(true);
    startExecution();

    try {
      const req: GatewayRequest = {
        method,
        path,
        query,
        params: {},
        body,
        headers: {},
      };
      const res = hostAdapter?.executeDocument
        ? await hostAdapter.executeDocument(
            req as unknown as Record<string, unknown>,
            {
              mode: 'debug',
              method,
              query: query as Record<string, unknown>,
              headers: {},
              ...(runTargetNodeId ? { runTargetNodeId } : {}),
            },
          )
        : (() => {
            const runtime = createGatewayRuntime(normalizedDocument as any);
            return runtime.execute(req, runTargetNodeId || undefined);
          })();
      setExecutionResult(res as any);
      recordGatewayExecutionResult(fileId ?? document.id, res as any, {
        gatewayFileId: fileId ?? document.id,
        method,
        path,
        query: query as Record<string, unknown>,
        data: body,
        headers: {},
      });
      onClose();
    } catch (err) {
      const errorResult = {
        status: 500,
        data: { error: String(err) },
        logs: [],
        duration: 0,
      };
      setExecutionResult(errorResult as any);
      recordGatewayExecutionResult(fileId ?? document.id, errorResult as any, {
        gatewayFileId: fileId ?? document.id,
      });
      onClose();
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="gateway-test-panel-overlay">
      <div className="gateway-test-panel">
        <div className="gateway-test-panel__header">
          <div className="gateway-test-panel__title">
            <Play size={16} />
            <span>模拟测试控制台: {method} {path}</span>
          </div>
          <button className="gateway-test-panel__close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="gateway-test-panel__body">
          <div className="gateway-test-panel__section">
            <h3 className="gateway-test-panel__section-title">请求参数 (Query)</h3>
            <textarea
              className="gateway-config__textarea gateway-config__textarea--code"
              value={queryJson}
              onChange={(e) => setQueryJson(e.target.value)}
              rows={4}
              spellCheck={false}
            />
            {errorObj.query && <div className="gateway-config__error">{errorObj.query}</div>}
          </div>

          {(method !== 'GET' && method !== 'DELETE') && (
            <div className="gateway-test-panel__section">
              <h3 className="gateway-test-panel__section-title">请求体 (Body)</h3>
              <textarea
                className="gateway-config__textarea gateway-config__textarea--code"
                value={bodyJson}
                onChange={(e) => setBodyJson(e.target.value)}
                rows={5}
                spellCheck={false}
              />
              {errorObj.body && <div className="gateway-config__error">{errorObj.body}</div>}
            </div>
          )}

          {!canHttpDebug && (
            <div className="gateway-config__error">
              当前接口类型 {taskType ?? 'unknown'} 不支持 HTTP 调试。
            </div>
          )}

          <div style={{ marginTop: 16 }}>
            <button
              className="gateway-test-panel__run-btn"
              onClick={handleRun}
              disabled={running || !canHttpDebug}
            >
              {running ? <><Loader2 size={14} className="animate-spin" /> 执行中...</> : <><Play size={14} /> 开始执行</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
