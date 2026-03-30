import React, { useState, useEffect } from 'react';
import { Terminal, Clock, Box, CheckCircle2, XCircle, Play, Loader2, Sliders, Target, Database } from 'lucide-react';
import { useExecutionStore } from '../store/executionStore';

export function ExecutionOutput() {
  const { 
    lastResult, 
    isRunning, 
    lastRequestParams,
    setLastRequestParams,
    requestDirectExecute,
    focusedNodeId,
    setFocusedNodeId
  } = useExecutionStore();

  const [activeTab, setActiveTab] = useState<'params' | 'step' | 'all'>('params');
  const [selectedLogIndex, setSelectedLogIndex] = useState<number>(-1);

  // Local state for editing request params before running
  const [queryDraft, setQueryDraft] = useState(lastRequestParams.query);
  const [bodyDraft, setBodyDraft] = useState(lastRequestParams.body);
  const [errorObj, setErrorObj] = useState<Record<string, string>>({});

  // Sync drafts when external params change
  useEffect(() => {
    setQueryDraft(lastRequestParams.query);
    setBodyDraft(lastRequestParams.body);
  }, [lastRequestParams]);

  const handleRun = () => {
    const newErrors: Record<string, string> = {};
    try {
      JSON.parse(queryDraft || '{}');
    } catch {
      newErrors.query = 'query JSON 格式错误';
    }
    try {
      JSON.parse(bodyDraft || '{}');
    } catch {
      newErrors.body = 'body JSON 格式错误';
    }
    setErrorObj(newErrors);
    if (Object.keys(newErrors).length > 0) return;

    setLastRequestParams({ query: queryDraft, body: bodyDraft });
    requestDirectExecute();
    setActiveTab('all');
    setSelectedLogIndex(-1);
    setFocusedNodeId(null);
  };

  const handleStepClick = (log: any, index: number) => {
    setSelectedLogIndex(index);
    setActiveTab('step');
    setFocusedNodeId(log.nodeId);
  };

  // If running, we show a nice loader
  if (isRunning) {
    return (
      <div className="flex h-full items-center justify-center text-text-muted animate-pulse">
        <Loader2 size={18} className="mr-2 animate-spin" />
        <span>Gateway 模拟执行中...</span>
      </div>
    );
  }

  const isError = lastResult && lastResult.status >= 400;

  return (
    <div className="flex flex-col h-full bg-bg-canvas font-mono text-[12px] overflow-hidden">
      {/* Header Info */}
      <div className="flex items-center gap-4 px-4 py-2 bg-bg-panel border-b border-border-ide shrink-0">
        <div className="flex items-center gap-1.5 min-w-[120px]">
          {lastResult ? (
            <>
              {isError ? <XCircle size={14} className="text-red-500" /> : <CheckCircle2 size={14} className="text-emerald-500" />}
              <span className={`font-bold ${isError ? 'text-red-500' : 'text-emerald-500'}`}>
                HTTP {lastResult.status}
              </span>
            </>
          ) : (
             <span className="text-text-muted flex items-center gap-1"><Box size={14} /> 准备就绪</span>
          )}
        </div>
        {lastResult && (
          <div className="flex items-center gap-1.5 text-text-muted">
            <Clock size={14} />
            <span>{lastResult.duration}ms</span>
          </div>
        )}
        <div className="flex-1" />
        {lastResult && (
          <button
            onClick={() => useExecutionStore.getState().clearResult()}
            className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-medium rounded transition-colors border text-red-500/90 border-red-900/40 hover:bg-red-500/10 hover:border-red-500/60"
            title="清空执行数据，停止调试轨迹渲染"
          >
            <XCircle size={13} />
            退出调试视角
          </button>
        )}
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Left Pane - Tabs & Content */}
        <div className="flex-1 flex flex-col border-r border-border-ide overflow-hidden">
          {/* Tab Header */}
          <div className="flex px-1 pt-1 overflow-x-auto bg-bg-activity-bar border-b border-border-ide shrink-0">
            <DebuggerTab 
              icon={Sliders}
              label="参数" 
              active={activeTab === 'params'} 
              onClick={() => setActiveTab('params')} 
            />
            <DebuggerTab 
              icon={Target}
              label="当前步骤数据" 
              active={activeTab === 'step'} 
              onClick={() => setActiveTab('step')} 
              disabled={!lastResult}
            />
            <DebuggerTab 
              icon={Database}
              label="全部节点数据" 
              active={activeTab === 'all'} 
              onClick={() => setActiveTab('all')} 
              disabled={!lastResult}
            />
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-auto bg-[#1e1e1e] text-[#ce9178] relative">
            {activeTab === 'params' && (
              <div className="p-4 flex flex-col h-full font-sans text-text-primary bg-bg-panel">
                <div className="flex-1 overflow-y-auto space-y-4">
                  <div>
                    <div className="text-[12px] font-bold text-text-secondary mb-1">请求参数 (Query JSON)</div>
                    <textarea 
                      className="w-full bg-bg-canvas border border-border-ide p-2 rounded text-[12px] font-mono focus:border-primary outline-none text-[#ce9178]"
                      rows={4}
                      value={queryDraft}
                      onChange={(e) => setQueryDraft(e.target.value)}
                      spellCheck={false}
                    />
                    {errorObj.query && <div className="text-red-500 mt-1">{errorObj.query}</div>}
                  </div>
                  <div>
                    <div className="text-[12px] font-bold text-text-secondary mb-1">请求体 (Body JSON)</div>
                    <textarea 
                      className="w-full bg-bg-canvas border border-border-ide p-2 rounded text-[12px] font-mono focus:border-primary outline-none text-[#ce9178]"
                      rows={6}
                      value={bodyDraft}
                      onChange={(e) => setBodyDraft(e.target.value)}
                      spellCheck={false}
                    />
                    {errorObj.body && <div className="text-red-500 mt-1">{errorObj.body}</div>}
                  </div>
                </div>
                <div className="pt-3 border-t border-border-ide shrink-0">
                  <button 
                    onClick={handleRun}
                    className="flex items-center justify-center gap-1.5 w-full bg-primary hover:bg-primary-hover active:bg-primary-active text-white py-1.5 rounded disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <Play size={14} fill="currentColor" /> 开始运行
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'step' && lastResult && (
               <div className="p-4 flex flex-col gap-4">
                 {selectedLogIndex >= 0 ? (() => {
                   const currLog = lastResult.logs[selectedLogIndex];
                   if (!currLog) return null;

                   // Special handling for the End target node to show return payload instead of diff
                   if (currLog.kind === 'end') {
                     return (
                       <div>
                         <div className="text-text-primary mb-2 select-none border-b border-white/10 pb-2 flex items-center gap-2 font-medium">
                           <span className="w-2 h-2 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.8)]"></span>
                           {currLog.nodeLabel} - 网关最终 HTTP 返回数据:
                         </div>
                         <pre className="font-mono text-[13px] whitespace-pre-wrap text-blue-400 opacity-90 mt-4 bg-black/20 p-4 rounded-lg border border-white/5">
                            {JSON.stringify(lastResult.data, null, 2)}
                         </pre>
                       </div>
                     );
                   }

                   const currSnapshot = currLog.snapshot || {};
                   const prevSnapshot = selectedLogIndex > 0 ? (lastResult.logs[selectedLogIndex - 1]?.snapshot || {}) : {};
                   
                    const diff: Record<string, any> = {};
                   for (const key in currSnapshot) {
                     if (JSON.stringify(currSnapshot[key]) !== JSON.stringify(prevSnapshot[key])) {
                       diff[key] = currSnapshot[key];
                     }
                   }
                   
                   const hasDiff = Object.keys(diff).length > 0;

                   return (
                     <>
                       <div>
                         <div className="text-text-primary mb-2 select-none border-b border-white/10 pb-2 flex items-center gap-2 font-medium">
                           <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]"></span>
                           {lastResult.logs[selectedLogIndex]?.nodeLabel} - 本步骤 {selectedLogIndex === 0 ? '初始' : '产出'}数据:
                         </div>
                         {hasDiff ? (
                           <pre className="font-mono text-[13px] whitespace-pre-wrap text-emerald-400 opacity-90 mt-4 bg-black/20 p-4 rounded-lg border border-white/5">
                              {JSON.stringify(diff, null, 2)}
                           </pre>
                         ) : (
                           <div className="text-text-muted italic text-[13px] py-4 flex items-center justify-center opacity-60">
                             无新数据产出 (当前节点仅进行查阅/执行流控制)
                           </div>
                         )}
                       </div>
                     </>
                   );
                 })() : (
                   <div className="text-text-muted italic flex items-center justify-center h-full">
                      请在右侧点击执行轨迹中的某个步骤以查看局部数据
                   </div>
                 )}
               </div>
            )}

            {activeTab === 'all' && lastResult && (
               <div className="p-4 flex flex-col gap-6">
                 <div>
                   <div className="text-text-primary mb-2 select-none border-b border-white/10 pb-2 flex items-center gap-2 font-medium">
                     <Database size={14} className="text-primary" />
                     网关执行流完整上下文 (Variables Snapshot)
                   </div>
                   <pre className="font-mono text-[13px] whitespace-pre-wrap text-[#ce9178] opacity-80 mt-4 bg-black/20 p-4 rounded-lg border border-white/5 max-h-[300px] overflow-y-auto">
                      {JSON.stringify(lastResult.logs[lastResult.logs.length - 1]?.snapshot || {}, null, 2)}
                   </pre>
                 </div>
                 
                 <div>
                   <div className="text-text-primary mb-2 select-none border-b border-white/10 pb-2 flex items-center gap-2 font-medium">
                     <CheckCircle2 size={14} className="text-emerald-500" />
                     最终 HTTP 返回数据 (Response Payload)
                   </div>
                   <pre className="font-mono text-[13px] whitespace-pre-wrap text-emerald-400 opacity-90 mt-4 bg-black/20 p-4 rounded-lg border border-white/5">
                      {JSON.stringify(lastResult.data, null, 2)}
                   </pre>
                 </div>
               </div>
            )}
          </div>
        </div>

        {/* Trace Logs */}
        <div className="w-[350px] flex flex-col overflow-hidden bg-bg-panel">
          <div className="px-3 py-1 bg-bg-activity-bar text-[11px] font-bold text-text-secondary uppercase tracking-tight opacity-80 border-b border-border-ide select-none">
            Execution Trace
          </div>
          <div className="flex-1 overflow-auto p-2 space-y-1">
            {!lastResult && (
               <div className="text-text-muted italic p-4 text-center">执行后展示详情...</div>
            )}
            {lastResult?.logs.map((log: any, i: number) => {
              const active = selectedLogIndex === i;
              return (
                <div 
                  key={i} 
                  onClick={() => handleStepClick(log, i)}
                  className={`
                    flex gap-2 p-1.5 rounded transition-colors border-b border-white/5 last:border-0 cursor-pointer select-none
                    ${active ? 'bg-primary/20 hover:bg-primary/30 outline outline-1 outline-primary/50' : 'hover:bg-white/5'}
                  `}
                >
                  <span className="text-text-muted w-[36px] shrink-0 text-right opacity-70">+{log.duration}ms</span>
                  <div className="flex flex-col min-w-0">
                    <span className={`${active ? 'text-primary' : 'text-[#569cd6]'} font-bold text-[11px]`}>[{log.nodeLabel}]</span>
                    <span className="text-text-primary break-all leading-relaxed whitespace-pre-wrap text-[11px]">{log.message}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function DebuggerTab({ label, icon: Icon, active, disabled, onClick }: { label: string, icon: React.ElementType, active: boolean, disabled?: boolean, onClick: () => void }) {
  return (
    <button
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className={`
        flex items-center gap-1.5 px-4 py-2 text-[12px] font-medium border-b-2 transition-all duration-200
        ${disabled ? 'opacity-30 cursor-not-allowed border-transparent text-text-secondary' : 
          active ? 'border-primary text-text-inverse bg-bg-panel/80' : 'border-transparent text-text-secondary hover:text-text-primary hover:bg-white/5 cursor-pointer'}
      `}
    >
      <Icon size={14} className={active ? 'text-primary' : 'opacity-70'} />
      {label}
    </button>
  );
}
