import { i18n, useCurrentLocale } from '@shenbi/i18n';
import React, { useMemo } from 'react';
import { CheckCircle2, Clock, FileCode2, Loader2, XCircle } from 'lucide-react';
import { inferContextValueSchemaFromValue } from '@shenbi/schema';
import { useExecutionStore, type GatewayDebugDraft } from '../store/executionStore';
import {
  GatewayDebugRequestFields,
  GatewayDebugRunButton,
  GatewayDebugRequestToolbar,
  useGatewayDebugRequestController,
} from './GatewayDebugRequestForm';
import { ResizableSplitPane } from './ResizableSplitPane';

export function ExecutionOutput() {
  useCurrentLocale();
  const {
    lastResult,
    resultTruncated,
    isRunning,
    debugTarget,
    debugDraft,
    setDebugDraft,
    requestDirectExecute,
    setFocusedNodeId,
    requestApplyResponseSchema,
  } = useExecutionStore();

  const isError = Boolean(lastResult && lastResult.status >= 400);
  const responseSchema = useMemo(() => {
    if (!lastResult || isError) {
      return undefined;
    }
    return inferContextValueSchemaFromValue(lastResult.data, {
      type: 'api-return',
      ...(debugTarget?.fileId ? { id: debugTarget.fileId } : {}),
      label: debugTarget?.fileName ?? debugTarget?.path ?? 'Response',
    });
  }, [debugTarget?.fileId, debugTarget?.fileName, debugTarget?.path, isError, lastResult]);

  const handleRun = (nextDraft: GatewayDebugDraft) => {
    setDebugDraft(nextDraft);
    requestDirectExecute();
    setFocusedNodeId(null);
  };

  const debugRequestController = useGatewayDebugRequestController({
    target: debugTarget,
    draft: debugDraft,
    onDraftChange: setDebugDraft,
    onRun: handleRun,
  });

  const handleApplyResponseSchema = () => {
    if (!responseSchema) {
      return;
    }
    requestApplyResponseSchema(responseSchema, debugTarget?.fileId);
  };

  return (
    <div className="flex flex-col h-full bg-bg-canvas font-mono text-[12px] overflow-hidden">
      {/* Header Info */}
      <div
        role="toolbar"
        aria-label={i18n.t('shellChrome.execution.controls', { ns: 'editorUi' })}
        className="flex min-h-[40px] items-center gap-3 px-3 py-1.5 bg-bg-panel border-b border-border-ide shrink-0"
      >
        <GatewayDebugRunButton
          controller={debugRequestController}
          running={isRunning}
          variant="header"
        />
        <GatewayDebugRequestToolbar
          controller={debugRequestController}
          running={isRunning}
          variant="header"
          showReason={false}
          showRun={false}
        />
      </div>

      <ResizableSplitPane
        defaultRightWidth={430}
        minLeftWidth={480}
        minRightWidth={320}
        resizerLabel={i18n.t('shellChrome.execution.resize', { ns: 'editorUi' })}
        className="gateway-debug-output-split overflow-hidden"
      >
        <div className="min-w-0 flex flex-col overflow-hidden">
          <GatewayDebugRequestFields controller={debugRequestController} />
        </div>

        <div
          role="region"
          aria-label={i18n.t('shellChrome.execution.result', { ns: 'editorUi' })}
          className="min-w-0 flex flex-col overflow-hidden bg-bg-panel"
        >
          <div className="flex min-h-[40px] shrink-0 items-center gap-2 border-b border-border-ide bg-bg-activity-bar px-3 py-1.5">
            <div className="min-w-0 flex-1 truncate text-[12px] font-semibold text-text-secondary">
              {i18n.t('shellChrome.execution.result', { ns: 'editorUi' })}
            </div>
            {!lastResult && !isRunning && (
              <span className="shrink-0 text-[11px] text-text-muted">
                {i18n.t('shellChrome.execution.waiting', { ns: 'editorUi' })}
              </span>
            )}
            {resultTruncated && (
              <div role="status">
                {i18n.t('shellChrome.execution.truncated', { ns: 'editorUi' })}
              </div>
            )}
            {lastResult && (
              <>
                <div className="flex shrink-0 items-center gap-1.5">
                  {isError ? (
                    <XCircle size={14} className="text-red-500" />
                  ) : (
                    <CheckCircle2 size={14} className="text-emerald-500" />
                  )}
                  <span className={`font-bold ${isError ? 'text-red-500' : 'text-emerald-500'}`}>
                    HTTP {lastResult.status}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 text-text-muted">
                  <Clock size={14} />
                  <span>{lastResult.duration}ms</span>
                </div>
              </>
            )}
            {responseSchema && (
              <button
                onClick={handleApplyResponseSchema}
                aria-label={i18n.t('shellChrome.execution.setResponse', { ns: 'editorUi' })}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-primary/40 text-primary transition-colors hover:bg-primary/10 hover:border-primary/70"
                title={i18n.t('shellChrome.execution.setResponseHint', { ns: 'editorUi' })}
              >
                <FileCode2 size={13} />
              </button>
            )}
            {lastResult && (
              <button
                onClick={() => useExecutionStore.getState().clearResult()}
                aria-label={i18n.t('shellChrome.execution.exit', { ns: 'editorUi' })}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-red-900/40 text-red-500/90 transition-colors hover:bg-red-500/10 hover:border-red-500/60"
                title={i18n.t('shellChrome.execution.exitHint', { ns: 'editorUi' })}
              >
                <XCircle size={13} />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-hidden bg-[#1e1e1e] p-3 text-[#ce9178]">
            {isRunning && (
              <div className="flex h-full items-center justify-center text-text-muted animate-pulse">
                <Loader2 size={18} className="mr-2 animate-spin" />
                <span>{i18n.t('shellChrome.execution.running', { ns: 'editorUi' })}</span>
              </div>
            )}

            {!isRunning && !lastResult && (
              <div className="flex h-full items-center justify-center text-text-muted italic">
                {i18n.t('shellChrome.execution.empty', { ns: 'editorUi' })}
              </div>
            )}

            {!isRunning && lastResult && (
              <pre
                aria-label={i18n.t('shellChrome.execution.data', { ns: 'editorUi' })}
                className="h-full min-h-0 overflow-auto rounded border border-white/5 bg-black/20 p-3 font-mono text-[12px] leading-5 text-emerald-400"
              >
                {JSON.stringify(lastResult.data, null, 2)}
              </pre>
            )}
          </div>
        </div>
      </ResizableSplitPane>
    </div>
  );
}
