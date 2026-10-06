import React from 'react';
import { i18n, useTranslation } from '@shenbi/i18n';
import { useBackgroundTaskStore } from '../store/backgroundTaskStore';
import { useDiagnosticStore } from '../store/diagnosticStore';
import {
  getPresentedDiagnosticSummary,
  isDiagnosticPresentationEnabled,
} from '../diagnostics/diagnostic-presentation';

function formatBackgroundTaskMessage(task: {
  kind: string;
  status: string;
  current: number;
  total: number;
  message?: string;
}) {
  if (task.message) {
    return task.message;
  }
  if (task.kind === 'database-diff') {
    if (task.status === 'running') {
      return i18n.t('statusBar.databaseDiff.running', {
        ns: 'editorUi',
        current: task.current,
        total: task.total,
      });
    }
    if (task.status === 'success') {
      return i18n.t('statusBar.databaseDiff.success', {
        ns: 'editorUi',
        current: task.current,
        total: task.total,
      });
    }
    return i18n.t('statusBar.databaseDiff.error', {
      ns: 'editorUi',
      current: task.current,
      total: task.total,
    });
  }
  return '';
}

export function StatusBar({ activeFileType }: { activeFileType?: string | undefined }) {
  const { t } = useTranslation('editorUi');
  const files = useDiagnosticStore((state) => state.files);
  const tasks = useBackgroundTaskStore((state) => state.tasks);
  const summary = React.useMemo(() => getPresentedDiagnosticSummary(), [files]);
  const activeBackgroundTask = React.useMemo(() => {
    const items = Object.values(tasks).filter((task) => task.kind === 'database-diff');
    if (items.length === 0) {
      return undefined;
    }
    const runningTask = [...items]
      .filter((task) => task.status === 'running')
      .sort((left, right) => right.updatedAt - left.updatedAt)[0];
    if (runningTask) {
      return runningTask;
    }
    return [...items].sort((left, right) => right.updatedAt - left.updatedAt)[0];
  }, [tasks]);

  return (
    <div className="h-[22px] bg-bg-status-bar border-t border-border-ide flex items-center justify-between px-3 text-[12px] text-white shrink-0">
      <div className="flex items-center gap-4">
        {activeBackgroundTask ? (
          <span>{formatBackgroundTaskMessage(activeBackgroundTask)}</span>
        ) : null}
        <span>{t('statusBar.ready')}</span>
        {isDiagnosticPresentationEnabled(activeFileType) ? (
          <>
            <span>
              {t('statusBar.errors')}: {summary.errors}
            </span>
            <span>
              {t('statusBar.warnings')}: {summary.warnings}
            </span>
          </>
        ) : null}
      </div>
      <div className="flex items-center gap-4">
        <span>Schema: v1.0</span>
        <span>UTF-8</span>
        <span>TypeScript React</span>
      </div>
    </div>
  );
}
