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
        aria-label="调试控制栏"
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
        resizerLabel="调整运行结果宽度"
        className="gateway-debug-output-split overflow-hidden"
      >
        <div className="min-w-0 flex flex-col overflow-hidden">
          <GatewayDebugRequestFields controller={debugRequestController} />
        </div>

        <div
          role="region"
          aria-label="运行结果"
          className="min-w-0 flex flex-col overflow-hidden bg-bg-panel"
        >
          <div className="flex min-h-[40px] shrink-0 items-center gap-2 border-b border-border-ide bg-bg-activity-bar px-3 py-1.5">
            <div className="min-w-0 flex-1 truncate text-[12px] font-semibold text-text-secondary">
              运行结果
            </div>
            {!lastResult && !isRunning && (
              <span className="shrink-0 text-[11px] text-text-muted">等待执行</span>
            )}
            {resultTruncated && <div role="status">调试响应已截断，业务响应保持完整。</div>}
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
                aria-label="设为 Response 类型"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-primary/40 text-primary transition-colors hover:bg-primary/10 hover:border-primary/70"
                title="把本次返回数据结构写入当前接口 Response 类型"
              >
                <FileCode2 size={13} />
              </button>
            )}
            {lastResult && (
              <button
                onClick={() => useExecutionStore.getState().clearResult()}
                aria-label="退出调试视角"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-red-900/40 text-red-500/90 transition-colors hover:bg-red-500/10 hover:border-red-500/60"
                title="清空执行数据，停止调试轨迹渲染"
              >
                <XCircle size={13} />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-hidden bg-[#1e1e1e] p-3 text-[#ce9178]">
            {isRunning && (
              <div className="flex h-full items-center justify-center text-text-muted animate-pulse">
                <Loader2 size={18} className="mr-2 animate-spin" />
                <span>Gateway 模拟执行中...</span>
              </div>
            )}

            {!isRunning && !lastResult && (
              <div className="flex h-full items-center justify-center text-text-muted italic">
                执行后展示结果...
              </div>
            )}

            {!isRunning && lastResult && (
              <pre
                aria-label="返回数据"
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
