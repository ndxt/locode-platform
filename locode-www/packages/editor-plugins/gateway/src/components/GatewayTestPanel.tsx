import React, { useMemo, useState } from 'react';
import { Play, X } from 'lucide-react';
import { createGatewayRuntime, type GatewayDocument, type GatewayRequest } from '@shenbi/engine';
import {
  GatewayDebugRequestForm,
  useExecutionStore,
  useRuntimeLogStore,
  type GatewayDebugDraft,
  type GatewayDebugTarget,
} from '@shenbi/editor-ui';
import type { GatewayHostAdapter } from '../gateway-host-adapter';
import {
  applyGatewayMetaToDocument,
  getGatewayDebugHttpMethod,
  getGatewayRouteUrl,
  isHttpGatewayTaskType,
} from '../backend-flow';
import { inferGatewayInputSchema } from '../gateway-context';

export interface GatewayTestPanelProps {
  document: GatewayDocument;
  fileId?: string;
  hostAdapter?: GatewayHostAdapter;
  onClose: () => void;
}

function parseJsonObject(source: string): Record<string, unknown> {
  const parsed = JSON.parse(source || '{}') as unknown;
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
}

function stringifyRecordValues(record: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [
      key,
      typeof value === 'string' ? value : value == null ? '' : String(value),
    ]),
  );
}

function parseJsonStringRecord(source: string): Record<string, string> {
  return stringifyRecordValues(parseJsonObject(source));
}

function parseJsonValue(source: string): unknown {
  return JSON.parse(source || '{}') as unknown;
}

export function GatewayTestPanel({
  document,
  fileId,
  hostAdapter,
  onClose,
}: GatewayTestPanelProps) {
  const { startExecution, setExecutionResult, debugDraft, setDebugDraft, runTargetNodeId } =
    useExecutionStore();
  const recordGatewayExecutionResult = useRuntimeLogStore(
    (state) => state.recordGatewayExecutionResult,
  );
  const [running, setRunning] = useState(false);

  const normalizedDocument = useMemo(() => applyGatewayMetaToDocument(document as any), [document]);
  const httpMethod = getGatewayDebugHttpMethod(normalizedDocument);
  const method = httpMethod || 'GET';
  const path = getGatewayRouteUrl(normalizedDocument);
  const taskType = normalizedDocument.meta?.taskType;
  const requestBodyType = normalizedDocument.meta?.requestBodyType ?? 'obj';
  const canHttpDebug = isHttpGatewayTaskType(taskType);
  const isFileBodyDebug = (taskType === 'P' || taskType === 'U') && requestBodyType === 'file';
  const debugTarget: GatewayDebugTarget = useMemo(
    () => ({
      fileId: fileId ?? document.id,
      fileName: document.name,
      taskType,
      ...(canHttpDebug ? { method } : {}),
      path,
      requestBodyType,
      paramsSchema: inferGatewayInputSchema(normalizedDocument as any),
      canRun: canHttpDebug && !isFileBodyDebug,
      ...(!canHttpDebug
        ? { unsupportedReason: `当前接口类型 ${taskType ?? 'unknown'} 暂未接入远端调试执行。` }
        : isFileBodyDebug
          ? { unsupportedReason: '文件上传调试暂未接入远端协议。' }
          : {}),
    }),
    [
      canHttpDebug,
      document.id,
      document.name,
      fileId,
      isFileBodyDebug,
      method,
      normalizedDocument,
      path,
      requestBodyType,
      taskType,
    ],
  );

  const handleRun = async (draft: GatewayDebugDraft) => {
    if (!debugTarget.canRun) return;

    const query = parseJsonStringRecord(draft.query);
    const shouldSendBody = method !== 'GET' && method !== 'DELETE';
    const bodyMode = shouldSendBody ? draft.bodyMode : 'json';
    const formData =
      shouldSendBody && bodyMode === 'formData' ? parseJsonStringRecord(draft.formData) : undefined;
    const body = shouldSendBody
      ? bodyMode === 'formData'
        ? formData
        : parseJsonValue(draft.body)
      : null;
    const headers = parseJsonStringRecord(draft.headers);
    const params = parseJsonStringRecord(draft.urlParams);
    const cookies = parseJsonStringRecord(draft.cookies);

    setDebugDraft(draft);
    setRunning(true);
    startExecution(debugTarget);

    try {
      const req: GatewayRequest = {
        method,
        path,
        query,
        params,
        bodyMode,
        body,
        ...(formData ? { formData } : {}),
        headers,
      };
      const res = hostAdapter?.executeDocument
        ? await hostAdapter.executeDocument(req as unknown as Record<string, unknown>, {
            mode: 'debug',
            method,
            query,
            headers,
            params,
            cookies,
            bodyMode,
            ...(formData ? { formData } : {}),
            ...(runTargetNodeId ? { runTargetNodeId } : {}),
          })
        : (() => {
            const runtime = createGatewayRuntime(normalizedDocument as any);
            return runtime.execute(req, runTargetNodeId || undefined);
          })();
      setExecutionResult(res as any, debugTarget);
      recordGatewayExecutionResult(fileId ?? document.id, res as any, {
        gatewayFileId: fileId ?? document.id,
        method,
        path,
        query,
        params,
        data: body,
        bodyMode,
        ...(formData ? { formData } : {}),
        headers,
        cookies,
      });
      onClose();
    } catch (err) {
      const errorResult = {
        status: 500,
        data: { error: String(err) },
        logs: [],
        duration: 0,
      };
      setExecutionResult(errorResult as any, debugTarget);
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
            <span>
              模拟测试控制台: {method} {path}
            </span>
          </div>
          <button className="gateway-test-panel__close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="gateway-test-panel__body">
          <GatewayDebugRequestForm
            target={debugTarget}
            draft={debugDraft}
            running={running}
            compact
            onDraftChange={setDebugDraft}
            onRun={handleRun}
          />
        </div>
      </div>
    </div>
  );
}
