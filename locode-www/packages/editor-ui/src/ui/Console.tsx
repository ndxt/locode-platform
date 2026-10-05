import React, { useState, useEffect } from 'react';
import type {
  BottomPanelTabContribution,
  BottomPanelTabRenderContext,
  EditorDiagnostic,
} from '@shenbi/editor-plugin-api';
import { Maximize, Minimize, X } from 'lucide-react';
import { useExecutionStore } from '../store/executionStore';
import { useDiagnosticStore } from '../store/diagnosticStore';
import { getPresentedFileDiagnostics } from '../diagnostics/diagnostic-presentation';
import { getConsoleTabIds } from './console-tabs';
import { ApiLogsPanel, type JobStatusController } from './ApiLogsPanel';
import { ExecutionOutput } from './ExecutionOutput';
import { PageDebugPanel } from './PageDebugPanel';
import { ResourcePanel } from './ResourcePanel';
import { i18n } from '@shenbi/i18n';

type ConsoleTabId = string;

export function Console({
  activeFile,
  debugFocusTick = 0,
  problemFocusTick = 0,
  resourceCommandExecutor,
  jobController,
  tabs = [],
  panelContext = {},
  selectedTab,
  onSelectTab,
  maximized,
  onMaximizedChange,
  onClose,
}: {
  tabs?: readonly BottomPanelTabContribution[];
  panelContext?: BottomPanelTabRenderContext;
  selectedTab?: string;
  onSelectTab?: (id: string) => void;
  maximized?: boolean;
  onMaximizedChange?: (value: boolean) => void;
  onClose?: () => void;
  activeFile?: {
    fileId: string;
    fileType: string;
    fileName?: string;
    /** 定时任务接口类型（'T' 时在接口日志面板展示任务状态区） */
    taskType?: string;
  };
  debugFocusTick?: number;
  problemFocusTick?: number;
  resourceCommandExecutor?:
    | ((commandId: string, payload?: unknown) => Promise<unknown>)
    | undefined;
  /** 作业控制接口，透传给接口日志面板的任务状态区 */
  jobController?: JobStatusController;
}) {
  const fileType = activeFile?.fileType ?? panelContext.file?.type;
  const visibleTabIds = getConsoleTabIds(fileType, tabs);
  const showProblems = visibleTabIds.includes('problems');
  const showDebug = visibleTabIds.includes('debug');
  const [localTab, setLocalTab] = useState<ConsoleTabId>(() => visibleTabIds[0]!);
  const requestedTab = selectedTab ?? localTab;
  const activeTab = visibleTabIds.includes(requestedTab) ? requestedTab : visibleTabIds[0]!;
  const setActiveTab = React.useCallback(
    (id: string) => {
      setLocalTab(id);
      onSelectTab?.(id);
    },
    [onSelectTab],
  );
  const [localMaximized, setLocalMaximized] = useState(false);
  const isMaximized = maximized ?? localMaximized;
  const contributed = tabs.find((tab) => tab.id === activeTab);
  const { lastResult, isRunning } = useExecutionStore();
  const diagnosticFiles = useDiagnosticStore((state) => state.files);
  const currentFileDiagnostics = React.useMemo(() => {
    if (!activeFile?.fileId) {
      return [];
    }
    return getPresentedFileDiagnostics(activeFile.fileId, activeFile.fileType);
  }, [activeFile?.fileId, activeFile?.fileType, diagnosticFiles]);
  const problemCount = currentFileDiagnostics.length;
  const previousExecution = React.useRef({
    isRunning: false,
    lastResult: null as typeof lastResult,
  });
  const previousFocus = React.useRef({ debug: 0, problems: 0 });

  // Auto-switch to Debug tab when a result arrives or execution starts
  useEffect(() => {
    const changed =
      (isRunning && !previousExecution.current.isRunning) ||
      (lastResult && lastResult !== previousExecution.current.lastResult);
    previousExecution.current = { isRunning, lastResult };
    if (showDebug && changed) {
      setActiveTab('debug');
    }
  }, [isRunning, lastResult, showDebug, setActiveTab]);

  useEffect(() => {
    const requested = debugFocusTick > previousFocus.current.debug;
    previousFocus.current.debug = debugFocusTick;
    if (requested && showDebug) {
      setActiveTab('debug');
    }
  }, [debugFocusTick, showDebug, setActiveTab]);

  useEffect(() => {
    const requested = problemFocusTick > previousFocus.current.problems;
    previousFocus.current.problems = problemFocusTick;
    if (requested && showProblems) {
      setActiveTab('problems');
    }
  }, [problemFocusTick, showProblems, setActiveTab]);

  const handleToggleMaximize = React.useCallback(() => {
    setLocalMaximized(!isMaximized);
    onMaximizedChange?.(!isMaximized);
  }, [isMaximized, onMaximizedChange]);

  return (
    <div
      className={`w-full h-full bg-bg-panel border-t border-border-ide flex flex-col shrink-0 ${isMaximized ? 'fixed inset-0 z-[100] border-t-0 shadow-2xl' : ''}`}
      data-testid="host-bottom-panel"
      data-maximized={isMaximized}
      style={isMaximized ? { zIndex: 100 } : undefined}
    >
      <div className="h-9 px-4 border-b border-border-ide flex items-center justify-between shrink-0">
        <div
          className="flex gap-4 h-full min-w-0 overflow-x-auto"
          role="tablist"
          aria-label="底部面板"
        >
          {visibleTabIds.map((id) => {
            const contribution = tabs.find((tab) => tab.id === id);
            const label = contribution
              ? [contribution.label, contribution.statusText?.(panelContext)]
                  .filter(Boolean)
                  .join(' · ')
              : i18n.t(`console.${id}`, { ns: 'editorUi' });
            return (
              <ConsoleTab
                key={id}
                label={label}
                count={
                  contribution?.badgeCount?.(panelContext) ??
                  (id === 'problems' ? problemCount : undefined)
                }
                active={activeTab === id}
                onClick={() => setActiveTab(id)}
              />
            );
          })}
        </div>
        <div style={{ display: 'flex' }}>
          <button
            type="button"
            className="ml-2 flex h-7 w-7 shrink-0 items-center justify-center rounded text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
            aria-label={isMaximized ? '还原控制台' : '最大化控制台'}
            title={isMaximized ? '还原控制台' : '最大化控制台'}
            onClick={handleToggleMaximize}
          >
            {isMaximized ? <Minimize size={14} /> : <Maximize size={14} />}
          </button>
          {onClose && (
            <button
              type="button"
              className="ml-2 flex h-7 w-7 shrink-0 items-center justify-center rounded text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
              aria-label="关闭底部面板"
              onClick={onClose}
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>
      <div className="flex-1 overflow-hidden min-h-0 bg-bg-canvas">
        {contributed ? (
          contributed.render(panelContext)
        ) : activeTab === 'problems' ? (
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
  count?: number | undefined;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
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
    </button>
  );
}
