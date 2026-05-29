import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Database, FileCode2, Loader2, XCircle } from 'lucide-react';
import { contextValueSchemaToTypeScript, inferContextValueSchemaFromValue } from '@shenbi/schema';
import { useExecutionStore, type GatewayDebugDraft } from '../store/executionStore';
import {
  GatewayDebugRequestFields,
  GatewayDebugRunButton,
  GatewayDebugRequestToolbar,
  useGatewayDebugRequestController,
} from './GatewayDebugRequestForm';

export function ExecutionOutput() {
  const {
    lastResult,
    isRunning,
    debugTarget,
    debugDraft,
    setDebugDraft,
    requestDirectExecute,
    setFocusedNodeId,
    requestApplyResponseSchema,
  } = useExecutionStore();

  const [selectedLogIndex, setSelectedLogIndex] = useState<number>(-1);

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
    setSelectedLogIndex(-1);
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

  const handleStepClick = (log: any, index: number) => {
    setSelectedLogIndex(index);
    setFocusedNodeId(log.nodeId);
  };

  const selectedStepData = useMemo(() => {
    if (!lastResult || selectedLogIndex < 0) {
      return null;
    }
    const currLog = lastResult.logs[selectedLogIndex];
    if (!currLog) {
      return null;
    }
    if (currLog.kind === 'end') {
      return {
        title: `${currLog.nodeLabel} - 网关最终 HTTP 返回数据`,
        data: lastResult.data,
        emptyText: '',
        tone: 'blue',
      };
    }

    const currSnapshot = currLog.snapshot || {};
    const prevSnapshot =
      selectedLogIndex > 0 ? lastResult.logs[selectedLogIndex - 1]?.snapshot || {} : {};
    const diff: Record<string, any> = {};
    for (const key in currSnapshot) {
      if (JSON.stringify(currSnapshot[key]) !== JSON.stringify(prevSnapshot[key])) {
        diff[key] = currSnapshot[key];
      }
    }
    const hasDiff = Object.keys(diff).length > 0;

    return {
      title: `${currLog.nodeLabel} - ${selectedLogIndex === 0 ? '初始' : '产出'}数据`,
      data: diff,
      emptyText: hasDiff ? '' : '无新数据产出 (当前节点仅进行查阅/执行流控制)',
      tone: 'emerald',
    };
  }, [lastResult, selectedLogIndex]);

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

      <div className="flex-1 flex overflow-hidden">
        <div className="flex-1 flex flex-col border-r border-border-ide overflow-hidden">
          <GatewayDebugRequestFields controller={debugRequestController} />
        </div>

        <div
          role="region"
          aria-label="运行结果"
          className="w-[430px] flex flex-col overflow-hidden bg-bg-panel"
        >
          <div className="flex min-h-[40px] shrink-0 items-center gap-2 border-b border-border-ide bg-bg-activity-bar px-3 py-1.5">
            <div className="min-w-0 flex-1 truncate text-[12px] font-semibold text-text-secondary">
              运行结果
            </div>
            {!lastResult && !isRunning && (
              <span className="shrink-0 text-[11px] text-text-muted">等待执行</span>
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

          <div className="flex-1 overflow-auto bg-[#1e1e1e] p-3 text-[#ce9178]">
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
              <div className="space-y-4">
                <ResultBlock
                  icon={<CheckCircle2 size={14} className="text-emerald-500" />}
                  title="最终 HTTP 返回数据 (Response Payload)"
                >
                  <pre className="max-h-[280px] overflow-auto rounded border border-white/5 bg-black/20 p-3 font-mono text-[12px] leading-5 text-emerald-400">
                    {JSON.stringify(lastResult.data, null, 2)}
                  </pre>
                </ResultBlock>

                <ResultBlock
                  icon={<Database size={14} className="text-primary" />}
                  title="网关执行流完整上下文 (Variables Snapshot)"
                >
                  <pre className="max-h-[220px] overflow-auto rounded border border-white/5 bg-black/20 p-3 font-mono text-[12px] leading-5 text-[#ce9178] opacity-80">
                    {JSON.stringify(
                      lastResult.logs[lastResult.logs.length - 1]?.snapshot || {},
                      null,
                      2,
                    )}
                  </pre>
                </ResultBlock>

                {selectedStepData && (
                  <ResultBlock
                    icon={
                      <span
                        className={`h-2 w-2 rounded-full ${
                          selectedStepData.tone === 'blue' ? 'bg-blue-500' : 'bg-emerald-500'
                        }`}
                      />
                    }
                    title={selectedStepData.title}
                  >
                    {selectedStepData.emptyText ? (
                      <div className="rounded border border-white/5 bg-black/20 px-3 py-4 text-center text-[12px] italic text-text-muted">
                        {selectedStepData.emptyText}
                      </div>
                    ) : (
                      <pre
                        className={`max-h-[220px] overflow-auto rounded border border-white/5 bg-black/20 p-3 font-mono text-[12px] leading-5 ${
                          selectedStepData.tone === 'blue' ? 'text-blue-400' : 'text-emerald-400'
                        }`}
                      >
                        {JSON.stringify(selectedStepData.data, null, 2)}
                      </pre>
                    )}
                  </ResultBlock>
                )}

                {responseSchema && (
                  <ResultBlock
                    icon={<FileCode2 size={14} className="text-primary" />}
                    title="Response 类型预览"
                  >
                    <pre className="max-h-[220px] overflow-auto rounded border border-white/5 bg-black/20 p-3 font-mono text-[12px] leading-5 text-[#dcdcaa]">
                      {contextValueSchemaToTypeScript(responseSchema)}
                    </pre>
                  </ResultBlock>
                )}

                <ResultBlock title="Execution Trace">
                  <div className="space-y-1">
                    {lastResult.logs.map((log: any, i: number) => {
                      const active = selectedLogIndex === i;
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() => handleStepClick(log, i)}
                          className={`flex w-full gap-2 rounded border-b border-white/5 p-1.5 text-left transition-colors last:border-0 ${
                            active
                              ? 'bg-primary/20 outline outline-1 outline-primary/50 hover:bg-primary/30'
                              : 'hover:bg-white/5'
                          }`}
                        >
                          <span className="w-[36px] shrink-0 text-right text-text-muted opacity-70">
                            +{log.duration}ms
                          </span>
                          <span className="flex min-w-0 flex-col">
                            <span
                              className={`${active ? 'text-primary' : 'text-[#569cd6]'} text-[11px] font-bold`}
                            >
                              [{log.nodeLabel}]
                            </span>
                            <span className="break-all whitespace-pre-wrap text-[11px] leading-relaxed text-text-primary">
                              {log.message}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </ResultBlock>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ResultBlock({
  icon,
  title,
  children,
}: {
  icon?: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-2 flex select-none items-center gap-2 border-b border-white/10 pb-2 font-medium text-text-primary">
        {icon}
        <span className="min-w-0 truncate">{title}</span>
      </div>
      {children}
    </section>
  );
}
