import React, { useState, useEffect } from 'react';
import type { EditorDiagnostic } from '@shenbi/editor-plugin-api';
import { Maximize, Minimize } from 'lucide-react';
import { useExecutionStore } from '../store/executionStore';
import { useDiagnosticStore } from '../store/diagnosticStore';
import { ApiLogsPanel, type JobStatusController } from './ApiLogsPanel';
import { ExecutionOutput } from './ExecutionOutput';
import { PageDebugPanel } from './PageDebugPanel';
import { ResourcePanel } from './ResourcePanel';
import { i18n } from '@shenbi/i18n';

type ConsoleTabId = 'problems' | 'output' | 'debug' | 'terminal' | 'resources';

export function Console({
  activeFile,
  debugFocusTick = 0,
  problemFocusTick = 0,
  resourceCommandExecutor,
  jobController,
}: {
  activeFile?: {
    fileId: string;
    fileType: string;
    fileName?: string;
    /** 定时任务接口类型（'T' 时在接口日志面板展示任务状态区） */
    taskType?: string;
  };
  debugFocusTick?: number;
  problemFocusTick?: number;
  resourceCommandExecutor?: ((commandId: string, payload?: unknown) => Promise<unknown>) | undefined;
  /** 作业控制接口，透传给接口日志面板的任务状态区 */
  jobController?: JobStatusController;
}) {
  const [activeTab, setActiveTab] = useState<ConsoleTabId>('problems');
  const [isMaximized, setIsMaximized] = useState(false);
  const { lastResult, isRunning } = useExecutionStore();
  const diagnosticFiles = useDiagnosticStore((state) => state.files);
  const currentFileDiagnostics = React.useMemo(() => {
    if (!activeFile?.fileId) {
      return [];
    }
    const fileState = diagnosticFiles[activeFile.fileId];
    if (!fileState) {
      return [];
    }
    const deduped = new Map<string, EditorDiagnostic>();
    for (const providerState of Object.values(fileState.providers)) {
      for (const diagnostic of providerState.diagnostics) {
        deduped.set(diagnostic.id, diagnostic);
      }
    }
    return [...deduped.values()].sort((left, right) => left.id.localeCompare(right.id));
  }, [activeFile?.fileId, diagnosticFiles]);
  const problemCount = currentFileDiagnostics.length;

  // Auto-switch to Debug tab when a result arrives or execution starts
  useEffect(() => {
    if (isRunning || lastResult) {
      setActiveTab('debug');
    }
  }, [isRunning, lastResult]);

  useEffect(() => {
    if (debugFocusTick > 0) {
      setActiveTab('debug');
    }
  }, [debugFocusTick]);

  useEffect(() => {
    if (problemFocusTick > 0) {
      setActiveTab('problems');
    }
  }, [problemFocusTick]);

  const handleToggleMaximize = React.useCallback(() => {
    setIsMaximized((current) => !current);
  }, []);

  return (
    <div
      className={`w-full h-full bg-bg-panel border-t border-border-ide flex flex-col shrink-0 ${isMaximized ? 'fixed inset-0 z-[100] border-t-0 shadow-2xl' : ''}`}
      style={{zIndex: 10000}}
    >
      <div className="h-9 px-4 border-b border-border-ide flex items-center justify-between shrink-0">
        <div className="flex gap-4 h-full min-w-0">
          <ConsoleTab
            label={i18n.t('console.problems', { ns: 'editorUi', defaultValue: 'Problems' })}
            count={problemCount}
            active={activeTab === 'problems'}
            onClick={() => setActiveTab('problems')}
          />
          <ConsoleTab
            label={i18n.t('console.output', { ns: 'editorUi', defaultValue: 'API Logs' })}
            active={activeTab === 'output'}
            onClick={() => setActiveTab('output')}
          />
          <ConsoleTab
            label={i18n.t('console.debug', { ns: 'editorUi', defaultValue: 'Debug' })}
            active={activeTab === 'debug'}
            onClick={() => setActiveTab('debug')}
          />
          <ConsoleTab
            label={i18n.t('console.terminal', { ns: 'editorUi', defaultValue: 'Terminal' })}
            active={activeTab === 'terminal'}
            onClick={() => setActiveTab('terminal')}
          />
          <ConsoleTab
            label={i18n.t('console.resources', {
              ns: 'editorUi',
              defaultValue: 'File Resources',
            })}
            active={activeTab === 'resources'}
            onClick={() => setActiveTab('resources')}
          />
        </div>
        <button
          type="button"
          className="ml-2 flex h-7 w-7 shrink-0 items-center justify-center rounded border border-border-ide text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
          aria-label={isMaximized ? '还原控制台' : '最大化控制台'}
          title={isMaximized ? '还原控制台' : '最大化控制台'}
          onClick={handleToggleMaximize}
        >
          {isMaximized ? <Minimize size={14} /> : <Maximize size={14} />}
        </button>
      </div>
      <div className="flex-1 overflow-hidden min-h-0 bg-bg-canvas">
        {activeTab === 'problems' ? (
          <ProblemsPanel
            diagnostics={currentFileDiagnostics}
            hasActiveFile={Boolean(activeFile?.fileId)}
          />
        ) : activeTab === 'resources' ? (
          <ResourcePanel resourceCommandExecutor={resourceCommandExecutor} />
        ) : activeTab === 'output' ? (
          <ApiLogsPanel
            {...(activeFile?.fileId ? { optApiId: activeFile.fileId } : {})}
            {...(activeFile?.taskType ? { taskType: activeFile.taskType } : {})}
            {...(jobController ? { jobController } : {})}
          />
        ) : activeTab === 'debug' ? (
          activeFile?.fileType === 'api' ? (
            <ExecutionOutput />
          ) : activeFile?.fileId ? (
            <PageDebugPanel
              fileId={activeFile.fileId}
              {...(activeFile.fileName ? { fileName: activeFile.fileName } : {})}
            />
          ) : (
            <div className="h-full overflow-y-auto p-3 font-mono text-[12px] text-text-secondary bg-bg-panel">
              {i18n.t('console.pageDebug.noContext', {
                ns: 'editorUi',
                defaultValue: 'No debug context for the current file.',
              })}
            </div>
          )
        ) : (
          <div className="h-full overflow-y-auto p-3 font-mono text-[12px] text-text-secondary bg-bg-panel">
            <div className="flex gap-2">
              <span className="text-text-secondary">[21:05:22]</span>
              <span className="text-primary">INFO</span>
              <span>
                {i18n.t('console.logs.engineStarted', {
                  ns: 'editorUi',
                  defaultValue: 'Shenbi Preview Engine started successfully.',
                })}
              </span>
            </div>
            <div className="flex gap-2">
              <span className="text-text-secondary">[21:05:23]</span>
              <span className="text-emerald-400">SUCCESS</span>
              <span>
                {i18n.t('console.logs.pageLoaded', {
                  ns: 'editorUi',
                  name: 'demo_page',
                  defaultValue: "Page 'demo_page' loaded.",
                })}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ProblemsPanel({
  diagnostics,
  hasActiveFile,
}: {
  diagnostics: EditorDiagnostic[];
  hasActiveFile: boolean;
}) {
  if (!hasActiveFile) {
    return (
      <div className="h-full overflow-y-auto p-3 text-[12px] text-text-secondary bg-bg-panel">
        {i18n.t('console.problems.noActiveFile', {
          ns: 'editorUi',
          defaultValue: 'No active file selected.',
        })}
      </div>
    );
  }

  if (diagnostics.length === 0) {
    return (
      <div className="h-full overflow-y-auto p-3 text-[12px] text-text-secondary bg-bg-panel">
        {i18n.t('console.problems.empty', {
          ns: 'editorUi',
          defaultValue: 'No problems in current file.',
        })}
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-2 bg-bg-panel">
      <div className="flex flex-col gap-2">
        {diagnostics.map((diagnostic) => (
          <div
            key={diagnostic.id}
            className="rounded border border-border-ide bg-bg-canvas p-2 text-[12px]"
          >
            <div className="font-mono text-[11px] text-red-500">
              {diagnostic.level.toUpperCase()}
            </div>
            <div className="mt-1 text-text-primary">
              {`${diagnostic.chain.reference} -> ${diagnostic.chain.scope} -> ${diagnostic.chain.page}`}
            </div>
            <div className="mt-1 text-text-secondary">{diagnostic.message}</div>
            {diagnostic.schemaPath ? (
              <div className="mt-1 font-mono text-[11px] text-text-muted">
                {diagnostic.schemaPath}
              </div>
            ) : null}
          </div>
        ))}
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
