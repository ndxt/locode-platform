import type { ValidationIssue } from '@shenbi/schema';
import { formatValidationIssue, validationIssueKey } from '../diagnostics/validation-message';
import React, { useState, useEffect } from 'react';
import type {
  BottomPanelTabContribution,
  BottomPanelTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { getFileOptionRuntimeId, getPluginStorageAccess } from '@shenbi/editor-plugin-api';
import { Maximize, Minimize, X } from 'lucide-react';
import { useExecutionStore } from '../store/executionStore';
import { useDiagnosticStore } from '../store/diagnosticStore';
import { getConsoleTabIds } from './console-tabs';
import { JobStatusBar, type JobStatusController } from './JobStatusPanel';
import { ExecutionOutput } from './ExecutionOutput';
import { PageDebugPanel } from './PageDebugPanel';
import { ResourcePanel } from './ResourcePanel';
import { i18n, useTranslation } from '@shenbi/i18n';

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
  onLocateDiagnostic,
}: {
  onLocateDiagnostic?: (issue: ValidationIssue) => void | Promise<void>;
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
  const { t } = useTranslation('editorUi');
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
  const pluginContext = panelContext.environment?.pluginContext;
  const apiOption =
    activeFile?.taskType === 'T' && pluginContext
      ? getPluginStorageAccess(pluginContext)
          .filesystem?.queryFileOptions?.('api')
          .find((option) => option.rawValue === (activeFile?.fileId ?? panelContext.file?.id))
      : undefined;
  const runtimeApiId = apiOption ? getFileOptionRuntimeId(apiOption) : undefined;
  const { lastResult, isRunning } = useExecutionStore();
  const diagnosticFiles = useDiagnosticStore((state) => state.files);
  const currentFileDiagnostics = React.useMemo(() => {
    if (!activeFile?.fileId) {
      return [];
    }
    return useDiagnosticStore.getState().getFileDiagnostics(activeFile.fileId);
  }, [activeFile?.fileId, activeFile?.fileType, diagnosticFiles]);
  const problemCount = currentFileDiagnostics.length;
  const tabContext = React.useMemo(
    () => ({ ...panelContext, diagnostics: currentFileDiagnostics }),
    [panelContext, currentFileDiagnostics],
  );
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
      <div className="h-9 min-w-0 px-4 border-b border-border-ide flex items-center shrink-0">
        <div
          className="flex flex-1 flex-nowrap gap-4 h-full min-w-0 overflow-x-auto overflow-y-hidden"
          role="tablist"
          aria-label={t('bottomPanelChrome.title')}
        >
          {visibleTabIds.map((id) => {
            const contribution = tabs.find((tab) => tab.id === id);
            const label = contribution
              ? [contribution.label, contribution.statusText?.(tabContext)]
                  .filter(Boolean)
                  .join(' · ')
              : i18n.t(`console.${id}`, { ns: 'editorUi' });
            return (
              <ConsoleTab
                key={id}
                label={label}
                count={
                  contribution?.badgeCount?.(tabContext) ??
                  (id === 'problems' ? problemCount : undefined)
                }
                active={activeTab === id}
                onClick={() => setActiveTab(id)}
              />
            );
          })}
        </div>
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            className="ml-2 flex h-7 w-7 shrink-0 items-center justify-center rounded text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
            aria-label={
              isMaximized ? t('bottomPanelChrome.restore') : t('bottomPanelChrome.maximize')
            }
            title={isMaximized ? t('bottomPanelChrome.restore') : t('bottomPanelChrome.maximize')}
            onClick={handleToggleMaximize}
          >
            {isMaximized ? <Minimize size={14} /> : <Maximize size={14} />}
          </button>
          {onClose && (
            <button
              type="button"
              className="ml-2 flex h-7 w-7 shrink-0 items-center justify-center rounded text-text-secondary transition-colors hover:bg-bg-activity-bar hover:text-text-primary"
              aria-label={t('bottomPanelChrome.close')}
              onClick={onClose}
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>
      <div className="flex-1 overflow-hidden min-h-0 bg-bg-canvas">
        {activeTab === 'output' ? (
          <div className="flex h-full min-h-0 flex-col overflow-hidden">
            {activeFile?.taskType === 'T' && runtimeApiId && jobController ? (
              <JobStatusBar
                key={runtimeApiId}
                optApiId={runtimeApiId}
                jobController={jobController}
              />
            ) : null}
            <div className="min-h-0 flex-1">
              {contributed ? (
                contributed.render(tabContext)
              ) : (
                <div className="p-3 text-[12px] text-text-secondary">
                  {t('console.logsUnavailable')}
                </div>
              )}
            </div>
          </div>
        ) : contributed ? (
          contributed.render(tabContext)
        ) : activeTab === 'problems' ? (
          <ProblemsPanel
            diagnostics={currentFileDiagnostics}
            onLocate={onLocateDiagnostic}
            status={activeFile?.fileId ? diagnosticFiles[activeFile.fileId]?.status : undefined}
            hasActiveFile={Boolean(activeFile?.fileId)}
          />
        ) : activeTab === 'resources' ? (
          <ResourcePanel resourceCommandExecutor={resourceCommandExecutor} />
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
        ) : null}
      </div>
    </div>
  );
}

function ProblemsPanel({
  diagnostics,
  hasActiveFile,
  onLocate,
  status,
}: {
  diagnostics: ValidationIssue[];
  hasActiveFile: boolean;
  onLocate?: ((issue: ValidationIssue) => void | Promise<void>) | undefined;
  status?: 'checking' | 'ready' | 'error' | undefined;
}) {
  const { t } = useTranslation('editorUi');
  const [message, setMessage] = React.useState('');
  const locate = async (issue: ValidationIssue) => {
    setMessage('');
    try {
      await onLocate?.(issue);
    } catch {
      setMessage(t('validation.locationFailed'));
    }
  };
  return (
    <section className="h-full overflow-auto p-3 text-[12px]" aria-label={t('console.problems')}>
      {!hasActiveFile ? (
        <p>{t('console.problemMessages.noActiveFile')}</p>
      ) : (
        <>
          {status === 'checking' && <p role="status">{t('validation.checking')}</p>}
          {status === 'error' && <p role="status">{t('validation.checkFailed')}</p>}
          {!diagnostics.length && status !== 'checking' && status !== 'error' && (
            <p>{t('console.problemMessages.empty')}</p>
          )}
          {diagnostics.length > 0 && (
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th>{t('validation.level')}</th>
                  <th>{t('validation.target')}</th>
                  <th>{t('validation.problem')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {diagnostics.map((issue) => (
                  <tr key={validationIssueKey(issue)} className="border-b border-border-ide">
                    <td
                      className={
                        issue.level === 'error'
                          ? 'py-2 text-red-500'
                          : issue.level === 'warning'
                            ? 'py-2 text-amber-600'
                            : 'py-2 text-text-secondary'
                      }
                    >
                      {t(`validation.levels.${issue.level}`)}
                    </td>
                    <td className="break-all px-2">
                      {issue.target.nodeId ?? issue.target.edgeId ?? issue.target.groupId ?? ''}
                      <small className="block font-mono">{issue.target.path || '/'}</small>
                    </td>
                    <td>{formatValidationIssue(issue)}</td>
                    <td className="pl-3">
                      <button
                        type="button"
                        className="text-primary whitespace-nowrap"
                        disabled={!onLocate || status === 'checking' || status === 'error'}
                        onClick={() => void locate(issue)}
                      >
                        {t('validation.locate')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {message && <p role="status">{message}</p>}
        </>
      )}
    </section>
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
      h-full flex shrink-0 items-center whitespace-nowrap px-1 text-[11px] font-medium cursor-pointer border-b-2 transition-colors
      ${active ? 'border-primary text-text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'}
    `}
    >
      {label}
      {count !== undefined && (
        <span className="ml-1 shrink-0 bg-bg-activity-bar px-1 rounded-full text-[10px] min-w-[14px] text-center border border-border-ide">
          {count}
        </span>
      )}
    </button>
  );
}
