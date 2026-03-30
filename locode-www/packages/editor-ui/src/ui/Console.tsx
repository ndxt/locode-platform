import React, { useState, useEffect } from 'react';
import { useExecutionStore } from '../store/executionStore';
import { ExecutionOutput } from './ExecutionOutput';

export function Console() {
  const [activeTab, setActiveTab] = useState('Problems');
  const { lastResult, isRunning } = useExecutionStore();

  // Auto-switch to Gateway tab when a result arrives or execution starts
  useEffect(() => {
    if (isRunning || lastResult) {
      setActiveTab('Gateway Execution');
    }
  }, [isRunning, lastResult]);

  return (
    <div className="w-full h-full bg-bg-panel border-t border-border-ide flex flex-col shrink-0">
      <div className="h-9 px-4 border-b border-border-ide flex items-center shrink-0">
        <div className="flex gap-4 h-full">
          <ConsoleTab
            label="Problems"
            count={0}
            active={activeTab === 'Problems'}
            onClick={() => setActiveTab('Problems')}
          />
          <ConsoleTab
            label="Output"
            active={activeTab === 'Output'}
            onClick={() => setActiveTab('Output')}
          />
          <ConsoleTab
            label="Debug Console"
            active={activeTab === 'Debug Console'}
            onClick={() => setActiveTab('Debug Console')}
          />
          <ConsoleTab
            label="Terminal"
            active={activeTab === 'Terminal'}
            onClick={() => setActiveTab('Terminal')}
          />
          <ConsoleTab
            label="Gateway Execution"
            active={activeTab === 'Gateway Execution'}
            onClick={() => setActiveTab('Gateway Execution')}
          />
        </div>
      </div>
      <div className="flex-1 overflow-hidden">
        {activeTab === 'Gateway Execution' ? (
          <ExecutionOutput />
        ) : (
          <div className="h-full overflow-y-auto p-3 font-mono text-[12px] text-text-secondary">
            <div className="flex gap-2">
              <span className="text-text-secondary">[21:05:22]</span>
              <span className="text-primary">INFO</span>
              <span>Shenbi Preview Engine started successfully.</span>
            </div>
            <div className="flex gap-2">
              <span className="text-text-secondary">[21:05:23]</span>
              <span className="text-emerald-400">SUCCESS</span>
              <span>Page 'demo_page' loaded.</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ConsoleTab({
  label,
  count,
  active = false,
  onClick,
}: {
  label: string;
  count?: number;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`
      h-full flex items-center px-1 text-[11px] font-medium cursor-pointer border-b-2 transition-colors
      ${active ? 'border-primary text-text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'}
    `}
    >
      {label}
      {count !== undefined && (
        <span className="ml-1 bg-bg-activity-bar px-1 rounded-full text-[10px] min-w-[14px] text-center border border-border-ide">
          {count}
        </span>
      )}
    </div>
  );
}
