import React, { useState, useEffect } from 'react';
import { useExecutionStore } from '../store/executionStore';
import { ExecutionOutput } from './ExecutionOutput';
import { RuntimeLogsOutput } from './RuntimeLogsOutput';
import { i18n } from '@shenbi/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';

type ConsoleTabId = 'problems' | 'output' | 'debug' | 'terminal' | 'logs';

export function Console({
  pluginContext,
  activeFile,
  logsFocusTick = 0,
}: {
  pluginContext?: PluginContext;
  activeFile?: {
    fileId: string;
    fileType: string;
    fileName?: string;
  };
  logsFocusTick?: number;
}) {
  const [activeTab, setActiveTab] = useState<ConsoleTabId>('problems');
  const { lastResult, isRunning } = useExecutionStore();

  // Subscribe to live schema from pluginContext.document
  const [liveSchema, setLiveSchema] = useState(() => pluginContext?.document?.getSchema?.());
  useEffect(() => {
    if (!pluginContext?.document) return undefined;
    // Seed with current schema
    setLiveSchema(pluginContext.document.getSchema?.());
    // Subscribe to changes
    const unsub = pluginContext.document.subscribe?.((schema) => setLiveSchema(schema));
    return unsub;
  }, [pluginContext?.document]);

  const handlePatchSchema = (patch: Partial<any>) => {
    if (!liveSchema || !pluginContext?.document?.replaceSchema) return;
    pluginContext.document.replaceSchema({ ...liveSchema, ...patch });
  };

  // Auto-switch to Gateway tab when a result arrives or execution starts
  useEffect(() => {
    if (isRunning || lastResult) {
      setActiveTab('logs');
    }
  }, [isRunning, lastResult]);

  useEffect(() => {
    if (logsFocusTick > 0) {
      setActiveTab('logs');
    }
  }, [logsFocusTick]);

  return (
    <div className="w-full h-full bg-bg-panel border-t border-border-ide flex flex-col shrink-0">
      <div className="h-9 px-4 border-b border-border-ide flex items-center shrink-0">
        <div className="flex gap-4 h-full">
          <ConsoleTab
            label={i18n.t('console.problems', { ns: 'editorUi', defaultValue: 'Problems' })}
            count={0}
            active={activeTab === 'problems'}
            onClick={() => setActiveTab('problems')}
          />
          <ConsoleTab
            label={i18n.t('console.output', { ns: 'editorUi', defaultValue: 'Output' })}
            active={activeTab === 'output'}
            onClick={() => setActiveTab('output')}
          />
          <ConsoleTab
            label={i18n.t('console.debug', { ns: 'editorUi', defaultValue: 'Debug Console' })}
            active={activeTab === 'debug'}
            onClick={() => setActiveTab('debug')}
          />
          <ConsoleTab
            label={i18n.t('console.terminal', { ns: 'editorUi', defaultValue: 'Terminal' })}
            active={activeTab === 'terminal'}
            onClick={() => setActiveTab('terminal')}
          />
          <ConsoleTab
            label={i18n.t('console.gatewayExecution', { ns: 'editorUi', defaultValue: 'Logs' })}
            active={activeTab === 'logs'}
            onClick={() => setActiveTab('logs')}
          />
        </div>
      </div>
      <div className="flex-1 overflow-hidden min-h-0 bg-bg-canvas">
        {activeTab === 'logs' ? (
          activeFile?.fileType === 'api' ? (
            <ExecutionOutput />
          ) : activeFile?.fileId ? (
            <RuntimeLogsOutput
              fileId={activeFile.fileId}
              {...(activeFile.fileName ? { fileName: activeFile.fileName } : {})}
            />
          ) : (
            <div className="h-full overflow-y-auto p-3 font-mono text-[12px] text-text-secondary bg-bg-panel">
              {i18n.t('console.runtimeLogs.noContext', {
                ns: 'editorUi',
                defaultValue: 'No log context for the current file.',
              })}
            </div>
          )
        ) : (
          <div className="h-full overflow-y-auto p-3 font-mono text-[12px] text-text-secondary bg-bg-panel">
            <div className="flex gap-2">
              <span className="text-text-secondary">[21:05:22]</span>
              <span className="text-primary">INFO</span>
              <span>{i18n.t('console.logs.engineStarted', { ns: 'editorUi', defaultValue: 'Shenbi Preview Engine started successfully.' })}</span>
            </div>
            <div className="flex gap-2">
              <span className="text-text-secondary">[21:05:23]</span>
              <span className="text-emerald-400">SUCCESS</span>
              <span>{i18n.t('console.logs.pageLoaded', { ns: 'editorUi', name: 'demo_page', defaultValue: "Page 'demo_page' loaded." })}</span>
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
