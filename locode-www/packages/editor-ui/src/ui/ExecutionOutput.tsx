import React, { useState, useEffect } from 'react';
import { Terminal, Clock, Box, CheckCircle2, XCircle, Play, Loader2 } from 'lucide-react';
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
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Left Pane - Tabs & Content */}
        <div className="flex-1 flex flex-col border-r border-border-ide overflow-hidden">
          {/* Tab Header */}
          <div className="flex px-3 bg-bg-activity-bar border-b border-border-ide shrink-0">
            <DebuggerTab 
              label="参数" 
              active={activeTab === 'params'} 
              onClick={() => setActiveTab('params')} 
            />
            <DebuggerTab 
              label="当前步骤数据" 
              active={activeTab === 'step'} 
              onClick={() => setActiveTab('step')} 
              disabled={!lastResult}
            />
            <DebuggerTab 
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
               <div className="p-4">
                 {selectedLogIndex >= 0 ? (
                   <>
                     <div className="text-text-muted mb-2 select-none border-b border-white/10 pb-2">
                       {lastResult.logs[selectedLogIndex]?.nodeLabel} 产生的上下文快照:
                     </div>
                     <pre className="font-mono text-[13px] whitespace-pre-wrap">
                        {JSON.stringify(lastResult.logs[selectedLogIndex]?.snapshot ?? {}, null, 2)}
                     </pre>
                   </>
                 ) : (
                   <div className="text-text-muted italic flex items-center justify-center h-full">
                      请在右侧点击执行轨迹中的某个步骤以查看局部数据
                   </div>
                 )}
               </div>
            )}

            {activeTab === 'all' && lastResult && (
               <div className="p-4">
                 <div className="text-text-muted mb-2 select-none border-b border-white/10 pb-2">
                   最终返回数据:
                 </div>
                 <pre className="font-mono text-[13px] whitespace-pre-wrap">
                    {JSON.stringify(lastResult.data, null, 2)}
                 </pre>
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

function DebuggerTab({ label, active, disabled, onClick }: { label: string, active: boolean, disabled?: boolean, onClick: () => void }) {
  return (
    <button
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className={`
        px-3 py-1.5 text-[11px] font-medium border-b-2 transition-colors
        ${disabled ? 'opacity-40 cursor-not-allowed border-transparent text-text-secondary' : 
          active ? 'border-primary text-text-primary bg-bg-panel' : 'border-transparent text-text-secondary hover:text-text-primary cursor-pointer'}
      `}
    >
      {label}
    </button>
  );
}
