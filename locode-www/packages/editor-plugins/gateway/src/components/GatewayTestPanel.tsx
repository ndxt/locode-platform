import { useCurrentLocale } from '@shenbi/i18n';
import { gatewayText } from '../i18n';
import { getDebugFileGeneration, isDebugGenerationCurrent } from '@shenbi/editor-ui';
import React, { useMemo, useState } from 'react';
import { FastForward, Play, Square, StepForward, X } from 'lucide-react';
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

function debugSessionStateToExecutionResult(state: Record<string, unknown>, duration: number) {
  return {
    status: state.status === 'error' ? 500 : 200,
    data: state,
    logs: [],
    duration,
  };
}

function isTerminalDebugSessionState(state: Record<string, unknown>): boolean {
  return state.status === 'completed' || state.status === 'stopped' || state.status === 'error';
}

export function GatewayTestPanel({
  document,
  fileId,
  hostAdapter,
  onClose,
}: GatewayTestPanelProps) {
  useCurrentLocale();
  const { startExecution, setExecutionResult, debugDraft, setDebugDraft, runTargetNodeId } =
    useExecutionStore();
  const recordGatewayExecutionResult = useRuntimeLogStore(
    (state) => state.recordGatewayExecutionResult,
  );
  const [running, setRunning] = useState(false);
  const [debugSessionId, setDebugSessionId] = useState<string | null>(null);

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
      get unsupportedReason() {
        return !canHttpDebug
          ? gatewayText('debug.unsupportedType', { type: taskType ?? 'unknown' })
          : isFileBodyDebug
            ? gatewayText('debug.uploadUnsupported')
            : undefined;
      },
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

  const buildDebugRequest = (draft: GatewayDebugDraft) => {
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
    return { req, query, params, body, bodyMode, formData, headers, cookies };
  };

  const handleRun = async (draft: GatewayDebugDraft) => {
    const debugGeneration = getDebugFileGeneration(fileId ?? document.id);
    if (!debugTarget.canRun) return;

    setDebugDraft(draft);
    setRunning(true);
    startExecution(debugTarget);

    try {
      const { req, query, params, body, bodyMode, formData, headers, cookies } =
        buildDebugRequest(draft);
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
      if (!isDebugGenerationCurrent(fileId ?? document.id, debugGeneration)) return;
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
      if (!isDebugGenerationCurrent(fileId ?? document.id, debugGeneration)) return;
      setExecutionResult(errorResult as any, debugTarget);
      recordGatewayExecutionResult(fileId ?? document.id, errorResult as any, {
        gatewayFileId: fileId ?? document.id,
      });
      onClose();
    } finally {
      setRunning(false);
    }
  };

  const handleStartDebugSession = async (draft: GatewayDebugDraft) => {
    const debugGeneration = getDebugFileGeneration(fileId ?? document.id);
    if (!hostAdapter?.startDebugSession || !debugTarget.canRun) {
      return;
    }
    setDebugDraft(draft);
    setRunning(true);
    startExecution(debugTarget);
    const startedAt = Date.now();
    try {
      const { req, query, params, body, bodyMode, formData, headers, cookies } =
        buildDebugRequest(draft);
      const state = await hostAdapter.startDebugSession(req as unknown as Record<string, unknown>, {
        mode: 'debug',
        method,
        query,
        params,
        headers,
        cookies,
        bodyMode,
        ...(formData ? { formData } : {}),
        ...(runTargetNodeId ? { runTargetNodeId, breakpoints: [runTargetNodeId] } : {}),
      });
      const stateRecord = state as Record<string, unknown>;
      const sessionId = typeof state.sessionId === 'string' ? state.sessionId : null;
      setDebugSessionId(sessionId && !isTerminalDebugSessionState(stateRecord) ? sessionId : null);
      const result = debugSessionStateToExecutionResult(stateRecord, Date.now() - startedAt);
      if (!isDebugGenerationCurrent(fileId ?? document.id, debugGeneration)) return;
      setExecutionResult(result as any, debugTarget);
      recordGatewayExecutionResult(fileId ?? document.id, result as any, {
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
    } catch (err) {
      const errorResult = {
        status: 500,
        data: { error: String(err) },
        logs: [],
        duration: Date.now() - startedAt,
      };
      if (!isDebugGenerationCurrent(fileId ?? document.id, debugGeneration)) return;
      setExecutionResult(errorResult as any, debugTarget);
    } finally {
      setRunning(false);
    }
  };

  const handleDebugCommand = async (command: 'continue' | 'stepInto' | 'stop') => {
    const debugGeneration = getDebugFileGeneration(fileId ?? document.id);
    if (!debugSessionId || !hostAdapter?.sendDebugCommand) {
      return;
    }
    setRunning(true);
    startExecution(debugTarget);
    const startedAt = Date.now();
    try {
      const state =
        command === 'stop' && hostAdapter.stopDebugSession
          ? await hostAdapter.stopDebugSession(debugSessionId)
          : await hostAdapter.sendDebugCommand(debugSessionId, { command });
      const stateRecord = state as Record<string, unknown>;
      setDebugSessionId(isTerminalDebugSessionState(stateRecord) ? null : debugSessionId);
      if (!isDebugGenerationCurrent(fileId ?? document.id, debugGeneration)) return;
      setExecutionResult(
        debugSessionStateToExecutionResult(stateRecord, Date.now() - startedAt) as any,
        debugTarget,
      );
    } catch (err) {
      if (!isDebugGenerationCurrent(fileId ?? document.id, debugGeneration)) return;
      setExecutionResult(
        {
          status: 500,
          data: { error: String(err) },
          logs: [],
          duration: Date.now() - startedAt,
        } as any,
        debugTarget,
      );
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
            <span>{gatewayText('debug.console', { method, path })}</span>
          </div>
          <button
            className="gateway-test-panel__close"
            onClick={onClose}
            aria-label={gatewayText('common.close')}
            title={gatewayText('common.close')}
          >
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
          {hostAdapter?.startDebugSession && debugTarget.canRun && (
            <div className="gateway-test-panel__debug-session-actions">
              <button
                type="button"
                className="gateway-test-panel__debug-session-btn"
                disabled={running}
                onClick={() => handleStartDebugSession(debugDraft)}
                title={gatewayText('debug.startStepSession')}
              >
                <Play size={14} />
                <span>{gatewayText('debug.step')}</span>
              </button>
              <button
                type="button"
                className="gateway-test-panel__debug-session-btn"
                disabled={running || !debugSessionId}
                onClick={() => handleDebugCommand('stepInto')}
                title={gatewayText('debug.nextTitle')}
              >
                <StepForward size={14} />
                <span>{gatewayText('debug.next')}</span>
              </button>
              <button
                type="button"
                className="gateway-test-panel__debug-session-btn"
                disabled={running || !debugSessionId}
                onClick={() => handleDebugCommand('continue')}
                title={gatewayText('debug.continueTitle')}
              >
                <FastForward size={14} />
                <span>{gatewayText('debug.continue')}</span>
              </button>
              <button
                type="button"
                className="gateway-test-panel__debug-session-btn"
                disabled={running || !debugSessionId}
                onClick={() => handleDebugCommand('stop')}
                title={gatewayText('debug.stopTitle')}
              >
                <Square size={14} />
                <span>{gatewayText('debug.stop')}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
